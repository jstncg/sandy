// The sewers under Triad Tower (floor 6, Justin Dec 3): where the Ronin waits after the Collector falls.
// One screen (60x34 tiles), dark: old brick vaults, two tunnel mouths, a shallow channel of green-lit water across the
// floor, grated catwalks at two heights, a solid shelf high on each wall (perches and wall-jump kick points), a manhole
// shaft that drops a cold beam into the middle, sodium cage lamps. All drawn in code. ronin.js reads room.arena.
import { TILE, W, H, ART, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer } from '../../engine/painter.js';
import { streak, drainPipe } from './market.js';

const TW = 60, TH = 34;
export const SEWER = {
  floorRow: 30, wallL: 3, wallR: 57, ceil: 3, hole0: 28, hole1: 32,
  // every step is 40 px (5 tiles): a plain jump climbs it (Kit rises ~50 px), no slash lunge needed
  low: { row: 25, spans: [[7, 17], [43, 53]] }, high: { row: 20, spans: [[24, 36]] },
  shelves: { row: 20, spans: [[3, 8], [52, 57]] }, water: [18, 42],
};
const A = SEWER;
export const SEWER_FLOOR_Y = A.floorRow * TILE; // 240

const P = {
  brick: hex('#2a3130'), brickD: hex('#161b1b'), mortar: hex('#0f1313'), moss: hex('#24402c'), mossL: hex('#3c6a40'),
  conc: hex('#283030'), concD: hex('#121616'), lip: hex('#6c7a70'), steel: hex('#3a4044'), steelL: hex('#5c666a'), steelD: hex('#1a1e22'),
  rust: hex('#5a3a28'), rustL: hex('#8a5a34'), water: hex('#16302a'), waterL: hex('#3a8a6a'), slime: hex('#4ac08a'),
  sodium: hex('#ffc070'), sodiumD: hex('#8a5a20'), stain: hex('#0c0f0f'), void: hex('#050707'), cable: hex('#0a0c0c'),
};
const LIGHT = { sodium: [1.6, 0.95, 0.42], cool: [0.5, 0.75, 1.15], slime: [0.25, 1.1, 0.6] };
const rgb = (c, k = 1) => ({ r: c[0] * k, g: c[1] * k, b: c[2] * k });

function grime(x, y, s = 23) {
  const gx = x / 14, gy = y / 14, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  const a = hash2(x0 + s, y0), b = hash2(x0 + 1 + s, y0), c = hash2(x0 + s, y0 + 1), d = hash2(x0 + 1 + s, y0 + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

function layoutRows() {
  const rows = [];
  const inSpan = (x, spans) => spans.some(([a, b]) => x >= a && x < b);
  for (let y = 0; y < TH; y++) {
    let s = '';
    for (let x = 0; x < TW; x++) {
      let c = '.';
      if (y >= A.floorRow) c = '#';
      else if (x < A.wallL || x >= A.wallR) c = '#';
      else if (y < A.ceil && !(x >= A.hole0 && x < A.hole1)) c = '#';
      if (y === A.shelves.row && inSpan(x, A.shelves.spans)) c = '#';
      if (y === A.low.row && inSpan(x, A.low.spans)) c = '=';
      if (y === A.high.row && inSpan(x, A.high.spans)) c = '=';
      s += c;
    }
    rows.push(s);
  }
  return rows;
}

// a dark tunnel mouth in the back wall: a brick arch ring around a near-black hole with one far lamp deep inside
function tunnel(L, cx, by, rad, seed) {
  for (let y = by - rad - 8; y < by; y++) for (let x = cx - rad - 8; x <= cx + rad + 8; x++) {
    const dy = y > by - 26 ? 0 : by - 26 - y, dd = Math.hypot(x - cx, dy);
    if (dd > rad + 8) continue;
    if (dd > rad) { // the ring of voussoirs
      const ang = Math.atan2(dy, x - cx), seg = Math.floor(ang / 0.16);
      const k = (seg % 2 ? 0.95 : 1.15) * (0.8 + grime(x, y, seed) * 0.4) * (dd > rad + 7 ? 0.5 : 1);
      L.px(x, y, shade(P.brick, k));
    } else { // the hole: darker toward its centre, a faint wet floor
      const k = Math.min(1, dd / rad);
      L.px(x, y, mix(P.void, hex('#101716'), k * 0.8));
    }
  }
  // the far lamp and its glow on the tunnel floor
  L.rect(cx - 1, by - 34, 3, 2, P.sodium); L.aux(cx - 1, by - 34, 0, 200); L.aux(cx, by - 34, 0, 255); L.aux(cx + 1, by - 34, 0, 200);
  for (let i = -rad + 6; i < rad - 6; i++) { const a = Math.max(0, 1 - Math.abs(i) / rad) ** 2; L.px(cx + i, by - 2, mix(hex('#101716'), P.sodiumD, a * 0.6)); }
}
function cageLamp(L, x, y) {
  L.rect(x - 4, y - 3, 9, 2, P.steelD); L.rect(x, y - 8, 1, 5, P.steelD);
  for (let j = 0; j < 6; j++) for (let i = -3; i <= 3; i++) {
    const cage = i === -3 || i === 3 || j === 5 || i === 0 || j === 2;
    L.px(x + i, y + j, cage ? P.steel : P.sodium); if (!cage) L.aux(x + i, y + j, 0, 220);
  }
}
function pipe(L, x0, x1, y, r, c) { // horizontal pipe with flanges and rust
  for (let x = x0; x < x1; x++) for (let j = -r; j <= r; j++) {
    const k = j === -r ? 1.35 : j === r ? 0.45 : 0.75 + (1 - Math.abs(j) / r) * 0.35;
    L.px(x, y + j, shade(c, k * (0.85 + grime(x, y + j, 41) * 0.3)));
  }
  for (let x = x0 + 18; x < x1; x += 44) { L.rect(x, y - r - 1, 3, r * 2 + 3, shade(c, 0.6)); L.rect(x, y - r - 1, 3, 1, shade(c, 1.4)); }
  for (let k = 0; k < (x1 - x0) / 9; k++) { const x = x0 + Math.floor(hash2(k, y) * (x1 - x0)); L.px(x, y + r, P.rustL); L.px(x, y + r + 1, P.rust, 200); }
}

function paint(room) {
  const { w, h } = room;
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  const T = (x, y) => (x < 0 || y < 0 || x >= room.tw || y >= room.th) ? 1 : room.tiles[y * room.tw + x];
  const r = rng(606);
  const FL = SEWER_FLOOR_Y, HX0 = A.hole0 * TILE, HX1 = A.hole1 * TILE;

  // back wall: old brick in running bond, mortar lines, grime, a band of moss and slime near the water line,
  // darker toward the vault top
  if (play.s > 1) { // art res: 1 art px mortar, lit top arris, shaded underside, per-brick tone, spalls, moss clumps
    const Q = 1 / play.s;
    play.fill(0, 0, w, h, (u, v) => {
      const x = Math.floor(u), y = Math.floor(v);
      if (T(x >> 3, y >> 3) === 1 || (y < A.ceil * TILE && x >= HX0 && x < HX1)) return null;
      const row = Math.floor(v / 5), bu = (u + (row % 2) * 6) % 12, bv = v - row * 5, bid = Math.floor((u + (row % 2) * 6) / 12);
      const id = hash2(bid + 41, row);
      let k = (0.7 + grime(u, v, 9) * 0.4) * (0.88 + id * 0.24) * (0.45 + 0.55 * Math.min(1, v / 170));
      k *= 1 + (hash2(Math.floor(u * play.s / 2), Math.floor(v * play.s / 2) + 9) - 0.5) * 0.1; // 2 art px grain
      let c;
      const ex = Math.min(bu - 2 * Q, 12 - bu), ey = Math.min(bv - 2 * Q, 5 - bv); // distance inside the brick face
      if (ex < 0 || ey < 0 || (ex < Q && ey < Q)) c = shade(P.mortar, 0.8 + hash2(Math.floor(u * 3), Math.floor(v * 3)) * 0.25); // 2 art px mortar, rounded corners
      else {
        const top = bv - 2 * Q, bot = 5 - bv, lft = bu - 2 * Q;
        if (top < Q) k *= 1.38; else if (top < 2 * Q) k *= 1.14; else if (lft < Q) k *= 1.1;
        if (bot < Q) k *= 0.68; else if (bot < 2 * Q) k *= 0.84; else if (12 - bu < Q) k *= 0.82;
        if (id > 0.92 && hash2(Math.floor(u * 3), Math.floor(v * 3) + 5) > 0.7) k *= 0.8; // pitted face
        c = shade(id < 0.5 ? P.brick : mix(P.brick, P.brickD, 0.35), k);
      }
      const moss = v > FL - 34 ? (v - (FL - 34)) / 34 : 0;
      if (moss > 0 && grime(u, v, 3) + moss * 0.6 > 0.95) c = mix(c, hash2(Math.floor(u * 3), Math.floor(v * 3)) > 0.55 ? P.mossL : P.moss, 0.72);
      return c;
    });
  } else for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (T(x >> 3, y >> 3) === 1) continue;
    if (y < A.ceil * TILE && x >= HX0 && x < HX1) continue; // the manhole shaft: open (alpha 0)
    const row = Math.floor(y / 5), bx = (x + (row % 2) * 6) % 12;
    const mortar = y % 5 === 0 || bx === 0;
    let k = (0.7 + grime(x, y, 9) * 0.4) * (0.9 + hash2(Math.floor((x + (row % 2) * 6) / 12), row) * 0.2);
    k *= 0.45 + 0.55 * Math.min(1, y / 170);
    let c = mortar ? shade(P.mortar, 0.9 + hash2(x, y) * 0.2) : shade(P.brick, k);
    if (!mortar && bx === 1) c = shade(c, 1.12); // a lit brick edge
    const moss = y > FL - 34 ? (y - (FL - 34)) / 34 : 0;
    if (moss > 0 && grime(x, y, 3) + moss * 0.6 > 0.95) c = mix(c, (x + y) % 3 ? P.moss : P.mossL, 0.7);
    play.px(x, y, c);
  }
  // the vault ribs: a heavy arch rib every 120 px rising into the ceiling
  for (const cx of [60, 180, 300, 420]) for (let y = A.ceil * TILE; y < FL; y++) for (let i = 0; i < 8; i++) {
    const X = cx - 4 + i; if (T(X >> 3, y >> 3) === 1) continue;
    play.px(X, y, shade(P.brickD, (i === 0 ? 1.6 : i === 7 ? 0.5 : 0.95) * (0.8 + grime(X, y, 6) * 0.4) * (0.5 + 0.5 * Math.min(1, y / 150))));
  }
  // two tunnel mouths, one per side of the channel
  tunnel(play, 112, FL, 46, 3);
  tunnel(play, 368, FL, 46, 5);
  // pipes along the wall and down into the water, drips stained under them
  pipe(play, A.wallL * TILE, 200, 74, 3, hex('#3a4442'));
  pipe(play, 280, A.wallR * TILE, 82, 4, hex('#4a3a30'));
  drainPipe(play, 214, 74, FL - 2, hex('#38403e'));
  drainPipe(play, 268, 82, FL - 2, hex('#3e3632'));
  for (let k = 0; k < 22; k++) streak(play, r.int(30, w - 30), 80, r.int(10, 70), 70, P.stain);
  for (let k = 0; k < 8; k++) streak(play, HX0 + r.int(0, HX1 - HX0), 24, r.int(40, 140), 60, P.stain);
  // cage lamps (the key lights), cables between them
  for (const [x, y] of [[44, 128], [436, 128], [150, 70], [330, 70]]) cageLamp(play, x, y);
  // a faded painted number over each tunnel
  for (const [x, n] of [[104, '6'], [360, '7']]) for (let j = 0; j < 9; j++) for (let i = 0; i < 6; i++) {
    const on = n === '6' ? (i === 0 || j === 0 || j === 8 || (j >= 4 && (i === 5 || j === 4))) : (j === 0 || i === 5 - Math.floor(j / 2));
    if (on && hash2(x + i, j) > 0.25) play.px(x + i * 2, 120 + j * 2, shade(hex('#8a8a70'), 0.5));
  }

  // solids: brick-faced concrete, wet lit lips on every top
  for (let y = 0; y < room.th; y++) for (let x = 0; x < room.tw; x++) {
    if (T(x, y) !== 1) continue;
    let depth = 5;
    for (let k = 1; k <= 4; k++) if (T(x, y - k) !== 1 || T(x, y + k) !== 1 || T(x - k, y) !== 1 || T(x + k, y) !== 1) { depth = k; break; }
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const X = x * TILE + i, Y = y * TILE + j, row = Math.floor(Y / 4), bx = (X + (row % 2) * 5) % 10;
      let k = (0.75 + grime(X, Y, 5) * 0.35) * (0.9 + hash2(X, Y) * 0.12);
      if (Y % 4 === 0 || bx === 0) k *= 0.6;
      play.px(X, Y, shade(P.conc, k * Math.max(0.2, 1.08 - depth * 0.21)));
    }
  }
  for (let y = 0; y < room.th; y++) for (let x = 0; x < room.tw; x++) {
    const t = T(x, y), X = x * TILE, Y = y * TILE;
    if (t === 1) {
      play.occlude(X, Y, TILE, TILE);
      if (T(x, y - 1) !== 1 && y > 0) {
        for (let i = 0; i < TILE; i++) { play.px(X + i, Y, shade(P.lip, 1.0 + hash2(X + i, Y) * 0.25)); play.px(X + i, Y + 1, shade(P.lip, 0.58)); play.px(X + i, Y + 2, shade(P.lip, 0.3), 200); }
        play.wet(X, Y, TILE, 2, 130);
      }
      if (T(x - 1, y) !== 1 && x > 0) for (let j = 0; j < TILE; j++) play.px(X, Y + j, shade(P.lip, 0.5));
      if (T(x + 1, y) !== 1 && x < room.tw - 1) for (let j = 0; j < TILE; j++) play.px(X + TILE - 1, Y + j, shade(P.lip, 0.4));
      if (T(x, y + 1) !== 1 && y < room.th - 1) for (let i = 0; i < TILE; i++) { play.px(X + i, Y + TILE - 1, P.concD); if ((X + i) % 5 === 0) play.px(X + i, Y + TILE, P.slime, 150); } // slime drips under shelves
    } else if (t === 2) { // grated catwalk: lit nosing, grating, a rail
      for (let i = 0; i < TILE; i++) {
        play.px(X + i, Y, (X + i) % 4 < 2 ? shade(P.lip, 1.25) : shade(P.lip, 0.85));
        play.px(X + i, Y + 1, (X + i) % 3 === 0 ? P.steelL : P.steel);
        if ((X + i) % 2 === 0) play.px(X + i, Y + 2, shade(P.steel, 0.5));
        if ((X + i) % 6 === 0) for (let j = 1; j <= 7; j++) play.px(X + i, Y - j, shade(P.steel, 0.7), 200); // rail posts
        play.px(X + i, Y - 7, shade(P.steelL, 0.8), 200);
      }
      play.wet(X, Y, TILE, 1, 80);
    }
  }
  // catwalk hangers to the ceiling
  for (const sp of [...A.low.spans.map((s) => [s, A.low.row]), ...A.high.spans.map((s) => [s, A.high.row])]) for (const tx of [sp[0][0], sp[0][1] - 1]) {
    const x = tx * TILE + 3;
    for (let y = A.ceil * TILE; y < sp[1] * TILE - 7; y += 3) { play.px(x, y, P.steelD); play.px(x + 1, y + 1, shade(P.steel, 0.8)); }
  }
  // the water channel across the floor: green-lit, a few floating bits, slime at its edges
  const [w0, w1] = A.water;
  for (let x = w0 * TILE; x < w1 * TILE; x++) {
    for (let j = 0; j < 3; j++) { play.px(x, FL + j, j === 0 ? mix(P.waterL, P.water, hash2(x, 1) * 0.6) : P.water); if (j === 0 && x % 7 === 0) play.aux(x, FL, 0, 70); }
    if (hash2(x, 5) > 0.93) { play.px(x, FL - 1, P.slime, 180); play.aux(x, FL - 1, 0, 120); }
  }
  play.wet(w0 * TILE, FL, (w1 - w0) * TILE, 3, 255);
  for (const x of [w0 * TILE, w1 * TILE - 1]) for (let j = 0; j < 4; j++) play.px(x, FL - j, P.mossL, 200);
  // floor junk: grates over side drains glowing faintly green
  for (const gx of [64, 400]) { play.rect(gx, FL, 16, 2, P.steelD); for (let i = 0; i < 16; i += 2) { play.px(gx + i, FL, P.steel); play.px(gx + i + 1, FL + 1, P.slime, 120); play.aux(gx + i + 1, FL + 1, 0, 100); } }

  // the manhole shaft: a ladder up the hole, the cover's rim
  for (let y = 0; y < A.ceil * TILE + 22; y += 4) { play.rect(HX0 + 6, y, HX1 - HX0 - 12, 1, P.steel); }
  for (const x of [HX0 + 5, HX1 - 6]) play.rect(x, 0, 1, A.ceil * TILE + 22, P.steelD);

  // front: cables sagging across the top, a few hanging roots
  front.cable(A.wallL * TILE, 34, 150, 54, 10, P.cable);
  front.cable(330, 54, A.wallR * TILE, 30, 10, P.cable);
  for (const x of [90, 205, 395]) for (let y = A.ceil * TILE; y < A.ceil * TILE + 10 + (x % 9); y++) front.px(x + ((y >> 2) % 2), y, hex('#1a1410'));
  return { play, front };
}

function farLayer(w, h) { // only seen up the manhole: a sliver of the night street, a sodium glow
  const L = createLayer(w, h, ART);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const yq = Math.floor(y / 4) * 4 + (bayer(x, y) < (y % 4) / 4 ? 4 : 0);
    L.set(x, y, mix(hex('#0c0f14'), hex('#3a2c22'), Math.min(1, yq / h * 0.8)), 250);
  }
  return L;
}

export function buildSewer() {
  const rows = layoutRows();
  const tiles = new Uint8Array(TW * TH);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const c = rows[y][x]; tiles[y * TW + x] = c === '#' ? 1 : c === '=' ? 2 : 0; }
  const w = TW * TILE, h = TH * TILE, FL = SEWER_FLOOR_Y;
  const start = { x: 44, y: FL };
  const room = {
    id: 'sewer', name: 'THE SEWERS', district: null, tw: TW, th: TH, w, h, tiles, rows,
    start, entries: { 1: { x: 44, y: FL, edge: 'left' } }, exits: [], checkpoints: [start],
    enemies: [], pickups: [], items: [], hazards: [], doors: [], hides: [], grapplePoints: [],
    puddles: [[A.water[0] * TILE, A.water[1] * TILE]],
    splashLines: [],
    drips: [[A.hole0 * TILE, A.hole1 * TILE, 0, FL], [96, 104, A.ceil * TILE, FL], [380, 388, A.ceil * TILE, FL]],
    arena: {
      floorY: FL, x0: A.wallL * TILE, x1: A.wallR * TILE, cx: w / 2,
      ledgeY: A.low.row * TILE, ledges: A.low.spans.map(([a, b]) => [a * TILE, b * TILE]),
      bossStart: { x: w - 70, y: FL, face: -1 }, tiles: true,
      // where he can stand, for his climbing (ronin.js): solid shelves are climbed from their open side
      perches: [
        { x0: A.wallL * TILE, x1: A.wallR * TILE, y: FL, solid: true },
        ...A.low.spans.map(([a, b]) => ({ x0: a * TILE, x1: b * TILE, y: A.low.row * TILE })),
        ...A.high.spans.map(([a, b]) => ({ x0: a * TILE, x1: b * TILE, y: A.high.row * TILE })),
        ...A.shelves.spans.map(([a, b]) => ({ x0: Math.max(a, A.wallL) * TILE, x1: Math.min(b, A.wallR) * TILE, y: A.shelves.row * TILE, solid: true })),
      ],
    },
    noPopulate: true, notes: '',
  };
  const art = paint(room);
  const lights = [
    { x: 44, y: 132, radius: 130, ...rgb(LIGHT.sodium, 0.8), haze: 0.7, flicker: 0.03 },
    { x: 436, y: 132, radius: 130, ...rgb(LIGHT.sodium, 0.8), haze: 0.7 },
    { x: 150, y: 74, radius: 90, ...rgb(LIGHT.sodium, 0.55), haze: 0.6 },
    { x: 330, y: 74, radius: 90, ...rgb(LIGHT.sodium, 0.55), haze: 0.6, flicker: 0.05 },
    // the cold beam down the manhole, and the green off the water
    { x: (A.hole0 + A.hole1) * TILE / 2, y: 4, radius: 250, ...rgb(LIGHT.cool, 0.6), haze: 1.0, cone: 0.22, dirX: 0, dirY: 1 },
    { x: 240, y: FL - 4, radius: 120, ...rgb(LIGHT.slime, 0.45), haze: 0.5 },
    { x: 72, y: FL - 2, radius: 40, ...rgb(LIGHT.slime, 0.35), haze: 0.3 },
    { x: 408, y: FL - 2, radius: 40, ...rgb(LIGHT.slime, 0.35), haze: 0.3 },
  ];
  Object.assign(room, {
    far: farLayer(Math.ceil(W + (w - W) * 0.2) + 2, Math.ceil(H + (h - H) * 0.2) + 4), mid: createLayer(Math.ceil(W + (w - W) * 0.5) + 2, Math.ceil(H + (h - H) * 0.5) + 4),
    play: art.play, front: art.front, farP: 0.2, midP: 0.5,
    ambient: [0.085, 0.1, 0.1], sky: [0.008, 0.01, 0.012], indoor: true, rain: 0.25, lights,
  });
  return room;
}
