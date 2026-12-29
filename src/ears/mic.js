// Runs on the audio thread: collects the microphone and hands it over 0.3 s at a time.

import { To16k } from './rate.js';

const HOP = 4800;

registerProcessor('table-mic', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.rate = new To16k(sampleRate); this.hop = new Float32Array(HOP); this.n = 0;
  }

  process([input]) {
    if (!input.length) return true;
    let mono = input[0];
    if (input.length > 1) { mono = new Float32Array(input[0].length); for (const c of input) for (let i = 0; i < c.length; i++) mono[i] += c[i] / input.length; }
    for (const s of this.rate.add(mono)) {
      this.hop[this.n++] = s;
      if (this.n === HOP) { this.port.postMessage(this.hop, [this.hop.buffer]); this.hop = new Float32Array(HOP); this.n = 0; }
    }
    return true;
  }
});
