// The practice dinner: five recorded people, one plate for you. Their voices come out of the
// speaker, and the same sound, as a tablet on the table would hear it, goes to the listener. So
// the light and the laughs are found in the sound here too. Only the words come from the script,
// because no call to Sign-Speak is open.

import { RATE } from './ears/who.js';

const HOP = RATE * 0.3, LATE = 0.45;             // words need about half a second, as they do in a real call

export class Practice {
  constructor(folder, listener) {
    this.folder = folder; this.listener = listener;
    this.takes = []; this.fed = 0; this.waits = []; this.events = []; this.lastLook = null;
  }

  async load(context) {
    this.context = context;
    this.script = await (await fetch(`${this.folder}dinner/truth.json`)).json();
    const names = Object.keys(this.script), get = async (f) => (await fetch(`${this.folder}dinner/${f}`)).arrayBuffer();
    const small = new OfflineAudioContext(1, 1, RATE);
    this.tracks = Object.fromEntries(await Promise.all(names.map(async (n) => {
      const [room, mic] = await Promise.all([get(`${n}.mp3`).then((b) => context.decodeAudioData(b)), get(`${n}-mic.flac`).then((b) => small.decodeAudioData(b))]);
      return [n, { room, mic: mic.getChannelData(0) }];
    })));
    this.extra = Object.fromEntries(await Promise.all(['piano-1', 'piano-2', 'glass', 'glass-loud', 'hum'].map(async (n) => [n, await get(`${n}.mp3`).then((b) => context.decodeAudioData(b))])));
  }

  // Plays a piece of a track, starting now. The clock is the dinner's own.
  play(name, now, from = 0, to = this.script[name].seconds) {
    const take = { name, at: now, from, to, told: new Set() };
    this.takes.push(take);
    if (this.context && this.out) {
      const s = this.context.createBufferSource(), g = this.context.createGain();
      s.buffer = this.tracks[name].room; s.connect(g).connect(this.out);
      s.start(this.context.currentTime + 0.02, from, to - from);
      take.source = s; take.gain = g;
    }
    take.done = now + to - from;
    this.score?.push([this.clock?.() ?? now, name, from, to]);
    return take;
  }

  stop(take, now) {
    if (take.done <= now) return;
    take.done = now; take.cut = true;
    if (take.gain) { const t = this.context.currentTime; take.gain.gain.setTargetAtTime(0, t, 0.05); take.source.stop(t + 0.4); }
  }

  sample(i) {
    const t = i / RATE, take = this.takes.findLast((x) => t >= x.at && t < x.done);
    return take ? this.tracks[take.name].mic[i + (take.shift ??= Math.round((take.from - take.at) * RATE))] ?? 0 : 0;
  }

  until(now) { return new Promise((go) => this.waits.push({ now, go })); }

  tick(now, table) {
    if (this.listener?.late > 2.5) { this.behind = true; this.listener = null; this.onBehind?.(); }     // this device is too slow to listen live
    while (this.listener && (this.fed + HOP) / RATE <= now) {
      const hop = new Float32Array(HOP);
      for (let i = 0; i < HOP; i++) hop[i] = this.sample(this.fed + i) + (Math.random() - 0.5) * 2e-4;
      this.fed += HOP;
      this.listener.hear(hop);
    }
    for (const take of this.takes) {
      for (const e of this.script[take.name].events) {
        if (e.from < take.from || e.from >= take.to || take.told.has(e.id)) continue;
        if (e.laugh) { const at = take.at + e.from - take.from; if (this.behind && now > at + 0.5 && at < take.done) { take.told.add(e.id); table.laughed(at, now); } continue; }
        const from = take.at + e.from - take.from, to = take.at + e.to - take.from, late = LATE;
        if (now < from + late || from > take.done) continue;
        const words = e.text.split(' '), chars = e.text.length, part = Math.min(1, (now - from - late + 0.12) / (to - from));
        let n = 0, k = 0;
        while (k < words.length && n / chars < part) n += words[k++].length + 1;
        const all = now >= to + late, cut = take.cut && to > take.done, id = `${take.name}-${take.at.toFixed(2)}-${e.id}`;
        if (cut && now > take.done + 0.1) { take.told.add(e.id); const line = table.heard({ id, from, to: take.done, text: words.slice(0, Math.max(1, k - 1)).join(' ') + ' …', final: true }, now); if (line) line.cut = true; continue; }
        const line = table.heard({ id, from, to: all ? to : now, text: words.slice(0, all ? words.length : k).join(' '), final: all, who: this.guess(e, id, from, now, table) }, now);
        if (line && !line.whole) line.whole = e.text;
        if (all) { take.told.add(e.id); this.finished(e, id, from, to, table); }
      }
    }
    if (this.behind) {                                                      // then the script says who speaks and who laughs
      const on = this.takes.flatMap((x) => (now < x.done ? this.script[x.name].events.filter((e) => now >= x.at + e.from - x.from && now < x.at + e.to - x.from) : []));
      table.light(on.findLast((e) => e.text)?.who ?? null, false);
      this.onLaugh?.(on.some((e) => e.laugh));
    }
    const go = this.waits.filter((w) => now >= w.now);
    this.waits = this.waits.filter((w) => now < w.now);
    go.forEach((w) => w.go());
  }

  // While somebody is still speaking, the light says who it is.
  guess(e, id, from, now, table) {
    const line = table.lines.find((l) => l.parts.some((p) => p.id === id));
    if (this.behind || e.teach) return line?.who ? null : e.who;           // everybody says their name when it is their turn
    return table.voice(from, now, line?.who);
  }

  // The whole sentence is a better sample of a voice than its first second.
  async finished(e, id, from, to, table) {
    if (this.behind || !this.listener) { table.belongs(id, e.who, to); return; }
    if (e.teach) return;
    const answer = await this.listener.said(from, to);
    const who = answer?.id ?? e.who;
    if (who) table.belongs(id, who, this.now?.() ?? to, answer?.sure !== false);
    this.judged?.(e, who, answer);
  }
}
