// A whole dinner with a call, without Sign-Speak: a small server that answers like theirs
// (docs.sign-speak.com/guides/realtime), a second page at the other end of the line, and the
// practice family in front of the microphone.
//
//   PLAYWRIGHT=…/playwright-core/index.mjs CHROME=/usr/bin/google-chrome node test/dinner.e2e.mjs

import http from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { extname, join } from 'node:path';
import assert from 'node:assert/strict';

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT).href);
const DOCS = fileURLToPath(new URL('../docs/', import.meta.url)), truth = JSON.parse(readFileSync(`${DOCS}dinner/truth.json`));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.flac': 'audio/flac' };
const ALL = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, Authorization', 'Access-Control-Allow-Methods': '*, PATCH, DELETE', 'Access-Control-Expose-Headers': 'Location' };
const seen = { asked: [], patches: [], hungUp: 0, spoken: [], feedback: [] };
let far;                                   // the page at the other end

const body = (req) => new Promise((done) => { const all = []; req.on('data', (d) => all.push(d)); req.on('end', () => done(Buffer.concat(all).toString())); });
const server = http.createServer(async (req, res) => {
  const say = (code, type, text, more = {}) => { res.writeHead(code, { ...ALL, 'Content-Type': type, ...more }); res.end(text); };
  if (req.method === 'OPTIONS') return say(204, 'text/plain', '');
  const { pathname } = new URL(req.url, 'http://x');
  if (!pathname.startsWith('/v1/')) {
    if (pathname === '/config.json') return say(200, 'application/json', JSON.stringify({ home: `http://localhost:${server.address().port}/v1` }));
    try { const f = join(DOCS, pathname === '/' ? 'index.html' : pathname); return say(200, TYPES[extname(f)] ?? 'application/octet-stream', readFileSync(f)); } catch { return say(404, 'text/plain', 'no'); }
  }
  const text = await body(req), key = req.headers.authorization?.slice(7);
  seen.asked.push([req.method, pathname, key?.slice(0, 8), req.headers['content-type']]);
  if (pathname === '/v1/realtime/client_secrets') {
    if (key !== 's8k_pk_test') return say(401, 'application/json', '{"error":{"message":"no"}}');
    seen.session = JSON.parse(text); seen.beta = req.headers['sign-speak-beta'];
    return say(200, 'application/json', JSON.stringify({ id: 'cs_1', client_secret: { value: 's8k_cs_1', expires_at: Date.now() / 1000 + 60 }, session: seen.session.session, ice_servers: [] }));
  }
  if (pathname === '/v1/realtime/calls' && req.method === 'POST') {
    seen.offer = text;
    return say(201, 'application/sdp', await far.evaluate((sdp) => window.answer(sdp), text), { Location: '/v1/realtime/calls/call_1' });
  }
  if (pathname === '/v1/realtime/calls/call_1' && req.method === 'PATCH') { seen.patches.push(text); for (const c of text.match(/a=candidate.*/g) ?? []) await far.evaluate(([c, mid]) => window.candidate(c.slice(2).trim(), mid), [c, text.match(/a=mid:(\S+)/)[1]]); return say(204, 'text/plain', ''); }
  if (pathname === '/v1/realtime/calls/call_1') { seen.hungUp++; return say(204, 'text/plain', ''); }
  if (pathname === '/v1/audio/speech') { seen.spoken.push(JSON.parse(text)); return say(200, 'audio/mpeg', readFileSync(`${DOCS}dinner/piano-1.mp3`)); }
  if (pathname === '/v1/feedback') { seen.feedback.push(JSON.parse(text)); return say(200, 'application/json', '{}'); }
  return say(404, 'application/json', '{}');
});
await new Promise((go) => { server.listen(0, go); });
const home = `http://localhost:${server.address().port}`;

const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
const ctx = await b.newContext({ viewport: { width: 700, height: 520 } });
far = await ctx.newPage();
await far.goto(`${home}/fonts.css`);
await far.evaluate(() => {
  window.got = [];
  window.answer = async (sdp) => {
    const pc = window.pc = new RTCPeerConnection();
    pc.ondatachannel = ({ channel }) => { window.line = channel; channel.onmessage = ({ data }) => window.got.push(JSON.parse(data)); };
    pc.ontrack = ({ track }) => { if (track.kind !== 'audio') return; const a = document.createElement('audio'); a.muted = true; a.srcObject = new MediaStream([track]); a.play(); const c = new AudioContext(), n = c.createAnalyser(), x = new Float32Array(n.fftSize = 1024); c.createMediaStreamSource(a.srcObject).connect(n); track.onunmute = () => { window.began ??= performance.now(); }; window.began ??= performance.now(); window.level = () => { n.getFloatTimeDomainData(x); return Math.hypot(...x) / 32; }; };
    await pc.setRemoteDescription({ type: 'offer', sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await new Promise((go) => { if (pc.iceGatheringState === 'complete') go(); pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && go(); setTimeout(go, 3000); });
    return pc.localDescription.sdp;
  };
  window.candidate = (c, mid) => window.pc.addIceCandidate({ candidate: c, sdpMid: mid }).catch(() => {});
  window.tell = (e) => window.line.send(JSON.stringify({ event_id: 'x', ...e }));
});

const p = await ctx.newPage();
p.on('pageerror', (e) => console.log('ERROR', String(e.stack).slice(0, 700)));
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver|GPU stall/.test(m.text())) console.log('·', m.text().slice(0, 300)); });
await p.addInitScript(() => {
  navigator.mediaDevices.getUserMedia = async () => {
    const c = window.stage = new AudioContext(), out = c.createMediaStreamDestination(), hum = c.createConstantSource(), v = document.createElement('canvas');
    hum.offset.value = 0; hum.connect(out); hum.start();
    v.width = 320; v.height = 240; const g = v.getContext('2d'); setInterval(() => { g.fillStyle = `hsl(${Date.now() / 20 % 360} 50% 50%)`; g.fillRect(0, 0, 320, 240); }, 100);
    const load = async (n) => c.decodeAudioData(await (await fetch(`dinner/${n}-mic.flac`)).arrayBuffer()), tracks = { hello: await load('hello'), dinner: await load('dinner') };
    window.playTrack = (n, from = 0, long = 999) => { const s = c.createBufferSource(); s.buffer = tracks[n]; s.connect(out); s.start(c.currentTime + 0.05, from, long); return window.nevermind.now; };
    return new MediaStream([...out.stream.getAudioTracks(), ...v.captureStream(12).getVideoTracks()]);
  };
});
await p.goto(home);
await p.waitForFunction(() => document.body.dataset.ready);
await p.click('#real');
await p.evaluate(() => { document.querySelectorAll('#names li').forEach((li) => { li.querySelector('input').value = ''; }); });
const names = ['Mom', 'Grandma', 'Theo', 'Nia'];
for (const [i, n] of names.entries()) await p.locator('#names input').nth(i).fill(n);
await p.click('#oneMore'); await p.locator('#names input').nth(4).fill('Ray');
await p.fill('[name=me]', 'Robin'); await p.fill('[name=key]', 's8k_sk_test');
await p.click('#setForm [type=submit]');
assert.match(await p.textContent('#setTrouble'), /secret key/);
await p.fill('[name=key]', 's8k_pk_test'); await p.check('[name=learn]');
const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1);
await p.click('#setForm [type=submit]');

// Everybody says one sentence
const ids = { dana: 'p0', jo: 'p1', theo: 'p2', nia: 'p3', ray: 'p4' };
for (const [who, id] of Object.entries(ids)) {
  await p.waitForFunction((id) => window.nevermind.asks === id && window.playTrack, id, { timeout: 60000 }).catch(async (e) => { console.log('stuck:', await p.evaluate(() => JSON.stringify({ asks: window.nevermind.asks, note: document.querySelector('#noteText').textContent, began: window.nevermind.began, lately: window.nevermind.lately, sent: window.nevermind.listener?.sent, late: window.nevermind.listener?.late }))); throw e; });
  const e = truth.hello.events.find((x) => x.who === who);
  await p.evaluate(([a, l]) => window.playTrack('hello', a, l), [e.from - 0.1, e.to - e.from + 0.2]);
}
await p.waitForFunction(() => window.nevermind.asks === null, null, { timeout: 30000 });
await p.waitForFunction(() => window.nevermind.line === 'open', null, { timeout: 20000 });
await far.waitForFunction(() => window.line?.readyState === 'open');
console.log(at(), 'the call is open');
assert.deepEqual(seen.session.session.modalities, ['slr', 'asr']);
assert.equal(seen.beta, 'slr-continuous, sign-activity-detection');
assert.ok(seen.offer.indexOf('m=audio') < seen.offer.indexOf('m=video'));
await far.evaluate(() => window.tell({ type: 'session.admitted', session: {} }));

// They talk. The far end hears it and sends the words back a little later, with times of its own.
const LONG = 24, said = truth.dinner.events.filter((e) => !e.laugh && e.from < LONG);
const start = await p.evaluate((l) => window.playTrack('dinner', 0, l), LONG);
const first = said[0].from, heardAt = await far.evaluate(() => new Promise((go) => { const f = () => (window.level() > 0.004 ? go((performance.now() - window.began) / 1000) : setTimeout(f, 10)); f(); }));
const shift = start + 0.05 + first - heardAt;                     // the truth the page has to find by itself
await Promise.all(said.map(async (e, i) => {
  const words = e.text.split(' '), wait = (t) => far.evaluate((t) => new Promise((go) => { setTimeout(go, Math.max(0, window.began + t * 1000 - performance.now())); }), t), my = (t) => t - first + heardAt;
  for (const [part, late] of [[0.5, 0.8], [1, 1.2]]) {
    await wait(my(e.from + (e.to - e.from) * part) + late);
    const text = words.slice(0, Math.ceil(words.length * part)).join(' '), done = part === 1;
    await far.evaluate((x) => window.tell(x), { type: `asr.transcript.${done ? 'done' : 'delta'}`, item_id: `i${i}`, text, confidence: 0.9, segments: [{ id: 0, start: my(e.from), end: my(e.from + (e.to - e.from) * part), status: done ? 'final' : 'tentative', text }] });
  }
}));
await p.waitForTimeout(2500);
const found = await p.evaluate(() => ({ lines: window.nevermind.table.lines.map((l) => ({ who: l.who, text: l.text, laugh: l.laugh })), shift: window.nevermind.call.clock.shift, slow: window.nevermind.listener.slow }));
let right = 0;
for (const e of said) { const l = found.lines.find((x) => x.text.includes(e.text)); if (l?.who === ids[e.who]) right++; else console.log('   wrong:', e.who, e.text, '→', l?.who); }
console.log(at(), `${right} of ${said.length} sentences with the right person; clock off by ${(found.shift - shift).toFixed(2)} s; ${found.slow.toFixed(2)} s of work for each second`);
await p.screenshot({ path: '/tmp/e2e.png' });

// The guest signs
const ev = (x) => far.evaluate((x) => window.tell(x), x);
await ev({ type: 'sign_activity_detection.activity', state: 'signing' });
await ev({ type: 'slr.transcript.delta', item_id: 's1', model: 'iris.5.glimpse', text: 'I take piano', segments: [] });
await p.waitForTimeout(500);
await ev({ type: 'slr.transcript.done', item_id: 's1', model: 'iris.5.glance', text: "I'll take the piano.", segments: [{ id: 'seg_1', start: 0, end: 1, status: 'final', text: "I'll take the piano." }], confidence: 0.9 });
await ev({ type: 'sign_activity_detection.activity', state: 'idle' });
await p.waitForFunction(() => window.nevermind.table.floor.state === 'closing', null, { timeout: 5000 });
await p.waitForFunction(() => window.nevermind.table.floor.state === 'open', null, { timeout: 15000 });
assert.equal(seen.spoken[0].input, "I'll take the piano.");
await p.waitForTimeout(700);
const got = await far.evaluate(() => window.got.map((e) => e.type));
assert.deepEqual(got, ['asr.mute', 'asr.unmute']);
console.log(at(), 'the guest was heard; the microphone was closed while the page spoke');

// They stop the ring and change a word
await ev({ type: 'slr.transcript.done', item_id: 's2', model: 'iris.5.glance', text: 'I love a banana.', segments: [{ id: 'seg_2', start: 5, end: 6, status: 'final', text: 'I love a banana.' }], confidence: 0.5 });
await p.waitForFunction(() => window.nevermind.table.floor.state === 'closing', null, { timeout: 8000 });
await p.click('#plate');
await p.fill('#sayText', 'I love the piano.'); await p.click('#sayForm [type=submit]');
await p.waitForFunction(() => window.nevermind.table.floor.state === 'open', null, { timeout: 15000 });
assert.equal(seen.spoken[1].input, 'I love the piano.');
assert.deepEqual(seen.feedback[0], { segment_id: 'seg_2', rating: 'bad', correction: 'I love the piano.' });
console.log(at(), 'the corrected words were spoken and sent back as a correction');

await p.click('#leave');
await p.waitForFunction(() => window.nevermind.mood === 'pattern');
await p.click('#choices button');
await p.waitForFunction(() => window.nevermind.mood === 'door' && window.nevermind.table.lines.length === 0, null, { timeout: 8000 });
assert.equal(seen.hungUp, 1);
console.log(at(), 'the call is over, the cloth is empty');
assert.ok(right >= said.length - 1); assert.ok(Math.abs(found.shift - shift) < 0.35);
await b.close(); server.close();
