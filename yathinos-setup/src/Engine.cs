using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace YathinOS
{
    public class IsoChoice { public string Name, Url, Sha256, Version, Source; public long Size; }

    /// <summary>All the setup steps. Safe to run again: every step checks what is already there and reuses it.</summary>
    public class Engine
    {
        public const string VmName = "Yathin OS";
        const long GB = 1L << 30;

        readonly Options o;
        readonly IUi ui;
        readonly CancellationToken ct;
        public string VBoxManage;
        public bool Started, VmReady, AlreadyRunning;
        public SysInfo Sys;
        IsoChoice iso;

        public Engine(Options o, IUi ui, CancellationToken ct) { this.o = o; this.ui = ui; this.ct = ct; }

        string Downloads => Path.Combine(o.DataDir, "downloads");
        string VmBase => Path.Combine(o.DataDir, "VMs");
        string VmDir => Path.Combine(VmBase, VmName);
        string VboxFile => Path.Combine(VmDir, VmName + ".vbox");
        string VdiFile => Path.Combine(VmDir, VmName + ".vdi");
        string ReadyMarker => Path.Combine(o.DataDir, "vm-configured.txt");

        public async Task RunAsync()
        {
            Directory.CreateDirectory(o.DataDir);
            await Task.Run(() => CheckPc());
            await CheckVirtualizationAsync();
            await Task.Run(() => SpaceAndIsoChoice());
            await Task.Run(() => EnsureVirtualBox());
            string isoPath = await Task.Run(() => EnsureIso());
            await Task.Run(() => EnsureVm(isoPath));
            if (!o.NoStart) await Task.Run(() => StartVm());
            else { ui.StepChanged(Step.Start, StepState.Done); }
        }

        // ---------------------------------------------------------------------------------------- 1. check the PC
        void CheckPc()
        {
            ui.StepChanged(Step.Check, StepState.Active);
            ui.Status("Checking your PC…", "Making sure your PC can run Yathin OS.");
            ui.Progress(null, "");
            if (!Environment.Is64BitOperatingSystem || Environment.OSVersion.Version.Major < 10)
                throw new FriendlyException("This PC can't run Yathin OS here", "Yathin OS Setup needs 64-bit Windows 10 or 11. You can still try Yathin OS in your web browser at yathinlooops.pages.dev/os/try/.");
            Sys = SysInfo.Read();
            if (Sys.Arm64)
                throw new FriendlyException("This PC has an ARM chip", "Yathin OS is made for PCs with Intel or AMD chips, so it can't run on this PC. You can still try it in your web browser at yathinlooops.pages.dev/os/try/.");
            if (Sys.RamBytes > 0 && Sys.RamBytes < 3500L * 1024 * 1024)
                ui.ShowNotice(new Notice
                {
                    Title = "Your PC is a bit short on memory",
                    Body = $"Your PC has {Sys.RamBytes / (double)GB:0.#} GB of memory (RAM). Yathin OS will still work, but it may feel slow. Close other apps while you use it.",
                });
        }

        async Task CheckVirtualizationAsync()
        {
            ct.ThrowIfCancellationRequested();
            while (!Sys.HypervisorPresent && Sys.VtKnown && !Sys.VtEnabled)
            {
                Log.Warn("CPU virtualization is turned off in the firmware");
                ui.StepChanged(Step.Check, StepState.Warn);
                string r = await ui.AskAsync(VtOffNotice(true));
                if (r == "anyway") break;
                ui.Status("Checking your PC…", "Looking at the virtualization switch again.");
                Sys = await Task.Run(() => SysInfo.Read());
            }
            if (Sys.SlowVmMode)
            {
                var on = new List<string>(Sys.HvFeatures);
                if (Sys.Hvci || Sys.HvciRunning) on.Add("Memory integrity (Core isolation)");
                Log.Info("slow VM mode (VirtualBox on Windows' hypervisor): " + string.Join(", ", on));
                var n = new Notice
                {
                    Info = true,
                    Title = "Tip (setup keeps going)",
                    Body = Sys.SlowVmTip().Replace("Tip: ", ""),
                };
                if (Sys.Hvci || Sys.HvciRunning || on.Count == 0) n.Buttons.Add(new NoticeButton("Open Core isolation", "windowsdefender://coreisolation"));
                else if (Sys.HvFeatures.Count > 0) n.Buttons.Add(new NoticeButton("Open Windows features", "optionalfeatures.exe"));
                ui.ShowNotice(n);
            }
        }

        public static Notice VtOffNotice(bool ask)
        {
            var n = new Notice
            {
                Stop = true,
                Title = "One switch needs turning on first",
                Body = "Your PC's virtualization switch (called Intel VT-x, AMD-V or SVM) is turned off, so Yathin OS can't start. Ask a grown-up to help:\n" +
                       "1. Press “Open restart options”, then “Restart now” next to Advanced startup.\n" +
                       "2. Choose Troubleshoot → Advanced options → UEFI Firmware Settings → Restart.\n" +
                       "3. Find Virtualization, Intel Virtualization Technology, VT-x or SVM Mode (often under Advanced, CPU or Security) and set it to Enabled.\n" +
                       "4. Save and exit (usually F10). When the PC is back, open Yathin OS Setup again.",
            };
            n.Buttons.Add(new NoticeButton("Open restart options", "ms-settings:recovery"));
            if (ask)
            {
                n.Buttons.Add(new NoticeButton("Check again", null, "retry"));
                n.Buttons.Add(new NoticeButton("Set it up anyway", null, "anyway"));
            }
            return n;
        }

        // ---------------------------------------------------------------------------------------- space + which ISO
        void SpaceAndIsoChoice()
        {
            ui.Status("Checking your PC…", "Looking for the newest Yathin OS.");
            iso = ChooseIso();
            Log.Info($"ISO: {iso.Name} ({iso.Size} bytes, sha256 {iso.Sha256}, from {iso.Source})");

            string isoPath = Path.Combine(o.DataDir, iso.Name);
            long have = 0;
            if (File.Exists(isoPath)) have = new FileInfo(isoPath).Length;
            else have = Dl.PartialBytes(isoPath + ".part");
            bool vmExists = File.Exists(VboxFile);
            long need = (long)(o.MinFreeGb * GB) - Math.Min(have, iso.Size);
            if (vmExists) need = Math.Max(2 * GB, iso.Size - have + GB);   // the VM's disk is already counted in what's used
            var drive = new DriveInfo(Path.GetPathRoot(o.DataDir));
            long free = drive.AvailableFreeSpace;
            Log.Info($"disk {drive.Name}: {free / (double)GB:0.0} GB free, need {need / (double)GB:0.0} GB (min-free-gb {o.MinFreeGb})");
            if (free < need)
                throw new FriendlyException("Not enough free space",
                    $"Yathin OS needs about {Math.Ceiling(need / (double)GB):0} GB free on drive {drive.Name.TrimEnd('\\')}, but there's only {free / (double)GB:0.#} GB. " +
                    "Delete some big files you don't need or empty the Recycle Bin, then press Try again.");
            ui.StepChanged(Step.Check, !Sys.HypervisorPresent && Sys.VtKnown && !Sys.VtEnabled ? StepState.Warn : StepState.Done);
        }

        IsoChoice Fallback(string why)
        {
            Log.Warn("using the ISO built into setup: " + why);
            return new IsoChoice { Name = BuildInfo.IsoName, Url = BuildInfo.IsoUrl, Sha256 = BuildInfo.IsoSha256, Size = BuildInfo.IsoSize, Source = "built-in" };
        }

        static int[] VerParts(string v) => Regex.Matches(v ?? "", @"\d+").Cast<Match>().Select(m => int.Parse(m.Value)).ToArray();
        static int CompareVer(string a, string b)
        {
            int[] x = VerParts(a), y = VerParts(b);
            for (int i = 0; i < Math.Max(x.Length, y.Length); i++)
            {
                int p = i < x.Length ? x[i] : 0, q = i < y.Length ? y[i] : 0;
                if (p != q) return p.CompareTo(q);
            }
            return 0;
        }

        IsoChoice ChooseIso()
        {
            string json;
            try
            {
                json = SelfUpdate.FetchRelease(ct, 15000);
            }
            catch (OperationCanceledException) { throw; }
            catch (Exception ex)
            {
                if (ct.IsCancellationRequested) throw new OperationCanceledException(ct);
                return Fallback("releases API: " + ex.Message);
            }
            try
            {
                var root = new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.Deserialize<Dictionary<string, object>>(json);
                var assets = new List<Dictionary<string, object>>();
                foreach (var a in (IEnumerable)root["assets"]) assets.Add((Dictionary<string, object>)a);
                string S(Dictionary<string, object> a, string k) => a.TryGetValue(k, out var v) ? v as string : null;
                var isos = assets.Select(a => new { a, m = Regex.Match(S(a, "name") ?? "", @"^yathinos-(.+)-amd64\.iso$") })
                                 .Where(x => x.m.Success)
                                 .OrderByDescending(x => x.m.Groups[1].Value, Comparer<string>.Create(CompareVer))
                                 .ToList();
                foreach (var x in isos)
                {
                    string name = S(x.a, "name");
                    string sha = null;
                    string dg = S(x.a, "digest");
                    if (dg != null && dg.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase)) sha = dg.Substring(7);
                    if (sha == null)
                    {
                        var sumAsset = assets.FirstOrDefault(a => S(a, "name") == name + ".sha256");
                        if (sumAsset != null)
                        {
                            try { sha = Net.GetString(S(sumAsset, "browser_download_url"), ct).Trim().Split(' ', '\t', '\n')[0]; }
                            catch (Exception ex) { Log.Warn("sha256 file: " + ex.Message); }
                        }
                    }
                    if (sha == null && name == BuildInfo.IsoName) sha = BuildInfo.IsoSha256;
                    if (sha == null || !Regex.IsMatch(sha, "^[0-9a-fA-F]{64}$")) { Log.Warn($"no checksum for {name}; skipped"); continue; }
                    return new IsoChoice
                    {
                        Name = name, Version = x.m.Groups[1].Value, Url = S(x.a, "browser_download_url"),
                        Size = Convert.ToInt64(x.a["size"]), Sha256 = sha.ToLowerInvariant(), Source = "releases API",
                    };
                }
                return Fallback("no ISO with a checksum on the release");
            }
            catch (Exception ex) { return Fallback("could not read the releases API answer: " + ex.Message); }
        }

        // ---------------------------------------------------------------------------------------- 2. VirtualBox
        void EnsureVirtualBox()
        {
            ct.ThrowIfCancellationRequested();
            ui.StepChanged(Step.VirtualBox, StepState.Active);
            ui.Status("Getting VirtualBox…", "VirtualBox is the free app that runs Yathin OS in a window on your PC.");
            ui.Progress(null, "");
            var vb = VBox.Find();
            if (vb != null && vb.V.Major >= 7)
            {
                Log.Info($"VirtualBox {vb.Version} already installed at {vb.Dir}");
                VBoxManage = vb.VBoxManage;
                ui.StepChanged(Step.VirtualBox, StepState.Done);
                return;
            }
            if (vb != null) Log.Info($"VirtualBox {vb.Version} is older than 7; installing the newest over it");

            string ver, exeName, sha;
            const string Base = "https://download.virtualbox.org/virtualbox/";
            try
            {
                ver = Net.GetString(Base + "LATEST-STABLE.TXT", ct).Trim();
                if (!Regex.IsMatch(ver, @"^\d+\.\d+\.\d+$") || int.Parse(ver.Split('.')[0]) < 7)
                    throw new FriendlyException("Couldn't find VirtualBox", "The VirtualBox website gave an answer setup didn't expect. Press Try again in a little while.", "LATEST-STABLE.TXT = " + ver);
                string listing = Net.GetString(Base + ver + "/", ct);
                var m = Regex.Match(listing, "VirtualBox-" + Regex.Escape(ver) + @"-\d+-Win\.exe");
                if (!m.Success) throw new FriendlyException("Couldn't find VirtualBox", $"VirtualBox {ver} for Windows wasn't on download.virtualbox.org. Press Try again later.");
                exeName = m.Value;
                string sums = Net.GetString(Base + ver + "/SHA256SUMS", ct);
                var sm = Regex.Match(sums, @"^([0-9a-fA-F]{64}) \*?" + Regex.Escape(exeName) + @"\s*$", RegexOptions.Multiline);
                sha = sm.Success ? sm.Groups[1].Value.ToLowerInvariant() : null;
                if (sha == null) throw new FriendlyException("Couldn't check VirtualBox", "The VirtualBox checksum list didn't include the installer. Press Try again later.");
            }
            catch (FriendlyException) { throw; }
            catch (OperationCanceledException) { throw; }
            catch (Exception ex)
            {
                if (ct.IsCancellationRequested) throw new OperationCanceledException(ct);
                if (Net.IsOffline(ex)) throw Net.NoInternet(ex);
                throw new FriendlyException("Couldn't reach the VirtualBox website", "download.virtualbox.org didn't answer. Check the internet and press Try again.", ex.Message, ex);
            }
            Log.Info($"VirtualBox {ver}: {exeName} sha256 {sha}");

            string vbExe = Path.Combine(Downloads, exeName);
            ui.Status("Downloading VirtualBox…", $"VirtualBox {ver}, the free app that runs Yathin OS in a window.");
            DownloadWithUi(Base + ver + "/" + exeName, vbExe, 0, sha, "VirtualBox");

            string vc = null;
            if (!Prereqs.VcRedistOk())
            {
                vc = Path.Combine(Downloads, "vc_redist.x64.exe");
                ui.Status("Downloading a helper VirtualBox needs…", "The Visual C++ runtime, a small free part from Microsoft.");
                try { File.Delete(vc); } catch { }
                DownloadWithUi("https://aka.ms/vs/17/release/vc_redist.x64.exe", vc, 0, null, "helper");
                CheckSigner(vc, "Microsoft");
            }

            ct.ThrowIfCancellationRequested();
            ui.SetCancellable(false);
            ui.Status("Installing VirtualBox…", Prereqs.IsAdmin()
                ? "This takes a minute or two. The internet may blink off for a moment while it sets up."
                : "Windows will ask “Do you want to allow this app to make changes?”. Press Yes. Then it takes a minute or two.");
            ui.Progress(null, "Installing…");
            try { Prereqs.Install(o, vc, vbExe); }
            finally { ui.SetCancellable(true); }

            vb = VBox.Find();
            if (vb == null || vb.V.Major < 7)
                throw new FriendlyException("VirtualBox didn't install", "Setup ran the VirtualBox installer, but VirtualBox still isn't there. Restart the PC, then press Try again.");
            Log.Info($"VirtualBox {vb.Version} installed");
            VBoxManage = vb.VBoxManage;
            try { File.Delete(vbExe); if (vc != null) File.Delete(vc); } catch { }
            ui.StepChanged(Step.VirtualBox, StepState.Done);
        }

        static void CheckSigner(string file, string who)
        {
            try
            {
                var c = System.Security.Cryptography.X509Certificates.X509Certificate.CreateFromSignedFile(file);
                if (c.Subject.IndexOf(who, StringComparison.OrdinalIgnoreCase) < 0) throw new Exception("signed by " + c.Subject);
            }
            catch (Exception ex)
            {
                try { File.Delete(file); } catch { }
                throw new FriendlyException("The download got mixed up", "A helper file didn't look right, so setup threw it away. Press Try again.", ex.Message, ex);
            }
        }

        void DownloadWithUi(string url, string dest, long size, string sha, string what, CancellationToken? token = null)
        {
            Net.Download(url, dest, size, sha, token ?? ct,
                p => ui.Progress(p.Total > 0 ? (double)p.Have / p.Total : (double?)null, ProgressText(p)),
                f => ui.Progress(f, $"Checking the {what} download… {f * 100:0}%"));
        }

        public static string ProgressText(DlProgress p)
        {
            string amount = p.Total > 0 ? $"{Mb(p.Have)} of {Mb(p.Total)}" : Mb(p.Have);
            switch (p.State)
            {
                case "starting": return "Starting… " + amount;
                case "reconnecting": return "Reconnecting… " + amount;
                case "offline": return "Waiting for the internet… " + amount + " (carries on by itself)";
            }
            string t = amount;
            if (p.Speed > 0) t += " · " + Speed(p.Speed);
            if (p.Speed > 0 && p.Total > p.Have) t += " · " + Eta((p.Total - p.Have) / p.Speed);
            return t;
        }

        public static string Speed(double bps) => bps >= 1048576 ? $"{bps / 1048576:0.0} MB/s" : $"{Math.Max(1, bps / 1024):0} KB/s";
        public static string Mb(long b) => b >= 1L << 30 ? $"{b / (double)(1L << 30):0.00} GB" : $"{b / (double)(1L << 20):0} MB";
        public static string Eta(double s)
        {
            if (s < 60) return "less than a minute left";
            if (s < 3600) return $"about {Math.Ceiling(s / 60):0} min left";
            if (s < 36000) return $"about {s / 3600:0.#} hours left";
            return "many hours left";
        }

        // ---------------------------------------------------------------------------------------- ISO already on the PC?
        [System.Runtime.InteropServices.DllImport("shell32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
        static extern int SHGetKnownFolderPath([System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.LPStruct)] Guid id, uint flags, IntPtr token, out IntPtr path);

        public static string DownloadsFolder()
        {
            try
            {
                if (SHGetKnownFolderPath(new Guid("374DE290-123F-4565-9164-39C4925E467B"), 0, IntPtr.Zero, out var p) == 0)
                {
                    string s = System.Runtime.InteropServices.Marshal.PtrToStringUni(p);
                    System.Runtime.InteropServices.Marshal.FreeCoTaskMem(p);
                    if (!string.IsNullOrEmpty(s)) return s;
                }
            }
            catch { }
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
        }

        /// <summary>Folders where a Yathin OS ISO the user already downloaded may be: Downloads and next to setup.</summary>
        List<string> IsoSearchDirs()
        {
            var dirs = new List<string>();
            if (!string.IsNullOrEmpty(o.IsoSearchDir)) dirs.Add(o.IsoSearchDir);
            dirs.Add(DownloadsFolder());
            try { dirs.Add(Path.GetDirectoryName(System.Diagnostics.Process.GetCurrentProcess().MainModule.FileName)); } catch { }
            return dirs.Where(d => !string.IsNullOrEmpty(d) && Directory.Exists(d) && !string.Equals(Path.GetFullPath(d).TrimEnd('\\'), o.DataDir.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))
                       .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        }

        /// <summary>Files that could be the ISO (right name pattern, exact size), not still being written.</summary>
        IEnumerable<string> IsoCandidates()
        {
            foreach (var d in IsoSearchDirs())
            {
                string[] files;
                try { files = Directory.GetFiles(d, "yathinos-*.iso"); } catch { continue; }
                foreach (var f in files)
                {
                    if (!Regex.IsMatch(Path.GetFileName(f), @"^yathinos-.*amd64.*\.iso$", RegexOptions.IgnoreCase)) continue;
                    try
                    {
                        if (new FileInfo(f).Length != iso.Size) continue;
                        using (new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.Read)) { }   // a browser still writing it holds it open
                    }
                    catch { continue; }
                    yield return f;
                }
            }
        }

        /// <summary>Checks a found file and moves (same drive) or copies it into setup's folder. Null if it isn't the one.</summary>
        string AdoptLocalIso(string f, string path, CancellationToken token, bool showUi)
        {
            if (showUi) ui.Status("Found Yathin OS on your PC…", "Checking the copy in " + Path.GetFileName(Path.GetDirectoryName(f)) + " so it doesn't need downloading again.");
            string got = Net.Sha256File(f, token, showUi ? (Action<double>)(x => ui.Progress(x, $"Checking… {x * 100:0}%")) : null);
            if (got != iso.Sha256) { Log.Info($"found {f} but its SHA-256 is {got}; not it"); return null; }
            try
            {
                if (File.Exists(path)) File.Delete(path);
                if (string.Equals(Path.GetPathRoot(Path.GetFullPath(f)), Path.GetPathRoot(o.DataDir), StringComparison.OrdinalIgnoreCase)) File.Move(f, path);
                else
                {
                    if (showUi) ui.Progress(null, "Copying…");
                    File.Copy(f, path + ".copy", true);
                    if (File.Exists(path)) File.Delete(path);
                    File.Move(path + ".copy", path);
                }
            }
            catch (Exception ex) { Log.Warn($"could not move {f}: {ex.Message}"); return null; }
            File.WriteAllText(path + ".ok", iso.Sha256);
            Log.Info($"using the Yathin OS ISO already on this PC: {f} -> {path}");
            return path;
        }

        // ---------------------------------------------------------------------------------------- 3. the ISO
        string EnsureIso()
        {
            ct.ThrowIfCancellationRequested();
            string path = Path.Combine(o.DataDir, iso.Name), marker = path + ".ok";
            ui.Status("Downloading Yathin OS…", $"Yathin OS {iso.Version ?? ""} is about {Mb(iso.Size)}. You can keep using your PC while it downloads.".Replace("  ", " "));
            ui.Progress(0, "Starting…");
            ui.StepChanged(Step.Download, StepState.Active);
            // The "Yathin OS" machine from the VirtualBox .zip already has this ISO next to it: use that copy in place
            // (checked once) instead of downloading 1.5 GB again
            if (!File.Exists(path) && VBoxManage != null)
            {
                try
                {
                    var vi = VBox.VmInfo(VBoxManage, VmName);
                    string dvd = vi != null && vi.TryGetValue("SATA-1-0", out var d1) ? d1 : null;
                    if (!string.IsNullOrEmpty(dvd) && File.Exists(dvd) && string.Equals(Path.GetFileName(dvd), iso.Name, StringComparison.OrdinalIgnoreCase)
                        && new FileInfo(dvd).Length == iso.Size)
                    {
                        string m2 = dvd + ".ok";
                        if (File.Exists(m2) && File.ReadAllText(m2).Trim() == iso.Sha256) { Log.Info("using the ISO already in the VM: " + dvd); ui.StepChanged(Step.Download, StepState.Done); return dvd; }
                        ui.Status("Checking Yathin OS…", "Making sure the copy already in your Yathin OS machine is complete.");
                        if (Net.Sha256File(dvd, ct, f => ui.Progress(f, $"Checking… {f * 100:0}%")) == iso.Sha256)
                        {
                            try { File.WriteAllText(m2, iso.Sha256); } catch { }
                            Log.Info("using the ISO already in the VM: " + dvd);
                            ui.StepChanged(Step.Download, StepState.Done);
                            return dvd;
                        }
                    }
                }
                catch (OperationCanceledException) { throw; }
                catch (Exception ex) { Log.Warn("VM DVD check: " + ex.Message); }
            }
            if (File.Exists(path))
            {
                if (File.Exists(marker) && File.ReadAllText(marker).Trim() == iso.Sha256 && new FileInfo(path).Length == iso.Size)
                {
                    Log.Info("ISO already downloaded and checked");
                    ui.StepChanged(Step.Download, StepState.Done);
                    return path;
                }
                ui.Status("Checking Yathin OS…", "Making sure the copy already on your PC is complete.");
                string got = Net.Sha256File(path, ct, f => ui.Progress(f, $"Checking… {f * 100:0}%"));
                if (got == iso.Sha256) { File.WriteAllText(marker, iso.Sha256); ui.StepChanged(Step.Download, StepState.Done); return path; }
                Log.Warn($"existing ISO hash {got} != {iso.Sha256}; downloading again");
                File.Delete(path);
                ui.Status("Downloading Yathin OS…", $"About {Mb(iso.Size)}. You can keep using your PC while it downloads.");
            }
            // a copy the user already downloaded (Downloads folder or next to setup): use it instead of downloading again
            foreach (var f in IsoCandidates().ToList())
            {
                ct.ThrowIfCancellationRequested();
                if (AdoptLocalIso(f, path, ct, true) != null) { CleanPart(path); ui.StepChanged(Step.Download, StepState.Done); return path; }
            }
            ui.Status("Downloading Yathin OS…", $"Yathin OS {iso.Version ?? ""} is about {Mb(iso.Size)}. You can keep using your PC while it downloads.".Replace("  ", " "));
            // While it downloads, quietly watch Downloads: if a copy shows up there (e.g. from the web page), use it
            string found = null;
            using (var watch = CancellationTokenSource.CreateLinkedTokenSource(ct))
            {
                var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                var watcher = Task.Run(() =>
                {
                    while (!watch.IsCancellationRequested)
                    {
                        for (int i = 0; i < 50 && !watch.IsCancellationRequested; i++) Thread.Sleep(100);
                        try
                        {
                            foreach (var f in IsoCandidates().ToList())
                            {
                                if (watch.IsCancellationRequested || !seen.Add(f)) continue;
                                string got = Net.Sha256File(f, watch.Token, null);
                                if (got == iso.Sha256) { found = f; Log.Info("a finished copy appeared at " + f + "; using it"); watch.Cancel(); return; }
                            }
                        }
                        catch { }
                    }
                });
                try { DownloadWithUi(iso.Url, path, iso.Size, iso.Sha256, "Yathin OS", watch.Token); }
                catch (OperationCanceledException) when (found != null && !ct.IsCancellationRequested) { }
                finally { watch.Cancel(); try { watcher.Wait(3000); } catch { } }
            }
            if (found != null && !File.Exists(path))
            {
                if (AdoptLocalIso(found, path, ct, true) == null) { DownloadWithUi(iso.Url, path, iso.Size, iso.Sha256, "Yathin OS"); }
                CleanPart(path);
            }
            File.WriteAllText(marker, iso.Sha256);
            Log.Info($"ISO ready: {path}");
            ui.StepChanged(Step.Download, StepState.Done);
            return path;
        }

        static void CleanPart(string path)
        {
            try { File.Delete(path + ".part"); } catch { }
            Dl.DeleteState(path + ".part");
        }

        // ---------------------------------------------------------------------------------------- 4. the virtual machine
        RunResult Vbm(params string[] args) => Proc.Run(VBoxManage, args, 180000);

        void Must(RunResult r, string what)
        {
            if (r.Exit == 0) return;
            throw new FriendlyException("Couldn't build the Yathin OS computer", $"VirtualBox said no while {what}. Press Try again. If it keeps happening, restart the PC first.", r.All);
        }

        static bool Running(Dictionary<string, string> info)
        {
            string st = info != null && info.TryGetValue("VMState", out var s) ? s : "";
            return st == "running" || st == "paused" || st == "starting" || st == "restoring" || st == "stuck" || st == "saving" || st == "stopping";
        }

        /// <summary>CPUs and memory for the VM: half the PC's logical CPUs (at least 2, at most 8; 1 on a 1-CPU PC) and
        /// 4 GB when the PC has 8 GB or more (6 GB from 16 GB), else about half of the PC's memory.</summary>
        public static void VmSize(SysInfo sys, out int cpus, out long memMb)
        {
            int cores = Math.Max(1, sys.Cores);
            cpus = cores < 2 ? 1 : Math.Max(2, Math.Min(8, cores / 2));
            long ramMb = (long)(sys.RamBytes / (1024 * 1024));
            long mem = ramMb >= 15 * 1024 ? 6144 : 4096;
            if (ramMb > 0 && ramMb < 7 * 1024)
            {
                mem = ramMb / 2;
                if (mem < 2048) mem = Math.Min(2048, ramMb - 1536);
                mem = Math.Max(1024, mem / 256 * 256);
            }
            memMb = mem;
        }

        void EnsureVm(string isoPath)
        {
            ct.ThrowIfCancellationRequested();
            ui.StepChanged(Step.Build, StepState.Active);
            ui.Status("Building your Yathin OS computer…", "Making a virtual computer inside VirtualBox, with its own 25 GB disk.");
            ui.Progress(null, "");

            var info = VBox.VmInfo(VBoxManage, VmName);
            if (info == null && File.Exists(VboxFile))
            {
                Log.Info("VM files exist but the VM isn't registered; registering " + VboxFile);
                var rr = Vbm("registervm", VboxFile);
                info = VBox.VmInfo(VBoxManage, VmName);
                if (info == null)
                {
                    string old = VmDir + " (old " + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ")";
                    Log.Warn($"could not register ({rr.All}); moving the old folder to {old}");
                    Directory.Move(VmDir, old);
                }
            }
            bool fresh = false;
            if (info == null)
            {
                if (Directory.Exists(VmDir) && !File.Exists(VboxFile) && File.Exists(VdiFile) == false && Directory.GetFileSystemEntries(VmDir).Length == 0)
                    Directory.Delete(VmDir);
                Directory.CreateDirectory(VmBase);
                Must(Vbm("createvm", "--name", VmName, "--ostype", "Debian_64", "--basefolder", VmBase, "--register"), "making the virtual machine");
                info = VBox.VmInfo(VBoxManage, VmName);
                if (info == null) throw new FriendlyException("Couldn't build the Yathin OS computer", "VirtualBox made the virtual machine but then couldn't find it. Press Try again.");
                fresh = true;
            }
            else Log.Info($"VM \"{VmName}\" already exists (state {info["VMState"]}); reusing it");

            if (Running(info))
            {
                AlreadyRunning = true;
                Log.Info("VM is running; leaving its settings alone");
                VmReady = true;
                ui.StepChanged(Step.Build, StepState.Done);
                MakeShortcuts();
                return;
            }

            // Every run (also on an existing "Yathin OS" machine, whose disk is kept): the settings that make it start fast.
            // 0.2.6 and older made 1-2 CPUs with the host I/O cache off, which read the DVD/disk uncached.
            string vmState = info.TryGetValue("VMState", out var vst) ? vst : "";
            VmSize(Sys, out int cpus, out long mem);
            if (vmState == "saved")
                Log.Warn("VM has a saved state (closed with \"Save the machine state\"); its settings can't change until it is shut down, so they are left alone this time");
            else {
            Log.Info($"VM size: {cpus} CPU, {mem} MB (PC: {Sys.Cores} logical CPUs, {Sys.RamBytes / (1024 * 1024)} MB)");
            if (fresh)
                Must(Vbm("modifyvm", VmName, "--nic1", "nat", "--boot1", "disk", "--boot2", "dvd", "--boot3", "none", "--boot4", "none"), "setting up the virtual machine");
            Must(Vbm("modifyvm", VmName, "--cpus", cpus.ToString(), "--memory", mem.ToString(), "--vram", "128", "--graphicscontroller", "vmsvga"),
                "setting up the virtual machine");
            // speed settings; if one isn't supported by this VirtualBox version, carry on
            // (one option per call: VBoxManage refuses the whole call when it doesn't know one option)
            foreach (var opt in new[] { new[] { "--paravirt-provider", "kvm" }, new[] { "--ioapic", "on" }, new[] { "--pae", "on" },
                                        new[] { "--hwvirtex", "on" }, new[] { "--nested-paging", "on" }, new[] { "--large-pages", "on" },
                                        new[] { "--accelerate-3d", "off" }, new[] { "--nested-hw-virt", "off" } })
            {
                var mr = Vbm("modifyvm", VmName, opt[0], opt[1]);
                if (mr.Exit != 0) Log.Warn($"modifyvm {opt[0]} {opt[1]}: {mr.All}");
            }
            Vbm("modifyvm", VmName, "--usb-ohci", "on", "--usb-ehci", "off", "--usb-xhci", "off", "--mouse", "usbtablet", "--rtc-use-utc", "on", "--clipboard-mode", "bidirectional");
            Vbm("modifyvm", VmName, "--audio-driver", "default", "--audio-controller", "hda", "--audio-enabled", "on", "--audio-out", "on", "--audio-in", "off");
            Vbm("modifyvm", VmName, "--description", "Yathin OS by Yathin Pedamallu, part of Yathin Looops. Press Start: it boots the live system from the DVD. To keep your changes, open \"Install Yathin OS\" and install onto the empty 25 GB disk. Live user: yathin / live.");
            if (info.Keys.Any(k => k.StartsWith("storagecontrollername", StringComparison.OrdinalIgnoreCase) && info[k] == "SATA"))
                Vbm("storagectl", VmName, "--name", "SATA", "--hostiocache", "on");
            info = VBox.VmInfo(VBoxManage, VmName);
            }

            if (!info.Keys.Any(k => k.StartsWith("storagecontrollername", StringComparison.OrdinalIgnoreCase) && info[k] == "SATA"))
                Must(Vbm("storagectl", VmName, "--name", "SATA", "--add", "sata", "--controller", "IntelAhci", "--portcount", "2", "--bootable", "on", "--hostiocache", "on"), "adding the disk controller");

            string disk = info.TryGetValue("SATA-0-0", out var d0) ? d0 : "none";
            if (disk == "none" || disk == "")
            {
                if (!File.Exists(VdiFile))
                    Must(Vbm("createmedium", "disk", "--filename", VdiFile, "--size", "25600", "--format", "VDI", "--variant", "Standard"), "making the 25 GB disk");
                var r = Vbm("storageattach", VmName, "--storagectl", "SATA", "--port", "0", "--device", "0", "--type", "hdd", "--medium", VdiFile);
                if (r.Exit != 0 && File.Exists(VdiFile) && !fresh)
                {
                    string old = Path.ChangeExtension(VdiFile, null) + " (old " + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ").vdi";
                    Log.Warn($"existing disk would not attach; keeping it as {old} and making a new one");
                    Vbm("closemedium", "disk", VdiFile);
                    File.Move(VdiFile, old);
                    Must(Vbm("createmedium", "disk", "--filename", VdiFile, "--size", "25600", "--format", "VDI", "--variant", "Standard"), "making the 25 GB disk");
                    r = Vbm("storageattach", VmName, "--storagectl", "SATA", "--port", "0", "--device", "0", "--type", "hdd", "--medium", VdiFile);
                }
                Must(r, "attaching the 25 GB disk");
            }
            else Log.Info("disk already attached: " + disk);

            string dvd = info.TryGetValue("SATA-1-0", out var d1) ? d1 : "none";
            if (!string.Equals(Path.GetFullPath(dvd == "none" || dvd == "emptydrive" || dvd == "" ? "x:\\none" : dvd), Path.GetFullPath(isoPath), StringComparison.OrdinalIgnoreCase))
            {
                // --tempeject on: the live system ejects its DVD when it shuts down; without this VirtualBox kept the drive empty,
                // so the next start said "Could not read from the boot medium" (0.2.7)
                Must(Vbm("storageattach", VmName, "--storagectl", "SATA", "--port", "1", "--device", "0", "--type", "dvddrive", "--medium", isoPath, "--tempeject", "on"), "putting Yathin OS in the virtual DVD drive");
                if (dvd != "none" && dvd != "emptydrive" && dvd != "" && File.Exists(dvd) && Path.GetDirectoryName(Path.GetFullPath(dvd)).Equals(o.DataDir, StringComparison.OrdinalIgnoreCase)
                    && Regex.IsMatch(Path.GetFileName(dvd), @"^yathinos-.*-amd64\.iso$"))
                {
                    Log.Info("replacing the older Yathin OS DVD " + dvd);
                    Vbm("closemedium", "dvd", dvd);
                    try { File.Delete(dvd); File.Delete(dvd + ".ok"); } catch (Exception ex) { Log.Warn(ex.Message); }
                }
            }
            else
            {
                Log.Info("DVD already holds " + isoPath);
                // machines made by setup 0.2.6 and older: keep the DVD in the drive after the live system ejects it
                Vbm("storageattach", VmName, "--storagectl", "SATA", "--port", "1", "--device", "0", "--type", "dvddrive", "--medium", isoPath, "--tempeject", "on");
            }

            // tidy older Yathin OS downloads nothing uses any more
            foreach (var f in Directory.GetFiles(o.DataDir, "yathinos-*-amd64.iso*"))
            {
                string n = Path.GetFileName(f);
                if (n.StartsWith(Path.GetFileName(isoPath), StringComparison.OrdinalIgnoreCase)) continue;
                try { Vbm("closemedium", "dvd", f); File.Delete(f); Log.Info("removed old " + n); } catch { }
            }

            File.WriteAllText(ReadyMarker, DateTime.Now.ToString("s") + " " + Path.GetFileName(isoPath));
            VmReady = true;
            ui.StepChanged(Step.Build, StepState.Done);
            MakeShortcuts();
        }

        void MakeShortcuts()
        {
            if (o.NoShortcuts) { Log.Info("shortcuts skipped (--no-shortcuts)"); return; }
            try
            {
                string self = System.Diagnostics.Process.GetCurrentProcess().MainModule.FileName;
                string launcher = Path.Combine(o.DataDir, "YathinOS.exe");
                if (!string.Equals(Path.GetFullPath(self), Path.GetFullPath(launcher), StringComparison.OrdinalIgnoreCase))
                {
                    try { File.Copy(self, launcher, true); }
                    catch (IOException ex) { Log.Warn("launcher copy: " + ex.Message + (File.Exists(launcher) ? " (keeping the existing one)" : "")); }
                }
                Shortcuts.Unblock(launcher);
                const string desc = "Start Yathin OS (in VirtualBox)";
                string desk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Yathin OS.lnk");
                string start = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Yathin OS.lnk");
                Shortcuts.Create(desk, launcher, "--start", launcher, desc);
                Shortcuts.Create(start, launcher, "--start", launcher, desc);
                Log.Info($"shortcuts: {desk} ; {start}");
            }
            catch (Exception ex) { Log.Warn("shortcuts failed: " + ex.Message); }
        }

        // ---------------------------------------------------------------------------------------- 5. start it
        void StartVm()
        {
            ct.ThrowIfCancellationRequested();
            ui.StepChanged(Step.Start, StepState.Active);
            ui.Status("Starting Yathin OS…", "A new window opens with Yathin OS inside.");
            ui.Progress(null, "");
            var info = VBox.VmInfo(VBoxManage, VmName);
            if (Running(info))
            {
                AlreadyRunning = true; Started = true;
                Log.Info("VM already running");
                ui.StepChanged(Step.Start, StepState.Done);
                return;
            }
            var r = Vbm("startvm", VmName, "--type", o.StartType);
            if (r.Exit == 0)
            {
                // a start that fails a moment later (e.g. no virtualization) shows up as "aborted"
                for (int i = 0; i < 16; i++)
                {
                    Thread.Sleep(500);
                    info = VBox.VmInfo(VBoxManage, VmName);
                    if (info != null && info.TryGetValue("VMState", out var st) && (st == "aborted" || st == "poweroff")) { r.Exit = 1; r.Err = "VM state after start: " + st + "\n" + LogTail(info); break; }
                }
            }
            if (r.Exit != 0) throw StartError(r.All);
            Started = true;
            Log.Info("VM started");
            ui.StepChanged(Step.Start, StepState.Done);
        }

        static string LogTail(Dictionary<string, string> info)
        {
            try
            {
                string cfg = info["CfgFile"];
                string log = Path.Combine(Path.GetDirectoryName(cfg), "Logs", "VBox.log");
                var lines = File.ReadAllLines(log).Where(l => Regex.IsMatch(l, "VERR_|error|fail", RegexOptions.IgnoreCase)).ToList();
                return string.Join("\n", lines.Skip(Math.Max(0, lines.Count - 12)));
            }
            catch { return ""; }
        }

        static FriendlyException StartError(string err)
        {
            Log.Error("start failed: " + err);
            bool Has(params string[] s) => s.Any(x => err.IndexOf(x, StringComparison.OrdinalIgnoreCase) >= 0);
            if (Has("VERR_VMX_MSR_ALL_VMX_DISABLED", "VERR_SVM_DISABLED", "VERR_VMX_MSR_VMX_DISABLED", "VT-x is disabled", "AMD-V is disabled"))
                return new FriendlyException("One switch needs turning on first", "Yathin OS is all set up, but it can't start until the PC's virtualization switch is turned on.", err) { Help = VtOffNotice(false) };
            if (Has("VERR_VMX_NO_VMX", "VERR_SVM_NO_SVM"))
                return new FriendlyException("This PC can't run virtual machines", "This PC's processor doesn't offer virtualization (or it is hidden), so VirtualBox can't start Yathin OS. You can still try Yathin OS in your web browser at yathinlooops.pages.dev/os/try/.", err);
            if (Has("VERR_NEM", "Hyper-V", "VERR_VMX_IN_VMX_ROOT_MODE", "VERR_SVM_IN_USE"))
                return new FriendlyException("Windows is holding the virtualization switch",
                    "Yathin OS is all set up, but another virtual-machine feature on Windows (Hyper-V, WSL 2 or Memory integrity) is blocking it. A grown-up can turn those off and restart the PC, then press Try again.", err)
                { Help = new Notice { Title = "Settings that can help", Body = "Turn off Memory integrity, and untick Hyper-V, Virtual Machine Platform and Windows Hypervisor Platform. Then restart the PC.", Buttons = { new NoticeButton("Open Core isolation settings", "windowsdefender://coreisolation"), new NoticeButton("Open the features list", "optionalfeatures.exe") } } };
            if (Has("VERR_SUP_", "VERR_VM_DRIVER", "supR3HardenedWinRespawn", "vboxsup", "VERR_NTDLL"))
                return new FriendlyException("VirtualBox needs a restart", "Yathin OS is all set up. VirtualBox's driver isn't running yet, which a restart usually fixes. Restart the PC, then double-click “Yathin OS” on your desktop.", err);
            return new FriendlyException("Yathin OS didn't start", "Yathin OS is all set up, but VirtualBox couldn't start it. Press Try again. If it keeps happening, restart the PC and double-click “Yathin OS” on your desktop.", err);
        }
    }
}
