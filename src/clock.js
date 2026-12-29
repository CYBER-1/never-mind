// Sign-Speak counts seconds from the first sound that reached it, the page from the first sound it
// recorded. How far the two are apart depends on the network, and nobody says it. So the page finds
// it out: it lays the sentences that came back over what it heard itself, and moves them until they
// lie where somebody was speaking and end where there was a pause.

const STEP = 0.05, REACH = 4;

export class Clock {
  constructor() { this.talk = new Map(); this.said = []; this.shift = null; }

  // What the page heard: a voice (1) or none (0) for every tenth of a second, the last one ending at `time`.
  heard(time, list) {
    const end = Math.round(time * 10);
    list.forEach((v, i) => this.talk.set(end - list.length + i, v));
    if (this.talk.size > 1800) for (const k of this.talk.keys()) { if (this.talk.size <= 1200) break; this.talk.delete(k); }
  }

  // The tenths of a second with a voice in them
  voiced(from, to) { const out = []; for (let k = Math.ceil(from * 10); k < to * 10; k++) if (this.talk.get(k)) out.push(k); return out; }

  // A sentence came back at the moment `now` with times of its own.
  add(from, to, now) {
    if (!(to > from)) return;
    this.guess = Math.min(this.guess ?? Infinity, now - to);           // it can't have come back before it was said
    this.said.push([from, to]);
    if (this.said.length > 14) this.said.shift();
    this.shift = this.match();
  }

  mean(from, to) {
    let sum = 0, n = 0;
    for (let k = Math.floor(from * 10); k < Math.max(Math.floor(from * 10) + 1, Math.round(to * 10)); k++) { const v = this.talk.get(k); if (v !== undefined) { sum += v; n++; } }
    return n ? sum / n : 0.5;
  }

  match() {
    let best = this.guess - 0.4, most = -Infinity;
    for (let o = this.guess - REACH; o <= this.guess + 0.3; o += STEP) {
      let score = -0.03 * Math.abs(o - (this.shift ?? this.guess - 0.6));
      for (const [from, to] of this.said) score += Math.min(2, to - from) * (this.mean(from + o, to + o) - 0.5 * this.mean(from + o - 0.45, from + o) - 0.5 * this.mean(to + o, to + o + 0.45)) / this.said.length;
      if (score > most) { most = score; best = o; }
    }
    return best;
  }

  // Their seconds in ours
  ours(t) { return t + (this.shift ?? 0); }
}
