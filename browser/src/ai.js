// Yathin AI client. Runs in the main process with Node's fetch, so no Origin header is sent.
const ENDPOINT = 'https://yathin-ai.yathinlooops.workers.dev';
const SYSTEM = 'You are Yathin AI, the assistant built into the Cue Prism web browser (Cue Prism · by Yathin Looops · Created by Yathin Pedamallu). Be friendly, clear and concise. Use short paragraphs or bullet points.';

function extract(obj) {
  if (!obj) return '';
  const c = obj.choices && obj.choices[0];
  if (c) return (c.delta && c.delta.content) || (c.message && c.message.content) || c.text || '';
  return obj.content || obj.response || '';
}

async function ask({ mode = 'chat', messages, image }, onDelta, signal) {
  const body = { mode, messages: [{ role: 'system', content: SYSTEM }, ...messages] };
  if (image) body.image = image;
  let r;
  try {
    r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error("Couldn't reach Yathin AI. Check your internet connection and try again.");
  }
  if (r.status === 429) {
    const err = new Error("You've used today's free Yathin AI limit. It resets tomorrow.");
    err.code = 429;
    throw err;
  }
  if (!r.ok) throw new Error(`Yathin AI is busy right now (error ${r.status}). Please try again in a moment.`);

  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '', raw = '', got = '';
  const handleLine = line => {
    line = line.trim();
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const t = extract(JSON.parse(payload));
      if (t) { got += t; onDelta(t); }
    } catch (e) {}
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const chunk = dec.decode(value, { stream: true });
    raw += chunk;
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { handleLine(buf.slice(0, i)); buf = buf.slice(i + 1); }
  }
  if (buf) handleLine(buf);
  if (!got) {
    // Not SSE: maybe a plain JSON answer or error.
    try {
      const j = JSON.parse(raw);
      const t = extract(j);
      if (t) { got = t; onDelta(t); }
      else if (j.error) throw new Error(typeof j.error === 'string' ? j.error : (j.error.message || 'Yathin AI returned an error.'));
    } catch (e) {
      if (e instanceof SyntaxError) {} else throw e;
    }
  }
  if (!got) throw new Error('Yathin AI sent an empty answer. Please try again.');
  return got;
}

module.exports = { ask, ENDPOINT };
