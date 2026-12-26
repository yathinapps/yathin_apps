/* Yathin AI inside Edizor: same request shape as the other Looops AI apps ({v:2, mode:"gem", app}),
   same shared sign-in (yai-user + yai2-sess from /ya-account.js) and the kid-safety rule from /ya-safe.js.
   Auto captions: Whisper tiny (English) in the browser via transformers.js, loaded only when asked. */
const BRAIN = 'https://yathin-ai.yathinlooops.workers.dev', L = localStorage;
export const APP = 'edizor';
function sess() { try { const s = JSON.parse(L.getItem('yai2-sess') || 'null'); return s && s.u === L.getItem('yai-user') && s.x > Date.now() ? s.t : undefined } catch (e) { } }
function plus() { try { if (L.getItem('yai-plus') === '1') return true; const c = JSON.parse(L.getItem('yai-plus-st') || 'null'); return !!(c && c.u === L.getItem('yai-user') && c.s && c.s.plus) } catch (e) { return false } }
export const signedIn = () => !!sess();
function err(msg, html) { const e = new Error(msg); e.html = html; return e }
function parseJSON(t) {
  t = String(t || '').replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(t) } catch (e) { }
  const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)) } catch (e) { } }
  return null;
}
const SYS = 'You are Yathin AI inside Edizor, a free video editor in the browser made by Yathin Pedamallu (a 10-year-old) for Yathin Looops. ' +
  'You help kids and families edit short videos: beat edits, titles, captions and effects. Keep words short, fun and positive. Reply with ONLY one valid JSON object that matches the schema. No markdown.';
export async function ask(user, kind, schemaHint) {
  if (window.yaSafe && window.yaSafe.check(user)) throw err('Let’s talk to a grown-up you trust about that. 💛');
  const sys = SYS + (window.yaSafe ? ' ' + window.yaSafe.rule : '');
  const body = { v: 2, mode: 'gem', model: 'gemini-flash-latest', app: APP, kind: kind || 'edit', auth: sess(), plus: plus(),
    req: { systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: user + (schemaHint ? '\nJSON schema: ' + schemaHint : '') }] }], generationConfig: { maxOutputTokens: 2500, temperature: .7, responseMimeType: 'application/json' } } };
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 60000); let r;
    try { r = await fetch(BRAIN, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body), signal: ctl.signal }) }
    catch (e) { clearTimeout(to); throw err(navigator.onLine === false ? 'You’re offline. Yathin AI needs the internet (editing still works offline).' : 'Couldn’t reach Yathin AI. Check your internet and try again.') }
    clearTimeout(to);
    const j = await r.json().catch(() => ({}));
    if (r.status === 429 || j.limit) throw err((j.error && j.error.message) || 'You’ve used your Yathin AI for now. Try again later.');
    if (r.status === 401 || r.status === 403) { if (j.error === 'login_required') throw err('Sign in to Yathin AI first.', 'Yathin AI wants you to sign in first: use the <b>Sign in</b> button at the top, then try again.'); throw err('Yathin AI can’t do that one' + (j.error && j.error.message ? ': ' + j.error.message : '.')) }
    if (!r.ok) { if (attempt === 0 && r.status >= 500) continue; throw err('Yathin AI is busy (' + r.status + '). Try again in a minute.') }
    const c = ((j.candidates || [])[0] || {}).content, t = c && c.parts ? c.parts.map(p => p.text || '').join('') : '';
    const out = parseJSON(t); if (out) return out;
    if (attempt === 0) { body.req.contents.push({ role: 'model', parts: [{ text: t.slice(0, 1500) }] }, { role: 'user', parts: [{ text: 'That was not valid JSON. Reply again with ONLY the JSON object.' }] }); continue }
    throw err('Yathin AI sent something I couldn’t read. Try again.');
  }
}

// ── auto captions (optional, heavy: ~40 MB model the first time) ──
let asr = null;
export async function captions(pcm16k, onStatus, words) {
  if (!asr) {
    onStatus && onStatus('Loading the speech model (about 40 MB, first time only)…');
    const T = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
    T.env.allowLocalModels = false;
    asr = await T.pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny.en', { dtype: 'q8', progress_callback: p => { if (p && p.status === 'progress' && p.total) onStatus && onStatus('Loading the speech model… ' + Math.round(p.loaded / p.total * 100) + '%') } });
  }
  onStatus && onStatus('Listening… (this runs on your device)');
  let out = null;
  // word-level timing when the model can give it; phrase timing otherwise (the app spreads words inside each phrase)
  if (words) try { out = await asr(pcm16k, { chunk_length_s: 30, stride_length_s: 5, return_timestamps: 'word' }) } catch (e) { console.warn('word timestamps unavailable', e) }
  if (!out) out = await asr(pcm16k, { chunk_length_s: 30, stride_length_s: 5, return_timestamps: true });
  return (out.chunks || []).map(c => ({ text: String(c.text || '').trim(), t0: c.timestamp[0] || 0, t1: c.timestamp[1] == null ? (c.timestamp[0] || 0) + 2 : c.timestamp[1] })).filter(c => c.text);
}
