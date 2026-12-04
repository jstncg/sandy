// Rooftops (R1 + R2). Built to match refs/locked/rooftops/rooftops.png: dark tenement roofs with shacks, water tanks,
// antennas and laundry, gaps too wide to jump that fall away into fog, and neon signs on scaffolds that are the only
// strong lights and the grapple anchors. Kit comes up from the alley on the west roof and leaves through a roof vent
// at the east end into the back room.
import { TILE, W, H, ART, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer } from '../../engine/painter.js';
import { parseTiles } from '../world.js';
import { C, crate } from './market.js';

const TW = 220, TH = 40;
const RW = TW * TILE, RH = TH * TILE;

// Roofs: tile columns x0..x1 (inclusive), roof surface at tile row `top`. Everything between is a gap to the fog.
const ROOFS = [
  { x0: 0, x1: 40, top: 26 },    // B1: arrival roof, shack + water tank, Kite Hook
  { x0: 54, x1: 92, top: 27 },   // B2: laundry, patrolling enforcer
  { x0: 107, x1: 140, top: 27 }, // B3: lookout at the west edge, checkpoint, shack
  { x0: 154, x1: 175, top: 28 }, // B4: low roof, tank, antenna
  { x0: 201, x1: 219, top: 27 }, // B5: the vent
];
const VENT = { x0: 214, x1: 215, depth: 6 };
// B3 perch (tile columns, one-way rows): two crate steps and the shack roof. Kit waits up there while the lookout
// walks underneath; his flashlight points level-to-down, so it never finds Kit above it.
const PERCH = [{ x0: 116, x1: 117, row: 25 }, { x0: 118, x1: 119, row: 23 }, { x0: 120, x1: 129, row: 20 }]; // tile columns of the open vent shaft on B5
const px = (t) => t * TILE;
const roofY = (i) => px(ROOFS[i].top);

// Neon signs on scaffolds: lights and grapple anchors. (x, y) is the sign's center.
const SIGNS = [
  { x: 378, y: 140, w: 12, h: 38, kind: 'magenta', seed: 41, flicker: 0.03, scaffold: 'tower' },
  { x: 800, y: 130, w: 12, h: 40, kind: 'teal', seed: 52, flicker: 0, radius: 130, scaffold: 'tower' },
  { x: 1182, y: 140, w: 11, h: 36, kind: 'magenta', seed: 63, flicker: 0.12, radius: 100, haze: 0.7, scaffold: 'tower' },
  { x: 1452, y: 142, w: 11, h: 34, kind: 'teal', seed: 74, flicker: 0.07, radius: 110, scaffold: 'tower' },
  { x: 1556, y: 138, w: 11, h: 36, kind: 'magenta', seed: 85, flicker: 0.02, radius: 112, scaffold: 'tower' },
];
const NEON = {
  magenta: { tube: C.magentaTube, glow: shade(C.magenta, 0.5), light: [1.5, 0.3, 1.05] },
  teal: { tube: hex('#8ff4e8'), glow: shade(C.teal, 0.45), light: [0.22, 1.15, 1.02] },
};

const R = {
  face: hex('#3a3342'), faceDark: hex('#1e1a23'), slab: hex('#3c3644'), lip: hex('#57505e'), roofTop: hex('#4a4352'),
  metal: hex('#3e3a46'), metalDark: hex('#26232c'), rust: hex('#4e3530'), tank: hex('#3a3038'), tankBand: hex('#24202a'),
  wood: hex('#3a2e2a'), pole: hex('#2c2a32'), wire: hex('#141318'), fence: hex('#38343f'), cloth: [hex('#5a3a4a'),
    hex('#3a4a5a'), hex('#6a5a48'), hex('#4a4a52'), hex('#5a2e30'), hex('#384838')],
  sky0: hex('#0e0b14'), sky1: hex('#221c2c'), fog: hex('#3a3046'), tower: hex('#18151e'), midFog: hex('#262030'), towerFar: hex('#3c3250'),
  warm: hex('#e0a860'), vent: hex('#050407'),
};

function tileRows() {
  const g = [];
  for (let y = 0; y < TH; y++) g.push(new Array(TW).fill('.'));
  const rect = (ch, x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = ch; };
  for (const r of ROOFS) rect('#', r.x0, r.top, r.x1, TH - 1);
  // vent shaft on B5: open for `depth` rows, Kit drops in and the exit takes him
  rect('.', VENT.x0, ROOFS[4].top, VENT.x1, ROOFS[4].top + VENT.depth - 1);
  // B3: crate steps up onto the shack roof, a perch above the lookout's beam
  for (const pl of PERCH) rect('=', pl.x0, pl.row, pl.x1, pl.row);
  return g.map((r) => r.join(''));
}

// ---------- painters ----------

// ---------- small dressing (all drawn into the static layers) ----------

// Invented Hanzi/Hangul-like characters, 7x7 strokes. None is a real character.
const GLYPHS7 = [
  ['###.###', '#.#.#.#', '###.###', '.......', '#######', '..#.#..', '.#..##.'],
  ['...#...', '#######', '.#...#.', '.#####.', '.#...#.', '.#####.', '#.....#'],
  ['#.#####', '#...#..', '#.#####', '#...#.#', '#.#####', '#...#..', '##.###.'],
  ['.##.##.', '#######', '...#...', '.#####.', '...#...', '#######', '..#.#..'],
  ['#####.#', '#...#.#', '#####.#', '#.....#', '#.###.#', '#.#.#.#', '#.###.#'],
  ['..#....', '#######', '.#..#..', '.####..', '#...#..', '...#.#.', '.##...#'],
  ['#.#.#.#', '#######', '...#...', '#######', '#.....#', '#.###.#', '#######'],
  ['.#...#.', '#######', '.#...#.', '.#####.', '...#...', '.#####.', '#..#..#'],
  ['...#...', '.#####.', '...#...', '#######', '..#.#..', '.#...#.', '#.....#'],
  ['##..###', '.#..#.#', '##..###', '.#....#', '####.##', '.#.#..#', '##..##.'],
];
// 5x5 versions for small painted boards
const GLYPHS5 = [
  ['#####', '#.#.#', '#####', '..#..', '#####'], ['..#..', '#####', '.#.#.', '#...#', '.###.'],
  ['#.###', '#..#.', '#.###', '#...#', '##.##'], ['##.##', '.###.', '..#..', '#####', '.#.#.'],
  ['#####', '#...#', '.###.', '..#..', '##.##'], ['.#.#.', '#####', '.#.#.', '.###.', '#.#.#'],
];
function glyph(L, gl, x, y, c, emit = -1, a = 255) {
  for (let j = 0; j < gl.length; j++) for (let i = 0; i < gl[j].length; i++) if (gl[j][i] === '#') {
    L.px(x + i, y + j, c, a);
    if (emit >= 0) L.aux(x + i, y + j, 0, emit);
  }
}

// Wall AC unit: casing with a lit top edge, round fan grille, side vents, drip tray and a stain running down the wall.
function wallAC(L, x, y, seed) {
  const body = hex('#4c4b54');
  L.rect(x - 1, y + 10, 2, 3, R.metalDark); L.rect(x + 13, y + 10, 2, 3, R.metalDark); // brackets
  L.line(x - 1, y + 12, x + 3, y + 10, R.metalDark); L.line(x + 14, y + 12, x + 10, y + 10, R.metalDark);
  L.noisy(x, y, 14, 10, body, 0.12, seed);
  L.rect(x, y, 14, 1, shade(body, 1.35)); L.rect(x, y + 9, 14, 1, shade(body, 0.6)); L.rect(x + 13, y, 1, 10, shade(body, 0.7));
  // fan grille: a ring with a hub
  for (let a = 0; a < 20; a++) { const t = a / 20 * Math.PI * 2; L.px(x + 5 + Math.round(Math.cos(t) * 3.4), y + 5 + Math.round(Math.sin(t) * 3.4), shade(body, 0.45)); }
  L.rect(x + 3, y + 5, 5, 1, shade(body, 0.55)); L.rect(x + 5, y + 3, 1, 5, shade(body, 0.55)); L.px(x + 5, y + 5, shade(body, 1.3));
  for (let j = 2; j < 8; j += 2) L.rect(x + 10, y + j, 3, 1, shade(body, 0.55)); // side vents
  L.rect(x - 1, y + 10, 16, 1, shade(R.metal, 1.2)); // drip tray
  L.px(x + 12, y + 11, hex('#5a5a66')); // drip
  for (let j = 0; j < 8 + (seed % 14); j++) if (hash2(x, y + j) < 0.8) L.px(x + 12, y + 12 + j, shade(R.faceDark, 0.9), 120);
  L.line(x + 1, y + 1, x - 4, y + 1, R.wire); L.line(x - 4, y + 1, x - 4, y + 14, R.wire); // refrigerant line into the wall
}

// Rooftop condenser: bigger box with a round fan on its face (the fan spins in drawDyn).
function condenser(L, x, base) {
  const body = hex('#4a4a52'), y = base - 16;
  stain(L, x, 20, base, true);
  L.rect(x + 1, base - 2, 2, 2, R.metalDark); L.rect(x + 17, base - 2, 2, 2, R.metalDark);
  L.noisy(x, y, 20, 14, body, 0.12, x);
  L.rect(x, y, 20, 1, shade(body, 1.4)); L.rect(x, y + 13, 20, 1, shade(body, 0.55)); L.rect(x + 19, y, 1, 14, shade(body, 0.7));
  for (let a = 0; a < 28; a++) { const t = a / 28 * Math.PI * 2; L.px(x + 7 + Math.round(Math.cos(t) * 5), y + 7 + Math.round(Math.sin(t) * 5), shade(body, 0.4)); }
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (i * i + j * j < 17) L.px(x + 7 + i, y + 7 + j, shade(body, 0.35));
  for (let j = 2; j < 12; j += 2) L.rect(x + 14, y + j, 4, 1, shade(body, 0.55));
  L.rect(x + 15, y - 3, 2, 3, R.pole); L.rect(x + 15, y - 3, 8, 1, R.pole); // pipe into the roof
  L.wet(x, y, 20, 1, 140);
  return { x: x + 7, y: y + 7 };
}

// A bank of condensers stacked on a steel stand (cols x rows); returns the fan centres for drawDyn.
function condenserBank(L, x, base, cols, rows) {
  const fans = [], cw = 21, ch = 17, standH = 3;
  const H_ = rows * ch + standH;
  // stand: two rails per tier, legs, cross brace
  for (const lx of [x, x + cols * cw]) { L.rect(lx, base - H_, 2, H_, shade(R.pole, 1.3)); L.rect(lx, base - H_, 1, H_, shade(R.pole, 1.7)); }
  for (let t = 0; t <= rows; t++) L.rect(x, base - standH - t * ch, cols * cw + 2, 2, shade(R.pole, t === rows ? 1.5 : 1.2));
  L.line(x + 2, base - 1, x + cols * cw, base - standH, R.pole);
  for (let t = 0; t < rows; t++) for (let c = 0; c < cols; c++) fans.push(condenser(L, x + 2 + c * cw, base - standH - t * ch - 1));
  // refrigerant lines bundled down the side and across the roof
  for (let k = 0; k < 3; k++) L.rect(x + cols * cw + 3 + k, base - H_ + 4, 1, H_ - 4, k === 1 ? R.metal : R.wire);
  L.rect(x + cols * cw + 3, base - 2, 14, 2, R.wire);
  stain(L, x - 1, cols * cw + 6, base);
  return fans;
}

// A dark wet patch on the roof under a prop, and a rust run down the slab edge under the heavier ones.
function stain(L, x, w, base, rust = false) {
  for (let i = -1; i <= w; i++) {
    const a = i < 0 || i === w ? 70 : 130;
    L.px(x + i, base, shade(R.faceDark, 0.9), a); L.px(x + i, base + 1, shade(R.faceDark, 0.9), a * 0.6);
  }
  if (rust) for (let j = 0; j < 4 + (x % 4); j++) L.px(x + Math.floor(w / 2), base + 3 + j, R.rust, 150 - j * 20);
}

// Low pipe railing along the back of a roof: posts with caps, two thin rails, rain catching the top one.
function railing(L, x0, x1, base) {
  for (let x = x0; x <= x1; x += 14) { L.rect(x, base - 11, 1, 11, shade(R.pole, 1.35)); L.px(x, base - 12, shade(R.metal, 1.5)); stain(L, x, 1, base); }
  L.rect(x0, base - 11, x1 - x0 + 1, 1, shade(R.pole, 1.25)); L.rect(x0, base - 6, x1 - x0 + 1, 1, R.pole);
  L.wet(x0, base - 11, x1 - x0 + 1, 1, 150);
}

// Electric meters: a cluster of grey boxes with dials and a conduit up to the roof line.
function meters(L, x, y, n) {
  for (let k = 0; k < n; k++) {
    const bx = x + k * 7, c = hex('#55545c');
    L.rect(bx, y, 6, 9, shade(c, 0.85)); L.rect(bx, y, 6, 1, shade(c, 1.3)); L.rect(bx + 5, y, 1, 9, shade(c, 0.6));
    L.rect(bx + 1, y + 2, 4, 3, hex('#2a2a2e')); L.px(bx + 2, y + 3, hex('#9a9a8a')); L.px(bx + 3, y + 3, hex('#9a9a8a'));
    L.px(bx + 2, y + 7, shade(c, 0.5));
    L.rect(bx + 2, y - 4, 1, 4, R.wire);
  }
  L.rect(x - 1, y - 5, n * 7 + 1, 1, R.wire);
}

// Paper notice taped to a wall: pale sheet, lines of tiny "text", a curling corner, rain-darkened bottom.
function notice(L, x, y, w, h, seed) {
  const paper = hex('#6e6a62'), r = rng(seed);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (i === w - 1 && j === 0) continue;
    L.px(x + i, y + j, shade(paper, 0.8 + hash2(x + i, y + j) * 0.15 - (j > h - 3 ? 0.18 : 0)));
  }
  L.px(x + w - 2, y + 1, shade(paper, 1.15)); // curl
  if (r() < 0.5) glyph(L, GLYPHS5[r.int(0, GLYPHS5.length - 1)].map((s) => s.slice(0, Math.min(5, w - 2))), x + 1, y + 1, hex('#6a2a2a'), -1, 200);
  for (let j = (h > 9 ? 7 : 2); j < h - 1; j += 2) {
    let i = 1;
    while (i < w - 2) { const len = r.int(1, 3); L.rect(x + i, y + j, Math.min(len, w - 1 - i), 1, hex('#34302e'), 170); i += len + 1; }
  }
}

function pottedPlant(L, x, base, seed) {
  stain(L, x, 10, base);
  const r = rng(seed), styro = r() < 0.5;
  const pw = styro ? 12 : 7, ph = styro ? 5 : 6;
  const pot = styro ? hex('#7a7672') : hex('#5a3428');
  for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) {
    const inset = styro ? 0 : (j > ph - 3 ? 1 : 0);
    if (i < inset || i >= pw - inset) continue;
    L.px(x + i, base - ph + j, shade(pot, (j === 0 ? 1.25 : 0.85) + hash2(x + i, j) * 0.1 - i / pw * 0.15));
  }
  // leaves: little 2-3 px blades fanning up from the soil, two greens
  const g1 = hex('#2f4a2c'), g2 = hex('#4a6a3a');
  const n = styro ? 16 : 9, hgt = r.int(6, 13);
  for (let k = 0; k < n; k++) {
    const sx = x + 1 + r.int(0, pw - 2), lean = (r() - 0.5) * 1.6, len = r.int(3, hgt);
    for (let s = 0; s < len; s++) {
      const lx = Math.round(sx + lean * s), ly = base - ph - 1 - s;
      L.px(lx, ly, s > len - 2 ? g2 : shade(g1, 0.8 + hash2(lx, ly) * 0.4));
      if (s === len - 1 && r() < 0.6) L.px(lx + (lean > 0 ? 1 : -1), ly, g2);
    }
  }
}

function stool2(L, x, base, c) {
  stain(L, x, 7, base);
  L.rect(x, base - 7, 7, 1, shade(c, 1.3)); L.rect(x, base - 6, 7, 1, c);
  L.rect(x + 1, base - 5, 1, 5, shade(c, 0.85)); L.rect(x + 5, base - 5, 1, 5, shade(c, 0.7));
  L.rect(x + 2, base - 3, 3, 1, shade(c, 0.6));
}
function bucket(L, x, base, c) {
  stain(L, x, 7, base);
  for (let j = 0; j < 7; j++) L.rect(x + (j > 4 ? 1 : 0), base - 7 + j, 7 - (j > 4 ? 2 : 0), 1, shade(c, 0.75 + (j === 0 ? 0.4 : 0)));
  L.rect(x + 1, base - 6, 5, 1, shade(c, 0.4)); // dark water inside the rim
  L.wet(x + 1, base - 6, 5, 1, 200);
  L.line(x, base - 7, x + 3, base - 10, R.wire); L.line(x + 3, base - 10, x + 6, base - 7, R.wire);
}
function gasCan(L, x, base) {
  stain(L, x, 7, base, true);
  const c = hex('#6a2a2c');
  for (let j = 0; j < 14; j++) for (let i = 0; i < 7; i++) {
    const rnd = j < 2 && (i === 0 || i === 6);
    if (rnd) continue;
    L.px(x + i, base - 14 + j, shade(c, 0.7 + (i === 1 ? 0.4 : 0) + (j % 6 === 3 ? -0.15 : 0)));
  }
  L.rect(x + 2, base - 17, 3, 3, hex('#6a6a70')); L.px(x + 5, base - 16, hex('#8a8a90'));
  L.rect(x + 1, base - 8, 5, 2, hex('#7a7468'));
}
function binBag(L, x, base, w) {
  stain(L, x, w, base);
  const c = hex('#18171c');
  for (let i = 0; i < w; i++) {
    const hh = Math.round(Math.sin((i + 0.5) / w * Math.PI) * 8 + 1 + hash2(x + i, 3) * 1.5);
    for (let j = 0; j < hh; j++) L.px(x + i, base - 1 - j, shade(c, 1 + (j === hh - 1 ? 1.6 : 0) + hash2(x + i, j) * 0.4));
  }
  L.rect(x + Math.floor(w / 2), base - 11, 1, 2, c); L.px(x + Math.floor(w / 2) - 1, base - 12, c); L.px(x + Math.floor(w / 2) + 1, base - 12, c);
  L.wet(x, base - 8, w, 2, 170);
}
function cardboard(L, x, base, w, h) {
  stain(L, x, w, base);
  const c = hex('#5a4634');
  L.noisy(x, base - h, w, h, c, 0.1, x);
  L.rect(x, base - h, w, 1, shade(c, 1.3)); L.rect(x + Math.floor(w / 2), base - h, 1, h, shade(c, 0.7));
  L.rect(x, base - Math.floor(h / 2), w, 1, shade(c, 0.85)); // tape
  L.rect(x + w - 1, base - h, 1, h, shade(c, 0.6));
  L.rect(x + 2, base - h + 2, 3, 1, hex('#2a2420'));
  for (let i = 0; i < w; i++) if (hash2(x + i, base) < 0.5) L.px(x + i, base - 1, shade(c, 0.55)); // soggy bottom
}
function bottles(L, x, base) {
  stain(L, x, 11, base);
  const cols = [hex('#2a4a34'), hex('#4a3a24'), hex('#2a4a34'), hex('#5a5a62')];
  for (let k = 0; k < 4; k++) {
    const bx = x + k * 3, c = cols[k], hgt = 6 + (k % 2);
    L.rect(bx, base - hgt + 2, 2, hgt - 2, c); L.px(bx, base - hgt + 1, c); L.px(bx, base - hgt, shade(c, 1.4)); L.px(bx, base - hgt + 3, shade(c, 1.9));
  }
}
// Satellite dish on a wall bracket.
function dish(L, x, y, dir = 1) {
  const c = hex('#6a6a72');
  for (let k = 0; k < 9; k++) {
    const hw = Math.round(Math.sqrt(Math.max(0, 16 - (k - 4) ** 2)) * 0.6);
    L.rect(x + dir * (hw > 1 ? 0 : 1), y + k, 1, 1, shade(c, 1.2));
    for (let i = 1; i <= hw; i++) L.px(x + dir * i, y + k, shade(c, 0.95 - i * 0.12));
  }
  L.line(x + dir, y + 4, x + dir * 6, y + 4, R.pole); L.rect(x + dir * 6, y + 3, 1, 3, shade(R.pole, 1.3));
  L.rect(x - dir * 1, y + 4, 1, 8, R.pole); L.rect(x - dir * 3, y + 11, 4, 1, R.pole);
  L.line(x - dir, y + 9, x - dir * 5, y + 14, R.wire);
  L.wet(x, y, 1, 9, 120);
}
function folding(L, x, base) {
  const c = hex('#3a4a54');
  L.line(x, base - 1, x + 6, base - 12, c); L.line(x + 6, base - 1, x, base - 12, shade(c, 0.8));
  L.rect(x - 1, base - 7, 8, 1, shade(c, 1.3)); L.rect(x, base - 14, 6, 3, shade(c, 0.9));
}
function broom(L, x, base) {
  L.line(x, base - 22, x + 5, base - 6, hex('#5a4a34'));
  for (let i = 0; i < 6; i++) L.line(x + 4 + i - 2, base - 6, x + 3 + i - 2 + (i - 2), base - 1, hex('#6a5a3a'));
}

// Window on a tenement face. Kinds: lit (warm interior with curtain and things inside), dark (curtains, blinds or a
// reflection), and an HK-style iron cage over either.
function tenementWindow(L, wx, fy, isLit, seed) {
  const r = rng(seed * 7 + 3), WW = 12, WH = 14;
  // concrete surround: lit top and left edge, shadowed bottom and right, then a deep recess
  L.rect(wx - 2, fy - 2, WW + 4, WH + 4, shade(FACE, 0.9));
  L.rect(wx - 2, fy - 2, WW + 4, 1, shade(FACE, 1.45)); L.rect(wx - 2, fy - 2, 1, WH + 4, shade(FACE, 1.25));
  L.rect(wx + WW + 1, fy - 1, 1, WH + 3, shade(FACE, 0.6));
  L.rect(wx - 1, fy - 1, WW + 2, WH + 2, shade(R.faceDark, 0.55));
  const curtain = r.pick([hex('#5a2e30'), hex('#2e4a4a'), hex('#4a4a2a'), hex('#4a3a52')]);
  const kind = isLit ? r.int(0, 3) : r.int(0, 3);
  const curtL = r.int(2, 4), curtR = r() < 0.5 ? r.int(2, 4) : 0;
  for (let j = 0; j < WH; j++) for (let i = 0; i < WW; i++) {
    const x = wx + i, y = fy + j;
    if (i === 6 || j === 6) { L.px(x, y, shade(R.lip, 0.55)); continue; } // mullions
    const n = hash2(x, y);
    if (isLit) {
      let c = shade(R.warm, 0.72 + n * 0.2 + (j < 6 ? 0.08 : 0)), e = 160;
      if (i < curtL || i >= WW - curtR) { c = shade(mix(curtain, R.warm, 0.35), 0.7 + ((i + j * 0.2) % 2 < 1 ? 0.15 : 0)); e = 70; }
      else if (kind === 0 && j > 9) { c = shade(hex('#3a2a20'), 0.9); e = 20; }              // a shelf / sofa back
      else if (kind === 1 && j >= 1 && j <= 4 && i >= 7 && i <= 9) { c = hex('#f8d8a0'); e = 255; } // lamp shade
      else if (kind === 2 && i >= 7 && i <= 9 && j >= 3) { c = shade(hex('#2a1e1a'), 1); e = 10; }  // someone standing
      else if (kind === 3 && j % 3 === 0) { c = shade(R.warm, 0.45); e = 80; }                  // blinds
      L.px(x, y, c); L.aux(x, y, 0, e);
    } else {
      let c = shade(C.windowDim, 0.72 + n * 0.22);
      if (kind === 0 && (i < curtL || i >= WW - curtR)) c = shade(mix(curtain, C.windowDim, 0.55), 0.85 + ((i) % 2) * 0.12);
      else if (kind === 1 && j % 2 === 0) c = shade(C.windowDim, 1.05);
      else if (kind === 2 && (i + j) % 9 === 0) c = shade(C.windowDim, 1.35); // rain-lit reflection streak
      L.px(x, y, c);
    }
  }
  if (kind === 2 && isLit) { L.rect(wx + 7, fy + 2, 3, 1, hex('#2a1e1a')); L.aux(wx + 7, fy + 2, 0, 10); } // head
  // sill + the water stain it leaves
  L.rect(wx - 2, fy + WH, WW + 4, 1, shade(R.slab, 1.15)); L.rect(wx - 2, fy + WH + 1, WW + 4, 1, shade(R.faceDark, 0.9));
  for (const sx of [wx + r.int(0, 3), wx + r.int(7, 11)]) {
    const len = r.int(5, 22);
    for (let j = 0; j < len; j++) if (hash2(sx, j) < 0.85) L.px(sx, fy + WH + 2 + j, shade(R.faceDark, 0.85), 140 - j * 4);
  }
  // iron cage, sometimes with a potted plant and a bucket in it
  if (r() < 0.38) {
    const cx0 = wx - 2, cx1 = wx + WW + 1, cy0 = fy - 3, cy1 = fy + WH + 3;
    const iron = shade(R.metal, 1.25);
    for (let x = cx0; x <= cx1; x += 2) L.rect(x, cy0, 1, cy1 - cy0, iron, 220);
    L.rect(cx0, cy0, cx1 - cx0 + 1, 1, shade(iron, 1.35)); L.rect(cx0, cy1, cx1 - cx0 + 1, 1, shade(iron, 1.2));
    L.rect(cx0, fy + 6, cx1 - cx0 + 1, 1, iron, 200);
    L.wet(cx0, cy0, cx1 - cx0 + 1, 1, 150);
    if (r() < 0.6) {
      const g = hex('#2f4a2c');
      L.rect(wx + 1, cy1 - 3, 4, 3, hex('#5a3428'));
      for (let k = 0; k < 6; k++) L.px(wx + 1 + (k % 4), cy1 - 4 - (k >> 1), k % 2 ? g : hex('#4a6a3a'));
    }
  }
}

const FACE = hex('#3d3739'); // tenement concrete: a neutral grey-brown, so the sign colors do the tinting
function building(L, r, seed, lit) {
  const x0 = px(r.x0), x1 = px(r.x1 + 1), top = px(r.top), rnd = rng(seed);
  const w = x1 - x0;
  const tiled = seed % 14 === 4; // one or two buildings are clad in small square tiles
  const panelW = 26 + (seed % 3) * 6;
  // face: stained concrete with floor bands, panel seams (or a tile grid), blotchy grime that gets darker lower down
  for (let y = top; y < RH; y++) for (let x = x0; x < x1; x++) {
    const n = hash2(x, y), fy = (y - top) % 38;
    const blot = hash2(Math.floor((x + seed * 13) / 11), Math.floor(y / 9));
    const panel = [0.86, 0.97, 1.07, 0.92][Math.floor(hash2(Math.floor((x - x0) / panelW), seed) * 4)];
    let k = (0.8 + n * 0.2) * (0.82 + blot * 0.3) * panel * (1 - Math.max(0, (y - top - 60) / 400));
    if (tiled) { if ((x - x0) % 4 === 0 || (y - top) % 4 === 0) k *= 0.84; else if ((x - x0) % 4 === 1 && (y - top) % 4 === 1) k *= 1.08; }
    else if ((x - x0) % panelW === 0) k *= 0.78;
    else if ((x - x0) % panelW === 1) k *= 1.06;
    let c = shade(FACE, k);
    if (fy === 35) c = shade(R.slab, 1.4);          // floor ledge, lit top
    else if (fy === 36) c = shade(R.slab, 0.85);
    else if (fy === 37) c = shade(R.faceDark, 0.8); // its shadow
    if (x - x0 < 2 || x1 - x < 3) c = shade(R.faceDark, 0.8 + n * 0.2); // dark corners at the gaps
    L.px(x, y, c);
  }
  // patched render: slightly different rectangles where the wall was repaired
  for (let k = 0; k < w / 70; k++) {
    const px0 = x0 + rnd.int(4, w - 30), py0 = top + rnd.int(12, RH - top - 20), pw = rnd.int(10, 26), ph = rnd.int(6, 16);
    const kk = rnd() < 0.5 ? 0.9 : 1.07;
    for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) if (hash2(px0 + i, py0 + j) < 0.93) L.px(px0 + i, py0 + j, shade(FACE, kk * (0.84 + hash2(px0 + i, py0 + j) * 0.15)));
  }
  // cracks: short dark random walks
  for (let k = 0; k < w / 45; k++) {
    let cx = x0 + rnd.int(6, w - 6), cy = top + rnd.int(12, RH - top - 10);
    for (let s = 0; s < rnd.int(5, 14); s++) { L.px(cx, cy, shade(R.faceDark, 0.7)); cy++; if (rnd() < 0.5) cx += rnd() < 0.5 ? -1 : 1; }
  }
  // rain streaks under the slab
  for (let k = 0; k < w / 5; k++) {
    const sx = x0 + rnd.int(2, w - 3), len = rnd.int(8, 60);
    for (let j = 0; j < len; j++) if (hash2(sx, j + seed) < 0.75) L.px(sx, top + 7 + j, shade(R.faceDark, 0.9), 150 - j * 1.5);
  }
  // conduit: one horizontal run per floor with brackets, a cable bundle dropping from the roof line
  for (let fy = top + 16; fy < RH - 10; fy += 38) {
    if (rnd() < 0.4) continue;
    const cy = fy + 18, cx0 = x0 + rnd.int(4, 40), cx1 = Math.min(x1 - 6, cx0 + rnd.int(60, 180));
    L.rect(cx0, cy, cx1 - cx0, 1, shade(R.pole, 1.35)); L.rect(cx0, cy + 1, cx1 - cx0, 1, shade(R.pole, 0.9));
    for (let x = cx0 + 3; x < cx1; x += 11) L.rect(x, cy - 1, 1, 3, shade(R.metal, 1.2));
  }
  const bx = x0 + rnd.int(20, w - 30);
  for (let k = 0; k < 3; k++) L.cable(bx + k * 2, top + 8, bx + k * 2 + rnd.int(-3, 3), RH, 2, R.wire);
  // windows: rows under the roof, mostly dark, the odd one lit
  let wi = 0;
  const wins = [];
  for (let fy = top + 20; fy < RH - 10; fy += 38) {
    for (let wx = x0 + 12 + (seed % 3) * 4; wx < x1 - 22; wx += 34) {
      wi++;
      tenementWindow(L, wx, fy, lit.includes(wi), seed * 100 + wi);
      wins.push({ x: wx, y: fy, lit: lit.includes(wi) });
      const roll = rnd();
      if (roll < 0.28) wallAC(L, wx + 16, fy + 3 + rnd.int(0, 6), seed + wi);
      else if (roll < 0.36) notice(L, wx + 16, fy + 4, 6, 8, seed + wi);
    }
  }
  // electric meters near the top of each face
  meters(L, x0 + 8 + (seed * 17) % Math.max(1, w - 60), top + 12, 2 + (seed % 3));
  // drain pipe on one side, with joints, brackets and an offset bend under the slab
  const pxp = rnd() < 0.5 ? x0 + 4 : x1 - 6;
  L.rect(pxp - 2, top + 6, 2, 3, shade(R.pole, 1.3)); L.rect(pxp, top + 8, 2, 2, shade(R.pole, 1.3));
  L.rect(pxp, top + 9, 2, RH - top, shade(R.pole, 1.2)); L.rect(pxp, top + 9, 1, RH - top, shade(R.pole, 1.5));
  for (let y = top + 20; y < RH; y += 26) { L.rect(pxp - 1, y, 4, 2, shade(R.pole, 1.45)); L.px(pxp + 3, y + 1, R.metalDark); }
  // roof slab: wet top surface, lit lip, thick edge
  L.rect(x0, top, w, 2, R.roofTop);
  L.rect(x0, top, w, 1, shade(R.roofTop, 1.3));   // rain catching the parapet edge
  L.rect(x0, top + 2, w, 1, shade(R.lip, 1.3));
  L.noisy(x0, top + 3, w, 5, R.slab, 0.15, seed);
  L.rect(x0, top + 3, w, 1, shade(R.slab, 0.7));    // shadow under the lip
  L.rect(x0, top + 8, w, 1, R.faceDark);
  L.wet(x0, top, w, 3, 235, top);
  L.wet(x0, top + 3, w, 5, 150, top);
  // rooftop puddle glints
  for (let k = 0; k < w / 26; k++) {
    const sx = x0 + rnd.int(4, w - 30), pw = rnd.int(10, 30);
    for (let i = 0; i < pw; i++) {
      const edge = i === 0 || i === pw - 1;
      L.px(sx + i, top, shade(R.roofTop, edge ? 0.8 : 0.5)); L.wet(sx + i, top, 1, 1, 255, top);
      if (!edge) { L.px(sx + i, top + 1, shade(R.roofTop, 0.6)); L.wet(sx + i, top + 1, 1, 1, 255, top); }
    }
  }
  // slab face: expansion joints, chipped corners showing darker aggregate, moss in the joints
  for (let x = x0 + 10 + seed % 7; x < x1 - 4; x += 22 + (x % 5)) {
    L.rect(x, top + 3, 1, 5, shade(R.slab, 0.6));
    if (hash2(x, seed) < 0.4) { L.px(x + 1, top + 3, shade(R.faceDark, 0.9)); L.px(x + 2, top + 3, shade(R.faceDark, 0.9)); L.px(x + 1, top + 4, shade(R.faceDark, 0.9)); }
    if (hash2(x, seed + 1) < 0.35) { L.px(x - 1, top + 7, hex('#2a3a28')); L.px(x, top + 7, hex('#33452e')); }
  }
  return wins;
}

function fence(L, x0, x1, base, h) {
  // chain link: sparse diamond pattern between posts, top rail
  for (let x = x0; x <= x1; x++) for (let y = base - h; y < base; y++) {
    const u = (x + y) % 5, v = (x - y + 500) % 5;
    if (u === 0 || v === 0) L.px(x, y, R.fence, 110);
  }
  L.rect(x0, base - h - 1, x1 - x0 + 1, 1, shade(R.fence, 1.2));
  for (let x = x0; x <= x1; x += 18) L.rect(x, base - h - 1, 1, h + 1, shade(R.pole, 1.3));
}

function shack(L, x, w, base, h, opts = {}) {
  const top = base - h;
  // corrugated walls
  for (let y = top; y < base; y++) for (let i = 0; i < w; i++) {
    const rib = (i % 4) === 0;
    L.px(x + i, y, shade(rib ? R.metalDark : R.metal, 0.75 + hash2(x + i, y) * 0.2));
  }
  // rust streaks
  for (let i = 2; i < w; i += 7) for (let y = top + 2; y < top + 4 + (i * 7) % 20; y++) L.px(x + i, y, R.rust, 120);
  // overhanging sloped roof
  const over = 10;
  for (let k = 0; k < 7; k++) {
    const y = top - 7 + k;
    for (let i = -over + Math.floor(k / 2); i < w + over - Math.floor(k / 2) * 0 + (k > 4 ? 0 : 0); i++) {
      const rib = ((i + 40) % 3) === 0;
      L.px(x + i, y, shade(rib ? R.metalDark : hex('#3a3440'), 0.85 + k * 0.04));
    }
  }
  L.rect(x - over, top, w + over * 2, 1, R.faceDark);
  L.wet(x - over, top - 7, w + over * 2, 1, 120);
  // eave front lip with rust, drips hanging off the corrugation ends
  L.rect(x - over, top - 1, w + over * 2, 1, shade(hex('#3a3440'), 1.35));
  for (let i = -over; i < w + over; i += 3) {
    if (hash2(x + i, top) < 0.3) for (let j = 0; j < 3; j++) L.px(x + i, top - 3 + j, R.rust, 160);
    if (hash2(i, x) < 0.22) { L.px(x + i, top + 1, hex('#8a90a8')); L.wet(x + i, top + 1, 1, 1, 255); if (hash2(i, top) < 0.5) L.px(x + i, top + 2, hex('#6a7088'), 160); }
  }
  if (opts.door) {
    const dx = x + opts.door;
    L.rect(dx, base - 22, 11, 22, shade(R.wood, 0.8));
    L.rect(dx, base - 22, 11, 1, R.faceDark); L.rect(dx + 10, base - 22, 1, 22, R.faceDark);
    L.px(dx + 2, base - 11, hex('#6a6a70'));
  }
  if (opts.window !== undefined) {
    const wx = x + opts.window, wy = top + 7;
    L.rect(wx - 1, wy - 1, 16, 13, R.faceDark);
    for (let j = 0; j < 11; j++) for (let i = 0; i < 14; i++) {
      if (opts.lit) {
        const slat = j % 2 === 1;
        L.px(wx + i, wy + j, shade(slat ? shade(R.warm, 0.6) : R.warm, 0.8 + hash2(wx + i, wy + j) * 0.3));
        L.aux(wx + i, wy + j, 0, slat ? 120 : 220);
      } else L.px(wx + i, wy + j, shade(C.windowDim, 0.8));
    }
    L.rect(wx + 6, wy, 1, 11, R.faceDark);
    L.rect(wx - 2, wy + 11, 18, 1, shade(R.slab, 1.1));
    // a curtain rod and a pot on the sill
    if (opts.lit) { L.rect(wx, wy + 1, 3, 9, shade(hex('#6a3a3a'), 0.9)); L.aux(wx, wy + 1, 0, 60); L.rect(wx + 11, wy + 8, 2, 2, hex('#3a2a20')); L.aux(wx + 11, wy + 8, 0, 0); }
    L.rect(wx + 1, wy + 9, 3, 2, hex('#5a3428')); L.px(wx + 2, wy + 8, hex('#4a6a3a')); L.px(wx + 1, wy + 7, hex('#2f4a2c')); L.px(wx + 3, wy + 7, hex('#4a6a3a'));
  }
  // gutter under the eave with a downpipe at the far end
  L.rect(x - over + 1, top + 1, w + over * 2 - 2, 2, shade(R.metal, 0.9)); L.rect(x - over + 1, top + 1, w + over * 2 - 2, 1, shade(R.metal, 1.3));
  const dp = x + w + over - 4;
  L.rect(dp, top + 3, 2, h - 3, shade(R.pole, 1.3)); L.rect(dp, base - 2, 4, 2, shade(R.pole, 1.3));
  for (let y = top + 10; y < base - 4; y += 14) L.rect(dp - 1, y, 4, 1, shade(R.pole, 1.6));
  // paper notices and a breaker box with conduit up to the eave, kept clear of the door and window
  const r = rng(x + w);
  const free = (fx, fw) => !(opts.door !== undefined && fx + fw > x + opts.door - 2 && fx < x + opts.door + 13)
    && !(opts.window !== undefined && fx + fw > x + opts.window - 3 && fx < x + opts.window + 17);
  let placed = 0;
  for (let t = 0; t < 12 && placed < 3; t++) {
    const fx = x + r.int(3, w - 12), fw = r.int(5, 8);
    if (!free(fx, fw)) continue;
    notice(L, fx, top + r.int(6, Math.max(7, h - 20)), fw, r.int(7, 10), x + t);
    placed++;
  }
  for (let t = 0; t < 12; t++) {
    const bx = x + r.int(2, w - 10);
    if (!free(bx, 8) || h < 30) continue;
    const by = top + 10, c = hex('#4e4e56');
    L.rect(bx, by, 8, 11, shade(c, 0.85)); L.rect(bx, by, 8, 1, shade(c, 1.35)); L.rect(bx + 7, by, 1, 11, shade(c, 0.6));
    L.rect(bx + 2, by + 3, 4, 1, hex('#2a2a2e')); L.rect(bx + 2, by + 6, 4, 1, hex('#2a2a2e')); L.px(bx + 6, by + 5, hex('#6a2a2a'));
    L.rect(bx + 3, top + 1, 2, by - top - 1, shade(R.pole, 1.25));
    // yellow-and-black warning label
    for (let i = 0; i < 4; i++) L.px(bx + 2 + i, by + 9, i % 2 ? hex('#1a1a1a') : hex('#8a7a30'));
    break;
  }
  // a painted board over the door with two invented characters
  if (opts.door !== undefined) {
    const sx = x + opts.door - 2, sy = base - 31;
    L.rect(sx, sy, 15, 8, hex('#5a5048')); L.rect(sx, sy, 15, 1, hex('#706660')); L.rect(sx, sy + 7, 15, 1, hex('#2a2622'));
    glyph(L, GLYPHS5[(x >> 3) % GLYPHS5.length].map((s) => s), sx + 2, sy + 1, hex('#6a2424'), -1, 230);
    glyph(L, GLYPHS5[(x >> 2) % GLYPHS5.length].map((s) => s), sx + 8, sy + 1, hex('#6a2424'), -1, 230);
    // caged bulb over the door, off
    L.rect(x + opts.door + 12, base - 20, 3, 3, hex('#3a3a3a')); L.px(x + opts.door + 13, base - 19, hex('#6a6050'));
  }
}

function waterTank(L, cx, base, tw, th, legH) {
  const x = cx - tw / 2, ty = base - legH - th;
  // legs with cross bracing
  for (const lx of [x + 2, x + tw - 4, x + tw / 2 - 1]) L.rect(Math.round(lx), base - legH, 2, legH, R.pole);
  for (let k = 0; k < legH; k++) {
    const t = k / legH;
    L.px(Math.round(x + 3 + t * (tw / 2 - 4)), base - legH + k, R.pole);
    L.px(Math.round(x + tw - 4 - t * (tw / 2 - 4)), base - legH + k, R.pole);
  }
  L.rect(Math.round(x), base - legH, tw, 2, shade(R.pole, 1.2));
  // barrel body
  for (let y = 0; y < th; y++) for (let i = 0; i < tw; i++) {
    const edge = Math.min(i, tw - 1 - i);
    const stave = i % 5 === 0;
    let c = shade(stave ? R.tankBand : R.tank, 0.75 + Math.min(1, edge / 6) * 0.25 + hash2(cx + i, y) * 0.1);
    if (y % 9 === 4) c = R.tankBand;
    L.px(Math.round(x + i), ty + y, c);
  }
  // conical roof
  for (let k = 0; k < 7; k++) {
    const inset = Math.round(k * (tw / 2 - 2) / 7);
    L.rect(Math.round(x + inset - 1), ty - 7 + k, tw - inset * 2 + 2, 1, shade(R.tank, 1.1 - (6 - k) * 0.03));
  }
  L.rect(Math.round(cx), ty - 9, 1, 3, R.pole);
  L.wet(Math.round(x - 1), ty - 7, tw + 2, 1, 110);
  // rivets along the bands, a lit rim on the left, a spill stain, the outlet pipe with a valve wheel
  for (let y = 4; y < th; y += 9) for (let i = 2; i < tw - 2; i += 3) L.px(Math.round(x + i), ty + y - 1, shade(R.tank, 1.35));
  L.rect(Math.round(x), ty, 1, th, shade(R.tank, 1.3));
  for (let k = 0; k < 3; k++) { const sx = Math.round(x + 4 + k * tw / 4); for (let j = 0; j < th - 4; j++) if (hash2(sx, j) < 0.7) L.px(sx, ty + 2 + j, shade(R.tankBand, 0.9), 130); }
  const ox = Math.round(x + tw / 2 - 6);
  L.rect(ox, ty + th, 2, legH, shade(R.metal, 1.1)); L.rect(ox, base - 2, 8, 2, shade(R.metal, 1.1));
  L.rect(ox - 2, ty + th + 5, 6, 1, shade(R.metal, 1.4)); L.rect(ox, ty + th + 3, 2, 5, shade(R.metal, 1.4)); L.px(ox + 1, ty + th + 5, hex('#6a2a2a'));
  stain(L, Math.round(x), tw, base, true);
  // ladder
  for (let y = ty + 2; y < base; y += 3) L.rect(Math.round(x + tw - 7), y, 4, 1, shade(R.pole, 1.3));
  L.rect(Math.round(x + tw - 7), ty + 2, 1, base - ty - 2, R.pole); L.rect(Math.round(x + tw - 4), ty + 2, 1, base - ty - 2, R.pole);
}

function antenna(L, x, base, h) {
  L.rect(x, base - h, 1, h, shade(R.pole, 1.3));
  for (let k = 0; k < 4; k++) {
    const y = base - h + 3 + k * 5, hw = 10 - k * 2;
    L.rect(x - hw, y, hw * 2 + 1, 1, shade(R.pole, 1.3));
    for (let i = -hw; i <= hw; i += 3) L.px(x + i, y + 1, R.pole);
  }
  // guy wires
  L.line(x, base - h + 4, x - 14, base, R.wire, 160); L.line(x, base - h + 4, x + 14, base, R.wire, 160);
}

function scaffold(L, x, top, bottom, w) {
  // lattice tower: angle-iron uprights with a lit edge, rungs, x bracing, bolted gussets at every joint
  L.rect(x - 1, top, 2, bottom - top, shade(R.pole, 1.3)); L.rect(x - 1, top, 1, bottom - top, shade(R.pole, 1.7));
  L.rect(x + w, top, 2, bottom - top, shade(R.pole, 1.15));
  for (let y = top; y < bottom; y += 12) {
    L.rect(x, y, w + 1, 1, shade(R.pole, 1.4)); L.rect(x, y + 1, w + 1, 1, shade(R.pole, 0.8));
    for (let k = 0; k < 12 && y + k < bottom; k++) {
      L.px(x + Math.round(k / 12 * w), y + k, shade(R.pole, 1.15));
      L.px(x + w - Math.round(k / 12 * w), y + k, R.pole);
    }
    L.rect(x - 1, y - 1, 3, 3, shade(R.pole, 1.5)); L.rect(x + w - 1, y - 1, 3, 3, shade(R.pole, 1.3));
    L.px(x, y, shade(R.metal, 2)); L.px(x + w, y, shade(R.metal, 1.8));
    L.rect(x + Math.floor(w / 2) - 1, y + 5, 3, 3, shade(R.pole, 1.3)); // where the braces cross
    L.wet(x - 1, y, w + 3, 1, 110);
  }
}

function neonSign(L, s) {
  const n = NEON[s.kind];
  const x = Math.round(s.x - s.w / 2), y = Math.round(s.y - s.h / 2);
  // scaffold rising out of the fog behind the sign, with an arm to the sign
  const sx = x + s.w + 3;
  scaffold(L, sx, y - 14, RH, 8);
  L.rect(x - 2, y - 3, s.w + 12, 1, shade(R.pole, 1.4));
  L.rect(x - 2, y + s.h + 2, s.w + 12, 1, shade(R.pole, 1.4));
  // mounting brackets with bolts, a transformer box on the scaffold and its conduit
  for (const by of [y + 4, y + s.h - 6]) { L.rect(x + s.w + 2, by, 4, 2, shade(R.metal, 1.2)); L.px(x + s.w + 3, by, shade(R.metal, 1.7)); }
  L.rect(sx + 1, y + s.h + 6, 7, 9, hex('#2a282e')); L.rect(sx + 1, y + s.h + 6, 7, 1, shade(R.metal, 1.4));
  L.px(sx + 3, y + s.h + 9, hex('#6a6a60')); L.rect(sx + 2, y + s.h + 12, 5, 1, hex('#5a5a52'));
  L.line(sx + 4, y + s.h + 3, sx + 4, y + s.h + 6, R.wire);
  // box: steel casing with a lit top edge and rivets, then tubes
  L.rect(x - 3, y - 3, s.w + 6, s.h + 6, hex('#1c1a20'));
  L.rect(x - 3, y - 3, s.w + 6, 1, shade(R.metal, 1.4)); L.rect(x - 3, y + s.h + 2, s.w + 6, 1, hex('#0c0b0e'));
  for (let k = y; k < y + s.h; k += 6) { L.px(x - 3, k, shade(R.metal, 1.6)); L.px(x + s.w + 2, k, shade(R.metal, 1.6)); }
  L.rect(x - 2, y - 2, s.w + 4, s.h + 4, hex('#141218'));
  L.rect(x - 1, y - 1, s.w + 2, 1, s.kind === 'teal' ? shade(n.tube, 0.7) : shade(n.tube, 0.8)); L.emit(x - 1, y - 1, s.w + 2, 1, 255);
  L.rect(x - 1, y + s.h, s.w + 2, 1, shade(n.tube, 0.8)); L.emit(x - 1, y + s.h, s.w + 2, 1, 255);
  L.rect(x - 1, y, 1, s.h, shade(n.tube, 0.8)); L.emit(x - 1, y, 1, s.h, 255);
  L.rect(x + s.w, y, 1, s.h, shade(n.tube, 0.8)); L.emit(x + s.w, y, 1, s.h, 255);
  // dim panel, then invented characters drawn as real strokes, one per cell
  for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) { L.px(x + i, y + j, shade(n.glow, 0.85 + ((i + j) % 2) * 0.1)); L.aux(x + i, y + j, 0, 70); }
  const cells = Math.floor(s.h / 8), gy0 = y + Math.floor((s.h - cells * 8 + 1) / 2), gx = x + Math.floor((s.w - 7) / 2);
  const r = rng(s.seed);
  s.cells = [];
  let last = -1;
  for (let c = 0; c < cells; c++) {
    let gi = (r.int(0, 99) + s.seed * 3 + c * 7) % GLYPHS7.length;
    if (gi === last) gi = (gi + 3) % GLYPHS7.length;
    last = gi;
    const gl = GLYPHS7[gi];
    glyph(L, gl, gx, gy0 + c * 8, n.tube, 255);
    // the tube's dark backing shows as a 1 px shadow under each stroke
    for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) if (gl[j][i] === '#' && (j === 6 || gl[j + 1][i] !== '#')) L.px(gx + i, gy0 + c * 8 + j + 1, shade(n.glow, 0.55));
    s.cells.push({ x: gx, y: gy0 + c * 8, gl });
  }
  // hanging cable off the bottom
  L.cable(x + 2, y + s.h + 2, x - 18, y + s.h + 40, 4, R.wire);
}

function laundry(L, x0, y0, x1, y1, sag, seed, opts = {}) {
  L.cable(x0, y0, x1, y1, sag, R.wire);
  const r = rng(seed);
  for (let x = x0 + 6; x < x1 - 8;) {
    const t = (x - x0) / (x1 - x0), y = Math.round(y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag) + 1;
    const kind = r.int(0, 5), c = r.pick(R.cloth);
    const peg = (px_) => { L.rect(px_, y - 2, 1, 3, hex('#8a7a60')); };
    const cloth = (i, j, k) => L.px(x + i, y + j, shade(c, k + hash2(x + i, y + j) * 0.18));
    if (kind === 0) { // shirt: sleeves, collar, buttons, a fold
      const w = 11;
      for (let j = 0; j < 13; j++) for (let i = 0; i < w; i++) {
        const sleeve = j < 5 && (i < 2 || i > w - 3) && j >= (i < 2 ? 1 - i : i - (w - 2));
        if (!(sleeve || (i > 1 && i < w - 2))) continue;
        cloth(i, j, 0.78 - (i > w / 2 ? 0.08 : 0) - (i === 5 && j > 2 ? 0.12 : 0) - (j === 12 ? 0.1 : 0));
      }
      L.px(x + 4, y, shade(c, 1.25)); L.px(x + 6, y, shade(c, 1.25)); L.px(x + 5, y + 1, shade(c, 0.5)); // collar
      for (let j = 4; j < 12; j += 3) L.px(x + 5, y + j, shade(c, 1.4));
      peg(x + 2); peg(x + w - 3); x += w + r.int(3, 6);
    } else if (kind === 1) { // trousers: waistband, two legs, creases
      for (let j = 0; j < 17; j++) for (let i = 0; i < 8; i++) {
        if (j >= 5 && (i === 3 || i === 4)) continue;
        cloth(i, j, j < 2 ? 0.95 : 0.74 - (i === 1 || i === 6 ? 0.1 : 0));
      }
      peg(x); peg(x + 7); x += 8 + r.int(3, 6);
    } else if (kind === 2) { // towel with a stripe and a fringe
      const w = r.int(8, 12), h = r.int(11, 16), sc = r.pick(R.cloth);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (j === h - 1 && i % 2) continue;
        L.px(x + i, y + j, (j === 3 || j === h - 4) ? shade(sc, 1.05) : shade(c, 0.72 + (i % 3 === 0 ? 0.06 : 0) + hash2(x + i, y + j) * 0.16));
      }
      peg(x + 1); peg(x + w - 2); x += w + r.int(2, 5);
    } else if (kind === 3) { // dress: narrow top, flared skirt
      for (let j = 0; j < 18; j++) {
        const hw = j < 6 ? 2 : Math.min(6, 2 + Math.floor((j - 5) / 2));
        for (let i = -hw; i <= hw; i++) cloth(6 + i, j, 0.76 - (i > 0 ? 0.08 : 0) - ((i + j) % 5 === 0 && j > 7 ? 0.1 : 0));
      }
      L.rect(x + 4, y, 1, 2, shade(c, 0.6)); L.rect(x + 8, y, 1, 2, shade(c, 0.6));
      peg(x + 4); peg(x + 8); x += 13 + r.int(2, 5);
    } else if (kind === 4) { // a pair of socks
      for (let s = 0; s < 2; s++) {
        const sx = s * 4;
        for (let j = 0; j < 8; j++) L.rect(x + sx, y + j, 3, 1, shade(c, 0.85 + (j === 1 ? 0.25 : 0)));
        L.px(x + sx + 3, y + 7, shade(c, 0.75)); L.px(x + sx + 3, y + 6, shade(c, 0.85));
        peg(x + sx + 1);
      }
      x += 8 + r.int(3, 5);
    } else { // underwear / small cloth
      for (let j = 0; j < 6; j++) for (let i = 0; i < 7; i++) if (!(j > 2 && i > 1 && i < 5 && j > 3)) cloth(i, j, 0.8);
      peg(x + 1); peg(x + 5); x += 7 + r.int(3, 6);
    }
    if (opts.wet) L.wet(x - 10, y, 10, 1, 60);
  }
}

// Bedsheets hanging to the roof in the FRONT layer: a hiding spot. Two sheets pegged over a sagging line, with
// soft vertical folds, a wet top edge and a hem that lifts in the wind, so they read as cloth, not a panel.
function sheets(F, x0, x1, top, base) {
  const sagAt = (x) => Math.round(Math.sin(((x - x0 + 6) / (x1 - x0 + 12)) * Math.PI) * 3);
  F.cable(x0 - 6, top - 2, x1 + 6, top - 2, 3, R.wire);
  const cols = [hex('#6a6276'), hex('#56606e')];
  const mid = Math.round((x0 + x1) / 2);
  for (let x = x0; x <= x1; x++) {
    const which = x < mid ? 0 : 1, lx = x - (which ? mid : x0), sw = which ? x1 - mid : mid - x0;
    const t = top - 1 + sagAt(x);
    // hem: lifts toward the free corner, a little ragged
    const lift = which ? Math.round((lx / sw) * 4) : Math.round((1 - lx / sw) * 2);
    const bottom = base - 3 - lift - (hash2(x, 7) < 0.3 ? 1 : 0);
    for (let y = t; y < bottom; y++) {
      // folds: a slow ripple across the sheet, deeper near the bottom
      const fold = Math.sin(lx * 0.9 + (y - t) * 0.05) * (0.06 + 0.08 * (y - t) / (bottom - t));
      let k = 0.92 + fold + hash2(x, y) * 0.06;
      if (lx === 0 || lx === sw) k *= 0.75; // sheet edges
      if (y === t) k = 1.25;               // wet top edge over the line
      F.px(x, y, shade(cols[which], k));
    }
    F.wet(x, t, 1, 1, 90);
  }
  // clothes pegs
  for (const x of [x0 + 1, mid - 2, mid + 1, x1 - 1]) F.rect(x, top - 3 + sagAt(x), 1, 3, hex('#8a7a60'));
}

function barrel(L, x, base) {
  stain(L, x, 9, base, true);
  for (let y = base - 12; y < base; y++) for (let i = 0; i < 9; i++) {
    const c = (y - base + 12) % 5 === 1 ? R.tankBand : R.rust;
    L.px(x + i, y, shade(c, 0.7 + Math.min(i, 8 - i) * 0.07 + (hash2(x + i, y) < 0.15 ? 0.2 : 0)));
  }
  L.rect(x, base - 13, 9, 1, shade(R.rust, 1.25)); L.rect(x + 1, base - 13, 7, 1, shade(R.rust, 0.5)); // rim, open top
  L.rect(x + 1, base - 13, 7, 1, hex('#141218')); L.wet(x + 1, base - 13, 7, 1, 230);
  L.px(x + 6, base - 12, shade(R.rust, 1.6)); L.px(x + 2, base - 9, shade(R.rust, 1.4));
}

function pipes(L, x, base, h) {
  stain(L, x - 1, 11, base, true);
  L.rect(x, base - h, 3, h, shade(R.metal, 1.1));
  L.rect(x - 1, base - h - 2, 5, 2, shade(R.metal, 1.3));
  L.rect(x + 7, base - h + 6, 2, h - 6, R.metal);
  L.rect(x + 3, base - h + 8, 4, 2, R.metal);
  // rain cap, flanges, a lit edge
  L.rect(x - 2, base - h - 4, 7, 1, shade(R.metal, 1.5)); L.rect(x, base - h - 3, 3, 1, R.metalDark);
  for (let y = base - h + 4; y < base; y += 6) L.rect(x - 1, y, 5, 1, shade(R.metal, 1.35));
  L.rect(x, base - h, 1, h, shade(R.metal, 1.45)); L.rect(x + 6, base - 2, 4, 2, shade(R.metal, 1.2));
  L.wet(x - 2, base - h - 4, 7, 1, 140);
}

function ventHatch(L) {
  const r = ROOFS[4], top = px(r.top), x0 = px(VENT.x0), x1 = px(VENT.x1 + 1);
  // dark shaft with a faint warm-green glow far below
  for (let y = top; y < top + VENT.depth * TILE; y++) for (let x = x0; x < x1; x++) {
    const d = (y - top) / (VENT.depth * TILE);
    const c = mix(R.vent, hex('#3a5a34'), Math.max(0, d - 0.55) * 1.6 * (bayer(x, y) < 0.7 ? 1 : 0.6));
    L.px(x, y, c);
    if (d > 0.6) L.aux(x, y, 0, Math.round((d - 0.6) * 260));
  }
  // raised steel rim and an open louvred hatch propped against it
  L.rect(x0 - 3, top - 4, 3, 4, shade(R.metal, 1.2)); L.rect(x1, top - 4, 3, 4, shade(R.metal, 1.2));
  L.rect(x0 - 3, top - 5, 3, 1, shade(R.metal, 1.5)); L.rect(x1, top - 5, 3, 1, shade(R.metal, 1.5));
  for (let k = 0; k < 18; k++) {
    const hx = x1 + 3 + Math.round(k * 0.35), hy = top - 4 - k;
    L.rect(hx, hy, 14, 1, (k % 3 === 0) ? R.metalDark : shade(R.metal, 1.1));
  }
  L.wet(x0 - 3, top - 5, x1 - x0 + 6, 1, 140);
}

// A set-back tenement down in a drop between roofs: facades with windows, AC boxes and balconies that thin out into
// the fog. Its top sits well below the jump line, with a dark parapet and no lit edge, so it never reads as a ledge.
function gapFacade(L, gx0, gx1, top, seed) {
  // Lit only by the haze around it: a faint self-glow that rises with depth, like the fog it sinks into.
  const r = rng(seed), base = shade(R.face, 0.95), fogC = hex('#5a4e6c');
  const vis = (x, y) => { const t = (y - top) / (RH - top); return bayer(x, y) + hash2(x, y) * 0.15 > t * 1.2 - 0.25; };
  const P = (x, y, c, a = 255) => {
    if (x < gx0 || x >= gx1 || y >= RH) return; if (!vis(x, y)) return;
    const t = (y - top) / (RH - top);
    L.px(x, y, mix(c, fogC, Math.min(1, 0.1 + t * 0.7)), a); L.aux(x, y, 0, Math.round(12 + t * 36));
  };
  // two or three buildings side by side, separated by dark seams, each its own height
  let x = gx0 - r.int(0, 8);
  while (x < gx1) {
    const bw = r.int(36, 70), t0 = top + r.int(0, 12);
    for (let y = t0; y < RH; y++) for (let i = 0; i < bw; i++) {
      let k = 0.85 + hash2(x + i, y) * 0.2;
      if (i < 1 || i === bw - 1) k *= 0.6;
      if ((y - t0) % 22 === 21) k *= 0.7;
      P(x + i, y, shade(base, k));
    }
    // parapet: dark posts and a rail, no highlight
    for (let i = 0; i < bw; i += 3) { P(x + i, t0 - 1, R.faceDark); P(x + i, t0 - 2, R.faceDark); P(x + i, t0 - 3, R.faceDark); }
    for (let i = 0; i < bw; i++) P(x + i, t0 - 4, R.faceDark);
    // floors: windows (rarely lit), AC boxes, a balcony with laundry now and then
    for (let fy = t0 + 6; fy < RH - 4; fy += 22) {
      for (let wx = x + 4; wx < x + bw - 8; wx += 12) {
        const isLit = r() < 0.08;
        for (let j = 0; j < 8; j++) for (let i = 0; i < 6; i++) {
          if (i === 3) { P(wx + i, fy + j, R.faceDark); continue; }
          if (isLit) { P(wx + i, fy + j, shade(R.warm, 0.75 + hash2(wx + i, fy + j) * 0.2)); if (vis(wx + i, fy + j) && wx + i >= gx0 && wx + i < gx1) L.aux(wx + i, fy + j, 0, 150); }
          else P(wx + i, fy + j, shade(C.windowDim, 0.45 + (j % 3 === 0 ? 0.15 : 0)));
        }
        if (r() < 0.25) for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) P(wx + 7 + i, fy + 3 + j, shade(hex('#4c4b54'), j === 0 ? 1.1 : 0.8));
      }
      if (r() < 0.45) {
        const bx = x + r.int(2, Math.max(3, bw - 26)), bwid = r.int(16, 24), by = fy + 9;
        for (let i = 0; i < bwid; i++) { P(bx + i, by, shade(R.metal, 0.8)); P(bx + i, by + 5, shade(R.metal, 0.7)); if (i % 2 === 0) for (let j = 1; j < 5; j++) P(bx + i, by + j, shade(R.metal, 0.65)); }
        for (let k = 0; k < 3; k++) if (r() < 0.7) { const cx = bx + 2 + k * 6, cc = r.pick(R.cloth); for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) P(cx + i, by - 6 + j, shade(cc, 0.6)); }
      }
    }
    x += bw + 1;
  }
}

// An old painted signboard fixed to a tenement face: unlit, faded red characters on a stained cream board, brackets.
function wallSign(L, x, y, n, seed) {
  // an old lightbox, still faintly on: cream face, bold dark-red characters, a dead tube band, rust down one edge
  const board = hex('#a89880'), r = rng(seed), h = n * 7 + 3;
  L.rect(x - 1, y - 1, 9, h + 2, hex('#1c1a1e'));
  for (let j = 0; j < h; j++) for (let i = 0; i < 7; i++) {
    L.px(x + i, y + j, shade(board, 0.8 + hash2(x + i, y + j) * 0.15 - j / h * 0.25));
    L.aux(x + i, y + j, 0, Math.round(60 - j / h * 30));
  }
  for (let c = 0; c < n; c++) {
    const gl = GLYPHS5[(r.int(0, 99) + c * 5) % GLYPHS5.length];
    glyph(L, gl, x + 1, y + 2 + c * 7, hex('#5a1414'), 0);
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) if (gl[j][i] === '#' && i < 4 && gl[j][i + 1] !== '#') { L.px(x + 2 + i, y + 2 + c * 7 + j, hex('#7a3020')); L.aux(x + 2 + i, y + 2 + c * 7 + j, 0, 0); } // bolder strokes
  }
  L.rect(x, y + Math.floor(h * 0.6), 7, 1, shade(board, 0.55)); L.emit(x, y + Math.floor(h * 0.6), 7, 1, 0);
  for (let j = 0; j < h; j += 2) if (hash2(x, j) < 0.5) { L.px(x + 6, y + j, shade(R.rust, 0.9)); L.aux(x + 6, y + j, 0, 0); }
  for (const by of [y + 2, y + h - 4]) { L.rect(x + 8, by, 4, 1, shade(R.metal, 1.2)); L.rect(x + 11, by - 1, 1, 3, shade(R.metal, 1.2)); }
  L.wet(x, y - 1, 7, 1, 120);
}

// ---------- background layers ----------

// Aerial perspective, as in the ref: the rain-hazed sky behind the city is lighter than the roofs in front of it, so
// near roofs read as dark silhouettes against it and the gaps fall away into pale fog. Far pixels are emissive (alpha
// 250, drawn at 0.3x before the ACES tonemap), so the stored colors are the ref's on-screen values run back through
// the tonemap and divided by 0.3. Comments give the on-screen target, sampled from refs/locked/rooftops.
const HAZE = {
  top: hex('#1a1924'),    // ~ (14,13,22) on screen
  band: hex('#50465c'),   // lighter rain haze behind the towers (ref ~ (48,37,56) around the horizon)
  fog: hex('#46404e'),    // the fog drop
  tower: hex('#27262d'),  // distant towers: greyer and a clear step darker than the haze, so they read as silhouettes
};
function hazeAt(y, h) {
  const t = y / h;
  if (t < 0.55) return mix(HAZE.top, HAZE.band, Math.pow(t / 0.55, 1.4));
  return mix(HAZE.band, HAZE.fog, Math.min(1, (t - 0.55) / 0.35));
}

function farLayer(w, h) {
  const L = createLayer(w, h, ART);
  const r = rng(13);
  // sky: dark at the top, hazy toward the horizon (dithered in steps, not a smooth ramp)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const yq = Math.floor(y / 6) * 6 + (bayer(x, y) < (y % 6) / 6 ? 6 : 0);
    L.set(x, y, hazeAt(yq, h), 250);
  }
  // low rain clouds: long dithered wisps a touch lighter than the sky, thicker toward the horizon
  for (let k = 0; k < 26; k++) {
    const cy = r.int(4, 120), cx = r.int(-40, w), cw = r.int(60, 220), ch = r.int(2, 6);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const e = Math.sin((i / cw) * Math.PI) * (1 - Math.abs(j - ch / 2) / ch);
      if (bayer(cx + i, cy + j) < e * 0.55) L.set(cx + i, cy + j, shade(hazeAt(cy + j, h), 1.18), 250);
    }
  }
  // the farthest row: pale blocks barely darker than the haze, faint window grids, a red aviation light or two
  {
    let x = -10; const r2 = rng(29);
    while (x < w) {
      const bw = r2.int(18, 40), top = r2.int(60, 140);
      const c = mix(HAZE.tower, HAZE.band, 0.55);
      for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) {
        let k = ((i % 4 === 1) && ((y - top) % 5 > 1)) ? 0.94 : 1;
        if (i > bw * 0.72) k *= 0.95;
        const f = Math.min(1, Math.max(0, (y - 120) / (h - 120)) + (bayer(x + i, y) - 0.5) * 0.2);
        L.set(x + i, y, mix(shade(c, k), hazeAt(y, h), Math.max(0, f)), 250);
      }
      if (r2() < 0.3) L.set(x + Math.floor(bw / 2), top - 1, hex('#c03038'), 250);
      x += bw + r2.int(0, 10);
    }
  }
  // distant towers: silhouettes a step darker than the haze, melting into it lower down, very few lit windows
  let x = 0;
  while (x < w) {
    const bw = r.int(24, 54), top = r.int(30, 150);
    if (r() < 0.25) { x += r.int(10, 40); continue; }
    const c = shade(HAZE.tower, 0.85 + r() * 0.25);
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) {
      const fogT = Math.max(0, (y - 110) / (h - 110));
      let k = (i > bw * 0.7 ? 0.88 : 1);
      if ((y - top) % 9 === 0) k *= 0.92;
      else if ((y - top) % 9 > 3 && (i % 6 === 2 || i % 6 === 3) && i > 2 && i < bw - 3) k *= 0.95; // unlit window grid
      if (i === 0) k *= 1.12;
      const f = Math.min(1, fogT * 1.1 + (bayer(x + i, y) - 0.5) * 0.25);
      L.set(x + i, y, mix(shade(c, k), hazeAt(y, h), Math.max(0, f)), 250);
    }
    if (r() < 0.5) { const bx = x + r.int(3, bw - 10); for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) L.set(bx + i, top - 6 + j, c, 250); }
    for (let wy = top + 8; wy < Math.min(h - 40, top + 120); wy += 9) for (let wx = x + 4; wx < x + bw - 4; wx += 6)
      if (r() < 0.01) { L.set(wx, wy, hex('#d09050'), 250); L.set(wx + 1, wy, hex('#d09050'), 250); L.set(wx, wy + 1, hex('#a07040'), 250); L.set(wx + 1, wy + 1, hex('#a07040'), 250); }
    if (r() < 0.25) { for (let j = 0; j < 10; j++) L.set(x + Math.floor(bw / 2), top - 16 + j, c, 250); L.set(x + Math.floor(bw / 2), top - 17, hex('#ff3040'), 250); }
    x += bw + r.int(2, 14);
  }
  // the nearest far row: darker slabs with floor lines, water tanks on stilts, antennas, a few lit windows and red
  // aviation lights, sinking into the fog lower down
  {
    let x = -6; const r3 = rng(37);
    const lit = [hex('#d89a58'), hex('#c08850'), hex('#8aa0b0')];
    while (x < w) {
      const bw = r3.int(20, 46), top = r3.int(95, 175);
      if (r3() < 0.3) { x += r3.int(14, 40); continue; }
      const c = shade(HAZE.tower, 0.72 + r3() * 0.1);
      const at = (xx, y, k) => {
        const f = Math.min(1, Math.max(0, (y - 150) / (h - 150)) * 1.2 + (bayer(xx, y) - 0.5) * 0.25);
        L.set(xx, y, mix(shade(c, k), hazeAt(y, h), Math.max(0, f)), 250);
      };
      for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) {
        let k = i > bw * 0.68 ? 0.86 : 1;
        if ((y - top) % 8 === 0) k *= 1.1;
        else if ((y - top) % 8 > 2 && i % 5 > 1 && i % 5 < 4 && i > 1 && i < bw - 2) k *= 0.9;
        if (i === 0) k *= 1.15;
        at(x + i, y, k);
      }
      for (let wy = top + 3; wy < Math.min(h - 50, top + 90); wy += 8) for (let wx = x + 2; wx < x + bw - 3; wx += 5)
        if (r3() < 0.022) { const lc = r3.pick(lit); L.set(wx, wy, lc, 250); L.set(wx + 1, wy, lc, 250); L.set(wx, wy + 1, shade(lc, 0.7), 250); L.set(wx + 1, wy + 1, shade(lc, 0.7), 250); }
      const roll = r3();
      if (roll < 0.4) { // water tank on stilts
        const tx = x + r3.int(2, Math.max(3, bw - 12));
        for (let j = 0; j < 8; j++) for (let i = 0; i < 10; i++) at(tx + i, top - 14 + j, 1.05);
        for (let i = 0; i < 6; i++) at(tx + 2 + i, top - 15, 1.05);
        for (let j = 0; j < 6; j++) { at(tx + 1, top - 6 + j, 1); at(tx + 8, top - 6 + j, 1); at(tx + 1 + j, top - 6 + j, 0.95); }
      } else if (roll < 0.7) { // antenna mast with a red light
        const ax = x + r3.int(3, bw - 4);
        for (let j = 0; j < 18; j++) at(ax, top - 18 + j, 1.05);
        for (let j = 0; j < 3; j++) for (let i = -3 + j; i <= 3 - j; i++) at(ax + i, top - 14 + j * 4, 1.05);
        L.set(ax, top - 19, hex('#ff3040'), 250);
      }
      // a parapet rail
      if (r3() < 0.6) for (let i = 0; i < bw; i++) { at(x + i, top - 3, 1.05); if (i % 3 === 0) { at(x + i, top - 2, 1); at(x + i, top - 1, 1); } }
      x += bw + r3.int(1, 12);
    }
  }
  return L;
}

// Mid buildings: between the far towers and the near roofs in value (emissive, drawn at 0.55x; stored values are
// worked back through the tonemap like HAZE), sinking into the fog lower down. Window glass is the one non-emissive part: dark in the rain, it catches a
// sign's color when one hangs nearby, so the signs still read as lighting the city behind them.
const MIDC = { body: hex('#121219'), fog: hex('#1d1a24'), glass: hex('#2e2a3a') };
function midLayer(w, h) {
  const L = createLayer(w, h, ART);
  const r = rng(17);
  const E = (x, y, c) => L.set(x, y, c, 250);
  let x = 0;
  while (x < w) {
    // narrower blocks with real gaps between them, so the far rows and the lit haze show through as in the ref
    const bw = r.int(40, 95), top = r.int(70, 170);
    if (r() < 0.3) { x += r.int(30, 70); continue; }
    const c = shade(MIDC.body, 0.9 + r() * 0.25);
    const fogAt = (y) => Math.min(1, Math.max(0, (y - top - 30) / (h - top - 30)) * 1.25);
    const body = (xx, y, k = 1) => {
      const f = Math.min(1, fogAt(y) + (bayer(xx, y) - 0.5) * 0.3);
      E(xx, y, mix(shade(c, k * (0.94 + hash2(xx, y) * 0.1)), MIDC.fog, Math.max(0, f)));
    };
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) body(x + i, y, i > bw * 0.75 ? 0.85 : 1);
    // floor ledges and a window grid: glass is lit only by the signs
    for (let wy = top + 10; wy < h - 30; wy += 16) {
      for (let i = 0; i < bw; i++) body(x + i, wy - 3, 1.3);
      if (fogAt(wy) > 0.85) continue;
      const deep = fogAt(wy) > 0.45; // low in the fog: windows only as faint darker frames
      // sparse, low-contrast windows: at this distance the rain hides most of them (the ref shows silhouettes)
      for (let wx = x + 6; wx < x + bw - 10; wx += 13) {
        const lit = r() < (deep ? 0.02 : 0.012), show = lit || r() < (deep ? 0.5 : 0.35);
        if (!show) continue;
        for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) {
          if (lit) E(wx + i, wy + j, mix(shade(hex('#d89a58'), 0.6 + hash2(wx + i, wy + j) * 0.25), MIDC.fog, deep ? 0.5 : 0));
          else if (deep) { if (j === 0 || i === 0) body(wx + i, wy + j, 0.8); else if (j === 6) body(wx + i, wy + j, 1.15); }
          else if (j === 0) body(wx + i, wy + j, 0.8);
          else L.px(wx + i, wy + j, shade(MIDC.glass, 0.8 + hash2(wx + i, wy + j) * 0.3));
        }
      }
    }
    for (let y = top; y < h; y++) { body(x, y, 1.3); body(x + bw - 1, y, 0.7); }
    // balcony rails and AC boxes on some floors, a vertical pipe
    for (let wy = top + 10; wy < h - 40; wy += 16) {
      if (fogAt(wy) > 0.6) break;
      if (r() < 0.25) { const rx = x + r.int(4, bw - 30), rw = r.int(14, 26); for (let i = 0; i < rw; i++) { body(rx + i, wy + 5, 1.35); if (i % 3 === 0) { body(rx + i, wy + 6, 1.2); body(rx + i, wy + 7, 1.2); } } body(rx, wy + 8, 1.3); }
      for (let n = 0; n < 2; n++) if (r() < 0.3) { const ax = x + r.int(3, bw - 8); for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) body(ax + i, wy + 1 + j, j === 0 ? 1.4 : 1.15); }
    }
    if (r() < 0.5) { const pxp = x + r.int(3, bw - 4); for (let y = top + 4; y < h; y++) body(pxp, y, 1.25); }
    // a distant vertical sign box on a few buildings: dim tubes, emissive, faint
    if (r() < 0.32 && top < 150) {
      const sxx = r() < 0.5 ? x + 2 : x + bw - 9, syy = top + r.int(8, 30), sh = r.int(16, 26);
      const tube = r.pick([hex('#ff4fc8'), hex('#3fe0d0'), hex('#ffb35c')]);
      for (let j = 0; j < sh; j++) for (let i = 0; i < 6; i++) {
        const edge = i === 0 || i === 5 || j === 0 || j === sh - 1;
        const stroke = !edge && ((j % 6 === 2 && i > 0 && i < 5) || (i === 2 + (j >> 3) % 2 && j % 6 !== 0));
        E(sxx + i, syy + j, edge || stroke ? mix(shade(tube, edge ? 0.13 : 0.2), MIDC.fog, 0.3) : mix(shade(tube, 0.05), c, 0.5));
      }
    }
    // rooftop clutter: water tank on legs or an antenna
    const k = r(), sil = (x0, y0, rw, rh, kk) => { for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) E(x0 + i, y0 + j, shade(c, kk)); };
    if (k < 0.45) {
      const tx = x + r.int(8, bw - 26);
      sil(tx, top - 22, 16, 13, 1.1);
      for (let j = 0; j < 4; j++) sil(tx + j * 2, top - 24 - j, 16 - j * 4, 1, 1.05);
      sil(tx + 2, top - 9, 1, 9, 1); sil(tx + 13, top - 9, 1, 9, 1); sil(tx + 7, top - 9, 1, 9, 1);
    } else if (k < 0.75) {
      const ax = x + r.int(10, bw - 10);
      sil(ax, top - 26, 1, 26, 1.15);
      for (let j = 0; j < 3; j++) sil(ax - 6 + j * 2, top - 22 + j * 5, 13 - j * 4, 1, 1.15);
    } else if (k < 0.9) {
      // stair head with a door, and a dish
      const sx0 = x + r.int(4, bw - 24);
      sil(sx0, top - 12, 18, 12, 1.08); sil(sx0 - 1, top - 13, 20, 1, 1.25); sil(sx0 + 4, top - 9, 5, 9, 0.85);
      sil(sx0 + 13, top - 18, 1, 6, 1.1); sil(sx0 + 11, top - 21, 5, 3, 1.2);
    }
    // a parapet rail along most roofs
    if (r() < 0.6) for (let i = 0; i < bw; i++) { E(x + i, top - 5, shade(c, 1.2)); if (i % 4 === 0) for (let j = -4; j < 0; j++) E(x + i, top + j, shade(c, 1.1)); }
    x += bw + r.int(8, 46);
  }
  return L;
}

// ---------- room ----------

export function buildRoofs() {
  const rows = tileRows();
  const { tiles } = parseTiles(rows);
  const play = createLayer(RW, RH, ART), front = createLayer(RW, RH, ART);
  const midP = 0.55, farP = 0.2;
  const far = farLayer(Math.ceil(W + (RW - W) * farP) + 2, Math.ceil(H + (RH - H) * farP) + 4);
  const mid = midLayer(Math.ceil(W + (RW - W) * midP) + 2, Math.ceil(H + (RH - H) * midP) + 4);

  // set-back tenements down in the drops (behind the scaffolds and cables)
  for (let i = 0; i + 1 < ROOFS.length; i++) {
    const g0 = px(ROOFS[i].x1 + 1), g1 = px(ROOFS[i + 1].x0);
    gapFacade(play, g0, g1, Math.max(px(ROOFS[i].top), px(ROOFS[i + 1].top)) + 36, 90 + i);
  }

  // cables strung across the gaps (behind everything on the play layer)
  play.cable(300, 96, 470, 120, 22, R.wire);
  play.cable(330, 170, 520, 150, 28, R.wire);
  play.cable(700, 112, 900, 104, 26, R.wire);
  play.cable(1100, 120, 1290, 128, 24, R.wire);
  play.cable(1380, 110, 1640, 118, 30, R.wire);
  // laundry strung over the gaps, catching the sign light
  laundry(play, 336, 196, 446, 214, 20, 3);
  laundry(play, 1132, 214, 1236, 206, 16, 9);

  // signs and their scaffolds
  for (const s of SIGNS) neonSign(play, s);

  // roof dressing (behind the parapet line, above each roof)
  const b1 = roofY(0), b2 = roofY(1), b3 = roofY(2), b4 = roofY(3), b5 = roofY(4);
  // small clutter on every roof, kept clear of the pickup, the puddles, the crate steps and the vent
  // B1
  pottedPlant(play, 4, b1, 1); pottedPlant(play, 18, b1, 2);
  dish(play, 200, b1 - 34, 1);
  const fans = [condenser(play, 214, b1)];
  stool2(play, 238, b1, C.stoolRed); bucket(play, 266, b1, hex('#3a5a7a'));
  gasCan(play, 292, b1); binBag(play, 302, b1, 9); binBag(play, 309, b1, 7);
  // B2
  pottedPlant(play, 460, b2, 3);
  fans.push(...condenserBank(play, 480, b2, 1, 2));
  railing(play, 730, 742, b2);
  cardboard(play, 534, b2, 11, 8); stool2(play, 584, b2, C.stoolBlue); bucket(play, 640, b2, hex('#6a3a2a'));
  folding(play, 652, b2); bottles(play, 690, b2); pottedPlant(play, 726, b2, 4);
  // B3
  pottedPlant(play, 864, b3, 5); binBag(play, 884, b3, 10); gasCan(play, 898, b3);
  dish(play, 1032, px(PERCH[2].row) - 14, 1);
  broom(play, 1044, b3); bucket(play, 1108, b3, hex('#3a5a7a')); pottedPlant(play, 1116, b3, 6);
  // B4
  pottedPlant(play, 1236, b4, 7); fans.push(...condenserBank(play, 1322, b4, 2, 2));
  stool2(play, 1372, b4, C.stoolRed); stool2(play, 1381, b4, C.stoolRed); cardboard(play, 1396, b4, 9, 7);
  railing(play, 1262, 1278, b4);
  // B5
  pottedPlant(play, 1612, b5, 8); binBag(play, 1676, b5, 10); cardboard(play, 1688, b5, 10, 9); bottles(play, 1700, b5);
  // B1: chain-link fence, big shack with a lit window and door, water tank on the shack, antenna
  fence(play, 2, 150, b1, 18);
  shack(play, 40, 112, b1, 56, { window: 18, lit: true, door: 64 });
  waterTank(play, 96, b1 - 63, 34, 30, 22);
  antenna(play, 196, b1, 54);
  barrel(play, 170, b1); barrel(play, 182, b1);
  pipes(play, 250, b1, 16);
  // B2: laundry line between poles, vent pipes, AC unit, water tank at the east end
  play.rect(476, b2 - 40, 2, 40, R.pole); play.rect(676, b2 - 40, 2, 40, R.pole);
  laundry(play, 477, b2 - 40, 677, b2 - 38, 6, 21);
  pipes(play, 520, b2, 14);
  waterTank(play, 706, b2, 34, 30, 26);
  barrel(play, 448, b2);
  // B3: shack with a dark window, antenna, low fence, AC
  shack(play, 960, 80, b3, b3 - px(PERCH[2].row) - 7, { window: 54, lit: false, door: 14 });
  crate(play, px(PERCH[0].x0), px(PERCH[0].row), 16, b3 - px(PERCH[0].row));
  crate(play, px(PERCH[1].x0), px(PERCH[1].row), 16, b3 - px(PERCH[1].row));
  play.wet(px(PERCH[0].x0), px(PERCH[0].row), 32, 1, 120);
  antenna(play, 1010, px(PERCH[2].row), 26);
  fence(play, 1050, 1120, b3, 14);
  fans.push(condenser(play, 1064, b3));
  barrel(play, 912, b3);
  // B4: water tank, pipes
  waterTank(play, 1294, b4, 40, 36, 30);
  pipes(play, 1250, b4, 18);
  antenna(play, 1380, b4, 40);
  // B5: small shack, the vent
  shack(play, 1628, 40, b5, 34, { window: 12, lit: false });
  barrel(play, 1736, b5);

  // building faces and roof slabs (drawn last so they sit in front of scaffolds that rise from the fog)
  const lit = [[3], [5], [2], [], [1]];
  const wins = ROOFS.map((r, i) => building(play, r, 11 + i * 7, lit[i]));
  wallSign(play, px(ROOFS[0].x1 + 1) - 22, b1 + 16, 4, 5);
  wallSign(play, px(ROOFS[1].x0) + 150, b2 + 50, 3, 6);
  wallSign(play, px(ROOFS[3].x1 + 1) - 20, b4 + 14, 4, 7);
  ventHatch(play);
  // a dark window on B1 and one on B4 where a TV flickers (drawn in drawDyn)
  const tvs = [wins[0].find((w) => !w.lit && w.x > 60), wins[3].find((w) => !w.lit)].filter(Boolean);

  // front layer: bedsheets on B2 (hiding spot) and fog low in the gaps
  sheets(front, 600, 630, b2 - 36, b2);
  // two foreground cables high across the frame, sparingly, nowhere near a sign or a path
  front.cable(150, 44, 330, 52, 12, R.wire); front.cable(150, 46, 330, 56, 14, R.wire);
  front.cable(1250, 40, 1420, 48, 10, R.wire);
  const fgPipe = (x, y0) => {
    for (let y = y0; y < RH; y++) {
      front.px(x, y, hex('#0c0b0f')); front.px(x + 1, y, hex('#141218')); front.px(x + 2, y, hex('#18161c')); front.px(x + 3, y, hex('#0e0d11'));
      if ((y - y0) % 18 === 0) { front.rect(x - 1, y, 6, 2, hex('#1c1a20')); }
    }
    front.rect(x - 1, y0 - 2, 6, 2, hex('#1c1a20')); front.wet(x + 1, y0, 1, RH - y0, 120);
    front.line(x + 4, y0 + 6, x + 16, y0 + 2, hex('#0c0b0f')); front.line(x + 4, y0 + 7, x + 16, y0 + 3, hex('#121016'));
  };
  fgPipe(px(ROOFS[0].x1 + 1) + 6, 262); fgPipe(px(ROOFS[3].x1 + 1) + 90, 270);
  // The fog sits in the drops between roofs (faintly self-lit, like the ref's pale gap), not over the near walls.
  for (let i = 0; i + 1 < ROOFS.length; i++) {
    const gx0 = px(ROOFS[i].x1 + 1) - 4, gx1 = px(ROOFS[i + 1].x0) + 4;
    for (let y = 236; y < RH; y++) for (let x = gx0; x < gx1; x++) {
      const t = (y - 236) / (RH - 236), edge = Math.min(1, Math.min(x - gx0, gx1 - x) / 8);
      if (bayer(x, y) < t * 0.7 * edge) { front.px(x, y, mix(R.fog, hex('#5a4e6c'), t), Math.round(70 + t * 120)); front.aux(x, y, 0, 24); }
    }
  }

  // occluders: the roof slab (top tile row of each roof) and the vent shaft walls block light, so a lamp above a roof
  // never lights the wall below it. The building faces under the slab are walls facing the camera, not solid
  // matter between a light and Kit: a sign hanging in a gap lights them softly, as in the ref. (Stealth vision uses
  // the tile grid itself, so this changes the picture only.)
  // The occluder starts 3 px under the surface so the wet roof top and its lip still catch a sign's color.
  for (const r of ROOFS) play.occlude(px(r.x0), px(r.top) + 3, px(r.x1 - r.x0 + 1), TILE - 3);
  play.occlude(px(VENT.x0) - 2, px(ROOFS[4].top), 2, VENT.depth * TILE);
  play.occlude(px(VENT.x1 + 1), px(ROOFS[4].top), 2, VENT.depth * TILE);

  const lights = [
    { id: 'shack', x: 66, y: b1 - 40, radius: 70, r: 1.3, g: 0.85, b: 0.45, haze: 0.5 },
    ...SIGNS.map((s, i) => ({
      id: 'sign' + (i + 1), x: s.x, y: s.y, radius: s.radius || 124,
      r: NEON[s.kind].light[0], g: NEON[s.kind].light[1], b: NEON[s.kind].light[2], haze: s.haze || 1.0, flicker: s.flicker || undefined,
    })),
    { id: 'vent', x: px(VENT.x0) + 8, y: b5 + 30, radius: 46, r: 0.45, g: 0.85, b: 0.45, haze: 0.6 },
  ];
  const roofRange = (i, pad = 8) => [px(ROOFS[i].x0) + pad, px(ROOFS[i].x1 + 1) - pad];

  const checkpoints = [{ x: 40, y: b1 }, { x: 1092, y: b3 }]; // the second sits past the perch, where Kit lands
  let hinted = false, chainHint = false, perchHint = false;

  return {
    id: 'roofs', name: 'Rooftops',
    tw: TW, th: TH, tiles, w: RW, h: RH,
    far, mid, play, front, farP, midP,
    ambient: [0.14, 0.125, 0.19], sky: [0.016, 0.014, 0.028],
    lights,
    grapplePoints: SIGNS.map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h })),
    hides: [{ x0: 600, x1: 630 }],
    puddles: [[548, 574], [1086, 1104]],
    start: checkpoints[0],
    entries: { west: checkpoints[0] },
    checkpoints,
    enemies: [
      { kind: 'enforcer', x: 560, y: b2, patrol: [500, 660], loot: 45, roof: roofRange(1) },
      // the lookout walks B3 with his flashlight: walking west, the beam sweeps gap B; walking east, Kit can swing
      // across behind him, climb the crates onto the shack roof and let him walk back underneath
      { kind: 'lookout', x: 1000, y: b3, patrol: [930, 1060], face: -1, loot: 30, roof: roofRange(2) },
    ],
    pickups: [{ kind: 'hook', x: 150, y: b1 }],
    exits: [{ x0: px(VENT.x0), x1: px(VENT.x1 + 1), y0: b5 + 14, y1: b5 + VENT.depth * TILE, to: 'backroom', entry: 'vent' }],
    splashLines: ROOFS.map((r) => [px(r.x0), px(r.x1 + 1), px(r.top)]).concat([[34, 158, b1 - 63], [689, 723, b2 - 63], [954, 1046, px(PERCH[2].row)]]),
    drips: [[px(41) - 2, px(41), b1 + 8, RH], [px(54), px(54) + 2, b2 + 8, RH], [px(93) - 2, px(93), b2 + 8, RH],
      [px(107), px(107) + 2, b3 + 8, RH], [px(141) - 2, px(141), b3 + 8, RH], [px(176) - 2, px(176), b4 + 8, RH],
      [30, 162, b1 - 49, b1]],
    hooks: {
      drawDyn(api, dyn, cam) {
        const t = api.game.time;
        const on = (x, y) => x - cam.x > -30 && x - cam.x < W + 30 && y - cam.y > -40 && y - cam.y < H + 40;
        // condenser fans: two dark blades turning over the grille
        for (const f of fans) if (on(f.x, f.y)) {
          const a0 = t * 9 + f.x;
          for (let b = 0; b < 2; b++) {
            const a = a0 + b * Math.PI;
            for (let k = 1; k <= 3; k++) dyn.px(f.x + Math.cos(a) * k - cam.x, f.y + Math.sin(a) * k - cam.y, [70, 70, 78], 110);
          }
        }
        // TV glow: a cool flicker filling one dark window, cut by its mullions
        for (const w of tvs) if (on(w.x, w.y)) {
          const n = Math.sin(t * 13.1 + w.x) * 0.5 + Math.sin(t * 5.3) * 0.3 + Math.sin(t * 29.7) * 0.2;
          const c = [70 + n * 30, 100 + n * 40, 160 + n * 40];
          for (let j = 1; j < 14; j++) for (let i = 0; i < 12; i++) {
            if (i === 6 || j === 6 || i < 2) continue;
            const sx = w.x + i - cam.x, sy = w.y + j - cam.y;
            dyn.px(sx, sy, c, 100); dyn.aux(sx, sy, 0, 90 + n * 40);
          }
        }
        // one letter on the flickery sign drops out now and then
        const s = SIGNS[2];
        if (s.cells && on(s.x, s.y) && Math.sin(t * 1.7) > 0.93) {
          const cell = s.cells[1], gc = shade(NEON[s.kind].glow, 0.9);
          for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) if (cell.gl[j][i] === '#') {
            dyn.px(cell.x + i - cam.x, cell.y + j - cam.y, gc, 255); dyn.aux(cell.x + i - cam.x, cell.y + j - cam.y, 0, 70);
          }
        }
        // steam from the vent pipes
        for (const [x0, y0, seed] of [[521, b2 - 18, 1], [1251, b4 - 22, 2]]) if (on(x0, y0)) {
          for (let i = 0; i < 12; i++) {
            const ph = (t * 0.25 + i / 12 + seed * 0.37) % 1;
            const x = x0 + Math.sin(ph * 6 + seed + t) * (1 + ph * 5) + ph * 8, y = y0 - ph * 26;
            const a = Math.floor((1 - ph) * 60 * Math.min(1, ph * 6));
            dyn.px(x - cam.x, y - cam.y, [150, 150, 165], a); dyn.px(x - cam.x + 1, y - cam.y, [150, 150, 165], a * 0.6);
          }
        }
      },
      update(api, dt) {
        const p = api.player, g = api.game;
        // keep guards on their own roof (they never chase off an edge)
        for (const e of g.enemies) if (e.roof) {
          if (e.x < e.roof[0]) { e.x = e.roof[0]; e.vx = 0; }
          if (e.x > e.roof[1]) { e.x = e.roof[1]; e.vx = 0; }
        }
        // falling into a gap: back to the last checkpoint
        if (p.y > RH - 6 && g.state === 'play') {
          const cp = g.checkpoint || checkpoints[0];
          p.x = cp.x; p.y = cp.y; p.vx = 0; p.vy = 0; p.grapple = null; p.fling = 0;
          g.fade = 0; g.cam.x = Math.max(0, Math.min(RW - W, p.x - W / 2));
          api.say('THE FOG TAKES YOU BACK', 1.5);
        }
        // teaching lines
        if (!hinted && p.abilities.grapple && p.x > 250 && p.x < px(41) && g.msgT < 0.5) {
          hinted = true; api.say('HOOK THE CYAN RINGS: CLICK NEAR ONE. SPACE LETS GO AND FLINGS YOU.', 5);
        }
        if (!perchHint && p.grounded && p.x > 860 && p.x < 925 && p.y > roofY(2) - 2 && g.msgT < 0.5) {
          perchHint = true; api.say('HIS LIGHT NEVER LOOKS UP. CLIMB THE CRATES.', 4);
        }
        if (!chainHint && p.abilities.grapple && p.x > 1330 && p.x < px(176) && g.msgT < 0.5) {
          chainHint = true; api.say('SPACE TO LET GO, THEN CLICK THE NEXT SIGN IN THE AIR', 4);
        }
      },
    },
  };
}
