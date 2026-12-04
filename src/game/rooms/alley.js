// A1, the back alley shaft. Built to match refs/locked/mood-teal/mood-teal.png and refs/main-ref/KOWSEO.png:
// a teal fish-shop sign and tank at the bottom, one warm window high up the shaft, a lookout's flashlight on a
// fire-escape landing, everything else falling off to near-black. Kit finds the Grip Gloves by the fish tank and
// wall-jumps up the narrow gap between two buildings to the roof.
// Detail pass (Dec 2): every surface carries small readable things (tile cladding, brick under spalled render,
// curtained windows, meters, posters, plants, bikes, rooftop tanks), a hazy two-depth skyline, and a few cheap
// animations in drawDyn (AC fan, sign flicker, TV glow, steam, a drip). Gameplay tiles, lights and actors unchanged.
import { TILE, W, H, ART, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer, drawText } from '../../engine/painter.js';
import { parseTiles } from '../world.js';
import { resetEnemy } from '../enemies.js';
import { C, crate } from './market.js';

const TW = 60, TH = 70, GROUND = 64;
const RW = TW * TILE, RH = TH * TILE, GY = GROUND * TILE; // 480 x 560, alley floor at y 512

// The climb, in pixels. The shaft is the 48 px gap between the two building masses.
const SX0 = 168, SX1 = 216;            // shaft walls (left mass right face, right mass left face)
const LROOF = 40, RROOF = 64;           // roof surfaces of the left and right buildings
const MASS_BOT = 384;                   // underside of both masses (top of the alley floor zone)
const NOTCH = { x0: 216, x1: 320, y0: 216, y1: 256 }; // lookout's fire-escape landing, cut into the right mass
const STEPS = [[248, 288, 480], [208, 264, 448], [160, 224, 416], [SX0, SX1, 384]]; // fire-escape stairs into the shaft mouth
const LEDGE = [SX0, SX0 + 16, 232];      // fire-escape ledge on the left wall, across from the landing

// Animated props (drawDyn) sit at fixed spots so the static art can leave room for them.
const SHOP_AC = { x: 122, y: 405 };      // big AC unit above the fish-shop awning (fan spins)
const TV_WIN = { x: 184, y: 268, w: 8, h: 10 }; // shaft window with a TV flickering behind it
const VENT = { x: 393, y: 404 };         // steam vent over the enforcer's back door
const SIGN = { x: 26, y: 410, w: 12, h: 44 };

const A = {
  ...C,
  tealTube: hex('#9ff8ec'), tealGlow: hex('#1f8a80'), water: hex('#1a5a5e'), weed: hex('#24584a'),
  corr: hex('#6a3222'), corrLight: hex('#84422a'), corrDark: hex('#361812'), metal: hex('#34363e'),
  metalLight: hex('#44474f'), wall: hex('#34383e'), wallDark: hex('#1c1d22'), back: hex('#282a30'),
  door: hex('#262a2e'), shrine: hex('#6a1e22'), cloth1: hex('#6a3a3a'), cloth2: hex('#34466a'), cloth3: hex('#7a7466'),
  cloth4: hex('#3e5a4a'), poster: hex('#4a3e44'), bin: hex('#22302a'),
  brickRed: hex('#4a2c28'), tile: hex('#3a4044'), tileBlue: hex('#2c4a52'), paper: hex('#7a766a'),
  leaf: hex('#2e5634'), leafLight: hex('#4a7a3e'), leafDark: hex('#1c3424'), pot: hex('#6a3a26'),
  potGrey: hex('#4a4c50'), board: hex('#5a1c1a'), cream: hex('#c8b890'), card: hex('#5a4632'),
  bag: hex('#16181c'), styro: hex('#8c9094'), gasBlue: hex('#2a4a7a'), gasOrange: hex('#8a4a22'),
  curtainA: hex('#4a2a30'), curtainB: hex('#2e3a4a'), curtainC: hex('#4a4232'),
};

export function tileRows() {
  const g = [];
  for (let y = 0; y < TH; y++) g.push(new Array(TW).fill('.'));
  const rect = (ch, x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = ch; };
  rect('#', 0, GROUND, TW - 1, TH - 1);   // alley floor
  rect('#', 0, 48, 1, GROUND - 1);         // west wall of the floor zone
  rect('#', TW - 2, 48, TW - 1, GROUND - 1); // east wall
  rect('#', 0, LROOF / TILE, SX0 / TILE - 1, MASS_BOT / TILE - 1);   // left building
  rect('#', SX1 / TILE, RROOF / TILE, TW - 1, MASS_BOT / TILE - 1);  // right building
  rect('.', NOTCH.x0 / TILE, NOTCH.y0 / TILE, NOTCH.x1 / TILE - 1, NOTCH.y1 / TILE - 1); // landing cut into it
  for (const [x0, x1, y] of [...STEPS, LEDGE]) rect('=', x0 / TILE, y / TILE, x1 / TILE - 1, y / TILE);
  return g.map((r) => r.join(''));
}

// ---------- glyphs ----------
// Invented Hangul-like blocks (7x9) for the lit sign and Hanzi-like characters (7x7) for painted boards.
// Drawn as strokes, not noise. None of them spell a real word.
const HANGUL = [
  ['...#...', '.#####.', '..###..', '.#...#.', '..###..', '#######', '...#...', '..#.#..', '.#...#.'],
  ['####.#.', '...#.#.', '...#.##', '..#..#.', '.#...#.', '.......', '.#...#.', '.#####.', '.#####.'],
  ['.###.#.', '..#..#.', '.#.#.##', '#...##.', '.....#.', '.......', '#######', '.....#.', '.....#.'],
  ['#....#.', '####.#.', '#....##', '####.#.', '.....#.', '.......', '.#####.', '.#...#.', '.#####.'],
];
const HANZI = [
  ['...#...', '...#.#.', '##.##..', '..##...', '.#.#.#.', '#..#..#', '..##...'],
  ['.#.#...', '#####..', '.#.####', '.#.#..#', '##.###.', '.#.#.#.', '.#.#..#'],
  ['#######', '#..#..#', '#######', '...#...', '#######', '..#.#..', '##...##'],
  ['..#....', '#######', '..#..#.', '.#..#..', '#####.#', '...#...', '#######'],
  ['.#...#.', '#######', '.#...#.', '.#####.', '...#...', '#######', '.#.#.#.'],
];
function glyph(L, x, y, rows, c, emit, a = 255) {
  for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) {
    if (rows[j][i] !== '#') continue;
    L.px(x + i, y + j, c, a);
    if (emit !== undefined) L.aux(x + i, y + j, 0, emit);
  }
}
// tiny 3x4 scrawl for paper notices and labels: short strokes that read as handwriting at this size
function scrawl(L, x, y, w, rowsN, c, seed, a = 200) {
  for (let r = 0; r < rowsN; r++) {
    let i = 0;
    while (i < w) {
      const len = 1 + Math.floor(hash2(seed + i, r * 7) * 3);
      for (let k = 0; k < len && i + k < w; k++) L.px(x + i + k, y + r * 2, c, a);
      i += len + 1;
    }
  }
}

// smooth value noise for stains and spalled patches
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const a = hash2(xi + s, yi), b = hash2(xi + 1 + s, yi), c = hash2(xi + s, yi + 1), d = hash2(xi + 1 + s, yi + 1);
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// ---------- surfaces ----------

function concrete(L, x0, y0, x1, y1, base, seed, bands = true) {
  // weathered concrete / render: per-pixel grime, blotchy damp stains, floor bands, vertical rain stains
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const n = hash2(x + seed * 17, y);
    const damp = vnoise(x / 23, y / 15, seed) * 0.6 + vnoise(x / 7, y / 6, seed + 9) * 0.4;
    const b = bands ? (y - y0) % 34 : 9;
    const c = b === 0 ? shade(base, 1.14) : b === 1 ? shade(base, 0.66) : b === 2 ? shade(base, 0.86) : base; // floor ledge: lit lip, shadow
    L.px(x, y, shade(c, 0.8 + n * 0.2 - (damp > 0.62 ? (damp - 0.62) * 0.5 : 0)));
  }
  const r = rng(seed);
  for (let k = 0; k < (x1 - x0) / 4; k++) {
    const sx = r.int(x0, x1 - 1), sy = r.int(y0, y1 - 8), len = r.int(8, 60);
    for (let j = 0; j < len && sy + j < y1; j++) if (r() < 0.85) L.px(sx, sy + j, shade(base, 0.6), 130);
  }
  // hairline cracks
  for (let k = 0; k < (x1 - x0) * (y1 - y0) / 5000; k++) {
    let cx = r.int(x0, x1 - 1), cy = r.int(y0, y1 - 1);
    for (let s = 0; s < r.int(5, 14); s++) {
      L.px(cx, cy, shade(base, 0.5), 200);
      cx += r.int(-1, 1); cy += 1;
      if (cx < x0 || cx >= x1 || cy >= y1) break;
    }
  }
}

// Render with spalled patches where old brick shows through (the right building and the floor-zone wall).
function spall(L, x0, y0, x1, y1, seed, thresh = 0.74) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const n = vnoise(x / 13, y / 9, seed);
    if (n < thresh) continue;
    if (n < thresh + 0.025) { L.px(x, y, shade(A.wall, 1.18)); continue; } // chipped render edge catches light
    const row = Math.floor(y / 4), off = (row % 2) * 4;
    const mortar = y % 4 === 3 || (x + off) % 8 === 7;
    const v = hash2(Math.floor((x + off) / 8) * 3 + seed, row * 5);
    L.px(x, y, mortar ? shade(A.wallDark, 0.95) : shade(mix(A.brickRed, A.wall, 0.6), 0.72 + v * 0.3));
  }
}

function brickWall(L, x0, y0, x1, y1, base, seed) {
  for (let y = y0; y < y1; y++) {
    const row = Math.floor((y - y0) / 4), off = (row % 2) * 4;
    for (let x = x0; x < x1; x++) {
      const bx = Math.floor((x - x0 + off) / 8);
      const v = hash2(bx * 3 + seed, row * 5);
      const mortar = (y - y0) % 4 === 3 || (x - x0 + off) % 8 === 7;
      let c = mortar ? shade(base, 0.6) : shade(mix(base, A.brickRed, 0.06 + v * 0.18), 0.84 + v * 0.2 + ((y - y0) % 4 === 0 ? 0.06 : 0));
      if (!mortar && v > 0.96) c = shade(base, 0.42); // broken-out brick
      const damp = vnoise(x / 17, y / 21, seed);
      L.px(x, y, shade(c, 0.94 + hash2(x, y) * 0.1 - (damp > 0.6 ? 0.12 : 0)));
    }
  }
  const r = rng(seed);
  for (let k = 0; k < (x1 - x0) / 5; k++) {
    const sx = r.int(x0, x1 - 1), sy = r.int(y0, y1 - 8), len = r.int(8, 40);
    for (let j = 0; j < len && sy + j < y1; j++) if (r() < 0.8) L.px(sx, sy + j, shade(base, 0.55), 110);
  }
}

// Small mosaic tile cladding (common on old walk-ups), with floor bands, missing tiles and grime.
function tileWall(L, x0, y0, x1, y1, base, seed, tw = 6, th = 5) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const band = (y - y0) % 34;
    if (band < 3) { L.px(x, y, shade(A.concrete, band === 0 ? 1.1 : band === 1 ? 0.62 : 0.8)); continue; }
    const gx = (x - x0) % tw, gy = (y - y0 - 3) % th;
    const tv = hash2(Math.floor((x - x0) / tw) * 7 + seed, Math.floor((y - y0 - 3) / th) * 13);
    const damp = vnoise(x / 19, y / 13, seed);
    let c;
    if (gx === tw - 1 || gy === th - 1) c = shade(base, 0.84);
    else if (tv < 0.02) c = shade(A.concreteDark, 0.85);                    // missing tile
    else c = shade(mix(base, A.wall, vnoise(x / 40, y / 30, seed + 4) * 0.6), 0.88 + tv * 0.16 + (gy === 0 ? 0.04 : 0));
    L.px(x, y, shade(c, 0.95 + hash2(x, y + seed) * 0.08 - (damp > 0.6 ? (damp - 0.6) * 0.6 : 0)));
  }
  const r = rng(seed + 3);
  for (let k = 0; k < (x1 - x0) / 5; k++) {
    const sx = r.int(x0, x1 - 1), sy = r.int(y0, y1 - 8), len = r.int(8, 50);
    for (let j = 0; j < len && sy + j < y1; j++) if (r() < 0.85) L.px(sx, sy + j, shade(base, 0.6), 120);
  }
}

// dark water streaks running down from a sill, AC tray or pipe joint
function streaks(L, x0, x1, y, seed, maxLen = 22, col = A.wallDark) {
  for (let x = x0; x < x1; x++) {
    if (hash2(x, seed) < 0.45) continue;
    const len = 3 + Math.floor(hash2(x + 3, seed) * maxLen);
    for (let j = 0; j < len; j++) L.px(x, y + j, col, Math.floor(110 * (1 - j / len)));
  }
}

// ---------- windows ----------

function window2(L, x, y, w, h, seed, lit, kind) {
  L.rect(x - 1, y - 1, w + 2, h + 2, A.wallDark);
  const r = rng(seed * 7 + 1);
  if (!kind) kind = lit ? 'lit' : r() < 0.035 ? 'lamp' : r.pick(['dark', 'curtain', 'curtain', 'blinds', 'shelf', 'plant', 'dark', 'curtain', 'dark']);
  const cc = r.pick([A.curtainA, A.curtainB, A.curtainC]);
  const cw = Math.max(2, Math.floor(w / 3) - (r() < 0.5 ? 1 : 0));
  const mx = Math.floor(w / 2), my = Math.floor(h / 2);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const X = x + i, Y = y + j;
    const frame = i === mx || (j === my && kind !== 'blinds');
    if (frame) { L.px(X, Y, shade(A.wallDark, 1.3)); continue; }
    if (kind === 'lit') {
      // warm room behind the glass: brighter at the top, a curtain pulled left, a plant silhouette in the corner
      const plant = i > w - 5 && j > h - 6 && hash2(X, Y) < 0.6;
      const curtain = i < 2;
      const c = plant ? hex('#3a2a18') : curtain ? shade(hex('#7a3a2a'), 0.9 + (i === 1 ? 0.15 : 0) + (j % 3 === 0 ? -0.1 : 0))
        : shade(A.windowLit, 0.75 + 0.35 * (1 - j / h) + hash2(X, Y) * 0.12);
      L.px(X, Y, c); L.aux(X, Y, 0, plant ? 40 : curtain ? 90 : 150);
      continue;
    }
    let c = shade(A.windowDim, 0.8 + hash2(X + seed, Y) * 0.3);
    if ((i + j + seed) % 7 === 0 && j < h / 2) c = hex('#3a4458'); // cool streak of sky caught in the glass
    if (kind === 'curtain' && (i < cw || i >= w - cw)) c = shade(cc, ((i % 2) ? 0.8 : 1.05) * (j === 0 ? 1.2 : 1));
    if (kind === 'blinds') c = j % 2 ? shade(A.windowDim, 0.7) : shade(hex('#4a4650'), 0.85 + hash2(X, Y) * 0.15);
    if (kind === 'shelf') {
      if (j === h - 2 || j === my - 1) c = hex('#3a3236');
      else if ((j === h - 3 || j === h - 4 || j === my - 2) && hash2(X, seed) < 0.55) c = shade(hex('#3c3a44'), 0.8 + hash2(i, j + seed) * 0.5);
    }
    if (kind === 'plant' && j > h - 5 && i > 1 && hash2(X, Y + 1) < 0.5 + (j - h + 5) * 0.1) c = j === h - 1 ? shade(A.pot, 0.6) : shade(A.leafDark, 1.2);
    L.px(X, Y, c);
    if (kind === 'lamp') {
      // a small lamp in the far corner: two warm pixels and a faint pool of light on the wall
      const lx = w - 3, ly = h - 4, d = Math.abs(i - lx) + Math.abs(j - ly);
      if (d === 0 || (i === lx && j === ly + 1)) { L.px(X, Y, hex('#e0a860')); L.aux(X, Y, 0, 150); }
      else if (i === lx && j === ly - 1) L.px(X, Y, hex('#4a3020'));
      else if (d < 4) { L.px(X, Y, mix(c, hex('#8a6038'), 0.5 - d * 0.1)); L.aux(X, Y, 0, 40 - d * 8); }
    }
  }
  L.rect(x - 2, y + h + 1, w + 4, 1, shade(A.concrete, 1.08));        // sill, lit lip
  L.rect(x - 1, y + h + 2, w + 2, 1, A.wallDark, 150);                 // its shadow
  streaks(L, x - 1, x + w + 1, y + h + 3, seed, 16);
}

// Irregular windows for one building face: some blank, some behind steel cage grilles, some with an AC unit.
function windows(L, x0, x1, top, bottom, seed, skip = () => false) {
  const r = rng(seed);
  for (let fy = top + 12; fy < bottom - 22; fy += 34) {
    let x = x0 + r.int(8, 16);
    while (x < x1 - 18) {
      const w = r.pick([8, 10, 10, 12, 14]), h = r.pick([10, 12, 12]);
      if (!skip(x, fy, w) && r() > 0.16) {
        window2(L, x, fy, w, h, x * 13 + fy, false);
        const roll = r();
        if (roll < 0.3) cage(L, x, fy, w, h, x + fy);
        else if (roll < 0.52) acUnit(L, x + Math.floor(w / 2) - 7, fy + h + 3);
        else if (roll < 0.6) { L.rect(x - 2, fy - 4, w + 4, 2, A.metal); L.rect(x - 2, fy - 4, w + 4, 1, A.metalLight); } // rain hood
      }
      x += w + r.int(14, 26);
    }
  }
}

// steel cage grille boxed out from a window, with pots and a towel inside
function cage(L, x, y, w, h, seed) {
  const r = rng(seed);
  L.rect(x - 3, y - 3, w + 6, 1, A.metalLight);
  for (let i = -2; i < w + 3; i += 3) L.rect(x + i, y - 2, 1, h + 4, A.metal);
  L.rect(x - 3, y + h / 2 | 0, w + 6, 1, A.metal);
  L.rect(x - 3, y + h + 2, w + 6, 1, A.metalLight);
  L.rect(x - 3, y + h + 3, w + 6, 1, A.wallDark);
  if (r() < 0.3) for (let k = 0; k < 2; k++) { const px = x + 1 + k * (w - 5); plant(L, px, y + h + 2, 0, seed + k, 0.6); }
  if (r() < 0.4) { const tx = x + r.int(0, w - 4); L.rect(tx, y - 2, 4, 5, r.pick([A.cloth1, A.cloth3, A.cloth2])); L.rect(tx, y + 1, 4, 1, A.cloth3); }
  streaks(L, x - 2, x + w + 2, y + h + 4, seed + 5, 10, A.rust);
}

// ---------- props ----------

// AC unit: fan grille, side vents, wall brackets, drip pipe and the rust run it leaves. Dark: only rim light up here.
function acUnit(L, x, y, big = false, dim = 0.55) {
  const w = big ? 22 : 14, h = big ? 16 : 10, base = shade(C.ac, dim);
  L.noisy(x, y, w, h, base, 0.12, x + y);
  L.rect(x, y, w, 1, shade(base, 1.35)); L.rect(x, y + h - 1, w, 1, shade(base, 0.55)); L.rect(x + w - 1, y, 1, h, shade(base, 0.7));
  const rr = big ? 6 : 4, cx = x + rr + 1, cy = y + Math.floor(h / 2);
  for (let j = -rr; j <= rr; j++) for (let i = -rr; i <= rr; i++) {
    const d = Math.sqrt(i * i + j * j);
    if (d > rr + 0.4) continue;
    let c = shade(base, 0.45);                                  // dark hole behind the grille
    if (d > rr - 0.6) c = shade(base, 0.75);                    // outer ring
    else if (Math.abs(d - rr * 0.55) < 0.5) c = shade(base, 0.85); // inner ring
    else if (i === 0 || j === 0) c = shade(base, 0.8);          // spokes
    if (d < 1) c = shade(base, 1.1);                            // hub
    L.px(cx + i, cy + j, c);
  }
  for (let i = x + rr * 2 + 3; i < x + w - 2; i += 2) L.rect(i, y + 2, 1, h - 4, shade(base, 0.6)); // side vent slats
  L.px(x + w - 3, y + h - 3, shade(base, 1.2));
  // brackets and drip pipe
  L.line(x + 1, y + h, x + 1, y + h + 2, A.metal); L.line(x + w - 2, y + h, x + w - 2, y + h + 2, A.metal);
  L.rect(x + w - 4, y + h, 1, big ? 6 : 4, A.metal);
  streaks(L, x + w - 6, x + w - 1, y + h + (big ? 6 : 4), x * 3 + y, 18, A.rust);
}

// bank of electric meters with dials, seals and conduits running up into the masonry
function meters(L, x, y, n, topY) {
  for (let k = 0; k < n; k++) {
    const bx = x + k * 8, gray = shade(hex('#5a5c60'), 0.8 + hash2(k, 4) * 0.2);
    L.rect(bx, y, 7, 11, gray); L.rect(bx, y, 7, 1, shade(gray, 1.3)); L.rect(bx, y + 10, 7, 1, shade(gray, 0.5));
    L.rect(bx + 1, y + 2, 5, 4, hex('#1a1c20')); L.px(bx + 2, y + 3, hex('#8a9a8a')); L.px(bx + 4, y + 3, hex('#8a9a8a'));
    L.rect(bx + 2, y + 5, 3, 1, hex('#2a2c30'));
    L.px(bx + 3, y + 8, hex('#8a2a2a')); L.px(bx + 1, y + 8, shade(gray, 0.6));
    L.rect(bx + 3, topY, 1, y - topY, A.metal); L.px(bx + 3, y - 1, A.metalLight);
    for (let yy = topY + 6; yy < y - 2; yy += 10) L.rect(bx + 2, yy, 3, 1, A.wallDark);
  }
  // cable loop under the bank
  L.cable(x + 1, y + 11, x + n * 8 - 2, y + 11, 4, A.cable);
}

function breakerBox(L, x, y, w = 12, h = 16) {
  const g = hex('#4a4e4a');
  L.noisy(x, y, w, h, g, 0.1, x);
  L.rect(x, y, w, 1, shade(g, 1.35)); L.rect(x + w - 1, y, 1, h, shade(g, 0.6)); L.rect(x, y + h - 1, w, 1, shade(g, 0.5));
  L.rect(x + 1, y + 1, 1, h - 2, shade(g, 0.6));                                    // hinge side seam
  L.rect(x + w - 3, y + Math.floor(h / 2) - 1, 1, 3, A.metalLight);                  // latch
  for (const [dx, dy] of [[0, 2], [-1, 3], [1, 3], [-2, 4], [-1, 4], [0, 4], [1, 4], [2, 4]]) L.px(x + Math.floor(w / 2) + dx, y + 1 + dy, hex('#a08a2a')); // warning triangle
  L.px(x + Math.floor(w / 2), y + 4, hex('#1a1a1a'));
  L.rect(x + 3, y + h - 5, w - 6, 2, A.paper, 180);
  streaks(L, x, x + w, y + h, x + y, 10, A.rust);
}

function conduit(L, x, y0, y1) {
  L.rect(x, y0, 2, y1 - y0, shade(A.metal, 1.1)); L.rect(x, y0, 1, y1 - y0, A.metalLight);
  for (let y = y0 + 6; y < y1; y += 14) { L.rect(x - 1, y, 4, 2, A.wallDark); L.px(x - 1, y, A.metalLight); }
}

function drainpipe(L, x, y0, y1) {
  L.rect(x, y0, 3, y1 - y0, A.metal);
  L.rect(x, y0, 1, y1 - y0, A.metalLight);
  L.rect(x + 2, y0, 1, y1 - y0, shade(A.metal, 0.7));
  for (let y = y0 + 10; y < y1; y += 26) {
    L.rect(x - 1, y, 5, 2, shade(A.metal, 1.2)); L.rect(x - 1, y + 2, 5, 1, A.wallDark);   // joint collar
    L.px(x - 2, y + 1, A.wallDark); L.px(x + 4, y + 1, A.wallDark);                           // bracket bolts
    streaks(L, x - 1, x + 4, y + 3, x + y, 8, A.rust);
  }
}

function poster(L, x, y, w, h, base, accent, seed) {
  const r = rng(seed);
  const tear = r.int(0, 3);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (i + j < tear) continue;                                                  // torn top-left corner
    if (j === h - 1 && hash2(x + i, seed) < 0.45) continue;                      // ragged bottom
    if (i >= w - 3 && j >= h - 3 && (w - 1 - i) + (h - 1 - j) < 3) continue;     // peeled corner (drawn below)
    let c = shade(base, 0.82 + hash2(x + i, y + j) * 0.2 - j * 0.008);
    if (j >= 1 && j <= 3) c = shade(accent, 0.9 + hash2(i, j) * 0.15);           // header band
    L.px(x + i, y + j, c);
  }
  scrawl(L, x + 2, y + 6, w - 4, Math.floor((h - 8) / 2), shade(base, 0.45), seed, 220);
  if (h > 12) L.rect(x + 2, y + h - 5, Math.floor(w / 2), 2, shade(accent, 0.8));  // a photo or a price block
  // peeled corner flap: paler back of the paper and its shadow
  L.px(x + w - 2, y + h - 3, shade(base, 1.25)); L.px(x + w - 3, y + h - 2, shade(base, 1.25)); L.px(x + w - 2, y + h - 2, shade(base, 1.15));
  L.px(x + w - 1, y + h - 1, A.wallDark, 140);
  L.px(x + 1, y, A.metalLight); L.px(x + w - 2, y, A.metalLight);              // staples
}

function notice(L, x, y, seed) {
  L.rect(x, y, 6, 8, shade(A.paper, 0.85 + hash2(x, y) * 0.2));
  scrawl(L, x + 1, y + 2, 4, 3, shade(A.paper, 0.4), seed, 230);
  L.px(x + 5, y + 7, A.wallDark);
}

function plant(L, x, y, size, seed, dim = 1) {
  // pot on the ground at y, leaves fanning up and out
  const r = rng(seed * 3 + 7);
  const pw = 5 + size * 2, ph = 3 + size;
  const potC = shade(r() < 0.5 ? A.pot : A.potGrey, dim);
  for (let j = 0; j < ph; j++) {
    const inset = Math.floor((j / ph) * 1.5);
    L.rect(x + inset, y - ph + j, pw - inset * 2, 1, shade(potC, j === 0 ? 1.3 : 0.75 + (ph - j) * 0.04));
  }
  L.rect(x - 1, y - ph, pw + 2, 1, shade(potC, 1.15));
  const sx = x + Math.floor(pw / 2), sy = y - ph;
  const n = 8 + size * 9;
  for (let k = 0; k < n; k++) {
    const ang = -Math.PI / 2 + (r() - 0.5) * (1.9 + size * 0.3);
    const len = 2 + r() * (3 + size * 4.5);
    const bx = sx + (r() - 0.5) * size * 2, by = sy - r() * size * 2;
    const ex = Math.round(bx + Math.cos(ang) * len), ey = Math.round(by + Math.sin(ang) * len);
    L.line(Math.round(bx), Math.round(by), ex, ey, shade(r() < 0.5 ? A.leafDark : A.leaf, dim));
    L.px(ex, ey, shade(r() < 0.5 ? A.leafLight : A.leaf, dim));
    if (size > 0 && r() < 0.5) L.px(ex + (ang < -Math.PI / 2 ? -1 : 1), ey, shade(A.leaf, dim));   // leaf blade
  }
}

function stool(L, x, y, c) {
  L.rect(x - 1, y - 7, 7, 1, shade(c, 1.35));
  L.rect(x - 1, y - 6, 7, 2, c);
  L.px(x + 2, y - 5, shade(c, 0.4));                                    // grip hole
  L.rect(x, y - 4, 1, 3, shade(c, 0.85)); L.rect(x + 4, y - 4, 1, 3, shade(c, 0.85));
  L.px(x - 1, y - 1, shade(c, 0.85)); L.px(x + 5, y - 1, shade(c, 0.85)); // splayed feet
  L.rect(x + 1, y - 3, 3, 1, shade(c, 0.7));                            // cross brace
}

function gasCan(L, x, y, c) {
  L.rect(x + 1, y - 11, 5, 1, shade(c, 1.2)); L.rect(x, y - 10, 7, 9, c); L.rect(x + 1, y - 1, 5, 1, shade(c, 0.6));
  L.rect(x + 1, y - 10, 1, 9, shade(c, 1.3)); L.rect(x + 5, y - 10, 1, 9, shade(c, 0.7));
  L.rect(x, y - 6, 7, 1, shade(c, 0.6));
  L.rect(x + 2, y - 14, 3, 3, A.metalLight); L.px(x + 3, y - 13, A.wallDark);         // valve and guard ring
  L.rect(x + 2, y - 4, 3, 2, A.paper, 170);
}

function bucket(L, x, y, c) {
  for (let j = 0; j < 6; j++) L.rect(x + (j > 3 ? 1 : 0), y - 6 + j, 7 - (j > 3 ? 2 : 0), 1, shade(c, j === 0 ? 1.4 : 0.8 + j * 0.03));
  L.px(x - 1, y - 7, shade(c, 0.6)); L.px(x + 7, y - 7, shade(c, 0.6));
  L.line(x, y - 8, x + 3, y - 10, A.metal); L.line(x + 3, y - 10, x + 6, y - 8, A.metal);
}

function binBags(L, x, y, n, seed) {
  const r = rng(seed);
  for (let k = 0; k < n; k++) {
    const bw = r.int(8, 11), bh = r.int(6, 8), bx = x + k * (bw - 3) + r.int(-1, 1), by = y - (k % 2 ? 2 : 0);
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
      const dx = (i - bw / 2 + 0.5) / (bw / 2), dy = (j - bh) / bh;
      if (dx * dx + dy * dy > 1) continue;
      const sheen = hash2(bx + i, by + j) < 0.08 || (j === Math.floor(bh * 0.35) && i > 1 && i < bw / 2);
      L.px(bx + i, by - bh + j, sheen ? hex('#3a3e48') : shade(A.bag, 0.9 + hash2(i, j) * 0.3));
    }
    L.rect(bx + Math.floor(bw / 2) - 1, by - bh - 2, 2, 2, shade(A.bag, 1.5));   // knot
    L.wet(bx, by - bh, bw, bh, 90);
  }
}

function cardboard(L, x, y, w, h, lean = 0) {
  for (let j = 0; j < h; j++) {
    const off = Math.round((h - j) * lean);
    for (let i = 0; i < w; i++) {
      const wet = j > h - 4;
      L.px(x + i + off, y - h + j, shade(A.card, (wet ? 0.6 : 0.85) + hash2(x + i, j) * 0.15 + (i % 7 === 0 ? -0.15 : 0)));
    }
  }
  L.rect(x + Math.round(h * lean * 0.5) + 1, y - Math.floor(h / 2), w - 2, 1, shade(A.card, 1.35)); // tape
  scrawl(L, x + 2 + Math.round(h * lean * 0.7), y - h + 3, Math.max(2, w - 4), 1, shade(A.card, 0.45), x, 200);
}

function bike(L, x, y) {
  const fr = hex('#6a2a22'), tyre = hex('#121216');
  for (const hx of [x + 5, x + 20]) {
    for (let a = 0; a < 32; a++) { const t = (a / 32) * Math.PI * 2; L.px(Math.round(hx + Math.cos(t) * 5), Math.round(y - 6 + Math.sin(t) * 5), tyre); }
    for (let a = 0; a < 4; a++) { const t = (a / 4) * Math.PI + 0.3; L.line(Math.round(hx - Math.cos(t) * 4), Math.round(y - 6 - Math.sin(t) * 4), Math.round(hx + Math.cos(t) * 4), Math.round(y - 6 + Math.sin(t) * 4), shade(A.metal, 1.2), 160); }
    L.px(hx, y - 6, A.metalLight);
  }
  const R = [x + 5, y - 6], B = [x + 12, y - 6], S = [x + 10, y - 13], Hh = [x + 18, y - 13], F = [x + 20, y - 6];
  for (const [p, q] of [[R, B], [B, S], [S, R], [B, Hh], [S, Hh], [Hh, F]]) L.line(p[0], p[1], q[0], q[1], fr);
  L.rect(x + 8, y - 15, 4, 1, hex('#1a1a1e')); L.px(x + 10, y - 14, A.metal);           // saddle
  L.line(x + 17, y - 16, x + 20, y - 16, A.metalLight); L.px(x + 18, y - 15, A.metal);  // bars
  L.rect(x + 20, y - 15, 5, 3, shade(A.metal, 0.9)); L.rect(x + 20, y - 15, 5, 1, A.metalLight); // basket
  L.px(x + 3, y - 10, hex('#7a2020'));                                                   // rear reflector
}

function scooter(L, x, y) {
  const body = hex('#5a6a72'), dark = hex('#1a1c20');
  for (const hx of [x + 4, x + 21]) {
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j <= 10) L.px(hx + i, y - 4 + j, i * i + j * j <= 2 ? A.metal : dark);
  }
  // rear cowl
  for (let j = 0; j < 8; j++) {
    const x0 = x + 1 + Math.max(0, 3 - j), x1 = x + 12 - Math.max(0, j - 5);
    L.rect(x0, y - 13 + j, x1 - x0, 1, shade(body, j === 0 ? 1.3 : 0.95 - j * 0.03));
  }
  L.rect(x + 2, y - 15, 9, 2, dark); L.rect(x + 2, y - 15, 9, 1, hex('#2a2a30'));      // seat
  L.rect(x + 11, y - 7, 6, 2, shade(body, 0.8));                                       // floorboard
  L.rect(x + 17, y - 15, 3, 9, body); L.rect(x + 17, y - 15, 1, 9, shade(body, 1.3)); // leg shield
  L.line(x + 19, y - 15, x + 21, y - 19, A.metal);                                     // column
  L.rect(x + 18, y - 20, 6, 1, A.metalLight); L.rect(x + 22, y - 21, 2, 2, shade(body, 1.1));
  L.px(x + 24, y - 20, hex('#8a8a7a'));                                                // headlamp (off)
  L.rect(x + 19, y - 6, 5, 2, shade(body, 0.85));                                      // front fender
  L.px(x + 1, y - 9, hex('#7a1a1a'));                                                  // tail light
  L.wet(x, y - 15, 25, 3, 80);
}

function styroStack(L, x, y, n) {
  for (let k = 0; k < n; k++) {
    const by = y - (k + 1) * 6;
    L.noisy(x, by, 14, 6, A.styro, 0.08, x + k);
    L.rect(x, by, 14, 1, shade(A.styro, 1.2)); L.rect(x, by + 5, 14, 1, shade(A.styro, 0.6));
    L.rect(x + 2, by + 2, 5, 1, hex('#2a4a8a'), 200); L.rect(x + 8, by + 3, 3, 1, hex('#8a2a2a'), 180); // marker scrawl
  }
}

function bottleCrate(L, x, y) {
  const g = hex('#2a4a3a');
  for (let k = 0; k < 6; k++) { const bc = k % 3 ? hex('#3a5a2a') : hex('#5a3a1a'); L.rect(x + 1 + k * 2, y - 11, 1, 4, bc); L.px(x + 1 + k * 2, y - 12, A.metalLight); }
  L.rect(x, y - 8, 13, 8, g); L.rect(x, y - 8, 13, 1, shade(g, 1.4));
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) L.rect(x + 1 + i * 3, y - 6 + j * 3, 2, 2, shade(g, 0.5));
}

function labelledCrate(L, x, y, w, h, seed) {
  crate(L, x, y, w, h);
  L.rect(x + 2, y + 2, Math.min(6, w - 4), 3, shade(A.paper, 0.9));
  scrawl(L, x + 3, y + 3, Math.min(4, w - 6), 1, shade(A.paper, 0.4), seed, 220);
}

function waterTank(L, x, y, w, h, legTo) {
  for (let i = 0; i < w; i++) {
    const t = i / (w - 1), k = 0.65 + Math.sin(t * Math.PI) * 0.35 + (t > 0.25 && t < 0.4 ? 0.15 : 0);
    for (let j = 0; j < h; j++) L.px(x + i, y + j, shade(A.metal, k * (1.05 + hash2(x + i, y + j) * 0.08) * ((j - 2) % 7 === 0 ? 0.8 : 1)));
  }
  L.rect(x - 1, y, w + 2, 2, A.metalLight); L.rect(x - 1, y, w + 2, 1, shade(A.metalLight, 1.35)); L.rect(x + Math.floor(w / 2) - 2, y - 2, 5, 2, shade(A.metal, 0.9)); // lid and hatch
  for (let k = 0; k < 4; k++) L.rect(x + 1 + Math.round(k * (w - 3) / 3), y + h, 2, legTo - y - h, A.pole);
  L.line(x + 2, legTo - 1, x + w - 3, y + h + 1, A.pole, 160); L.line(x + 2, y + h + 1, x + w - 3, legTo - 1, A.pole, 160); // cross bracing
  // ladder up the right side
  const lx = x + w + 1;
  L.rect(lx, y - 2, 1, legTo - y + 2, A.metalLight); L.rect(lx + 3, y - 2, 1, legTo - y + 2, A.metal);
  for (let yy = y; yy < legTo; yy += 3) L.rect(lx, yy, 4, 1, A.metal);
  streaks(L, x, x + w, y + h, x + y, 6, A.rust);
}

function antenna(L, x, yTop, yBot, seed) {
  L.rect(x, yTop, 1, yBot - yTop, A.pole);
  const r = rng(seed);
  for (let k = 0; k < 4; k++) {
    const yy = yTop + 3 + k * 4, half = 7 - k;
    L.rect(x - half, yy, half * 2 + 1, 1, A.pole);
    for (let i = -half; i <= half; i += 2) L.px(x + i, yy + 1, A.pole);
  }
  L.line(x, yTop + 6, x - r.int(8, 12), yBot, A.cable, 150); L.line(x, yTop + 6, x + r.int(8, 12), yBot, A.cable, 150); // guy wires
}

function dish(L, x, y) {
  // satellite dish side-on, tilted up to the left, on a wall bracket
  for (let j = 0; j < 9; j++) {
    const w = Math.round(Math.sin((j / 8) * Math.PI) * 3) + 1;
    L.rect(x + 3 - w, y + j, w, 1, shade(hex('#8a8c90'), 0.6 + j * 0.04));
    L.px(x + 3, y + j, shade(hex('#8a8c90'), 0.9));
  }
  L.line(x + 3, y + 4, x - 3, y + 1, A.metal); L.rect(x - 4, y, 2, 2, A.metalLight);  // feed arm and LNB
  L.rect(x + 4, y + 4, 3, 1, A.metal); L.rect(x + 6, y + 2, 1, 6, A.metal);           // mount
  L.line(x + 6, y + 7, x + 8, y + 16, A.cable, 200);
}

function laundry(L, x0, y0, x1, y1, seed) {
  L.cable(x0, y0, x1, y1, 4, A.cable);
  const r = rng(seed);
  const cols = [A.cloth1, A.cloth2, A.cloth3, A.cloth4, hex('#5a5a62'), hex('#7a6a4a')];
  let x = x0 + 3;
  while (x < x1 - 6) {
    const kind = r.pick(['shirt', 'shirt', 'pants', 'towel', 'sock', 'dress']);
    const c = r.pick(cols);
    const t = (x - x0) / (x1 - x0), y = Math.round(y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * 4) + 1;
    const px = (i, j, k = 1) => L.px(x + i, y + j, shade(c, k * (0.85 + hash2(x + i, y + j) * 0.15)));
    let w = 0;
    if (kind === 'shirt') {
      w = 7;
      for (let j = 0; j < 9; j++) for (let i = 0; i < 7; i++) {
        if (j < 3 || (i > 0 && i < 6)) px(i, j, i === 3 && j < 2 ? 0.6 : (i === 1 || i === 5) && j > 2 ? 0.8 : 1);
      }
      px(3, 0, 0.5);
    } else if (kind === 'pants') {
      w = 6;
      for (let j = 0; j < 11; j++) for (let i = 0; i < 6; i++) if (j < 3 || i !== 2 && i !== 3) px(i, j, j === 0 ? 0.7 : i === 0 || i === 4 ? 0.85 : 1);
    } else if (kind === 'towel') {
      w = r.int(6, 8);
      for (let j = 0; j < 10; j++) for (let i = 0; i < w; i++) if (!(j === 9 && hash2(x + i, 3) < 0.4)) px(i, j, j === 7 || j === 8 ? 1.35 : 1);
    } else if (kind === 'sock') {
      w = 3;
      for (let j = 0; j < 5; j++) px(0, j), px(1, j); px(2, 4); px(2, 3);
    } else {
      w = 7;
      for (let j = 0; j < 12; j++) { const half = 1 + Math.floor(j / 3); for (let i = 3 - half; i <= 3 + half && i < 7; i++) if (i >= 0) px(i, j, i === 3 ? 0.9 : 1); }
    }
    L.px(x, y - 1, A.metalLight); L.px(x + w - 1, y - 1, A.metalLight); // pegs
    x += w + r.int(2, 5);
  }
}

function railing(L, x0, x1, y, h) {
  L.rect(x0, y - h, x1 - x0, 1, hex('#5c606c'));
  L.rect(x0, y - Math.floor(h / 2), x1 - x0, 1, A.metal);
  for (let x = x0; x < x1; x += 6) { L.rect(x, y - h, 1, h, A.metal); L.px(x, y - h, hex('#6c707c')); }
}

function grating(L, x0, x1, y) {
  for (let x = x0; x < x1; x++) {
    L.px(x, y, hex('#8a8f9c')); L.px(x, y + 1, (x % 3) ? A.metal : A.wallDark); L.px(x, y + 2, A.wallDark);
  }
  L.wet(x0, y, x1 - x0, 1, 120);
}

function corrugatedAwning(L, x0, x1, y) {
  // rusty corrugated sheet seen from the front and a little above, like the mood-teal reference
  const AH = 12;
  for (let x = x0; x <= x1; x++) {
    const rib = (x - x0) % 4;
    for (let j = 0; j < AH; j++) {
      let c = rib === 0 ? A.corrLight : rib === 3 ? A.corrDark : A.corr;
      const rust = vnoise(x / 6, (y + j) / 3, 5) > 0.62 || hash2(Math.floor(x / 3), Math.floor((y + j) / 2)) < 0.18;
      if (rust) c = mix(c, A.rust, 0.65);
      if (j === 5 && (x - x0) % 21 === 10) c = shade(A.metalLight, 1.1);  // screw heads along a purlin
      L.px(x, y + j, shade(c, 0.7 + j * 0.03 + hash2(x, y + j) * 0.1));
    }
    if ((x - x0) % 4 === 0) L.px(x, y + AH + 1, A.corrDark);                 // ribbed edge drips
    if (hash2(x, 91) < 0.14) L.px(x, y + AH + 1 + Math.floor(hash2(x, 92) * 3), hex('#7a8aa0'), 150); // hanging drops
  }
  L.rect(x0 - 1, y - 1, x1 - x0 + 3, 1, shade(A.corrLight, 1.2));
  L.rect(x0, y + AH, x1 - x0 + 1, 1, A.corrDark);
  // brackets back to the wall
  for (const bx of [x0 + 2, x0 + Math.floor((x1 - x0) / 2), x1 - 2]) L.line(bx, y + AH, bx - 4, y + AH + 8, A.metal);
  L.wet(x0, y, x1 - x0 + 1, AH, 40);
}

function fishTank(L, x, y, w, h) {
  L.rect(x - 2, y - 2, w + 4, h + 4, hex('#2a2e34'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = mix(A.water, A.teal, 0.1 + 0.12 * Math.sin((i + j * 0.6) * 0.35) + (j < 3 ? 0.35 - j * 0.1 : 0));
    L.px(x + i, y + j, c); L.aux(x + i, y + j, 0, 46 + Math.floor((1 - j / h) * 30 + hash2(x + i, y + j) * 18));
  }
  // gravel: mixed pebbles
  for (let i = 0; i < w; i++) for (let j = h - 3; j < h; j++) {
    const v = hash2(x + i, j * 5);
    if (j === h - 3 && v < 0.5) continue;
    const c = v < 0.3 ? shade(A.awnCream, 0.55) : v < 0.6 ? shade(A.awnCream, 0.38) : v < 0.8 ? hex('#5a4a3a') : hex('#3a4a4a');
    L.px(x + i, y + j, c); L.aux(x + i, y + j, 0, 30);
  }
  // driftwood and a rock
  L.line(x + 22, y + h - 3, x + 30, y + h - 8, hex('#3a2a1e')); L.line(x + 23, y + h - 3, x + 31, y + h - 7, hex('#4a3626'));
  L.rect(x + 3, y + h - 6, 5, 3, hex('#2a3434')); L.rect(x + 4, y + h - 7, 3, 1, hex('#3a4646'));
  // plants: tall stems with leaves
  const r = rng(13);
  for (let k = 0; k < 9; k++) {
    const px = x + 1 + Math.floor(hash2(k, 5) * (w - 2)), hh = 4 + Math.floor(hash2(k, 6) * (h - 9));
    const col = k % 3 === 0 ? hex('#3a7a4a') : A.weed;
    for (let j = 0; j < hh; j++) {
      const sway = Math.round(Math.sin(j * 0.5 + k) * 0.8);
      L.px(px + sway, y + h - 3 - j, col); L.aux(px + sway, y + h - 3 - j, 0, 26);
      if (j % 2 === 1 && j > 1) { const s = r() < 0.5 ? -1 : 1; L.px(px + sway + s, y + h - 3 - j, shade(col, 1.2)); L.aux(px + sway + s, y + h - 3 - j, 0, 26); }
    }
  }
  // bubble column from an airstone on the left
  for (let j = 2; j < h - 4; j += 2) { const bx = x + 9 + (j % 4 ? 1 : 0); L.px(bx, y + j, hex('#a0e8e0')); L.aux(bx, y + j, 0, 160); }
  for (const [fx, fy, fc] of [[6, 6, A.fish], [16, 10, A.fish], [27, 5, hex('#d84a3a')], [34, 12, A.fish], [22, 15, hex('#d8d0c0')], [12, 15, hex('#e0a040')]]) {
    if (fx + 3 >= w) continue;
    L.rect(x + fx, y + fy, 3, 2, fc); L.px(x + fx - 1, y + fy, fc); L.px(x + fx + 3, y + fy + 1, shade(fc, 0.7)); L.emit(x + fx - 1, y + fy, 5, 2, 90);
  }
  // frame posts and a glass glint
  L.rect(x - 1, y, 1, h, hex('#3a3e44')); L.rect(x + w, y, 1, h, hex('#3a3e44'));
  for (let j = 1; j < h - 4; j++) if (j < 9) { L.px(x + w - 4 - Math.floor(j / 3), y + j, hex('#9ae0d8'), 110); }
  // filter box on the lid, price sticker on the glass
  L.rect(x + w - 10, y - 5, 8, 3, hex('#2a2c30')); L.rect(x + w - 10, y - 5, 8, 1, A.metalLight);
  L.rect(x + 1, y + 1, 4, 3, A.cream, 200); L.px(x + 2, y + 2, A.board);
  L.rect(x, y - 1, w, 1, shade(A.teal, 1.1)); L.emit(x, y - 1, w, 1, 255); // tube light on the lid
}

function shutter(L, x, w, top, bottom, seed) {
  L.rect(x - 1, top - 5, w + 2, 5, A.concreteDark);
  L.rect(x - 1, top - 5, w + 2, 1, shade(A.concrete, 1.1));                       // shutter box lip
  L.rect(x - 2, top - 5, 1, bottom - top + 5, A.metal); L.rect(x + w, top - 5, 1, bottom - top + 5, A.metal); // guide rails
  for (let y = top; y < bottom; y++) {
    const band = (y - top) % 3 === 2, hi = (y - top) % 3 === 0;
    for (let i = 0; i < w; i++) {
      const dent = vnoise((x + i) / 9, y / 5, seed) > 0.7 ? 0.85 : 1;
      L.px(x + i, y, shade(band ? A.shutterDark : A.shutter, (0.7 + hash2(x + i, y + seed) * 0.15 + (hi ? 0.08 : 0)) * dent));
    }
  }
  const r = rng(seed);
  for (let k = 0; k < w / 4; k++) {
    const sx = x + r.int(0, w - 1), sy = top + r.int(0, 6), len = r.int(6, bottom - sy);
    for (let j = 0; j < len; j++) if (r() < 0.8) L.px(sx, sy + j, A.rust, 80);
  }
  // bottom bar with a padlocked handle
  L.rect(x, bottom - 4, w, 2, shade(A.metal, 1.2)); L.rect(x, bottom - 4, w, 1, A.metalLight);
  const hx = x + Math.floor(w / 2) - 2;
  L.rect(hx, bottom - 7, 5, 2, A.metalLight); L.rect(hx + 1, bottom - 5, 3, 3, hex('#8a7a3a')); L.px(hx + 2, bottom - 4, A.wallDark);
}

function backDoor(L, x, y, w, h) {
  L.rect(x - 2, y - 2, w + 4, h + 2, A.wallDark);
  L.noisy(x, y, w, h, A.door, 0.15, x);
  L.rect(x + 2, y + 3, w - 4, 1, shade(A.door, 0.7)); L.rect(x + 2, y + h - 10, w - 4, 1, shade(A.door, 0.7));
  L.rect(x + 2, y + 3, 1, h - 13, shade(A.door, 0.75)); L.rect(x + w - 3, y + 3, 1, h - 13, shade(A.door, 1.2)); // recessed panel
  L.rect(x + w - 4, y + Math.floor(h / 2), 2, 2, A.metalLight); // handle
  L.px(x + w - 4, y + Math.floor(h / 2) + 3, A.wallDark);       // keyhole
  L.rect(x + 1, y + 1, 1, 2, A.metal); L.rect(x + 1, y + h - 6, 1, 2, A.metal); // hinges
  L.rect(x + 3, y + h - 7, w - 6, 1, A.metal);                  // kick plate
  L.rect(x - 3, y - 5, w + 6, 2, A.metal); L.rect(x - 3, y - 5, w + 6, 1, A.metalLight); // little rain hood
  streaks(L, x, x + w, y - 3, x + y, 8, A.rust);
}

function ground(L) {
  for (let y = GY; y < RH; y++) for (let x = 0; x < RW; x++) {
    const n = hash2(x, y);
    let c;
    if (y === GY) c = shade(A.curb, 1.12);                                     // lit curb edge
    else if (y < GY + 3) c = shade(A.curb, (x % 24 === 0 ? 0.55 : 0.92) + n * 0.1); // curb stones with joints
    else if (y === GY + 3) c = shade(A.asphalt, 0.55);                         // gutter line
    else {
      const patch = vnoise(x / 30, y / 6, 7) > 0.66;                          // patched asphalt
      c = shade(patch ? mix(A.asphalt, A.concreteDark, 0.35) : A.asphalt, 0.85 + n * 0.3);
    }
    L.px(x, y, c);
  }
  const r = rng(77);
  // cracks
  for (let k = 0; k < 14; k++) {
    let cx = r.int(10, RW - 10), cy = r.int(GY + 5, RH - 4);
    for (let s = 0; s < r.int(6, 18); s++) { L.px(cx, cy, shade(A.asphalt, 0.45)); cx += r.int(0, 1) ? 1 : -1; cy += r.int(-1, 1); if (cy < GY + 4) cy = GY + 4; }
  }
  // litter: cigarette butts, leaves, paper scraps, bottle caps
  for (let k = 0; k < 40; k++) {
    const lx = r.int(18, RW - 18), ly = r.int(GY + 4, RH - 2), kind = r.int(0, 3);
    if (kind === 0) { L.px(lx, ly, hex('#a89a80')); L.px(lx + 1, ly, hex('#8a5a2a')); }
    else if (kind === 1) { L.px(lx, ly, hex('#4a3a22')); L.px(lx + 1, ly - 1, hex('#3a2e1a')); }
    else if (kind === 2) L.rect(lx, ly, 3, 2, shade(A.paper, 0.6));
    else L.px(lx, ly, hex('#6a6a70'));
  }
  // drain grate
  L.rect(328, GY + 4, 16, 5, A.wallDark);
  for (let i = 0; i < 14; i++) for (let j = 0; j < 3; j++) L.px(329 + i, GY + 5 + j, i % 2 ? hex('#08080a') : A.metal);
  // manhole cover
  for (let j = -3; j <= 3; j++) for (let i = -9; i <= 9; i++) {
    if ((i * i) / 81 + (j * j) / 9 > 1) continue;
    const ring = (i * i) / 81 + (j * j) / 9 > 0.7;
    L.px(250 + i, GY + 13 + j, ring ? shade(A.metal, 0.8) : shade(A.metal, (i + j) % 3 === 0 ? 0.55 : 0.7));
  }
  L.wet(0, GY, RW, RH - GY, 150, GY);
}

// grime and moss where the wall meets the ground
function wallFoot(L, x0, x1) {
  for (let x = x0; x < x1; x++) {
    const hgt = 4 + Math.floor(vnoise(x / 8, 3, 2) * 8);
    for (let j = 0; j < hgt; j++) L.px(x, GY - 1 - j, A.wallDark, Math.floor(150 * (1 - j / hgt)));
    if (hash2(x, 41) < 0.22) L.px(x, GY - 1 - Math.floor(hash2(x, 42) * 3), hex('#2a3a22'));
  }
}

function puddle(L, x0, x1) {
  for (let x = x0; x <= x1; x++) {
    const edge = Math.min(x - x0, x1 - x) < 3;
    for (let y = GY; y < GY + (edge ? 2 : 4); y++) { L.px(x, y, A.puddle); L.aux(x, y, 1, 255); L.aux(x, y, 2, y - GY); }
  }
}

function shrine(L, x, y) {
  // tiny wall shrine on the landing: the checkpoint. One glowing incense tip, two offerings and red paper strips.
  L.rect(x, y - 12, 9, 8, A.shrine); L.rect(x - 1, y - 13, 11, 1, shade(A.shrine, 1.3));
  L.px(x - 2, y - 14, shade(A.shrine, 1.2)); L.px(x + 10, y - 14, shade(A.shrine, 1.2)); // upturned roof ends
  L.rect(x + 2, y - 10, 5, 4, hex('#2a0c0e'));
  L.px(x + 3, y - 7, hex('#8a7a3a')); L.px(x + 5, y - 7, hex('#b0803a'));               // little offerings
  L.px(x + 4, y - 9, hex('#ffb060')); L.aux(x + 4, y - 9, 0, 255);
  L.px(x + 4, y - 8, A.metal);
  L.rect(x - 1, y - 4, 11, 1, shade(A.wood, 0.8));
  L.rect(x + 1, y - 3, 2, 3, hex('#4a2a1a')); L.rect(x + 6, y - 3, 2, 3, hex('#4a2a1a')); // shelf brackets
  for (const sx of [x - 3, x + 11]) { L.rect(sx, y - 12, 1, 7, hex('#8a2024')); L.px(sx, y - 10, hex('#b08a3a')); } // red paper strips
}

// Vertical fish-shop sign: a lit teal panel with brighter tube glyphs and a tube border, like mood-teal.png.
function tealSign(L, x, y, w, h) {
  L.rect(x - 2, y - 2, w + 4, h + 4, hex('#101317'));
  L.rect(x - 2, y - 2, w + 4, 1, hex('#22262c'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const edge = i === 0 || j === 0 || i === w - 1 || j === h - 1;
    L.px(x + i, y + j, edge ? A.tealTube : shade(A.tealGlow, 0.8 + hash2(x + i, y + j) * 0.2));
    L.aux(x + i, y + j, 0, edge ? 200 : 95);
  }
  for (let c = 0; c < 3; c++) glyph(L, x + 2, y + 4 + c * 13, HANGUL[[0, 1, 3][c]], A.tealTube, 255);
  // mounting: two arms to the wall, a transformer box on top, the feed cable down to the wall
  L.rect(x + w + 2, y + 4, 4, 1, A.pole); L.rect(x + w + 2, y + h - 5, 4, 1, A.pole);
  L.rect(x + 2, y - 6, w - 4, 4, hex('#22242a')); L.rect(x + 2, y - 6, w - 4, 1, A.metalLight);
  L.line(x + w - 3, y - 6, x + w + 6, y - 14, A.cable);
}

// Board painted on the fish-shop fascia: cream invented characters on dark red, like the shop boards in the refs.
function shopBoard(L, x, y, n, seed) {
  const w = n * 9 + 4;
  L.rect(x - 1, y - 1, w + 2, 11, hex('#121216'));
  L.noisy(x, y, w, 9, A.board, 0.18, seed);
  L.rect(x, y, w, 1, shade(A.board, 1.35));
  for (let k = 0; k < n; k++) glyph(L, x + 2 + k * 9, y + 1, HANZI[(seed + k) % HANZI.length], shade(A.cream, 0.9), undefined, 235);
  streaks(L, x, x + w, y + 10, seed, 8, A.rust);
}

// green menu board with prices beside the shop door
function menuBoard(L, x, y) {
  L.rect(x - 1, y - 1, 30, 19, A.wood);
  L.noisy(x, y, 28, 17, hex('#1e3428'), 0.15, 3);
  glyph(L, x + 2, y + 1, HANZI[4].slice(0, 6), shade(A.cream, 0.85), undefined, 230);
  for (let k = 0; k < 3; k++) {
    scrawl(L, x + 11, y + 3 + k * 5, 6, 1, shade(A.cream, 0.7), k * 9, 210);
    drawText(L, ['80', '50', '35'][k], x + 19, y + 1 + k * 5, shade(A.cream, 0.75), 200);
  }
  // a little fish pictogram
  L.rect(x + 3, y + 12, 4, 2, A.fish); L.px(x + 2, y + 12, A.fish); L.px(x + 7, y + 11, A.fish); L.px(x + 7, y + 14, A.fish);
}

// An unlit old neon sign: dark glass tubes in a box, glyphs readable only as forms.
function deadSign(L, x, y, n, seed, tubeC) {
  const h = n * 11 + 3;
  L.rect(x - 1, y - 1, 11, h + 2, hex('#121216'));
  L.noisy(x, y, 9, h, hex('#24222a'), 0.15, seed);
  for (let k = 0; k < n; k++) glyph(L, x + 1, y + 2 + k * 11, HANGUL[(seed + k) % HANGUL.length], tubeC);
  L.rect(x + 9, y + 3, 3, 1, A.pole); L.rect(x + 9, y + h - 4, 3, 1, A.pole);
  streaks(L, x, x + 9, y + h + 1, seed, 14, A.rust);
}

function lantern(L, x, y) {
  // red paper lantern under the awning (unlit)
  L.rect(x, y - 3, 1, 3, A.cable);
  for (let j = 0; j < 7; j++) { const w = j === 0 || j === 6 ? 3 : j === 1 || j === 5 ? 5 : 7; L.rect(x - Math.floor(w / 2), y + j, w, 1, shade(hex('#8a2228'), 0.8 + (j === 2 ? 0.25 : 0))); }
  L.rect(x - 1, y, 3, 1, hex('#2a2a2a')); L.rect(x - 1, y + 6, 3, 1, hex('#2a2a2a'));
  L.px(x, y + 7, hex('#b08a3a')); L.px(x, y + 8, hex('#b08a3a'));
}

// ---------- skyline ----------

function farAlley(w, h) {
  // city glow behind everything (emissive, very dim, brighter toward the lower rows), then two depths of towers:
  // pale hazy ones far away with window grids, darker nearer ones with a few warm windows and rooftop tanks.
  const L = createLayer(w, h, ART);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = Math.min(1, y / 64) + (bayer(x, y) - 0.5) * 0.12;
    L.set(x, y, [Math.round(18 + 22 * t), Math.round(26 + 30 * t), Math.round(36 + 32 * t)], 250);
  }
  const r = rng(91);
  let x = -4;
  while (x < w) {
    const bw = r.int(12, 30), top = r.int(8, 34), c = [30 + r.int(0, 6), 38 + r.int(0, 6), 48 + r.int(0, 6)];
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) {
      const grid = (i % 3 === 1) && ((y - top) % 4 === 2);
      L.set(x + i, y, grid ? [c[0] + 8, c[1] + 9, c[2] + 10] : c, 250);
      if (grid && r() < 0.025) L.set(x + i, y, [150, 110, 64], 250);
    }
    if (r() < 0.35) { L.rect(x + Math.floor(bw / 2), top - 7, 1, 7, c); for (let j = 0; j < 7; j++) L.set(x + Math.floor(bw / 2), top - 7 + j, c, 250); L.set(x + Math.floor(bw / 2), top - 8, [200, 40, 50], 250); }
    x += bw + r.int(1, 5);
  }
  // nearer band: dark silhouettes (not emissive) with warm windows and tanks
  x = -10;
  while (x < w) {
    const bw = r.int(22, 46), top = r.int(28, 50), c = shade(hex('#2a2a36'), 0.9 + r() * 0.2);
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) L.px(x + i, y, c);
    for (let wy = top + 4; wy < h; wy += 5) for (let wx = x + 2; wx < x + bw - 2; wx += 4)
      if (r() < 0.035) { L.set(wx, wy, hex('#e0a868'), 250); L.set(wx + 1, wy, hex('#c89058'), 250); }
    if (r() < 0.5) { const tx = x + r.int(3, Math.max(4, bw - 12)); L.rect(tx, top - 6, 9, 5, c); L.rect(tx + 1, top - 1, 1, 1, c); L.rect(tx + 7, top - 1, 1, 1, c); }
    if (r() < 0.3) { const ax = x + r.int(2, bw - 3); L.rect(ax, top - 12, 1, 12, c); L.rect(ax - 2, top - 9, 5, 1, c); }
    x += bw + r.int(2, 14);
  }
  L.set(400, 52, hex('#3fb8b0'), 250); // a faint teal sign far away, for the mood
  for (let j = 0; j < 14; j++) for (let i = 0; i < 3; i++) if (hash2(i, j) < 0.7) L.set(400 + i, 52 + j, hex('#3fb8b0'), 250);
  return L;
}

function midAlley(w, h) {
  // closest skyline: rooftops right behind the alley with tanks, masts, dishes and a few lit windows
  const L = createLayer(w, h, ART);
  const r = rng(57);
  let x = -6;
  while (x < w) {
    const bw = r.int(34, 80), top = r.int(44, 62), c = shade(hex('#2c2834'), 0.85 + r() * 0.3);
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) L.px(x + i, y, shade(c, 0.9 + hash2(x + i, y) * 0.15 + (y === top ? 0.4 : 0)));
    for (let wy = top + 6; wy < h - 30; wy += 12) for (let wx = x + 5; wx < x + bw - 7; wx += 9) {
      const lit = r() < 0.05;
      for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) {
        if (lit) L.set(wx + i, wy + j, shade(hex('#e8a860'), 0.6 + hash2(wx + i, wy + j) * 0.4 - (i < 1 ? 0.25 : 0)), 250);
        else L.px(wx + i, wy + j, shade(c, 0.55));
      }
    }
    // rooftop clutter
    const tx = x + r.int(6, Math.max(7, bw - 26));
    if (r() < 0.7) {
      L.rect(tx, top - 13, 16, 9, shade(c, 1.15)); L.rect(tx, top - 13, 16, 1, shade(c, 1.5));
      for (let k = 0; k < 3; k++) L.rect(tx + 1 + k * 7, top - 4, 1, 4, c);
      L.rect(tx + 17, top - 14, 1, 14, c); for (let yy = top - 12; yy < top; yy += 3) L.rect(tx + 17, yy, 3, 1, c); L.rect(tx + 19, top - 14, 1, 14, c);
    }
    if (r() < 0.6) { const ax = x + r.int(2, bw - 4); L.rect(ax, top - 22, 1, 22, c); for (let k = 0; k < 3; k++) L.rect(ax - 4 + k, top - 19 + k * 4, 9 - k * 2, 1, c); }
    if (r() < 0.5) { const dx = x + r.int(4, bw - 10); for (let j = 0; j < 5; j++) L.rect(dx + (j === 0 || j === 4 ? 1 : 0), top - 7 + j, j === 0 || j === 4 ? 3 : 5, 1, shade(c, 1.3)); L.rect(dx + 5, top - 4, 2, 4, c); }
    if (r() < 0.5) { const hx = x + r.int(2, bw - 14); L.rect(hx, top - 8, 12, 8, shade(c, 0.95)); L.rect(hx - 1, top - 9, 14, 1, shade(c, 1.4)); }
    x += bw + r.int(4, 26);
  }
  return L;
}

// ---------- the room ----------

export function buildAlley() {
  const rows = tileRows();
  const { tiles } = parseTiles(rows);
  const play = createLayer(RW, RH, ART), front = createLayer(RW, RH, ART);
  const midP = 0.6, farP = 0.25;
  const far = farAlley(Math.ceil(W + (RW - W) * farP) + 2, Math.ceil(H + (RH - H) * farP) + 4);
  const mid = midAlley(Math.ceil(W + (RW - W) * midP) + 2, Math.ceil(H + (RH - H) * midP) + 4);

  // --- the shaft's back wall: a deeper, darker brick building seen between the two near ones ---
  brickWall(play, SX0, 24, SX1, MASS_BOT, A.back, 3);
  play.rect(SX0, 20, SX1 - SX0, 4, A.wallDark); play.rect(SX0, 20, SX1 - SX0, 1, shade(A.concrete, 0.9)); // its roofline
  waterTank(play, 176, 6, 18, 11, 20);
  for (const wy of [64, 98, 200, 334]) window2(play, 184, wy, 8, 10, wy, false);
  window2(play, TV_WIN.x, TV_WIN.y, TV_WIN.w, TV_WIN.h, 268, false, 'dark');     // the TV window (drawDyn)
  window2(play, 186, 128, 12, 14, 77, true);                                      // THE warm window, high up
  play.rect(200, 30, 2, MASS_BOT - 30, A.metal); play.rect(200, 30, 1, MASS_BOT - 30, A.metalLight);
  play.rect(204, 40, 1, MASS_BOT - 40, A.metal); // service pipes
  for (let y = 60; y < MASS_BOT; y += 40) { play.rect(199, y, 7, 2, A.wallDark); play.px(199, y, A.metalLight); streaks(play, 199, 206, y + 2, y, 12, A.rust); }
  play.rect(176, 160, 6, 4, hex('#3a3c42')); play.rect(176, 160, 6, 1, A.metalLight);  // a vent hood
  play.rect(173, 236, 4, 6, hex('#4a4e4a')); play.px(174, 238, hex('#a08a2a'));        // junction box
  laundry(play, SX0, 112, SX1, 110, 4);
  laundry(play, SX0, 186, SX1, 190, 9);  // above the landing, clear of the ledge
  for (let k = 0; k < 4; k++) play.cable(SX0, 52 + k * 70, SX1, 60 + k * 66, 6 + k, A.cable);
  play.cable(SX0, 296, SX1, 288, 5, A.cable); play.cable(SX0, 299, SX1, 292, 7, A.cable); // a cable bundle

  // --- left building: tile cladding ---
  tileWall(play, 0, LROOF, SX0, MASS_BOT, A.tile, 11);
  play.rect(0, LROOF, SX0, 3, shade(A.concrete, 1.05)); play.wet(0, LROOF, SX0, 1, 140); // parapet cap
  for (let x = 0; x < SX0; x += 12) play.px(x, LROOF + 1, A.concreteDark);               // coping joints
  play.rect(0, LROOF + 3, SX0, 1, A.wallDark, 160);
  antenna(play, 52, 6, LROOF, 3);
  play.px(52, 5, hex('#ff3040')); play.aux(52, 5, 0, 255);
  dish(play, 14, 29);
  play.rect(76, LROOF - 3, 30, 3, shade(A.styro, 0.55)); play.rect(76, LROOF - 2, 30, 1, shade(A.styro, 0.4)); // styrofoam-box rooftop garden
  for (const [px, s] of [[78, 0], [88, 1], [100, 0]]) plant(play, px, LROOF - 2, s, px);
  play.rect(132, LROOF - 9, 3, 9, A.metal); play.rect(130, LROOF - 11, 7, 2, A.metalLight); // vent stack
  const LRES = [[112, 150, 132, 216], [30, 238, 70, 296]];
  windows(play, 4, SX0 - 8, LROOF, MASS_BOT, 11, (x, y, w) => LRES.some(([a, b, c, d]) => x + w > a - 4 && x < c + 4 && y + 14 > b && y < d));
  cableRun(play, 98, LROOF + 3, MASS_BOT, 3);
  drainpipe(play, SX0 - 5, LROOF + 3, MASS_BOT);
  conduit(play, 8, LROOF + 4, MASS_BOT);
  play.rect(SX0 - 1, LROOF, 1, MASS_BOT - LROOF, shade(A.concrete, 0.9)); // edge catches light
  deadSign(play, 118, 168, 3, 5, hex('#4a2a38'));                         // an old vertical sign, unlit
  // a small balcony: slab, railing, pots, a hanging shirt
  play.rect(28, 274, 46, 3, shade(A.concrete, 0.95)); play.rect(28, 274, 46, 1, shade(A.concrete, 1.15));
  play.rect(28, 277, 46, 1, A.wallDark);
  window2(play, 36, 246, 12, 22, 246, false, 'curtain'); window2(play, 56, 250, 10, 18, 250, false, 'blinds');
  railing(play, 28, 74, 274, 8);
  plant(play, 30, 273, 1, 31); plant(play, 64, 273, 0, 32); bucket(play, 48, 273, hex('#3a5a7a'));
  laundry(play, 30, 244, 72, 245, 21);
  acUnit(play, 40, 280);

  // --- right building: render with spalled patches showing brick ---
  concrete(play, SX1, RROOF, RW, MASS_BOT, A.wall, 23);
  spall(play, SX1 + 4, RROOF + 4, RW, MASS_BOT, 23, 0.79);
  play.rect(SX1, RROOF, RW - SX1, 3, shade(A.concrete, 1.05)); play.wet(SX1, RROOF, RW - SX1, 1, 140);
  for (let x = SX1; x < RW; x += 12) play.px(x, RROOF + 1, A.concreteDark);
  play.rect(SX1, RROOF + 3, RW - SX1, 1, A.wallDark, 160);
  const RRES = [[420, 92, 452, 160]];
  windows(play, SX1 + 8, RW, RROOF, MASS_BOT, 23, (x, y, w) => (y + 20 > NOTCH.y0 - 6 && y < NOTCH.y1 + 6 && x < NOTCH.x1 + 8)
    || RRES.some(([a, b, c, d]) => x + w > a - 4 && x < c + 4 && y + 14 > b && y < d));
  cableRun(play, 352, RROOF + 3, MASS_BOT, 2);
  drainpipe(play, 420, RROOF + 3, MASS_BOT);
  drainpipe(play, SX1 + 2, RROOF + 3, MASS_BOT);
  conduit(play, 466, RROOF + 4, MASS_BOT);
  play.rect(SX1, RROOF, 1, MASS_BOT - RROOF, shade(A.concrete, 0.9));
  deadSign(play, 430, 98, 5, 2, hex('#3a2a4a'));                          // dead neon over the alley mouth
  dish(play, 446, 170);
  // rooftop: water tank with ladder, stair hut, antenna mast, a dish and a condenser
  waterTank(play, 330, 30, 34, 26, RROOF);
  concrete(play, 392, 41, 426, RROOF, shade(A.back, 0.9), 71, false); play.rect(390, 38, 38, 3, A.concreteDark); play.rect(390, 38, 38, 1, shade(A.concrete, 1.15));
  play.rect(425, 41, 1, RROOF - 41, A.wallDark);
  backDoor(play, 400, 48, 10, 16);
  play.rect(412, 46, 6, 4, hex('#2a2c30')); play.px(414, 47, hex('#5a5a4a'));  // dead lamp over the hut door
  railing(play, 432, RW, RROOF, 7);
  antenna(play, 246, 14, RROOF, 8); play.px(246, 13, hex('#ff3040')); play.aux(246, 13, 0, 255);
  dish(play, 282, 52);
  acUnit(play, 298, 54, false, 0.5);
  play.rect(370, 58, 14, 6, hex('#3a3c42')); play.rect(370, 58, 14, 1, A.metalLight);  // roof hatch box

  // --- the landing (fire-escape notch) ---
  concrete(play, NOTCH.x0, NOTCH.y0, NOTCH.x1, NOTCH.y1, shade(A.back, 0.85), 41);
  tileWall(play, NOTCH.x0, NOTCH.y1 - 14, NOTCH.x1, NOTCH.y1, shade(A.tileBlue, 0.75), 43, 6, 5); // tiled dado
  play.rect(NOTCH.x0, NOTCH.y1 - 15, NOTCH.x1 - NOTCH.x0, 1, shade(A.concrete, 0.9));
  play.rect(NOTCH.x0, NOTCH.y0, NOTCH.x1 - NOTCH.x0, 3, A.wallDark);       // soffit
  backDoor(play, 292, 230, 16, NOTCH.y1 - 230);                            // the lookout came out here
  notice(play, 296, 236, 7);
  shrine(play, 222, NOTCH.y1);
  meters(play, 262, 222, 2, NOTCH.y0 + 3);
  railing(play, 236, 286, NOTCH.y1, 9);
  plant(play, 310, NOTCH.y1, 1, 41); bucket(play, 238, NOTCH.y1, hex('#6a2a2a'));
  grating(play, NOTCH.x0, NOTCH.x1, NOTCH.y1);
  // the ledge: one clean steel lip so it reads as a foothold, not a scribble
  play.rect(LEDGE[0], LEDGE[2], LEDGE[1] - LEDGE[0], 1, hex('#6a6e78')); play.rect(LEDGE[0], LEDGE[2] + 1, LEDGE[1] - LEDGE[0], 2, A.wallDark);
  play.wet(LEDGE[0], LEDGE[2], LEDGE[1] - LEDGE[0], 1, 70);
  play.rect(LEDGE[1] - 1, LEDGE[2] - 7, 1, 7, A.metal); play.rect(LEDGE[0], LEDGE[2] - 7, LEDGE[1] - LEDGE[0], 1, A.metal);
  play.line(LEDGE[1] - 1, LEDGE[2] + 2, SX0 + 1, LEDGE[2] + 14, A.metal); // bracket
  play.rect(250, 219, 1, 6, A.cable); play.rect(249, 225, 3, 2, hex('#c8a870')); play.emit(249, 225, 3, 2, 150); // weak bulb on a cord: just enough to rim the lookout

  // --- alley floor zone (back plane) ---
  concrete(play, 0, MASS_BOT, RW, GY, A.wall, 57, false); // no floor ledges here: only the stairs read as ledges
  spall(play, 160, MASS_BOT + 6, 300, GY - 20, 57, 0.76);
  tileWall(play, 16, GY - 26, 160, GY, shade(A.tileBlue, 0.85), 61, 6, 5);  // blue tiled dado along the fish shop
  play.rect(16, GY - 27, 144, 1, shade(A.concrete, 1.05));
  for (const x of [0, RW - 2 * TILE]) { play.rect(x, MASS_BOT, 2 * TILE, GY - MASS_BOT, shade(A.wall, 0.8)); play.rect(x + (x ? 0 : 2 * TILE - 1), MASS_BOT, 1, GY - MASS_BOT, A.wallDark); } // corner pillars
  for (const x of [0, RW - 2 * TILE]) for (let y = MASS_BOT + 8; y < GY; y += 24) play.rect(x + 1, y, 2 * TILE - 2, 1, shade(A.wall, 0.65));
  play.rect(0, MASS_BOT, RW, 3, A.wallDark); // underside of the masses
  for (let x = 16; x < RW - 16; x++) if (hash2(x, 3) < 0.08) play.px(x, MASS_BOT + 3 + Math.floor(hash2(x, 4) * 2), hex('#7a8aa0'), 120);
  // a horizontal conduit run under the masses, with junction boxes and sagging cables
  play.rect(16, MASS_BOT + 5, RW - 32, 2, A.metal); play.rect(16, MASS_BOT + 5, RW - 32, 1, A.metalLight);
  for (let x = 24; x < RW - 16; x += 40) { play.rect(x, MASS_BOT + 3, 6, 6, hex('#3a3c42')); play.rect(x, MASS_BOT + 3, 6, 1, A.metalLight); }
  play.cable(150, MASS_BOT + 8, 300, MASS_BOT + 9, 7, A.cable); play.cable(300, MASS_BOT + 8, 464, MASS_BOT + 10, 5, A.cable);

  // fish shop
  play.rect(20, 390, 132, 13, hex('#16171c'));                  // fascia
  play.rect(20, 402, 132, 1, shade(A.concrete, 0.9));
  shopBoard(play, 58, 392, 4, 0);
  tealSign(play, SIGN.x, SIGN.y, SIGN.w, SIGN.h);
  menuBoard(play, 52, 407);
  acUnit(play, SHOP_AC.x, SHOP_AC.y, true, 0.85);
  play.line(SHOP_AC.x + 21, SHOP_AC.y + 8, 150, SHOP_AC.y + 8, A.metal); play.rect(150, SHOP_AC.y + 8, 1, 17, A.metal); // refrigerant line
  play.rect(88, 410, 26, 1, A.cable); play.rect(96, 404, 1, 6, A.cable);
  notice(play, 90, 413, 3); notice(play, 99, 414, 4);
  corrugatedAwning(play, 46, 152, 430);
  lantern(play, 142, 444);
  backDoor(play, 50, 452, 18, GY - 452);
  notice(play, 55, 462, 8);
  fishTank(play, 76, 458, 42, 26);
  play.rect(74, 486, 46, 3, A.concreteDark); play.rect(74, 486, 46, 1, shade(A.concrete, 1.1)); // counter under the tank
  // cabinet under the counter: two doors and pulls
  play.rect(76, 489, 42, 18, hex('#2a3034')); play.rect(97, 489, 1, 18, A.wallDark);
  play.px(94, 497, A.metalLight); play.px(100, 497, A.metalLight);
  play.rect(76, 489, 42, 1, A.wallDark);
  shutter(play, 124, 26, 452, GY, 5);
  poster(play, 128, 464, 10, 14, A.paper, A.stoolRed, 17);
  stool(play, 86, GY, A.stoolRed); stool(play, 100, GY, A.stoolBlue);
  styroStack(play, 126, GY, 2);
  bottleCrate(play, 141, GY);
  // left of the shop: plants and a bucket under the sign, like the mood ref
  plant(play, 18, GY, 2, 5); plant(play, 34, GY, 1, 6);
  bucket(play, 44, GY, hex('#2a4a6a'));

  // middle: pipes, meters, posters under the shaft mouth
  drainpipe(play, 160, MASS_BOT + 3, GY);
  poster(play, 232, 398, 13, 18, A.paper, hex('#2a4a6a'), 3);
  poster(play, 247, 394, 11, 15, shade(A.poster, 1.4), hex('#7a2a2a'), 4);
  notice(play, 236, 420, 1); notice(play, 251, 412, 2);
  breakerBox(play, 284, 404);
  meters(play, 266, 426, 3, MASS_BOT + 7);
  conduit(play, 292, MASS_BOT + 7, 404);
  play.cable(272, 437, 296, 446, 3, A.cable);
  // fire-escape stairs: gratings, railings, stringers bolted to the wall
  for (const [x0, x1, y] of STEPS) { grating(play, x0, x1, y); railing(play, x0, x1, y, 8); }
  play.line(248, 480, 230, 450, A.metal); play.line(208, 448, 190, 418, A.metal); play.line(170, 416, 170, 386, A.metal);
  play.line(288, 482, 300, GY, A.metal);
  // under the stairs: a bike, bin bags, cardboard and gas canisters
  bike(play, 168, GY);
  binBags(play, 196, GY, 2, 5);
  cardboard(play, 214, GY, 10, 14, 0.25);
  gasCan(play, 252, GY, A.gasBlue); gasCan(play, 261, GY, A.gasOrange);
  // right side: garage shutter, back door, bins, crates
  shutter(play, 300, 74, 440, GY, 9);
  play.rect(304, 418, 66, 14, hex('#141418')); play.noisy(305, 419, 64, 12, hex('#2a2a30'), 0.12, 9); // old shop board
  for (let k = 0; k < 6; k++) glyph(play, 308 + k * 10, 421, HANZI[(k + 2) % HANZI.length], shade(A.awnCream, 0.55), undefined, 220);
  poster(play, 312, 456, 12, 16, A.paper, A.awnGreen, 11); poster(play, 350, 460, 10, 12, shade(A.paper, 0.9), A.stoolBlue, 12);
  for (let k = 0; k < 18; k++) play.px(328 + k, 480 + Math.round(Math.sin(k * 0.8) * 2), hex('#5a3a6a'), 170); // graffiti tag
  scooter(play, 318, GY);
  backDoor(play, 412, 466, 18, GY - 466);
  acUnit(play, 434, 424);
  // steam vent pipe
  play.rect(VENT.x - 2, VENT.y, 5, 3, A.metal); play.rect(VENT.x - 2, VENT.y, 5, 1, A.metalLight); play.rect(VENT.x, VENT.y + 3, 1, 8, A.metal);
  breakerBox(play, 440, 444, 10, 12);
  play.rect(436, GY - 16, 14, 16, A.bin); play.rect(435, GY - 17, 16, 2, shade(A.bin, 1.4));
  play.rect(437, GY - 12, 12, 1, shade(A.bin, 0.6)); play.rect(437, GY - 3, 1, 3, A.wallDark); play.rect(448, GY - 3, 1, 3, A.wallDark);
  binBags(play, 450, GY, 1, 9);
  labelledCrate(play, 380, GY - 10, 14, 10, 1); labelledCrate(play, 384, GY - 18, 10, 8, 2);
  bucket(play, 370, GY, hex('#5a5a2a'));
  // caged bulb over the back door: the only light on the enforcer besides his cigarette
  play.rect(419, 448, 1, 10, A.cable); play.rect(417, 458, 5, 1, A.metal);
  play.rect(418, 459, 3, 3, hex('#e8c890')); play.emit(418, 459, 3, 3, 255);
  play.px(417, 460, A.metal); play.px(421, 460, A.metal);
  wallFoot(play, 16, RW - 16);

  ground(play);
  puddle(play, 56, 116); puddle(play, 300, 352); puddle(play, 392, 420);

  // occluders: every solid tile blocks light
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) if (tiles[ty * TW + tx] === 1) play.occlude(tx * TILE, ty * TILE, TILE, TILE);

  // front layer: one laundry line across the lower shaft, a power pole and its cables at the alley mouth,
  // and a cable bundle across the top of the left roof
  laundry(front, SX0, 330, SX1, 326, 13);
  front.rect(466, 380, 4, GY - 380, hex('#1a1a20')); front.rect(466, 380, 1, GY - 380, hex('#2a2a32'));
  for (let y = 420; y < 470; y += 14) front.rect(463, y, 10, 1, hex('#1a1a20'));
  front.rect(464, 440, 8, 10, hex('#202026')); front.rect(464, 440, 8, 1, hex('#2e2e36')); // transformer can
  front.cable(440, 384, 468, 392, 3, A.cable);
  front.cable(0, 6, 70, 10, 6, A.cable); front.cable(0, 9, 70, 12, 8, A.cable);

  const lights = [
    { id: 'teal-sign', x: 32, y: 432, radius: 150, r: 0.42, g: 1.15, b: 1.05, haze: 1.0, flicker: 0.05 },
    { id: 'tank', x: 97, y: 474, radius: 78, r: 0.18, g: 0.95, b: 0.9, haze: 0.5 },
    { id: 'door', x: 420, y: 462, radius: 72, r: 1.05, g: 0.85, b: 0.5, haze: 0.6, flicker: 0.08 },
    { id: 'landing-bulb', x: 250, y: 228, radius: 38, r: 0.55, g: 0.44, b: 0.3, haze: 0.25, flicker: 0.25 },
    { id: 'window', x: 192, y: 140, radius: 120, r: 1.5, g: 0.95, b: 0.45, haze: 0.7 },
  ];

  const landing = { x: 226, y: NOTCH.y1 }, entry = { x: 24, y: GY };
  return {
    id: 'alley', name: 'Back Alley',
    tw: TW, th: TH, tiles, w: RW, h: RH,
    far, mid, play, front, farP, midP,
    ambient: [0.13, 0.148, 0.17], sky: [0.018, 0.028, 0.038],
    lights,
    hides: [],
    puddles: [[56, 116], [300, 352], [392, 420]],
    start: entry,
    entries: { bottom: entry },
    checkpoints: [entry, landing],
    enemies: [
      { kind: 'enforcer', x: 402, y: GY, patrol: null, face: -1, turnEvery: 5, loot: 45 },
      { kind: 'lookout', x: 252, y: NOTCH.y1, patrol: [240, 300], face: 1, loot: 30 },
    ],
    pickups: [{ kind: 'gloves', x: 110, y: GY }],
    hooks: {
      // A lookout who chases Kit off the landing drops to the alley floor. Once he gives up, he climbs back to his
      // post (off screen, as if by the fire-escape stairs) instead of patrolling the floor for good.
      update(api) {
        for (const e of api.game.enemies) {
          if (e.kind === 'lookout' && e.y > NOTCH.y1 + 24 && (e.state === 'return' || e.state === 'patrol')) resetEnemy(e);
        }
      },
      // Small life, cheap: a few dozen pixels a frame, only when on screen.
      drawDyn(api, dyn, cam) {
        const t = api.game.time;
        const on = (x, y, m = 30) => x > cam.x - m && x < cam.x + W + m && y > cam.y - m && y < cam.y + H + m;
        // the shop AC's fan turning behind its grille
        const fx = SHOP_AC.x + 7, fy = SHOP_AC.y + 8;
        if (on(fx, fy)) {
          for (let b = 0; b < 3; b++) {
            const a = t * 5 + b * 2.094;
            for (let k = 1; k <= 4; k++) dyn.px(fx + Math.round(Math.cos(a) * k) - cam.x, fy + Math.round(Math.sin(a) * k) - cam.y, [28, 30, 34], 120);
          }
        }
        // a drop gathering on the lantern's tassel and falling to the pavement
        if (on(142, 470)) {
          const ph = (t * 0.6) % 1, dy = ph < 0.55 ? 0 : ((ph - 0.55) / 0.45) ** 2 * (GY - 453);
          dyn.px(142 - cam.x, 453 + Math.round(dy) - cam.y, [120, 170, 180], ph < 0.55 ? Math.floor(ph * 320) : 210);
        }
        // the sign's middle glyph stutters now and then
        const sg = Math.sin(t * 1.7) * Math.sin(t * 0.43 + 1);
        if (sg > 0.86 && on(SIGN.x, SIGN.y)) {
          const rows = HANGUL[1], gx = SIGN.x + 2, gy = SIGN.y + 17;
          for (let j = 0; j < rows.length; j++) for (let i = 0; i < 7; i++) if (rows[j][i] === '#') { dyn.px(gx + i - cam.x, gy + j - cam.y, [10, 50, 48], 125); }
        }
        // TV behind the shaft window: a cold flicker that changes every few frames
        if (on(TV_WIN.x, TV_WIN.y)) {
          const f = Math.floor(t * 8), k = 0.5 + hash2(f, 7) * 0.5;
          for (let j = 0; j < TV_WIN.h; j++) for (let i = 0; i < TV_WIN.w; i++) {
            if (i === TV_WIN.w / 2 || j === TV_WIN.h / 2) continue;
            const X = TV_WIN.x + i - cam.x, Y = TV_WIN.y + j - cam.y;
            const c = [Math.round(70 * k), Math.round(110 * k), Math.round(170 * k)];
            dyn.px(X, Y, c, 110); dyn.aux(X, Y, 0, Math.floor(170 * k * (j > 2 ? 1 : 0.6)));
          }
        }
        // steam from the vent over the back door
        if (on(VENT.x, VENT.y)) {
          for (let i = 0; i < 16; i++) {
            const ph = (t * 0.22 + i / 16) % 1;
            const x = VENT.x + Math.sin(ph * 6 + t * 0.8 + i) * (1 + ph * 6), y = VENT.y - 1 - ph * 34;
            const a = Math.floor((1 - ph) * 70 * Math.min(1, ph * 5));
            dyn.px(x - cam.x, y - cam.y, [150, 152, 160], a);
            if (ph > 0.3) dyn.px(x - cam.x + 1, y - cam.y, [150, 152, 160], a * 0.6);
          }
        }
      },
    },
    exits: [{ x0: 440, x1: RW, y0: 0, y1: RROOF + 2, to: 'roofs', entry: 'west' }],
    splashLines: [[16, RW - 16, GY], [46, 152, 430], [0, SX0, LROOF], [SX1, RW, RROOF], ...STEPS, LEDGE, [434, 448, 424]],
    drips: [[46, 152, 444, GY], [172, 212, 120, MASS_BOT], [NOTCH.x0, NOTCH.x1, NOTCH.y0 + 3, NOTCH.y1], [16, SX0, 387, GY], [SX1, RW - 16, 387, GY], [434, 448, 434, GY]],
  };
}

function cableRun(L, x, y0, y1, n) {
  for (let k = 0; k < n; k++) for (let y = y0; y < y1; y++) L.px(x + k * 2 + Math.round(Math.sin(y * 0.05 + k) * 0.6), y, A.cable);
  for (let y = y0 + 20; y < y1; y += 46) L.rect(x - 1, y, n * 2 + 1, 2, A.metal); // cable clamps
}
