// Turns sound of any rate into 16,000 samples a second, piece by piece. Every new sample is a
// weighted mean of the old ones around it (a windowed sinc), so nothing above 7.3 kHz folds back.

const OUT = 16000, WIDE = 16, FINE = 128;

const table = (() => {
  const t = new Float32Array(WIDE * FINE + 2);
  for (let i = 0; i < t.length; i++) {
    const x = i / FINE, k = 0.915, s = x === 0 ? k : Math.sin(Math.PI * x * k) / (Math.PI * x);
    t[i] = x >= WIDE ? 0 : s * (0.5 + 0.5 * Math.cos((Math.PI * x) / WIDE));
  }
  return t;
})();

export class To16k {
  constructor(rate) { this.step = rate / OUT; this.old = new Float32Array(0); this.at = 0; this.reach = Math.ceil(WIDE * Math.max(1, this.step)); }

  // Gives back as many samples as can be worked out by now.
  add(piece) {
    const x = new Float32Array(this.old.length + piece.length);
    x.set(this.old); x.set(piece, this.old.length);
    const { step, reach } = this, squeeze = 1 / Math.max(1, step), n = Math.max(0, Math.floor((x.length - reach - 1 - this.at) / step)), out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = this.at + i * step, a = Math.max(0, Math.ceil(p - reach)), b = Math.min(x.length - 1, Math.floor(p + reach));
      let sum = 0;
      for (let k = a; k <= b; k++) { const d = Math.abs(k - p) * squeeze * FINE, j = d | 0; if (j < WIDE * FINE) sum += x[k] * (table[j] + (table[j + 1] - table[j]) * (d - j)); }
      out[i] = sum * squeeze;
    }
    const next = this.at + n * step, cut = Math.max(0, Math.floor(next) - reach);
    this.old = x.slice(cut); this.at = next - cut;
    return out;
  }
}
