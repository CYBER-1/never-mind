// src/ears/features.js
var RATE = 16e3;
var HOP = 160;
var WINDOW = 400;
var SIZE = 512;
var COS = new Float32Array(SIZE / 2);
var SIN = new Float32Array(SIZE / 2);
var FLIP = new Uint16Array(SIZE);
for (let i = 0; i < SIZE / 2; i++) {
  COS[i] = Math.cos(-2 * Math.PI * i / SIZE);
  SIN[i] = Math.sin(-2 * Math.PI * i / SIZE);
}
for (let i = 0; i < SIZE; i++) {
  let r = 0;
  for (let b = 0; b < 9; b++) r |= (i >> b & 1) << 8 - b;
  FLIP[i] = r;
}
var re = new Float32Array(SIZE);
var im = new Float32Array(SIZE);
function spectrum(frame2, power2) {
  for (let i = 0; i < SIZE; i++) {
    re[FLIP[i]] = frame2[i];
    im[i] = 0;
  }
  for (let half = 1, step = SIZE / 2; half < SIZE; half *= 2, step /= 2) {
    for (let k = 0; k < half; k++) {
      const c = COS[k * step], s = SIN[k * step];
      for (let a = k; a < SIZE; a += half * 2) {
        const b = a + half;
        const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
  for (let i = 0; i <= SIZE / 2; i++) power2[i] = re[i] * re[i] + im[i] * im[i];
}
function triangles(bands, low, high) {
  const lo = mel(low), hi = mel(high), step = (hi - lo) / (bands + 1), list = [];
  for (let b = 0; b < bands; b++) {
    const left = lo + b * step, mid = left + step, right = mid + step, w = [];
    let from = -1;
    for (let i = 0; i <= SIZE / 2; i++) {
      const m = mel(i * RATE / SIZE);
      if (m > left && m < right) {
        if (from < 0) from = i;
        w.push(m <= mid ? (m - left) / (mid - left) : (right - m) / (right - mid));
      } else if (from >= 0) break;
    }
    list.push({ from: Math.max(from, 0), w: Float32Array.from(w) });
  }
  return list;
}
var mel = (f) => 1127 * Math.log(1 + f / 700);
var VOICE_BANDS = triangles(80, 20, 8e3);
var HAMMING = Float32Array.from({ length: WINDOW }, (_, i) => 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (WINDOW - 1)));
var frame = new Float32Array(SIZE);
var power = new Float32Array(SIZE / 2 + 1);
var voiceFrames = (samples) => samples < WINDOW ? 0 : 1 + Math.floor((samples - WINDOW) / HOP);
function voicePicture(wav) {
  const n = voiceFrames(wav.length), out = new Float32Array(n * 80);
  for (let t = 0; t < n; t++) {
    const at = t * HOP;
    let mean = 0;
    for (let i = 0; i < WINDOW; i++) mean += wav[at + i];
    mean /= WINDOW;
    let last = (wav[at] - mean) * 32768;
    frame.fill(0);
    frame[0] = last * (1 - 0.97) * HAMMING[0];
    for (let i = 1; i < WINDOW; i++) {
      const x = (wav[at + i] - mean) * 32768;
      frame[i] = (x - 0.97 * last) * HAMMING[i];
      last = x;
    }
    spectrum(frame, power);
    for (let b = 0; b < 80; b++) {
      const { from, w } = VOICE_BANDS[b];
      let e = 0;
      for (let i = 0; i < w.length; i++) e += w[i] * power[from + i];
      out[t * 80 + b] = Math.log(Math.max(e, 11920929e-14));
    }
  }
  return { n, data: out };
}
function hertzTriangles(bands, low, high) {
  const back = (m) => 700 * (Math.exp(m / 1127) - 1), lo = mel(low), hi = mel(high), list = [];
  const edge = Array.from({ length: bands + 2 }, (_, i) => back(lo + (hi - lo) * i / (bands + 1)));
  for (let b = 0; b < bands; b++) {
    const w = [];
    let from = -1;
    for (let i = 0; i <= SIZE / 2; i++) {
      const f = i * RATE / SIZE, v = Math.min((f - edge[b]) / (edge[b + 1] - edge[b]), (edge[b + 2] - f) / (edge[b + 2] - edge[b + 1]));
      if (v > 0) {
        if (from < 0) from = i;
        w.push(v);
      } else if (from >= 0) break;
    }
    list.push({ from: Math.max(from, 0), w: Float32Array.from(w) });
  }
  return list;
}
var SOUND_BANDS = hertzTriangles(64, 0, 8e3);
var HANN = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE));
function soundPicture(wav, start, frames, out = new Float32Array(64 * frames)) {
  const last = wav.length - 1;
  for (let t = 0; t < frames; t++) {
    const at = start + t * HOP - SIZE / 2;
    for (let i = 0; i < SIZE; i++) {
      let k = at + i;
      if (k < 0) k = -k;
      if (k > last) k = 2 * last - k;
      frame[i] = (wav[k] || 0) * HANN[i];
    }
    spectrum(frame, power);
    for (let b = 0; b < 64; b++) {
      const { from, w } = SOUND_BANDS[b];
      let e = 0;
      for (let i = 0; i < w.length; i++) e += w[i] * power[from + i];
      out[b * frames + t] = 10 * Math.log10(Math.max(e, 1e-10));
    }
  }
  return out;
}

// src/ears/who.js
var RATE2 = 16e3;
var STEP = 270;
var OFFSET = 495;
var ROW = 160;
var BANDS = 80;
var KEEP = 9e3;
var TALK = 60;
var LONG = 320;
var CLASSES = [[], [0], [1], [2], [0, 1], [0, 2], [1, 2]];
var LIMITS = {
  known: 0.08,
  // less like every guest than this, and it is nobody we know
  clear: 0.1,
  // how much more like the first guest than the second to be sure
  learn: 0.42
  // so like a guest that the answer is used to learn from
};
var dot = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};
var unit = (v) => {
  const n = Math.sqrt(dot(v, v)) || 1;
  return Float32Array.from(v, (x) => x / n);
};
var Who = class {
  // segment(samples) gives 7 numbers for each frame, print(picture, rows) gives 256.
  constructor({ segment, print }, seconds = 5) {
    this.window = seconds * RATE2;
    this.segment = segment;
    this.print = print;
    this.guests = /* @__PURE__ */ new Map();
    this.reset();
  }
  // Starts the clock again. The voices stay.
  reset() {
    this.sound = new Float32Array(this.window);
    this.rows = new Float32Array(KEEP * BANDS);
    this.voices = new Uint8Array(KEEP);
    this.count = 0;
    this.heard = 0;
    this.lamp = null;
  }
  get time() {
    return this.heard / RATE2;
  }
  // Adds new samples, a whole number of rows, and says who is speaking now:
  // { time, speaking: id | '?' | null, sure, together }
  async add(hop) {
    const n = hop.length, fresh = n / ROW;
    this.sound.copyWithin(0, n);
    this.sound.set(hop, this.window - n);
    this.heard += n;
    const tail = voicePicture(this.sound.subarray(this.window - n - 240));
    for (let i = 0; i < fresh; i++) {
      const at = this.count % KEEP * BANDS, from = (tail.n - fresh + i) * BANDS;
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
    const start = this.count - this.window / ROW, frame2 = (r2) => Math.min(frames - 1, Math.max(0, Math.round(((r2 - start) * ROW + 200 - OFFSET) / STEP)));
    for (let r2 = Math.max(0, start); r2 < this.count; r2++) this.voices[r2 % KEEP] = many[frame2(r2)];
    const end = Math.floor(this.count / 10), talk = Array.from({ length: Math.min(TALK, end) }, (_, i, k = (end - Math.min(TALK, end) + i) * 10) => {
      let n = 0;
      for (let j = 0; j < 10; j++) if (this.voices[(k + j) % KEEP]) n++;
      return n > 4 ? 1 : 0;
    });
    let r = this.count - 1, quiet = 0, seen = 0, voice = -1, begin = r;
    const rows = [];
    for (; r >= Math.max(0, start) && rows.length < 130; r--) {
      const f = frame2(r);
      if (!many[f]) {
        if (++quiet > (seen ? 16 : 30)) break;
        continue;
      }
      quiet = 0;
      seen++;
      if (many[f] > 1) continue;
      if (voice < 0) voice = first[f];
      if (first[f] !== voice && rows.length > 12) break;
      begin = r;
      rows.push(r);
    }
    let both = 0, lately = 0;
    for (let k = Math.max(0, this.count - Math.max(fresh, 40)); k < this.count; k++) {
      const v = this.voices[k % KEEP];
      if (v) lately++;
      if (v > 1) both++;
    }
    const now = { time: this.time, talk, speaking: null, sure: false, together: lately > 12 && both > lately * 0.4, since: begin * ROW / RATE2 };
    if (!seen) {
      this.lamp = null;
      return now;
    }
    if (rows.length < 36) return { ...now, speaking: this.lamp, sure: false };
    const like = this.alike(await this.numbers(rows));
    now.speaking = !like.length || like[0].s < LIMITS.known ? "?" : like[0].id;
    now.sure = like.length > 0 && like[0].s > LIMITS.known && like[0].s - (like[1]?.s ?? 0) > LIMITS.clear;
    this.lamp = now.speaking;
    return now;
  }
  // The numbers of one voice, from rows in which it is alone.
  async numbers(rows) {
    if (rows.length > LONG) {
      const skip = rows.length / LONG;
      rows = Array.from({ length: LONG }, (_, i) => rows[Math.floor(i * skip)]);
    }
    const list = rows.slice().sort((a, b) => a - b), x = new Float32Array(list.length * BANDS), mean = new Float32Array(BANDS);
    list.forEach((r, i) => {
      const at = r % KEEP * BANDS;
      for (let b = 0; b < BANDS; b++) {
        const y = this.rows[at + b];
        x[i * BANDS + b] = y;
        mean[b] += y / list.length;
      }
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
    const a = Math.max(0, this.count - KEEP + 1, Math.round(from * RATE2 / ROW)), b = Math.min(this.count, Math.round(to * RATE2 / ROW)), loud = [];
    for (let r = a; r < b; r++) {
      let e = 0;
      const at = r % KEEP * BANDS;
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
    if (!like.length || like[0].s < LIMITS.known) return { id: "?", s: like[0]?.s ?? 0, sure: false, numbers };
    const apart = like[0].s - (like[1]?.s ?? 0), sure = apart > LIMITS.clear;
    if (sure && like[0].s > LIMITS.learn && rows.length > 80) this.learn(like[0].id, numbers, 0.08);
    return { id: like[0].id, s: like[0].s, sure, numbers };
  }
  learn(id, numbers, share, taught = false) {
    const g = this.guests.get(id);
    if (!g) {
      this.guests.set(id, { mean: unit(numbers), taught });
      return;
    }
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
  forget(id) {
    this.guests.delete(id);
  }
};

// src/ears/noises.js
var RATE3 = 16e3;
var WINDOW2 = 4 * RATE3;
var COLUMNS = 401;
var CELL = 0.16;
var CELLS = 25;
var NAMED = [
  { name: "dog", kinds: [74, 75, 76, 77, 78], from: 0.35 },
  { name: "doorbell", kinds: [355, 356], from: 0.35 },
  { name: "phone", kinds: [390, 391], from: 0.4 },
  { name: "timer", kinds: [395], from: 0.4 },
  { name: "baby", kinds: [23], from: 0.45 },
  { name: "smoke alarm", kinds: [399, 400], from: 0.35 },
  { name: "broken glass", kinds: [443], from: 0.4 },
  { name: "music", kinds: [137], from: 0.6 }
];
var LAUGH = { starts: 0.6, goes: 0.3, atLeast: 0.45, pause: 0.7, sure: 0.8, out: 0.5 };
var Noises = class {
  constructor({ sounds }) {
    this.sounds = sounds;
    this.reset();
  }
  reset() {
    this.sound = new Float32Array(WINDOW2);
    this.heard = 0;
    this.line = [];
    this.laugh = this.lastEnd = null;
    this.last = /* @__PURE__ */ new Map();
  }
  get time() {
    return this.heard / RATE3;
  }
  // Adds new samples; gives back what happened: { laugh: { from, to, big } | null, ended, named: [name] }
  async add(hop) {
    const n = hop.length;
    this.sound.copyWithin(0, n);
    this.sound.set(hop, WINDOW2 - n);
    this.heard += n;
    const { kinds, laughter } = await this.sounds(soundPicture(this.sound, 0, COLUMNS), COLUMNS);
    const start = this.time - 4;
    for (let i = 0; i < CELLS; i++) {
      const cell = Math.round((start + (i + 0.5) * CELL) / CELL - 0.5);
      if (cell < 0) continue;
      const old = this.line[cell];
      this.line[cell] = old === void 0 ? laughter[i] : old * 0.5 + laughter[i] * 0.5;
    }
    return { ...this.follow(), named: this.names(kinds) };
  }
  follow() {
    const end = this.line.length - 1, need = Math.ceil(LAUGH.atLeast / CELL);
    if (!this.laugh) {
      let run = 0;
      for (let c = end; c > end - 14 && c >= 0; c--) {
        if ((this.line[c] ?? 0) >= LAUGH.starts) run++;
        else if (run >= need) break;
        else run = 0;
        if (run >= need && (c + 1) * CELL > (this.lastEnd ?? -1)) {
          let from = c;
          while (from > 0 && (this.line[from - 1] ?? 0) >= LAUGH.goes) from--;
          this.laugh = { from: Math.max(from * CELL, this.lastEnd ?? 0), to: (end + 1) * CELL, top: 0 };
        }
      }
      if (!this.laugh) return { laugh: null, ended: null };
    }
    let last = -1, high = false;
    for (let c = Math.floor(this.laugh.from / CELL); c <= end; c++) {
      const v = this.line[c] ?? 0;
      if (v >= LAUGH.sure && !high) {
        high = true;
        this.laugh.flare = c * CELL;
      } else if (v < LAUGH.out) high = false;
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
};

// src/ears/models.js
var one = { executionProviders: ["wasm"], graphOptimizationLevel: "all", enableCpuMemArena: true };
async function openModels(ort, file2, progress = () => {
}) {
  const [seg, spk, ced] = await Promise.all(["voices", "voice", "sounds"].map(async (name) => {
    const session = await ort.InferenceSession.create(await file2(name), one);
    progress(name);
    return session;
  }));
  return {
    // ten seconds of sound → for each of 589 moments the odds of: nobody, 1, 2, 3, 1+2, 1+3, 2+3
    async segment(sound) {
      const { logits } = await seg.run({ input_values: new ort.Tensor("float32", sound, [1, 1, sound.length]) });
      return logits.data;
    },
    // the picture of one voice, 80 numbers every 10 ms → 256 numbers that stand for the person
    async print(picture, rows) {
      const out = await spk.run({ input_features: new ort.Tensor("float32", picture, [1, rows, 80]) });
      return Object.values(out)[0].data;
    },
    // the picture of any sound, 64 bands every 10 ms → 527 kinds of sound, and laughter every 160 ms
    async sounds(picture, columns) {
      const out = await ced.run({ feats: new ort.Tensor("float32", picture, [1, 64, columns]) });
      return { kinds: out.prob.data, tokens: out.tokens?.data, laughter: out.laughter?.data };
    }
  };
}

// src/ears/worker.js
var who;
var noises;
var chain = Promise.resolve();
var waiting = [];
var base = "";
var file = async (name) => new Uint8Array(await (await fetch(`${base}models/${name}.onnx`)).arrayBuffer());
var work = {
  async open({ folder }) {
    base = folder;
    const ort = await import(
      /* @vite-ignore */
      `${base}vendor/ort.mjs`
    );
    ort.env.wasm.wasmPaths = { wasm: `${base}vendor/ort.wasm` };
    ort.env.wasm.numThreads = 1;
    ort.env.logLevel = "error";
    const models = await openModels(ort, file, (name) => postMessage({ loaded: name }));
    who = new Who(models);
    noises = new Noises(models);
    await who.add(new Float32Array(RATE2 * 0.4));
    await noises.add(new Float32Array(RATE2 * 0.4));
    who.reset();
    noises.reset();
    postMessage({ open: true });
  },
  // Sound that has piled up is heard in one go. Then the device can never fall far behind.
  async hear() {
    if (!waiting.length) return;
    const hops = waiting.splice(0), all = new Float32Array(hops.reduce((n, h) => n + h.length, 0));
    let at = 0;
    for (const h of hops) {
      all.set(h, at);
      at += h.length;
    }
    const began = performance.now(), heard = { ended: null, laugh: null, named: [] };
    let look;
    for (let i = 0; i < all.length; i += RATE2 * 2) {
      const piece = all.subarray(i, i + RATE2 * 2);
      look = await who.add(piece);
      const n = await noises.add(piece);
      heard.laugh = n.laugh;
      heard.ended ??= n.ended;
      heard.named.push(...n.named);
    }
    postMessage({ look, ...heard, took: performance.now() - began, of: all.length / RATE2 });
  },
  async said({ key, from, to }) {
    const { id, s, sure } = await who.said(from, to);
    postMessage({ key, answer: { id, s, sure } });
  },
  async teach({ key, id, from, to, wrong }) {
    postMessage({ key, answer: await who.teach(id, from, to, wrong) });
  },
  async forget({ id }) {
    if (id) who.forget(id);
    else {
      who.guests.clear();
      who.reset();
      noises.reset();
    }
  }
};
onmessage = ({ data }) => {
  if (data.do === "hear") waiting.push(data.hop);
  chain = chain.then(() => work[data.do](data)).catch((e) => postMessage({ failed: String(e?.message ?? e), of: data.do, key: data.key }));
};
