// Who is speaking, and who said which sentence.
//
// Two small models do the listening. The first one looks at the last five seconds and says for
// every 17 ms how many of up to three voices can be heard. The second one turns a piece of one
// voice into 256 numbers that lie close together when they come from the same person. This file
// puts the two together in two ways:
//
//   the lamp       wants to know at once who has just started to speak. It gets a quick answer
//                  from the last second or so of sound, and may be wrong now and then.
//   the sentences  arrive a little later, with the time at which each was said. The whole
//                  sentence is a much better sample of a voice, so this answer is the one that
//                  counts, and it corrects the lamp.
//
// It learns while it listens, a little from every answer it is sure of and a lot from every
// answer that somebody at the table corrects. Nothing here touches the page or the network.

import { voicePicture } from './features.js';

export const RATE = 16000;
const STEP = 270, OFFSET = 495;                 // the first model's frames: every 270 samples, centred here
const ROW = 160, BANDS = 80;                    // one row of the second model's picture is 10 ms
const KEEP = 9000;                              // a minute and a half of rows stays in memory
const TALK = 60;             // tenths of a second reported with each look
const LONG = 320;                               // rows that go into one set of numbers at most
const CLASSES = [[], [0], [1], [2], [0, 1], [0, 2], [1, 2]];

export const LIMITS = {
  known: 0.08,     // less like every guest than this, and it is nobody we know
  clear: 0.10,     // how much more like the first guest than the second to be sure
  learn: 0.42,     // so like a guest that the answer is used to learn from
};

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const unit = (v) => { const n = Math.sqrt(dot(v, v)) || 1; return Float32Array.from(v, (x) => x / n); };

export class Who {
  // segment(samples) gives 7 numbers for each frame, print(picture, rows) gives 256.
  constructor({ segment, print }, seconds = 5) {
    this.window = seconds * RATE;
    this.segment = segment;
    this.print = print;
    this.guests = new Map();                    // id → { mean, taught }
    this.reset();
  }

  // Starts the clock again. The voices stay.
  reset() {
    this.sound = new Float32Array(this.window);
    this.rows = new Float32Array(KEEP * BANDS); // a ring: row n lies at n % KEEP
    this.voices = new Uint8Array(KEEP);         // how many voices sounded in that row
    this.count = 0;                             // rows so far
    this.heard = 0;                             // samples so far
    this.lamp = null;
  }

  get time() { return this.heard / RATE; }

  // Adds new samples, a whole number of rows, and says who is speaking now:
  // { time, speaking: id | '?' | null, sure, together }
  async add(hop) {
    const n = hop.length, fresh = n / ROW;
    this.sound.copyWithin(0, n);
    this.sound.set(hop, this.window - n);
    this.heard += n;
    const tail = voicePicture(this.sound.subarray(this.window - n - 240));   // each row looks 25 ms wide
    for (let i = 0; i < fresh; i++) {
      const at = (this.count % KEEP) * BANDS, from = (tail.n - fresh + i) * BANDS;
      this.rows.set(tail.data.subarray(from, from + BANDS), at);
      this.voices[this.count % KEEP] = 0;
      this.count++;
    }
    return this.look(fresh);
  }

  async look(fresh) {
    const out = await this.segment(this.sound), frames = out.length / 7, many = new Uint8Array(frames), first = new Int8Array(frames).fill(-1);
    for (let f = 0; f < frames; f++) {
      let best = 0;
      for (let c = 1; c < 7; c++) if (out[f * 7 + c] > out[f * 7 + best]) best = c;
      many[f] = CLASSES[best].length;
      if (many[f] === 1) first[f] = CLASSES[best][0];
    }
    // Every row of the window learns how many voices it holds. The newest look replaces older ones,
    // because it knows what came after.
    const start = this.count - this.window / ROW, frame = (r) => Math.min(frames - 1, Math.max(0, Math.round(((r - start) * ROW + 200 - OFFSET) / STEP)));
    for (let r = Math.max(0, start); r < this.count; r++) this.voices[r % KEEP] = many[frame(r)];

    // Where voices were, for each tenth of a second of the last six seconds
    const end = Math.floor(this.count / 10), talk = Array.from({ length: Math.min(TALK, end) }, (_, i, k = (end - Math.min(TALK, end) + i) * 10) => { let n = 0; for (let j = 0; j < 10; j++) if (this.voices[(k + j) % KEEP]) n++; return n > 4 ? 1 : 0; });

    // The turn that is going on: back from now to the last pause, or to where the voice changed.
    let r = this.count - 1, quiet = 0, seen = 0, voice = -1, begin = r;
    const rows = [];
    for (; r >= Math.max(0, start) && rows.length < 130; r--) {
      const f = frame(r);
      if (!many[f]) { if (++quiet > (seen ? 16 : 30)) break; continue; }
      quiet = 0; seen++;
      if (many[f] > 1) continue;
      if (voice < 0) voice = first[f];
      if (first[f] !== voice && rows.length > 12) break;
      begin = r;
      rows.push(r);
    }
    let both = 0, lately = 0;
    for (let k = Math.max(0, this.count - Math.max(fresh, 40)); k < this.count; k++) { const v = this.voices[k % KEEP]; if (v) lately++; if (v > 1) both++; }
    const now = { time: this.time, talk, speaking: null, sure: false, together: lately > 12 && both > lately * 0.4, since: begin * ROW / RATE };
    if (!seen) { this.lamp = null; return now; }
    if (rows.length < 36) return { ...now, speaking: this.lamp, sure: false };
    const like = this.alike(await this.numbers(rows));
    now.speaking = !like.length || like[0].s < LIMITS.known ? '?' : like[0].id;
    now.sure = like.length > 0 && like[0].s > LIMITS.known && like[0].s - (like[1]?.s ?? 0) > LIMITS.clear;
    this.lamp = now.speaking;
    return now;
  }

  // The numbers of one voice, from rows in which it is alone.
  async numbers(rows) {
    if (rows.length > LONG) { const skip = rows.length / LONG; rows = Array.from({ length: LONG }, (_, i) => rows[Math.floor(i * skip)]); }
    const list = rows.slice().sort((a, b) => a - b), x = new Float32Array(list.length * BANDS), mean = new Float32Array(BANDS);
    list.forEach((r, i) => {
      const at = (r % KEEP) * BANDS;
      for (let b = 0; b < BANDS; b++) { const y = this.rows[at + b]; x[i * BANDS + b] = y; mean[b] += y / list.length; }
    });
    for (let i = 0; i < list.length; i++) for (let b = 0; b < BANDS; b++) x[i * BANDS + b] -= mean[b];
    return unit(await this.print(x, list.length));
  }

  alike(numbers) {
    return [...this.guests].map(([id, g]) => ({ id, s: dot(numbers, g.mean) })).sort((a, b) => b.s - a.s);
  }

  // The rows of a stretch of time in which somebody can be heard. Rows with two voices are left
  // out unless there is hardly anything else, and so are the quiet ends of words.
  speech(from, to) {
    const a = Math.max(0, this.count - KEEP + 1, Math.round(from * RATE / ROW)), b = Math.min(this.count, Math.round(to * RATE / ROW)), loud = [];
    for (let r = a; r < b; r++) {
      let e = 0;
      const at = (r % KEEP) * BANDS;
      for (let k = 10; k < 60; k++) e += this.rows[at + k];
      loud.push([r, e / 50]);
    }
    if (loud.length < 30) return [];
    const top = loud.map((x) => x[1]).sort((x, y) => y - x)[Math.floor(loud.length * 0.1)];
    const strong = loud.filter(([, e]) => e > top - 4.5).map(([r]) => r), alone = strong.filter((r) => this.voices[r % KEEP] === 1);
    return alone.length > Math.max(35, strong.length * 0.35) ? alone : strong;
  }

  // Who said what was said between two moments? { id: guest | '?' | null, s, sure }
  async said(from, to) {
    const rows = this.speech(from - 0.05, to + 0.1);
    if (rows.length < 30) return { id: null, s: 0, sure: false };
    const numbers = await this.numbers(rows), like = this.alike(numbers);
    if (!like.length || like[0].s < LIMITS.known) return { id: '?', s: like[0]?.s ?? 0, sure: false, numbers };
    const apart = like[0].s - (like[1]?.s ?? 0), sure = apart > LIMITS.clear;
    if (sure && like[0].s > LIMITS.learn && rows.length > 80) this.learn(like[0].id, numbers, 0.08);
    return { id: like[0].id, s: like[0].s, sure, numbers };
  }

  learn(id, numbers, share, taught = false) {
    const g = this.guests.get(id);
    if (!g) { this.guests.set(id, { mean: unit(numbers), taught }); return; }
    g.mean = unit(g.mean.map((x, i) => x * (1 - share) + numbers[i] * share));
    g.taught ||= taught;
  }

  // Somebody says their name, or a guest puts a sentence where it belongs: what was said between
  // two moments is theirs. The wrong guest forgets a little of it.
  async teach(id, from, to, wrong = null) {
    const rows = this.speech(from - 0.05, to + 0.1);
    if (rows.length < 50) return false;
    const numbers = await this.numbers(rows);
    this.learn(id, numbers, this.guests.has(id) ? 0.4 : 1, true);
    const g = wrong && this.guests.get(wrong);
    if (g) g.mean = unit(g.mean.map((x, i) => x - 0.15 * numbers[i]));
    return true;
  }

  forget(id) { this.guests.delete(id); }
}
