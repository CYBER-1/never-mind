// Draws the film from the page, picture by picture.
//
//   node film/shoot.mjs record                          listens to the film's own order of sounds, writes film/heard.json
//   node film/shoot.mjs score                           says when what is heard, for film/sound.py, writes film/score.json
//   node film/shoot.mjs still <out prefix> 3,12.5,…     single pictures
//   node film/shoot.mjs frames <folder> <from> <to>     pictures from … to (without) …
//
// PLAYWRIGHT, CHROME: where they are. URL: the page film/index.html. SIZE: dots for each CSS dot (1 = 1920 x 1080).
// FPS: pictures a second (60).

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT).href);
const [, , what, a, b, c] = process.argv, here = new URL('.', import.meta.url).pathname, FPS = +(process.env.FPS ?? 60), dot = +(process.env.SIZE ?? 1);
const heard = what === 'record' ? null : JSON.parse(readFileSync(`${here}heard.json`));
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dot })).newPage();
page.on('pageerror', (e) => console.log('ERROR', String(e.stack).slice(0, 900)));
page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('·', m.text().slice(0, 500)); });
await page.goto(process.env.URL);
await page.waitForFunction(() => document.body.dataset.ready);
await page.evaluate((heard) => film.open(heard), heard);
await page.evaluate((fps) => {
  const flush = () => new Promise((go) => { const c = new MessageChannel(); c.port1.onmessage = go; c.port2.postMessage(0); });
  window.k = 0;                                                     // the picture the film stands at
  window.to = async (n, draw) => {
    while (k < n) {
      k++;
      film.step(k / fps - film.time, draw && k === n);
      if (film.listener) await film.listener.ask('said', { from: 0, to: 0 });
      await flush(); await flush();
      if (film.broken) throw new Error(film.broken);
    }
  };
}, FPS);
const save = async (path) => { writeFileSync(`${path}.half`, await page.screenshot({ type: 'jpeg', quality: 94, timeout: 0 })); renameSync(`${path}.half`, path); };

if (what === 'record' || what === 'score') {
  const end = await page.evaluate(() => film.end);
  for (let s = 10; s <= end; s += 10) await page.evaluate((n) => to(n, false), Math.round(s * FPS));
  const all = await page.evaluate(() => ({ heard: film.heard, marks: film.marks, score: film.app.score, ticks: film.ticks, lines: film.said }));
  if (what === 'record') writeFileSync(`${here}heard.json`, JSON.stringify(all.heard));
  writeFileSync(`${here}score.json`, JSON.stringify({ marks: all.marks, score: all.score, ticks: all.ticks }));
  console.log(all.marks.map((m) => m.join('  ')).join('\n')); console.log(all.lines.join('\n')); console.log(JSON.stringify(all.score));
} else if (what === 'still') {
  for (const t of b.split(',').map(Number)) { await page.evaluate((n) => to(n, true), Math.round(t * FPS)); await save(`${a}${t}.jpg`); }
} else {
  const start = Date.now(); let n = 0;
  for (let i = +b; i < +c; i++) {
    const path = `${a}/${String(i).padStart(5, '0')}.jpg`;
    if (existsSync(path)) continue;
    await page.evaluate((i) => to(i + 1, true), i); await save(path); n++;
  }
  console.log(n, 'pictures,', ((Date.now() - start) / 1000 / Math.max(1, n)).toFixed(2), 's each');
}
await browser.close();
