// New-tab wallpapers for signed-in Prism users: 300 solid colours, 900 photos (Lorem Picsum, Unsplash License)
// and wallpapers made with Yathin AI (free: Pollinations first, the Yathin AI worker's own image mode as backup).
// The choice is saved per account in settings.json (on this computer only: the Yathin AI worker has no
// settings store yet). Photos and AI pictures are downloaded once at screen resolution and cached in
// <userData>/wallpapers, served to the new tab page as cueprism://newtab/wp/<file>.
const { net, screen } = require('electron');
const fs = require('fs');
const path = require('path');
const account = require('./account');

let dir = null, settings = null, onChange = () => {};
let photos = null, photoById = null;

function init(userData, settingsStore, opts = {}) {
  dir = path.join(userData, 'wallpapers');
  settings = settingsStore;
  onChange = opts.onChange || onChange;
}

function loadPhotos() {
  if (photos) return photos;
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'photos.json'), 'utf8'));
  photos = { categories: raw.categories, photos: raw.photos };
  photoById = new Map(raw.photos.map(p => [p[0], p]));
  return photos;
}

// The 300 solid colours: 24 hues x 12 tones, plus 12 greys. Same list as pages/newtab.html draws.
function palette() {
  const tones = [[45, 94], [55, 88], [60, 80], [62, 71], [65, 62], [70, 54], [72, 46], [65, 38], [55, 30], [45, 23], [35, 16], [28, 60]];
  const out = [];
  for (const [s, l] of tones) for (let h = 0; h < 360; h += 15) out.push(hsl(h, s, l));
  for (let i = 0; i < 12; i++) out.push(hsl(0, 0, Math.round(97 - i * 8.3)));
  return out;
}
function hsl(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return '#' + [f(0), f(8), f(4)].map(x => x.toString(16).padStart(2, '0')).join('');
}

function screenSize() {
  try {
    const d = screen.getPrimaryDisplay();
    let w = Math.round(d.size.width * (d.scaleFactor || 1)), h = Math.round(d.size.height * (d.scaleFactor || 1));
    if (w < h) [w, h] = [h, w];
    const k = Math.min(1, 3840 / w, 2160 / h);
    w = Math.max(1280, Math.round(w * k)); h = Math.max(720, Math.round(h * k));
    return { w, h };
  } catch (e) { return { w: 1920, h: 1080 }; }
}

function all() { const m = settings.data.wallpapers; return m && typeof m === 'object' ? m : {}; }
function current() {
  const a = account.info();
  if (!a.signedIn) return null;
  const wp = all()[a.email];
  if (!wp) return null;
  if (wp.file && !fs.existsSync(path.join(dir, wp.file))) return null;
  return Object.assign({}, wp, wp.file ? { url: 'cueprism://newtab/wp/' + encodeURIComponent(wp.file) } : {});
}
function store(wp) {
  const a = account.info();
  if (!a.signedIn) throw new Error('Sign in to change wallpaper');
  const m = Object.assign({}, all());
  if (wp) m[a.email] = Object.assign({ at: Date.now() }, wp); else delete m[a.email];
  settings.data.wallpapers = m;
  settings.save();
  prune();
  const cur = current();
  onChange(cur);
  return cur;
}
function prune() {
  try {
    const keep = new Set(Object.values(all()).map(w => w && w.file).filter(Boolean));
    for (const f of fs.readdirSync(dir)) if (!keep.has(f) && !f.endsWith('.part')) fs.rmSync(path.join(dir, f), { force: true });
  } catch (e) {}
}

async function download(url, file, timeoutMs, accept = /^image\//) {
  fs.mkdirSync(dir, { recursive: true });
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await net.fetch(url, { signal: ac.signal, headers: { accept: 'image/*' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const ct = r.headers.get('content-type') || '';
    if (!accept.test(ct)) throw new Error('not an image (' + ct + ')');
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 2000) throw new Error('image too small');
    const p = path.join(dir, file);
    fs.writeFileSync(p + '.part', buf);
    fs.renameSync(p + '.part', p);
    return file;
  } finally { clearTimeout(t); }
}

function setColor(hex) {
  hex = String(hex || '').trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(hex)) throw new Error('Pick a colour');
  return store({ type: 'color', color: hex });
}

async function setPhoto(id) {
  loadPhotos();
  const p = photoById.get(Number(id));
  if (!p) throw new Error('Unknown photo');
  if (!account.signedIn()) throw new Error('Sign in to change wallpaper');
  const { w, h } = screenSize();
  const file = `photo-${p[0]}-${w}x${h}.jpg`;
  if (!fs.existsSync(path.join(dir, file))) await download(`https://picsum.photos/id/${p[0]}/${w}/${h}`, file, 60000);
  return store({ type: 'photo', id: p[0], author: p[1], unsplash: p[4], color: p[3], file, size: `${w}x${h}` });
}

// ---- Make with Yathin AI ----
// Kid-safe filter: on for kids accounts and for accounts that haven't told Yathin AI they're grown-ups.
const KID_BLOCK = /\b(kill(s|ing|ed)?|murder\w*|blood\w*|gor(e|y)|guns?|rifles?|pistols?|weapons?|knife|knives|bombs?|explosions?|war|wars|battle\w*|shoot\w*|dead|death|corpses?|skulls?|zombies?|demons?|devil|satan\w*|horror|scary|creepy|terrifying|nightmare|monsters?|torture\w*|suicide|self[- ]?harm|nude|nudity|naked|nsfw|sex\w*|porn\w*|erotic\w*|lingerie|bikini|underwear|boobs?|breasts?|butt|kiss\w*|drugs?|cocaine|heroin|weed|marijuana|cannabis|beer|wine|alcohol|vodka|whiskey|drunk|cigarettes?|smok(e|ing)|vape|vaping|gambl\w*|casino|nazi\w*|hitler|swastika|hate|racis\w*|terror\w*)\b/i;
function kidCheck(prompt) {
  const m = prompt.match(KID_BLOCK);
  return m ? `Kid-safe mode is on, so I can't make "${m[0]}". Try something like a rainbow over the mountains, a cozy space station, or a field of sunflowers.` : null;
}

const STYLES = {
  photo: 'photorealistic, cinematic lighting, highly detailed, sharp focus',
  painting: 'beautiful digital painting, soft brush strokes, rich colours',
  anime: 'anime style background art, vibrant colours, detailed scenery',
  minimal: 'minimalist flat vector art, clean shapes, calm colours, lots of empty space',
  dreamy: 'dreamy pastel colours, soft glow, ethereal atmosphere'
};

async function makeAi(prompt, style) {
  prompt = String(prompt || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  if (!account.signedIn()) throw new Error('Sign in to change wallpaper');
  if (prompt.length < 3) throw new Error('Describe the wallpaper you want');
  const kid = account.kidSafe();
  if (kid) { const why = kidCheck(prompt); if (why) { const e = new Error(why); e.code = 'kid'; throw e; } }
  const st = STYLES[style] || STYLES.photo;
  const full = `${prompt}. Wide desktop wallpaper, ${st}, no text, no watermark, no logos` + (kid ? ', kid-friendly, bright, cheerful, wholesome, safe for children' : '');
  const { w, h } = screenSize();
  const k = Math.min(1, 1920 / w);
  const gw = Math.round(w * k), gh = Math.round(h * k);
  const seed = Math.floor(Math.random() * 1e9);
  const file = `ai-${Date.now()}.jpg`;
  let used = 'pollinations', firstErr = null;
  // 1) Pollinations: free, no key, any size.
  try {
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(full)}?width=${gw}&height=${gh}&seed=${seed}&nologo=true&private=true&model=flux` + (kid ? '&safe=true' : '');
    await download(url, file, 120000);
  } catch (e) {
    firstErr = e;
    // 2) The Yathin AI worker's own image mode (Cloudflare Workers AI, free tier; square 1024 picture).
    used = 'yathin-ai';
    try {
      const r = await fetch(account.BRAIN, { method: 'POST', headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ mode: 'image', auth: account.token(), kid, messages: [{ role: 'user', content: `Make a wide desktop wallpaper (no text): ${prompt}. Style: ${st}.` }] }) });
      if (r.status === 429) throw new Error("You've made today's free Yathin AI pictures. Try again tomorrow.");
      if (!r.ok) throw new Error('Yathin AI is busy (' + r.status + ')');
      const txt = await r.text();
      const line = txt.split('\n').find(l => l.startsWith('data:') && l.includes('{'));
      const j = line ? JSON.parse(line.slice(5).trim()) : {};
      if (!j.image) { const q = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content; throw new Error(q || 'Yathin AI could not make that picture'); }
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, file), Buffer.from(String(j.image).split(',')[1], 'base64'));
    } catch (e2) {
      throw new Error(e2.message && !/fetch failed/i.test(e2.message) ? e2.message : "Couldn't make the picture right now (" + (firstErr && firstErr.message) + '). Please try again.');
    }
  }
  return store({ type: 'ai', prompt, style: STYLES[style] ? style : 'photo', kidSafe: kid, file, via: used });
}

function clear() { return store(null); }

module.exports = { init, loadPhotos, palette, current, setColor, setPhoto, makeAi, clear, kidCheck, screenSize };
