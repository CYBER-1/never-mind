// The table as a model: who sits at it, what was said, what lies on the guest's plate and who has
// the floor. It knows nothing about sound, pictures or the network. Everything that happens comes
// in as a call with the time in seconds, and everything that should happen goes out as an event.

const BRUSHED_OFF = /\b(never ?mind|(i'?ll|i will|we'?ll|we will) (tell|explain (it )?to) you (later|afterwards|after dinner)|tell you later|it'?s nothing|it was nothing|(it'?s )?not important|no big deal|(it )?does(n'?t| not) matter|don'?t worry about it|you had to be there|long story)\b/i;

export const PATIENCE = {
  sentence: 1.2,      // a shorter pause than this, and the same person is still in the same sentence
  topic: 3.6,         // a longer silence than this ends what a talk was about
  back: 45,           // how far back "before that" looks, in seconds
  tap: 2.6,           // how long the others may go on before the spoon taps a second time
  settle: 0.9,        // the hands are still for this long: the sentence is finished
  ring: 3.0,          // time to stop the plate before it speaks
  laugh: 16, later: 40, meanwhile: 24,          // how long each kind of plate stays
};

const clean = (text) => text.replace(/\s+/g, ' ').trim();
const ends = (text) => /[.?!…]["')\]]?$/.test(text);

export class Table {
  constructor({ me = 'You', names = [], patience = {} } = {}) {
    this.me = me;
    this.calledBy = [...new Set([me, ...names])].filter((n) => n && n !== 'You');
    this.patience = { ...PATIENCE, ...patience };
    this.guests = new Map();
    this.lines = [];
    this.lamp = null;
    this.together = false;
    this.plate = null;
    this.floor = { state: 'open', text: '', since: 0, taps: 0 };
    this.called = -99;
    this.events = [];
    this.count = 0;
  }

  seat(id, name) { this.guests.set(id, { id, name }); return this; }

  take() { const out = this.events; this.events = []; return out; }

  emit(kind, more = {}) { this.events.push({ kind, ...more }); }

  // ---------------------------------------------------------------- what the others say

  // A piece of what was said, as the call reports it. The same piece comes many times while it
  // grows. who: a guest, '?' for a voice nobody knows, null while the page is not sure yet.
  heard({ id, from, to, text, final = false, who = null }, now) {
    text = clean(text);
    if (!text) return null;
    let line = this.lines.find((l) => l.parts.some((p) => p.id === id));
    if (!line) {
      const last = this.lines.findLast((l) => l.who !== 'me' && l.who !== 'sound'), open = last?.parts.at(-1);
      const same = last && who && last.who === who && from - last.to < this.patience.sentence && !ends(open.text) && last === this.lines.at(-1);
      line = same ? last : { id: `l${++this.count}`, who, parts: [], from, to, words: [], final: false, laugh: false };
      if (!same) this.lines.push(line);
      line.parts.push({ id, who, from, to, text: '', final: false });
      if (this.floor.state !== 'open') line.meanwhile = true;
    }
    const part = line.parts.find((p) => p.id === id);
    const news = part.text !== text || part.final !== final;
    Object.assign(part, { from, to, text, final });
    if (who !== null) this.belongs(id, who, now);
    line.from = Math.min(...line.parts.map((p) => p.from));
    line.to = Math.max(...line.parts.map((p) => p.to));
    line.final = line.parts.every((p) => p.final);
    if (news) this.spell(line, now);
    if (news && final) this.listen(line, part, now);
    if (this.plate?.lines?.includes(line)) this.plate.version = (this.plate.version ?? 0) + 1;
    return line;
  }

  // The words of a line, each with the moment it appeared. Words that stay the same keep theirs.
  spell(line, now) {
    const fresh = line.parts.map((p) => p.text).join(' ').split(' ').filter(Boolean);
    line.words = fresh.map((text, i) => (line.words[i]?.text === text ? line.words[i] : { text, at: line.words[i]?.at ?? now }));
    line.text = fresh.join(' ');
  }

  // The voice of a piece is known now, or known better than before.
  belongs(id, who, now, sure = true) {
    const line = this.lines.find((l) => l.parts.some((p) => p.id === id));
    if (!line) return;
    const part = line.parts.find((p) => p.id === id);
    part.sure = sure; line.sure = line.parts.every((p) => p.sure !== false);
    if (part.who === who) { line.who ??= who; return; }
    part.who = who;
    if (line.parts.length === 1) { line.who = who; return; }
    // Two people in one line: the piece moves out into a line of its own.
    line.parts = line.parts.filter((p) => p !== part);
    line.from = Math.min(...line.parts.map((p) => p.from)); line.to = Math.max(...line.parts.map((p) => p.to));
    this.spell(line, now);
    const own = { id: `l${++this.count}`, who, sure, parts: [part], from: part.from, to: part.to, words: [], final: part.final, laugh: false };
    this.spell(own, now);
    this.lines.splice(this.lines.indexOf(line) + 1, 0, own);
  }

  // Somebody at the table puts a line where it belongs. Gives back what the listener should learn.
  correct(lineId, who, now) {
    const line = this.lines.find((l) => l.id === lineId);
    if (!line || line.who === who) return null;
    const wrong = line.who;
    line.who = who;
    line.parts.forEach((p) => { p.who = who; p.sure = true; }); line.sure = true;
    line.corrected = now;
    return { who, from: line.from, to: line.to, wrong: wrong === '?' ? null : wrong };
  }

  // Two things are listened for in a finished piece: the guest's name, and the words this page is named after.
  listen(line, part, now) {
    if (this.calledBy.some((n) => new RegExp(`\\b${n.replace(/[^\p{L}\p{N} ]/gu, '')}\\b`, 'iu').test(part.text))) { this.called = now; this.emit('called', { by: line.who }); }
    if (!BRUSHED_OFF.test(part.text)) return;
    line.brushedOff = true;
    const before = this.before(line);
    if (before.length) this.serve('later', before, now);
  }

  // What the talk was about before a line: back to the last laugh or the last long silence.
  before(line, most = 5) {
    const out = [];
    let start = line.from;
    for (let i = this.lines.indexOf(line) - 1; i >= 0 && out.length < most; i--) {
      const l = this.lines[i];
      if (l.who === 'sound') continue;
      if (l.brushedOff || l.laugh || start - l.to > this.patience.topic || line.from - l.from > this.patience.back) break;
      out.unshift(l);
      start = l.from;
    }
    return out;
  }

  // Everybody laughs. The line that did it is the last one that had begun before the laugh, unless
  // it began only just before and goes on: then it is already an answer to the joke.
  laughed(from, now) {
    const line = this.lines.findLast((l) => l.who !== 'sound' && l.from < from - 0.25 && (l.to < from + 1.1 || l.from < from - 0.9));
    if (!line || from - line.to > this.patience.topic) return null;
    if (!line.laugh) { line.laugh = true; this.joke = { line, at: now }; this.tick(now); }
    return line;
  }

  noise(name, now) {
    const text = { dog: 'The dog is barking.', doorbell: 'Somebody is at the door.', phone: 'A phone is ringing.', timer: 'A timer is going off.', baby: 'The baby is crying.', 'smoke alarm': 'The smoke alarm!', 'broken glass': 'Something broke.', music: 'There is music.' }[name];
    if (!text) return;
    this.lines.push({ id: `l${++this.count}`, who: 'sound', kind: name, parts: [], from: now, to: now, words: text.split(' ').map((t) => ({ text: t, at: now })), text, final: true });
  }

  // The light says who is speaking. turn: when they began.
  light(who, together, turn = null, sure = true) { this.lamp = who; this.together = together; this.turn = turn; this.sure = sure; }

  // Whose words are these, that began at `from`? In the first moments the light may still be on
  // the one who spoke before. Then it is better to wait. had: where the words stand already. They
  // move once more if the light has found out that somebody else began to speak at that moment.
  voice(from, now, had = null) {
    if (this.lamp === null || this.lamp === '?') return null;
    const mine = this.turn === null || Math.abs(this.turn - from) < 0.35;
    if (had) return this.sure && mine && this.lamp !== had ? this.lamp : null;
    return mine || now - from > (this.sure ? 0.8 : 1.5) ? this.lamp : null;
  }

  serve(kind, lines, now) {
    if (this.floor.state !== 'open') { this.floor.waiting = { kind, lines }; return; }       // the guest's own words lie there now
    this.plate = { kind, lines, since: now, version: 0 };
    this.emit('served', { what: kind });
  }

  // ---------------------------------------------------------------- the guest's turn

  // Hands up: the guest has started or stopped to sign.
  signing(on, now) {
    const f = this.floor;
    if (on && (f.state === 'open' || f.state === 'said')) {
      this.floor = { state: 'mine', text: '', since: now, taps: 0, still: null, how: 'signed', waiting: this.floor.waiting };
      this.plate = null;
      if (this.busy(now)) this.tap(now);
    } else if (on) {
      f.still = null;
      if (f.state === 'closing') { f.state = 'mine'; f.closes = null; this.emit('stopped'); } // more is coming, so the ring opens again
    } else if (f.state === 'mine') f.still = now;
  }

  signed(text, final, now) {
    const f = this.floor;
    if (f.state === 'open' || f.state === 'said') { if (!clean(text)) return; this.signing(true, now); return this.signed(text, final, now); }
    if (f.state === 'speaking' || f.how === 'typed') return;
    f.text = clean(text); f.final = final;
    if (final && f.still === null && f.state === 'mine') f.still = now;
  }

  // Typed words were already read by the one who wrote them. They need no ring.
  typed(text, now) {
    text = clean(text);
    if (!text) return;
    this.floor = { state: 'mine', text, final: true, since: now, taps: 0, still: now, how: 'typed', waiting: this.floor.waiting };
    this.plate = null;
    if (this.busy(now)) this.tap(now);
    this.say(now + (this.floor.taps ? 0.9 : 0));
  }

  busy(now) { return (this.lamp !== null && this.lamp !== 'me') || this.lines.some((l) => l.who !== 'me' && l.who !== 'sound' && now - l.to < 1.0); }

  tap(now) { this.floor.taps++; this.floor.tapped = now; this.emit('tap', { loud: this.floor.taps > 1 }); }

  // The talk has stopped for a moment. Whoever speaks now has noticed the guest.
  paused(from) { const f = this.floor; if (f.taps && from > f.tapped) f.paused = true; }

  hold(now) { const f = this.floor; if (f.state === 'closing') { f.state = 'held'; f.closes = null; f.since = now; this.emit('stopped'); } }

  say(when) { const f = this.floor; if (!f.text) return; f.state = 'closing'; f.closes = when; f.opened = f.how === 'typed' ? null : (f.opened ?? when); if (f.how !== 'typed') this.emit('closing'); }

  drop() { this.floor = { state: 'open', text: '', since: 0, taps: 0 }; }

  // How far the ring round the plate has closed, 0 to 1. null when there is none.
  ring(now) { const f = this.floor; return f.state === 'closing' && f.how === 'signed' ? Math.min(1, Math.max(0, 1 - (f.closes - now) / this.patience.ring)) : null; }

  tick(now) {
    const f = this.floor, p = this.patience;
    if (f.state === 'mine' && f.how === 'signed') {
      if (f.taps === 1 && !f.paused && now - f.tapped > p.tap && this.busy(now)) this.tap(now);
      if (!f.taps && now - f.since < 6 && this.busy(now)) this.tap(now);
      if (f.still !== null && now - f.still > p.settle) { if (f.text && f.final !== false) this.say(now + p.ring); else if (!f.text && now - f.still > 4) this.release(now); }
    }
    if (f.state === 'closing' && now >= f.closes) {
      f.state = 'speaking'; f.since = now;
      const line = { id: `l${++this.count}`, who: 'me', parts: [], from: now, to: now, words: [], final: true, laugh: false, how: f.how };
      line.words = f.text.split(' ').map((text, i) => ({ text, at: now + i * 0.09 }));
      line.text = f.text;
      this.lines.push(line);
      f.line = line;
      this.emit('speak', { text: f.text, line });
    }
    // The line is served when it is finished, or a little later if it goes on.
    if (this.joke && (this.joke.line.final || now - this.joke.at > 1.6)) { const { line } = this.joke; this.joke = null; this.serve('laugh', [line], now); }
    const stay = this.plate && p[this.plate.kind];
    if (stay && now - this.plate.since > stay) this.plate = null;
  }

  // The voice has finished speaking for the guest.
  spoken(now) {
    if (this.floor.state !== 'speaking') return;
    this.floor.line.to = now;
    this.release(now);
  }

  release(now) {
    const { line, waiting, since } = this.floor;
    this.floor = { state: 'open', text: '', since: now, taps: 0 };
    const missed = this.lines.filter((l) => l.meanwhile && !l.shown && l.who !== 'me');
    missed.forEach((l) => { l.shown = true; });
    if (missed.length > 1) { this.floor.missed = { lines: missed.slice(-5), after: now + 1.2 }; }
    else if (waiting && !line) this.serve(waiting.kind, waiting.lines, now);
    void since;
  }

  // What the plate shows: { label, rows: [{ who, text }], kind } or null
  show(now) {
    const f = this.floor;
    if (f.state !== 'open') return { kind: 'mine', label: { mine: 'Your words', held: 'Not said yet', closing: 'Your words', speaking: 'Speaking' }[f.state], rows: f.text ? [{ text: f.text, pale: f.final === false }] : [] };
    if (f.missed && now > f.missed.after) { const { lines } = f.missed; delete f.missed; if (!this.plate) this.serve('meanwhile', lines, now); }
    const p = this.plate;
    if (!p) return null;
    if (p.kind === 'laugh') return { kind: 'laugh', label: p.lines[0].who === 'me' ? 'You did that' : 'That was it', rows: p.lines.map((l) => ({ text: l.text })) };
    return { kind: p.kind, label: p.kind === 'later' ? 'Before that' : 'Meanwhile', rows: p.lines.map((l) => ({ who: l.who, text: l.text })) };
  }

  // Nothing of the evening is kept.
  clear() { this.lines = []; this.plate = this.joke = null; this.drop(); this.lamp = null; this.together = false; }
}
