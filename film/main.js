// The film: the page itself, moved on picture by picture, with a camera over the table. What the page finds in the
// sound was recorded from the running page (heard.json). The words of the family and of the guest come from a script.

import { App, Practice, Listener } from '../src/app.js';
import { Saying, FACES, Print } from '../src/cloth/words.js';
import { sampler } from '../src/cloth/field.js';
import { AT, FLOW, TEXTS, FACTS, FACT, CARDS, CAMERA, MUSIC, END } from './script.js';
import TUNE from './tune.json';

const $ = (s) => document.querySelector(s), app = new App({ folder: '../docs/', film: true, sharper: { talking: 'table' } }), t = app.table;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10)), mix = (a, b, k) => a + (b - a) * k, between = (x, a, b, soft = 0.45) => Math.min(ease((x - a) / soft), ease((b - x) / soft));
const film = (window.film = { app, time: 0, end: END, marks: [], ticks: [], said: [] });
app.fine = 2.7; app.filmed = 0; app.score = []; app.titleY = 318; app.patternY = 400; app.patternTime = 4.6;
app.spoken = Object.fromEntries(FLOW.signs.map((s, i) => [s, `piano-${i + 1}`]));

film.mark = (what) => film.marks.push([+film.time.toFixed(3), what]);
const marked = (what) => film.marks.find((m) => m[1] === what)?.[0];

// ---------------------------------------------------------------- the camera

const keys = [];
app.direct = (p) => {
  const now = film.time, l = app.l;
  for (const k of CAMERA) if (!keys.includes(k)) { if (k.at0) { const m = marked(k.at0); if (m === undefined) continue; keys.push(k); k.t += m; } else keys.push(k); }
  let x = keys[0].at[0], y = keys[0].at[1], z = Math.log(keys[0].zoom);
  for (const k of keys) { const f = ease((now - (k.t - k.move)) / k.move); x = mix(x, k.at[0], f); y = mix(y, k.at[1], f); z = mix(z, Math.log(k.zoom), f); }
  x += Math.sin(now * 0.31) * 0.3; y += Math.sin(now * 0.23 + 1) * 0.3; z = Math.exp(z) * (1.004 + 0.004 * Math.sin(now * 0.4));
  const roomX = Math.max(0, (l.W - l.W / z) / 2), roomY = Math.max(0, (l.H - l.H / z) / 2), cx = Math.max(-roomX, Math.min(roomX, x)), cy = Math.max(-roomY, Math.min(roomY, y));
  p.camera = [l.width / 2 - (l.middle[0] + cx * l.scale) * z, l.height / 2 - (l.middle[1] + cy * l.scale) * z, z];
  film.before(p, now);
};

// ---------------------------------------------------------------- the film's own words, woven into the cloth

const woven = new Map();
function weave(p, now, { text, from, to, x, y, size = 46, colour = [0.96, 0.92, 0.82], face = FACES.cloth, slow = 0.055 }) {
  const there = between(now, from, to);
  if (there <= 0) return;
  let s = woven.get(text);
  if (!s) { s = new Saying(size, 1e6, app.fine, face); s.set(text.split(' ').map((w, i) => ({ text: w, at: (from + i * slow) * 1000 }))); woven.set(text, s); }
  s.moving = true; s.draw(now * 1000);
  p.words.push({ block: s, x: x - s.wide / 2 + s.outer[0] / 2 - s.pad, y: y + s.outer[1] / 2 - s.pad, w: s.outer[0], h: s.outer[1], colour, there });
}

// 175 crosses, and 141 of them go dark.
const order = Array.from({ length: 175 }, (_, i) => i).sort((a, b) => ((a * 7919) % 1753) - ((b * 7919) % 1753)), dark = new Map(order.slice(0, 141).map((n, i) => [n, i / 141]));
function crosses(now, out) {
  const { from, out: gone, to } = AT.crosses;
  if (now < from || now > to + 0.6) return;
  for (let i = 0; i < 175; i++) {
    const row = i % 7, col = Math.floor(i / 7), x = 960 + (col - 12) * 47, y = 502 + (row - 3) * 47, come = Math.min(1, (now - from - (i / 175) * 2.6) / 0.1), r = 12;
    if (come <= 0) continue;
    const off = dark.has(i) ? ease((now - gone - dark.get(i) * 2.0) / 0.35) : 0, a = come * ease((to + 0.5 - now) / 0.5) * mix(1, 0.2, off), c = [mix(0.97, 0.36, off), mix(0.88, 0.44, off), mix(0.66, 0.66, off)];
    out.push(x - r, y - r, x + r, y + r, ...c, a); if (come > 0.5) out.push(x + r, y - r, x - r, y + r, ...c, a);
  }
}

// The music of the end: a stitch for each note
function notes(now, out) {
  const start = marked('the pattern'), last = marked('last');
  if (start === undefined || (last && now > last + 7)) return;
  let beat = 0;
  for (const [note, long, wrong] of TUNE.close) {
    const age = now - (start + MUSIC.start + beat * MUSIC.beat), x = MUSIC.x + beat * MUSIC.wide, wide = Math.min(long, 3) * MUSIC.wide - 7, y = MUSIC.y - (note - 65) * MUSIC.step;
    beat += long;
    if (age < 0 || !note) continue;
    const come = Math.min(1, age / 0.12), glow = Math.exp(-age * 2.4), turn = wrong ? 0.62 : 0, half = (wide / 2) * (wrong ? 0.8 : 1), mx = x + wide / 2, c = wrong ? [1, 0.42, 0.3] : [0.96, 0.92, 0.82];
    out.push(mx - half * Math.cos(turn), y - half * Math.sin(turn), mx + half * Math.cos(turn) * (2 * come - 1), y + half * Math.sin(turn) * (2 * come - 1), ...c.map((v) => v * (1 + glow * 0.8)), 0.62 + 0.38 * glow);
  }
}

film.before = (p, now) => {
  const sewn = [];
  crosses(now, sewn); notes(now, sewn);
  if (sewn.length) { const all = new Float32Array(p.stitches.length + sewn.length); all.set(p.stitches); all.set(sewn, p.stitches.length); p.stitches = all; }
  p.thick = now < AT.table ? 4.2 : app.mood === 'pattern' ? 5.6 : app.mood === 'after' ? 3.4 : p.thick;
  for (const w of TEXTS) weave(p, now, w);
  const empty = marked('empty');
  if (empty !== undefined) FACTS.forEach((two, i) => two.forEach((text, k) => weave(p, now, { text, from: empty + 0.15 + i * FACT.long + k * 0.5, to: empty + (i + 1) * FACT.long - 0.05, x: 960, y: 420 + k * FACT.size * 1.36, size: FACT.size, slow: 0.05, colour: i === 3 && k ? [0.96, 0.8, 0.42] : undefined })));
  const last = marked('last');
  if (last !== undefined) {
    weave(p, now, { text: 'Try the practice dinner. It needs no key and no camera.', from: last + 1.5, to: 1e9, x: 960, y: 610, size: 44, colour: [0.96, 0.8, 0.42] });
    weave(p, now, { text: 'Made with Claude Code for the IRIS 5 Hackathon of Sign-Speak.', from: last + 2.6, to: 1e9, x: 960, y: 742, size: 28, colour: [0.72, 0.78, 0.9], slow: 0.02 });
    weave(p, now, { text: 'Music: “Home! Sweet Home!”, Henry Bishop, 1823, on an old piano with three wrong notes.', from: last + 2.8, to: 1e9, x: 960, y: 786, size: 28, colour: [0.72, 0.78, 0.9], slow: 0.02 });
  }
  // The lamp comes on when the table is laid.
  if (now < AT.blank) { const on = ease((now - AT.table) / 1.6); p.lamp = [mix(0, p.lamp[0], on), mix(-4, p.lamp[1], on), mix(0.6, p.lamp[2], on)]; p.reach = mix(80, p.reach, on); }
};

// ---------------------------------------------------------------- what happens

const lay = (keys, v) => { app.toLay = { ...app.toLay, ...Object.fromEntries(keys.map((k) => [k, v])) }; };
const ALL = ['bread', 'gravy', 'pie', 'potatoes', 'beans', 'seat0', 'seat1', 'seat2', 'seat3', 'seat4', 'glass', 'talking'];
const put = (who, text, slow) => { const now = app.now, words = text.split(' ').map((w, i) => ({ text: w, at: now + i * slow })); t.lines.push({ id: `film${t.lines.length}`, who, parts: [], from: now, to: now, words, text, final: true }); };

async function story() {
  const at = (s) => app.after(s - film.time), now = () => app.now, { script } = app.practice;
  app.mood = 'dinner';
  await at(AT.table);
  for (const k of ALL) { lay([k], 1); await app.after(0.08); }

  // The talk about the house, as it looks to somebody who can't hear it
  await at(AT.blank);
  app.begin();
  const [, a, b] = FLOW.house, talk = script.dinner.events.filter((e) => e.from >= a && e.from < b), laugh = talk.find((e) => e.laugh);
  for (const e of talk.filter((x) => x.text && x.from < laugh.from)) {
    const words = e.text.split(' ');
    (async () => {
      await app.after((e.from - a) / AT.pace);
      for (let n = 1; n <= words.length; n++) {
        const line = t.heard({ id: `blank-${e.id}`, from: now(), to: now(), text: words.slice(0, n).join(' '), final: n === words.length, who: e.who }, now());
        line.whole = e.text; line.blank = true;
        film.ticks.push(film.time);
        await app.after((e.to - e.from) / AT.pace / words.length);
      }
    })();
  }
  await app.after((laugh.from - a) / AT.pace); film.mark('blank laugh'); app.laughing = true;
  await app.after(1.4); app.laughing = false;
  await at(AT.ask); film.mark('ask'); put('me', 'What was so funny?', 0.16);
  await at(AT.brush); film.mark('brush'); put('dana', 'Oh, never mind.', 0.3);
  await at(AT.title); t.clear(); film.mark('title'); film.named = true; app.titledAt = film.time;
  await at(AT.untitled); film.named = false;

  // The practice dinner
  await at(AT.dinner);
  t.clear(); app.began = undefined; app.begin(); film.mark('dinner');
  const p = app.practice, keep = [];
  p.fed = 0; p.live = true;
  // Older talk leaves the cloth, but the evening's pattern remembers it.
  const tidy = () => { for (const x of t.lines) { x.to -= 60; x.from -= 60; for (const w of x.words) w.at -= 60; } };
  const hello = p.play('hello', FLOW.hello);
  for (const e of p.script.hello.events) e.teach = true;
  for (const e of p.script.hello.events) { app.asks = e.who; await p.until(hello.at + e.to + 0.5); await p.listener.teach(e.who, hello.at + e.from, hello.at + e.to); }
  app.asks = null;
  await p.until(FLOW.potatoes[0]); p.play('dinner', ...FLOW.potatoes);
  await p.until(FLOW.house[0] - 0.3); keep.push(...t.lines); t.lines = []; t.plate = null;
  await p.until(FLOW.house[0]); p.play('dinner', ...FLOW.house);
  await p.until(FLOW.gravy - 0.3); tidy(); t.plate = null;
  await p.until(FLOW.gravy); const gravy = p.play('gravy', FLOW.gravy, 1.25);
  app.onTap = async () => { app.onTap = null; film.mark('tap'); p.stop(gravy, now()); t.floor.paused = true; await p.until(now() + 0.35); p.play('hold', now()); };
  let hand = 0;
  const sign = async (text) => {
    const over = new Promise((done) => { app.onSpoken = done; }), words = text.split(' ');
    t.signing(true, now()); film.mark(`hands ${++hand}`);
    await p.until(now() + 0.9);
    for (let i = 1; i <= words.length; i++) { t.signed(words.slice(0, i).join(' '), false, now()); await p.until(now() + 0.36); }
    t.signed(text, true, now()); t.signing(false, now());
    await over;
  };
  await p.until(FLOW.hands); await sign(FLOW.signs[0]);
  film.mark('question'); p.play('piano', now() + 0.2, 0.45, 2.62); await p.until(now() + 2.75);
  await sign(FLOW.signs[1]);
  film.mark('the big laugh'); p.play('piano', now() + 0.2, 2.62); await p.until(now() + FLOW.after);

  // Afterwards: every word of the evening, also of the parts that the film leaves out
  t.light(null, false); t.plate = null; app.laughing = false;
  const line = (e) => ({ who: e.who, words: e.text.split(' ').map((text) => ({ text })), laugh: laughed.has(e.text) }), all = [...keep, ...t.lines], laughed = new Set(all.filter((x) => x.laugh).map((x) => x.text));
  film.said = all.map((x) => `${x.from.toFixed(1)} ${x.who}: ${x.text}${x.laugh ? ' [laugh]' : ''}`);
  const s = p.script, evening = [...s.hello.events, ...s.dinner.events, ...s.gravy.events.filter((e) => e.from < 6), ...s.hold.events].filter((e) => e.text).map(line), mine = FLOW.signs.map((text) => line({ who: 'me', text })), rest = s.piano.events.filter((e) => e.text).map(line);
  app.patternAt = now(); film.mark('the pattern'); app.mood = 'pattern'; lay(ALL, 0);
  app.pattern = sampler([...evening, mine[0], rest[0], mine[1], ...rest.slice(1)], app.field, app.l, 1320, 640, 22);
  await app.after(FLOW.pattern); film.mark('shaken out'); app.shaken = now();
  await app.after(FLOW.shake); t.clear(); app.shaken = undefined; app.mood = 'after'; film.mark('empty');
  await app.after(FACTS.length * FACT.long); film.mark('last'); film.named = true; app.titledAt = film.time;
  film.end = film.time + 8;
}

// Moves the film to its next picture.
film.step = (dt, draw) => {
  film.time += dt; app.filmed = film.time; app.blind = !draw; app.titled = film.named;
  app.frame(dt);
  if (draw) film.paper();
};

// ---------------------------------------------------------------- what lies over the cloth: cards, the room, the dark

// The room is a photograph, taken twice: with less and with more candlelight. Between the two the candles flicker,
// and their flames lean a little, row by row, more at the tip. Where the flames stand is a share of the picture.
const FLAMES = [{ x: 0.2527, foot: 0.109, high: 0.066, wide: 0.034, beat: 0 }, { x: 0.7158, foot: 0.155, high: 0.066, wide: 0.034, beat: 5.1 }], shots = [];
function room(z, now) {
  const c = $('#room'), dot = devicePixelRatio, W = 1920, H = 1080, g = c.getContext('2d');
  if (c.width !== W * dot) { c.width = W * dot; c.height = H * dot; }
  g.setTransform(dot * z, 0, 0, dot * z, (dot * W * (1 - z)) / 2, (dot * H * (1 - z)) / 2);
  g.imageSmoothingQuality = 'high';
  const lit = Math.max(0, Math.min(1, 0.5 + 0.2 * Math.sin(now * 10.7) + 0.15 * Math.sin(now * 17.9 + 1) + 0.12 * Math.sin(now * 5.3 + 2) + 0.08 * Math.sin(now * 31 + 4)));
  const both = (draw) => shots.forEach((x, i) => { g.globalAlpha = i ? lit : 1; draw(x); });
  both((x) => g.drawImage(x, 0, 0, W, H));
  for (const f of FLAMES) {
    const t = now + f.beat, lean = 2.2 * Math.sin(t * 2.9) + 1.3 * Math.sin(t * 7.7 + 1), rows = Math.round(f.high * H * 1.25), left = f.x - f.wide / 2;
    both((x) => { for (let r = 0; r < rows; r++) { const up = r / (f.high * H), at = f.foot - r / H; g.drawImage(x, left * x.width, (at - 1 / H) * x.height, f.wide * x.width, x.height / H, left * W + lean * Math.min(1.2, up) ** 1.6, f.foot * H - r - 1, f.wide * W, 1.04); } });
  }
  g.globalAlpha = 1;
}

film.paper = () => {
  const now = film.time, box = $('#cards');
  CARDS.forEach((c, i) => {
    let e = box.children[i];
    if (!e) { e = document.createElement('div'); e.className = 'card'; e.textContent = c.text; box.append(e); }
    const zero = c.at ? marked(c.at.replace(/^pattern/, 'the pattern')) : 0, come = zero === undefined ? 0 : ease((now - zero - c.from) / 0.6), go = zero === undefined ? 1 : ease((now - zero - c.to) / 0.4), on = come * (1 - go);
    e.style.visibility = on > 0 ? 'visible' : 'hidden'; e.style.opacity = Math.min(1, on * 1.6);
    e.style.transform = `translateY(${(1 - come) * 90 + go * 40}px) rotate(${(1 - come) * -5 + go * 2 - 0.5}deg)`;
  });
  const { out, in: back, share } = AT.room, away = ease((now - out) / 1.9) * (1 - ease((now - back) / 1.5)), z = Math.exp(Math.log(1 / share) * (1 - away)), cloth = $('#cloth');
  $('#room').style.visibility = away > 0 ? 'visible' : 'hidden';
  if (away > 0) { const slow = 1 + 0.02 * away * (1 - (now - out) / 6.5); room(z * slow, now); cloth.style.transform = `scale(${z * share * slow})`; } else cloth.style.transform = '';
  $('#veil').style.opacity = Math.max(1 - ease(now / 0.9), ease((now - film.end + 1.3) / 1.2));
};

film.open = async (heard) => {
  await app.open();
  shots.push(...await Promise.all(['low', 'high'].map(async (n) => createImageBitmap(await (await fetch(`room-${n}.jpg`)).blob()))));
  const { l } = app, dish = l.things.find((x) => x.name === 'potatoes');
  dish.x = -l.W / 2 + 6; dish.y = l.H / 2 - 21; dish.turn = 0.9;                             // room for the cards
  app.avoid = () => {}; app.field.lay(l, app.fine, app.people); app.field.keep = [{ x: 40, y: 800, w: 540, h: 280 }];
  let n = 0, k = 0;
  if (!heard) {
    film.heard = { looks: [], asked: [] };
    film.listener = new Listener('../docs/', { onLook: (d) => { film.heard.looks.push(d); film.look(d); } });
    await film.listener.ready;
    const ask = film.listener.ask.bind(film.listener);
    film.listener.ask = async (what, more) => { const a = await ask(what, more); if (more.to > 0) film.heard.asked.push(a); return a; };
  }
  const listener = heard ? { ready: Promise.resolve(), late: 0, hear() { const d = heard.looks[n++]; if (d) film.look(d); }, said: async () => heard.asked[k++], teach: async () => heard.asked[k++], forget() {} } : film.listener;
  const p = (app.practice = new Practice('../docs/', listener));
  p.score = app.score; p.clock = () => film.time; p.now = () => app.now;
  await p.load(new OfflineAudioContext(2, 1, 48000));
  p.judged = (e, who, answer) => { if (who !== e.who) film.mark(`WRONG ${e.who} -> ${who} ${answer?.s?.toFixed(2)}: ${e.text}`); };
  const tick = p.tick.bind(p);
  p.tick = (now, table) => { if (p.live) tick(now, table); };
  story().catch((e) => { console.error(e); film.broken = String(e.stack); });
};

film.look = (d) => {
  if (app.asks) return;
  t.light(d.look.speaking, d.look.together, d.look.since, d.look.sure);
  const laugh = d.laugh ?? d.ended;
  app.laughing = !!d.laugh && d.laugh.to > d.look.time - 0.7;
  if (laugh) { const had = t.lines.filter((x) => x.laugh).length; t.laughed(laugh.flare ?? laugh.from, app.now); if (t.lines.filter((x) => x.laugh).length > had) film.mark(`laugh: ${t.lines.findLast((x) => x.laugh).text}`); }
};
document.body.dataset.ready = '1';
