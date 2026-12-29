// How often does the listener name the right person in real meetings?
//
//   node test/meetings.mjs <folder>        folder: m0.wav, m0.json, …
//
// Each wav is one meeting (16,000 samples a second, one channel), each json says who really spoke when:
// [[from, to, person], …]. We used the first twelve minutes of six meetings of the AMI corpus (CC BY 4.0) as
// packed in the data set diarizers-community/ami, test part. Every voice is learned from the first sentence of
// more than two seconds that its owner speaks alone. After that every sentence of at least 0.6 seconds counts in
// which nobody else speaks for more than a quarter of the time. A meeting counts if at least three voices were
// learned, because with one voice there is nothing to choose.
//
// ORT=<path of onnxruntime-node> makes it several times faster than the engine of the page.

import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Who } from '../src/ears/who.js';
import { openModels } from '../src/ears/models.js';

const folder = process.argv[2], docs = new URL('../docs/', import.meta.url), HOP = 16000;
const loaded = await import(process.env.ORT ? pathToFileURL(process.env.ORT).href : new URL('vendor/ort.mjs', docs).href), ort = loaded.default?.InferenceSession ? loaded.default : loaded;
if (process.env.ORT) { const { create } = ort.InferenceSession; ort.InferenceSession.create = (file) => create.call(ort.InferenceSession, file, { intraOpNumThreads: 1 }); }
const models = await openModels(ort, (name) => readFileSync(new URL(`models/${name}.onnx`, docs)));

function wav(file) {
  const b = readFileSync(file);
  for (let at = 12; ;) {
    const id = b.toString('latin1', at, at + 4), long = b.readUInt32LE(at + 4);
    if (id === 'data') return Float32Array.from({ length: long / 2 }, (_, i) => b.readInt16LE(at + 8 + i * 2) / 32768);
    at += 8 + long;
  }
}

let right = 0, all = 0, sure = 0, sureRight = 0;
for (let n = 0; existsSync(`${folder}/m${n}.wav`); n++) {
  if (process.argv[3] && !process.argv[3].split(',').includes(String(n))) continue;
  const sound = wav(`${folder}/m${n}.wav`), said = JSON.parse(readFileSync(`${folder}/m${n}.json`)).map(([from, to, who]) => ({ from, to, who })).filter((e) => e.to < sound.length / 16000 - 2);
  const talkedOver = (e) => said.reduce((sum, o) => (o === e || o.who === e.who ? sum : sum + Math.max(0, Math.min(e.to, o.to) - Math.max(e.from, o.from))), 0) / (e.to - e.from);
  const lesson = new Map(), who = new Who(models);
  for (const e of said) if (!lesson.has(e.who) && e.to - e.from > 2 && talkedOver(e) < 0.1) lesson.set(e.who, e);
  if (lesson.size < 3) { console.log(`meeting ${n}: only ${lesson.size} voice could be learned, left out`); continue; }
  let here = 0, good = 0;
  for (let i = 0; i + HOP <= sound.length; i += HOP) {
    await who.add(sound.slice(i, i + HOP));
    for (const e of said) {
      if (e.done || e.to + 0.3 >= who.time) continue;
      e.done = true;
      if (lesson.get(e.who) === e) { await who.teach(e.who, e.from, Math.min(e.to, e.from + 4)); continue; }
      if (e.to - e.from < 0.6 || !lesson.has(e.who) || who.guests.size < lesson.size) continue;
      const answer = await who.said(e.from, e.to);
      if (talkedOver(e) >= 0.25) continue;
      here++; if (answer.id === e.who) good++;
      if (answer.sure) { sure++; if (answer.id === e.who) sureRight++; }
    }
  }
  console.log(`meeting ${n}: ${good} of ${here}, ${lesson.size} voices`);
  right += good; all += here;
}
console.log(`all: ${right} of ${all}; when it was sure: ${sureRight} of ${sure}`);
