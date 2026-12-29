// Keeps the words on the cloth in order. The newest sentence is large and lies in front of the
// person who says it. When somebody else speaks, it shrinks, dims and stays where it was, unless
// the new one needs the place.

import { Saying, nameTag, breakLines, measure, fontOf } from './words.js';
import { taken, nameAt, wish, findPlace, PLATE, SEAT } from './layout.js';

export const THREADS = ['#f4a487', '#f7e9cb', '#a0dfc2', '#f4c65c', '#abd2f8', '#f4abc9', '#cdd971', '#d9b8f2'];
const LINEN = '#f4f1ea', GREY = '#c3cbe0', GOLD = [0.96, 0.78, 0.36];
const STAY = 30, SMALL = 0.68, RANK = [1, 0.8, 0.64, 0.52, 0.42, 0.34];

const HALF = [0.7, 0.72, 0.78];                      // the thread of a sentence whose voice was not clear
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const meet = (a, b) => a.x < b.x + b.w + 8 && a.x + a.w + 8 > b.x && a.y < b.y + b.h + 5 && a.y + a.h + 5 > b.y;

const wideOf = (text, s) => { const key = `${text}|${s.size}`; if (wideOf.key !== key) { const f = fontOf(s.face, s.size); wideOf.key = key; wideOf.wide = Math.max(...breakLines(text.split(' ').map((t) => ({ text: t })), f, measure(f, ' '), s.most).map((x) => x.at(-1).x + x.at(-1).wide)); } return wideOf.wide; };

export class Field {
  constructor() { this.blocks = new Map(); this.tags = []; this.keep = []; }

  // people: [{ id, name, colour }] clockwise from the guest's left
  lay(l, dot, people) {
    Object.assign(this, { l, dot });
    this.circles = taken(l);
    this.people = new Map(people.map((p, i) => [p.id, { ...p, seat: l.seats[i], colour: rgb(p.colour) }]));
    this.tags = people.map((p, i) => {
      const at = nameAt(l, l.seats[i]), tag = nameTag(p.name, l.size * (l.phone ? 1.0 : 1.12), dot), x = at.side === 'left' ? at.x : at.side === 'right' ? at.x - tag.wide : at.x - tag.wide / 2;
      return { id: p.id, tag, x, y: at.y - tag.high / 2, w: tag.wide, h: tag.high, lit: 0 };
    });
    this.blocks.clear();
  }

  place(who) {
    const p = this.people.get(who), { l } = this;
    if (p) return p.seat;
    if (who === 'me') return { edge: 'guest', x: l.guest.x, y: l.guest.y };
    return { edge: 'nobody', x: 0, y: -l.H / 2 };
  }

  colour(who) { return this.people.get(who)?.colour ?? rgb(who === 'me' ? LINEN : GREY); }

  wish(b) {
    const { l } = this, seat = this.place(b.who);
    if (seat.edge === 'guest') return [l.width / 2 - b.w / 2, l.middle[1] + (l.guest.y - PLATE) * l.scale - b.h - l.size * 0.7];
    if (seat.edge === 'nobody') return [l.width / 2 - b.w / 2, l.height * 0.4];
    return wish(l, seat, b.w, Math.max(b.h, l.size * 2.4));
  }

  // Something new lies on the cloth: words under it move over.
  clear() { for (const b of this.blocks.values()) if (!b.gone && this.keep.some((k) => meet(this.box(b), k))) { const k = this.box(b), at = findPlace(this.l, [b.tx, b.ty], k.w, k.h, this.circles, [...this.tags, ...this.keep], { limit: this.l.size * 9 }); if (at) { b.tx = at.x; b.ty = at.y; this.push(b); } else b.gone = true; } }

  box(b) { return { x: b.tx, y: b.ty, w: b.w * b.tk, h: b.h * b.tk }; }

  // The newest words take the best place. Older ones move over, or go.
  settle(b) {
    const { l, circles } = this, rest = [...this.blocks.values()].filter((o) => o !== b && !o.gone), want = this.wish(b);
    const at = findPlace(l, want, b.w, b.h, circles, [...this.tags, ...this.keep, ...rest.map((o) => this.box(o))], { limit: l.size * 4 })
      ?? findPlace(l, want, b.w, b.h, circles, [...this.tags, ...this.keep]) ?? { x: Math.max(10, Math.min(l.width - b.w - 10, want[0])), y: Math.max(10, want[1]) };
    b.tx = at.x; b.ty = at.y;
    if (b.x === undefined) { b.x = b.tx; b.y = b.ty; }
    this.push(b);
  }

  push(b) {
    const mine = this.box(b);
    for (const o of this.blocks.values()) {
      if (o === b || o.gone || !meet(mine, this.box(o))) continue;
      const others = [...this.blocks.values()].filter((x) => x !== o && !x.gone).map((x) => this.box(x)), k = this.box(o);
      const at = findPlace(this.l, [o.tx, o.ty], k.w, k.h, this.circles, [...this.tags, ...this.keep, ...others], { limit: this.l.size * 7 });
      if (at) { o.tx = at.x; o.ty = at.y; } else o.gone = true;
    }
  }

  sync(table, now, dt) {
    const { l, dot } = this;
    const said = table.lines.filter((x) => (x.who !== null || now - x.from > 0.9) && x.words.length && now - Math.max(x.to, x.words.at(-1).at) < STAY).slice(-6);
    const talk = said.filter((x) => x.who !== 'sound'), newest = talk.at(-1), before = talk.at(-2);
    const large = new Set([newest?.id]);
    if (before && !before.final && newest && newest.from < before.to + 0.3) large.add(before.id);
    let moving = false;

    for (const line of said) {
      let b = this.blocks.get(line.id);
      if (!b) {
        b = { id: line.id, saying: new Saying(l.size, Math.max(l.column, 0), dot), born: now, tk: 1, k: 1, a: 0, who: undefined, w: 0, h: 0, rows: 0 };
        if (line.who === 'sound') b.tk = b.k = SMALL;
        b.saying.blank = line.blank;
        this.blocks.set(line.id, b);
      }
      b.line = line;
      b.saying.set(line.words.map((w) => ({ text: w.text, at: w.at * 1000 })));
      if (b.saying.draw(now * 1000)) moving = true;
      // The place is wide enough for the whole sentence from the start, so that no word ever moves.
      const rows = b.saying.lines.length, room = Math.max(b.w, b.saying.wide, line.final ? 0 : line.whole ? b.saying.most > 1 ? wideOf(line.whole, b.saying) : 0 : l.column);
      const other = b.who !== line.who, taller = rows > b.rows;
      b.w = line.final && other ? b.saying.wide : room; b.h = b.saying.high; b.rows = rows;
      if (other) { b.who = line.who; b.tint = this.colour(line.who); b.tk = large.has(line.id) ? 1 : SMALL; this.settle(b); if (b.shown) b.born = now; } else if (taller) { if (this.free(b)) this.push(b); else this.settle(b); }
      b.shown = true;
      const big = large.has(line.id), tk = big && line.who !== 'sound' ? 1 : SMALL;
      if (tk !== b.tk) {                                     // it shrinks towards the one who said it
        const seat = this.place(b.who), old = this.box(b);
        b.w = b.saying.wide; b.tk = tk;
        if (seat.edge === 'right') b.tx = old.x + old.w - b.w * tk; else if (seat.edge !== 'left') b.tx = old.x + (old.w - b.w * tk) / 2;
      }
    }

    const rank = talk.length;
    for (const [id, b] of this.blocks) {
      const i = talk.findIndex((x) => x.id === id), alive = i >= 0 || said.some((x) => x.id === id);
      const age = now - Math.max(b.line.to, b.line.words.at(-1)?.at ?? 0);
      let ta = !alive || b.gone ? 0 : i < 0 ? 0.7 : RANK[rank - 1 - i] ?? 0.3;
      if (age > 12) ta *= Math.max(0, 1 - (age - 12) / (STAY - 12) * 0.75);
      if (b.line.laugh && ta) ta = Math.max(ta, 0.7);
      const f = 1 - Math.exp(-dt * 7);
      b.x += (b.tx - b.x) * f; b.y += (b.ty - b.y) * f; b.k += (b.tk - b.k) * f; b.a += (ta - b.a) * (1 - Math.exp(-dt * (ta > b.a ? 14 : 4)));
      if (Math.abs(b.tx - b.x) + Math.abs(b.ty - b.y) > 0.2 || Math.abs(ta - b.a) > 0.01 || now - b.born < 0.6) moving = true;
      if (b.a < 0.01 && (!alive || b.gone) && now - b.born > 1) { if (!alive) this.blocks.delete(id); }
    }
    for (const t of this.tags) { const to = table.lamp === t.id || this.asks === t.id ? 1 : 0; if (Math.abs(to - t.lit) > 0.01) moving = true; t.lit += (to - t.lit) * (1 - Math.exp(-dt * 8)); }
    return moving;
  }

  free(b) { const k = this.box(b); return k.y + k.h < this.l.height - 8 && ![...this.keep, ...this.tags].some((o) => meet(k, o)) && !this.circles.some((c) => { const dx = c.at[0] - Math.max(k.x, Math.min(c.at[0], k.x + k.w)), dy = c.at[1] - Math.max(k.y, Math.min(c.at[1], k.y + k.h)); return dx * dx + dy * dy < c.r * c.r; }); }

  // The middle of what somebody is saying now, for the lamp. In cm.
  focus(who) {
    const b = [...this.blocks.values()].findLast((x) => x.who === who && x.tk === 1 && !x.gone);
    if (!b) return null;
    const { l } = this;
    return [(b.tx + Math.min(b.w, b.saying.wide) / 2 - l.middle[0]) / l.scale, (b.ty + b.h / 2 - l.middle[1]) / l.scale];
  }

  // What the stage draws: words, and stitches from a name to its words
  scene(now) {
    const { l } = this, words = [], sewn = [];
    for (const t of this.tags) words.push({ block: t.tag, x: t.x + t.tag.outer[0] / 2 - t.tag.pad, y: t.y + t.tag.outer[1] / 2 - t.tag.pad, w: t.tag.outer[0], h: t.tag.outer[1], colour: this.colour(t.id), there: (0.66 + 0.34 * t.lit) * (this.named ?? 1) });
    for (const b of this.blocks.values()) {
      if (b.a < 0.01) continue;
      const { saying: s, k } = b, tint = b.line.sure === false ? b.tint.map((c, i) => c * 0.42 + HALF[i] * 0.58) : b.tint;
      words.push({ block: s, x: b.x + (s.outer[0] / 2 - s.pad) * k, y: b.y + (s.outer[1] / 2 - s.pad) * k, w: s.outer[0] * k, h: s.outer[1] * k, colour: tint, there: b.a });
      if (b.line.laugh) this.sew(sewn, [[b.x, b.y + b.h * k + 3], [b.x + s.wide * k, b.y + b.h * k + 3]], GOLD, b.a, 1);
      const seat = b.tk === 1 && this.people.get(b.who)?.seat;
      if (!seat) continue;
      const tag = this.tags.find((t) => t.id === b.who), r = (SEAT + 0.9) * l.scale, [sx, sy] = [l.middle[0] + seat.x * l.scale, l.middle[1] + seat.y * l.scale];
      const from = seat.edge === 'top' ? [tag.x + tag.w / 2, tag.y + tag.h * 0.98] : [sx + (seat.edge === 'left' ? r : -r), sy];
      const wide = Math.max(1, Math.min(b.w, s.wide)), to = [Math.max(b.x - 8, Math.min(from[0], b.x + wide + 8)), Math.max(b.y - 4, Math.min(from[1], b.y + b.h + 2))];
      if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 26) continue;
      const low = Math.min(from[1], to[1]), high = Math.max(from[1], to[1]), near = Math.min(from[0], to[0]), far = Math.max(from[0], to[0]);
      if ([...this.blocks.values()].some((o) => o !== b && o.a > 0.05 && meet({ x: near, y: low, w: far - near, h: high - low }, this.box(o)))) continue;       // it would run through other words
      const mid = seat.edge === 'top' ? [from[0], (from[1] + to[1]) / 2 + 6] : [(from[0] + to[0]) / 2, from[1]], path = [];
      for (let i = 0; i <= 24; i++) { const t = i / 24, u = 1 - t; path.push([u * u * from[0] + 2 * u * t * mid[0] + t * t * to[0], u * u * from[1] + 2 * u * t * mid[1] + t * t * to[1]]); }
      this.sew(sewn, path, b.tint, b.a * 0.85, Math.min(1, (now - b.born) / 0.4));
    }
    return { words, stitches: new Float32Array(sewn) };
  }

  // A running stitch along a path: 9 px of thread, 6 px under the cloth
  sew(out, path, colour, strength, part) {
    const long = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1])), all = long.reduce((a, b) => a + b, 0) * part;
    const at = (d) => { for (let i = 0; i < long.length; i++) { if (d <= long[i] || i === long.length - 1) { const t = Math.min(1, d / (long[i] || 1)); return [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t]; } d -= long[i]; } return path[0]; };
    for (let d = 2; d + 4 < all; d += 15) out.push(...at(d), ...at(Math.min(all, d + 9)), ...colour, strength);
  }
}

// After dinner: every word of the evening as one stitch, row under row, in the thread of the one who said it.
export function sampler(lines, field, l, wide, high, unit = 8.4) {
  const stitches = [], list = lines.filter((x) => x.who !== 'sound').flatMap((x) => [...x.words.map((w) => ({ n: w.text.length, c: field.colour(x.who) })), { gap: true, laugh: x.laugh }]);
  const lay = (go) => { let x = 0, y = 0; for (const w of list) { const long = w.gap ? unit * (w.laugh ? 1.1 : 0.6) : w.n * unit * 0.55 + 3; if (x + long > wide) { x = 0; y += unit * 1.7; } if (go) go(w, x, y, long); x += long + unit * 0.75; } return y; };
  while (lay() > high && unit > 2.5) unit *= 0.95;
  const r = unit * 0.36, tall = lay(), x0 = l.width / 2 - wide / 2, y0 = -tall / 2;
  lay((w, x, y, long) => {
    if (w.gap && !w.laugh) return;
    if (w.laugh) for (const a of [-r, r]) stitches.push(x0 + x + r + 1 - a, y0 + y - r, x0 + x + r + 1 + a, y0 + y + r, ...GOLD, 1);
    else stitches.push(x0 + x, y0 + y, x0 + x + long, y0 + y, ...w.c, 0.95);
  });
  return { stitches, tall };
}
