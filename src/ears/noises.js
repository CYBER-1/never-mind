// Everything at the table that is not a sentence: laughter, and a few sounds with a name.
//
// A small model that knows 527 kinds of sound looks at the last four seconds. The laughter part
// was trained again for this page, on free recordings of people laughing mixed with talk, dishes
// and the echo of rooms, because the model as it came missed most laughs at a table. It answers
// for every 160 ms, so the page knows when a laugh began and which sentence came just before it.

import { soundPicture } from './features.js';

const RATE = 16000, WINDOW = 4 * RATE, COLUMNS = 401, CELL = 0.16, CELLS = 25;

// The numbers of the kinds in the model's own list, and what the page calls them.
const NAMED = [
  { name: 'dog', kinds: [74, 75, 76, 77, 78], from: 0.35 },
  { name: 'doorbell', kinds: [355, 356], from: 0.35 },
  { name: 'phone', kinds: [390, 391], from: 0.4 },
  { name: 'timer', kinds: [395], from: 0.4 },
  { name: 'baby', kinds: [23], from: 0.45 },
  { name: 'smoke alarm', kinds: [399, 400], from: 0.35 },
  { name: 'broken glass', kinds: [443], from: 0.4 },
  { name: 'music', kinds: [137], from: 0.6 },
];

// `sure` is how strong a laugh has to get before the page acts on it. In 1,600 test mixtures of
// talk, dishes and laughs a limit of 0.6 found seven laughs in ten and took 3 of 100 other
// stretches for one.
export const LAUGH = { starts: 0.6, goes: 0.3, atLeast: 0.45, pause: 0.7, sure: 0.8, out: 0.5 };

export class Noises {
  constructor({ sounds }) {
    this.sounds = sounds;
    this.reset();
  }

  reset() {
    this.sound = new Float32Array(WINDOW);
    this.heard = 0;
    this.line = [];            // for every 160 ms: how sure the model is that somebody laughs
    this.laugh = this.lastEnd = null;
    this.last = new Map();     // name → when it was last reported
  }

  get time() { return this.heard / RATE; }

  // Adds new samples; gives back what happened: { laugh: { from, to, big } | null, ended, named: [name] }
  async add(hop) {
    const n = hop.length;
    this.sound.copyWithin(0, n);
    this.sound.set(hop, WINDOW - n);
    this.heard += n;
    const { kinds, laughter } = await this.sounds(soundPicture(this.sound, 0, COLUMNS), COLUMNS);
    const start = this.time - 4;
    for (let i = 0; i < CELLS; i++) {
      const cell = Math.round((start + (i + 0.5) * CELL) / CELL - 0.5);
      if (cell < 0) continue;
      const old = this.line[cell];
      this.line[cell] = old === undefined ? laughter[i] : old * 0.5 + laughter[i] * 0.5;   // later looks know more
    }
    return { ...this.follow(), named: this.names(kinds) };
  }

  follow() {
    const end = this.line.length - 1, need = Math.ceil(LAUGH.atLeast / CELL);
    if (!this.laugh) {
      let run = 0;
      for (let c = end; c > end - 14 && c >= 0; c--) {
        if ((this.line[c] ?? 0) >= LAUGH.starts) run++; else if (run >= need) break; else run = 0;
        if (run >= need && (c + 1) * CELL > (this.lastEnd ?? -1)) {
          let from = c;
          while (from > 0 && (this.line[from - 1] ?? 0) >= LAUGH.goes) from--;
          this.laugh = { from: Math.max(from * CELL, this.lastEnd ?? 0), to: (end + 1) * CELL, top: 0 };
        }
      }
      if (!this.laugh) return { laugh: null, ended: null };
    }
    // Somebody chuckles while they tell it, everybody laughs at the end, and again over the next
    // line. So a laugh can flare up more than once, and each flare has a line of its own.
    let last = -1, high = false;
    for (let c = Math.floor(this.laugh.from / CELL); c <= end; c++) {
      const v = this.line[c] ?? 0;
      if (v >= LAUGH.sure && !high) { high = true; this.laugh.flare = c * CELL; } else if (v < LAUGH.out) high = false;
      if (v >= LAUGH.goes) last = c;
      if (v > this.laugh.top) this.laugh.top = v;
    }
    this.laugh.to = (last + 1) * CELL;
    if (this.time - this.laugh.to < LAUGH.pause) return { laugh: this.laugh.top >= LAUGH.sure ? { ...this.laugh } : null, ended: null };
    const ended = this.laugh;
    this.lastEnd = ended.to;
    this.laugh = null;
    return { laugh: null, ended: ended.top >= LAUGH.sure ? ended : null };
  }

  names(kinds) {
    const out = [];
    for (const { name, kinds: list, from } of NAMED) {
      const p = Math.max(...list.map((k) => kinds[k]));
      if (p < from) continue;
      const before = this.last.get(name) ?? -99;
      this.last.set(name, this.time);
      if (this.time - before > 12) out.push(name);
    }
    return out;
  }
}
