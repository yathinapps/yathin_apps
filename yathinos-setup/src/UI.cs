using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace YathinOS
{
    static class Theme
    {
        public static readonly Color Ink = Color.FromArgb(29, 29, 31), Muted = Color.FromArgb(99, 99, 102), Track = Color.FromArgb(236, 233, 245);
        public static readonly Color Purple = Color.FromArgb(168, 85, 247), Pink = Color.FromArgb(236, 72, 153), Sky = Color.FromArgb(56, 189, 248);
        public static readonly Color Night = Color.FromArgb(15, 23, 42), Green = Color.FromArgb(22, 163, 74);
        public static readonly Color WarnBg = Color.FromArgb(254, 243, 199), WarnTx = Color.FromArgb(120, 53, 15);
        public static readonly Color StopBg = Color.FromArgb(254, 226, 226), StopTx = Color.FromArgb(127, 29, 29);
        public static readonly Color InfoBg = Color.FromArgb(243, 238, 255), InfoTx = Color.FromArgb(76, 29, 149);
        public static float FontScale = 1f;   // --scale (tests): draw as if the screen were scaled that much
        public static Font F(float pt, FontStyle st = FontStyle.Regular) => new Font("Segoe UI", pt * FontScale, st, GraphicsUnit.Point);

        public static Image Logo()
        {
            using (var s = typeof(Theme).Assembly.GetManifestResourceStream("logo.png")) return s == null ? null : Image.FromStream(s);
        }
        public static Icon AppIcon()
        {
            using (var s = typeof(Theme).Assembly.GetManifestResourceStream("yathinos.ico")) return s == null ? null : new Icon(s);
        }
    }

    /// <summary>Big rounded progress bar in the Yathin Looops colours, with a moving "busy" mode.</summary>
    class BigBar : Control
    {
        double? value = 0;
        float phase;
        readonly System.Windows.Forms.Timer t = new System.Windows.Forms.Timer { Interval = 30 };
        public BigBar()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
            t.Tick += (s, e) => { phase = (phase + 0.012f) % 1.4f; Invalidate(); };
        }
        public double? Value
        {
            get => value;
            set { this.value = value; t.Enabled = !value.HasValue; Invalidate(); }
        }
        protected override void Dispose(bool d) { if (d) t.Dispose(); base.Dispose(d); }
        static GraphicsPath Round(RectangleF r, float rad)
        {
            var p = new GraphicsPath();
            float d = Math.Min(rad * 2, Math.Min(r.Width, r.Height));
            if (d <= 0.5f) { p.AddRectangle(r); return p; }
            p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure(); return p;
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Parent?.BackColor ?? Color.White);
            var r = new RectangleF(0.5f, 0.5f, Width - 1, Height - 1);
            float rad = Height / 2f;
            using (var tp = Round(r, rad)) using (var tb = new SolidBrush(Theme.Track)) g.FillPath(tb, tp);
            RectangleF fill;
            if (value.HasValue) fill = new RectangleF(r.X, r.Y, (float)(r.Width * Math.Max(0, Math.Min(1, value.Value))), r.Height);
            else { float w = r.Width * 0.3f, x = r.X + (phase - 0.3f) * r.Width; fill = RectangleF.Intersect(new RectangleF(x, r.Y, w, r.Height), r); }
            if (fill.Width < 1) return;
            using (var clip = Round(r, rad))
            {
                g.SetClip(clip);
                using (var fp = Round(fill, rad))
                using (var br = new LinearGradientBrush(new RectangleF(r.X - 1, r.Y, r.Width + 2, r.Height), Theme.Purple, Theme.Sky, 0f))
                {
                    br.InterpolationColors = new ColorBlend { Colors = new[] { Theme.Purple, Theme.Pink, Theme.Pink, Theme.Sky }, Positions = new[] { 0f, 0.3f, 0.65f, 1f } };
                    g.FillPath(br, fp);
                }
                g.ResetClip();
            }
        }
    }

    class MainForm : Form, IUi
    {
        readonly Options o;
        readonly string[] args;
        bool updateChecked;
        readonly float k;
        int S(int px) => (int)Math.Round(px * k);
        readonly int W;

        readonly Label head, detail, prog, footer;
        readonly BigBar bar;
        readonly FlowLayoutPanel notices, buttons;
        readonly Panel header;
        readonly TableLayoutPanel steps;
        bool fitting, compact;
        readonly Button btnMain, btnCancel;
        readonly LinkLabel logLink;
        readonly Label[] stepGlyph = new Label[5], stepText = new Label[5];
        readonly StepState[] stepState = new StepState[5];
        static readonly string[] StepNames = { "Check your PC", "Get VirtualBox", "Download Yathin OS", "Build your Yathin OS computer", "Start Yathin OS" };

        CancellationTokenSource cts;
        bool running, cancellable = true, closeAfterRun, relaunched;
        Step current = Step.Check;
        string mainAction = "retry";
        int shotNo;
        public int ExitCode = 1;

        public MainForm(Options o, string[] args)
        {
            this.o = o; this.args = args;
            using (var g = CreateGraphics()) k = g.DpiX / 96f;
            if (o.Scale > 0) { Theme.FontScale = (float)(o.Scale / k); k = (float)o.Scale; }
            W = S(600);
            Text = "Yathin OS Setup";
            Icon = Theme.AppIcon();
            Font = Theme.F(10);
            BackColor = Color.White;
            ForeColor = Theme.Ink;
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.None;
            AutoSize = true;
            AutoSizeMode = AutoSizeMode.GrowAndShrink;

            var root = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Margin = Padding.Empty, Padding = Padding.Empty };
            Controls.Add(root);

            // header
            header = new Panel { Size = new Size(W + S(56), S(96)), Margin = Padding.Empty, BackColor = Theme.Night };
            header.Paint += (s, e) =>
            {
                var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias;
                using (var b1 = new SolidBrush(Color.FromArgb(90, 219, 39, 119))) g.FillEllipse(b1, -header.Width * 0.15f, -header.Height * 1.2f, header.Width * 0.6f, header.Height * 2.2f);
                using (var b2 = new SolidBrush(Color.FromArgb(80, 79, 70, 229))) g.FillEllipse(b2, header.Width * 0.55f, -header.Height * 0.9f, header.Width * 0.6f, header.Height * 2f);
                using (var b3 = new SolidBrush(Color.FromArgb(60, 8, 145, 178))) g.FillEllipse(b3, header.Width * 0.3f, header.Height * 0.4f, header.Width * 0.5f, header.Height * 1.6f);
                var logo = Theme.Logo();
                int ls = compact ? header.Height - S(16) : S(60), ly = (header.Height - ls) / 2;
                if (logo != null) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.DrawImage(logo, S(28), ly, ls, ls); logo.Dispose(); }
                if (compact)
                {
                    using (var tf = Theme.F(15, FontStyle.Bold))
                    {
                        var sz = TextRenderer.MeasureText(g, "Yathin OS Setup", tf);
                        TextRenderer.DrawText(g, "Yathin OS Setup", tf, new Point(S(28) + ls + S(12), (header.Height - sz.Height) / 2), Color.White);
                    }
                }
                else
                {
                    using (var tf = Theme.F(20, FontStyle.Bold)) TextRenderer.DrawText(g, "Yathin OS", tf, new Point(S(100), S(16)), Color.White);
                    using (var sf = Theme.F(10)) TextRenderer.DrawText(g, "Setup  ·  a Yathin Looops app", sf, new Point(S(103), S(56)), Color.FromArgb(233, 213, 255));
                }
            };
            root.Controls.Add(header);

            var body = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new Padding(S(28), S(20), S(28), S(14)), Margin = Padding.Empty };
            root.Controls.Add(body);

            head = new Label { AutoSize = true, MaximumSize = new Size(W, 0), Font = Theme.F(15, FontStyle.Bold), Margin = new Padding(0, 0, 0, S(4)), Text = "Getting Yathin OS ready…" };
            detail = new Label { AutoSize = true, MaximumSize = new Size(W, 0), ForeColor = Theme.Muted, Margin = new Padding(0, 0, 0, S(14)), Text = "" };
            bar = new BigBar { Size = new Size(W, S(24)), Margin = new Padding(0, 0, 0, S(6)) };
            prog = new Label { AutoSize = true, MaximumSize = new Size(W, 0), ForeColor = Theme.Muted, Font = Theme.F(9), Margin = new Padding(0, 0, 0, S(14)), Text = " " };
            body.Controls.AddRange(new Control[] { head, detail, bar, prog });

            steps = new TableLayoutPanel { ColumnCount = 2, AutoSize = true, Margin = new Padding(0, 0, 0, S(8)) };
            steps.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, S(30)));
            steps.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            for (int i = 0; i < 5; i++)
            {
                stepGlyph[i] = new Label { AutoSize = true, Font = Theme.F(11, FontStyle.Bold), Margin = new Padding(0, S(2), 0, S(2)) };
                stepText[i] = new Label { AutoSize = true, Font = Theme.F(10.5f), Text = StepNames[i], Margin = new Padding(0, S(3), 0, S(2)) };
                steps.Controls.Add(stepGlyph[i], 0, i);
                steps.Controls.Add(stepText[i], 1, i);
                SetStep((Step)i, StepState.Waiting);
            }
            body.Controls.Add(steps);

            notices = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Margin = Padding.Empty };
            body.Controls.Add(notices);

            var bottom = new TableLayoutPanel { ColumnCount = 2, Width = W, AutoSize = true, Margin = new Padding(0, S(8), 0, 0) };
            bottom.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            bottom.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            logLink = new LinkLabel { AutoSize = true, Text = "See what happened", Font = Theme.F(9), Visible = false, Anchor = AnchorStyles.Left, LinkColor = Theme.Muted };
            logLink.LinkClicked += (s, e) => { if (Log.PathName != null && File.Exists(Log.PathName)) try { System.Diagnostics.Process.Start("notepad.exe", "\"" + Log.PathName + "\""); } catch { } };
            buttons = new FlowLayoutPanel { FlowDirection = FlowDirection.RightToLeft, AutoSize = true, WrapContents = false, Margin = Padding.Empty, Anchor = AnchorStyles.Right };
            btnMain = MakeButton("Try again", true);
            btnCancel = MakeButton("Cancel", false);
            btnMain.Name = "btnMain"; btnCancel.Name = "btnCancel"; // stable UI Automation ids (CI clicks them)
            btnMain.Click += (s, e) => OnMain();
            btnCancel.Click += (s, e) => OnCancel();
            buttons.Controls.Add(btnMain); buttons.Controls.Add(btnCancel);
            bottom.Controls.Add(logLink, 0, 0); bottom.Controls.Add(buttons, 1, 0);
            body.Controls.Add(bottom);

            footer = new Label { AutoSize = true, MaximumSize = new Size(W, 0), ForeColor = Theme.Muted, Font = Theme.F(8.5f), Margin = new Padding(0, S(14), 0, 0),
                Text = "Yathin OS is free. Made by Yathin Pedamallu, a 10-year-old, for Yathin Looops. Setup also installs VirtualBox, a free app by Oracle." };
            body.Controls.Add(footer);

            Shown += (s, e) => { FitToScreen(); StartRun(); };
            Layout += (s, e) => FitToScreen();
        }

        /// <summary>Small screens (e.g. 1366×768 at 125-150%): make the window shorter so the buttons stay on screen —
        /// drop the footer, then a slimmer header, then the step list (the bar and headline still show progress).</summary>
        void FitToScreen()
        {
            if (fitting || !IsHandleCreated || IsDisposed) return;
            fitting = true;
            try
            {
                var wa = Screen.FromControl(this).WorkingArea;
                if (Height > wa.Height && footer.Visible) { footer.Visible = false; PerformLayout(); }
                if (Height > wa.Height && !compact) { compact = true; header.Height = S(56); header.Invalidate(); PerformLayout(); }
                if (Height > wa.Height && steps.Visible) { steps.Visible = false; PerformLayout(); }
                if (Top + Height > wa.Bottom || Top < wa.Top) Top = Math.Max(wa.Top, wa.Bottom - Height);
                if (Left + Width > wa.Right || Left < wa.Left) Left = Math.Max(wa.Left, wa.Right - Width);
            }
            catch { }
            finally { fitting = false; }
        }

        Button MakeButton(string text, bool primary)
        {
            var b = new Button { Text = text, AutoSize = true, MinimumSize = new Size(S(130), S(40)), Padding = new Padding(S(10), 0, S(10), 0), FlatStyle = FlatStyle.Flat, Margin = new Padding(S(8), 0, 0, 0), Cursor = Cursors.Hand, Font = Theme.F(10.5f, primary ? FontStyle.Bold : FontStyle.Regular) };
            b.FlatAppearance.BorderSize = primary ? 0 : 1;
            b.FlatAppearance.BorderColor = Color.FromArgb(209, 209, 214);
            b.BackColor = primary ? Theme.Purple : Color.White;
            b.ForeColor = primary ? Color.White : Theme.Ink;
            return b;
        }

        void Ui(Action a)
        {
            if (IsDisposed) return;
            if (InvokeRequired) { try { BeginInvoke(a); } catch (InvalidOperationException) { } }
            else a();
        }

        void SetStep(Step s, StepState st)
        {
            int i = (int)s;
            stepState[i] = st;
            string g; Color c;
            switch (st)
            {
                case StepState.Done: g = "✓"; c = Theme.Green; break;
                case StepState.Active: g = "●"; c = Theme.Purple; break;
                case StepState.Warn: g = "!"; c = Color.FromArgb(217, 119, 6); break;
                case StepState.Failed: g = "✕"; c = Color.FromArgb(220, 38, 38); break;
                default: g = "○"; c = Color.FromArgb(174, 174, 178); break;
            }
            stepGlyph[i].Text = g; stepGlyph[i].ForeColor = c;
            stepText[i].ForeColor = st == StepState.Waiting ? Theme.Muted : Theme.Ink;
            stepText[i].Font = Theme.F(10.5f, st == StepState.Active ? FontStyle.Bold : FontStyle.Regular);
        }

        // ---- IUi
        public void StepChanged(Step s, StepState st) => Ui(() =>
        {
            if (st == StepState.Active) current = s;
            if (st == StepState.Done && stepState[(int)s] == StepState.Warn && s == Step.Check) st = StepState.Warn;
            SetStep(s, st);
            Shot(s + "-" + st);
        });
        public void Status(string h, string d) => Ui(() => { head.Text = h; detail.Text = d; });
        public void Progress(double? f, string text) => Ui(() => { bar.Value = f; prog.Text = string.IsNullOrEmpty(text) ? " " : text; });
        public void ShowNotice(Notice n) => Ui(() => notices.Controls.Add(Card(n, null)));
        public Task<string> AskAsync(Notice n)
        {
            var tcs = new TaskCompletionSource<string>();
            Ui(() =>
            {
                Panel card = null;
                card = Card(n, r => { notices.Controls.Remove(card); card.Dispose(); tcs.TrySetResult(r); });
                notices.Controls.Add(card);
                Shot("ask");
            });
            return tcs.Task;
        }
        public void SetCancellable(bool can) => Ui(() => { cancellable = can; btnCancel.Enabled = can || !running; });

        Panel Card(Notice n, Action<string> answer)
        {
            var card = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, MinimumSize = new Size(W, 0), MaximumSize = new Size(W, 0),
                BackColor = n.Stop ? Theme.StopBg : n.Info ? Theme.InfoBg : Theme.WarnBg, Padding = new Padding(S(14), S(12), S(14), S(12)), Margin = new Padding(0, 0, 0, S(10)) };
            var tx = n.Stop ? Theme.StopTx : n.Info ? Theme.InfoTx : Theme.WarnTx;
            card.Controls.Add(new Label { AutoSize = true, MaximumSize = new Size(W - S(28), 0), Text = n.Title, Font = Theme.F(10.5f, FontStyle.Bold), ForeColor = tx, Margin = new Padding(0, 0, 0, S(4)) });
            card.Controls.Add(new Label { AutoSize = true, MaximumSize = new Size(W - S(28), 0), Text = n.Body, Font = Theme.F(9.5f), ForeColor = tx, Margin = new Padding(0, 0, 0, n.Buttons.Count > 0 ? S(8) : 0) });
            if (n.Buttons.Count > 0)
            {
                var row = new FlowLayoutPanel { AutoSize = true, WrapContents = true, MaximumSize = new Size(W - S(28), 0), Margin = Padding.Empty };
                foreach (var nb in n.Buttons)
                {
                    var b = new Button { Text = nb.Text, AutoSize = true, MinimumSize = new Size(0, S(32)), FlatStyle = FlatStyle.Flat, BackColor = Color.White, ForeColor = Theme.Ink, Font = Theme.F(9.5f, nb.Result != null ? FontStyle.Bold : FontStyle.Regular), Margin = new Padding(0, 0, S(8), S(4)), Cursor = Cursors.Hand };
                    b.FlatAppearance.BorderColor = Color.FromArgb(209, 209, 214);
                    var cap = nb;
                    b.Click += (s, e) => { if (cap.Open != null) Proc.OpenThing(cap.Open); if (cap.Result != null) answer?.Invoke(cap.Result); };
                    row.Controls.Add(b);
                }
                card.Controls.Add(row);
            }
            return card;
        }

        // ---- running
        async void StartRun()
        {
            notices.Controls.Clear();
            for (int i = 0; i < 5; i++) SetStep((Step)i, StepState.Waiting);
            logLink.Visible = false;
            head.Text = "Getting Yathin OS ready…"; detail.Text = ""; bar.Value = null; prog.Text = " ";
            btnMain.Visible = false;
            btnCancel.Text = "Cancel"; btnCancel.Enabled = true; btnCancel.Visible = true;
            cts = new CancellationTokenSource();
            running = true; cancellable = true;
            var eng = new Engine(o, this, cts.Token);
            try
            {
                if (!updateChecked)
                {
                    updateChecked = true;
                    head.Text = "Getting Yathin OS ready…"; detail.Text = "Checking for the newest setup…";
                    var tok = cts.Token;
                    if (await Task.Run(() => SelfUpdate.TryRelaunch(o, args, tok)))
                    {
                        Log.Info("closing: the newer setup carries on");
                        ExitCode = 0; running = false; relaunched = true;
                        Close();
                        return;
                    }
                }
                await Task.Run(() => eng.RunAsync());
                ExitCode = 0;
                bar.Value = 1;
                prog.Text = " ";
                if (o.NoStart)
                {
                    head.Text = "Yathin OS is ready!";
                    detail.Text = "Double-click “Yathin OS” on your desktop to start it.";
                }
                else if (eng.AlreadyRunning)
                {
                    head.Text = "Yathin OS is already running";
                    detail.Text = "Look for its window on the taskbar. Next time, just double-click “Yathin OS” on your desktop.";
                }
                else
                {
                    head.Text = "Yathin OS is starting!";
                    detail.Text = "A new window opens with Yathin OS inside. If it asks, the user is yathin and the password is live. To keep your stuff, open “Install Yathin OS” inside it.\n\nNext time, just double-click “Yathin OS” on your desktop or in the Start menu.";
                }
                btnMain.Text = "Done"; mainAction = "close"; btnMain.Visible = true;
                btnCancel.Visible = false;
                Shot("done");
            }
            catch (OperationCanceledException)
            {
                Log.Info("setup stopped by the user (Cancel); downloads are kept");
                ExitCode = 2;
                SetStep(current, StepState.Waiting);
                head.Text = "Setup stopped";
                detail.Text = "Nothing is lost. Press Try again whenever you like and setup carries on where it stopped.";
                bar.Value = 0; prog.Text = " ";
                btnMain.Text = "Try again"; mainAction = "retry"; btnMain.Visible = true;
                btnCancel.Text = "Close"; btnCancel.Enabled = true;
            }
            catch (Exception ex)
            {
                var fe = ex as FriendlyException ?? new FriendlyException("Something went wrong", "Setup hit a problem it didn't expect. Press Try again. If it keeps happening, restart the PC first.", ex.Message, ex);
                Log.Error($"failed: {fe.Title}: {fe.Message} | {fe.Detail} | {fe.InnerException}");
                ExitCode = eng.VmReady ? 3 : 1;
                SetStep(current, StepState.Failed);
                head.Text = fe.Title;
                detail.Text = fe.Message + (string.IsNullOrEmpty(fe.Detail) ? "" : "\n\n(" + Short(fe.Detail) + ")");
                bar.Value = 0; prog.Text = " ";
                if (fe.Help != null) notices.Controls.Add(Card(fe.Help, null));
                logLink.Visible = true;
                btnMain.Text = "Try again"; mainAction = "retry"; btnMain.Visible = true;
                btnCancel.Text = "Close"; btnCancel.Enabled = true;
                Shot("failed");
            }
            finally
            {
                running = false;
                cts?.Dispose(); cts = null;
            }
            if (relaunched) return;
            if (closeAfterRun) { Close(); return; }
            if (o.AutoClose >= 0)
            {
                await Task.Delay(o.AutoClose * 1000);
                Close();
            }
        }

        static string Short(string s)
        {
            s = s.Replace("\r", "").Replace("\n", " ").Trim();
            return s.Length > 220 ? s.Substring(0, 220) + "…" : s;
        }

        void OnMain()
        {
            if (mainAction == "close") { Close(); return; }
            StartRun();
        }

        void OnCancel()
        {
            if (!running) { Close(); return; }
            if (!cancellable) return;
            if (MessageBox.Show(this, "Stop setting up Yathin OS?\n\nNothing is lost: next time you open setup, it carries on where it stopped.", "Yathin OS Setup",
                    MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            btnCancel.Enabled = false; btnCancel.Text = "Stopping…";
            try { cts?.Cancel(); } catch { }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (running && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                if (!cancellable)
                {
                    MessageBox.Show(this, "VirtualBox is still installing. Please wait a moment, then you can close setup.", "Yathin OS Setup", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                if (MessageBox.Show(this, "Stop setting up Yathin OS?\n\nNothing is lost: next time you open setup, it carries on where it stopped.", "Yathin OS Setup",
                        MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
                closeAfterRun = true;
                btnCancel.Enabled = false; btnCancel.Text = "Stopping…";
                try { cts?.Cancel(); } catch { }
                return;
            }
            base.OnFormClosing(e);
        }

        void Shot(string tag)
        {
            if (string.IsNullOrEmpty(o.Screenshot) || !IsHandleCreated) return;
            try
            {
                PerformLayout(); Refresh();
                using (var bmp = new Bitmap(Width, Height))
                {
                    DrawToBitmap(bmp, new Rectangle(0, 0, Width, Height));
                    string f = Path.Combine(Path.GetDirectoryName(Path.GetFullPath(o.Screenshot)), $"{Path.GetFileNameWithoutExtension(o.Screenshot)}-{++shotNo:00}-{tag}.png");
                    bmp.Save(f, System.Drawing.Imaging.ImageFormat.Png);
                }
            }
            catch (Exception ex) { Log.Warn("screenshot: " + ex.Message); }
        }
    }

    /// <summary>What the desktop shortcut opens: starts the Yathin OS VM. Anything missing or broken -> full setup.</summary>
    class LaunchForm : Form
    {
        public bool NeedsSetup;
        readonly Options o;

        public LaunchForm(Options o, string[] args)
        {
            this.o = o;
            float k; using (var g = CreateGraphics()) k = g.DpiX / 96f;
            if (o.Scale > 0) { Theme.FontScale = (float)(o.Scale / k); k = (float)o.Scale; }
            int S(int px) => (int)Math.Round(px * k);
            Text = "Yathin OS";
            Icon = Theme.AppIcon();
            FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false; MinimizeBox = true;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Theme.Night; ForeColor = Color.White;
            AutoScaleMode = AutoScaleMode.None;
            ClientSize = new Size(S(420), S(132));
            var logo = new PictureBox { Image = Theme.Logo(), SizeMode = PictureBoxSizeMode.Zoom, Bounds = new Rectangle(S(22), S(22), S(56), S(56)) };
            var lbl = new Label { Text = "Starting Yathin OS…", Font = Theme.F(14, FontStyle.Bold), AutoSize = true, Location = new Point(S(92), S(28)), ForeColor = Color.White };
            var sub = new Label { Text = "a Yathin Looops app", Font = Theme.F(9), AutoSize = true, Location = new Point(S(95), S(60)), ForeColor = Color.FromArgb(233, 213, 255) };
            var bar = new BigBar { Bounds = new Rectangle(S(22), S(96), S(376), S(12)), Value = null };
            Controls.AddRange(new Control[] { logo, lbl, sub, bar });
            var tip = new Label { Text = "", Font = Theme.F(9), AutoSize = false, Bounds = new Rectangle(S(22), S(114), S(376), S(40)), ForeColor = Color.FromArgb(253, 230, 138), Visible = false };
            Controls.Add(tip);
            Shown += async (s, e) =>
            {
                if (await Task.Run(() => SelfUpdate.TryRelaunch(o, args, CancellationToken.None))) { Close(); return; }
                var slow = Task.Run(() => SysInfo.QuickRead());
                bool ok = await Task.Run(() => TryStart());
                if (!ok) { NeedsSetup = true; Close(); return; }
                var sys = await slow;
                if (sys.SlowVmMode)
                {
                    // one line, no changes made: VirtualBox on Windows' hypervisor is the usual reason for a slow start
                    Log.Info("launcher: slow VM mode tip shown (hypervisor=" + sys.HypervisorPresent + " hvci=" + sys.Hvci + ")");
                    tip.Text = sys.SlowVmTip();
                    tip.Visible = true;
                    ClientSize = new Size(ClientSize.Width, S(162));
                    await Task.Delay(9000);
                }
                else await Task.Delay(1500);
                Close();
            };
        }

        bool TryStart()
        {
            try
            {
                var vb = VBox.Find();
                if (vb == null) { Log.Warn("launcher: VirtualBox not found -> setup"); return false; }
                var info = VBox.VmInfo(vb.VBoxManage, Engine.VmName);
                if (info == null) { Log.Warn("launcher: VM not found -> setup"); return false; }
                string st = info.TryGetValue("VMState", out var v) ? v : "";
                if (st == "running" || st == "paused" || st == "starting") { Log.Info("launcher: already running"); return true; }
                string dvd = info.TryGetValue("SATA-1-0", out var d) ? d : "none";
                if (dvd != "none" && dvd != "emptydrive" && !File.Exists(dvd)) { Log.Warn("launcher: DVD file missing -> setup"); return false; }
                var r = Proc.Run(vb.VBoxManage, new[] { "startvm", Engine.VmName, "--type", "gui" }, 180000);
                if (r.Exit != 0) { Log.Warn("launcher: start failed -> setup"); return false; }
                return true;
            }
            catch (Exception ex) { Log.Error("launcher: " + ex); return false; }
        }
    }
}
