// "Use your web browser instead": Google sign-in in the user's default browser (RFC 8252 loopback, like Cue Prism).
// The app listens on 127.0.0.1 only, opens https://yathinlooops.pages.dev/yathinai/app-signin?port=P&state=S,
// and that page sends the Google sign-in back to http://127.0.0.1:P/cb. The app checks the state and hands the
// sign-in to the Yathin AI page in its window (window.yaiAppCred), which signs in exactly as on the web.
using System;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace YathinAI
{
    static class SignIn
    {
        static TcpListener current;

        public static async void Start(MainForm main)
        {
            try { current?.Stop(); } catch { }
            var l = new TcpListener(IPAddress.Loopback, 0);
            current = l;
            try { l.Start(); }
            catch (Exception e) { Log.W("sign-in listener: " + e.Message); return; }
            int port = ((IPEndPoint)l.LocalEndpoint).Port;
            var rnd = new byte[24];
            using (var r = RandomNumberGenerator.Create()) r.GetBytes(rnd);
            string state = BitConverter.ToString(rnd).Replace("-", "").ToLowerInvariant();
            MainForm.OpenExternal($"https://{MainForm.Host}/yathinai/app-signin?port={port}&state={state}");
            Log.W("browser sign-in waiting on 127.0.0.1:" + port);
            var deadline = DateTime.UtcNow.AddMinutes(5);
            try
            {
                while (DateTime.UtcNow < deadline)
                {
                    var acc = l.AcceptTcpClientAsync();
                    if (await Task.WhenAny(acc, Task.Delay(deadline - DateTime.UtcNow)) != acc) break;
                    using (var c = acc.Result)
                    {
                        string cred = await Handle(c, state);
                        if (cred != null) { main.BeginInvoke((Action)(() => main.ApplyCredential(cred))); break; }
                    }
                }
            }
            catch (ObjectDisposedException) { }
            catch (Exception e) { Log.W("browser sign-in: " + e.Message); }
            finally { try { l.Stop(); } catch { } if (current == l) current = null; }
        }

        static async Task<string> Handle(TcpClient c, string state)
        {
            c.ReceiveTimeout = 5000;
            var s = c.GetStream();
            var buf = new byte[16384];
            int n = 0;
            var readTask = Task.Run(async () =>
            {
                while (n < buf.Length)
                {
                    int k = await s.ReadAsync(buf, n, buf.Length - n);
                    if (k <= 0) break;
                    n += k;
                    if (Encoding.ASCII.GetString(buf, 0, n).Contains("\r\n\r\n")) break;
                }
            });
            await Task.WhenAny(readTask, Task.Delay(5000));
            string req = Encoding.ASCII.GetString(buf, 0, n);
            var m = Regex.Match(req, @"^GET (/[^ ]*) HTTP/1\.[01]");
            string cred = null;
            int code = 400;
            string msg = "Sign-in didn't finish. Go back to Yathin AI and try again.";
            if (m.Success)
            {
                var u = new Uri("http://127.0.0.1" + m.Groups[1].Value);
                var q = System.Web.HttpUtility.ParseQueryString(u.Query);
                string st = q["state"] ?? "", cr = q["cred"] ?? "";
                if (u.AbsolutePath != "/cb") { code = 404; msg = "Not found."; }
                else if (!FixedEquals(st, state)) { code = 403; msg = "This sign-in link is out of date. Go back to Yathin AI and try again."; }
                else if (cr.Length < 8192 && Regex.IsMatch(cr, @"^[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+$")) { code = 200; cred = cr; msg = "You can close this tab and go back to Yathin AI."; }
            }
            string title = code == 200 ? "You're signed in to Yathin AI" : "Sign-in didn't finish";
            string html = "<!doctype html><html lang=en><head><meta charset=utf-8><meta name=referrer content=no-referrer><title>" + title + "</title></head>" +
                "<body style=\"margin:0;height:100vh;display:grid;place-items:center;font:16px system-ui,'Segoe UI',sans-serif;background:#fdfbff;color:#1c1b22;text-align:center\"><div><h1 style=\"font-size:22px\">" + title + "</h1><p style=\"color:#6b6780\">" + msg + "</p></div>" +
                "<script>history.replaceState(null,'','/done')</script></body></html>";
            var body = Encoding.UTF8.GetBytes(html);
            var head = Encoding.ASCII.GetBytes($"HTTP/1.1 {code} {(code == 200 ? "OK" : "Error")}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {body.Length}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n");
            try { await s.WriteAsync(head, 0, head.Length); await s.WriteAsync(body, 0, body.Length); await s.FlushAsync(); } catch { }
            Log.W("browser sign-in callback: " + code);
            return cred;
        }

        static bool FixedEquals(string a, string b)
        {
            if (a.Length != b.Length) return false;
            int d = 0;
            for (int i = 0; i < a.Length; i++) d |= a[i] ^ b[i];
            return d == 0;
        }
    }
}
