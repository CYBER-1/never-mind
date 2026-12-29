// Moves the page on by hand. `Dinner` opens it, plays the practice dinner on a clock of its own and
// can stop at any moment for a picture. What the listener hears is recorded once, live, and then
// replayed, so that every picture shows what the page really found in the sound.
//
//   node tools/steps.mjs record heard.json
//   node tools/steps.mjs look heard.json 1180x820[@2] out/ 0,8,22.5,…   [door,…]

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT).href);

export class Dinner {
  constructor(heard, choices = [{ at: 85.4, pick: 0 }, { at: 0, pick: 0 }, { at: 1e9, pick: 0 }]) { this.heard = heard; this.choices = choices; }

  async open({ width, height, dot = 1, url = process.env.URL }) {
    this.browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    this.page = await (await this.browser.newContext({ viewport: { width, height }, deviceScaleFactor: dot })).newPage();
    this.page.on('pageerror', (e) => console.log('ERROR', String(e.stack).slice(0, 900)));
    this.page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('·', m.text().slice(0, 400)); });
    await this.page.goto(`${url}?film`);
    await this.page.waitForFunction(() => document.body.dataset.ready);
    await this.page.evaluate((heard) => {
      const app = window.nevermind;
      app.filmed = 0; app.score = []; app.blind = true; window.steps = { heard: heard ?? { looks: [], asked: [] }, live: !heard, started: null, notes: [] };
      if (heard) {
        let k = 0;
        app.listener = { ready: Promise.resolve(), hear() { const d = app.began !== undefined && heard.looks[Math.round(app.practice.fed / 4800) - 1]; if (d) app.look(d); }, said: async () => heard.asked[k++], teach: async () => heard.asked[k++], forget() {}, late: 0 };
      }
      const flush = () => new Promise((go) => { const c = new MessageChannel(); c.port1.onmessage = go; c.port2.postMessage(0); });
      steps.on = async (dt, draw) => {
        app.filmed += dt; app.blind = !draw;
        app.frame(dt);
        if (steps.live && app.listener) await app.listener.ask('said', { from: 0, to: 0 });
        await flush(); await flush();
      };
    }, this.heard);
  }

  // The start: `lead` seconds of the door, then somebody sits down.
  async start(lead = 3) {
    await this.go(lead, 0.1);
    await this.page.evaluate(() => { window.nevermind.sit(); });
    if (!this.heard) await this.page.evaluate(() => {
      const { listener, look } = window.nevermind, app = window.nevermind;
      void look;
      const ask = listener.ask.bind(listener);
      listener.ask = async (what, more) => { const a = await ask(what, more); if (!(what === 'said' && more.from === 0 && more.to === 0)) steps.heard.asked.push(a); return a; };
      const on = listener.worker.onmessage;
      listener.worker.onmessage = (e) => { if (e.data.look) steps.heard.looks.push(e.data); on(e); };
      void app;
    });
    await this.page.waitForFunction(() => window.nevermind.practice?.extra && (!steps.live || steps.open), null, { timeout: 1000 }).catch(() => {});
    if (!this.heard) await this.page.evaluate(() => window.nevermind.listener.ready);
    for (let i = 0; i < 600 && !(await this.page.evaluate(() => window.nevermind.practice?.extra)); i++) await this.page.waitForTimeout(50);
    while ((await this.now()) === null) await this.go(0.1, 0.1);
  }

  now() { return this.page.evaluate(() => (window.nevermind.began === undefined ? null : window.nevermind.now)); }

  // Moves on by so many seconds; picks an answer when one is asked for.
  async go(seconds, dt = 0.05, draw = false) {
    let left = seconds;
    while (left > 1e-6) {
      const part = Math.min(left, 20 * dt), asked = await this.page.evaluate(async ([part, dt, draw]) => {
        for (let d = part; d > 1e-6; d -= dt) { await steps.on(Math.min(dt, d), draw); if (document.querySelector('#note:not([hidden]) #choices button')) return d - dt; }
        return null;
      }, [part, dt, draw]);
      left -= part - (asked ?? 0);
      if (asked !== null) await this.choose();
    }
  }

  // A second after the choice lies there, or at the time given, the first answer is picked.
  async choose() {
    const c = this.choices[this.picked ?? 0], at = await this.now();
    this.asked ??= at;
    if (c && at >= Math.max(c.at, this.asked + 1.6)) { await this.page.evaluate((i) => document.querySelectorAll('#choices button')[i].click(), c.pick); this.picked = (this.picked ?? 0) + 1; this.asked = undefined; }
  }

  async picture(path, type = 'jpeg') { await this.page.evaluate(() => { const a = window.nevermind; a.blind = false; a.dirty = 1; a.frame(0.0001); }); await this.page.screenshot({ path, type, ...(type === 'jpeg' ? { quality: 88 } : {}) }); }

  close() { return this.browser.close(); }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [, , what, file, size, out, times] = process.argv;
  const heard = what === 'record' ? null : JSON.parse(readFileSync(file));
  const [wh, dot = 1] = (size ?? '900x600').split('@'), [width, height] = wh.split('x').map(Number), d = new Dinner(heard);
  await d.open({ width, height, dot: +dot });
  const list = (times ?? '').split(',').filter(Boolean);
  if (list[0] === 'door') { await d.go(4, 0.1); await d.picture(`${out}door.jpg`); list.shift(); }
  if (what === 'record' || list.length) await d.start(0.5);
  if (what === 'record') {
    for (let k = 0; (await d.now()) !== null && k < 200 && !(await d.page.evaluate(() => window.nevermind.mood === 'pattern')); k++) await d.go(1, 0.1);
    const all = await d.page.evaluate(() => ({ heard: steps.heard, lines: window.nevermind.table.lines.map((l) => `${l.from.toFixed(1)} ${l.who}: ${l.text}${l.laugh ? ' [laugh]' : ''}`), score: window.nevermind.score, now: window.nevermind.now }));
    writeFileSync(file, JSON.stringify(all.heard));
    console.log(all.lines.join('\n')); console.log(JSON.stringify(all.score)); console.log(all.now, all.heard.looks.length, all.heard.asked.length);
  } else for (const t of list.map(Number)) {
    const now = await d.now();
    if (t - now > 1.3) await d.go(t - now - 1.2, 0.05);
    await d.go(t - (await d.now()), 0.05);
    await d.picture(`${out}${t}.jpg`);
  }
  await d.close();
}
void existsSync;
