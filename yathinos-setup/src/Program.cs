// Yathin OS one-click setup for Windows PCs. Part of Yathin Looops, made by Yathin Pedamallu (a 10-year-old).
//
// YathinOSSetup.exe                 friendly window: check the PC, install VirtualBox if needed, download the
//                                   Yathin OS ISO, build the "Yathin OS" virtual machine, add shortcuts, start it.
// YathinOS.exe --start              what the desktop / Start menu shortcut runs: just starts the VM (or repairs).
// --headless                        same steps, no window (CI); log in <data dir>\setup.log, exit code 0/1/2
// --no-start                        do everything except starting the VM
// --start-type gui|headless         how to start the VM (default gui)
// --data-dir <dir>                  instead of %LOCALAPPDATA%\YathinOS
// --min-free-gb <n>                 free space needed before downloading (default 30)
// --no-shortcuts                    don't add the desktop / Start menu shortcuts
// --auto-close <seconds>            close the window that many seconds after finishing (CI)
// --screenshot <file.png>           save pictures of the window as it goes (CI)
// --install-prereqs --vcredist <exe> --vbox <exe> --result <file>   (internal: the one elevated step)
using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using System.Windows.Forms;

namespace YathinOS
{
    public class Options
    {
        public bool Headless, NoStart, StartOnly, NoShortcuts, InstallPrereqs, ForceHelper;
        public string StartType = "gui", DataDir, VcRedist, VBoxInstaller, ResultFile, Screenshot;
        // self-update (see SelfUpdate.cs)
        public bool NoSelfUpdate, Updated;
        public int WaitPid;
        public string Replace, UpdateSource, UpdateSha;
        // tests
        public string DownloadTestUrl, DownloadTestDest, DownloadTestSha, IsoSearchDir;
        public long DownloadTestSize;
        public double Scale;
        public double MinFreeGb = 30;
        public int AutoClose = -1;

        public static Options Parse(string[] args)
        {
            var o = new Options();
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i].ToLowerInvariant();
                string Next() => i + 1 < args.Length ? args[++i] : "";
                switch (a)
                {
                    case "--headless": o.Headless = true; break;
                    case "--no-start": o.NoStart = true; break;
                    case "--start": o.StartOnly = true; break;
                    case "--start-type": o.StartType = Next().ToLowerInvariant() == "headless" ? "headless" : "gui"; break;
                    case "--data-dir": o.DataDir = Next(); break;
                    case "--min-free-gb": double.TryParse(Next(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out o.MinFreeGb); break;
                    case "--no-shortcuts": o.NoShortcuts = true; break;
                    case "--auto-close": int.TryParse(Next(), out o.AutoClose); break;
                    case "--screenshot": o.Screenshot = Next(); break;
                    case "--install-prereqs": o.InstallPrereqs = true; break;
                    case "--force-helper": o.ForceHelper = true; break;   // CI: use the runas helper even when already admin
                    case "--vcredist": o.VcRedist = Next(); break;
                    case "--vbox": o.VBoxInstaller = Next(); break;
                    case "--result": o.ResultFile = Next(); break;
                    case "--no-self-update": o.NoSelfUpdate = true; break;
                    case "--updated": o.Updated = true; break;
                    case "--wait-pid": int.TryParse(Next(), out o.WaitPid); break;
                    case "--replace": o.Replace = Next(); break;
                    case "--update-source": o.UpdateSource = Next(); break;
                    case "--update-sha": o.UpdateSha = Next(); break;
                    case "--download-test": o.DownloadTestUrl = Next(); o.DownloadTestDest = Next(); break;
                    case "--sha": o.DownloadTestSha = Next(); break;
                    case "--size": long.TryParse(Next(), out o.DownloadTestSize); break;
                    case "--single": Dl.ForceSingle = true; break;
                    case "--connections": int.TryParse(Next(), out Dl.Connections); break;
                    case "--throttle-kbps": { long k; long.TryParse(Next(), out k); Dl.TestThrottleBps = k * 1024; break; }
                    case "--stall-test": { long m; long.TryParse(Next(), out m); Dl.TestStallAt = m << 20; break; }
                    case "--give-up-seconds": int.TryParse(Next(), out Dl.GiveUpSeconds); break;
                    case "--iso-search-dir": o.IsoSearchDir = Next(); break;
                    case "--scale": double.TryParse(Next(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out o.Scale); break;
                }
            }
            if (string.IsNullOrEmpty(o.DataDir))
                o.DataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "YathinOS");
            o.DataDir = Path.GetFullPath(o.DataDir);
            return o;
        }
    }

    static class Program
    {
        static void CleanUpdates(Options o)
        {
            try
            {
                string dir = Path.Combine(o.DataDir, "update");
                if (!Directory.Exists(dir)) return;
                string self = System.Diagnostics.Process.GetCurrentProcess().MainModule.FileName;
                foreach (var f in Directory.GetFiles(dir))
                    if (!string.Equals(Path.GetFullPath(f), Path.GetFullPath(self), StringComparison.OrdinalIgnoreCase)) { try { File.Delete(f); } catch { } }
            }
            catch { }
        }

        [STAThread]
        static int Main(string[] args)
        {
            var o = Options.Parse(args);
            Net.Init();

            if (o.InstallPrereqs)                  // the elevated helper: install, write the result, exit
                return Prereqs.RunElevatedHelper(o);

            try { Directory.CreateDirectory(o.DataDir); } catch { }
            Log.Open(Path.Combine(o.DataDir, "setup.log"));
            Log.Info($"Yathin OS Setup {typeof(Program).Assembly.GetName().Version} args: {string.Join(" ", args)}");
            Log.Info($"Windows {Environment.OSVersion.Version}, 64-bit OS: {Environment.Is64BitOperatingSystem}, 64-bit process: {Environment.Is64BitProcess}, admin: {Prereqs.IsAdmin()}");

            if (o.Updated) SelfUpdate.FinishUpdate(o);
            else CleanUpdates(o);

            if (o.DownloadTestUrl != null)
                return HeadlessRunner.DownloadTest(o);
            if (o.Headless)
            {
                // CI runs headless with --no-self-update; a headless run asked to update (test) does it here
                if (!o.NoSelfUpdate && SelfUpdate.TryRelaunch(o, args, CancellationToken.None)) return 0;
                return HeadlessRunner.Run(o);
            }

            bool created;
            using (var mutex = new Mutex(true, @"Local\YathinOSSetup", out created))
            {
                if (!created)
                {
                    Log.Info("another copy is already open");
                    if (!o.StartOnly)
                        MessageBox.Show("Yathin OS Setup is already open. Look for its window.", "Yathin OS Setup",
                            MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return 0;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                if (o.StartOnly)
                {
                    var lf = new LaunchForm(o, args);
                    Application.Run(lf);
                    if (!lf.NeedsSetup) return 0;
                    o.StartOnly = false;
                    o.NoSelfUpdate = true;   // the launcher already checked
                }
                var f = new MainForm(o, args);
                Application.Run(f);
                return f.ExitCode;
            }
        }
    }

    static class HeadlessRunner
    {
        /// <summary>--download-test URL DEST [--sha X] [--size N] [--single] [--connections N] [--throttle-kbps N] [--stall-test MB]</summary>
        public static int DownloadTest(Options o)
        {
            var sw = System.Diagnostics.Stopwatch.StartNew();
            string last = "";
            long lastLog = 0;
            try
            {
                Net.Download(o.DownloadTestUrl, o.DownloadTestDest, o.DownloadTestSize, o.DownloadTestSha, CancellationToken.None,
                    p =>
                    {
                        string t = Engine.ProgressText(p);
                        if (sw.ElapsedMilliseconds - lastLog >= 5000 || (p.State != "downloading" && t != last)) { lastLog = sw.ElapsedMilliseconds; Log.Info("[progress] " + t); Console.WriteLine(t); }
                        last = t;
                    }, null);
                double s = sw.Elapsed.TotalSeconds;
                long len = new FileInfo(o.DownloadTestDest).Length;
                Log.Info($"DOWNLOAD-TEST OK {len} bytes in {s:0.0} s = {len / s / 1048576:0.0} MB/s");
                File.WriteAllText(Path.Combine(o.DataDir, "result.txt"), $"ok {len} {s:0.0}\n");
                return 0;
            }
            catch (Exception ex)
            {
                Log.Error("DOWNLOAD-TEST FAILED: " + ex);
                File.WriteAllText(Path.Combine(o.DataDir, "result.txt"), "failed\n" + ex.Message + "\n");
                return 1;
            }
        }

        class LogUi : IUi
        {
            public void StepChanged(Step s, StepState st) => Log.Info($"[step] {s}: {st}");
            public void Status(string headline, string detail) => Log.Info($"[status] {headline} | {detail}");
            string lastP = "";
            public void Progress(double? fraction, string text)
            {
                string p = fraction.HasValue ? ((int)(fraction.Value * 10) * 10) + "%" : "…";
                if (p != lastP) { lastP = p; Log.Info($"[progress] {p} {text}"); }
            }
            public void ShowNotice(Notice n) => Log.Info($"[notice] {n.Title}: {n.Body.Replace("\n", " ")}");
            public System.Threading.Tasks.Task<string> AskAsync(Notice n)
            {
                Log.Info($"[ask] {n.Title}: {n.Body.Replace("\n", " ")} -> continuing (headless)");
                return System.Threading.Tasks.Task.FromResult("anyway");
            }
            public void SetCancellable(bool can) { }
        }

        public static int Run(Options o)
        {
            var eng = new Engine(o, new LogUi(), CancellationToken.None);
            try
            {
                eng.RunAsync().GetAwaiter().GetResult();
                Log.Info("RESULT: OK" + (o.NoStart ? " (not started: --no-start)" : eng.Started ? " (VM started)" : ""));
                File.WriteAllText(Path.Combine(o.DataDir, "result.txt"), "ok\n");
                return 0;
            }
            catch (FriendlyException fe)
            {
                Log.Error($"RESULT: FAILED: {fe.Title}: {fe.Message} {fe.Detail}");
                File.WriteAllText(Path.Combine(o.DataDir, "result.txt"), $"failed\n{fe.Title}\n{fe.Message}\n{fe.Detail}\n");
                return eng.VmReady ? 3 : 1;   // 3 = everything set up but the VM did not start
            }
            catch (Exception ex)
            {
                Log.Error("RESULT: FAILED: " + ex);
                File.WriteAllText(Path.Combine(o.DataDir, "result.txt"), "failed\n" + ex + "\n");
                return 1;
            }
        }
    }

    public static class Log
    {
        static readonly object L = new object();
        static string path;
        public static string PathName => path;
        public static void Open(string p) { path = p; Info("----"); }
        static void W(string lvl, string msg)
        {
            lock (L)
            {
                try { if (path != null) File.AppendAllText(path, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {lvl} {msg}\r\n"); } catch { }
            }
        }
        public static void Info(string m) => W("INFO ", m);
        public static void Warn(string m) => W("WARN ", m);
        public static void Error(string m) => W("ERROR", m);
    }
}
