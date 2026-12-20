// Headless test of the sign-in loopback server (src/signin-loopback.js): good state, bad state, bad credential,
// a credential the account step rejects (page may retry), one-shot close, cancel and timeout. Plain Node.
const http = require('http');
const path = require('path');
const assert = require('assert');
const loopback = require(path.join(__dirname, '..', 'src', 'signin-loopback.js'));

const CRED = 'eyJhbGciOiJSUzI1NiJ9.eyJlbWFpbCI6InRAZXhhbXBsZS5jb20ifQ.c2ln';
function get(port, p) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: p, agent: false }, res => {
      let body = ''; res.setEncoding('utf8');
      res.on('data', d => { body += d; }); res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.setTimeout(3000, () => req.destroy(new Error('request timed out')));
  });
}
const closed = srv => new Promise(r => setTimeout(() => r(!srv.listening), 150));
let n = 0;
const ok = name => { n++; console.log('✓', name); };

(async () => {
  // 1. state check, bad state, bad credential, then success
  {
    const seen = [];
    const lb = await loopback.start({ onCredential: async c => { seen.push(c); return { signedIn: true, email: 't@example.com' }; } });
    assert(Number.isInteger(lb.port) && lb.port > 0, 'port'); assert(/^[a-f0-9]{48}$/.test(lb.state), 'state is random hex');
    const lb2 = await loopback.start({ onCredential: async () => 1 });
    assert.notStrictEqual(lb.state, lb2.state, 'states differ'); lb2.cancel();
    assert.strictEqual((await lb2.result).reason, 'cancelled'); ok('each sign-in gets its own random state; cancel works');
    let r = await get(lb.port, `/cb?state=${'0'.repeat(48)}&cred=${CRED}`);
    assert.strictEqual(r.status, 403); assert.strictEqual(seen.length, 0); ok('wrong state rejected (403), credential not used');
    r = await get(lb.port, `/cb?cred=${CRED}`);
    assert.strictEqual(r.status, 403); ok('missing state rejected');
    r = await get(lb.port, `/cb?state=${lb.state}&cred=not-a-jwt<script>`);
    assert.strictEqual(r.status, 400); assert.strictEqual(seen.length, 0); assert(!r.body.includes('<script>alert')); ok('malformed credential rejected');
    r = await get(lb.port, `/other?state=${lb.state}`); assert.strictEqual(r.status, 404); ok('other paths 404');
    assert(lb.server.listening, 'still listening after rejects');
    r = await get(lb.port, `/cb?state=${lb.state}&cred=${CRED}`);
    assert.strictEqual(r.status, 200); assert(r.body.includes('You&#39;re signed in to Prism') && r.body.includes('You can close this tab.'));
    assert.deepStrictEqual(seen, [CRED]);
    const res = await lb.result; assert(res.ok && res.value.email === 't@example.com'); ok('right state + credential: finish() called once, branded success page');
    assert(await closed(lb.server), 'server closed'); ok('server closes after use');
    await assert.rejects(get(lb.port, `/cb?state=${lb.state}&cred=${CRED}`)); ok('second use refused (port closed)');
  }
  // 2. account step fails: error text shown, server keeps waiting, then a retry succeeds
  {
    let calls = 0;
    const lb = await loopback.start({ onCredential: async () => { if (++calls === 1) throw new Error("Google sign-in didn't work. Please try again."); return 'ok'; } });
    let r = await get(lb.port, `/cb?state=${lb.state}&cred=${CRED}`);
    assert.strictEqual(r.status, 400); assert(r.body.includes('Google sign-in didn&#39;t work')); assert(lb.server.listening);
    r = await get(lb.port, `/cb?state=${lb.state}&cred=${CRED}`);
    assert.strictEqual(r.status, 200); assert.strictEqual((await lb.result).value, 'ok'); ok('error text shown, retry with a new credential works');
  }
  // 3. timeout
  {
    const t0 = Date.now();
    const lb = await loopback.start({ timeoutMs: 300, onCredential: async () => { throw new Error('should not be called'); } });
    const res = await lb.result;
    assert.strictEqual(res.ok, false); assert.strictEqual(res.reason, 'timeout'); assert(Date.now() - t0 >= 280);
    assert(await closed(lb.server)); ok('times out and closes (default ' + loopback.TIMEOUT_MS / 60000 + ' min)');
    assert.strictEqual(loopback.TIMEOUT_MS, 5 * 60 * 1000);
  }
  // 4. listens on loopback only
  {
    const lb = await loopback.start({});
    assert.strictEqual(lb.server.address().address, '127.0.0.1'); lb.cancel(); await lb.result; ok('bound to 127.0.0.1 only');
  }
  console.log(`sign-in loopback: ${n} checks passed`);
  process.exit(0);
})().catch(e => { console.error('✗ sign-in loopback test failed:', e && e.stack || e); process.exit(1); });
