// The listener, in a thread of its own so that the light over the table never stutters.
// Messages come in and are answered in the order they came, so a question about a sentence is
// always asked after the sentence was heard.

import { Who, RATE } from './who.js';
import { Noises } from './noises.js';
import { openModels } from './models.js';

let who, noises, chain = Promise.resolve(), waiting = [], base = '';

const file = async (name) => new Uint8Array(await (await fetch(`${base}models/${name}.onnx`)).arrayBuffer());

const work = {
  async open({ folder }) {
    base = folder;
    const ort = await import(/* @vite-ignore */ `${base}vendor/ort.mjs`);
    ort.env.wasm.wasmPaths = { wasm: `${base}vendor/ort.wasm` };
    ort.env.wasm.numThreads = 1;
    ort.env.logLevel = 'error';
    const models = await openModels(ort, file, (name) => postMessage({ loaded: name }));
    who = new Who(models);
    noises = new Noises(models);
    await who.add(new Float32Array(RATE * 0.4));                         // the first look is the slow one: get it over with
    await noises.add(new Float32Array(RATE * 0.4));
    who.reset(); noises.reset();
    postMessage({ open: true });
  },
  // Sound that has piled up is heard in one go. Then the device can never fall far behind.
  async hear() {
    if (!waiting.length) return;
    const hops = waiting.splice(0), all = new Float32Array(hops.reduce((n, h) => n + h.length, 0));
    let at = 0;
    for (const h of hops) { all.set(h, at); at += h.length; }
    const began = performance.now(), heard = { ended: null, laugh: null, named: [] };
    let look;
    for (let i = 0; i < all.length; i += RATE * 2) {
      const piece = all.subarray(i, i + RATE * 2);
      look = await who.add(piece);
      const n = await noises.add(piece);
      heard.laugh = n.laugh; heard.ended ??= n.ended; heard.named.push(...n.named);
    }
    postMessage({ look, ...heard, took: performance.now() - began, of: all.length / RATE });
  },
  async said({ key, from, to }) { const { id, s, sure } = await who.said(from, to); postMessage({ key, answer: { id, s, sure } }); },
  async teach({ key, id, from, to, wrong }) { postMessage({ key, answer: await who.teach(id, from, to, wrong) }); },
  async forget({ id }) { if (id) who.forget(id); else { who.guests.clear(); who.reset(); noises.reset(); } },
};

onmessage = ({ data }) => {
  if (data.do === 'hear') waiting.push(data.hop);
  chain = chain.then(() => work[data.do](data)).catch((e) => postMessage({ failed: String(e?.message ?? e), of: data.do, key: data.key }));
};
