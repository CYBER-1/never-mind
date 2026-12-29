// Where everything lies: the guest's plate at the bottom, the others round the table, the dishes
// in the corners, and for each new sentence a free place near the person who says it.
// Lengths of things are centimetres from the middle of the window, words are css pixels.

export const PLATE = 17, SEAT = 13.2;

export function layTable(width, height, count, { big = 1 } = {}) {
  const small = Math.min(width, height), phone = width < 600;
  const plate = Math.min(400, Math.max(phone ? 218 : 200, small * (width > height * 1.15 ? 0.42 : 0.4))) * (height < 480 ? 0.98 : 1);
  const scale = plate / (PLATE * 2), W = width / scale, H = height / scale;           // the window in cm
  const middle = [width / 2, height / 2], left = -W / 2, right = W / 2, top = -H / 2, bottom = H / 2;
  const guest = { x: 0, y: bottom - PLATE * (phone ? 0.98 : height < 480 ? 0.62 : 0.86), turn: 0 };

  // How many sit at each side, clockwise from the guest's left
  const corner = phone ? 9 : 15.5, inset = phone ? -5.2 : W > 150 ? 3 : W > 110 ? 0.5 : -1.5;
  const wide = W - 2 * corner, most = Math.max(1, Math.floor(wide / 27.4));
  let across = count <= 2 && W > H ? 0 : Math.min(most, W > H * 1.1 ? Math.max(1, count - 2) : count - 2 * Math.floor(count / 2.5));
  if (count === 1) across = 1;
  if ((count - across) % 2) across += across < most ? 1 : -1;
  across = Math.max(0, across);
  const beside = Math.max(0, Math.ceil((count - across) / 2)), seats = [];
  const sideFrom = top + (phone ? 27 : 22), sideTo = guest.y - (phone ? PLATE + 10 : beside > 1 ? 4 : 12), lane = beside ? (sideTo - sideFrom) / beside : 0;
  const pitch = across ? wide / across : 0, full = pitch > 47, sideFull = lane > 47;
  for (let i = 0; i < beside; i++) seats.push({ edge: 'left', x: left + inset, y: sideTo - lane * (i + 0.5), turn: Math.PI / 2, cutlery: sideFull });
  for (let i = 0; i < across; i++) seats.push({ edge: 'top', x: -wide / 2 + pitch * (i + 0.5), y: top + inset + (phone ? 1 : 0), turn: Math.PI, cutlery: full });
  for (let i = 0; i < count - beside - across; i++) seats.push({ edge: 'right', x: right - inset, y: sideFrom + lane * (i + 0.5), turn: -Math.PI / 2, cutlery: sideFull });

  const things = [], low = bottom - 12;
  if (!phone && height >= 480) {
    things.push({ name: 'bread', x: left + 11, y: top + 9, turn: -0.5 }, { name: 'gravy', x: left + 34 * Math.min(1, W / 140), y: top + 3.5, turn: 0.5, under: true });
    things.push({ name: 'pie', x: right - 10, y: top + 9, turn: 0.2 });
    if (W > 96) things.push({ name: 'potatoes', x: guest.x - PLATE - Math.min(27, (W / 2 - PLATE) * 0.62), y: low + 2, turn: -0.22 });
    if (W > 104) things.push({ name: 'beans', x: guest.x + PLATE + Math.min(33, (W / 2 - PLATE) * 0.74), y: low + 3, turn: 0.4 });
  } else if (phone) {
    things.push({ name: 'bread', x: left + 4, y: top + 5, turn: -0.6 }, { name: 'pie', x: right - 4, y: top + 4, turn: 0.2 });
  }
  const glass = phone ? { x: PLATE + 5, y: guest.y - PLATE - 1 } : { x: guest.x + PLATE + 6.5, y: guest.y - PLATE * 0.72 };
  if (height < 480) Object.assign(glass, { x: PLATE + 8, y: guest.y - 8 });
  for (const s of seats) if (!s.cutlery) s.crop = [0.5 - 13.75 / 58, 0.5 + 15.2 / 58];      // no room for forks: only the plate
  things.push({ name: 'glass', ...glass, turn: 0, above: true });
  const spoon = { x: glass.x + (phone ? 6 : 8.5), y: glass.y + (phone ? 7 : 9.5), turn: -0.12 };

  const size = Math.round(Math.min(46, Math.max(24, (phone ? width * 0.066 : Math.min(width * 0.03, height * 0.049)))) * big);
  return { width, height, scale, middle, plate, W, H, guest, seats, things, glass, spoon, size, phone, column: Math.min(width - (phone ? 96 : 60), size * (phone ? 10.4 : 10.8)) };
}

const px = (l, x, y) => [l.middle[0] + x * l.scale, l.middle[1] + y * l.scale];

// The places words must not cover, as circles in css pixels.
export function taken(l) {
  const out = [{ at: px(l, l.guest.x, l.guest.y), r: PLATE * l.scale + 8 }];
  for (const s of l.seats) out.push({ at: px(l, s.x, s.y), r: SEAT * l.scale + 8 });
  const round = { bread: 17, gravy: 11, pie: 14, potatoes: 15, beans: 11.8, glass: 4.6 };
  for (const t of l.things) out.push({ at: px(l, t.x, t.y), r: (round[t.name] ?? 10) * l.scale + 6 });
  for (const along of [-6, -1, 4, 8]) out.push({ at: px(l, l.spoon.x - along * Math.sin(l.spoon.turn), l.spoon.y + along * Math.cos(l.spoon.turn)), r: (along < 0 ? 2.6 : 1.4) * l.scale + 4 });
  return out;
}

// Where somebody's name stands, and where their words would like to begin.
export function nameAt(l, seat) {
  const [x, y] = px(l, seat.x, seat.y), r = SEAT * l.scale;
  if (seat.edge === 'top') return { x, y: y + r + l.size * 0.62, side: 'middle' };
  if (!l.phone) return { x: seat.edge === 'left' ? x + r + l.size * 0.55 : x - r - l.size * 0.55, y: y - l.size * 1.1, side: seat.edge };      // beside the plate, above the words
  return { x: seat.edge === 'left' ? Math.max(10, x - r * 0.2) : Math.min(l.width - 10, x + r * 0.2), y: y + r + l.size * 0.55, side: seat.edge };
}

export function wish(l, seat, w, h) {
  const [x, y] = px(l, seat.x, seat.y), r = SEAT * l.scale, gap = l.size * 0.55;
  if (seat.edge === 'top') return [Math.min(l.width - w - 14, Math.max(14, x - w / 2)), y + r + l.size * 1.35];
  const from = l.phone ? y - h / 2 : y - l.size * 0.42;
  return [seat.edge === 'left' ? x + r + gap : x - r - gap - w, from];
}

const meets = (x, y, w, h, c) => { const dx = c.at[0] - Math.max(x, Math.min(c.at[0], x + w)), dy = c.at[1] - Math.max(y, Math.min(c.at[1], y + h)); return dx * dx + dy * dy < c.r * c.r; };
const over = (x, y, w, h, b) => x < b.x + b.w + 10 && x + w + 10 > b.x && y < b.y + b.h + 6 && y + h + 6 > b.y;

// The free place nearest to the one wished for. blocks: rectangles of words that stay where they are.
export function findPlace(l, want, w, h, circles, blocks, { limit = Infinity } = {}) {
  let best = null, cost = limit;
  const step = Math.max(6, l.size * 0.3), x1 = l.width - w - 12, y1 = l.height - h - 10;
  for (let y = 10; y <= y1; y += step) for (let x = 12; x <= Math.max(12, x1); x += step) {
    const dx = x - want[0], dy = y - want[1], c = dx * dx + dy * dy * 1.3;
    if (c >= cost * cost) continue;
    if (circles.some((k) => meets(x, y, w, h, k)) || blocks.some((b) => over(x, y, w, h, b))) continue;
    cost = Math.sqrt(c); best = [x, y];
  }
  return best && { x: best[0], y: best[1], cost };
}
