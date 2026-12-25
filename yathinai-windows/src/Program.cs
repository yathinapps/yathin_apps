// Yathin AI for Windows. Part of Yathin Looops, made by Yathin Pedamallu (a 10-year-old).
//
// A small window around https://yathinlooops.pages.dev/yathinai/ . No installer and no admin:
//   first run      copies itself to %LOCALAPPDATA%\YathinAI\YathinAI.exe, adds Start menu + desktop
//                  shortcuts, then opens from there
//   sign-in        kept in %LOCALAPPDATA%\YathinAI\WebView2 (the page's own storage)
//   updates        checks the yathinai-windows release on start; a newer exe is checked (SHA-256),
//                  swapped in and the app restarts
//
// Options (mostly for the CI test):
//   --data-dir <dir>      instead of %LOCALAPPDATA%\YathinAI
//   --url <url>           page to open (default the live Yathin AI page)
//   --no-install          run from where it is (no copy, no relaunch)
//   --no-shortcuts        don't add shortcuts
//   --no-update           don't look for updates
//   --update-feed <url|dir>  where YathinAI.version.txt + YathinAI.exe live (default the GitHub release)
//   --exit-after <sec>    close by itself (CI)
//   --screenshot <png>    save a picture of the page once it has loaded (CI)
//   --eval <js>           run this in the page once it has loaded and log the answer (CI)
//   --google-test         open Google's sign-in in the in-app popup and log what Google answers (CI)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;

namespace YathinAI
{
    public class Options
    {
        public string DataDir, Url = "https://yathinlooops.pages.dev/yathinai/", Feed = BuildInfo.Feed, Screenshot, Eval;
        public bool NoInstall, NoShortcuts, NoUpdate, GoogleTest;
        public int ExitAfter = -1;
        public List<string> Raw = new List<string>();

        public static Options Parse(string[] args)
        {
            var o = new Options();
            o.Raw.AddRange(args);
            for (int i = 0; i < args.Length; i++)
            {
                string Next() => i + 1 < args.Length ? args[++i] : "";
                switch (args[i].ToLowerInvariant())
                {
                    case "--data-dir": o.DataDir = Next(); break;
                    case "--url": o.Url = Next(); break;
                    case "--no-install": o.NoInstall = true; break;
                    case "--no-shortcuts": o.NoShortcuts = true; break;
                    case "--no-update": o.NoUpdate = true; break;
                    case "--update-feed": o.Feed = Next(); break;
                    case "--exit-after": int.TryParse(Next(), out o.ExitAfter); break;
                    case "--screenshot": o.Screenshot = Next(); break;
                    case "--google-test": o.GoogleTest = true; break;
                    case "--eval": o.Eval = Next(); break;
                }
            }
            if (string.IsNullOrEmpty(o.DataDir))
                o.DataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "YathinAI");
            o.DataDir = Path.GetFullPath(o.DataDir);
            return o;
        }

        public string InstalledExe => Path.Combine(DataDir, "YathinAI.exe");

        public static string Quote(IEnumerable<string> args) =>
            string.Join(" ", args.Select(a => a.Length > 0 && a.IndexOfAny(new[] { ' ', '\t', '"' }) < 0 ? a : "\"" + a.Replace("\"", "\\\"") + "\""));
    }

    static class Log
    {
        static string file;
        static readonly object gate = new object();
        public static void Init(string dir) { Directory.CreateDirectory(dir); file = Path.Combine(dir, "app.log"); try { if (File.Exists(file) && new FileInfo(file).Length > 512 * 1024) File.Delete(file); } catch { } }
        public static void W(string s)
        {
            string line = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " [" + Process.GetCurrentProcess().Id + "] " + s;
            try { lock (gate) File.AppendAllText(file, line + Environment.NewLine); } catch { }
        }
    }

    static class Program
    {
        public static Options Opt;
        public static string ExePath;
        public static bool RestartRequested;
        static Mutex single;

        [STAThread]
        static int Main(string[] args)
        {
            Opt = Options.Parse(args);
            Log.Init(Opt.DataDir);
            ExePath = Assembly.GetExecutingAssembly().Location;
            Log.W($"start build {BuildInfo.Build} exe {ExePath} args {Options.Quote(args)}");
            try { ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12 | (SecurityProtocolType)12288; } catch { ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12; }
            AppDomain.CurrentDomain.AssemblyResolve += ResolveEmbedded;
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try { return Run(); }
            catch (Exception e)
            {
                Log.W("crash: " + e);
                MessageBox.Show("Yathin AI couldn't start. Please open it again.", "Yathin AI", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return 1;
            }
        }

        static int Run()
        {
            // 1) First run from Downloads (or anywhere else): copy into %LOCALAPPDATA%\YathinAI and open from there.
            bool installed = SamePath(ExePath, Opt.InstalledExe);
            if (!installed && !Opt.NoInstall)
            {
                if (Install()) return Relaunch(Opt.InstalledExe, Opt.Raw);
                Log.W("install copy failed; running from here");
            }
            CleanupOld();

            // 2) One window only: a second launch brings the open window to the front.
            string id = "YathinAI." + Hash(Opt.DataDir.ToLowerInvariant()).Substring(0, 16);
            single = new Mutex(true, "Local\\" + id + ".app", out bool first);
            if (!first)
            {
                Log.W("second launch: asking the open window to come forward");
                try { using (var ev = EventWaitHandle.OpenExisting("Local\\" + id + ".show")) ev.Set(); } catch (Exception e) { Log.W("signal failed: " + e.Message); }
                return 0;
            }
            var showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\" + id + ".show");

            if (!Opt.NoShortcuts && (installed || Opt.NoInstall)) Shortcuts.EnsureOnce(Opt, installed ? Opt.InstalledExe : ExePath);

            // 3) The WebView2 SDK lives inside this exe.
            PrepareLoader();
            if (!Runtime.Ensure()) return 2;

            int code = RunWindow(showEvent);
            single.ReleaseMutex();
            single.Dispose();
            if (RestartRequested)
            {
                string exe = File.Exists(Opt.InstalledExe) ? Opt.InstalledExe : ExePath;
                Log.W("restarting into " + exe);
                Process.Start(new ProcessStartInfo(exe, Options.Quote(Opt.Raw.Where(a => a != "--from-update"))) { UseShellExecute = false });
            }
            return code;
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        static int RunWindow(EventWaitHandle showEvent)
        {
            var f = new MainForm(Opt, showEvent);
            Application.Run(f);
            return 0;
        }

        static bool SamePath(string a, string b)
        {
            try { return string.Equals(Path.GetFullPath(a).TrimEnd('\\'), Path.GetFullPath(b).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase); } catch { return false; }
        }

        static bool Install()
        {
            try
            {
                Directory.CreateDirectory(Opt.DataDir);
                string dst = Opt.InstalledExe;
                if (File.Exists(dst))
                {
                    int have = FileBuild(dst);
                    if (have > BuildInfo.Build) { Log.W($"installed copy is newer (build {have}); using it"); return true; }
                    if (FileHash(dst) == FileHash(ExePath)) { Log.W("installed copy is the same"); return true; }
                    try { File.Delete(dst + ".old"); } catch { }
                    File.Move(dst, dst + ".old");   // works even while the old one is running
                }
                File.Copy(ExePath, dst + ".tmp", true);
                File.Move(dst + ".tmp", dst);
                Unblock(dst);
                Log.W("installed to " + dst);
                return true;
            }
            catch (Exception e) { Log.W("install: " + e.Message); return false; }
        }

        public static int FileBuild(string exe)
        {
            try { return FileVersionInfo.GetVersionInfo(exe).FileBuildPart; } catch { return 0; }
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool DeleteFile(string path);
        // Drop the "downloaded from the internet" mark from our own copy, so Windows doesn't ask again.
        public static void Unblock(string path) { try { DeleteFile(path + ":Zone.Identifier"); } catch { } }

        static int Relaunch(string exe, IEnumerable<string> args)
        {
            Log.W("opening the installed copy " + exe);
            Process.Start(new ProcessStartInfo(exe, Options.Quote(args)) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(exe) });
            return 0;
        }

        static void CleanupOld()
        {
            foreach (var f in new[] { Opt.InstalledExe + ".old", Opt.InstalledExe + ".new", Opt.InstalledExe + ".tmp" })
                for (int i = 0; i < 10 && File.Exists(f); i++) { try { File.Delete(f); Log.W("removed " + Path.GetFileName(f)); } catch { Thread.Sleep(300); } }
        }

        public static string Hash(string s)
        {
            using (var h = SHA256.Create()) return BitConverter.ToString(h.ComputeHash(System.Text.Encoding.UTF8.GetBytes(s))).Replace("-", "").ToLowerInvariant();
        }
        public static string FileHash(string path)
        {
            using (var h = SHA256.Create()) using (var f = File.OpenRead(path)) return BitConverter.ToString(h.ComputeHash(f)).Replace("-", "").ToLowerInvariant();
        }

        static byte[] Res(string name)
        {
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            {
                if (s == null) return null;
                var m = new MemoryStream(); s.CopyTo(m); return m.ToArray();
            }
        }

        static readonly Dictionary<string, Assembly> loaded = new Dictionary<string, Assembly>();
        static Assembly ResolveEmbedded(object sender, ResolveEventArgs e)
        {
            string n = new AssemblyName(e.Name).Name;
            string res = n == "Microsoft.Web.WebView2.Core" ? "wv2.core.dll" : n == "Microsoft.Web.WebView2.WinForms" ? "wv2.winforms.dll" : null;
            if (res == null) return null;
            lock (loaded)
            {
                if (loaded.TryGetValue(res, out var a)) return a;
                var bytes = Res(res);
                if (bytes == null) return null;
                a = Assembly.Load(bytes);
                loaded[res] = a;
                return a;
            }
        }

        public static string LoaderDir;
        // The native WebView2Loader.dll can't load from memory: unpack the one for this CPU next to our data.
        static void PrepareLoader()
        {
            string pa = (Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE") ?? "").ToUpperInvariant();
            string arch = pa == "ARM64" ? "arm64" : Environment.Is64BitProcess ? "x64" : "x86";
            var bytes = Res("loader." + arch + ".dll");
            LoaderDir = Path.Combine(Opt.DataDir, "runtime", BuildInfo.Build + "-" + arch);
            string dll = Path.Combine(LoaderDir, "WebView2Loader.dll");
            try
            {
                Directory.CreateDirectory(LoaderDir);
                if (!File.Exists(dll) || new FileInfo(dll).Length != bytes.Length) File.WriteAllBytes(dll, bytes);
            }
            catch (Exception e) { Log.W("loader unpack: " + e.Message); }
            // old builds' folders
            try
            {
                foreach (var d in Directory.GetDirectories(Path.Combine(Opt.DataDir, "runtime")))
                    if (!SamePath(d, LoaderDir)) try { Directory.Delete(d, true); } catch { }
            }
            catch { }
            SetLoaderFolder(LoaderDir);
            Log.W("loader " + arch + " in " + LoaderDir);
        }
        [MethodImpl(MethodImplOptions.NoInlining)]
        static void SetLoaderFolder(string dir) { Microsoft.Web.WebView2.Core.CoreWebView2Environment.SetLoaderDllFolderPath(dir); }
    }

    // Start menu + desktop shortcuts, made once. If someone deletes one later, it stays deleted.
    static class Shortcuts
    {
        public static void EnsureOnce(Options o, string target)
        {
            string marker = Path.Combine(o.DataDir, "shortcuts.done");
            string desk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Yathin AI.lnk");
            string start = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Yathin AI.lnk");
            if (File.Exists(marker))
            {
                // keep existing shortcuts pointing at the installed copy
                foreach (var l in new[] { desk, start }) if (File.Exists(l)) try { Make(l, target); } catch { }
                return;
            }
            foreach (var l in new[] { start, desk })
            {
                try { Make(l, target); Log.W("shortcut " + l); } catch (Exception e) { Log.W("shortcut failed " + l + ": " + e.Message); }
            }
            try { File.WriteAllText(marker, DateTime.Now.ToString("s")); } catch { }
        }

        static void Make(string lnk, string target)
        {
            var t = Type.GetTypeFromProgID("WScript.Shell");
            dynamic sh = Activator.CreateInstance(t);
            dynamic s = sh.CreateShortcut(lnk);
            s.TargetPath = target;
            s.WorkingDirectory = Path.GetDirectoryName(target);
            s.IconLocation = target + ",0";
            s.Description = "Yathin AI - free AI by Yathin Pedamallu";
            s.Save();
            Marshal.FinalReleaseComObject(s);
            Marshal.FinalReleaseComObject(sh);
        }
    }
}
