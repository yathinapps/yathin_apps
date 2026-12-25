// A small in-app window for popups the page opens (mainly Google's sign-in). It shares the main window's
// web profile, so the popup can hand the sign-in back to the page through window.opener like in a browser.
using System;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace YathinAI
{
    public class PopupForm : Form
    {
        public const int BarHeight = 34;
        readonly MainForm main;
        readonly WebView2 web;
        public readonly bool HasBar;
        readonly TaskCompletionSource<bool> ready = new TaskCompletionSource<bool>();
        TaskCompletionSource<bool> loaded = new TaskCompletionSource<bool>();
        public Task Ready => ready.Task;

        public PopupForm(MainForm owner, bool google)
        {
            main = owner;
            HasBar = google;
            Text = google ? "Sign in - Yathin AI" : "Yathin AI";
            Icon = MainForm.AppIcon();
            ShowInTaskbar = true;
            MinimizeBox = false;
            StartPosition = FormStartPosition.Manual;
            ClientSize = new Size(500, 640 + (google ? BarHeight : 0));
            var ob = owner.Bounds;
            Location = new Point(ob.Left + Math.Max(0, (ob.Width - Width) / 2), ob.Top + Math.Max(0, (ob.Height - Height) / 2));

            web = new WebView2 { Dock = DockStyle.Fill };
            Controls.Add(web);
            if (google)
            {
                var bar = new Panel { Dock = DockStyle.Top, Height = BarHeight, BackColor = Color.FromArgb(0xf6, 0xf2, 0xff) };
                var link = new LinkLabel
                {
                    Text = "Trouble signing in? Use your web browser instead",
                    Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter,
                    Font = new Font("Segoe UI", 9.5f), LinkColor = Color.FromArgb(0x6d, 0x28, 0xd9)
                };
                link.LinkClicked += (s, e) => SignIn.Start(main);
                bar.Controls.Add(link);
                Controls.Add(bar);
            }
        }

        public async void Attach(CoreWebView2NewWindowRequestedEventArgs a, CoreWebView2Deferral d)
        {
            try
            {
                await web.EnsureCoreWebView2Async(main.Env);
                var cw = web.CoreWebView2;
                cw.Settings.AreDevToolsEnabled = false;
                cw.Settings.IsStatusBarEnabled = false;
                cw.WindowCloseRequested += (s, e) => { Log.W("popup closed by the page"); Close(); };
                cw.DocumentTitleChanged += (s, e) => { if (!string.IsNullOrWhiteSpace(cw.DocumentTitle)) Text = cw.DocumentTitle + " - Yathin AI"; };
                cw.NewWindowRequested += (s, e) =>
                {
                    e.Handled = true;
                    if (MainForm.IsGoogleAuth(e.Uri)) cw.Navigate(e.Uri); else MainForm.OpenExternal(e.Uri);
                };
                cw.NavigationCompleted += (s, e) =>
                {
                    Log.W($"popup loaded {Host(cw.Source)} ok={e.IsSuccess} status={e.HttpStatusCode}");
                    loaded.TrySetResult(e.IsSuccess);
                };
                a.NewWindow = cw;
                ready.TrySetResult(true);
            }
            catch (Exception e) { Log.W("popup failed: " + e.Message); ready.TrySetResult(false); Close(); }
            finally { d.Complete(); }
        }

        static string Host(string u) => Uri.TryCreate(u, UriKind.Absolute, out var x) ? x.Host + x.AbsolutePath : u;

        public async Task WaitLoaded(int ms) { await Task.WhenAny(loaded.Task, Task.Delay(ms)); }

        public async Task<string> Exec(string js)
        {
            try { return await web.CoreWebView2.ExecuteScriptAsync(js); } catch (Exception e) { return "error: " + e.Message; }
        }

        public async Task Shot(string file)
        {
            try
            {
                using (var fs = File.Create(file)) await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, fs);
                Log.W("popup screenshot " + file);
            }
            catch (Exception e) { Log.W("popup screenshot failed: " + e.Message); }
        }
    }
}
