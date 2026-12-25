using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Threading;

namespace YathinOS
{
    /// <summary>What a download is doing right now, sent to the window about twice a second.</summary>
    public class DlProgress
    {
        public long Have, Total;
        public double Speed;          // bytes/s over the last ~10 s (0 = nothing arrived lately)
        public double Seconds;        // since this download started
        public int Active;            // connections moving bytes right now
        public string State = "starting";   // starting | downloading | reconnecting | offline
    }

    /// <summary>
    /// Fast, sturdy downloads for big files (the 1.5 GB ISO):
    ///  - the redirect (github.com → signed CDN link) is resolved once, then 6-8 HTTP Range connections fetch
    ///    16 MB pieces of the file in parallel into one .part file (falls back to one stream if the server ignores Range);
    ///  - a watchdog drops any connection that sends nothing for 15 s and reconnects it; the signed CDN link is
    ///    resolved again every 10 min and whenever the CDN refuses it (they expire);
    ///  - progress every 500 ms with speed and time left from a rolling 10 s window;
    ///  - which pieces are done is kept in "file.part.state", so a restart (or a closed setup) carries on.
    /// Why: one connection to GitHub's CDN can crawl or stall (Wi-Fi, ISP per-connection limits, antivirus web
    /// shields that hold a whole response to scan it and drip-feed bytes), and the old ETA (averaged from the start)
    /// then kept growing ("30.5 hours left") without ever reconnecting.
    /// </summary>
    public static class Dl
    {
        public static int Connections = 8;
        public static long PieceSize = 16L << 20;
        public static int StallSeconds = 15;
        public static int GiveUpSeconds = 300;       // nothing at all arrives for this long → give up (offline)
        public static int ReResolveSeconds = 600;
        public static bool ForceSingle;               // --single (tests / measuring the old way)
        // fault injection for tests (--throttle-kbps, --stall-test): per-connection speed cap, and one connection that
        // goes silent for 40 s once it has passed N bytes of its piece
        public static long TestThrottleBps;
        public static long TestStallAt = -1;
        static int testStallUsed;

        const int Buf = 64 * 1024;

        class Seg { public long Start, End, Done; public bool Busy; public long Pos => Start + Done; public long Left => End - Pos; }

        class Worker
        {
            public int Id;
            public volatile HttpWebRequest Req;
            public long LastData;      // Stopwatch ms
            public volatile bool Moving, Failing, Stalled;
            public int Fails;
        }

        class Job
        {
            public string Url, Part, StateFile;
            public string Cdn;           // resolved final URL
            public long CdnAt;           // Stopwatch ms when resolved
            public long Total;
            public List<Seg> Segs = new List<Seg>();
            public readonly object L = new object();
            public FileStream Fs;
            public Stopwatch Sw = Stopwatch.StartNew();
            public volatile Exception Fatal;
            public volatile bool RangeBroken, Stop;
            public Exception LastError;
            public long LastByteMs;
            public CancellationToken Ct;
            public long Have { get { lock (L) return Segs.Sum(s => s.Done); } }
        }

        /// <summary>Bytes already in a .part file (reads the piece list when there is one).</summary>
        public static long PartialBytes(string part)
        {
            try
            {
                if (!File.Exists(part)) return 0;
                var st = LoadState(part + ".state", -1);
                if (st != null) return st.Sum(s => s.Done);
                return new FileInfo(part).Length;
            }
            catch { return 0; }
        }

        public static void DeleteState(string part) { try { File.Delete(part + ".state"); } catch { } }

        // ------------------------------------------------------------------------------------------------ resolve
        static HttpWebRequest NewReq(string url, int timeoutMs)
        {
            var r = (HttpWebRequest)WebRequest.Create(url);
            r.UserAgent = Net.UA;
            r.Timeout = timeoutMs;
            r.ReadWriteTimeout = (StallSeconds + 10) * 1000;   // backstop; the watchdog acts first
            r.AllowAutoRedirect = false;
            r.KeepAlive = true;
            r.AutomaticDecompression = DecompressionMethods.None;   // ranges are byte offsets of the file itself
            r.ServicePoint.UseNagleAlgorithm = false;
            return r;
        }

        class Probe { public string Url; public long Total; public bool Ranges; }

        /// <summary>Follows the redirects by hand and asks for byte 0 only, to learn the final URL, the size and
        /// whether the server does ranges.</summary>
        static Probe Resolve(string url, CancellationToken ct)
        {
            string u = url;
            for (int hop = 0; hop < 10; hop++)
            {
                ct.ThrowIfCancellationRequested();
                var r = NewReq(u, 20000);
                r.AddRange(0L, 0L);
                HttpWebResponse resp;
                using (ct.Register(() => { try { r.Abort(); } catch { } }))
                {
                    try { resp = (HttpWebResponse)r.GetResponse(); }
                    catch (WebException we) when (we.Response is HttpWebResponse er && (int)er.StatusCode == 416)
                    {   // empty file
                        er.Close();
                        return new Probe { Url = u, Total = 0, Ranges = false };
                    }
                }
                int code = (int)resp.StatusCode;
                try
                {
                    if (code >= 300 && code < 400)
                    {
                        string loc = resp.Headers["Location"];
                        if (string.IsNullOrEmpty(loc)) throw new WebException("redirect without Location");
                        u = new Uri(new Uri(u), loc).AbsoluteUri;
                        continue;
                    }
                    if (code == 206)
                    {
                        string cr = resp.Headers["Content-Range"] ?? "";   // bytes 0-0/1632927744
                        int slash = cr.LastIndexOf('/');
                        long total;
                        if (slash > 0 && long.TryParse(cr.Substring(slash + 1).Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out total) && total > 0)
                            return new Probe { Url = u, Total = total, Ranges = true };
                        return new Probe { Url = u, Total = -1, Ranges = false };
                    }
                    return new Probe { Url = u, Total = resp.ContentLength, Ranges = false };
                }
                finally
                {
                    try { r.Abort(); } catch { }   // never drain a 200 body
                    try { resp.Close(); } catch { }
                }
            }
            throw new WebException("too many redirects");
        }

        static bool IsGitHubish(string host) =>
            host.EndsWith("githubusercontent.com", StringComparison.OrdinalIgnoreCase) || host.EndsWith("github.com", StringComparison.OrdinalIgnoreCase);

        /// <summary>A 404 on the URL we were given (not on a CDN link that expired).</summary>
        public static bool IsNotFound(Exception ex) => ex is WebException we && we.Response is HttpWebResponse hr && (int)hr.StatusCode == 404
                                                       && we.Data.Contains("origin");

        // ------------------------------------------------------------------------------------------------ main entry
        /// <summary>Downloads url into part (complete when it returns). Retries by itself; throws only when nothing at
        /// all has arrived for GiveUpSeconds, on a 404, a full disk, or cancel.</summary>
        public static void Fetch(string url, string part, long expectedSize, CancellationToken ct, Action<DlProgress> progress)
        {
            var job = new Job { Url = url, Part = part, StateFile = part + ".state", Ct = ct };
            Probe p = null;
            var waitSw = Stopwatch.StartNew();
            int tries = 0;
            // 1. resolve (keeps trying while offline, showing "Waiting for the internet…")
            while (p == null)
            {
                ct.ThrowIfCancellationRequested();
                try { p = Resolve(url, ct); }
                catch (OperationCanceledException) { throw; }
                catch (Exception ex) when (ct.IsCancellationRequested) { throw new OperationCanceledException("cancelled", ex, ct); }
                catch (Exception ex)
                {
                    tries++;
                    if (ex is WebException we && we.Response is HttpWebResponse hr)
                    {
                        int c = (int)hr.StatusCode;
                        if (c == 404) { we.Data["origin"] = true; throw; }
                    }
                    Log.Warn($"resolve {url} (try {tries}): {ex.Message}");
                    if (waitSw.Elapsed.TotalSeconds > GiveUpSeconds) throw;
                    long have0 = PartialBytes(part);
                    progress?.Invoke(new DlProgress { Have = have0, Total = expectedSize, State = Net.IsOffline(ex) ? "offline" : "reconnecting", Seconds = waitSw.Elapsed.TotalSeconds });
                    Sleep(Math.Min(15, 1 << Math.Min(tries, 4)), ct);
                }
            }
            job.Cdn = p.Url; job.CdnAt = job.Sw.ElapsedMilliseconds;
            long total = p.Total > 0 ? p.Total : expectedSize;
            if (expectedSize > 0 && p.Total > 0 && p.Total != expectedSize) Log.Warn($"server size {p.Total} differs from expected {expectedSize}");
            Log.Info($"download {Path.GetFileName(part)}: {total} bytes, ranges={p.Ranges}, host {new Uri(p.Url).Host}");
            if (!p.Ranges || total <= 0 || ForceSingle)
            {
                Single(job, total, p.Ranges && total > 0, progress);
                return;
            }
            job.Total = total;
            if (!Segmented(job, progress))
            {
                Log.Warn("server stopped honouring ranges; downloading in one piece");
                DeleteState(part);
                try { File.Delete(part); } catch { }
                Single(job, total, false, progress);
            }
        }

        static void Sleep(int seconds, CancellationToken ct)
        {
            for (int i = 0; i < seconds * 10; i++) { ct.ThrowIfCancellationRequested(); Thread.Sleep(100); }
        }

        // ------------------------------------------------------------------------------------------------ piece list
        static List<Seg> LoadState(string file, long total)
        {
            if (!File.Exists(file)) return null;
            var lines = File.ReadAllLines(file);
            if (lines.Length < 1) return null;
            var h = lines[0].Split(' ');
            if (h.Length < 2 || h[0] != "yathinos-dl-1") return null;
            long t = long.Parse(h[1], CultureInfo.InvariantCulture);
            if (total >= 0 && t != total) return null;
            var segs = new List<Seg>();
            foreach (var l in lines.Skip(1))
            {
                var f = l.Trim().Split(' ');
                if (f.Length != 3) continue;
                var s = new Seg { Start = long.Parse(f[0], CultureInfo.InvariantCulture), End = long.Parse(f[1], CultureInfo.InvariantCulture), Done = long.Parse(f[2], CultureInfo.InvariantCulture) };
                if (s.Start < 0 || s.End > t || s.Start > s.End || s.Done < 0 || s.Done > s.End - s.Start) return null;
                segs.Add(s);
            }
            // must cover 0..t exactly
            segs.Sort((a, b) => a.Start.CompareTo(b.Start));
            long pos = 0;
            foreach (var s in segs) { if (s.Start != pos) return null; pos = s.End; }
            return pos == t ? segs : null;
        }

        static void SaveState(Job j)
        {
            var sb = new StringBuilder();
            sb.Append("yathinos-dl-1 ").Append(j.Total.ToString(CultureInfo.InvariantCulture)).Append('\n');
            lock (j.L)
                foreach (var s in j.Segs.OrderBy(x => x.Start))
                    sb.Append(s.Start.ToString(CultureInfo.InvariantCulture)).Append(' ').Append(s.End.ToString(CultureInfo.InvariantCulture)).Append(' ').Append(s.Done.ToString(CultureInfo.InvariantCulture)).Append('\n');
            string tmp = j.StateFile + ".tmp";
            try
            {
                File.WriteAllText(tmp, sb.ToString());
                if (File.Exists(j.StateFile)) File.Replace(tmp, j.StateFile, null); else File.Move(tmp, j.StateFile);
            }
            catch (Exception ex) { Log.Warn("saving download state: " + ex.Message); }
        }

        static List<Seg> FreshSegs(long total, long haveFromStart)
        {
            var segs = new List<Seg>();
            for (long s = 0; s < total; s += PieceSize)
            {
                long e = Math.Min(total, s + PieceSize);
                segs.Add(new Seg { Start = s, End = e, Done = Math.Max(0, Math.Min(e - s, haveFromStart - s)) });
            }
            return segs;
        }

        // ------------------------------------------------------------------------------------------------ segmented
        /// <summary>Returns false when the server turned out not to honour ranges.</summary>
        static bool Segmented(Job j, Action<DlProgress> progress)
        {
            var ct = j.Ct;
            List<Seg> segs = null;
            if (File.Exists(j.Part))
            {
                long len = new FileInfo(j.Part).Length;
                if (File.Exists(j.StateFile))
                {
                    try { segs = LoadState(j.StateFile, j.Total); } catch (Exception ex) { Log.Warn("download state unreadable: " + ex.Message); }
                    if (segs != null && len != j.Total) segs = null;
                    if (segs == null) { Log.Warn("download state doesn't match the .part file; starting over"); try { File.Delete(j.Part); } catch { } }
                }
                else if (len <= j.Total)
                {
                    segs = FreshSegs(j.Total, len);   // a .part from setup 0.2.7 and older: the first len bytes, in order
                    if (len > 0) Log.Info($"continuing an older one-piece download at {len} bytes");
                }
                else { try { File.Delete(j.Part); } catch { } }
            }
            if (segs == null) segs = FreshSegs(j.Total, 0);
            j.Segs = segs;
            long startHave = j.Have;
            if (startHave > 0) Log.Info($"resuming {Path.GetFileName(j.Part)}: {startHave} of {j.Total} bytes already here ({segs.Count(s => s.Left == 0)}/{segs.Count} pieces)");
            SaveState(j);   // the piece list exists before the file is made full size

            j.Fs = new FileStream(j.Part, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.Read, 1 << 16);
            try
            {
                if (j.Fs.Length != j.Total) j.Fs.SetLength(j.Total);
                if (startHave == j.Total) { Report(j, progress, null, startHave); return true; }

                int n = Math.Max(1, Math.Min(Connections, segs.Count(s => s.Left > 0)));
                var workers = Enumerable.Range(0, n).Select(i => new Worker { Id = i, LastData = j.Sw.ElapsedMilliseconds }).ToList();
                j.LastByteMs = j.Sw.ElapsedMilliseconds;
                var threads = workers.Select(w => new Thread(() => WorkerLoop(j, w)) { IsBackground = true, Name = "dl" + w.Id }).ToList();
                threads.ForEach(t => t.Start());

                var samples = new Queue<KeyValuePair<double, long>>();
                long lastSave = 0, lastLog = 0;
                try
                {
                    while (true)
                    {
                        Thread.Sleep(250);
                        long now = j.Sw.ElapsedMilliseconds;
                        // watchdog: a connection that has sent nothing for StallSeconds is dropped and reconnected
                        foreach (var w in workers)
                        {
                            var rq = w.Req;
                            if (rq != null && now - Interlocked.Read(ref w.LastData) > StallSeconds * 1000L)
                            {
                                Log.Warn($"connection {w.Id}: nothing for {StallSeconds} s; reconnecting");
                                w.Stalled = true;
                                w.LastData = now;
                                try { rq.Abort(); } catch { }
                            }
                        }
                        bool done;
                        lock (j.L) done = j.Segs.All(s => s.Left == 0);
                        if (done) break;
                        if (ct.IsCancellationRequested) break;
                        if (j.Fatal != null || j.RangeBroken) break;
                        if (now - Interlocked.Read(ref j.LastByteMs) > GiveUpSeconds * 1000L)
                        {
                            Log.Warn($"nothing arrived for {GiveUpSeconds} s; giving up for now");
                            j.Fatal = j.LastError ?? new WebException("no data", WebExceptionStatus.Timeout);
                            if (!(j.Fatal is WebException) && !(j.Fatal is IOException)) j.Fatal = new WebException(j.Fatal.Message, j.Fatal, WebExceptionStatus.Timeout, null);
                            break;
                        }
                        if (now - lastSave > 2000) { lastSave = now; lock (j.L) j.Fs.Flush(); SaveState(j); }
                        Report(j, progress, samples, startHave, workers);
                        if (now - lastLog > 30000)
                        {
                            lastLog = now;
                            long h = j.Have;
                            Log.Info($"download: {h >> 20} of {j.Total >> 20} MB, {SpeedOf(samples) / 1048576.0:0.0} MB/s, {workers.Count(w => w.Moving)}/{workers.Count} connections moving");
                        }
                    }
                }
                finally
                {
                    j.Stop = true;
                    foreach (var w in workers) { try { w.Req?.Abort(); } catch { } }
                    foreach (var t in threads) t.Join(5000);
                    try { lock (j.L) j.Fs.Flush(); } catch { }
                    SaveState(j);
                }
                ct.ThrowIfCancellationRequested();
                if (j.RangeBroken) return false;
                if (j.Fatal != null) throw j.Fatal;
                Report(j, progress, samples, startHave, workers);
                double secs = j.Sw.Elapsed.TotalSeconds;
                Log.Info($"downloaded {Path.GetFileName(j.Part)}: {(j.Total - startHave) >> 20} MB in {secs:0} s ({(j.Total - startHave) / Math.Max(0.1, secs) / 1048576.0:0.0} MB/s average, {n} connections)");
            }
            finally { j.Fs.Dispose(); j.Fs = null; }
            DeleteState(j.Part);
            return true;
        }

        static double SpeedOf(Queue<KeyValuePair<double, long>> samples)
        {
            if (samples == null || samples.Count < 2) return 0;
            var a = samples.Peek(); var b = samples.Last();
            double dt = b.Key - a.Key;
            return dt >= 0.9 ? Math.Max(0, (b.Value - a.Value) / dt) : 0;
        }

        static long lastReportMs;
        static void Report(Job j, Action<DlProgress> progress, Queue<KeyValuePair<double, long>> samples, long startHave, List<Worker> workers = null)
        {
            long now = j.Sw.ElapsedMilliseconds;
            if (workers != null && now - Interlocked.Read(ref lastReportMs) < 450 && now > 600) return;
            lastReportMs = now;
            long have = j.Have;
            double t = j.Sw.Elapsed.TotalSeconds;
            if (samples != null)
            {
                samples.Enqueue(new KeyValuePair<double, long>(t, have));
                while (samples.Count > 2 && t - samples.Peek().Key > 10) samples.Dequeue();
            }
            double speed = SpeedOf(samples);
            bool recent = now - Interlocked.Read(ref j.LastByteMs) < 3000 && have > startHave;
            bool offline = workers != null && workers.All(w => w.Failing) && j.LastError != null && Net.IsOffline(j.LastError);
            string state = have >= j.Total || recent ? "downloading" : offline ? "offline" : have == startHave ? "starting" : "reconnecting";
            if (state != "downloading") speed = 0;
            progress?.Invoke(new DlProgress { Have = have, Total = j.Total, Speed = speed, Seconds = t, State = state, Active = workers?.Count(w => w.Moving) ?? 0 });
        }

        static Seg Take(Job j)
        {
            lock (j.L)
            {
                var s = j.Segs.Where(x => !x.Busy && x.Left > 0).OrderBy(x => x.Start).FirstOrDefault();
                if (s == null)
                {
                    // nothing left to hand out: split the busy piece with the most left (the slow tail)
                    var big = j.Segs.Where(x => x.Busy && x.Left > 2 * Buf * 16).OrderByDescending(x => x.Left).FirstOrDefault();
                    if (big == null) return null;
                    long mid = big.Pos + big.Left / 2;
                    mid -= mid % Buf;
                    if (mid <= big.Pos) return null;
                    s = new Seg { Start = mid, End = big.End, Done = 0 };
                    big.End = mid;
                    j.Segs.Add(s);
                }
                s.Busy = true;
                return s;
            }
        }

        static void WorkerLoop(Job j, Worker w)
        {
            var buf = new byte[Buf];
            while (!j.Stop && !j.Ct.IsCancellationRequested)
            {
                var s = Take(j);
                if (s == null) return;
                try
                {
                    FetchSeg(j, w, s, buf);
                    w.Fails = 0; w.Failing = false;
                }
                catch (Exception ex)
                {
                    lock (j.L) s.Busy = false;
                    w.Moving = false;
                    if (j.Stop || j.Ct.IsCancellationRequested) return;
                    if (ex is IOException io && Net.IsDiskFull(io)) { j.Fatal = io; return; }
                    if (ex is RangeIgnoredException) { j.RangeBroken = true; return; }
                    bool stalled = w.Stalled; w.Stalled = false;
                    if (!stalled) { w.Fails++; w.Failing = true; j.LastError = ex; }
                    int code = ex is WebException we && we.Response is HttpWebResponse hr ? (int)hr.StatusCode : 0;
                    if (code == 401 || code == 403 || code == 404 || code == 410 || code == 400) ReResolve(j, "CDN answered " + code);
                    Log.Warn($"connection {w.Id}: piece at {s.Pos}: {(stalled ? "stalled" : ex.Message)}" + (w.Fails > 0 ? $" (fail {w.Fails})" : ""));
                    try { Sleep(stalled ? 0 : Math.Min(15, 1 << Math.Min(w.Fails, 4)), j.Ct); } catch (OperationCanceledException) { return; }
                }
            }
        }

        class RangeIgnoredException : Exception { public RangeIgnoredException(string m) : base(m) { } }

        static readonly object ResolveLock = new object();
        static void ReResolve(Job j, string why)
        {
            lock (ResolveLock)
            {
                if (j.Sw.ElapsedMilliseconds - j.CdnAt < 5000) return;   // another connection just did it
                try
                {
                    var p = Resolve(j.Url, j.Ct);
                    if (p.Ranges && p.Total == j.Total) { j.Cdn = p.Url; j.CdnAt = j.Sw.ElapsedMilliseconds; Log.Info($"download link refreshed ({why})"); }
                    else if (p.Total > 0 && p.Total != j.Total) { j.Fatal = new IOException($"the file on the server changed size ({p.Total} instead of {j.Total})"); }
                }
                catch (Exception ex) { j.LastError = ex; Log.Warn("refreshing the download link: " + ex.Message); }
            }
        }

        static void FetchSeg(Job j, Worker w, Seg s, byte[] buf)
        {
            if (j.Sw.ElapsedMilliseconds - j.CdnAt > ReResolveSeconds * 1000L) ReResolve(j, "age");
            long from, to;
            lock (j.L) { from = s.Pos; to = s.End - 1; }
            if (from > to) return;
            var r = NewReq(j.Cdn, 20000);
            r.AddRange(from, to);
            w.Req = r;
            Interlocked.Exchange(ref w.LastData, j.Sw.ElapsedMilliseconds);
            try
            {
                if (j.Stop) return;
                using (var resp = (HttpWebResponse)r.GetResponse())
                {
                    int code = (int)resp.StatusCode;
                    if (code >= 300 && code < 400) { ReResolve(j, "CDN redirected"); throw new WebException("CDN redirected again"); }
                    if (code != 206) throw new RangeIgnoredException($"asked for a range, got HTTP {code}");
                    string cr = resp.Headers["Content-Range"] ?? "";
                    if (!cr.StartsWith("bytes " + from.ToString(CultureInfo.InvariantCulture) + "-", StringComparison.OrdinalIgnoreCase))
                        throw new RangeIgnoredException("unexpected Content-Range: " + cr);
                    using (var src = resp.GetResponseStream())
                    {
                        var tsw = Stopwatch.StartNew();
                        long got = 0;
                        while (true)
                        {
                            int want = buf.Length;
                            if (TestThrottleBps > 0) want = (int)Math.Min(want, Math.Max(4096, TestThrottleBps / 8));
                            int n = src.Read(buf, 0, want);
                            if (n <= 0) break;
                            long nowMs = j.Sw.ElapsedMilliseconds;
                            Interlocked.Exchange(ref w.LastData, nowMs);
                            Interlocked.Exchange(ref j.LastByteMs, nowMs);
                            w.Moving = true; w.Failing = false;
                            bool finished = false;
                            lock (j.L)
                            {
                                if (j.Stop) return;
                                long allowed = s.End - s.Pos;           // a split can have shortened this piece
                                int wr = (int)Math.Min(n, Math.Max(0, allowed));
                                if (wr > 0)
                                {
                                    j.Fs.Seek(s.Pos, SeekOrigin.Begin);
                                    j.Fs.Write(buf, 0, wr);
                                    s.Done += wr;
                                }
                                if (s.Left == 0) { s.Busy = false; finished = true; }
                            }
                            got += n;
                            if (finished) { w.Moving = false; try { r.Abort(); } catch { } return; }
                            if (TestThrottleBps > 0)
                            {
                                double ahead = got / (double)TestThrottleBps - tsw.Elapsed.TotalSeconds;
                                if (ahead > 0) Thread.Sleep((int)(ahead * 1000));
                            }
                            if (TestStallAt >= 0 && got >= TestStallAt && Interlocked.CompareExchange(ref testStallUsed, 1, 0) == 0)
                            {
                                Log.Info($"TEST: connection {w.Id} goes silent for 40 s");
                                for (int i = 0; i < 400 && !j.Stop && w.Req == r && !w.Stalled; i++) Thread.Sleep(100);
                                if (w.Stalled) throw new WebException("stalled (test)");
                            }
                        }
                    }
                    lock (j.L)
                    {
                        if (s.Left > 0) throw new IOException($"connection ended early at {s.Pos} (piece ends at {s.End})");
                        s.Busy = false;
                    }
                }
            }
            finally { w.Req = null; w.Moving = false; }
        }

        // ------------------------------------------------------------------------------------------------ one stream
        /// <summary>One connection (server without ranges, or --single). Resumes with a Range header when it can, has
        /// the same 15 s stall watchdog and 500 ms progress, and keeps trying until GiveUpSeconds pass with no data.</summary>
        static void Single(Job j, long total, bool canResume, Action<DlProgress> progress)
        {
            var ct = j.Ct;
            DeleteState(j.Part);
            if (!canResume) { try { File.Delete(j.Part); } catch { } }
            var samples = new Queue<KeyValuePair<double, long>>();
            j.LastByteMs = j.Sw.ElapsedMilliseconds;
            long startHave = File.Exists(j.Part) ? new FileInfo(j.Part).Length : 0;
            int fails = 0;
            while (true)
            {
                ct.ThrowIfCancellationRequested();
                long have = File.Exists(j.Part) ? new FileInfo(j.Part).Length : 0;
                if (total > 0 && have > total) { File.Delete(j.Part); have = 0; }
                if (total > 0 && have == total) break;
                if (j.Sw.ElapsedMilliseconds - j.LastByteMs > GiveUpSeconds * 1000L) throw j.LastError ?? new WebException("no data", WebExceptionStatus.Timeout);
                if (j.Sw.ElapsedMilliseconds - j.CdnAt > ReResolveSeconds * 1000L || fails > 0)
                {
                    try { var p = Resolve(j.Url, ct); j.Cdn = p.Url; j.CdnAt = j.Sw.ElapsedMilliseconds; canResume = p.Ranges; }
                    catch (OperationCanceledException) { throw; }
                    catch (Exception ex) when (!ct.IsCancellationRequested)
                    {
                        if (ex is WebException we0 && we0.Response is HttpWebResponse h0 && (int)h0.StatusCode == 404) { we0.Data["origin"] = true; throw; }
                        j.LastError = ex; fails++;
                        progress?.Invoke(new DlProgress { Have = have, Total = total, State = Net.IsOffline(ex) ? "offline" : "reconnecting", Seconds = j.Sw.Elapsed.TotalSeconds });
                        Sleep(Math.Min(15, 1 << Math.Min(fails, 4)), ct); continue;
                    }
                }
                var r = NewReq(j.Cdn, 20000);
                if (have > 0 && canResume) r.AddRange(have);
                long lastData = j.Sw.ElapsedMilliseconds;
                bool stalled = false;
                var dog = new Timer(_ =>
                {
                    if (j.Sw.ElapsedMilliseconds - Interlocked.Read(ref lastData) > StallSeconds * 1000L) { stalled = true; try { r.Abort(); } catch { } }
                }, null, 1000, 1000);
                try
                {
                    using (ct.Register(() => { try { r.Abort(); } catch { } }))
                    using (var resp = (HttpWebResponse)r.GetResponse())
                    {
                        int code = (int)resp.StatusCode;
                        if (code >= 300 && code < 400) throw new WebException("CDN redirected again");
                        FileMode mode = FileMode.Create;
                        if (code == 206 && have > 0) mode = FileMode.Append;
                        else { have = 0; startHave = 0; }
                        if (total <= 0 && resp.ContentLength > 0) total = have + resp.ContentLength;
                        var buf = new byte[Buf];
                        var tsw = Stopwatch.StartNew(); long got = 0;
                        using (var src = resp.GetResponseStream())
                        using (var fs = new FileStream(j.Part, mode, FileAccess.Write, FileShare.Read, 1 << 16))
                        {
                            int n;
                            long lastRep = 0;
                            while ((n = src.Read(buf, 0, TestThrottleBps > 0 ? (int)Math.Min(Buf, Math.Max(4096, TestThrottleBps / 8)) : Buf)) > 0)
                            {
                                fs.Write(buf, 0, n);
                                have += n; got += n;
                                long now = j.Sw.ElapsedMilliseconds;
                                Interlocked.Exchange(ref lastData, now);
                                j.LastByteMs = now;
                                fails = 0;
                                if (now - lastRep >= 450)
                                {
                                    lastRep = now;
                                    double t = j.Sw.Elapsed.TotalSeconds;
                                    samples.Enqueue(new KeyValuePair<double, long>(t, have));
                                    while (samples.Count > 2 && t - samples.Peek().Key > 10) samples.Dequeue();
                                    progress?.Invoke(new DlProgress { Have = have, Total = total, Speed = SpeedOf(samples), Seconds = t, State = "downloading", Active = 1 });
                                }
                                if (TestThrottleBps > 0)
                                {
                                    double ahead = got / (double)TestThrottleBps - tsw.Elapsed.TotalSeconds;
                                    if (ahead > 0) Thread.Sleep((int)(ahead * 1000));
                                }
                            }
                        }
                        if (total > 0 && have < total) throw new IOException($"connection ended early at {have} of {total} bytes");
                        if (total <= 0) total = have;
                    }
                }
                catch (OperationCanceledException) { throw; }
                catch (Exception ex) when (ct.IsCancellationRequested) { throw new OperationCanceledException("cancelled", ex, ct); }
                catch (Exception ex)
                {
                    if (ex is IOException io && Net.IsDiskFull(io)) throw;
                    fails++;
                    j.LastError = ex;
                    Log.Warn($"download (one stream): {(stalled ? $"nothing for {StallSeconds} s; reconnecting" : ex.Message)}");
                    long h = File.Exists(j.Part) ? new FileInfo(j.Part).Length : 0;
                    progress?.Invoke(new DlProgress { Have = h, Total = total, State = Net.IsOffline(ex) && !stalled ? "offline" : "reconnecting", Seconds = j.Sw.Elapsed.TotalSeconds });
                    Sleep(stalled ? 1 : Math.Min(15, 1 << Math.Min(fails, 4)), ct);
                }
                finally { dog.Dispose(); }
            }
            progress?.Invoke(new DlProgress { Have = total, Total = total, State = "downloading", Seconds = j.Sw.Elapsed.TotalSeconds });
            Log.Info($"downloaded {Path.GetFileName(j.Part)} in one stream: {(total - startHave) >> 20} MB in {j.Sw.Elapsed.TotalSeconds:0} s");
        }
    }
}
