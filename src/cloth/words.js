// Words on the cloth and on the plate, drawn into small canvases. The red of a canvas holds the
// letters, the green how far each word has come, so that the shader can weave them in thread by
// thread. A canvas is drawn again only when its words change.

export const FACES = {
  cloth: { family: "'Atkinson Hyperlegible Next Variable', 'Atkinson Hyperlegible Next', system-ui, sans-serif", weight: 640, lead: 1.2 },
  name: { family: "Yellowtail, cursive", weight: 400, lead: 1.2, over: 0.42 },
  plate: { family: "'Libre Caslon Text', Georgia, serif", weight: 500, lead: 1.28 },
};

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(2, Math.ceil(w)); c.height = Math.max(2, Math.ceil(h)); return c; };
let ruler;
export const measure = (font, text) => { ruler ??= sheet(2, 2).getContext('2d'); ruler.font = font; return ruler.measureText(text).width; };
export const fontOf = (face, size) => `${face.weight} ${size}px ${face.family}`;

// Fills lines from the left. The words that already stand never move when another one is added.
export function breakLines(words, font, space, most) {
  const lines = [];
  let x = 0, line = [];
  for (const w of words) {
    const wide = measure(font, w.text);
    if (line.length && x + wide > most) { lines.push(line); line = []; x = 0; }
    line.push({ ...w, x, wide });
    x += wide + space;
  }
  if (line.length) lines.push(line);
  return lines;
}

// What somebody says: words that come one after the other.
export class Saying {
  constructor(size, most, dot, face = FACES.cloth) {
    Object.assign(this, { size, most, dot, face, version: 0, words: [], canvas: sheet(2, 2), wide: 0, high: 0, moving: true });
    this.pad = Math.ceil(size * (face.over ?? 0.3));
  }

  // words: [{ text, at }] with the moment (ms) at which each one came
  set(words) {
    const key = words.map((w) => w.text).join(' ');
    if (key === this.key) return;
    this.key = key;
    const font = fontOf(this.face, this.size), space = measure(font, ' ');
    this.lines = breakLines(words, font, space, this.most);
    this.wide = Math.max(1, ...this.lines.map((l) => l.at(-1).x + l.at(-1).wide));
    this.high = this.lines.length * this.size * this.face.lead;
    this.words = words;
    this.moving = true;
  }

  draw(now) {
    if (!this.moving) return false;
    const { dot, pad, size } = this, w = Math.ceil((this.wide + pad * 2) * dot), h = Math.ceil((this.high + pad * 2) * dot);
    if (this.canvas.width < w || this.canvas.height < h) this.canvas = sheet(Math.max(w, this.canvas.width), Math.max(h, this.canvas.height));
    this.outer = [this.canvas.width / dot, this.canvas.height / dot];
    const g = this.canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(dot, 0, 0, dot, pad * dot, pad * dot);
    g.globalCompositeOperation = 'lighter';
    g.font = fontOf(this.face, size); g.textBaseline = 'alphabetic';
    const edge = this.face.over ?? 0.13;
    let moving = false;
    this.lines.forEach((line, i) => {
      const y = i * size * this.face.lead;
      for (const word of line) {
        const come = Math.min(1, Math.max(0, (now - word.at) / 260));
        if (come < 1) moving = true;
        g.fillStyle = '#f00';
        if (this.blank) { g.beginPath(); g.roundRect(word.x, y + size * 0.52, word.wide, size * 0.2, size * 0.1); g.fill(); } else g.fillText(word.text, word.x, y + size * 0.94);
        g.fillStyle = `rgb(0,${Math.round(255 * come)},0)`; g.fillRect(word.x - size * edge, y - 0.5, word.wide + size * edge * 2, size * this.face.lead + 1);
      }
    });
    this.moving = moving;
    this.version++;
    return true;
  }
}

// A name, embroidered once.
export function nameTag(text, size, dot) {
  const s = new Saying(size, 1e6, dot, FACES.name);
  s.set([{ text, at: -1e6 }]);
  s.draw(0);
  return s;
}

const COBALT = '#17349a', PALE = '#7f93cc';

// The plate: a label on the ribbon, and lines of print in the round middle, as large as they fit.
// rows: [{ name, text, pale }]
export class Print {
  constructor(dot) { Object.assign(this, { dot, version: 0, canvas: sheet(2, 2), key: '' }); }

  // across: the plate's middle in css pixels, whole: the whole picture, unit: css pixels for one unit of the border's drawing
  set({ rows, label, across, whole, unit, least, large }) {
    const key = JSON.stringify([rows, label, across, whole, least]);
    if (key === this.key) return false;
    this.key = key;
    const { dot } = this, px = Math.ceil(whole * dot);
    if (this.canvas.width !== px) this.canvas = sheet(px, px);
    const g = this.canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, px, px);
    g.setTransform(dot, 0, 0, dot, px / 2, px / 2);
    g.textBaseline = 'alphabetic';
    if (label) {
      const r = 415 * unit, size = 34 * unit, text = label.toUpperCase();
      g.font = `600 ${size}px ${FACES.plate.family}`; g.fillStyle = COBALT; g.textAlign = 'center';
      const gap = size * 0.12, wide = [...text].map((c) => measure(g.font, c) + gap), all = wide.reduce((a, b) => a + b, 0), fit = Math.min(1, (0.96 * r) / all);
      let a = (-all * fit) / 2 / r;
      [...text].forEach((c, i) => { const w = (wide[i] * fit) / r; g.save(); g.rotate(a + w / 2); g.translate(0, -r); g.scale(fit, 1); g.fillText(c, 0, 0); g.restore(); a += w; });
    }
    if (rows?.length) this.round(g, rows, across, least, large);
    this.version++;
    return true;
  }

  round(g, rows, across, least, large) {
    for (let size = large; ; size *= 0.94) {
      const lines = this.fill(rows, across, size);
      if (!lines && size > least) continue;
      const { list, lead } = lines ?? this.fill(rows.slice(-3), across, size, true) ?? { list: [], lead: 0 };
      let y = (-list.length * lead) / 2 + lead * 0.72;
      g.textAlign = 'left';
      for (const line of list) {
        let x = -line.wide / 2;
        for (const w of line.words) { g.font = w.font; g.fillStyle = w.pale ? PALE : COBALT; g.fillText(w.text, x, y); x += w.wide + w.space; }
        y += lead;
      }
      return;
    }
  }

  // Lines in a circle: the ones in the middle may be longer. Tries more lines until everything fits.
  fill(rows, across, size, force = false) {
    const lead = size * (rows.length > 1 ? 1.34 : FACES.plate.lead), plain = fontOf(FACES.plate, size), slant = `italic 400 ${size * 0.92}px ${FACES.plate.family}`, r = across / 2;
    const all = rows.map((row) => {
      const words = row.name ? [{ text: row.name, font: slant }] : [];
      for (const t of row.text.split(/\s+/)) words.push({ text: t, font: plain, pale: row.pale });
      return words.map((w) => ({ ...w, wide: measure(w.font, w.text), space: measure(w.font, ' ') * (w.font === slant ? 1.7 : 1) }));
    });
    for (let count = rows.length; count * lead < across * 0.94 || force; count++) {
      const list = [], room = (i) => { const y = Math.max(Math.abs(-count * lead / 2 + i * lead), Math.abs(-count * lead / 2 + (i + 1) * lead)) * 0.94; return y < r ? 2 * Math.sqrt(r * r - y * y) * 0.97 : 0; };
      let ok = true;
      for (const words of all) {
        let line = { words: [], wide: 0 };
        for (const w of words) {
          const more = line.words.length ? line.words.at(-1).space + w.wide : w.wide;
          if (line.words.length && line.wide + more > room(list.length)) { list.push(line); line = { words: [], wide: 0 }; }
          line.wide += line.words.length ? line.words.at(-1).space + w.wide : w.wide;
          if (line.wide > room(list.length) + 0.5) ok = false;
          line.words.push(w);
        }
        list.push(line);
      }
      if ((ok && list.length <= count) || (force && count > 30)) return { list, lead };
      if (count > 40) break;
    }
    return null;
  }
}
