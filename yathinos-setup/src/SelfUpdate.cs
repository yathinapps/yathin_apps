using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Threading;
using System.Web.Script.Serialization;

namespace YathinOS
{
    /// <summary>
    /// Setup (and the desktop "Yathin OS" launcher, which is a copy of setup) keeps itself up to date: on start it asks
    /// the release for YathinOSSetup.exe; when that file differs from this one and its version is newer, it downloads it
    /// (about 150 KB), checks its SHA-256, starts it with the same arguments and closes. The new copy replaces the old
    /// file (the launcher, or the setup in Downloads) once the old one has closed. Nothing to click.
    /// </summary>
    public static class SelfUpdate
    {
        public const string AssetName = "YathinOSSetup.exe";
        public static string ReleaseJson;   // the release answer, reused by the ISO step (saves one API call)

        public static Version Mine => typeof(SelfUpdate).Assembly.GetName().Version;

        public static string FetchRelease(CancellationToken ct, int timeoutMs)
        {
            if (ReleaseJson != null) return ReleaseJson;
            ReleaseJson = Net.GetString($"https://api.github.com/repos/{BuildInfo.Repo}/releases/tags/{BuildInfo.Tag}", ct, timeoutMs, "application/vnd.github+json");
            return ReleaseJson;
        }

        /// <summary>True when a newer copy was started and this process should close now.</summary>
        public static bool TryRelaunch(Options o, string[] args, CancellationToken ct)
        {
            if (o.NoSelfUpdate || o.Updated) return false;
            try
            {
                string self = Process.GetCurrentProcess().MainModule.FileName;
                string selfSha = Net.Sha256File(self, ct, null);
                string src, sha;
                if (!string.IsNullOrEmpty(o.UpdateSource)) { src = o.UpdateSource; sha = o.UpdateSha; }
                else
                {
                    var root = new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.Deserialize<Dictionary<string, object>>(FetchRelease(ct, 8000));
                    Dictionary<string, object> a = null;
                    foreach (var x in (IEnumerable)root["assets"]) { var d = (Dictionary<string, object>)x; if ((d["name"] as string) == AssetName) a = d; }
                    if (a == null) { Log.Info("self-update: no " + AssetName + " on the release"); return false; }
                    src = a["browser_download_url"] as string;
                    string dg = a.TryGetValue("digest", out var dv) ? dv as string : null;
                    sha = dg != null && dg.StartsWith("sha256:", StringComparison.OrdinalIgnoreCase) ? dg.Substring(7) : null;
                    if (sha == null)
                    {
                        try { sha = Net.GetString(src + ".sha256", ct, 8000).Trim().Split(' ', '\t', '\n')[0]; } catch { }
                    }
                    if (Convert.ToInt64(a["size"]) > 20L << 20) { Log.Warn("self-update: release exe looks too big; skipped"); return false; }
                }
                if (string.IsNullOrEmpty(sha) || sha.Length != 64) { Log.Warn("self-update: no checksum for the release copy; skipped"); return false; }
                sha = sha.ToLowerInvariant();
                if (sha == selfSha) { Log.Info($"self-update: up to date ({Mine})"); return false; }

                string dir = Path.Combine(o.DataDir, "update");
                Directory.CreateDirectory(dir);
                string file = Path.Combine(dir, "YathinOSSetup-" + sha.Substring(0, 12) + ".exe");
                if (!File.Exists(file) || Net.Sha256File(file, ct, null) != sha)
                {
                    string tmp = file + ".tmp";
                    if (File.Exists(src)) File.Copy(src, tmp, true);
                    else
                    {
                        var r = (HttpWebRequest)WebRequest.Create(src);
                        r.UserAgent = Net.UA; r.Timeout = 30000; r.ReadWriteTimeout = 30000;
                        using (ct.Register(() => { try { r.Abort(); } catch { } }))
                        using (var resp = r.GetResponse())
                        using (var s = resp.GetResponseStream())
                        using (var fs = File.Create(tmp)) s.CopyTo(fs);
                    }
                    string got = Net.Sha256File(tmp, ct, null);
                    if (got != sha) { File.Delete(tmp); Log.Warn($"self-update: download hash {got} != {sha}; skipped"); return false; }
                    if (File.Exists(file)) File.Delete(file);
                    File.Move(tmp, file);
                }
                Version theirs;
                try { theirs = new Version(FileVersionInfo.GetVersionInfo(file).FileVersion); } catch { theirs = new Version(0, 0); }
                if (theirs <= Mine) { Log.Info($"self-update: release copy is {theirs}, this is {Mine}; keeping this one"); return false; }
                Shortcuts.Unblock(file);

                var keep = new List<string>();
                for (int i = 0; i < args.Length; i++)
                {
                    string a = args[i].ToLowerInvariant();
                    if (a == "--update-source" || a == "--update-sha" || a == "--wait-pid" || a == "--replace") { i++; continue; }
                    if (a == "--updated") continue;
                    keep.Add(args[i]);
                }
                keep.AddRange(new[] { "--updated", "--wait-pid", Process.GetCurrentProcess().Id.ToString(), "--replace", self });
                Log.Info($"self-update: {Mine} -> {theirs}; starting {file}");
                Process.Start(new ProcessStartInfo(file, Proc.Join(keep)) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(self) });
                return true;
            }
            catch (OperationCanceledException) { return false; }
            catch (Exception ex) { Log.Warn("self-update skipped: " + ex.Message); return false; }
        }

        /// <summary>In the new copy: wait for the old one to close, then put this exe in its place (best effort).</summary>
        public static void FinishUpdate(Options o)
        {
            if (o.WaitPid > 0)
            {
                try { var p = Process.GetProcessById(o.WaitPid); if (!p.WaitForExit(20000)) Log.Warn("self-update: old copy still open after 20 s"); }
                catch (ArgumentException) { }   // already gone
                catch (Exception ex) { Log.Warn("self-update wait: " + ex.Message); }
            }
            if (string.IsNullOrEmpty(o.Replace)) return;
            string self = Process.GetCurrentProcess().MainModule.FileName;
            if (string.Equals(Path.GetFullPath(self), Path.GetFullPath(o.Replace), StringComparison.OrdinalIgnoreCase)) return;
            for (int i = 0; i < 20; i++)
            {
                try
                {
                    File.Copy(self, o.Replace, true);
                    Shortcuts.Unblock(o.Replace);
                    Log.Info($"self-update: replaced {o.Replace} with {Mine}");
                    return;
                }
                catch (Exception ex) { if (i == 19) Log.Warn($"self-update: could not replace {o.Replace}: {ex.Message}"); Thread.Sleep(500); }
            }
        }
    }
}
