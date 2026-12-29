// Puts everything together: the cloth, the model of the table, the listener, and either the
// practice dinner or a real one with a call to Sign-Speak.

import { Stage, loadTable } from './cloth/stage.js';
import { Print, Saying, FACES } from './cloth/words.js';
import { layTable, PLATE } from './cloth/layout.js';
import { Field, THREADS, sampler } from './cloth/field.js';
import { Table } from './table.js';
import { Listener } from './listen.js';
import { Practice } from './practice.js';

const $ = (s) => document.querySelector(s);
const FAMILY = [['dana', 'Mom'], ['jo', 'Grandma'], ['theo', 'Theo'], ['nia', 'Nia'], ['ray', 'Ray']];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export class App {
  constructor({ folder = './', film = false, sharper } = {}) {
    this.folder = folder; this.film = film; this.sharper = sharper;
    this.canvas = $('#cloth');
    this.table = new Table();
    this.field = new Field();
    this.people = FAMILY.map(([id, name], i) => ({ id, name, colour: THREADS[i] }));
    this.lamp = { x: 0, y: -6, s: 0, vx: 0, vy: 0, vs: 0 };
    this.plate = { light: 0.3, prints: [], shown: null };
    this.laid = {};                     // how much of each thing lies on the table already, 0 to 1
    this.big = +(store('size') ?? 1);
    this.zero = performance.now() / 1000;
    this.mood = 'door';
    this.dirty = 1;
  }

  // For the film the page is moved on by hand, picture by picture.
  get time() { return this.film ? this.filmed ?? 0 : performance.now() / 1000 - this.zero; }

  // The dinner's clock. It stands still when the sound stands still.
  get now() { return this.began === undefined ? this.time : (this.film ? this.time : this.context.currentTime) - this.began; }

  begin() { this.began = this.film ? this.time : this.context.currentTime; }

  // Waits on the page's clock
  after(seconds) { return new Promise((go) => { (this.waits ??= []).push({ at: this.time + seconds, go }); }); }

  async open() {
    const faces = [`640 30px "Atkinson Hyperlegible Next"`, `500 20px "Libre Caslon Text"`, `italic 400 20px "Libre Caslon Text"`, `30px Yellowtail`].map((f) => document.fonts.load(f));
    const [pictures] = await Promise.all([loadTable(`${this.folder}table`, undefined, this.sharper), ...faces]);
    try { this.stage = new Stage(this.canvas, pictures); } catch (e) { console.warn(e); document.body.toggleAttribute('data-plain', true); }      // no graphics chip: the words go to the list
    this.dot = this.film ? devicePixelRatio : Math.min(2, devicePixelRatio || 1);
    this.fine ??= this.dot;                                       // how finely the words are drawn
    this.prints = [new Print(this.fine), new Print(this.fine)];
    this.resize();
    addEventListener('resize', () => this.resize());
    this.canvas.addEventListener('webglcontextlost', () => location.reload());
    this.table_ready = true;
    if (!this.film) requestAnimationFrame(() => this.loop());
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.l = layTable(w, h, this.people.length, { big: this.big });
    this.stage?.resize(w, h, this.dot);
    this.field.lay(this.l, this.fine, this.people);
    this.title = null; this.pattern = null;
    const p = $('#plate'), r = this.l.plate / 2, x = this.l.middle[0] + this.l.guest.x * this.l.scale, y = this.l.middle[1] + this.l.guest.y * this.l.scale;
    Object.assign(p.style, { left: `${x - r}px`, top: `${y - r}px`, width: `${2 * r}px`, height: `${2 * r}px` });
    document.documentElement.style.setProperty('--plate', `${2 * r}px`);
    document.documentElement.style.setProperty('--above', `${h - (y - r)}px`);
    this.avoid();
  }

  // Words keep clear of the notes and buttons that lie on the cloth.
  avoid() {
    this.field.keep = ['#note', '#bar'].map((q) => $(q)).filter((e) => e && !e.hidden && e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(); return { x: r.left - 4, y: r.top - 4, w: r.width + 8, h: r.height + 8 }; });
    this.field.clear();
    this.dirty = 1;
  }

  loop() {
    const t = performance.now();
    this.frame(Math.min(0.05, (t - (this.last ?? t)) / 1000));
    this.last = t;
    requestAnimationFrame(() => this.loop());
  }

  // ---------------------------------------------------------------- one picture

  frame(dt) {
    const { l, table, field } = this, now = this.now, time = this.time, due = (this.waits ?? []).filter((w) => w.at <= time);
    if (due.length) { this.waits = this.waits.filter((w) => w.at > time); due.forEach((w) => w.go()); }
    this.practice?.tick(now, table);
    this.call?.tick?.(now);
    table.tick(now);
    for (const e of table.take()) this.on(e, now);
    const words = this.mood === 'dinner' ? field.sync(table, now, dt) : false, lamp = this.swing(dt, now), plate = this.serve(dt, now), laying = this.lay(dt);
    const named = this.titled || (this.mood === 'door' && this.laid.talking) ? 1 : 0;
    this.titleFade = (this.titleFade ?? 0) + (named - (this.titleFade ?? 0)) * (1 - Math.exp(-dt * (named ? 2 : 6)));
    const mirth = this.laughing && this.mood !== 'pattern' ? 1 : 0;
    this.mirth = (this.mirth ?? 0) + (mirth - (this.mirth ?? 0)) * (1 - Math.exp(-dt * (mirth ? 9 : 3.5)));
    field.asks = this.asks; field.named = ease(this.laid.seat0 ?? 0);
    this.near = (this.near ?? 0) + ((this.mood === 'door' ? 0 : 1) - (this.near ?? 0)) * (1 - Math.exp(-dt * 3.2));
    const wave = this.shaken !== undefined ? now - this.shaken : null;
    if (words || lamp || plate || laying || wave !== null || this.spooned || this.mirth > 0.01 || this.mood === 'door' || this.mood === 'pattern') this.dirty = 0.4;
    if ((this.dirty -= dt) < 0 && !this.film) return;
    this.report(now);
    if (this.blind || !this.stage) return;

    const scene = this.mood === 'dinner' ? field.scene(now) : { words: [], stitches: new Float32Array(0) };
    if (this.mood === 'door' || this.titleFade > 0.01) this.entitle(scene);
    if (this.mood === 'pattern') this.embroider(scene, now);
    const things = [];
    // When everybody laughs, the dishes tremble.
    const fun = calm.matches ? 0 : this.mirth, put = (key, t) => {
      const there = ease(this.laid[key] ?? 0), i = things.length * 2.4;
      if (there > 0.004) things.push(fun < 0.01 ? { ...t, there } : { ...t, there, x: t.x + fun * 0.16 * Math.sin(time * 63 + i), y: t.y + fun * 0.16 * Math.sin(time * 71 + i * 1.7), turn: (t.turn ?? 0) + fun * 0.007 * Math.sin(time * 57 + i * 2.3) });
    };
    l.things.filter((t) => t.under).forEach((t) => put(t.name, t));
    l.things.filter((t) => !t.under).forEach((t) => put(t.name, t));
    l.seats.forEach((s, i) => put(`seat${i}`, { name: 'setting', ...s }));
    const guest = { ...l.guest, y: l.guest.y + this.away(l) * (1 - this.near) };              // on the start page your plate still lies near the edge
    put('talking', { name: 'talking', ...guest });
    put('glass', { name: 'tap', ...this.spoon(now) });
    const u = (2 * PLATE) / 0.98, cool = this.laid.talking === undefined ? 0 : 1;
    const picture = {
      middle: l.middle, scale: l.scale, thread: 3, dye: [0.026, 0.045, 0.135], warm: [1.0, 0.82, 0.58], dusk: [0.115 * cool, 0.155 * cool, 0.26 * cool],
      lamp: [this.lamp.x, this.lamp.y, this.lamp.s], reach: this.lamp.reach ?? 36, second: [guest.x, guest.y - 6, this.plate.light],
      wave: wave !== null && wave < 2.6 ? [0, l.guest.y, wave * 95 - 10, 0.85 * Math.min(1, (2.6 - wave) * 1.5)] : null,
      words: scene.words, stitches: scene.stitches, thick: scene.thick, things,
      ink: this.plate.prints.map((p) => ({ block: p.print, x: guest.x, y: guest.y, wide: u, high: u, there: ease(p.there) * ease(this.laid.talking ?? 0) })),
      rings: this.rings(now), shiver: [fun * 0.5, time],
    };
    this.direct?.(picture);
    this.stage.draw(picture);
  }

  // How far the plate must move down so that the start page has room for its words. In cm.
  away(l) { const end = $('#how').getBoundingClientRect().bottom || 0; if (this.mood === 'door') this.end = end; return Math.max(0, ((this.end ?? 0) + 26 - l.middle[1]) / l.scale + PLATE - l.guest.y); }

  // The lamp hangs on a cord. It swings over to whoever speaks and comes to rest there.
  swing(dt, now) {
    const { lamp, l, table } = this, state = table.floor.state;
    let to = [0, -5], s = 1.75, reach = 48;
    if (this.asks) { const seat = this.field.place(this.asks); to = [seat.x * 0.72, seat.y * 0.72]; s = 2.5; reach = 36; }
    else if (this.mood === 'door') { to = [Math.sin(this.time * 0.23) * l.W * 0.2, -l.H * 0.08 + Math.sin(this.time * 0.31 + 1) * l.H * 0.08]; s = this.laid.talking ? 2.7 : 0; reach = 58; }
    else if (this.mood === 'pattern') { to = [0, -l.H * 0.12]; s = 1.9; reach = 60; }
    else if (state === 'mine' || state === 'held' || state === 'closing' || state === 'speaking') { to = [l.guest.x, l.guest.y - PLATE * 0.9]; s = 2.3; reach = 34; }
    else if (table.lamp && table.lamp !== '?') {
      const seat = this.field.place(table.lamp), at = this.field.focus(table.lamp), p = [seat.x * 0.86, seat.y * 0.86];
      to = at ? [p[0] * 0.5 + at[0] * 0.5, p[1] * 0.5 + at[1] * 0.5] : [p[0] * 0.8, p[1] * 0.8]; s = 2.5; reach = 35;
      this.rest = now;
    } else if (now - (this.rest ?? -9) < 2.2) return this.drift(dt, lamp, [lamp.tx, lamp.ty], 2.2, 38);
    return this.drift(dt, lamp, to, s, reach);
  }

  drift(dt, lamp, to, s, reach) {
    lamp.tx = to[0]; lamp.ty = to[1];
    const stiff = calm.matches ? 0 : 26, slow = 2 * 0.62 * Math.sqrt(26);
    if (!stiff) { const f = 1 - Math.exp(-dt * 6); lamp.x += (to[0] - lamp.x) * f; lamp.y += (to[1] - lamp.y) * f; }
    for (let n = 0; stiff && n < 4; n++) {
      const h = dt / 4;
      lamp.vx += (stiff * (to[0] - lamp.x) - slow * lamp.vx) * h; lamp.vy += (stiff * (to[1] - lamp.y) - slow * lamp.vy) * h;
      lamp.x += lamp.vx * h; lamp.y += lamp.vy * h;
    }
    lamp.s += (s - lamp.s) * (1 - Math.exp(-dt * 3.5)); lamp.reach = (lamp.reach ?? reach) + (reach - (lamp.reach ?? reach)) * (1 - Math.exp(-dt * 4));
    return Math.hypot(to[0] - lamp.x, to[1] - lamp.y) > 0.15 || Math.abs(lamp.vx) + Math.abs(lamp.vy) > 0.2 || Math.abs(s - lamp.s) > 0.01;
  }

  // Things come onto the table one after the other.
  lay(dt) {
    let moving = false;
    for (const [k, to] of Object.entries(this.toLay ?? {})) { const v = this.laid[k] ?? 0; if (v < to) { this.laid[k] = Math.min(to, v + dt * 1.6); moving = true; } else if (v > to) { this.laid[k] = Math.max(to, v - dt * 1.6); moving = true; } }
    return moving;
  }

  // What is printed on the guest's plate. The old print fades while the new one sinks in.
  serve(dt, now) {
    const { plate, l } = this, show = this.mood === 'dinner' ? this.table.show(now) : null, name = (id) => (id === 'me' ? 'You' : this.people.find((p) => p.id === id)?.name ?? 'Somebody');
    const key = show && `${show.kind}|${show.label}|${this.table.plate?.since ?? this.table.floor.since}`, unit = ((2 * PLATE) / 0.98 / 1000) * l.scale;
    if (key !== plate.key) {
      plate.prints.forEach((p) => { p.to = 0; });
      if (show) {
        const print = this.prints.find((p) => !plate.prints.some((q) => q.print === p)) ?? plate.prints.shift().print;
        plate.prints.push({ print, there: 0, to: 1 });
      }
      plate.key = key;
    }
    if (show) {
      const rows = show.rows.map((r) => ({ name: r.who && show.kind !== 'laugh' ? name(r.who) : null, text: r.text, pale: r.pale }));
      const large = rows.length > 1 ? l.plate * 0.062 : l.plate * (show.kind === 'mine' ? 0.082 : 0.088);
      if (plate.prints.at(-1).print.set({ rows, label: show.label, across: 694 * unit, whole: 1000 * unit, unit, least: Math.max(12.5, l.plate * 0.044), large: large * Math.min(1.25, Math.max(1, this.big)) })) this.dirty = 0.4;
    }
    plate.shown = show;
    let moving = false;
    for (const p of plate.prints) { const was = p.there; p.there = Math.max(0, Math.min(1, p.there + (p.to ? dt / 0.55 : -dt / 0.3))); if (p.there !== was) moving = true; }
    plate.prints = plate.prints.filter((p) => p.to || p.there > 0);
    const want = show ? 1.2 : this.mood === 'door' ? 0.8 : 0.35;
    if (Math.abs(want - plate.light) > 0.005) moving = true;
    plate.light += (want - plate.light) * (1 - Math.exp(-dt * 5));
    return moving;
  }

  // Rings: the one that closes round the plate, the ones of the glass, and a glow when somebody says the guest's name.
  rings(now) {
    const out = [], { l, table } = this, part = table.ring(now), gold = [1.0, 0.72, 0.25];
    if (part !== null) out.push({ x: l.guest.x, y: l.guest.y, radius: PLATE + 1.15, width: 0.42, part, strength: 1, colour: [4.5, 2.7, 0.7] });
    const called = now - table.called;
    if (called < 2.4) out.push({ x: l.guest.x, y: l.guest.y, radius: PLATE + 1.15, width: 0.42, strength: Math.abs(Math.sin(called * 4)) * (1 - called / 2.4), colour: gold.map((c) => c * 4) });
    if (this.tapped !== undefined) for (let i = 0; i < 3; i++) { const t = now - this.tapped - i * 0.23; if (t > 0 && t < 1.1) out.push({ x: l.glass.x, y: l.glass.y, radius: 4 + t * 46, width: 0.35 + t * 0.5, strength: (1 - t / 1.1) ** 1.5 * 0.55, colour: [1.6, 1.5, 1.25] }); }
    return out;
  }

  // The spoon lies beside the glass until it is needed. Then it strikes three times.
  spoon(now) {
    const { l } = this, t = this.tapped === undefined ? 9 : now - this.tapped + 0.16, home = l.spoon;
    this.spooned = t < 2;
    if (t > 1.6) return { ...home };
    const lift = ease(t / 0.14) * (1 - ease((t - 1.0) / 0.5)), beat = Math.max(0, Math.sin(((t - 0.09) / 0.23) * Math.PI * 2)) * (t < 0.85 ? 1 : 0);
    const near = { x: l.glass.x + 5.2, y: l.glass.y + 8.2, turn: -0.62 };
    return { ...home, x: home.x + (near.x - home.x) * lift, y: home.y + (near.y - home.y) * lift, turn: home.turn + (near.turn - home.turn) * lift - beat * 0.13 * lift };
  }

  // ---------------------------------------------------------------- the name on the cloth, and the pattern after dinner

  entitle(scene) {
    const { l } = this;
    if (!this.title) {
      const size = Math.min(l.width * (l.phone ? 0.2 : 0.125), l.height * 0.2, 190), t = new Saying(size, 1e6, this.fine, { ...FACES.name, lead: 1.25 });
      t.set([{ text: 'Never Mind', at: (this.titledAt ?? this.time) * 1000 }]);
      this.title = t;
    }
    this.title.draw(this.time * 1000);
    const t = this.title, y = this.titleY ?? (parseFloat(getComputedStyle($('#door')).paddingTop) || l.height * 0.33) - t.high * 0.62;
    scene.words.push({ block: t, x: l.width / 2 + t.outer[0] / 2 - t.pad - t.wide / 2, y, w: t.outer[0], h: t.outer[1], colour: [0.99, 0.95, 0.86], there: this.titleFade });
  }

  embroider(scene, now) {
    const { l } = this, room = (l.guest.y - PLATE) * l.scale + l.middle[1] - 30, high = room * 0.72;
    this.pattern ??= sampler(this.table.lines, this.field, l, Math.min(l.width - 48, 820), high);
    const y = this.patternY ?? room * 0.5 + 6, come = Math.min(1, (now - this.patternAt) / (this.patternTime ?? 2.2)), s = this.pattern.stitches, n = Math.floor((s.length / 8) * come) * 8, gone = this.shaken !== undefined ? ease((now - this.shaken) / 0.9) : 0;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i += 8) { out.set(s.slice(i, i + 8), i); out[i + 1] += y + gone * 60 * Math.sin(i * 0.7); out[i + 3] += y + gone * 60 * Math.sin(i * 0.7 + 0.5); out[i] += gone * 40 * Math.sin(i * 1.3); out[i + 2] += gone * 40 * Math.sin(i * 1.3); out[i + 7] *= 1 - gone; }
    scene.stitches = out; scene.thick = 2.5;
  }

  // ---------------------------------------------------------------- what happens at the table

  on(e, now) {
    if (e.kind === 'tap') { this.tapped = now + 0.12; this.play(e.loud ? 'glass-loud' : 'glass'); this.onTap?.(now); }
    if (e.kind === 'served') { navigator.vibrate?.(e.what === 'laugh' ? [30, 60, 30] : [60]); this.onServed?.(e.what, now); }
    if (e.kind === 'called') navigator.vibrate?.([80, 60, 80]);
    if (e.kind === 'closing') this.play('hum');                       // for those who hear: wait, words are coming
    if (e.kind === 'stopped') this.hush();
    if (e.kind === 'speak') this.speak(e, now);
  }

  play(name) {
    const b = this.practice?.extra?.[name] ?? this.sounds?.[name];
    this.score?.push([this.time, name]);
    if (!b || !this.context || !this.out) return b?.duration ?? 1;
    const s = this.context.createBufferSource(), g = this.context.createGain();
    s.buffer = b; s.connect(g).connect(this.out); s.start();
    if (name === 'hum') this.hum = { s, g };
    return b.duration;
  }

  hush() {
    const { hum, context } = this;
    if (hum) { hum.g.gain.setTargetAtTime(0, context.currentTime, 0.06); hum.s.stop(context.currentTime + 0.5); this.hum = null; }
  }

  // Plays a sound that came over the network, to its end.
  async sound(data) {
    const b = await this.context.decodeAudioData(data), s = this.context.createBufferSource();
    s.buffer = b; s.connect(this.out); s.start();
    await new Promise((done) => { s.onended = done; setTimeout(done, b.duration * 1000 + 500); });
  }

  async speak({ text }, now) {
    const ready = this.practice && this.spoken?.[text];
    let long = Math.max(1.2, text.length * 0.065);
    if (ready) long = this.play(ready) ?? long;
    else if (this.real) { await this.speakReal(text).catch((e) => { console.warn(e); return this.say(text); }); this.table.spoken(this.now); return; }
    else if (!this.film) await this.say(text).then(() => { long = 0; });
    if (this.practice) await this.practice.until(now + long);
    this.table.spoken(this.now);
    this.onSpoken?.(text);
  }

  // The browser's own voice, for typed words in the practice dinner.
  say(text) {
    return new Promise((done) => {
      if (!('speechSynthesis' in window)) { setTimeout(done, 1200); return; }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US'; u.onend = u.onerror = done; setTimeout(done, 1500 + text.length * 110);
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    });
  }

  // The same for ears that listen to a screen reader, and for the list.
  report(now) {
    const log = $('#log'), name = (id) => (id === 'me' ? 'You' : id === 'sound' ? '' : this.people.find((p) => p.id === id)?.name ?? 'Somebody');
    this.listed ??= new Map();
    for (const line of this.table.lines) {
      const key = `${line.who}|${line.sure}|${line.text}|${line.laugh}|${line.final}`, old = this.listed.get(line.id);
      if (old?.key === key || !line.text || line.who === null) continue;
      if (!line.final && !this.listOpen) continue;
      const li = old?.li ?? document.createElement('li');
      li.textContent = '';
      const who = document.createElement(line.who === 'me' || line.who === 'sound' ? 'span' : 'button'), say = document.createElement('span');
      who.className = 'who'; who.textContent = name(line.who) + (line.sure === false ? '?' : ''); who.style.setProperty('--c', line.who === 'me' ? '#f4f1ea' : this.people.find((p) => p.id === line.who)?.colour ?? '#c3cbe0');
      if (who.type) { who.type = 'button'; who.title = 'Not them? Tap to change who said it'; who.onclick = () => this.pass(line, li); }
      say.textContent = line.text; say.className = 'said';
      li.append(who, say);
      if (line.laugh) { const s = document.createElement('span'); s.className = 'laugh'; s.textContent = 'everybody laughed'; li.append(s); }
      if (!old) log.append(li);
      this.listed.set(line.id, { key, li });
      if (this.listOpen) log.parentElement.scrollTop = 1e6;
    }
    const p = this.plate.shown, said = p?.rows.length ? `${p.label}: ${p.rows.map((r) => (r.who && p.kind !== 'laugh' ? `${name(r.who)}: ` : '') + r.text).join(' ')}` : '';
    const live = $('#served');
    if (live.textContent !== said && (p?.kind !== 'mine' || this.table.floor.state !== 'mine')) live.textContent = said;
    const state = this.table.floor.state, b = $('#plate');
    b.hidden = !(state === 'closing' || state === 'held' || state === 'mine');
    b.setAttribute('aria-label', state === 'closing' ? 'Stop, do not say it' : state === 'held' ? 'Say it' : 'Your words');
    document.body.dataset.floor = state;
    void now;
  }

  // Somebody else said it: a second tap on another name moves the line there, and the listener learns from it.
  pass(line, li) {
    if (li.querySelector('.pick')) { li.querySelector('.pick').remove(); return; }
    const box = document.createElement('span');
    box.className = 'pick';
    for (const p of this.people.filter((x) => x.id !== line.who)) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = p.name; b.style.setProperty('--c', p.colour);
      b.onclick = () => { const learn = this.table.correct(line.id, p.id, this.now); if (learn) this.listener?.teach(learn.who, learn.from, learn.to, learn.wrong); this.dirty = 1; };
      box.append(b);
    }
    li.append(box);
  }
}

export function store(key, value) { try { if (value === undefined) return localStorage.getItem(`nevermind-${key}`); localStorage.setItem(`nevermind-${key}`, value); } catch { return null; } return value; }
export { Listener, Practice };
