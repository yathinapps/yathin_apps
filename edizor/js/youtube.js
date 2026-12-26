/* Upload to YouTube with the person's own Google account (Google Identity Services token + YouTube Data API
   resumable upload). Uses the Looops Google web client already in this site. Off by default ("coming soon")
   until the owner enables the YouTube Data API v3 + the youtube.upload scope for that client. */
export const CLIENT_ID = '148201480683-9894qd6i7mjoqmrujbvq50k0pekqtafs.apps.googleusercontent.com';
export const enabled = () => /[?&]yt=1\b/.test(location.search) || localStorage.getItem('edz-yt') === '1';
function gis() { return new Promise((ok, no) => { if (window.google && google.accounts && google.accounts.oauth2) return ok(); const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = () => ok(); s.onerror = () => no(new Error('Couldn’t load Google sign-in.')); document.head.appendChild(s) }) }
export async function token() {
  await gis();
  return new Promise((ok, no) => {
    const c = google.accounts.oauth2.initTokenClient({ client_id: CLIENT_ID, scope: 'https://www.googleapis.com/auth/youtube.upload', callback: r => r && r.access_token ? ok(r.access_token) : no(new Error((r && r.error_description) || 'Google didn’t give permission.')), error_callback: e => no(new Error(e && e.message || 'Sign-in was closed.')) });
    c.requestAccessToken({ prompt: '' });
  });
}
export async function upload(file, meta, onp, signal) {
  const tk = await token();
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', { method: 'POST', signal,
    headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(file.size) },
    body: JSON.stringify({ snippet: { title: (meta.title || 'My Edizor video').slice(0, 100), description: (meta.description || '') + '\n\nEdited with Edizor (Yathin Looops)', categoryId: '22' }, status: { privacyStatus: meta.privacy || 'private', selfDeclaredMadeForKids: !!meta.forKids } }) });
  if (!init.ok) { const t = await init.text(); throw new Error(/accessNotConfigured|has not been used|disabled/i.test(t) ? 'YouTube uploads aren’t switched on for Edizor yet.' : 'YouTube said no (' + init.status + ').') }
  const loc = init.headers.get('Location'); if (!loc) throw new Error('YouTube didn’t give an upload address.');
  const CH = 8 * 1024 * 1024; let pos = 0;
  while (pos < file.size) {
    const endb = Math.min(file.size, pos + CH);
    const r = await fetch(loc, { method: 'PUT', signal, headers: { Authorization: 'Bearer ' + tk, 'Content-Range': 'bytes ' + pos + '-' + (endb - 1) + '/' + file.size }, body: file.slice(pos, endb) });
    if (r.status === 308) { const rg = r.headers.get('Range'); pos = rg ? +rg.split('-')[1] + 1 : endb; onp && onp(pos / file.size); continue }
    if (r.ok) { const j = await r.json(); onp && onp(1); return j }
    throw new Error('Upload stopped (' + r.status + ').');
  }
}
