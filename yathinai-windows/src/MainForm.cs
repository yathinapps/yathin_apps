// The Yathin AI window: the live page in a WebView2, with sign-in kept, outside links in the default browser,
// Google sign-in popups in a small in-app window, and a "Restart" bar when an update is waiting.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace YathinAI
{
    public class MainForm : Form
    {
        public const string Host = "yathinlooops.pages.dev";
        readonly Options opt;
        readonly WebView2 web;
        readonly Panel bar;
        readonly Label barText;
        readonly Label status;
        public CoreWebView2Environment Env;
        readonly DateTime started = DateTime.Now;
        bool firstLoadDone, interacted, updateReady;
        public readonly List<PopupForm> Popups = new List<PopupForm>();
        System.Windows.Forms.Timer updateTimer;

        public static Icon AppIcon()
        {
            using (var s = typeof(MainForm).Assembly.GetManifestResourceStream("yathinai.ico")) return s == null ? null : new Icon(s);
        }

        public MainForm(Options o, EventWaitHandle showEvent)
        {
            opt = o;
            Text = "Yathin AI";
            Icon = AppIcon();
            BackColor = Color.FromArgb(0xfb, 0xf6, 0xff);
            MinimumSize = new Size(420, 480);
            StartPosition = FormStartPosition.Manual;
            RestoreBounds_();

            web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
            status = new Label { Text = "Opening Yathin AI…", Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 12f), ForeColor = Color.FromArgb(0x6b, 0x72, 0x80) };

            bar = new Panel { Dock = DockStyle.Top, Height = 40, BackColor = Color.FromArgb(0xf3, 0xe8, 0xff), Visible = false, Padding = new Padding(12, 0, 8, 0) };
            barText = new Label { Text = "A new Yathin AI is ready.", Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleLeft, Font = new Font("Segoe UI", 10f) };
            var restart = new Button { Text = "Restart", Dock = DockStyle.Right, Width = 90, FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(0x7c, 0x3a, 0xed), ForeColor = Color.White, Font = new Font("Segoe UI", 9.5f, FontStyle.Bold) };
            restart.FlatAppearance.BorderSize = 0;
            restart.Click += (s, e) => { Program.RestartRequested = true; Close(); };
            var later = new Button { Text = "Later", Dock = DockStyle.Right, Width = 70, FlatStyle = FlatStyle.Flat, Font = new Font("Segoe UI", 9.5f) };
            later.FlatAppearance.BorderSize = 0;
            later.Click += (s, e) => bar.Visible = false;
            bar.Controls.Add(barText); bar.Controls.Add(later); bar.Controls.Add(restart);

            Controls.Add(status);
            Controls.Add(web);
            Controls.Add(bar);
            web.Visible = false;

            // A second launch of YathinAI.exe signals this event: bring this window to the front.
            new Thread(() =>
            {
                while (true)
                {
                    showEvent.WaitOne();
                    try { BeginInvoke((Action)BringForward); } catch { return; }
                }
            }) { IsBackground = true, Name = "show-listener" }.Start();

            if (opt.ExitAfter > 0)
            {
                var t = new System.Windows.Forms.Timer { Interval = opt.ExitAfter * 1000 };
                t.Tick += (s, e) => { t.Stop(); Log.W("exit-after reached"); Close(); };
                t.Start();
            }
        }

        void BringForward()
        {
            Log.W("brought to front by a second launch");
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Show();
            bool top = TopMost; TopMost = true; TopMost = top;
            Activate();
        }

        protected override async void OnLoad(EventArgs e)
        {
            base.OnLoad(e);
            try { await Init(); }
            catch (Exception x)
            {
                Log.W("webview init failed: " + x);
                status.Text = "Yathin AI couldn't open its window. Please close it and open it again.";
            }
        }

        async Task Init()
        {
            string udf = Path.Combine(opt.DataDir, "WebView2");
            var eo = new CoreWebView2EnvironmentOptions { AllowSingleSignOnUsingOSPrimaryAccount = false };
            Env = await CoreWebView2Environment.CreateAsync(null, udf, eo);
            await web.EnsureCoreWebView2Async(Env);
            var cw = web.CoreWebView2;
            Log.W("webview ready, engine " + Env.BrowserVersionString + ", data " + udf);
            var st = cw.Settings;
            st.IsStatusBarEnabled = false;
            st.AreDevToolsEnabled = false;
            st.IsZoomControlEnabled = true;
            st.AreBrowserAcceleratorKeysEnabled = true;
            try { st.IsPasswordAutosaveEnabled = true; st.IsGeneralAutofillEnabled = true; } catch { }

            await cw.AddScriptToExecuteOnDocumentCreatedAsync(
                "(function(){if(location.hostname!=='" + Host + "')return;try{window.yaiApp={platform:'windows',build:" + BuildInfo.Build + "};" +
                "var f=function(){try{window.chrome.webview.postMessage('used')}catch(e){}removeEventListener('keydown',f,true);removeEventListener('pointerdown',f,true)};" +
                "addEventListener('keydown',f,true);addEventListener('pointerdown',f,true)}catch(e){}})();");
            cw.WebMessageReceived += (s, a) => { if (a.TryGetWebMessageAsString() == "used") interacted = true; };

            cw.NavigationStarting += (s, a) =>
            {
                if (!a.IsUserInitiated && a.Uri.StartsWith("data:")) return;
                if (InApp(a.Uri) || IsGoogleAuth(a.Uri)) return;
                a.Cancel = true;
                OpenExternal(a.Uri);
            };
            cw.NewWindowRequested += OnNewWindow;
            cw.WindowCloseRequested += (s, a) => Close();
            cw.DocumentTitleChanged += (s, a) => Log.W("page title: " + cw.DocumentTitle);
            cw.PermissionRequested += (s, a) =>
            {
                // the page's own copy/paste buttons: no extra question
                if (a.PermissionKind == CoreWebView2PermissionKind.ClipboardRead && InApp(a.Uri)) a.State = CoreWebView2PermissionState.Allow;
            };
            cw.NavigationCompleted += OnNavigationCompleted;
            cw.ProcessFailed += (s, a) => { Log.W("web process failed: " + a.ProcessFailedKind); if (a.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited || a.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) try { cw.Reload(); } catch { } };

            web.Visible = true;
            status.Visible = false;
            Log.W("navigate " + opt.Url);
            cw.Navigate(opt.Url);

            if (!opt.NoUpdate) StartUpdates();
        }

        public static bool InApp(string u)
        {
            if (u == "about:blank" || u.StartsWith("data:") || u.StartsWith("blob:")) return true;
            if (!Uri.TryCreate(u, UriKind.Absolute, out var x)) return false;
            return x.Scheme == "https" && x.Host == Host && x.AbsolutePath.StartsWith("/yathinai", StringComparison.OrdinalIgnoreCase)
                   && !x.AbsolutePath.StartsWith("/yathinai/app-signin", StringComparison.OrdinalIgnoreCase)
                   && !x.AbsolutePath.StartsWith("/yathinai/prism-signin", StringComparison.OrdinalIgnoreCase);
        }

        public static bool IsGoogleAuth(string u)
        {
            if (!Uri.TryCreate(u, UriKind.Absolute, out var x) || x.Scheme != "https") return false;
            return x.Host == "accounts.google.com" || x.Host.EndsWith(".accounts.google.com") || x.Host == "accounts.youtube.com";
        }

        public static void OpenExternal(string u)
        {
            if (!Uri.TryCreate(u, UriKind.Absolute, out var x)) return;
            if (x.Scheme != "https" && x.Scheme != "http" && x.Scheme != "mailto") { Log.W("blocked link " + x.Scheme); return; }
            Log.W("open in default browser: " + x.GetLeftPart(UriPartial.Path));
            try { Process.Start(new ProcessStartInfo(x.AbsoluteUri) { UseShellExecute = true }); } catch (Exception e) { Log.W("open failed: " + e.Message); }
        }

        void OnNewWindow(object sender, CoreWebView2NewWindowRequestedEventArgs a)
        {
            string u = a.Uri ?? "";
            if (IsGoogleAuth(u) || u == "about:blank" || u == "" )
            {
                // Google's sign-in popup (and blank popups the page fills itself) stay in the app, so the page
                // gets the answer back through window.opener exactly like in a browser.
                var d = a.GetDeferral();
                a.Handled = true;
                var p = new PopupForm(this, IsGoogleAuth(u));
                if (a.WindowFeatures != null && a.WindowFeatures.HasSize && a.WindowFeatures.Width > 200 && a.WindowFeatures.Height > 200)
                    p.ClientSize = new Size((int)a.WindowFeatures.Width, (int)a.WindowFeatures.Height + (p.HasBar ? PopupForm.BarHeight : 0));
                Popups.Add(p);
                p.FormClosed += (s, e) => Popups.Remove(p);
                p.Show(this);
                p.Attach(a, d);
                Log.W("popup opened for " + (Uri.TryCreate(u, UriKind.Absolute, out var x) ? x.Host + x.AbsolutePath : u));
                return;
            }
            a.Handled = true;
            if (InApp(u)) { web.CoreWebView2.Navigate(u); return; }
            OpenExternal(u);
        }

        async void OnNavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs a)
        {
            var cw = web.CoreWebView2;
            Log.W($"loaded {cw.Source} ok={a.IsSuccess} status={a.HttpStatusCode} error={a.WebErrorStatus}");
            if (!a.IsSuccess && a.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled && InApp(cw.Source) && !cw.Source.StartsWith("data:"))
            {
                ShowOffline();
                return;
            }
            if (!a.IsSuccess || firstLoadDone || !InApp(cw.Source) || cw.Source.StartsWith("data:")) return;
            firstLoadDone = true;
            try
            {
                string probe = await cw.ExecuteScriptAsync("JSON.stringify({title:document.title,href:location.href,app:!!window.yaiApp,cred:typeof window.yaiAppCred,sw:'serviceWorker' in navigator,manifest:!!document.querySelector('link[rel=manifest]')})");
                Log.W("page probe: " + probe);
            }
            catch (Exception e) { Log.W("probe failed: " + e.Message); }
            if (!string.IsNullOrEmpty(opt.Eval))
            {
                try { Log.W("eval: " + await cw.ExecuteScriptAsync(opt.Eval)); } catch (Exception e) { Log.W("eval failed: " + e.Message); }
            }
            if (!string.IsNullOrEmpty(opt.Screenshot)) _ = Shot(opt.Screenshot, 6000);
            if (opt.GoogleTest) _ = GoogleTest();
        }

        void ShowOffline()
        {
            string url = opt.Url.Replace("'", "%27");
            web.CoreWebView2.NavigateToString("<!doctype html><meta charset=utf-8><title>Yathin AI</title><body style=\"margin:0;height:100vh;display:grid;place-items:center;font:16px 'Segoe UI',sans-serif;background:#fbf6ff;color:#1d1d1f;text-align:center\">" +
                "<div><div style=\"font-size:26px;font-weight:700;margin-bottom:8px\">Yathin AI needs the internet</div><div style=\"color:#6b7280;margin-bottom:18px\">Check your Wi-Fi, then try again.</div>" +
                "<button onclick=\"location.href='" + url + "'\" style=\"padding:10px 22px;border-radius:999px;border:0;background:#7c3aed;color:#fff;font:600 15px 'Segoe UI';cursor:pointer\">Try again</button></div>");
        }

        public async Task Shot(string file, int delayMs)
        {
            await Task.Delay(delayMs);
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(file)));
                using (var fs = File.Create(file)) await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, fs);
                Log.W("screenshot " + file + " " + new FileInfo(file).Length + " bytes");
            }
            catch (Exception e) { Log.W("screenshot failed: " + e.Message); }
        }

        // CI: open Google's sign-in the way the page does (window.open -> in-app popup) and see what Google says
        // to this window for an account that doesn't exist (no real account is ever used).
        async Task GoogleTest()
        {
            await Task.Delay(1500);
            await web.CoreWebView2.ExecuteScriptAsync("window.open('https://accounts.google.com/signin?hl=en','g_test','width=480,height=640')");
            for (int i = 0; i < 40 && Popups.Count == 0; i++) await Task.Delay(250);
            if (Popups.Count == 0) { Log.W("google-test: no popup opened"); return; }
            var p = Popups[0];
            await p.Ready;
            await p.WaitLoaded(20000);
            for (int i = 0; i < 30; i++)
            {
                await Task.Delay(500);
                if ((await p.Exec("!!document.querySelector('input[type=email],#identifierId')")) == "true") break;
            }
            Log.W("google-test at " + await p.Exec("location.host+location.pathname"));
            string r1 = await p.Exec("(function(){var i=document.querySelector('input[type=email],#identifierId');if(!i)return 'no-email-box: '+document.body.innerText.slice(0,200);i.focus();i.value='yathinai.app.ci.no.such.user.71@gmail.com';i.dispatchEvent(new Event('input',{bubbles:true}));var b=document.querySelector('#identifierNext button,#identifierNext');if(b)b.click();else{i.form&&i.form.submit()}return 'typed'})()");
            Log.W("google-test step1: " + r1);
            await Task.Delay(9000);
            string r2 = await p.Exec("document.body.innerText.replace(/\\s+/g,' ').slice(0,700)");
            Log.W("google-test page: " + r2);
            await p.Shot(Path.Combine(Path.GetDirectoryName(Path.GetFullPath(opt.Screenshot ?? Path.Combine(opt.DataDir, "x.png"))), "google-popup.png"));
            p.Close();
        }

        // ---- updates ----
        void StartUpdates()
        {
            _ = CheckUpdate();
            updateTimer = new System.Windows.Forms.Timer { Interval = 6 * 60 * 60 * 1000 };
            updateTimer.Tick += (s, e) => { if (!updateReady) _ = CheckUpdate(); };
            updateTimer.Start();
        }

        async Task CheckUpdate()
        {
            bool got = await Task.Run(() => Updater.Run(opt));
            if (!got) return;
            updateReady = true;
            if (!interacted && Popups.Count == 0)
            {
                Log.W("update swapped in; nobody has used the window yet, restarting now");
                Program.RestartRequested = true;
                Close();
            }
            else
            {
                Log.W("update swapped in; showing the Restart bar");
                bar.Visible = true;
            }
        }

        // ---- sign-in through the default browser (fallback) ----
        public async void ApplyCredential(string cred)
        {
            foreach (var p in Popups.ToArray()) try { p.Close(); } catch { }
            BringForward();
            try
            {
                string r = await web.CoreWebView2.ExecuteScriptAsync("(function(){if(typeof window.yaiAppCred!=='function')return 'no-hook';window.yaiAppCred('" + cred + "');return 'ok'})()");
                Log.W("browser sign-in handed to the page: " + r);
                if (r.Contains("no-hook")) MessageBox.Show(this, "Signed in, but this page is still loading. Please press Sign in again.", "Yathin AI");
            }
            catch (Exception e) { Log.W("apply credential: " + e.Message); }
        }

        // ---- window position ----
        string BoundsFile => Path.Combine(opt.DataDir, "window.txt");
        void RestoreBounds_()
        {
            var wa = Screen.PrimaryScreen.WorkingArea;
            int w = Math.Min(1200, wa.Width - 80), h = Math.Min(860, wa.Height - 60);
            Bounds = new Rectangle(wa.Left + (wa.Width - w) / 2, wa.Top + (wa.Height - h) / 2, w, h);
            try
            {
                var p = File.ReadAllText(BoundsFile).Split(',').Select(int.Parse).ToArray();
                var r = new Rectangle(p[0], p[1], p[2], p[3]);
                if (Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(r)) && r.Width >= 420 && r.Height >= 480) Bounds = r;
                if (p.Length > 4 && p[4] == 1) WindowState = FormWindowState.Maximized;
            }
            catch { }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            try
            {
                var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                File.WriteAllText(BoundsFile, $"{r.X},{r.Y},{r.Width},{r.Height},{(WindowState == FormWindowState.Maximized ? 1 : 0)}");
            }
            catch { }
            Log.W("closing");
            base.OnFormClosing(e);
        }
    }
}
