// Self-update from the yathinai-windows GitHub release: YathinAI.version.txt says build=N, sha256=..., size=...
// A newer build is downloaded next to the installed copy, checked, and swapped in (the running exe is renamed
// to YathinAI.exe.old, which Windows allows); the app then restarts into it. The .old file is removed next start.
using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;

namespace YathinAI
{
    static class Updater
    {
        static byte[] Get(string feed, string name, TimeSpan timeout)
        {
            if (Directory.Exists(feed)) return File.ReadAllBytes(Path.Combine(feed, name));
            using (var h = new HttpClient { Timeout = timeout })
            {
                h.DefaultRequestHeaders.UserAgent.ParseAdd("YathinAI-Windows/" + BuildInfo.Build);
                return h.GetByteArrayAsync(feed.TrimEnd('/') + "/" + name).GetAwaiter().GetResult();
            }
        }

        // true = a newer exe is now in place and the app should restart
        public static bool Run(Options o)
        {
            try
            {
                var info = new Dictionary<string, string>();
                foreach (var line in System.Text.Encoding.UTF8.GetString(Get(o.Feed, "YathinAI.version.txt", TimeSpan.FromSeconds(20))).Split('\n'))
                {
                    int i = line.IndexOf('=');
                    if (i > 0) info[line.Substring(0, i).Trim()] = line.Substring(i + 1).Trim();
                }
                if (!info.TryGetValue("build", out var bs) || !int.TryParse(bs, out int build)) { Log.W("update: no build number in the feed"); return false; }
                if (build <= BuildInfo.Build) { Log.W($"update: up to date (build {BuildInfo.Build}, feed {build})"); return false; }
                string exe = o.InstalledExe;
                if (!string.Equals(Path.GetFullPath(Program.ExePath), Path.GetFullPath(exe), StringComparison.OrdinalIgnoreCase))
                { Log.W($"update: build {build} is out, but this copy isn't the installed one; not swapping"); return false; }
                info.TryGetValue("sha256", out var want);
                want = (want ?? "").ToLowerInvariant();
                if (want.Length != 64) { Log.W("update: feed has no sha256"); return false; }
                Log.W($"update: downloading build {build}");
                var bytes = Get(o.Feed, "YathinAI.exe", TimeSpan.FromMinutes(10));
                string tmp = exe + ".new";
                File.WriteAllBytes(tmp, bytes);
                string got = Program.FileHash(tmp);
                if (got != want) { Log.W("update: checksum mismatch " + got); File.Delete(tmp); return false; }
                if (Program.FileBuild(tmp) != build) { Log.W("update: file version doesn't match the feed's build; using it anyway (" + Program.FileBuild(tmp) + ")"); }
                Program.Unblock(tmp);
                try { File.Delete(exe + ".old"); } catch { }
                File.Move(exe, exe + ".old");
                try { File.Move(tmp, exe); }
                catch { File.Move(exe + ".old", exe); throw; }
                Log.W($"update: build {build} swapped in ({bytes.Length} bytes, sha256 {got})");
                return true;
            }
            catch (Exception e) { Log.W("update: " + e.GetType().Name + ": " + e.Message); return false; }
        }
    }
}
