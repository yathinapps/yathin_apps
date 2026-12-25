// The web engine Yathin AI's window uses (WebView2 Runtime) comes with Windows 10/11. On the rare PC without it,
// fetch the small official evergreen bootstrapper and install it silently for this user (no admin), once.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.CompilerServices;
using System.Threading;
using System.Windows.Forms;

namespace YathinAI
{
    static class Runtime
    {
        const string Bootstrapper = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

        [MethodImpl(MethodImplOptions.NoInlining)]
        public static string Version()
        {
            try { return Microsoft.Web.WebView2.Core.CoreWebView2Environment.GetAvailableBrowserVersionString(); }
            catch (Exception e) { Log.W("engine check: " + e.GetType().Name + ": " + e.Message); return null; }
        }

        public static bool Ensure()
        {
            string v = Version();
            if (!string.IsNullOrEmpty(v)) { Log.W("engine " + v); return true; }
            Log.W("engine missing: installing it for this user");
            bool ok = false;
            using (var f = new Form
            {
                Text = "Yathin AI",
                FormBorderStyle = FormBorderStyle.FixedDialog,
                MaximizeBox = false, MinimizeBox = true,
                StartPosition = FormStartPosition.CenterScreen,
                ClientSize = new Size(420, 110),
                Icon = MainForm.AppIcon(),
                BackColor = Color.White
            })
            {
                var l = new Label { Text = "Getting Yathin AI ready (one time, about a minute)…", AutoSize = false, Dock = DockStyle.Top, Height = 54, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 10.5f) };
                var p = new ProgressBar { Style = ProgressBarStyle.Marquee, Dock = DockStyle.Top, Height = 14, MarqueeAnimationSpeed = 30 };
                var pad = new Panel { Dock = DockStyle.Fill, Padding = new Padding(30, 0, 30, 0) };
                pad.Controls.Add(p);
                f.Controls.Add(pad); f.Controls.Add(l);
                f.Shown += (s, e) => new Thread(() =>
                {
                    ok = Install();
                    try { f.BeginInvoke((Action)(() => f.Close())); } catch { }
                }) { IsBackground = true }.Start();
                Application.Run(f);
            }
            if (ok && !string.IsNullOrEmpty(Version())) return true;
            MessageBox.Show("Yathin AI couldn't finish setting up. Please check your internet and open it again.", "Yathin AI", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return false;
        }

        static bool Install()
        {
            string exe = Path.Combine(Path.GetTempPath(), "yathinai-engine-setup.exe");
            try
            {
                using (var wc = new WebClient()) wc.DownloadFile(Bootstrapper, exe);
                Log.W("bootstrapper " + new FileInfo(exe).Length + " bytes");
                var p = Process.Start(new ProcessStartInfo(exe, "/silent /install") { UseShellExecute = false, CreateNoWindow = true });
                if (!p.WaitForExit(10 * 60 * 1000)) { Log.W("bootstrapper still running after 10 min"); return false; }
                Log.W("bootstrapper exit " + p.ExitCode);
                return true;
            }
            catch (Exception e) { Log.W("engine install: " + e.Message); return false; }
            finally { try { File.Delete(exe); } catch { } }
        }
    }
}
