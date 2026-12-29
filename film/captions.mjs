// Captions for the film: who says what, and the sounds, because the words alone are on the cloth already.
//   node film/captions.mjs <folder>    writes never-mind.vtt (at the top of the picture, where they cover no plate) and never-mind.srt

import { readFileSync, writeFileSync } from 'node:fs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const { marks, score } = read('./score.json'), truth = read('../docs/dinner/truth.json'), { people } = read('../dinner/script.json');
const when = (what) => marks.find(([, name]) => name === what)[0];
const SOUNDS = {
  glass: ['[a spoon taps a glass]', 1.4], hum: ['[the glass hums]', 2.6],
  'piano-1': ['Tablet: I’ll take the piano.', 1.9], 'piano-2': ['Tablet: I’ve never heard a wrong note on it.', 2.6],
};

const cues = [
  { from: 0.9, to: 6, text: '♪ a slow waltz on an old piano, only the left hand ♪' },
  { from: 13.4, to: 22.6, text: '[no voices, only cutlery]' },
  { from: 22.9, to: 24.6, text: '[laughter, far away]' },
  { from: when('title') + 0.1, to: when('dinner') - 0.6, text: '♪ “Home! Sweet Home!”, a few notes wrong ♪' },
  { from: when('the pattern') + 0.7, to: when('shaken out') - 0.4, text: '♪ “Home! Sweet Home!” ♪' },
  { from: when('last') - 4, to: when('last') + 7, text: '♪ the tune comes to its end ♪' },
];
const talks = score.filter(([, name]) => !SOUNDS[name]);
for (const [at, name, start = 0, stop = 1e9] of score) {
  if (SOUNDS[name]) { cues.push({ from: at, to: at + SOUNDS[name][1], text: SOUNDS[name][0] }); continue; }
  const next = talks[talks.findIndex(([t]) => t === at) + 1]?.[0] ?? 1e9, end = Math.min(stop, start + next - at);     // a talk is over when the next one begins
  const laughs = new Map();
  for (const e of truth[name].events) {
    if (e.from < start || e.from >= end) continue;
    const from = at + e.from - start, to = at + Math.min(e.to, end) - start;
    if (e.text) cues.push({ from, to, text: `${people[e.who].card}: ${e.text.replaceAll('\'', '’')}` });
    else if (e.laugh) { const l = laughs.get(e.id) ?? { from, to, who: new Set() }; l.to = Math.max(l.to, to); l.who.add(e.laugh); laughs.set(e.id, l); }
  }
  for (const l of laughs.values()) cues.push({ from: l.from, to: Math.min(l.to, l.from + 2.6), text: l.who.size > 2 ? '[everybody laughs]' : `[${[...l.who].map((w) => people[w].card).join(' and ')} ${l.who.size > 1 ? 'laugh' : 'laughs'}]` });
}
cues.sort((a, b) => a.from - b.from);
for (let i = 0; i + 1 < cues.length; i++) {                                 // two that begin at almost the same time share one caption
  const [a, b] = [cues[i], cues[i + 1]];
  if (b.from - a.from < 0.9) { cues.splice(i, 2, { from: a.from, to: Math.max(a.to, b.to), text: `${a.text}\n${b.text}` }); }
}
cues.forEach((c, i) => { const next = cues[i + 1]?.from ?? 1e9; c.to = Math.min(Math.max(c.to + 0.35, c.from + 1.3), Math.max(next - 0.04, c.from + 0.5)); });

const clock = (s, dot) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${(s % 60).toFixed(3).padStart(6, '0')}`.replace('.', dot);
const folder = process.argv[2] ?? '.';
writeFileSync(`${folder}/never-mind.vtt`, `WEBVTT\n\n${cues.map((c) => `${clock(c.from, '.')} --> ${clock(c.to, '.')} line:4% align:center\n${c.text}\n`).join('\n')}`);
writeFileSync(`${folder}/never-mind.srt`, cues.map((c, i) => `${i + 1}\n${clock(c.from, ',')} --> ${clock(c.to, ',')}\n${c.text}\n`).join('\n'));
console.log(cues.length, 'captions');
