// The print on the plates: one colour, cobalt, laid under the glaze like the French "talking
// plates" of the nineteenth century, which had a riddle or a joke printed in the middle.
// This file only draws the border. The words come later, at the table.
//
//   node table/print.mjs <folder>      writes talking.svg and plain.svg

import { writeFileSync } from 'node:fs';

const out = process.argv[2] ?? 'made', TAU = Math.PI * 2;
let seed = 7;
const random = (a = 1, b = 0) => { seed = (seed * 16807) % 2147483647; return b + (a - b) * (seed / 2147483647); };
const at = (r, t) => [500 + r * Math.sin(t), 500 - r * Math.cos(t)];       // t = 0 is up, clockwise
const n = (v) => v.toFixed(2);
const path = (points, close = false) => 'M' + points.map((p) => p.map(n).join(' ')).join('L') + (close ? 'Z' : '');
const line = (points, w, o = 1) => `<path d="${path(points)}" stroke-width="${w}" opacity="${o}"/>`;
const solid = (points, o = 1) => `<path d="${path(points, true)}" fill="#0c2a86" stroke="none" opacity="${o}"/>`;
const ring = (r, w, o = 1) => `<circle cx="500" cy="500" r="${r}" stroke-width="${w}" opacity="${o}"/>`;

// A leaf from its foot, in a direction, hatched on its dark side like an engraving.
function leaf(x, y, turn, long, wide, dark = 0.9) {
  const p = (u, v) => [x + Math.sin(turn) * u * long + Math.cos(turn) * v * wide, y - Math.cos(turn) * u * long + Math.sin(turn) * v * wide];
  const side = (s) => Array.from({ length: 13 }, (_, i) => { const u = i / 12; return p(u, s * Math.sin(Math.PI * Math.pow(u, 0.8)) * (1 - 0.15 * u)); });
  let s = `<path d="${path([...side(1), ...side(-1).reverse()], true)}" fill="#fff" stroke-width="1.5"/>` + line([p(0, 0), p(0.96, 0)], 1.3);
  for (let i = 1; i < 11; i++) {
    const u = i / 11.5, e = Math.sin(Math.PI * Math.pow(Math.min(1, u + 0.07), 0.8)) * 0.93;
    s += line([p(u, 0.04), p(Math.min(0.99, u + 0.09), e)], 1.35, dark) + (i % 2 ? line([p(u, -0.04), p(u + 0.05, -e * 0.55)], 0.9, 0.75) : '');
  }
  return s;
}

function flower(x, y, r, petals, turn = 0) {
  let s = '';
  for (let k = 0; k < petals; k++) {
    const a = turn + (k / petals) * TAU, c = [x + Math.sin(a) * r * 0.62, y - Math.cos(a) * r * 0.62], w = r * 0.5;
    const edge = Array.from({ length: 25 }, (_, i) => {
      const t = (i / 24) * TAU, bump = 1 + 0.07 * Math.cos(t * 5);
      return [c[0] + Math.sin(a + t) * w * bump * (0.86 + 0.14 * Math.cos(t)), c[1] - Math.cos(a + t) * w * bump];
    });
    s += `<path d="${path(edge, true)}" fill="#fff" stroke-width="1.5"/>`;
    for (let i = -3; i <= 3; i++) s += line([[x + Math.sin(a + i * 0.09) * r * 0.3, y - Math.cos(a + i * 0.09) * r * 0.3], [x + Math.sin(a + i * 0.115) * r * (0.78 - Math.abs(i) * 0.06), y - Math.cos(a + i * 0.115) * r * (0.78 - Math.abs(i) * 0.06)]], 1.05, 0.85);
  }
  s += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 0.27)}" fill="#fff" stroke-width="1.5"/>`;
  for (let i = 0; i < 12; i++) { const a = random(TAU), q = r * 0.2 * Math.sqrt(random()); s += `<circle cx="${n(x + q * Math.cos(a))}" cy="${n(y + q * Math.sin(a))}" r="1.5" fill="#0c2a86" stroke="none"/>`; }
  return s;
}

const berry = (x, y, r) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="#0c2a86" stroke="none"/><circle cx="${n(x - r * 0.32)}" cy="${n(y - r * 0.34)}" r="${n(r * 0.3)}" fill="#fff" stroke="none"/>`;

// The garland runs round the rim and leaves a gap at the top for a ribbon.
function garland(gap) {
  const from = gap, to = TAU - gap, turns = 9, mid = 424, swing = 24;
  const r = (t) => mid + swing * Math.sin(((t - from) / (to - from)) * TAU * turns), stem = [];
  for (let i = 0; i <= 900; i++) { const t = from + ((to - from) * i) / 900; stem.push(at(r(t), t)); }
  let back = line(stem, 3.1) + line(stem.map(([x, y]) => [x + 1.6, y + 1.2]), 0.9, 0.6), front = '';
  for (let k = 0; k < turns * 2; k++) {
    const crest = from + ((to - from) * (k + 0.5)) / (turns * 2), outside = k % 2 === 0, s = outside ? 1 : -1, [x, y] = at(r(crest) - s * 6, crest);
    // a flower in every bend, leaves where the stem crosses the middle
    front += flower(...at(mid - s * 13, crest), k % 4 === 0 ? 27 : k % 4 === 2 ? 24 : 20, k % 4 === 2 ? 6 : 5, random(6));
    for (const j of [-1, 1]) {
      const t = crest + j * 0.093, [lx, ly] = at(r(t), t);
      back += leaf(lx, ly, t + (outside ? 0 : Math.PI) + j * s * 0.95, 39, 11.5) + leaf(lx, ly, t + (outside ? Math.PI : 0) + j * s * 2.3 * -0.36, 26, 8.5);
      const curl = Array.from({ length: 22 }, (_, i) => { const u = i / 21, a = t + j * (0.028 + 0.055 * u) + 0.012 * Math.sin(u * 7) * j, q = r(t) + s * (4 + 34 * u - 13 * u * u * u); return at(q, a); });
      back += line(curl, 1.5) + berry(...curl[21], 4.3) + berry(...at(r(t) - s * 27, t + j * 0.036), 3.4);
    }
  }
  return back + front;
}

function ribbon(half) {
  const arc = (r, a, b, k = 40) => Array.from({ length: k + 1 }, (_, i) => at(r, a + ((b - a) * i) / k));
  let s = '';
  for (const j of [-1, 1]) {                                                    // the two ends, folded behind
    const a = j * half * 0.86, b = j * half * 1.3;
    const end = [...arc(386, a, b, 12), at(421, j * half * 1.2), ...arc(450, b, a, 12)];
    s += `<path d="${path(end, true)}" fill="#fff" stroke-width="2.2"/>`;
    for (let i = 0; i < 15; i++) { const t = a + ((b - a) * i) / 22; s += line([at(388, t), at(449, t)], 1.2, 0.8 - i * 0.045); }
  }
  s += `<path d="${path([...arc(394, -half, half), ...arc(461, half, -half)], true)}" fill="#fff" stroke-width="2.6"/>`;
  s += line(arc(399, -half * 0.975, half * 0.975), 0.9) + line(arc(456, -half * 0.975, half * 0.975), 0.9);
  return s;
}

const beads = (r, k, size) => Array.from({ length: k }, (_, i) => { const [x, y] = at(r, (i / k) * TAU); return `<circle cx="${n(x)}" cy="${n(y)}" r="${size}" fill="#0c2a86" stroke="none"/>`; }).join('');
const teeth = (r, k, long) => Array.from({ length: k }, (_, i) => line([at(r, (i / k) * TAU), at(r + long, (i / k) * TAU)], 1.1, 0.8)).join('');
const sheet = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="2048" height="2048"><rect width="1000" height="1000" fill="#fff"/><g fill="none" stroke="#0c2a86" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;

writeFileSync(`${out}/talking.svg`, sheet(
  ring(489, 8) + ring(479, 1.6) + teeth(464, 360, 9) + ring(463, 1.5) + Array.from({ length: 13 }, (_, i) => ring(388 + i * 5.7, 1.1, 0.2)).join('') + garland(0.68) + ribbon(0.52) + ring(374, 1.4) + beads(367, 150, 2.5) + ring(360, 1.4) + ring(353, 3.4)));

let sprigs = '';
for (let k = 0; k < 16; k++) {
  const t = (k / 16) * TAU, [x, y] = at(405, t);
  sprigs += line([at(388, t), at(430, t)], 1.8) + leaf(...at(402, t), t + 0.75, 25, 7.5) + leaf(...at(402, t), t - 0.75, 25, 7.5) + leaf(...at(424, t), t, 23, 7) + berry(...at(385, t), 3.6) + berry(...at(418, t + Math.PI / 16), 3.2) + berry(...at(410, t + Math.PI / 16 + 0.018), 2.4) + berry(...at(410, t + Math.PI / 16 - 0.018), 2.4);
}
writeFileSync(`${out}/plain.svg`, sheet(ring(488, 9) + ring(474, 2) + ring(462, 1.4) + sprigs + ring(362, 1.4) + ring(354, 3.4)));
