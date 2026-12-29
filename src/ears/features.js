// What the two small models want to see of the sound: pictures of it, made the way
// their makers made them in training. Everything works on 16,000 samples a second.

export const RATE = 16000;
const HOP = 160;      // 10 ms
const WINDOW = 400;   // 25 ms
const SIZE = 512;

// One radix-2 transform of 512 real samples; fills `power` with 257 values.
const COS = new Float32Array(SIZE / 2), SIN = new Float32Array(SIZE / 2), FLIP = new Uint16Array(SIZE);
for (let i = 0; i < SIZE / 2; i++) {
  COS[i] = Math.cos(-2 * Math.PI * i / SIZE);
  SIN[i] = Math.sin(-2 * Math.PI * i / SIZE);
}
for (let i = 0; i < SIZE; i++) {
  let r = 0;
  for (let b = 0; b < 9; b++) r |= ((i >> b) & 1) << (8 - b);
  FLIP[i] = r;
}
const re = new Float32Array(SIZE), im = new Float32Array(SIZE);

function spectrum(frame, power) {
  for (let i = 0; i < SIZE; i++) { re[FLIP[i]] = frame[i]; im[i] = 0; }
  for (let half = 1, step = SIZE / 2; half < SIZE; half *= 2, step /= 2) {
    for (let k = 0; k < half; k++) {
      const c = COS[k * step], s = SIN[k * step];
      for (let a = k; a < SIZE; a += half * 2) {
        const b = a + half;
        const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y;
        re[a] += x; im[a] += y;
      }
    }
  }
  for (let i = 0; i <= SIZE / 2; i++) power[i] = re[i] * re[i] + im[i] * im[i];
}

// Triangles on the mel scale, kept as start, length and weights.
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
const mel = (f) => 1127 * Math.log(1 + f / 700);

const VOICE_BANDS = triangles(80, 20, 8000);
const HAMMING = Float32Array.from({ length: WINDOW }, (_, i) => 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (WINDOW - 1)));

const frame = new Float32Array(SIZE), power = new Float32Array(SIZE / 2 + 1);

export const voiceFrames = (samples) => samples < WINDOW ? 0 : 1 + Math.floor((samples - WINDOW) / HOP);

// Kaldi's filter banks, as WeSpeaker was trained on: 80 numbers for every 10 ms.
// `wav` is between -1 and 1. The mean of each band is taken away by the caller,
// who knows which frames belong to the voice.
export function voicePicture(wav) {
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
      out[t * 80 + b] = Math.log(Math.max(e, 1.1920929e-7));
    }
  }
  return { n, data: out };
}

// CED's picture: 64 bands from 0 to 8,000 Hz in decibels, windows of 32 ms every 10 ms,
// as torchaudio draws it. The triangles are straight in hertz here, not in mel.
function hertzTriangles(bands, low, high) {
  const back = (m) => 700 * (Math.exp(m / 1127) - 1), lo = mel(low), hi = mel(high), list = [];
  const edge = Array.from({ length: bands + 2 }, (_, i) => back(lo + (hi - lo) * i / (bands + 1)));
  for (let b = 0; b < bands; b++) {
    const w = [];
    let from = -1;
    for (let i = 0; i <= SIZE / 2; i++) {
      const f = i * RATE / SIZE, v = Math.min((f - edge[b]) / (edge[b + 1] - edge[b]), (edge[b + 2] - f) / (edge[b + 2] - edge[b + 1]));
      if (v > 0) { if (from < 0) from = i; w.push(v); } else if (from >= 0) break;
    }
    list.push({ from: Math.max(from, 0), w: Float32Array.from(w) });
  }
  return list;
}
const SOUND_BANDS = hertzTriangles(64, 0, 8000);
const HANN = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE));

// `frames` columns whose centres lie 10 ms apart, the first at sample `start`.
// What lies outside the recording is mirrored at its ends.
export function soundPicture(wav, start, frames, out = new Float32Array(64 * frames)) {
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
