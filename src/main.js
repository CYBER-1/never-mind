// The start page and the course of the practice dinner.

import { App, Listener, Practice, store } from './app.js';
import { ABOUT, SETUP } from './pages.js';
import { dinner as realDinner, form } from './real.js';

const $ = (s) => document.querySelector(s), film = new URLSearchParams(location.search).has('film');
const app = new App({ film });
window.nevermind = app;
const TAKE = 'I’ll take the piano.', NOTE = 'I’ve never heard a wrong note on it.';
app.spoken = { [TAKE]: 'piano-1', [NOTE]: 'piano-2' };

function mood(m) { app.mood = m; document.body.dataset.mood = m; $('#dinner').hidden = m === 'door'; document.body.toggleAttribute('data-real', !!app.real && m === 'dinner'); app.dirty = 1; }

// A note beside the plate: one or two sentences, and sometimes something to choose.
function note(text, choices = [], type = false, stays = false) {
  const n = $('#note');
  n.hidden = !text;
  if (!text) { app.avoid(); return Promise.resolve(null); }
  n.style.animation = 'none'; void n.offsetWidth; n.style.animation = '';
  $('#noteText').textContent = text;
  $('#sayForm').hidden = !type;
  const out = new Promise((done) => {
    $('#choices').replaceChildren(...choices.map((c) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = c; b.onclick = () => done({ chose: c }); return b; }));
    $('#sayForm').onsubmit = (e) => { e.preventDefault(); const t = $('#sayText').value.trim(); if (t) { $('#sayText').value = ''; done({ typed: t }); } };
  });
  app.avoid();
  // A note with nothing to choose has been read after a while.
  const mine = (note.count = (note.count ?? 0) + 1);
  if (!choices.length && !type) app.after(4 + text.length * 0.07).then(() => { if (note.count === mine && !stays) note(null); });
  return out;
}

// ---------------------------------------------------------------- the practice dinner

// Signing without a camera: the words come as they come from Sign-Speak, a few at a time, first pale, then firm.
async function pretend(text, now) {
  const t = app.table, words = text.split(' ');
  t.signing(true, now());
  await app.practice.until(now() + 0.9);
  for (let i = 1; i <= words.length; i++) { t.signed(words.slice(0, i).join(' '), false, now()); await app.practice.until(now() + 0.42); }
  t.signed(text, true, now()); t.signing(false, now());
}

async function practice() {
  const t = app.table;
  $('#practice').disabled = true;
  if (!app.film) {
    app.context ??= new AudioContext({ latencyHint: 'interactive' });
    await app.context.resume();
    if (!app.out) { app.out = app.context.createGain(); app.out.connect(app.context.destination); }
  }
  mood('dinner');
  note('The table is being laid. That takes a moment the first time.', [], false, true);
  const parts = ['bread', 'gravy', 'pie', 'potatoes', 'beans', 'glass'], more = (k) => { app.toLay = { ...app.toLay, [k]: 1 }; };
  let laid = 0;
  const next = () => { if (laid < parts.length) more(parts[laid++]); };
  app.listener ??= new Listener(app.folder, { onLook: look, onLoaded: () => { next(); next(); }, onFail: (e) => console.warn('listener:', e) });
  const p = app.practice = new Practice(app.folder, app.listener);
  p.score = app.score; p.clock = () => app.time;
  p.onLaugh = (on) => { app.laughing = on; };
  await Promise.all([p.load(app.context ?? new OfflineAudioContext(2, 1, 48000)), app.listener.ready.catch((e) => { console.warn(e); p.behind = true; p.listener = null; })]);
  while (laid < parts.length) { next(); await app.after(0.12); }
  for (const i of app.people.keys()) { more(`seat${i}`); await app.after(0.16); }
  await app.after(0.9);

  const now = () => app.now;
  app.listener?.forget(); p.out = app.out; p.now = now; p.fed = 0;
  app.begin();
  t.clear(); app.listed?.clear(); $('#log').textContent = '';
  let laughs = 0;
  app.onServed = (what) => {
    if (what === 'laugh' && ++laughs === 1) note('Everybody laughed. The line that did it is on your plate.');
    if (what === 'later') note('They said “never mind”. Your plate tells you what it was about.');
  };

  note('Everybody says their name. That is how the page learns the five voices.');
  const hello = p.play('hello', 0);
  for (const e of p.script.hello.events) e.teach = true;
  for (const e of p.script.hello.events) {
    app.asks = e.who;                                                       // the light goes to whoever is asked
    await p.until(hello.at + e.to + 0.5);
    if (p.listener) await Promise.race([p.listener.teach(e.who, hello.at + e.from, hello.at + e.to), p.until(hello.at + e.to + 2)]);
    t.belongs(`hello-${hello.at.toFixed(2)}-${e.id}`, e.who, now());
  }
  await p.until(hello.done - 0.3); app.asks = null;
  await p.until(hello.done + 0.2);
  note(p.behind ? 'The light moves to whoever is speaking. This device is too slow to find that out by itself, so here the light follows the script.'
    : 'The light moves to whoever is speaking, and their words are woven into the cloth in front of them.');
  const dinner = p.play('dinner', now());
  await p.until(dinner.done + 2.2);

  const gravy = p.play('gravy', now());
  await p.until(now() + 3.2);
  app.onTap = async () => { app.onTap = null; p.stop(gravy, now()); t.floor.paused = true; await p.until(now() + 0.35); p.play('hold', now()); };
  const once = async (r) => {
    const over = new Promise((done) => { app.onSpoken = () => done(true); app.onDropped = () => done(false); });
    note(null);
    if (r.typed) t.typed(r.typed, now());
    else { await pretend(r.chose, now); if (t.floor.state === 'closing') note('The ring is closing. Tap your plate if you don’t want it said.'); }
    const said = await over;
    note(null);
    return said;
  };
  const say = async (r, choices) => { while (!(await once(r))) r = await note('It wasn’t said. Pick a sentence, or type one.', choices, true); return r; };
  const yours = await say(await note('Your turn. The practice has no camera, so pick a sentence to sign, or type your own.', [TAKE], true), [TAKE]);
  app.onTap = null; p.stop(gravy, now());

  if (yours.chose) {
    const ask = p.play('piano', now() + 0.25, 0, 2.62);
    await p.until(ask.done + 0.3);
    await say(await note('They want to know why. Answer them.', [NOTE], true), [NOTE]);
    const last = p.play('piano', now() + 0.35, 2.62);
    await p.until(last.done + 2.5);
  } else {
    const last = p.play('anything', now() + 0.25);
    await p.until(last.done + 2.5);
  }
  await evening(t);
  app.practice = null; app.began = undefined; mood('door'); $('#practice').disabled = false;
}

// The end of any dinner: the pattern of what was said, and then nothing is left of it.
async function evening(t) {
  const said = t.lines.filter((l) => l.who !== 'sound').length, laughed = t.lines.filter((l) => l.laugh).length, many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  t.light(null, false); t.plate = null;
  app.patternAt = app.now; app.pattern = null; mood('pattern');
  app.toLay = Object.fromEntries(Object.keys(app.toLay).filter((k) => k !== 'talking').map((k) => [k, 0]));
  await note(`That was the evening: ${many(said, 'line', 'lines')} and ${many(laughed, 'laugh', 'laughs')}, one stitch for every word. It exists only on this screen.`, ['Shake out the cloth']);
  note(null);
  app.shaken = app.now;
  await app.after(2.4);
  t.clear(); app.shaken = undefined;
}

// What the listener noticed
function look(d) {
  const t = app.table;
  if ((!app.practice && !app.real) || app.practice?.behind) return;
  app.lately = d.look;
  app.ear?.heard(d.look.time, d.look.talk);
  if (app.asks) return;
  t.light(d.look.speaking, d.look.together, d.look.since, d.look.sure);
  const still = d.look.talk.join('').lastIndexOf('0000');
  if (still >= 0) t.paused(d.look.time - (d.look.talk.length - still) / 10);
  const laugh = d.laugh ?? d.ended;
  app.laughing = !!d.laugh && d.laugh.to > d.look.time - 0.7;
  if (laugh) t.laughed(laugh.flare ?? laugh.from, app.now);
  if (app.real) for (const n of d.named) t.noise(n, app.now);
}

// The guest stopped the ring: change the words, say them, or let them go.
async function held() {
  const t = app.table, was = t.floor.text;
  $('#sayText').value = was;
  const r = await note('Not said yet. You can change it.', ['Let it go'], true);
  note(null);
  if (r.typed) {
    if (r.typed !== was && app.set?.learn) app.call?.correct(r.typed);
    t.floor.text = r.typed; t.say(app.now);
  } else { t.drop(); app.onDropped?.(); }
}

// ---------------------------------------------------------------- buttons

const sheet = (id) => { const d = $(id); d.querySelector('[data-close]').onclick = () => d.close(); d.onclick = (e) => { if (e.target === d) d.close(); }; d.showModal(); d.scrollTop = 0; };
$('#practice').onclick = () => practice().catch((e) => { console.error(e); note(`Something broke: ${e.message}`); });
$('#how').onclick = () => { $('#about').innerHTML ||= ABOUT; sheet('#about'); };
$('#real').onclick = () => {
  if (!$('#setup').innerHTML) {
    $('#setup').innerHTML = SETUP;
    form(app, (set) => realDinner(app, set, { mood, note, look, evening }).catch((e) => { console.error(e); note(`Something broke: ${e.message}`, ['Start again']).then(() => location.reload()); }));
  }
  $('#afterCall').hidden = !app.lastCall;
  sheet('#setup');
};
if (!window.WebGL2RenderingContext) document.body.toggleAttribute('data-plain', true);
$('#open').onclick = () => { app.listOpen = true; app.listed?.clear(); $('#log').textContent = ''; $('#list').hidden = false; $('#shut').focus(); app.dirty = 1; };
$('#shut').onclick = () => { app.listOpen = false; $('#list').hidden = true; $('#open').focus(); };
$('#sound').onclick = (e) => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', on); if (app.out) app.out.gain.value = on ? 1 : 0; };
$('#leave').onclick = () => (app.onLeave ? app.onLeave() : location.reload());
$('#type').onclick = async () => { const r = await note('Type what you want said.', ['Never mind'], true); note(null); if (r?.typed) app.table.typed(r.typed, app.now); };
$('#plate').onclick = () => { if (app.table.floor.state === 'closing') { app.table.hold(app.now); held(); } };
for (const b of document.querySelectorAll('[data-size]')) b.onclick = () => { app.big = Math.min(1.6, Math.max(0.8, app.big + +b.dataset.size)); store('size', app.big); app.resize(); };
addEventListener('keydown', (e) => { if (e.key === 'Escape' && app.listOpen) $('#shut').click(); });
document.addEventListener('visibilitychange', () => { if (app.practice && app.context) document.hidden ? app.context.suspend() : app.context.resume(); });
Object.assign(app, { look, sit: practice });

app.config = await fetch(`${app.folder}config.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
await app.open();
if (document.body.hasAttribute('data-plain')) app.listOpen = true;
app.toLay = { talking: 1 };
document.body.dataset.ready = '1';
