using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Management;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace YathinOS
{
    public enum Step { Check = 0, VirtualBox = 1, Download = 2, Build = 3, Start = 4 }
    public enum StepState { Waiting, Active, Done, Warn, Failed }

    public class NoticeButton
    {
        public string Text, Open, Result;
        public NoticeButton(string text, string open = null, string result = null) { Text = text; Open = open; Result = result; }
    }

    public class Notice
    {
        public string Title, Body;
        public bool Stop;                    // red (blocking) instead of yellow (heads-up)
        public List<NoticeButton> Buttons = new List<NoticeButton>();
    }

    public interface IUi
    {
        void StepChanged(Step s, StepState state);
        void Status(string headline, string detail);
        void Progress(double? fraction, string text);   // null fraction = busy (no percent)
        void ShowNotice(Notice n);                       // heads-up, setup keeps going
        Task<string> AskAsync(Notice n);                 // waits for one of the notice's Result buttons
        void SetCancellable(bool can);
    }

    /// <summary>An error with words a kid (or a grown-up) can act on.</summary>
    public class FriendlyException : Exception
    {
        public string Title, Detail;
        public Notice Help;   // optional buttons (e.g. open restart options)
        public FriendlyException(string title, string message, string detail = null, Exception inner = null)
            : base(message, inner) { Title = title; Detail = detail; }
    }

    // ------------------------------------------------------------------------------------------------ network
    public static class Net
    {
        public const string UA = "YathinOSSetup/1.0 (+https://yathinlooops.pages.dev/os/)";

        public static void Init()
        {
            ServicePointManager.DefaultConnectionLimit = 8;
            try { ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)12288; }   // + TLS 1.3 where the OS has it
            catch (NotSupportedException) { ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12; }
        }

        static HttpWebRequest Req(string url, int timeoutMs)
        {
            var r = (HttpWebRequest)WebRequest.Create(url);
            r.UserAgent = UA;
            r.Timeout = timeoutMs;
            r.ReadWriteTimeout = 60000;
            r.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            return r;
        }

        public static string GetString(string url, CancellationToken ct, int timeoutMs = 20000, string accept = null)
        {
            ct.ThrowIfCancellationRequested();
            var r = Req(url, timeoutMs);
            if (accept != null) r.Accept = accept;
            using (ct.Register(() => { try { r.Abort(); } catch { } }))
            using (var resp = (HttpWebResponse)r.GetResponse())
            using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                return sr.ReadToEnd();
        }

        public static bool IsOffline(Exception ex)
        {
            for (var e = ex; e != null; e = e.InnerException)
            {
                if (e is WebException we)
                {
                    switch (we.Status)
                    {
                        case WebExceptionStatus.NameResolutionFailure:
                        case WebExceptionStatus.ConnectFailure:
                        case WebExceptionStatus.Timeout:
                        case WebExceptionStatus.ConnectionClosed:
                        case WebExceptionStatus.ReceiveFailure:
                        case WebExceptionStatus.SendFailure:
                        case WebExceptionStatus.KeepAliveFailure:
                        case WebExceptionStatus.ProxyNameResolutionFailure:
                        case WebExceptionStatus.SecureChannelFailure:
                        case WebExceptionStatus.TrustFailure:
                            return true;
                    }
                }
                if (e is IOException && !(e is FileNotFoundException) && e.InnerException is System.Net.Sockets.SocketException) return true;
            }
            return false;
        }

        public static FriendlyException NoInternet(Exception ex) => new FriendlyException(
            "Can't reach the internet",
            "Setup needs the internet to download VirtualBox and Yathin OS. Check that Wi-Fi is on and working, then press Try again. Anything already downloaded is kept, so it continues where it stopped.",
            ex?.Message, ex);

        /// <summary>
        /// Download with resume (.part file + HTTP Range, redirects followed by hand so the Range header survives),
        /// automatic retries, progress, and an optional SHA-256 check. Returns the finished file path.
        /// </summary>
        public static void Download(string url, string dest, long expectedSize, string sha256, CancellationToken ct,
                                    Action<long, long, double> progress, Action<double> hashProgress)
        {
            string part = dest + ".part";
            Directory.CreateDirectory(Path.GetDirectoryName(dest));
            for (int hashTry = 0; ; hashTry++)
            {
                int attempt = 0;
                while (true)
                {
                    ct.ThrowIfCancellationRequested();
                    try { DownloadOnce(url, part, expectedSize, ct, progress); break; }
                    catch (OperationCanceledException) { throw; }
                    catch (FriendlyException) { throw; }
                    catch (Exception ex) when (ct.IsCancellationRequested) { throw new OperationCanceledException("cancelled", ex, ct); }
                    catch (Exception ex)
                    {
                        attempt++;
                        Log.Warn($"download attempt {attempt} of {url} failed: {ex.Message}");
                        if (ex is IOException io && IsDiskFull(io)) throw DiskFull(io);
                        if (ex is WebException we && we.Response is HttpWebResponse hr && (int)hr.StatusCode == 404)
                            throw new FriendlyException("The download moved", "Setup couldn't find the file it needs on the internet. A newer Yathin OS Setup is probably out: download it again from yathinlooops.pages.dev/os/.", url, ex);
                        if (attempt >= 6) { if (IsOffline(ex)) throw NoInternet(ex); throw new FriendlyException("The download stopped", "The download kept stopping. Check the internet connection, then press Try again. It continues where it stopped.", ex.Message, ex); }
                        int wait = new[] { 2, 4, 8, 15, 30 }[Math.Min(attempt - 1, 4)];
                        for (int s = 0; s < wait * 10; s++) { ct.ThrowIfCancellationRequested(); Thread.Sleep(100); }
                    }
                }
                if (string.IsNullOrEmpty(sha256)) { ReplaceFile(part, dest); return; }
                string got = Sha256File(part, ct, hashProgress);
                if (string.Equals(got, sha256, StringComparison.OrdinalIgnoreCase)) { ReplaceFile(part, dest); return; }
                Log.Warn($"sha256 mismatch for {Path.GetFileName(dest)}: got {got}, want {sha256}");
                File.Delete(part);
                if (hashTry >= 1)
                    throw new FriendlyException("The download got mixed up", "The file didn't download correctly twice in a row. Press Try again to download it fresh. If it keeps happening, try another Wi-Fi network.", $"SHA-256 {got} (expected {sha256})");
            }
        }

        static void ReplaceFile(string from, string to)
        {
            if (File.Exists(to)) File.Delete(to);
            File.Move(from, to);
        }

        static void DownloadOnce(string url, string part, long expectedSize, CancellationToken ct, Action<long, long, double> progress)
        {
            long have = File.Exists(part) ? new FileInfo(part).Length : 0;
            if (expectedSize > 0 && have > expectedSize) { File.Delete(part); have = 0; }
            if (expectedSize > 0 && have == expectedSize) { progress?.Invoke(have, expectedSize, 0); return; }

            string u = url;
            HttpWebResponse resp = null;
            for (int hop = 0; hop < 10; hop++)
            {
                var r = Req(u, 30000);
                r.AllowAutoRedirect = false;
                if (have > 0) r.AddRange(have);
                using (ct.Register(() => { try { r.Abort(); } catch { } }))
                {
                    try { resp = (HttpWebResponse)r.GetResponse(); }
                    catch (WebException we) when (we.Response is HttpWebResponse er && (int)er.StatusCode == 416)
                    {
                        er.Close();
                        Log.Warn("416 range not satisfiable; starting over");
                        File.Delete(part); have = 0; hop--; continue;
                    }
                }
                int code = (int)resp.StatusCode;
                if (code >= 300 && code < 400)
                {
                    string loc = resp.Headers["Location"];
                    resp.Close(); resp = null;
                    if (string.IsNullOrEmpty(loc)) throw new WebException("redirect without Location");
                    u = new Uri(new Uri(u), loc).AbsoluteUri;
                    continue;
                }
                break;
            }
            if (resp == null) throw new WebException("too many redirects");
            using (resp)
            {
                long total;
                FileMode mode;
                if (resp.StatusCode == HttpStatusCode.PartialContent && have > 0)
                {
                    mode = FileMode.Append;
                    total = have + resp.ContentLength;
                    Log.Info($"resuming {Path.GetFileName(part)} at {have} bytes");
                }
                else
                {
                    mode = FileMode.Create; have = 0;
                    total = resp.ContentLength;
                }
                if (expectedSize > 0 && total > 0 && total != expectedSize)
                    Log.Warn($"server size {total} differs from expected {expectedSize}");
                if (total <= 0) total = expectedSize;
                var sw = Stopwatch.StartNew();
                long startHave = have, lastReport = 0;
                var buf = new byte[1 << 20];
                using (var src = resp.GetResponseStream())
                using (var fs = new FileStream(part, mode, FileAccess.Write, FileShare.Read, 1 << 20))
                using (ct.Register(() => { try { resp.Close(); } catch { } }))
                {
                    int n;
                    while ((n = src.Read(buf, 0, buf.Length)) > 0)
                    {
                        ct.ThrowIfCancellationRequested();
                        fs.Write(buf, 0, n);
                        have += n;
                        long now = sw.ElapsedMilliseconds;
                        if (now - lastReport > 250)
                        {
                            lastReport = now;
                            double speed = (have - startHave) / Math.Max(0.5, sw.Elapsed.TotalSeconds);
                            progress?.Invoke(have, total, speed);
                        }
                    }
                }
                ct.ThrowIfCancellationRequested();
                if (total > 0 && have < total) throw new IOException($"connection ended early at {have} of {total} bytes");
                progress?.Invoke(have, total, 0);
            }
        }

        public static string Sha256File(string path, CancellationToken ct, Action<double> progress)
        {
            using (var sha = SHA256.Create())
            using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 20))
            {
                long len = fs.Length, done = 0, last = 0;
                var buf = new byte[1 << 20];
                int n;
                var sw = Stopwatch.StartNew();
                while ((n = fs.Read(buf, 0, buf.Length)) > 0)
                {
                    ct.ThrowIfCancellationRequested();
                    sha.TransformBlock(buf, 0, n, null, 0);
                    done += n;
                    if (sw.ElapsedMilliseconds - last > 200) { last = sw.ElapsedMilliseconds; progress?.Invoke(len > 0 ? (double)done / len : 1); }
                }
                sha.TransformFinalBlock(buf, 0, 0);
                progress?.Invoke(1);
                return BitConverter.ToString(sha.Hash).Replace("-", "").ToLowerInvariant();
            }
        }

        public static bool IsDiskFull(IOException io)
        {
            int hr = Marshal.GetHRForException(io) & 0xFFFF;
            return hr == 0x70 || hr == 0x27;   // ERROR_DISK_FULL, ERROR_HANDLE_DISK_FULL
        }

        public static FriendlyException DiskFull(Exception ex) => new FriendlyException("Your PC ran out of space",
            "There isn't enough free space left. Delete some big files you don't need or empty the Recycle Bin, then press Try again.", ex?.Message, ex);
    }

    // ------------------------------------------------------------------------------------------------ system checks
    public class SysInfo
    {
        public bool VtKnown, VtEnabled, HypervisorPresent, Hvci, Arm64, VbsRunning, HvciRunning;
        public string HypervisorLaunchType = "";   // bcdedit {current} hypervisorlaunchtype (Auto/Off), when readable
        public ulong RamBytes;
        public int Cores = Environment.ProcessorCount;
        public List<string> HvFeatures = new List<string>();

        [StructLayout(LayoutKind.Sequential)]
        class MEMORYSTATUSEX
        {
            public uint dwLength = (uint)Marshal.SizeOf(typeof(MEMORYSTATUSEX));
            public uint dwMemoryLoad; public ulong ullTotalPhys, ullAvailPhys, ullTotalPageFile, ullAvailPageFile, ullTotalVirtual, ullAvailVirtual, ullAvailExtendedVirtual;
        }
        [DllImport("kernel32.dll", SetLastError = true)] static extern bool GlobalMemoryStatusEx([In, Out] MEMORYSTATUSEX m);

        static readonly Dictionary<string, string> FeatureNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["Microsoft-Hyper-V-All"] = "Hyper-V",
            ["Microsoft-Hyper-V"] = "Hyper-V",
            ["VirtualMachinePlatform"] = "Virtual Machine Platform (used by WSL 2)",
            ["Microsoft-Windows-Subsystem-Linux"] = "WSL",
            ["HypervisorPlatform"] = "Windows Hypervisor Platform",
            ["Containers-DisposableClientVM"] = "Windows Sandbox",
        };

        /// <summary>True when VirtualBox will have to run on Windows' own hypervisor (much slower start-up).</summary>
        public bool SlowVmMode => HypervisorPresent || VbsRunning || HvciRunning || string.Equals(HypervisorLaunchType, "Auto", StringComparison.OrdinalIgnoreCase);

        /// <summary>The one-line tip shown when <see cref="SlowVmMode"/> is on. Setup never changes these settings itself.</summary>
        public string SlowVmTip()
        {
            if (Hvci || HvciRunning)
                return "Tip: Yathin OS starts much faster with Memory integrity off (Windows Security → Device security → Core isolation), then restart the PC.";
            if (HvFeatures.Count > 0)
                return "Tip: Yathin OS starts much faster with " + string.Join(", ", HvFeatures) + " turned off (Turn Windows features on or off), then restart the PC.";
            return "Tip: Windows' own virtual-machine layer is on, so Yathin OS starts slowly. Turning off Memory integrity (Core isolation) and Hyper-V, then restarting, makes it much faster.";
        }

        static string HypervisorLaunchTypeFromBcd()
        {
            try
            {
                string bcd = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "bcdedit.exe");
                if (!File.Exists(bcd)) return "";
                var r = Proc.Run(bcd, new[] { "/enum", "{current}" }, 8000);   // needs admin; without it the answer is "access denied"
                var m = Regex.Match(r.Out ?? "", @"hypervisorlaunchtype\s+(\S+)", RegexOptions.IgnoreCase);
                return m.Success ? m.Groups[1].Value : "";
            }
            catch { return ""; }
        }

        /// <summary>Fast check for the launcher (no optional-feature listing): is VirtualBox going to run on Windows' hypervisor?</summary>
        public static SysInfo QuickRead()
        {
            var s = new SysInfo();
            try
            {
                using (var q = new ManagementObjectSearcher("SELECT HypervisorPresent FROM Win32_ComputerSystem"))
                    foreach (ManagementObject mo in q.Get())
                        if (mo["HypervisorPresent"] is bool b) s.HypervisorPresent |= b;
            }
            catch { }
            try
            {
                using (var k = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)
                           .OpenSubKey(@"SYSTEM\CurrentControlSet\Control\DeviceGuard\Scenarios\HypervisorEnforcedCodeIntegrity"))
                    s.Hvci = k?.GetValue("Enabled") is int v && v == 1;
            }
            catch { }
            return s;
        }

        public static SysInfo Read()
        {
            var s = new SysInfo();
            try { var m = new MEMORYSTATUSEX(); if (GlobalMemoryStatusEx(m)) s.RamBytes = m.ullTotalPhys; } catch { }
            try
            {
                using (var k = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)
                           .OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"))
                    s.Arm64 = string.Equals(k?.GetValue("PROCESSOR_ARCHITECTURE") as string, "ARM64", StringComparison.OrdinalIgnoreCase);
            }
            catch { }
            try
            {
                using (var q = new ManagementObjectSearcher("SELECT VirtualizationFirmwareEnabled FROM Win32_Processor"))
                    foreach (ManagementObject mo in q.Get())
                        if (mo["VirtualizationFirmwareEnabled"] is bool b) { s.VtKnown = true; s.VtEnabled |= b; }
            }
            catch (Exception ex) { Log.Warn("WMI Win32_Processor: " + ex.Message); }
            try
            {
                using (var q = new ManagementObjectSearcher("SELECT HypervisorPresent FROM Win32_ComputerSystem"))
                    foreach (ManagementObject mo in q.Get())
                        if (mo["HypervisorPresent"] is bool b) s.HypervisorPresent |= b;
            }
            catch (Exception ex) { Log.Warn("WMI Win32_ComputerSystem: " + ex.Message); }
            try
            {
                using (var k = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)
                           .OpenSubKey(@"SYSTEM\CurrentControlSet\Control\DeviceGuard\Scenarios\HypervisorEnforcedCodeIntegrity"))
                    s.Hvci = k?.GetValue("Enabled") is int v && v == 1;
            }
            catch { }
            // Virtualization-based security (Memory integrity / Credential Guard) keeps Windows' hypervisor running,
            // so VirtualBox has to run on top of it (slow "native API" mode, the green turtle)
            try
            {
                using (var q = new ManagementObjectSearcher(@"root\Microsoft\Windows\DeviceGuard",
                           "SELECT VirtualizationBasedSecurityStatus, SecurityServicesRunning FROM Win32_DeviceGuard"))
                    foreach (ManagementObject mo in q.Get())
                    {
                        if (mo["VirtualizationBasedSecurityStatus"] != null && Convert.ToUInt32(mo["VirtualizationBasedSecurityStatus"]) == 2) s.VbsRunning = true;
                        if (mo["SecurityServicesRunning"] is Array a)
                            foreach (var x in a) if (Convert.ToUInt32(x) == 2) s.HvciRunning = true;
                    }
            }
            catch (Exception ex) { Log.Warn("WMI Win32_DeviceGuard: " + ex.Message); }
            s.HypervisorLaunchType = HypervisorLaunchTypeFromBcd();
            // Optional features can take a few seconds to list; never hold setup up for long.
            var t = Task.Run(() =>
            {
                var list = new List<string>();
                try
                {
                    using (var q = new ManagementObjectSearcher("SELECT Name, InstallState FROM Win32_OptionalFeature WHERE " +
                        string.Join(" OR ", FeatureNames.Keys.Select(n => $"Name='{n}'"))))
                        foreach (ManagementObject mo in q.Get())
                            if (Convert.ToUInt32(mo["InstallState"]) == 1)
                            {
                                string nice = FeatureNames[(string)mo["Name"]];
                                if (!list.Contains(nice)) list.Add(nice);
                            }
                }
                catch (Exception ex) { Log.Warn("WMI Win32_OptionalFeature: " + ex.Message); }
                return list;
            });
            if (t.Wait(25000)) s.HvFeatures = t.Result; else Log.Warn("optional feature list timed out");
            Log.Info($"PC: cores={s.Cores} ram={s.RamBytes / 1048576} MB arm64={s.Arm64} vtKnown={s.VtKnown} vtEnabled={s.VtEnabled} hypervisor={s.HypervisorPresent} hvci={s.Hvci} vbsRunning={s.VbsRunning} hvciRunning={s.HvciRunning} hypervisorlaunchtype={s.HypervisorLaunchType} features=[{string.Join(", ", s.HvFeatures)}]");
            return s;
        }
    }

    // ------------------------------------------------------------------------------------------------ processes
    public class RunResult { public int Exit; public string Out = "", Err = ""; public string All => (Out + "\n" + Err).Trim(); }

    public static class Proc
    {
        public static string Quote(string a)
        {
            if (a.Length > 0 && a.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return a;
            var sb = new StringBuilder("\"");
            int bs = 0;
            foreach (char c in a)
            {
                if (c == '\\') { bs++; continue; }
                if (c == '"') { sb.Append('\\', bs * 2 + 1); sb.Append('"'); bs = 0; continue; }
                sb.Append('\\', bs); bs = 0; sb.Append(c);
            }
            sb.Append('\\', bs * 2).Append('"');
            return sb.ToString();
        }

        public static string Join(IEnumerable<string> args) => string.Join(" ", args.Select(Quote));

        public static RunResult Run(string exe, IEnumerable<string> args, int timeoutMs = 120000, bool quiet = false)
        {
            string argLine = Join(args);
            if (!quiet) Log.Info($"run: {Path.GetFileName(exe)} {argLine}");
            var psi = new ProcessStartInfo(exe, argLine)
            {
                UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
            };
            var rr = new RunResult();
            var o = new StringBuilder(); var e = new StringBuilder();
            using (var p = new Process { StartInfo = psi })
            {
                p.OutputDataReceived += (s, ev) => { if (ev.Data != null) lock (o) o.AppendLine(ev.Data); };
                p.ErrorDataReceived += (s, ev) => { if (ev.Data != null) lock (e) e.AppendLine(ev.Data); };
                p.Start();
                p.BeginOutputReadLine(); p.BeginErrorReadLine();
                if (!p.WaitForExit(timeoutMs)) { try { p.Kill(); } catch { } rr.Exit = -1; e.AppendLine("timed out"); }
                else { p.WaitForExit(); rr.Exit = p.ExitCode; }
            }
            rr.Out = o.ToString(); rr.Err = e.ToString();
            if (!quiet) Log.Info($"  exit {rr.Exit}" + (rr.Exit != 0 ? " " + rr.All.Replace("\r", "").Replace("\n", " | ") : ""));
            return rr;
        }

        public static void OpenThing(string what)
        {
            try { Process.Start(new ProcessStartInfo(what) { UseShellExecute = true }); }
            catch (Exception ex) { Log.Warn($"could not open {what}: {ex.Message}"); }
        }
    }

    // ------------------------------------------------------------------------------------------------ VirtualBox
    public class VBoxInfo { public string Dir, VBoxManage, Version; public Version V; }

    public static class VBox
    {
        public static VBoxInfo Find()
        {
            var dirs = new List<string>();
            try
            {
                using (var k = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64).OpenSubKey(@"SOFTWARE\Oracle\VirtualBox"))
                    if (k?.GetValue("InstallDir") is string d && d.Length > 0) dirs.Add(d);
            }
            catch { }
            string env = Environment.GetEnvironmentVariable("VBOX_MSI_INSTALL_PATH", EnvironmentVariableTarget.Machine);
            if (!string.IsNullOrEmpty(env)) dirs.Add(env);
            dirs.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Oracle", "VirtualBox"));
            dirs.Add(@"C:\Program Files\Oracle\VirtualBox");
            foreach (var d in dirs.Distinct(StringComparer.OrdinalIgnoreCase))
            {
                string m = Path.Combine(d, "VBoxManage.exe");
                if (!File.Exists(m)) continue;
                var r = Proc.Run(m, new[] { "--version" }, 60000);
                string ver = r.Out.Trim().Split('\n').LastOrDefault()?.Trim() ?? "";
                var mm = Regex.Match(ver, @"^(\d+)\.(\d+)\.(\d+)");
                if (r.Exit != 0 || !mm.Success) { Log.Warn($"VBoxManage at {m} answered '{r.All}'"); continue; }
                return new VBoxInfo { Dir = d, VBoxManage = m, Version = ver, V = new Version(int.Parse(mm.Groups[1].Value), int.Parse(mm.Groups[2].Value), int.Parse(mm.Groups[3].Value)) };
            }
            return null;
        }

        /// <summary>VBoxManage showvminfo --machinereadable as a dictionary (quotes removed), or null if no such VM.</summary>
        public static Dictionary<string, string> VmInfo(string vbm, string vm)
        {
            var r = Proc.Run(vbm, new[] { "showvminfo", vm, "--machinereadable" }, 60000, quiet: true);
            if (r.Exit != 0) return null;
            var d = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (var line in r.Out.Split('\n'))
            {
                int eq = line.IndexOf('=');
                if (eq <= 0) continue;
                string k = line.Substring(0, eq).Trim().Trim('"'), v = line.Substring(eq + 1).Trim().Trim('"');
                d[k] = v;
            }
            return d;
        }
    }

    // ------------------------------------------------------------------------------------------------ the one admin step
    public static class Prereqs
    {
        public static bool IsAdmin()
        {
            try { return new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator); }
            catch { return false; }
        }

        /// <summary>True when the VC++ 2015-2022 x64 runtime VirtualBox 7.1+ needs (14.40 or newer) is installed.</summary>
        public static bool VcRedistOk()
        {
            foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
            {
                try
                {
                    using (var k = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, view).OpenSubKey(@"SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64"))
                    {
                        if (k == null) continue;
                        int inst = Convert.ToInt32(k.GetValue("Installed") ?? 0), maj = Convert.ToInt32(k.GetValue("Major") ?? 0), min = Convert.ToInt32(k.GetValue("Minor") ?? 0);
                        Log.Info($"VC++ x64 runtime: installed={inst} {maj}.{min}");
                        if (inst == 1 && (maj > 14 || (maj == 14 && min >= 40))) return true;
                    }
                }
                catch { }
            }
            return false;
        }

        static int RunInstaller(string exe, string args, StringBuilder report)
        {
            Log.Info($"installer: {exe} {args}");
            var p = Process.Start(new ProcessStartInfo(exe, args) { UseShellExecute = false, CreateNoWindow = true });
            if (!p.WaitForExit(30 * 60 * 1000)) { try { p.Kill(); } catch { } report.AppendLine($"{Path.GetFileName(exe)} timed out"); return -1; }
            report.AppendLine($"{Path.GetFileName(exe)} exit {p.ExitCode}");
            return p.ExitCode;
        }

        /// <summary>Runs the installers; returns an empty string when it worked, else what went wrong.</summary>
        public static string InstallNow(string vcredist, string vbox)
        {
            var rep = new StringBuilder();
            if (!string.IsNullOrEmpty(vcredist) && File.Exists(vcredist))
            {
                int c = RunInstaller(vcredist, "/install /quiet /norestart", rep);
                if (c != 0 && c != 1638 && c != 3010 && c != 1641) return $"The helper runtime (VC++ 2015-2022) install stopped with code {c}.";
            }
            if (!string.IsNullOrEmpty(vbox) && File.Exists(vbox))
            {
                int c = RunInstaller(vbox, "--silent --ignore-reboot --msiparams VBOX_INSTALLDESKTOPSHORTCUT=0 VBOX_INSTALLQUICKLAUNCHSHORTCUT=0 VBOX_START=0", rep);
                if (c != 0 && c != 3010 && c != 1641) return $"The VirtualBox install stopped with code {c}.";
            }
            Log.Info("installers: " + rep.ToString().Replace("\r", "").Replace("\n", "; "));
            return "";
        }

        /// <summary>Elevated helper entry point (YathinOSSetup.exe --install-prereqs ...).</summary>
        public static int RunElevatedHelper(Options o)
        {
            try { Directory.CreateDirectory(o.DataDir); } catch { }
            Log.Open(Path.Combine(o.DataDir, "setup-admin.log"));
            string err;
            try { err = InstallNow(o.VcRedist, o.VBoxInstaller); }
            catch (Exception ex) { err = ex.Message; Log.Error(ex.ToString()); }
            try { if (!string.IsNullOrEmpty(o.ResultFile)) File.WriteAllText(o.ResultFile, err == "" ? "ok" : err); } catch { }
            return err == "" ? 0 : 1;
        }

        /// <summary>Install, asking Windows for admin rights once (unless setup already has them).</summary>
        public static void Install(Options o, string vcredist, string vbox)
        {
            if (IsAdmin() && !o.ForceHelper)
            {
                string err = InstallNow(vcredist, vbox);
                if (err != "") throw new FriendlyException("VirtualBox didn't install", err + " Press Try again. Restarting the PC first can help.", null);
                return;
            }
            string result = Path.Combine(o.DataDir, "install-result.txt");
            try { File.Delete(result); } catch { }
            string self = Process.GetCurrentProcess().MainModule.FileName;
            var args = new List<string> { "--install-prereqs", "--data-dir", o.DataDir, "--result", result };
            if (vcredist != null) { args.Add("--vcredist"); args.Add(vcredist); }
            if (vbox != null) { args.Add("--vbox"); args.Add(vbox); }
            Process p;
            try
            {
                p = Process.Start(new ProcessStartInfo(self, Proc.Join(args)) { UseShellExecute = true, Verb = "runas", WindowStyle = ProcessWindowStyle.Hidden });
            }
            catch (Win32Exception w) when (w.NativeErrorCode == 1223)
            {
                throw new FriendlyException("Setup needs your OK",
                    "To install VirtualBox, Windows asks “Do you want to allow this app to make changes to your device?”. Press Try again and choose Yes. (No admin password? Ask a grown-up to type it in.)");
            }
            p.WaitForExit();
            string res = File.Exists(result) ? File.ReadAllText(result).Trim() : $"helper exited with code {p.ExitCode}";
            Log.Info("elevated helper: " + res);
            if (res != "ok") throw new FriendlyException("VirtualBox didn't install", res + " Press Try again. Restarting the PC first can help.", null);
        }
    }

    // ------------------------------------------------------------------------------------------------ shortcuts
    public static class Shortcuts
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool DeleteFile(string name);

        public static void Create(string lnk, string target, string args, string icon, string description)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(lnk));
            Type t = Type.GetTypeFromProgID("WScript.Shell");
            object sh = Activator.CreateInstance(t);
            try
            {
                object l = t.InvokeMember("CreateShortcut", System.Reflection.BindingFlags.InvokeMethod, null, sh, new object[] { lnk });
                Type lt = l.GetType();
                void Set(string n, object v) => lt.InvokeMember(n, System.Reflection.BindingFlags.SetProperty, null, l, new[] { v });
                Set("TargetPath", target);
                Set("Arguments", args);
                Set("WorkingDirectory", Path.GetDirectoryName(target));
                Set("IconLocation", icon + ",0");
                Set("Description", description);
                lt.InvokeMember("Save", System.Reflection.BindingFlags.InvokeMethod, null, l, null);
                Marshal.FinalReleaseComObject(l);
            }
            finally { Marshal.FinalReleaseComObject(sh); }
        }

        /// <summary>Removes the "downloaded from the internet" mark so the installed copy opens without a warning.</summary>
        public static void Unblock(string file) { try { DeleteFile(file + ":Zone.Identifier"); } catch { } }
    }
}
