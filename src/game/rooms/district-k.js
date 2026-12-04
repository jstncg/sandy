// Skyline district art: k1 Tank Roofs, k2 Sign Forest, k3 Crane Yard. Owned by the Skyline builder
// (docs/DISTRICT-BUILD.md). Gameplay comes baked from docs/blockouts/k*.txt; this file only paints, lights and animates.
// Look: the approved rooftops (refs/locked/rooftops, roofs.js detail pass). Amber and magenta, 1 to 3 key lights per
// screen, everything else falls to near-black, a lit wet lip on every surface Kit can stand on, live wires that crackle.
import { TILE, W, H, ART, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer } from '../../engine/painter.js';
import { C, poster, drainPipe, acBox, slatCrate, plasticCrate, hangulSyllable, hanzi, scribble, streak, cardboard, styroBox, fireEscape } from './market.js';

const px = (t) => t * TILE;

// ---------- palette ----------
const R = {
  face: hex('#3a3342'), faceDark: hex('#1e1a23'), slab: hex('#3c3644'), lip: hex('#5c5466'), roofTop: hex('#4a4352'),
  metal: hex('#3e3a46'), metalDark: hex('#26232c'), rust: hex('#4e3530'), tank: hex('#3a3038'), tankBand: hex('#24202a'),
  wood: hex('#3a2e2a'), pole: hex('#2c2a32'), wire: hex('#141318'), fence: hex('#38343f'),
  cloth: [hex('#5a3a4a'), hex('#3a4a5a'), hex('#6a5a48'), hex('#4a4a52'), hex('#5a2e30'), hex('#384838')],
  warm: hex('#e0a860'), crane: hex('#5e4e34'), craneDark: hex('#2a251e'), stripeY: hex('#8a7428'),
};
const FACE = hex('#3d3739');
const NEON = {
  magenta: { tube: C.magentaTube, glow: shade(C.magenta, 0.5), light: [1.5, 0.3, 1.05] },
  teal: { tube: hex('#8ff4e8'), glow: shade(C.teal, 0.45), light: [0.22, 1.15, 1.02] },
  amber: { tube: hex('#ffd890'), glow: shade(C.amber, 0.45), light: [1.5, 0.9, 0.35] },
};
const LAMP = { r: 1.45, g: 0.92, b: 0.48 };

// ---------- glyphs (invented, none is a real character) ----------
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

// ---------- small props ----------
function stain(L, x, w, base, rust = false) {
  for (let i = -1; i <= w; i++) {
    const a = i < 0 || i === w ? 70 : 130;
    L.px(x + i, base, shade(R.faceDark, 0.9), a); L.px(x + i, base + 1, shade(R.faceDark, 0.9), a * 0.6);
  }
  if (rust) for (let j = 0; j < 4 + (x % 4); j++) L.px(x + Math.floor(w / 2), base + 3 + j, R.rust, 150 - j * 20);
}
function wallAC(L, x, y, seed) {
  const body = hex('#4c4b54');
  L.rect(x - 1, y + 10, 2, 3, R.metalDark); L.rect(x + 13, y + 10, 2, 3, R.metalDark);
  L.noisy(x, y, 14, 10, body, 0.12, seed);
  L.rect(x, y, 14, 1, shade(body, 1.35)); L.rect(x, y + 9, 14, 1, shade(body, 0.6)); L.rect(x + 13, y, 1, 10, shade(body, 0.7));
  for (let a = 0; a < 20; a++) { const t = a / 20 * Math.PI * 2; L.px(x + 5 + Math.round(Math.cos(t) * 3.4), y + 5 + Math.round(Math.sin(t) * 3.4), shade(body, 0.45)); }
  L.rect(x + 3, y + 5, 5, 1, shade(body, 0.55)); L.rect(x + 5, y + 3, 1, 5, shade(body, 0.55)); L.px(x + 5, y + 5, shade(body, 1.3));
  for (let j = 2; j < 8; j += 2) L.rect(x + 10, y + j, 3, 1, shade(body, 0.55));
  L.rect(x - 1, y + 10, 16, 1, shade(R.metal, 1.2));
  for (let j = 0; j < 8 + (seed % 14); j++) if (hash2(x, y + j) < 0.8) L.px(x + 12, y + 12 + j, shade(R.faceDark, 0.9), 120);
  L.line(x + 1, y + 1, x - 4, y + 1, R.wire); L.line(x - 4, y + 1, x - 4, y + 14, R.wire);
}
function condenser(L, x, base) {
  const body = hex('#4a4a52'), y = base - 16;
  stain(L, x, 20, base, true);
  L.rect(x + 1, base - 2, 2, 2, R.metalDark); L.rect(x + 17, base - 2, 2, 2, R.metalDark);
  L.noisy(x, y, 20, 14, body, 0.12, x);
  L.rect(x, y, 20, 1, shade(body, 1.4)); L.rect(x, y + 13, 20, 1, shade(body, 0.55)); L.rect(x + 19, y, 1, 14, shade(body, 0.7));
  for (let a = 0; a < 28; a++) { const t = a / 28 * Math.PI * 2; L.px(x + 7 + Math.round(Math.cos(t) * 5), y + 7 + Math.round(Math.sin(t) * 5), shade(body, 0.4)); }
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (i * i + j * j < 17) L.px(x + 7 + i, y + 7 + j, shade(body, 0.35));
  for (let j = 2; j < 12; j += 2) L.rect(x + 14, y + j, 4, 1, shade(body, 0.55));
  L.wet(x, y, 20, 1, 140);
  return { x: x + 7, y: y + 7 };
}
function railing(L, x0, x1, base) {
  for (let x = x0; x <= x1; x += 14) { L.rect(x, base - 11, 1, 11, shade(R.pole, 1.35)); L.px(x, base - 12, shade(R.metal, 1.5)); }
  L.rect(x0, base - 11, x1 - x0 + 1, 1, shade(R.pole, 1.25)); L.rect(x0, base - 6, x1 - x0 + 1, 1, R.pole);
  L.wet(x0, base - 11, x1 - x0 + 1, 1, 150);
}
function meters(L, x, y, n) {
  for (let k = 0; k < n; k++) {
    const bx = x + k * 7, c = hex('#55545c');
    L.rect(bx, y, 6, 9, shade(c, 0.85)); L.rect(bx, y, 6, 1, shade(c, 1.3)); L.rect(bx + 5, y, 1, 9, shade(c, 0.6));
    L.rect(bx + 1, y + 2, 4, 3, hex('#2a2a2e')); L.px(bx + 2, y + 3, hex('#9a9a8a')); L.px(bx + 3, y + 3, hex('#9a9a8a'));
    L.rect(bx + 2, y - 4, 1, 4, R.wire);
  }
  L.rect(x - 1, y - 5, n * 7 + 1, 1, R.wire);
}
function notice(L, x, y, w, h, seed) {
  const paper = hex('#6e6a62'), r = rng(seed);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (i === w - 1 && j === 0) continue;
    L.px(x + i, y + j, shade(paper, 0.8 + hash2(x + i, y + j) * 0.15 - (j > h - 3 ? 0.18 : 0)));
  }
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
  const g1 = hex('#2f4a2c'), g2 = hex('#4a6a3a');
  const n = styro ? 16 : 9, hgt = r.int(6, 13);
  for (let k = 0; k < n; k++) {
    const sx = x + 1 + r.int(0, pw - 2), lean = (r() - 0.5) * 1.6, len = r.int(3, hgt);
    for (let s = 0; s < len; s++) {
      const lx = Math.round(sx + lean * s), ly = base - ph - 1 - s;
      L.px(lx, ly, s > len - 2 ? g2 : shade(g1, 0.8 + hash2(lx, ly) * 0.4));
    }
  }
}
function bucket(L, x, base, c) {
  stain(L, x, 7, base);
  for (let j = 0; j < 7; j++) L.rect(x + (j > 4 ? 1 : 0), base - 7 + j, 7 - (j > 4 ? 2 : 0), 1, shade(c, 0.75 + (j === 0 ? 0.4 : 0)));
  L.rect(x + 1, base - 6, 5, 1, shade(c, 0.4)); L.wet(x + 1, base - 6, 5, 1, 200);
  L.line(x, base - 7, x + 3, base - 10, R.wire); L.line(x + 3, base - 10, x + 6, base - 7, R.wire);
}
function binBag(L, x, base, w) {
  stain(L, x, w, base);
  const c = hex('#18171c');
  for (let i = 0; i < w; i++) {
    const hh = Math.round(Math.sin((i + 0.5) / w * Math.PI) * 8 + 1 + hash2(x + i, 3) * 1.5);
    for (let j = 0; j < hh; j++) L.px(x + i, base - 1 - j, shade(c, 1 + (j === hh - 1 ? 1.6 : 0) + hash2(x + i, j) * 0.4));
  }
  L.wet(x, base - 8, w, 2, 170);
}
function barrel(L, x, base) {
  stain(L, x, 9, base, true);
  for (let y = base - 12; y < base; y++) for (let i = 0; i < 9; i++) {
    const c = (y - base + 12) % 5 === 1 ? R.tankBand : R.rust;
    L.px(x + i, y, shade(c, 0.7 + Math.min(i, 8 - i) * 0.07 + (hash2(x + i, y) < 0.15 ? 0.2 : 0)));
  }
  L.rect(x + 1, base - 13, 7, 1, hex('#141218')); L.wet(x + 1, base - 13, 7, 1, 230);
  L.rect(x, base - 13, 1, 1, shade(R.rust, 1.25)); L.rect(x + 8, base - 13, 1, 1, shade(R.rust, 1.25));
}
function pipes(L, x, base, h) {
  stain(L, x - 1, 11, base, true);
  L.rect(x, base - h, 3, h, shade(R.metal, 1.1));
  L.rect(x - 1, base - h - 2, 5, 2, shade(R.metal, 1.3));
  L.rect(x + 7, base - h + 6, 2, h - 6, R.metal);
  L.rect(x + 3, base - h + 8, 4, 2, R.metal);
  L.rect(x - 2, base - h - 4, 7, 1, shade(R.metal, 1.5)); L.rect(x, base - h - 3, 3, 1, R.metalDark);
  for (let y = base - h + 4; y < base; y += 6) L.rect(x - 1, y, 5, 1, shade(R.metal, 1.35));
  L.rect(x, base - h, 1, h, shade(R.metal, 1.45));
  L.wet(x - 2, base - h - 4, 7, 1, 140);
  return { x: x + 1, y: base - h - 5 };
}
function dish(L, x, y, dir = 1) {
  const c = hex('#6a6a72');
  for (let k = 0; k < 9; k++) {
    const hw = Math.round(Math.sqrt(Math.max(0, 16 - (k - 4) ** 2)) * 0.6);
    L.rect(x + dir * (hw > 1 ? 0 : 1), y + k, 1, 1, shade(c, 1.2));
    for (let i = 1; i <= hw; i++) L.px(x + dir * i, y + k, shade(c, 0.95 - i * 0.12));
  }
  L.line(x + dir, y + 4, x + dir * 6, y + 4, R.pole); L.rect(x + dir * 6, y + 3, 1, 3, shade(R.pole, 1.3));
  L.rect(x - dir * 1, y + 4, 1, 8, R.pole); L.rect(x - dir * 3, y + 11, 4, 1, R.pole);
  L.wet(x, y, 1, 9, 120);
}
function antenna(L, x, base, h) {
  L.rect(x, base - h, 1, h, shade(R.pole, 1.3));
  for (let k = 0; k < 4; k++) {
    const y = base - h + 3 + k * 5, hw = 10 - k * 2;
    L.rect(x - hw, y, hw * 2 + 1, 1, shade(R.pole, 1.3));
    for (let i = -hw; i <= hw; i += 3) L.px(x + i, y + 1, R.pole);
  }
  L.line(x, base - h + 4, x - 14, base, R.wire, 160); L.line(x, base - h + 4, x + 14, base, R.wire, 160);
}
function fence(L, x0, x1, base, h) {
  for (let x = x0; x <= x1; x++) for (let y = base - h; y < base; y++) {
    const u = (x + y) % 5, v = (x - y + 500) % 5;
    if (u === 0 || v === 0) L.px(x, y, R.fence, 110);
  }
  L.rect(x0, base - h - 1, x1 - x0 + 1, 1, shade(R.fence, 1.2));
  for (let x = x0; x <= x1; x += 18) L.rect(x, base - h - 1, 1, h + 1, shade(R.pole, 1.3));
}
// A rooftop stair head: a small block with a steel door, a caged bulb and a vent.
function stairHead(L, x, base, w, h, seed, litDoor = false) {
  const top = base - h;
  for (let y = top; y < base; y++) for (let i = 0; i < w; i++) {
    let k = 0.78 + hash2(x + i, y) * 0.16 - (y - top) / h * 0.12;
    if (i === 0) k *= 1.2; if (i === w - 1) k *= 0.7;
    L.px(x + i, y, shade(FACE, k));
  }
  L.rect(x - 1, top - 2, w + 2, 2, shade(R.slab, 1.2)); L.rect(x - 1, top - 2, w + 2, 1, shade(R.lip, 1.2)); L.wet(x - 1, top - 2, w + 2, 1, 200);
  const dx = x + 4;
  L.rect(dx, base - 20, 10, 20, shade(hex('#3a4048'), 0.8)); L.rect(dx, base - 20, 10, 1, shade(hex('#3a4048'), 1.2));
  L.rect(dx + 9, base - 20, 1, 20, R.faceDark); L.px(dx + 2, base - 10, hex('#8a8a90'));
  for (let j = base - 16; j < base - 2; j += 4) L.rect(dx + 2, j, 6, 1, shade(hex('#3a4048'), 0.6));
  L.rect(dx + 11, base - 24, 3, 3, hex('#3a3a3a'));
  if (litDoor) { L.px(dx + 12, base - 23, hex('#ffd8a0')); L.aux(dx + 12, base - 23, 0, 255); }
  notice(L, x + w - 10, top + 6, 6, 8, seed);
  stain(L, x, w, base);
}

// Window on a tenement face (lit warm interiors, dark ones with curtains or a reflection, iron cages).
function tenementWindow(L, wx, fy, isLit, seed) {
  const r = rng(seed * 7 + 3), WW = 12, WH = 14;
  L.rect(wx - 2, fy - 2, WW + 4, WH + 4, shade(FACE, 0.9));
  L.rect(wx - 2, fy - 2, WW + 4, 1, shade(FACE, 1.45)); L.rect(wx - 2, fy - 2, 1, WH + 4, shade(FACE, 1.25));
  L.rect(wx + WW + 1, fy - 1, 1, WH + 3, shade(FACE, 0.6));
  L.rect(wx - 1, fy - 1, WW + 2, WH + 2, shade(R.faceDark, 0.55));
  const curtain = r.pick([hex('#5a2e30'), hex('#2e4a4a'), hex('#4a4a2a'), hex('#4a3a52')]);
  const kind = r.int(0, 3);
  const curtL = r.int(2, 4), curtR = r() < 0.5 ? r.int(2, 4) : 0;
  for (let j = 0; j < WH; j++) for (let i = 0; i < WW; i++) {
    const x = wx + i, y = fy + j;
    if (i === 6 || j === 6) { L.px(x, y, shade(R.lip, 0.55)); continue; }
    const n = hash2(x, y);
    if (isLit) {
      let c = shade(R.warm, 0.72 + n * 0.2 + (j < 6 ? 0.08 : 0)), e = 160;
      if (i < curtL || i >= WW - curtR) { c = shade(mix(curtain, R.warm, 0.35), 0.7 + ((i + j * 0.2) % 2 < 1 ? 0.15 : 0)); e = 70; }
      else if (kind === 0 && j > 9) { c = shade(hex('#3a2a20'), 0.9); e = 20; }
      else if (kind === 1 && j >= 1 && j <= 4 && i >= 7 && i <= 9) { c = hex('#f8d8a0'); e = 255; }
      else if (kind === 2 && i >= 7 && i <= 9 && j >= 3) { c = shade(hex('#2a1e1a'), 1); e = 10; }
      else if (kind === 3 && j % 3 === 0) { c = shade(R.warm, 0.45); e = 80; }
      L.px(x, y, c); L.aux(x, y, 0, e);
    } else {
      let c = shade(C.windowDim, 0.72 + n * 0.22);
      if (kind === 0 && (i < curtL || i >= WW - curtR)) c = shade(mix(curtain, C.windowDim, 0.55), 0.85 + (i % 2) * 0.12);
      else if (kind === 1 && j % 2 === 0) c = shade(C.windowDim, 1.05);
      else if (kind === 2 && (i + j) % 9 === 0) c = shade(C.windowDim, 1.35);
      L.px(x, y, c);
    }
  }
  L.rect(wx - 2, fy + WH, WW + 4, 1, shade(R.slab, 1.15)); L.rect(wx - 2, fy + WH + 1, WW + 4, 1, shade(R.faceDark, 0.9));
  for (const sx of [wx + r.int(0, 3), wx + r.int(7, 11)]) {
    const len = r.int(5, 22);
    for (let j = 0; j < len; j++) if (hash2(sx, j) < 0.85) L.px(sx, fy + WH + 2 + j, shade(R.faceDark, 0.85), 140 - j * 4);
  }
  if (r() < 0.38) {
    const cx0 = wx - 2, cx1 = wx + WW + 1, cy0 = fy - 3, cy1 = fy + WH + 3, iron = shade(R.metal, 1.25);
    for (let x = cx0; x <= cx1; x += 2) L.rect(x, cy0, 1, cy1 - cy0, iron, 220);
    L.rect(cx0, cy0, cx1 - cx0 + 1, 1, shade(iron, 1.35)); L.rect(cx0, cy1, cx1 - cx0 + 1, 1, shade(iron, 1.2));
    L.wet(cx0, cy0, cx1 - cx0 + 1, 1, 150);
    if (r() < 0.6) {
      L.rect(wx + 1, cy1 - 3, 4, 3, hex('#5a3428'));
      for (let k = 0; k < 6; k++) L.px(wx + 1 + (k % 4), cy1 - 4 - (k >> 1), k % 2 ? hex('#2f4a2c') : hex('#4a6a3a'));
    }
  }
}

// ---------- wall clutter (Dec 3 detail pass: every wall carries small readable things) ----------

// A cluster of 2 to 4 overlapping posters and stickers, peeling, some with invented Hangul in faded ink.
function posterCluster(L, x, y, seed) {
  const r = rng(seed * 17 + 9), n = r.int(2, 4);
  for (let k = 0; k < n; k++) {
    const w = r.int(6, 10), h = r.int(8, 13), ox = x + r.int(-2, 8), oy = y + r.int(-2, 6);
    if (r() < 0.55) poster(L, ox, oy, w, h, seed * 7 + k);
    else {
      const col = r.pick([hex('#5a2a2c'), hex('#6e6650'), hex('#2a3e52'), hex('#6a5a2a'), hex('#5a4a5a')]);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!(j === h - 1 && hash2(ox + i, oy) < 0.4)) L.px(ox + i, oy + j, shade(col, 0.62 + hash2(ox + i, oy + j) * 0.14));
      hangulSyllable((px_, py_) => L.px(px_, py_, shade(hex('#d8ccb0'), 0.42), 220), ox + 1, oy + 1, w - 2, Math.min(h - 3, 8), seed + k * 5);
      if (h > 11) scribble(L, ox + 1, oy + h - 3, w - 2, 1, shade(hex('#d8ccb0'), 0.35), seed + k, 200);
    }
  }
  for (let k = 0; k < 3; k++) { // stickers
    const sx = x + r.int(-4, 14), sy = y + r.int(-4, 16), c = r.pick([hex('#8a3a3a'), hex('#3a6a6a'), hex('#8a8050'), hex('#6a6a70')]);
    L.rect(sx, sy, 3, 2, shade(c, 0.6)); L.px(sx, sy, shade(c, 0.85));
  }
}
// Spray-paint tag: a looping stroke with a drip or two, in muted paint (reads in the dark only as texture).
function tag(L, x, y, w, seed, a = 150) {
  const r = rng(seed * 3 + 1), c = r.pick([hex('#6a3a6a'), hex('#3a5a6a'), hex('#6a3a3a'), hex('#5a5a3a'), hex('#a8a090')]);
  for (let k = 0; k < w; k++) {
    const yy = y + Math.round(Math.sin(k * 0.7 + seed) * 3 + Math.sin(k * 1.9 + seed) * 1.4);
    L.px(x + k, yy, c, a); L.px(x + k, yy + 1, c, a * 0.6);
    if (k % 6 === 3) L.line(x + k, yy, x + k + 2, yy - 5, c, a * 0.9);
    if (r() < 0.07) for (let j = 2; j < r.int(4, 9); j++) L.px(x + k, yy + j, c, a * 0.5);
  }
}
// Rust and grime bleeding down from a ledge.
function ledgeDrips(L, x0, x1, y, seed) {
  for (let x = x0; x < x1; x++) {
    const n = hash2(x, seed);
    if (n < 0.16) streak(L, x, y, 4 + Math.floor(hash2(seed, x) * 18), 90, n < 0.05 ? C.rust : hex('#141218'));
  }
}
// A hanging blade sign on a bracket: a dim box with invented characters; lit ones glow (emissive, not a light).
function bladeSign(L, x, y, w, h, seed, kind = null) {
  const n = kind ? NEON[kind] : null, panel = n ? shade(n.glow, 0.5) : hex('#1e1a22');
  L.rect(x - 4, y + 2, 4, 1, shade(R.metal, 1.2)); L.rect(x - 4, y + h - 4, 4, 1, shade(R.metal, 1.2)); // wall arms
  L.rect(x - 1, y - 1, w + 2, h + 2, hex('#121016'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { L.px(x + i, y + j, shade(panel, 0.85 + hash2(x + i, y + j) * 0.2)); if (n) L.aux(x + i, y + j, 0, 40); }
  const ink = n ? n.tube : hex('#4a3e48');
  for (let c = 0; c * 9 + 9 <= h; c++) hangulSyllable((px_, py_) => { L.px(px_, py_, ink); if (n) L.aux(px_, py_, 0, 230); }, x + Math.floor((w - 7) / 2), y + 2 + c * 9, 7, 7, seed * 11 + c);
  L.wet(x - 1, y - 1, w + 2, 1, 160);
  if (n) for (const [rx, ry, rw, rh] of [[x - 1, y - 1, w + 2, 1], [x - 1, y + h, w + 2, 1]]) { L.rect(rx, ry, rw, rh, shade(n.tube, 0.6)); L.emit(rx, ry, rw, rh, 180); }
}
// A small rooftop shack wall: corrugated sheet with rust, a stencilled number.
function corrugated(L, x, y, w, h, col = hex('#3a3a44')) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const rib = (i % 4 === 0) ? 1.25 : (i % 4 === 2 ? 0.75 : 1);
    L.px(x + i, y + j, shade(col, rib * (0.82 + hash2(x + i, y + j) * 0.14)));
    if (hash2(x + i >> 1, y + j >> 2) < 0.08) L.px(x + i, y + j, C.rust, 170);
  }
  L.rect(x, y, w, 1, shade(col, 1.5)); L.wet(x, y, w, 1, 180);
}
// A stack of crates and boxes on a roof (low, dark, never a platform).
function roofJunk(L, x, base, seed) {
  const r = rng(seed * 5 + 3);
  let cx = x;
  for (let k = 0; k < r.int(2, 4); k++) {
    const roll = r(), w = r.int(9, 15), h = r.int(6, 9);
    if (roll < 0.35) slatCrate(L, cx, base - h, w, h, seed + k);
    else if (roll < 0.6) plasticCrate(L, cx, base - h, w, h, r.pick([hex('#244c72'), hex('#6e2a2c'), hex('#2c5a40')]));
    else if (roll < 0.8) cardboard(L, cx, base - h, w, h, seed + k);
    else styroBox(L, cx, base - 6, w, 6, seed + k);
    if (r() < 0.4 && k === 0) { const w2 = Math.max(6, w - 3); cardboard(L, cx + 1, base - h - 5, w2, 5, seed + 9); }
    stain(L, cx, w, base);
    cx += w + r.int(0, 2);
  }
  return cx;
}
// A wire (and a little bracket) from an anchor down to where main.js hangs the neon lantern (its own wire starts
// 16 px above the lantern's centre). No ring, no hook: just a line someone strung up.
function lanternWire(L, g, ax, ay) {
  const tx = Math.round(g.x), ty = Math.round(g.y) - 16;
  if (ty <= ay + 1) return; // the lantern's own wire already reaches the anchor
  if (Math.abs(ax - tx) < 2) L.rect(tx, ay, 1, ty - ay, hex('#2a2830'));
  else L.cable(ax, ay, tx, ty, Math.max(2, Math.round(Math.abs(ax - tx) * 0.12)), hex('#2a2830'));
  L.rect(tx - 1, ty - 1, 3, 2, shade(R.metal, 1.2)); // clip the lantern wire ties onto
  L.rect(ax - 2, ay - 1, 4, 2, shade(R.metal, 1.4)); L.px(ax - 2, ay - 1, shade(R.metal, 1.9));
}

// ---------- big structures ----------

// Tenement block in pixel bounds [x0,x1) x [top,bottom): stained concrete, floor ledges, windows, ACs, conduit,
// cracks, rain streaks. opts.slab paints the wet roof slab (the walkable lip); opts.lit lists lit window numbers.
// Returns the window list (for TV flicker etc.).
function grimeK(x, y, s) { // smooth value noise, 11 x 9 px cells (the old per-px blot, without the blocks)
  const gx = x / 11, gy = y / 9, a0 = Math.floor(gx), b0 = Math.floor(gy), fx = gx - a0, fy = gy - b0;
  const a = hash2(a0 + s, b0), b = hash2(a0 + 1 + s, b0), c = hash2(a0 + s, b0 + 1), d = hash2(a0 + 1 + s, b0 + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}
function tenement(L, x0, x1, top, bottom, seed, opts = {}) {
  const rnd = rng(seed), w = x1 - x0, tiled = !!opts.tiled, panelW = 26 + (seed % 3) * 6, tone = opts.tone || FACE;
  const winTop = opts.slab === false ? top + 6 : top + 20;
  if (L.s > 1) { // art res: mottled render or 1 art px grouted tile, panel seams with a lit lip, bevelled floor ledges
    const Q = 1 / L.s, fl = Math.floor;
    L.fill(x0, top, x1, bottom, (u, v) => {
      const x = fl(u), y = fl(v), n = hash2(fl(u * L.s / 2) + seed, fl(v * L.s / 2)), fy = (v - top) % 38, du = u - x0;
      const blot = grimeK(u + seed * 13, v, seed);
      const panel = [0.86, 0.97, 1.07, 0.92][fl(hash2(fl(du / panelW), seed) * 4)];
      let k = (0.84 + n * 0.12) * (0.82 + blot * 0.3) * panel * (1 - Math.min(0.45, Math.max(0, (y - top - 60) / 400)));
      if (tiled) {
        const tu = du % 4, tv = (v - top) % 4, id = hash2(fl(du / 4) + seed, fl((v - top) / 4));
        if (tu < Q || tv < Q) k *= 0.72; else { k *= 0.94 + id * 0.1; if (tv < 2 * Q) k *= 1.14; else if (tu < 2 * Q) k *= 1.06; if (tv > 4 - Q || tu > 4 - Q) k *= 0.88; if (tv < 2 * Q && tu > Q && tu < 3 * Q) k *= 1.18; }
      } else { const pu = du % panelW; if (pu < Q) k *= 0.7; else if (pu < 2 * Q) k *= 1.1; }
      let c = shade(tone, k);
      if (fy >= 35) { const lv = fy - 35; c = lv < Q ? shade(R.slab, 1.6) : lv < 1 ? shade(R.slab, 1.3) : lv < 2 - Q ? shade(R.slab, 0.95 - (lv - 1) * 0.2) : lv < 2 ? shade(R.slab, 0.7) : shade(R.faceDark, 0.8 - (lv - 2) * 0.25); }
      if (du < 2 || x1 - u < 3) c = shade(R.faceDark, 0.8 + n * 0.2 + (du < Q || x1 - u < Q ? 0.25 : 0));
      return c;
    });
  } else for (let y = top; y < bottom; y++) for (let x = x0; x < x1; x++) {
    const n = hash2(x, y), fy = (y - top) % 38;
    const blot = hash2(Math.floor((x + seed * 13) / 11), Math.floor(y / 9));
    const panel = [0.86, 0.97, 1.07, 0.92][Math.floor(hash2(Math.floor((x - x0) / panelW), seed) * 4)];
    let k = (0.8 + n * 0.2) * (0.82 + blot * 0.3) * panel * (1 - Math.min(0.45, Math.max(0, (y - top - 60) / 400)));
    if (tiled) { if ((x - x0) % 4 === 0 || (y - top) % 4 === 0) k *= 0.84; else if ((x - x0) % 4 === 1 && (y - top) % 4 === 1) k *= 1.08; }
    else if ((x - x0) % panelW === 0) k *= 0.78;
    else if ((x - x0) % panelW === 1) k *= 1.06;
    let c = shade(tone, k);
    if (fy === 35) c = shade(R.slab, 1.4);
    else if (fy === 36) c = shade(R.slab, 0.85);
    else if (fy === 37) c = shade(R.faceDark, 0.8);
    if (x - x0 < 2 || x1 - x < 3) c = shade(R.faceDark, 0.8 + n * 0.2);
    L.px(x, y, c);
  }
  // climbable edges catch the rain: a thin wet highlight down each exposed side
  if (opts.edgeL !== false) { L.rect(x0, top, 1, bottom - top, shade(R.lip, 0.75)); L.wet(x0, top, 1, bottom - top, 150); }
  if (opts.edgeR !== false) { L.rect(x1 - 1, top, 1, bottom - top, shade(R.lip, 0.6)); L.wet(x1 - 1, top, 1, bottom - top, 150); }
  for (let k = 0; k < w / 70; k++) {
    const px0 = x0 + rnd.int(4, Math.max(5, w - 30)), py0 = top + rnd.int(12, Math.max(13, bottom - top - 20)), pw = rnd.int(10, 26), ph = rnd.int(6, 16);
    const kk = rnd() < 0.5 ? 0.9 : 1.07;
    for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) if (px0 + i < x1 - 3 && py0 + j < bottom && hash2(px0 + i, py0 + j) < 0.93) L.px(px0 + i, py0 + j, shade(tone, kk * (0.84 + hash2(px0 + i, py0 + j) * 0.15)));
  }
  for (let k = 0; k < w / 45; k++) {
    let cx = x0 + rnd.int(6, Math.max(7, w - 6)), cy = top + rnd.int(12, Math.max(13, bottom - top - 10));
    for (let s = 0; s < rnd.int(5, 14); s++) { if (cy < bottom) L.px(cx, cy, shade(R.faceDark, 0.7)); cy++; if (rnd() < 0.5) cx += rnd() < 0.5 ? -1 : 1; }
  }
  for (let k = 0; k < w / 5; k++) {
    const sx = x0 + rnd.int(2, Math.max(3, w - 3)), len = rnd.int(8, 60);
    for (let j = 0; j < len && top + 7 + j < bottom; j++) if (hash2(sx, j + seed) < 0.75) L.px(sx, top + 7 + j, shade(R.faceDark, 0.9), 150 - j * 1.5);
  }
  for (let fy = top + 16; fy < bottom - 10; fy += 38) {
    if (rnd() < 0.45 || w < 60) continue;
    const cy = fy + 18, cx0 = x0 + rnd.int(4, 30), cx1 = Math.min(x1 - 6, cx0 + rnd.int(50, 160));
    L.rect(cx0, cy, cx1 - cx0, 1, shade(R.pole, 1.35)); L.rect(cx0, cy + 1, cx1 - cx0, 1, shade(R.pole, 0.9));
    for (let x = cx0 + 3; x < cx1; x += 11) L.rect(x, cy - 1, 1, 3, shade(R.metal, 1.2));
  }
  let wi = 0;
  const wins = [];
  if (w >= 34) for (let fy = winTop; fy < bottom - 18; fy += 38) {
    let ly = top + 38 * Math.floor((fy - top + 1) / 38) + 37; if (ly < fy) ly += 38; // the floor ledge under this row
    for (let wx = x0 + 10 + (seed % 3) * 4; wx < x1 - 20; wx += 34) {
      wi++;
      const isLit = (opts.lit || []).includes(wi);
      tenementWindow(L, wx, fy, isLit, seed * 100 + wi);
      wins.push({ x: wx, y: fy, lit: isLit, i: wi });
      const roll = rnd();
      if (roll < 0.22 && wx + 32 < x1) acBox(L, wx + 16, fy + 2 + rnd.int(0, 4), seed + wi);
      else if (roll < 0.34 && wx + 30 < x1) wallAC(L, wx + 16, fy + 3 + rnd.int(0, 6), seed + wi);
      else if (roll < 0.58 && wx + 30 < x1) posterCluster(L, wx + 17, fy + 1, seed * 31 + wi);
      else if (roll < 0.66 && wx + 24 < x1) notice(L, wx + 16, fy + 4, 6, 8, seed + wi);
      // the blank band under each floor ledge: tags, stray posters, a breaker box
      const band = ly + 3, roll2 = rnd();
      if (band + 14 < bottom && wx + 30 < x1) {
        if (roll2 < 0.22) tag(L, wx + rnd.int(-2, 8), band + 6, rnd.int(14, 24), seed + wi * 3, 120);
        else if (roll2 < 0.38) posterCluster(L, wx + rnd.int(0, 14), band + 1, seed * 13 + wi);
        else if (roll2 < 0.44) { L.rect(wx + 4, band + 2, 8, 10, shade(R.metalDark, 1.2)); L.rect(wx + 4, band + 2, 8, 1, shade(R.metal, 1.3)); L.px(wx + 10, band + 6, hex('#8a3030')); L.rect(wx + 7, band - 8, 1, 10, R.wire); }
      }
    }
    ledgeDrips(L, x0 + 2, x1 - 3, ly + 1, seed + fy);
  }
  if (w >= 90 && bottom - top > 80) drainPipe(L, x0 + 6 + (seed * 37) % Math.max(1, w - 20), top + (opts.slab === false ? 4 : 10), bottom, hex('#3e4246'));
  if (w >= 60 && bottom - top > 40) meters(L, x0 + 8 + (seed * 17) % Math.max(1, w - 60), top + 12, 2 + (seed % 3));
  if (w >= 24 && bottom - top > 40) {
    const pxp = rnd() < 0.5 ? x0 + 4 : x1 - 6;
    L.rect(pxp, top + 9, 2, bottom - top - 9, shade(R.pole, 1.2)); L.rect(pxp, top + 9, 1, bottom - top - 9, shade(R.pole, 1.5));
    for (let y = top + 20; y < bottom; y += 26) { L.rect(pxp - 1, y, 4, 2, shade(R.pole, 1.45)); L.px(pxp + 3, y + 1, R.metalDark); }
  }
  if (opts.slab !== false) slab(L, x0, x1, top, seed, rnd);
  return wins;
}
// Wet roof slab: the walkable lip that reads at a glance.
function slab(L, x0, x1, top, seed, rnd = rng(seed)) {
  const w = x1 - x0;
  L.rect(x0, top, w, 2, R.roofTop);
  L.rect(x0, top, w, 1, shade(R.roofTop, 1.35));
  L.rect(x0, top + 2, w, 1, shade(R.lip, 1.3));
  L.noisy(x0, top + 3, w, 5, R.slab, 0.15, seed);
  L.rect(x0, top + 3, w, 1, shade(R.slab, 0.7));
  L.rect(x0, top + 8, w, 1, R.faceDark);
  L.wet(x0, top, w, 3, 235, top);
  L.wet(x0, top + 3, w, 5, 150, top);
  for (let k = 0; k < w / 30; k++) {
    const sx = x0 + rnd.int(4, Math.max(5, w - 20)), pw = rnd.int(8, 24);
    for (let i = 0; i < pw && sx + i < x1 - 2; i++) {
      const edge = i === 0 || i === pw - 1;
      L.px(sx + i, top, shade(R.roofTop, edge ? 0.8 : 0.5)); L.wet(sx + i, top, 1, 1, 255, top);
      if (!edge) { L.px(sx + i, top + 1, shade(R.roofTop, 0.6)); L.wet(sx + i, top + 1, 1, 1, 255, top); }
    }
  }
  for (let x = x0 + 10 + seed % 7; x < x1 - 4; x += 22 + (x % 5)) {
    L.rect(x, top + 3, 1, 5, shade(R.slab, 0.6));
    if (hash2(x, seed + 1) < 0.35) { L.px(x - 1, top + 7, hex('#2a3a28')); L.px(x, top + 7, hex('#33452e')); }
  }
}
// Parapet wall stub on a roof edge (low, behind Kit).
function parapetPosts(L, x0, x1, base) {
  for (let x = x0; x < x1; x += 3) { L.px(x, base - 1, shade(R.slab, 0.9)); L.px(x, base - 2, shade(R.slab, 0.9)); }
}

// Lattice steel mast/tower filling a solid column (climbable): angle-iron legs with lit edges, rungs, X bracing,
// gussets; the cells between are dark so it still reads as one solid you can grab. col = base steel.
function lattice(L, x0, x1, top, bottom, col = R.pole, opts = {}) {
  const w = x1 - x0;
  for (let y = top; y < bottom; y++) for (let x = x0; x < x1; x++) L.px(x, y, shade(R.faceDark, 0.5 + hash2(x, y) * 0.08));
  const step = opts.step || 12;
  for (let y = top; y < bottom; y += step) {
    for (let k = 0; k < step && y + k < bottom; k++) {
      L.px(x0 + 2 + Math.round(k / step * (w - 5)), y + k, shade(col, 1.15));
      L.px(x1 - 3 - Math.round(k / step * (w - 5)), y + k, shade(col, 0.95));
    }
    L.rect(x0, y, w, 2, shade(col, 1.35)); L.rect(x0, y + 1, w, 1, shade(col, 0.85));
    L.rect(x0, y - 1, 4, 4, shade(col, 1.45)); L.rect(x1 - 4, y - 1, 4, 4, shade(col, 1.25));
    L.px(x0 + 1, y, shade(R.metal, 2)); L.px(x1 - 2, y, shade(R.metal, 1.8));
    L.rect(x0 + Math.floor(w / 2) - 1, y + Math.floor(step / 2) - 1, 3, 3, shade(col, 1.3));
    L.wet(x0, y, w, 1, 130);
  }
  L.rect(x0, top, 3, bottom - top, shade(col, 1.3)); L.rect(x0, top, 1, bottom - top, shade(col, 1.8));
  L.rect(x1 - 3, top, 3, bottom - top, shade(col, 1.05)); L.rect(x1 - 1, top, 1, bottom - top, shade(col, 0.7));
  L.wet(x0, top, 1, bottom - top, 160);
  if (opts.ladder) for (let y = top + 3; y < bottom; y += 4) L.rect(x0 + 4, y, w - 8, 1, shade(col, 0.9), 200);
  if (opts.cap !== false) { // a wet cap plate on top: you can land here
    L.rect(x0 - 1, top, w + 2, 2, shade(col, 1.5)); L.rect(x0 - 1, top, w + 2, 1, shade(R.lip, 1.5)); L.wet(x0 - 1, top, w + 2, 2, 230, top);
  }
}
// Plain lattice in the background (not solid): scaffold towers behind signs, rising from the fog.
function scaffold(L, x, top, bottom, w, a = 255) {
  L.rect(x - 1, top, 2, bottom - top, shade(R.pole, 1.3), a); L.rect(x - 1, top, 1, bottom - top, shade(R.pole, 1.7), a);
  L.rect(x + w, top, 2, bottom - top, shade(R.pole, 1.15), a);
  for (let y = top; y < bottom; y += 12) {
    L.rect(x, y, w + 1, 1, shade(R.pole, 1.4), a);
    for (let k = 0; k < 12 && y + k < bottom; k++) {
      L.px(x + Math.round(k / 12 * w), y + k, shade(R.pole, 1.15), a);
      L.px(x + w - Math.round(k / 12 * w), y + k, R.pole, a);
    }
    L.rect(x - 1, y - 1, 3, 3, shade(R.pole, 1.5), a); L.rect(x + w - 1, y - 1, 3, 3, shade(R.pole, 1.3), a);
    L.wet(x - 1, y, w + 3, 1, 110);
  }
}
// Neon box sign centred at (s.x, s.y): steel casing, glowing tube border, invented characters as real strokes.
// A lit doorway in a wall at a room exit: frame, lintel lamp, a glowing interior that fades into the building.
function litDoor(L, x, y, w, h, glow, side = 1) {
  L.rect(x - 1, y - 3, w + 2, 3, shade(R.metal, 1.3)); L.rect(x - 1, y - 3, w + 2, 1, shade(R.metal, 1.8));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const depth = side > 0 ? i / w : 1 - i / w; // brighter toward the far side (the lit room beyond)
    const k = 0.25 + 0.55 * depth * (0.85 + 0.15 * Math.sin(j * 0.7));
    L.px(x + i, y + j, shade(glow, k)); L.aux(x + i, y + j, 0, Math.round(120 * depth));
  }
  L.rect(x, y + h - 1, w, 1, shade(glow, 0.9)); L.emit(x, y + h - 1, w, 1, 200);
}

function neonBox(L, s) {
  const n = NEON[s.kind];
  const x = Math.round(s.x - s.w / 2), y = Math.round(s.y - s.h / 2);
  L.rect(x - 3, y - 3, s.w + 6, s.h + 6, hex('#1c1a20'));
  L.rect(x - 3, y - 3, s.w + 6, 1, shade(R.metal, 1.4)); L.rect(x - 3, y + s.h + 2, s.w + 6, 1, hex('#0c0b0e'));
  for (let k = y; k < y + s.h; k += 6) { L.px(x - 3, k, shade(R.metal, 1.6)); L.px(x + s.w + 2, k, shade(R.metal, 1.6)); }
  L.rect(x - 2, y - 2, s.w + 4, s.h + 4, hex('#141218'));
  for (const [rx, ry, rw, rh] of [[x - 1, y - 1, s.w + 2, 1], [x - 1, y + s.h, s.w + 2, 1], [x - 1, y, 1, s.h], [x + s.w, y, 1, s.h]]) {
    L.rect(rx, ry, rw, rh, shade(n.tube, 0.8)); L.emit(rx, ry, rw, rh, 255);
  }
  for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) { L.px(x + i, y + j, shade(n.glow, 0.85 + ((i + j) % 2) * 0.1)); L.aux(x + i, y + j, 0, 70); }
  const r = rng(s.seed);
  s.cells = [];
  const vertical = s.h >= s.w;
  const cells = vertical ? Math.floor((s.h - 2) / 8) : Math.floor((s.w - 2) / 8);
  const gx0 = vertical ? x + Math.floor((s.w - 7) / 2) : x + Math.floor((s.w - cells * 8 + 1) / 2);
  const gy0 = vertical ? y + Math.floor((s.h - cells * 8 + 1) / 2) : y + Math.floor((s.h - 7) / 2);
  let last = -1;
  for (let c = 0; c < cells; c++) {
    let gi = (r.int(0, 99) + s.seed * 3 + c * 7) % GLYPHS7.length;
    if (gi === last) gi = (gi + 3) % GLYPHS7.length;
    last = gi;
    const gl = GLYPHS7[gi], gx = vertical ? gx0 : gx0 + c * 8, gy = vertical ? gy0 + c * 8 : gy0;
    glyph(L, gl, gx, gy, n.tube, 255);
    for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) if (gl[j][i] === '#' && (j === 6 || gl[j + 1][i] !== '#')) L.px(gx + i, gy + j + 1, shade(n.glow, 0.55));
    s.cells.push({ x: gx, y: gy, gl });
  }
  L.wet(x - 3, y - 3, s.w + 6, 1, 200);
}
// Water tank on stilts filling a solid rect exactly (body rows), with a low lid, staves, bands, rivets, ladder.
function tankBody(L, x0, x1, top, bottom) {
  const tw = x1 - x0, th = bottom - top;
  for (let y = 0; y < th; y++) for (let i = 0; i < tw; i++) {
    const edge = Math.min(i, tw - 1 - i), stave = i % 5 === 0;
    let c = shade(stave ? R.tankBand : R.tank, 0.72 + Math.min(1, edge / 8) * 0.28 + hash2(x0 + i, y) * 0.1);
    if (y % 11 === 6 || y === th - 2) c = R.tankBand;
    L.px(x0 + i, top + y, c);
  }
  for (let y = 6; y < th; y += 11) for (let i = 2; i < tw - 2; i += 3) L.px(x0 + i, top + y - 1, shade(R.tank, 1.4));
  L.rect(x0, top, 1, th, shade(R.tank, 1.35));
  for (let k = 0; k < 4; k++) { const sx = x0 + 6 + k * Math.floor(tw / 4); for (let j = 0; j < th - 4; j++) if (hash2(sx, j) < 0.7) L.px(sx, top + 3 + j, shade(R.tankBand, 0.9), 130); }
  // lid: a shallow dome you can land on, wet lip, a hatch at one end
  L.rect(x0 - 1, top, tw + 2, 2, shade(R.tank, 1.3)); L.rect(x0 - 1, top, tw + 2, 1, shade(R.lip, 1.4)); L.wet(x0 - 1, top, tw + 2, 2, 230, top);
  L.rect(x0 + tw - 14, top - 4, 9, 4, shade(R.metal, 1.1)); L.rect(x0 + tw - 14, top - 4, 9, 1, shade(R.metal, 1.5));
  L.rect(x0 + Math.floor(tw / 2), top - 10, 1, 10, R.pole); L.px(x0 + Math.floor(tw / 2), top - 11, hex('#ff3040')); L.aux(x0 + Math.floor(tw / 2), top - 11, 0, 255);
  // painted characters, faded
  glyph(L, GLYPHS7[3], x0 + 8, top + 12, hex('#6a3a34'), -1, 150); glyph(L, GLYPHS7[6], x0 + 18, top + 12, hex('#6a3a34'), -1, 150);
}

// Live wires: tangles of cable along hazard runs, insulators, yellow danger plates. The sparks are in drawDyn.
function wireRun(L, x0, x1, y, seed, open = () => true) {
  const r = rng(seed);
  for (let k = 0; k < 4; k++) {
    let ax = x0;
    while (ax < x1) {
      const bx = Math.min(x1, ax + r.int(24, 70));
      L.cable(ax, y + 1 + k, bx, y + 1 + r.int(0, 3), r.int(1, 4), k === 1 ? hex('#2a2a3a') : hex('#16151c'));
      ax = bx;
    }
  }
  for (let x = x0 + r.int(4, 20); x < x1 - 4; x += r.int(30, 60)) {
    L.rect(x, y - 2, 2, 6, hex('#5a5a48')); L.px(x, y - 3, hex('#8a8a70')); // insulator post
  }
  // the live core: a hot blue-white line with a glow halo, so the run reads as electric, not as wet ground
  for (let x = x0; x < x1; x++) {
    if (!open(x)) continue;
    const hot = 0.75 + 0.25 * Math.sin(x * 0.37 + seed) * Math.sin(x * 0.11);
    L.px(x, y + 2, shade(hex('#9ae4ff'), hot)); L.emit(x, y + 2, 1, 1, Math.round(200 * hot));
    L.px(x, y + 1, shade(hex('#2a6a9a'), 0.9)); L.emit(x, y + 1, 1, 1, 90);
    L.px(x, y + 3, shade(hex('#2a6a9a'), 0.9)); L.emit(x, y + 3, 1, 1, 90);
  }
}
function dangerPlate(L, x, y) {
  L.rect(x, y, 9, 9, hex('#1a1a1a'));
  for (let j = 1; j < 8; j++) for (let i = 1; i < 8; i++) L.px(x + i, y + j, hex('#8a7428'));
  // a lightning bolt
  for (const [i, j] of [[5, 1], [4, 2], [4, 3], [3, 4], [4, 4], [5, 4], [4, 5], [3, 6], [3, 7]]) L.px(x + i, y + j, hex('#1a1a1a'));
  L.wet(x, y, 9, 1, 150);
}

// ---------- background layers (sky, far towers, mid buildings) ----------
// darker than the Dec 2 sky (Justin, Dec 3: closer to the refs in detail, but much darker, far fewer lights)
const HAZE = { top: hex('#100f19'), band: hex('#382e40'), fog: hex('#342b3a'), tower: hex('#18171e'), warm: hex('#4a3438') };
function hazeAt(y, h) {
  const t = y / h;
  if (t < 0.55) return mix(HAZE.top, HAZE.band, Math.pow(t / 0.55, 1.4));
  return mix(HAZE.band, mix(HAZE.fog, HAZE.warm, 0.3), Math.min(1, (t - 0.55) / 0.35));
}
function farLayerK(w, h, seed, opts = {}) {
  const L = createLayer(w, h, ART);
  // Dec 3 renderer: far pixels at alpha 255 are sky (x0.1), alpha 250 glow (x1.1, then blurred into bokeh)
  const SKY = (x, y, c) => L.set(x, y, shade(c, 3.3), 255), GLOW = (x, y, c, k = 0.9) => L.set(x, y, shade(c, k), 250);
  const r = rng(seed);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const yq = Math.floor(y / 6) * 6 + (bayer(x, y) < (y % 6) / 6 ? 6 : 0);
    SKY(x, y, hazeAt(yq, h));
  }
  // the moon behind the rain haze: a pale disc with a soft dithered halo
  if (opts.moon) {
    const [mx, my, mr] = opts.moon;
    for (let j = -mr * 4; j <= mr * 4; j++) for (let i = -mr * 4; i <= mr * 4; i++) {
      const d = Math.sqrt(i * i + j * j) / mr;
      const x = mx + i, y = my + j;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const base = hazeAt(y, h);
      if (d <= 1) GLOW(x, y, mix(hex('#d8d0c8'), hex('#b8b0b8'), hash2(x >> 1, y >> 1) * 0.5 + (i + j > 0 ? 0.3 : 0)), 0.42);
      else if (bayer(x, y) < Math.pow(Math.max(0, 1 - (d - 1) / 3), 2) * 0.9) SKY(x, y, mix(base, hex('#8a7e90'), 0.5 * Math.max(0, 1 - (d - 1) / 3)));
    }
  }
  for (let k = 0; k < Math.floor(w / 18); k++) {
    const cy = r.int(4, Math.floor(h * 0.6)), cx = r.int(-40, w), cw = r.int(60, 220), ch = r.int(2, 6);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const e = Math.sin((i / cw) * Math.PI) * (1 - Math.abs(j - ch / 2) / ch);
      if (bayer(cx + i, cy + j) < e * 0.55) SKY(cx + i, cy + j, shade(hazeAt(cy + j, h), 1.18));
    }
  }
  const baseY = opts.horizon || h * 0.45; // where the far skyline sits
  // the farthest row: pale blocks barely darker than the haze
  {
    let x = -10; const r2 = rng(seed + 29);
    while (x < w) {
      const bw = r2.int(18, 40), top = Math.round(baseY + r2.int(-30, 50));
      const c = mix(HAZE.tower, HAZE.band, 0.55);
      for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) {
        let k = ((i % 4 === 1) && ((y - top) % 5 > 1)) ? 0.94 : 1;
        if (i > bw * 0.72) k *= 0.95;
        const f = Math.min(1, Math.max(0, (y - baseY - 40) / (h - baseY - 40)) + (bayer(x + i, y) - 0.5) * 0.2);
        SKY(x + i, y, mix(shade(c, k), hazeAt(y, h), Math.max(0, f)));
      }
      // many tiny dim windows, swallowed by the fog lower down
      for (let wy = top + 3; wy < h; wy += 3) for (let wx = x + 1; wx < x + bw - 1; wx += 3) {
        const q = hash2(wx * 3 + seed, wy), f = Math.min(1, Math.max(0, (wy - baseY - 30) / (h - baseY - 30)));
        if (q < 0.07 && f < 0.85) GLOW(wx, wy, mix(mix(hex('#b88050'), c, 0.55 + q * 3), hazeAt(wy, h), f));
      }
      if (r2() < 0.3) GLOW(x + Math.floor(bw / 2), top - 1, hex('#c03038'));
      x += bw + r2.int(0, 10);
    }
  }
  // distant towers, some with a dim sign
  let x = 0;
  while (x < w) {
    const bw = r.int(24, 54), top = Math.round(baseY + r.int(-90, 40));
    if (r() < 0.25) { x += r.int(10, 40); continue; }
    const c = shade(HAZE.tower, 0.85 + r() * 0.25);
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) {
      const fogT = Math.max(0, (y - baseY - 30) / (h - baseY - 30));
      let k = (i > bw * 0.7 ? 0.88 : 1);
      if ((y - top) % 9 === 0) k *= 0.92;
      else if ((y - top) % 9 > 3 && (i % 6 === 2 || i % 6 === 3) && i > 2 && i < bw - 3) k *= 0.95;
      if (i === 0) k *= 1.12;
      const f = Math.min(1, fogT * 1.1 + (bayer(x + i, y) - 0.5) * 0.25);
      SKY(x + i, y, mix(shade(c, k), hazeAt(y, h), Math.max(0, f)));
    }
    // window grid: most dark, a scatter dimly lit (warm, a few cold), fading into the fog
    for (let wy = top + 4; wy < h - 10; wy += 5) for (let wx = x + 3; wx < x + bw - 3; wx += 4) {
      const q = hash2(wx + seed * 7, wy * 3), f = Math.min(1, Math.max(0, (wy - baseY - 30) / (h - baseY - 30)) * 1.1);
      if (f > 0.9) continue;
      if (q < 0.1) {
        const lc = q < 0.012 ? hex('#d09050') : q < 0.02 ? hex('#7a9aa8') : mix(hex('#b07848'), c, 0.45 + q * 3);
        GLOW(wx, wy, mix(lc, hazeAt(wy, h), f)); GLOW(wx + 1, wy, mix(shade(lc, 0.8), hazeAt(wy, h), f));
        GLOW(wx, wy + 1, mix(shade(lc, 0.7), hazeAt(wy, h), f)); GLOW(wx + 1, wy + 1, mix(shade(lc, 0.6), hazeAt(wy, h), f));
      } else if (q < 0.5) SKY(wx, wy, mix(shade(c, 0.78), hazeAt(wy, h), f));
    }
    if (r() < 0.25) { for (let j = 0; j < 10; j++) SKY(x + Math.floor(bw / 2), top - 16 + j, c); GLOW(x + Math.floor(bw / 2), top - 17, hex('#ff3040')); }
    if (r() < 0.22) { // a far vertical sign: just a few dim tube pixels
      const sxx = x + r.int(2, bw - 6), syy = top + r.int(6, 30), tube = r.pick([hex('#ff4fc8'), hex('#3fe0d0'), hex('#ffb35c')]);
      for (let j = 0; j < 14; j++) for (let i = 0; i < 4; i++) if (i === 0 || i === 3 || j === 0 || j === 13 || (j % 5 === 2 && i > 0)) GLOW(sxx + i, syy + j, mix(shade(tube, 0.45), c, 0.35));
    }
    if (opts.crane && r() < 0.18) { // a far tower crane silhouette
      const mx = x + Math.floor(bw / 2), mt = top - r.int(40, 70), jl = r.int(40, 80), dir = r() < 0.5 ? -1 : 1;
      for (let y = mt; y < top; y++) { SKY(mx, y, c); if ((y - mt) % 4 === 0) SKY(mx + 1, y, c); }
      for (let i = -12; i <= jl; i++) { SKY(mx + i * dir, mt, c); if (i % 3 === 0) SKY(mx + i * dir, mt + 1, c); }
      GLOW(mx + jl * dir, mt - 1, hex('#ff3040')); GLOW(mx, mt - 6, hex('#ff3040'));
      for (let j = 0; j < 6; j++) SKY(mx, mt - 6 + j, c);
    }
    x += bw + r.int(2, 14);
  }
  // nearest far row: darker slabs with tanks and antennas, lit windows, sinking into the fog
  {
    let xx = -6; const r3 = rng(seed + 37);
    const lit = [hex('#d89a58'), hex('#c08850'), hex('#8aa0b0')];
    while (xx < w) {
      const bw = r3.int(20, 46), top = Math.round(baseY + r3.int(0, 80));
      if (r3() < 0.3) { xx += r3.int(14, 40); continue; }
      const c = shade(HAZE.tower, 0.72 + r3() * 0.1);
      const at = (X, y, k) => {
        const f = Math.min(1, Math.max(0, (y - baseY - 60) / (h - baseY - 60)) * 1.2 + (bayer(X, y) - 0.5) * 0.25);
        SKY(X, y, mix(shade(c, k), hazeAt(y, h), Math.max(0, f)));
      };
      for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) {
        let k = i > bw * 0.68 ? 0.86 : 1;
        if ((y - top) % 8 === 0) k *= 1.1;
        else if ((y - top) % 8 > 2 && i % 5 > 1 && i % 5 < 4 && i > 1 && i < bw - 2) k *= 0.9;
        if (i === 0) k *= 1.15;
        at(xx + i, y, k);
      }
      for (let wy = top + 4; wy < h - 30; wy += 6) for (let wx = xx + 2; wx < xx + bw - 3; wx += 5) {
        const q = hash2(wx * 5 + seed, wy * 7), f = Math.min(1, Math.max(0, (wy - baseY - 60) / (h - baseY - 60)) * 1.2);
        if (f > 0.85) continue;
        if (q < 0.085) { const lc = q < 0.015 ? lit[Math.floor(q * 200) % 3] : mix(lit[0], c, 0.5 + q * 4); for (const [i, j, k] of [[0, 0, 1], [1, 0, 1], [0, 1, 0.7], [1, 1, 0.7]]) GLOW(wx + i, wy + j, mix(shade(lc, k), hazeAt(wy, h), f)); }
        else if (q < 0.55) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) at(wx + i, wy + j, 0.78);
      }
      const roll = r3();
      if (roll < 0.4) {
        const tx = xx + r3.int(2, Math.max(3, bw - 12));
        for (let j = 0; j < 8; j++) for (let i = 0; i < 10; i++) at(tx + i, top - 14 + j, 1.05);
        for (let i = 0; i < 6; i++) at(tx + 2 + i, top - 15, 1.05);
        for (let j = 0; j < 6; j++) { at(tx + 1, top - 6 + j, 1); at(tx + 8, top - 6 + j, 1); at(tx + 1 + j, top - 6 + j, 0.95); }
      } else if (roll < 0.7) {
        const ax = xx + r3.int(3, bw - 4);
        for (let j = 0; j < 18; j++) at(ax, top - 18 + j, 1.05);
        for (let j = 0; j < 3; j++) for (let i = -3 + j; i <= 3 - j; i++) at(ax + i, top - 14 + j * 4, 1.05);
        GLOW(ax, top - 19, hex('#ff3040'));
      }
      if (r3() < 0.6) for (let i = 0; i < bw; i++) { at(xx + i, top - 3, 1.05); if (i % 3 === 0) { at(xx + i, top - 2, 1); at(xx + i, top - 1, 1); } }
      xx += bw + r3.int(1, 12);
    }
  }
  // fog bands across the lower sky: paler with depth
  for (let k = 0; k < (opts.bands || 2); k++) {
    const by = Math.round(baseY + 40 + k * 46), bh = 18 + k * 8;
    for (let y = by; y < Math.min(h, by + bh); y++) for (let X = 0; X < w; X++) {
      const yy = y - Math.round(Math.sin(X * 0.013 + k * 2) * 6 + Math.sin(X * 0.041) * 2);
      const t = 1 - Math.min(1, Math.abs((yy - by) / bh - 0.5) * 2);
      if (bayer(X, y) < t * 0.32) SKY(X, y, mix(hazeAt(y, h), hex('#5a4c62'), 0.3));
    }
  }
  return L;
}

const MIDC = { body: hex('#0e0e14'), fog: hex('#19161f'), glass: hex('#26232f') };
function midLayerK(w, h, seed, opts = {}) {
  const L = createLayer(w, h, ART);
  const r = rng(seed);
  // Dec 3 renderer: mid glow pixels are x1.1 (was x0.55); the body stays a dim self-lit silhouette, windows glow
  const E = (x, y, c) => L.set(x, y, shade(c, 0.5), 250), EW = (x, y, c) => L.set(x, y, shade(c, 0.75), 250);
  const baseY = opts.horizon || h * 0.45;
  let x = 0;
  while (x < w) {
    const bw = r.int(40, 95), top = Math.round(baseY + r.int(-30, 70));
    if (r() < 0.3) { x += r.int(30, 70); continue; }
    const c = shade(MIDC.body, 0.9 + r() * 0.25);
    const fogAt = (y) => Math.min(1, Math.max(0, (y - top - 30) / (h - top - 30)) * 1.25);
    const body = (xx, y, k = 1) => {
      const f = Math.min(1, fogAt(y) + (bayer(xx, y) - 0.5) * 0.3);
      E(xx, y, mix(shade(c, k * (0.94 + hash2(xx, y) * 0.1)), MIDC.fog, Math.max(0, f)));
    };
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) body(x + i, y, i > bw * 0.75 ? 0.85 : 1);
    for (let wy = top + 10; wy < h - 30; wy += 16) {
      for (let i = 0; i < bw; i++) body(x + i, wy - 3, 1.3);
      if (fogAt(wy) > 0.85) continue;
      const deep = fogAt(wy) > 0.45;
      for (let wx = x + 6; wx < x + bw - 10; wx += 13) {
        const lr = r(), lit = lr < (deep ? 0.05 : 0.045), show = lit || r() < (deep ? 0.6 : 0.55);
        if (!show) continue;
        const lc = lr < 0.008 ? hex('#d89a58') : lr < 0.014 ? hex('#6a8a9a') : mix(hex('#b07848'), MIDC.body, 0.5);
        const curt = r() < 0.5 ? r.int(1, 2) : 0;
        for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) {
          if (lit) EW(wx + i, wy + j, mix(shade(i < curt ? mix(lc, hex('#4a2030'), 0.5) : lc, 0.6 + hash2(wx + i, wy + j) * 0.25 - (j > 4 ? 0.15 : 0)), MIDC.fog, deep ? 0.5 : 0));
          else if (deep) { if (j === 0 || i === 0) body(wx + i, wy + j, 0.8); else if (j === 6) body(wx + i, wy + j, 1.15); }
          else if (j === 0) body(wx + i, wy + j, 0.8);
          else L.px(wx + i, wy + j, shade(MIDC.glass, 0.8 + hash2(wx + i, wy + j) * 0.3));
        }
      }
    }
    for (let y = top; y < h; y++) { body(x, y, 1.3); body(x + bw - 1, y, 0.7); }
    // a drain pipe and a few AC boxes per block, as silhouettes with a lit top edge
    if (bw > 50) { const dx = x + r.int(3, bw - 4); for (let y = top + 4; y < h; y++) { body(dx, y, 1.25); if ((y - top) % 20 === 0) { body(dx - 1, y, 1.3); body(dx + 1, y, 1.3); } } }
    for (let wy = top + 14; wy < h - 30; wy += 16) {
      if (fogAt(wy) > 0.55 || r() > 0.3) continue;
      const ax = x + 4 + r.int(0, Math.max(1, bw - 14));
      for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) body(ax + i, wy + j, j === 0 ? 1.6 : 1.2);
      body(ax + 1, wy + 4, 1.1); body(ax + 4, wy + 4, 1.1);
    }
    for (let wy = top + 10; wy < h - 40; wy += 16) {
      if (fogAt(wy) > 0.6) break;
      if (r() < 0.25) { const rx = x + r.int(4, bw - 30), rw = r.int(14, 26); for (let i = 0; i < rw; i++) { body(rx + i, wy + 5, 1.35); if (i % 3 === 0) { body(rx + i, wy + 6, 1.2); body(rx + i, wy + 7, 1.2); } } }
      for (let n = 0; n < 2; n++) if (r() < 0.3) { const ax = x + r.int(3, bw - 8); for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) body(ax + i, wy + 1 + j, j === 0 ? 1.4 : 1.15); }
    }
    // distant sign boxes (more of them in the sign forest)
    const signChance = opts.signs ?? 0.32;
    for (let s = 0; s < (opts.signs ? 3 : 1); s++) if (r() < signChance && top < h - 60) {
      const sxx = r() < 0.5 ? x + 2 + s * 4 : x + bw - 9 - s * 4, syy = top + r.int(8, 50), sh = r.int(16, 30);
      const tube = r.pick(opts.tubes || [hex('#ff4fc8'), hex('#3fe0d0'), hex('#ffb35c')]);
      for (let j = 0; j < sh; j++) for (let i = 0; i < 6; i++) {
        const edge = i === 0 || i === 5 || j === 0 || j === sh - 1;
        const stroke = !edge && ((j % 6 === 2 && i > 0 && i < 5) || (i === 2 + (j >> 3) % 2 && j % 6 !== 0));
        EW(sxx + i, syy + j, edge || stroke ? mix(shade(tube, edge ? 0.16 : 0.24), MIDC.fog, 0.25) : mix(shade(tube, 0.06), c, 0.5));
      }
    }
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
      EW(ax, top - 27, hex('#c02830'));
    }
    if (opts.cranes && r() < 0.3) { // a mid tower crane: lattice mast, jib, counter-jib, hook line, red lights
      const mx = x + Math.floor(bw / 2), mt = top - r.int(70, 120), jl = r.int(70, 140), dir = r() < 0.5 ? -1 : 1;
      for (let y = mt; y < top; y++) { sil(mx - 2, y, 1, 1, 1.25); sil(mx + 2, y, 1, 1, 1.1); if ((y - mt) % 6 < 2) sil(mx - 1, y, 3, 1, 1.15); }
      for (let i = -28; i <= jl; i++) { sil(mx + i * dir, mt, 1, 1, 1.3); if (i % 4 === 0) sil(mx + i * dir, mt + 1, 1, 2, 1.2); sil(mx + i * dir, mt + 3, 1, 1, 1.15); }
      sil(mx + (-26) * dir, mt + 1, 6, 5, 1.2);
      for (let j = 0; j < 12; j++) sil(mx, mt - 12 + j, 1, 1, 1.2);
      L.line(mx, mt - 12, mx + jl * 0.6 * dir, mt, shade(c, 1.2)); L.line(mx, mt - 12, mx - 24 * dir, mt, shade(c, 1.2));
      const hx = mx + Math.round(jl * 0.7) * dir; for (let j = 0; j < r.int(20, 60); j++) E(hx, mt + 4 + j, shade(c, 1.1));
      EW(mx + jl * dir, mt - 1, hex('#e03040')); EW(mx, mt - 13, hex('#e03040'));
    }
    if (r() < 0.6) for (let i = 0; i < bw; i++) { E(x + i, top - 5, shade(c, 1.2)); if (i % 4 === 0) for (let j = -4; j < 0; j++) E(x + i, top + j, shade(c, 1.1)); }
    x += bw + r.int(8, 46);
  }
  return L;
}

// Set-back buildings down in a drop between roofs, thinning into fog (as in the approved rooftops).
function gapFacade(L, gx0, gx1, top, bottom, seed, glow = 1) {
  const r = rng(seed), base = shade(R.face, 0.95 * (0.6 + glow * 0.4)), fogC = mix(hex('#2a2432'), hex('#5a4e6c'), glow);
  const vis = (x, y) => { const t = (y - top) / (bottom - top); return bayer(x, y) + hash2(x, y) * 0.15 > t * 1.2 - 0.25; };
  const P = (x, y, c, a = 255) => {
    if (x < gx0 || x >= gx1 || y >= bottom || y < 0) return; if (!vis(x, y)) return;
    const t = (y - top) / (bottom - top);
    L.px(x, y, mix(c, fogC, Math.min(1, 0.1 + t * 0.7)), a); L.aux(x, y, 0, Math.round((12 + t * 36) * glow));
  };
  let x = gx0 - r.int(0, 8);
  while (x < gx1) {
    const bw = r.int(36, 70), t0 = top + r.int(0, 12);
    for (let y = t0; y < bottom; y++) for (let i = 0; i < bw; i++) {
      let k = 0.85 + hash2(x + i, y) * 0.2;
      if (i < 1 || i === bw - 1) k *= 0.6;
      if ((y - t0) % 22 === 21) k *= 0.7;
      P(x + i, y, shade(base, k));
    }
    for (let i = 0; i < bw; i += 3) { P(x + i, t0 - 1, R.faceDark); P(x + i, t0 - 2, R.faceDark); P(x + i, t0 - 3, R.faceDark); }
    for (let i = 0; i < bw; i++) P(x + i, t0 - 4, R.faceDark);
    for (let fy = t0 + 6; fy < bottom - 4; fy += 22) {
      for (let wx = x + 4; wx < x + bw - 8; wx += 12) {
        const isLit = r() < 0.08;
        for (let j = 0; j < 8; j++) for (let i = 0; i < 6; i++) {
          if (i === 3) { P(wx + i, fy + j, R.faceDark); continue; }
          if (isLit) { P(wx + i, fy + j, shade(R.warm, 0.5 + hash2(wx + i, fy + j) * 0.15)); if (vis(wx + i, fy + j) && wx + i >= gx0 && wx + i < gx1 && fy + j < bottom) L.aux(wx + i, fy + j, 0, Math.round(110 * glow)); }
          else P(wx + i, fy + j, shade(C.windowDim, 0.45 + (j % 3 === 0 ? 0.15 : 0)));
        }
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
// Fog pooling low in a drop (front layer, faintly self-lit).
function gapFog(F, gx0, gx1, y0, bottom) {
  for (let y = y0; y < bottom; y++) for (let x = gx0; x < gx1; x++) {
    const t = (y - y0) / (bottom - y0), edge = Math.min(1, Math.min(x - gx0, gx1 - x) / 8);
    if (bayer(x, y) < t * 0.6 * edge) { F.px(x, y, mix(hex('#3a3046'), hex('#5a4e6c'), t), Math.round(60 + t * 110)); F.aux(x, y, 0, 22); }
  }
}

function laundry(L, x0, y0, x1, y1, sag, seed) {
  L.cable(x0, y0, x1, y1, sag, R.wire);
  const r = rng(seed);
  for (let x = x0 + 6; x < x1 - 8;) {
    const t = (x - x0) / (x1 - x0), y = Math.round(y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag) + 1;
    const kind = r.int(0, 3), c = r.pick(R.cloth);
    const cloth = (i, j, k) => L.px(x + i, y + j, shade(c, k + hash2(x + i, y + j) * 0.18));
    if (kind === 0) {
      const w = 11;
      for (let j = 0; j < 13; j++) for (let i = 0; i < w; i++) {
        const sleeve = j < 5 && (i < 2 || i > w - 3) && j >= (i < 2 ? 1 - i : i - (w - 2));
        if (!(sleeve || (i > 1 && i < w - 2))) continue;
        cloth(i, j, 0.78 - (i > w / 2 ? 0.08 : 0));
      }
      x += w + r.int(3, 6);
    } else if (kind === 1) {
      for (let j = 0; j < 17; j++) for (let i = 0; i < 8; i++) { if (j >= 5 && (i === 3 || i === 4)) continue; cloth(i, j, j < 2 ? 0.95 : 0.74); }
      x += 8 + r.int(3, 6);
    } else if (kind === 2) {
      const w = r.int(8, 12), h = r.int(11, 16);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { if (j === h - 1 && i % 2) continue; cloth(i, j, 0.72 + (i % 3 === 0 ? 0.06 : 0)); }
      x += w + r.int(2, 5);
    } else {
      for (let s = 0; s < 2; s++) for (let j = 0; j < 8; j++) L.rect(x + s * 4, y + j, 3, 1, shade(c, 0.85));
      x += 8 + r.int(3, 5);
    }
    L.rect(x - 4, y - 2, 1, 3, hex('#8a7a60'));
  }
}

// ======================================================================================================
// Justin's stage 3 (Dec 4 rebuild): k4 Out of the Block, k5 Electric Pits, k6 The Long Way Up. One plan per room,
// in tiles (x1 and bot exclusive), used twice: tools/blockouts-k.mjs writes docs/blockouts/k4-k6.txt from it, and
// the dressers below paint each piece, so the art and the collision never drift apart.
//   bldg: solid from `top` to the room bottom   box: solid rows top..bot-1   walk: a one-way row (grating)
//   arc: live arcs (z, only a roll gets through)   pit: an electric pit cut into a roof (depth rows, the last one live)
// ======================================================================================================
export const K_PLANS = {
  k4: {
    name: 'Skyline: Out of the Block', w: 164, h: 46,
    pieces: [
      { id: 'A', k: 'bldg', x0: 0, x1: 14, top: 18 }, // the block Kit comes out of (stair-head door)
      { id: 'B', k: 'bldg', x0: 21, x1: 66, top: 24 }, // roof 1, over a deadly gap
      { id: 'TK', k: 'box', x0: 35, x1: 42, top: 20, bot: 22 }, // a squat water tank on stilts (Kit rolls under it)
      { id: 'ARC1', k: 'arc', x0: 38, x1: 39, top: 22, bot: 24 }, // a live arc under the tank (roll through, or go over)
      { id: 'C', k: 'bldg', x0: 66, x1: 110, top: 27 }, // roof 2, a step down
      { id: 'BB', k: 'box', x0: 71, x1: 97, top: 20, bot: 22 }, // the billboard deck over roof 2 (his floating box)
      { id: 'ARC2', k: 'arc', x0: 84, x1: 85, top: 23, bot: 27 }, // live arcs under the billboard: roll, or go over the top
      { id: 'FE1', k: 'walk', x0: 104, x1: 110, row: 23 }, { id: 'FE2', k: 'walk', x0: 104, x1: 110, row: 19 }, // fire escape
      { id: 'T', k: 'bldg', x0: 110, x1: 120, top: 15 }, // the tower
      { id: 'S', k: 'bldg', x0: 120, x1: 164, top: 40 }, // the street
      { id: 'O', k: 'box', x0: 138, x1: 164, top: 0, bot: 34 }, // the overhang; out under it
    ],
    notes: `Justin's stage 3 drawing 1, rebuilt Dec 4 at 2.7 screens: out of the block onto its roof (row 18), over the
gap (a fall is death) to roof 1 (row 24, a gunman on the water tank, live arcs under it), down a step to roof 2
(row 27); under the billboard deck (row 20, two men on it) live arcs to roll through. Up the tower's fire escape
(rows 23, 19) to its top (row 15), drop to the street (row 40, a brute with his back turned), out under the overhang.
Plain jumps, 4 tiles up at most, gaps 5 to 7.`,
  },
  k5: {
    name: 'Skyline: Electric Pits', w: 172, h: 48,
    pieces: [
      { id: 'S0', k: 'bldg', x0: 0, x1: 10, top: 44 }, // the low step Kit starts on
      { id: 'G', k: 'bldg', x0: 14, x1: 172, top: 40 }, // the substation roof
      { id: 'PIT1', k: 'pit', x0: 46, x1: 54, top: 40, depth: 3 }, { id: 'PIT2', k: 'pit', x0: 104, x1: 112, top: 40, depth: 3 },
      { id: 'B1', k: 'box', x0: 66, x1: 76, top: 36, bot: 40 }, { id: 'B2', k: 'box', x0: 124, x1: 134, top: 36, bot: 40 }, // machine rooms
      { id: 'P1', k: 'box', x0: 49, x1: 61, top: 32, bot: 34 }, { id: 'P2', k: 'box', x0: 107, x1: 119, top: 32, bot: 34 }, // gantries over the pits
      { id: 'HL', k: 'box', x0: 28, x1: 44, top: 28, bot: 30 }, // the high left platform (an old billboard deck)
      { id: 'ST', k: 'box', x0: 47, x1: 53, top: 24, bot: 26 }, // a bracket deck: the step up to the line
      { id: 'TL', k: 'box', x0: 58, x1: 172, top: 20, bot: 24 }, // the elevated line (his long top platform)
      { id: 'ARC1', k: 'arc', x0: 88, x1: 89, top: 33, bot: 40 }, { id: 'ARC2', k: 'arc', x0: 148, x1: 149, top: 33, bot: 40 }, // arcs off the line's feeders, under it: roll
      { id: 'R', k: 'box', x0: 164, x1: 172, top: 0, bot: 14 }, { id: 'R2', k: 'box', x0: 164, x1: 172, top: 24, bot: 40 }, // the station block; out through its portal
    ],
    notes: `Justin's stage 3 drawing 2, rebuilt Dec 4 at 2.9 screens: from the low step up onto the substation roof
(row 40). Two electric pits (cols 46-53 and 104-111): a touch is death, jump them. Under the elevated line two
electric walls (live arcs, cols 88 and 148) from the line's feeders: roll through. Machine rooms (row 36) and gantries
over the pits (row 32) hold men. Up: machine room 1 -> gantry 1 -> the high left deck (row 28) -> the bracket deck
(row 24) -> the elevated line (row 20), then run it right and out through the station portal.`,
  },
  k6: {
    name: 'Skyline: The Long Way Up', w: 144, h: 60,
    pieces: [
      { id: 'LB', k: 'box', x0: 0, x1: 6, top: 0, bot: 20 }, { id: 'LB2', k: 'box', x0: 0, x1: 6, top: 29, bot: 60 }, // the left building, its door at rows 20-25
      { id: 'S', k: 'bldg', x0: 6, x1: 23, top: 52 }, // the low step
      { id: 'P1', k: 'bldg', x0: 29, x1: 39, top: 48 }, { id: 'M1', k: 'box', x0: 45, x1: 57, top: 44, bot: 46 },
      { id: 'P2', k: 'bldg', x0: 64, x1: 74, top: 46 }, { id: 'M2', k: 'box', x0: 80, x1: 92, top: 42, bot: 44 },
      { id: 'RL', k: 'box', x0: 98, x1: 110, top: 38, bot: 40 }, // the right ledge (a scaffold deck)
      { id: 'FE1', k: 'walk', x0: 114, x1: 119, row: 34 }, { id: 'FE2', k: 'walk', x0: 114, x1: 119, row: 30 },
      { id: 'RB', k: 'bldg', x0: 119, x1: 144, top: 26 }, // the right building
      { id: 'BX', k: 'box', x0: 77, x1: 107, top: 30, bot: 33 }, // the sign deck: a steel deck, the big sign stands behind it
      { id: 'ARC1', k: 'arc', x0: 86, x1: 87, top: 35, bot: 42 }, // live arcs under the sign deck, on the gantry: roll
      { id: 'ARC2', k: 'arc', x0: 101, x1: 102, top: 33, bot: 38 }, // and on the right ledge: roll
      { id: 'FP', k: 'box', x0: 58, x1: 70, top: 30, bot: 32 }, // the floating platform
      { id: 'TLP', k: 'box', x0: 0, x1: 52, top: 26, bot: 29 }, // the skybridge to the exit (a laser on its right end)
    ],
    notes: `Justin's stage 3 drawing 3 (the finale), rebuilt Dec 4 at 2.4 screens and 60 rows: from the low step (row
52) over the chimney stacks and the hanging gantries (every gap is a fall to death; live arcs on the gantry and the
right ledge under the sign deck: roll) to the right ledge (row 38), up the right building's fire escape (rows 34,
30), then back left over the sign deck (row 30, a laser on its left end), the floating platform (row 30) and onto
the skybridge (row 26, a laser on its right end), out the door top left.`,
  },
};

// ---------- shared room assembly ----------

function layers(room, farSeed, farOpts, midSeed, midOpts, farP = 0.2, midP = 0.5) {
  const { w, h } = room;
  const fw = Math.ceil(W + (w - W) * farP) + 2, fh = Math.ceil(H + (h - H) * farP) + 4;
  const mw = Math.ceil(W + (w - W) * midP) + 2, mh = Math.ceil(H + (h - H) * midP) + 4;
  return {
    far: farLayerK(fw, fh, farSeed, { horizon: fh * (farOpts.hz ?? 0.45), ...farOpts }),
    mid: midLayerK(mw, mh, midSeed, { horizon: mh * (midOpts.hz ?? 0.5), ...midOpts }),
    farP, midP,
  };
}
// Occlude the slab under each exposed top so a lamp above a roof never lights the face below (as roofs.js does);
// faces under the slab stay open to the sign light in front of them, as in the approved rooftops.
function occludeTops(room, play) {
  const { tw, th, tiles } = room;
  for (let y = 1; y < th; y++) for (let x = 0; x < tw; x++) {
    if (tiles[y * tw + x] !== 1 || tiles[(y - 1) * tw + x] === 1) continue;
    play.occlude(px(x), px(y) + 3, TILE, TILE - 3);
  }
}
// Group hazard tiles into runs (horizontal or vertical) for drawing.
function hazardRuns(room) {
  const wires = room.hazards.filter((z) => !z.arc); // live arcs draw on their own (arcColumns)
  const set = new Set(wires.map((z) => (z.x >> 3) + ',' + ((z.y - 3) >> 3)));
  const runs = [], seen = new Set();
  for (const z of wires) {
    const tx = z.x >> 3, ty = (z.y - 3) >> 3, k = tx + ',' + ty;
    if (seen.has(k)) continue;
    const horiz = set.has((tx + 1) + ',' + ty) || !set.has(tx + ',' + (ty + 1));
    let n = 0;
    while (set.has(horiz ? (tx + n) + ',' + ty : tx + ',' + (ty + n))) { seen.add(horiz ? (tx + n) + ',' + ty : tx + ',' + (ty + n)); n++; }
    runs.push(horiz ? { horiz, x: px(tx), y: px(ty), len: px(n) } : { horiz, x: px(tx), y: px(ty), len: px(n) });
  }
  return runs;
}
// Group live-arc tiles into vertical columns: { x, y0, y1 } in px, one per tile column of a run.
function arcColumns(room) {
  const by = new Map();
  for (const z of room.hazards) if (z.arc && !z.fence) { const k = z.x; if (!by.has(k)) by.set(k, []); by.get(k).push(z.y); }
  const cols = [];
  for (const [x, ys] of by) {
    ys.sort((p, q) => p - q);
    let y0 = ys[0], prev = ys[0];
    for (const y of ys.slice(1).concat([Infinity])) { if (y !== prev + TILE) { cols.push({ x, y0, y1: prev + TILE }); y0 = y; } prev = y; }
  }
  return cols;
}
// Paint the emitters of a live-arc wall: a steel plate with a hot blue coil at the top and the bottom of each column.
function arcEmitters(L, cols, room) {
  const solid = (tx, ty) => tx >= 0 && ty >= 0 && tx < room.tw && ty < room.th && room.tiles[ty * room.tw + tx] === 1;
  const groups = new Map();
  for (const c of cols) { const k = c.y0 + ',' + c.y1; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c.x); }
  for (const [k, xs] of groups) {
    const [y0, y1] = k.split(',').map(Number), x0 = Math.min(...xs) - 2, x1 = Math.max(...xs) + TILE + 2;
    // the feeder: an armoured conduit from the top plate up to whatever holds it (a deck, the line, a tank)
    let ty = (y0 >> 3) - 1; while (ty >= 0 && !solid(Math.min(...xs) >> 3, ty)) ty--;
    if (ty >= 0 && ty < (y0 >> 3) - 0) {
      const cy0 = (ty + 1) * TILE, cxm = Math.round((x0 + x1) / 2) - 2;
      for (let y = cy0; y < y0; y++) { L.rect(cxm, y, 4, 1, shade(hex('#30323c'), 0.9)); L.px(cxm, y, hex('#6a6e80')); if (y % 6 === 0) L.rect(cxm - 1, y, 6, 1, hex('#4a4c58')); }
      if (y0 - cy0 > 10) { L.rect(cxm - 4, cy0 + 4, 12, 7, hex('#2a2c34')); L.rect(cxm - 4, cy0 + 4, 12, 1, hex('#5a5e6e')); L.px(cxm + 4, cy0 + 7, hex('#ff4a4a')); L.emit(cxm + 4, cy0 + 7, 1, 1, 255); }
    }
    for (const [y, dir] of [[y0, 1], [y1, -1]]) {
      const py = dir > 0 ? y : y - 3;
      L.rect(x0, py, x1 - x0, 3, hex('#3a3c48')); L.rect(x0, dir > 0 ? py + 2 : py, x1 - x0, 1, hex('#1a1b22'));
      L.rect(x0, dir > 0 ? py : py + 2, x1 - x0, 1, hex('#7a7e92'));
      for (let x = x0 + 2; x < x1 - 2; x += 3) { L.px(x, dir > 0 ? py + 3 : py - 1, hex('#9fd8ff')); L.emit(x, dir > 0 ? py + 3 : py - 1, 1, 1, 200); }
      // yellow-black danger ticks on the plate ends
      for (let i = 0; i < 2; i++) { L.px(x0 + i, py + 1, (i % 2) ? hex('#151515') : hex('#e8c030')); L.px(x1 - 1 - i, py + 1, (i % 2) ? hex('#151515') : hex('#e8c030')); }
    }
  }
}
// The static lights a frame uses: the ones near the camera, nearest first, so no room ever runs out of the 24 slots.
function cullLights(all, cam, t, max = 18) {
  const cx = cam.x + W / 2, cy = cam.y + H / 2, out = [];
  for (const l of all) {
    const dx = Math.max(0, Math.abs(l.x - cx) - W / 2), dy = Math.max(0, Math.abs(l.y - cy) - H / 2);
    if (dx > l.radius || dy > l.radius) continue;
    let k = 1;
    if (l.flicker) { const n = Math.sin(t * 31 + l.x) * Math.sin(t * 7.3 + l.y); if (n > 1 - l.flicker * 6) k = 0.25; }
    out.push({ l, d: dx + dy, k });
  }
  out.sort((a, b) => a.d - b.d);
  return out.slice(0, max).map(({ l, k }) => (k === 1 ? l : { ...l, r: l.r * k, g: l.g * k, b: l.b * k }));
}
// A hanging lamp post at a checkpoint: a pole with a gooseneck and a caged bulb (a lit, safe pocket).
function lampPost(L, x, base, h = 32, dir = 1) {
  L.rect(x - 1, base - h, 2, h, shade(R.pole, 1.3)); L.rect(x - 1, base - h, 1, h, shade(R.pole, 1.7));
  L.rect(x - 2, base - 3, 4, 3, shade(R.pole, 1.4));
  L.line(x, base - h, x + dir * 5, base - h - 3, shade(R.pole, 1.4)); L.line(x + dir * 5, base - h - 3, x + dir * 9, base - h, shade(R.pole, 1.4));
  L.rect(x + dir * 9 - 2, base - h, 5, 2, shade(R.metal, 1.3));
  L.rect(x + dir * 9 - 1, base - h + 2, 3, 2, hex('#ffd8a0')); L.emit(x + dir * 9 - 1, base - h + 2, 3, 2, 255);
  L.wet(x - 1, base - h, 2, 1, 200);
  return { x: x + dir * 9, y: base - h + 3 };
}
// ======================================================================================================
// k1 Tank Roofs: roof to roof westward over the alley wires. Moon behind haze, an amber rooftop lamp, wires below.
// ======================================================================================================
function dressK1(room) {
  const { w, h } = room;
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  // the moon sits in the far sky so it shows behind the water tank when the camera is there (far parallax 0.2)
  const L = layers(room, 101, { moon: [Math.round(1150 * 0.2 + 150), 46, 9], bands: 2, hz: 0.42 }, 107, { hz: 0.52 }, 0.2, 0.5);
  const far = L.far;
  const bottom = px(55); // the wire line
  const lights = [];
  const fans = [], steams = [];

  // drops between roofs: set-back tenements thinning into fog, then the wires
  const gaps = [[80, 90, 34], [93, 104, 30], [152, 166, 47], [180, 190, 47]];
  // dim and low: a cold player read the bright version as a roof to land on
  gaps.forEach(([a, b, top], i) => gapFacade(play, px(a), px(b), px(top) + 72, bottom, 200 + i, 0.35));
  gapFacade(play, px(31), px(50), px(40) - 0, px(40), 207); // the drop behind the arcade passage is just the back wall

  // background cables high over the drops
  play.cable(560, 120, 760, 140, 26, R.wire); play.cable(760, 150, 860, 130, 14, R.wire);
  play.cable(1030, 200, 1250, 190, 30, R.wire); play.cable(1420, 240, 1560, 250, 24, R.wire);
  laundry(play, 1040, 236, 1130, 250, 18, 31);

  // --- far west: the tall tenement (wall-jump chimney left side), the arcade block, the passage ---
  tenement(play, px(1), px(11), px(8), bottom, 51, { lit: [2], edgeL: false });
  tenement(play, 0, px(1), px(1), bottom + 8, 52, { slab: false, edgeL: false, tone: shade(FACE, 0.8) });
  // arcade block: upper floors on pilotis, a soffit with a strip light underneath
  const arcWins = tenement(play, px(18), px(31), px(6), px(34), 53, { lit: [3], tiled: true });
  for (let x = px(18); x < px(31); x++) { play.px(x, px(34) - 1, shade(R.faceDark, 0.6)); play.px(x, px(34) - 2, shade(R.slab, 1.1)); }
  // the passage under it: back wall with a shuttered shop, pilotis, a lantern
  for (let y = px(34); y < px(40); y++) for (let x = px(11); x < px(50); x++) {
    const k = 0.42 + hash2(x >> 1, y) * 0.06;
    play.px(x, y, shade(FACE, k));
  }
  for (let x = px(19); x < px(30); x++) for (let y = px(34) + 4; y < px(40); y++) {
    const rib = (y - px(34)) % 3 === 0;
    play.px(x, y, shade(hex('#4a4c54'), rib ? 0.5 : 0.7 + hash2(x, y) * 0.08));
  }
  for (const xx of [px(18) + 2, px(30) + 2]) { play.rect(xx, px(34), 4, px(6), shade(FACE, 0.75)); play.rect(xx, px(34), 1, px(6), shade(FACE, 1.1)); }
  glyph(play, GLYPHS5[1], px(21), px(34) + 6, hex('#6a2424'), -1, 200); glyph(play, GLYPHS5[4], px(23) + 2, px(34) + 6, hex('#6a2424'), -1, 200);
  const lantern = { x: px(14) + 4, y: px(34) + 6 };
  play.rect(lantern.x - 3, lantern.y - 2, 7, 9, hex('#8a2a24')); play.rect(lantern.x - 3, lantern.y - 2, 7, 1, hex('#2a1a18'));
  for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) { play.px(lantern.x - 2 + i, lantern.y - 1 + j, shade(hex('#ff6a40'), 0.7 + (j % 2) * 0.2)); play.aux(lantern.x - 2 + i, lantern.y - 1 + j, 0, 220); }
  lights.push({ id: 'lantern', x: lantern.x, y: lantern.y + 4, radius: 74, r: 1.5, g: 0.55, b: 0.3, haze: 0.6 });
  // a vertical magenta sign on the arcade's west face, lighting the chimney climb
  // flush on the arcade's face (not hanging into the chimney, so it never reads as a hook)
  const chimSign = { x: px(18) + 9, y: px(14), w: 11, h: 42, kind: 'magenta', seed: 71 };
  neonBox(play, chimSign);
  lights.push({ id: 'chim', x: chimSign.x, y: chimSign.y, radius: 92, ...l3(NEON.magenta, 0.8), haze: 0.9, flicker: 0.04 });
  // the top of the chimney: an amber lamp on the tall tenement's roof marks the way up and out
  const topLamp = lampPost(play, px(6), px(8), 22, 1);
  lights.push({ id: 'top', x: topLamp.x, y: topLamp.y, radius: 86, ...LAMP, haze: 0.6 });
  antenna(play, px(3), px(8), 30);
  pottedPlant(play, px(24), px(6), 3); binBag(play, px(28), px(6), 9);

  // low roof west (passage floor) and the billboard roof
  tenement(play, px(11), px(50), px(40), bottom, 54, { lit: [], edgeL: false });
  tenement(play, px(50), px(80), px(34), bottom, 55, { lit: [4] });
  // rooftop billboard over a catwalk (the one-way at row 26): steel frame, faded painted board, gooseneck lamps
  const cw = { x0: px(55), x1: px(76), y: px(26) };
  const bb = { x0: cw.x0 - 6, x1: cw.x1 + 6, y0: cw.y - 62, y1: cw.y - 6 };
  for (const lx of [bb.x0 + 6, bb.x0 + 60, bb.x1 - 8]) { play.rect(lx, bb.y1, 3, px(34) - bb.y1, shade(R.pole, 1.2)); play.rect(lx, bb.y1, 1, px(34) - bb.y1, shade(R.pole, 1.6)); }
  for (let y = bb.y1 + 10; y < px(34); y += 14) play.line(bb.x0 + 8, y, bb.x0 + 60, y + 12, R.pole);
  for (let y = bb.y0; y < bb.y1; y++) for (let x = bb.x0; x < bb.x1; x++) {
    const t = (y - bb.y0) / (bb.y1 - bb.y0);
    let c = mix(hex('#5a3c48'), hex('#2e2a3a'), t * 0.7 + hash2(x >> 2, y >> 2) * 0.2);
    if ((x - bb.x0) % 23 === 0) c = shade(c, 0.7); // paper seams
    play.px(x, y, c);
  }
  // the board: a huge invented logo and a face-sized pink circle (a faded drink ad), peeling paper
  for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) if (i * i + j * j < 196) play.px(bb.x0 + 40 + i, bb.y0 + 27 + j, mix(hex('#8a4a5a'), hex('#5a3c48'), (i * i + j * j) / 300 + hash2(i, j) * 0.15));
  glyph(play, GLYPHS7[5], bb.x0 + 76, bb.y0 + 14, hex('#c8b8a0'), -1, 220); glyph(play, GLYPHS7[8], bb.x0 + 86, bb.y0 + 14, hex('#c8b8a0'), -1, 220);
  glyph(play, GLYPHS7[1], bb.x0 + 96, bb.y0 + 14, hex('#c8b8a0'), -1, 220);
  for (let i = 0; i < 40; i++) play.px(bb.x0 + 76 + i, bb.y0 + 28, hex('#8a6a50'));
  for (let k = 0; k < 6; k++) { const px0 = bb.x0 + 10 + k * 26, py0 = bb.y0 + (k * 13) % 40; for (let j = 0; j < 6; j++) for (let i = 0; i < 5 - (j >> 1); i++) play.px(px0 + i, py0 + j, hex('#2a2430')); }
  play.rect(bb.x0 - 2, bb.y0 - 2, bb.x1 - bb.x0 + 4, 2, shade(R.pole, 1.4)); play.rect(bb.x0 - 2, bb.y1, bb.x1 - bb.x0 + 4, 2, shade(R.pole, 1.2));
  play.wet(bb.x0 - 2, bb.y0 - 2, bb.x1 - bb.x0 + 4, 1, 200);
  for (const gx of [bb.x0 + 30, bb.x1 - 40]) { // goosenecks over the board (both off: the bulbs blew)
    play.rect(gx, bb.y0 - 10, 1, 8, shade(R.pole, 1.4)); play.line(gx, bb.y0 - 10, gx + 8, bb.y0 - 6, shade(R.pole, 1.4)); play.rect(gx + 7, bb.y0 - 6, 4, 2, shade(R.metal, 1.2));
  }
  // catwalk grating (the one-way) with a lit lip and a rail at the back
  for (let x = cw.x0; x < cw.x1; x++) {
    play.px(x, cw.y, shade(R.lip, 1.35)); play.px(x, cw.y + 1, hex('#2a2a30')); if (x % 2 === 0) play.px(x, cw.y + 2, hex('#1c1c22'));
    if (x % 24 === 0) play.line(x, cw.y + 3, x + 6, cw.y + 10, R.pole);
  }
  play.wet(cw.x0, cw.y, cw.x1 - cw.x0, 1, 220, cw.y);
  // the one live lamp: a work light clamped to the catwalk rail, aimed up at the board
  const wl = { x: cw.x0 + 92, y: cw.y - 3 };
  play.rect(wl.x - 2, wl.y, 5, 3, shade(R.metal, 1.3)); play.rect(wl.x - 1, wl.y - 2, 3, 2, hex('#ffe0b0')); play.emit(wl.x - 1, wl.y - 2, 3, 2, 255);
  lights.push({ id: 'board', x: wl.x, y: wl.y - 4, radius: 120, ...LAMP, haze: 0.8, cone: 0.25, dirX: -0.35, dirY: -1 });
  fans.push(condenser(play, px(51), px(34))); pottedPlant(play, px(78) - 6, px(34), 5);
  stairHead(play, px(36), px(40), 26, 28, 9, true);
  barrel(play, px(44), px(40)); bucket(play, px(46) + 2, px(40), hex('#3a5a7a'));
  steams.push(pipes(play, px(13), px(40), 14));

  // --- the antenna mast in the 24-wide drop: a lattice tower, dishes, a red aviation light ---
  lattice(play, px(90), px(93), px(20), bottom, R.pole, { ladder: true });
  dish(play, px(90) - 2, px(26), -1); dish(play, px(93) + 1, px(32), 1); dish(play, px(90) - 2, px(40), -1);
  play.rect(px(91) + 3, px(20) - 26, 2, 26, shade(R.pole, 1.4)); for (let k = 0; k < 3; k++) play.rect(px(91) + 4 - (6 - k * 2), px(20) - 22 + k * 7, (6 - k * 2) * 2 + 1, 1, shade(R.pole, 1.3));
  const aviation = { x: px(91) + 4, y: px(20) - 28 };
  play.line(px(91) + 4, px(20) - 20, px(80) - 4, px(34), R.wire, 150); play.line(px(91) + 4, px(20) - 20, px(104) + 4, px(30), R.wire, 150);
  const mastLamp = { x: px(93) + 4, y: px(36) };
  play.rect(px(93), mastLamp.y - 1, 6, 2, shade(R.metal, 1.3)); play.rect(mastLamp.x - 1, mastLamp.y + 1, 4, 3, hex('#ffd8a0')); play.emit(mastLamp.x - 1, mastLamp.y + 1, 4, 3, 255);
  // (Dec 3: the mast lamp no longer lights the drop; the bulb still glows)

  // --- the big tenement where the lookout walks, with its step ---
  const bigWins = tenement(play, px(104), px(128), px(30), bottom, 61, { lit: [2, 9] });
  tenement(play, px(128), px(130), px(41), bottom, 62, { edgeL: false });
  const teal = { x: px(104) + 10, y: px(37), w: 11, h: 34, kind: 'teal', seed: 23 }; // flush on the wall, out of the mast gap
  neonBox(play, teal);
  // the teal sign glows but casts no light (Dec 3 darkness pass)
  fans.push(...[condenser(play, px(106), px(30)), condenser(play, px(106) + 21, px(30))]);
  stairHead(play, px(119), px(30), 30, 26, 12);
  laundry(play, px(110), px(30) - 26, px(119), px(30) - 24, 4, 7);
  play.rect(px(110), px(30) - 26, 1, 26, R.pole);
  railing(play, px(104) + 2, px(108), px(30));

  // --- the enforcer's low roof, checkpoint lamp ---
  tenement(play, px(130), px(152), px(52), bottom + 8, 63, {});
  const cpLamp = lampPost(play, px(148) + 10, px(52), 34, -1);
  lights.push({ id: 'cp1', x: cpLamp.x, y: cpLamp.y, radius: 82, ...LAMP, haze: 0.5, cone: 0.3, dirX: 0, dirY: 1 });
  binBag(play, px(132), px(52), 9); bucket(play, px(136), px(52), hex('#6a3a2a')); pottedPlant(play, px(143), px(52), 8);
  for (const dx of [px(130), px(146)]) dangerPlate(play, dx + 2, px(52) + 12);

  // --- the water tank on stilts, and its roof ---
  tenement(play, px(166), px(180), px(47), bottom + 8, 64, { lit: [1] });
  for (const lx of [px(168), px(174)]) {
    for (let y = px(42); y < px(47); y++) for (let i = 0; i < TILE; i++) play.px(lx + i, y, shade(R.pole, (i < 2 ? 1.6 : i > 5 ? 0.9 : 1.2) + hash2(lx + i, y) * 0.1));
    play.wet(lx, px(42), 1, px(5), 160);
  }
  for (let k = 0; k < 2; k++) { const y0 = px(42) + k * 20; play.line(px(169), y0, px(174), y0 + 18, R.pole); play.line(px(174), y0, px(169), y0 + 18, R.pole); }
  tankBody(play, px(168), px(175), px(36), px(42));
  play.rect(px(168) - 4, px(42), px(7) + 8, 2, shade(R.pole, 1.3)); // the ring beam under the tank
  // ladder up the tank side and the outlet pipe down to the roof
  for (let y = px(36) + 2; y < px(47); y += 3) play.rect(px(175) + 1, y, 4, 1, shade(R.pole, 1.3));
  play.rect(px(175) + 1, px(36) + 2, 1, px(11) - 2, R.pole); play.rect(px(175) + 4, px(36) + 2, 1, px(11) - 2, R.pole);
  play.rect(px(170), px(42), 2, px(5), shade(R.metal, 1.1));
  pottedPlant(play, px(176) + 2, px(47), 10); barrel(play, px(166) + 1, px(47));

  // --- the arrival roof, the tall building edge, the amber rooftop lamp, a magenta wall sign ---
  tenement(play, px(190), px(219), px(51), bottom + 8, 65, { lit: [] });
  tenement(play, px(219), w, px(1), px(46), 66, { slab: false, edgeR: false, tone: shade(FACE, 0.85) });
  const roofLamp = lampPost(play, px(205) - 14, px(51), 40, 1);
  lights.push({ id: 'roof', x: roofLamp.x, y: roofLamp.y, radius: 104, ...LAMP, haze: 0.7, cone: 0.15, dirX: 0, dirY: 1 });
  const mag = { x: px(219) - 14, y: px(30), w: 12, h: 48, kind: 'magenta', seed: 88 };
  play.rect(px(219) - 7, mag.y - 18, 7, 2, shade(R.metal, 1.2)); play.rect(px(219) - 7, mag.y + 16, 7, 2, shade(R.metal, 1.2));
  neonBox(play, mag);
  lights.push({ id: 'mag', x: mag.x, y: mag.y, radius: 130, ...l3(NEON.magenta), haze: 1 });
  fans.push(condenser(play, px(192), px(51))); stairHead(play, px(196), px(51), 28, 26, 14, false);
  pottedPlant(play, px(210), px(51), 11); bucket(play, px(212) + 2, px(51), hex('#3a5a7a')); binBag(play, px(214), px(51), 8);
  fence(play, px(190) + 2, px(193), px(51), 14);
  // the way out east: a dark doorway in the wall with a caged bulb
  play.rect(w - 8, px(46), 8, px(5), hex('#0a090c'));

  // --- Dec 3 detail: roof junk, dead blade signs, posters on the stair heads, more cables between buildings ---
  roofJunk(play, px(58), px(34), 3); roofJunk(play, px(70), px(34), 4);
  roofJunk(play, px(41) + 4, px(40), 5); roofJunk(play, px(19), px(6), 6);
  roofJunk(play, px(137) + 2, px(52), 7);
  roofJunk(play, px(181), px(51), 8); roofJunk(play, px(201) + 4, px(51), 9);
  roofJunk(play, px(112), px(30), 10);
  bladeSign(play, px(128) - 14, px(36), 10, 30, 3);
  bladeSign(play, px(80) - 12, px(40), 9, 27, 5);
  bladeSign(play, px(166) + 2, px(54) - 4, 9, 27, 7, 'amber');
  bladeSign(play, px(11) - 12, px(14), 9, 36, 9);
  posterCluster(play, px(36) + 16, px(40) - 22, 41); posterCluster(play, px(196) + 16, px(51) - 20, 43);
  posterCluster(play, px(119) + 16, px(30) - 20, 45);
  for (const [x, y] of [[px(31) + 6, px(36)], [px(41), px(42)], [px(13) + 8, px(38) + 2]]) tag(play, x, y, 22, x);
  corrugated(play, px(144), px(52) - 16, 18, 16, hex('#34343e')); play.rect(px(144) - 2, px(52) - 18, 22, 2, shade(R.metal, 1.3)); play.wet(px(144) - 2, px(52) - 18, 22, 1, 200);
  play.cable(px(80), px(34) + 6, px(90), px(30), 6, R.wire); play.cable(px(93), px(30) + 8, px(104), px(31) + 4, 5, R.wire);
  play.cable(px(152), px(52) + 4, px(166), px(48) + 4, 8, R.wire); play.cable(px(180), px(47) + 6, px(190), px(51) + 6, 4, R.wire);
  play.cable(px(128), px(41) + 3, px(130), px(52) + 2, 3, R.wire);

  // live wires along the bottom of everything
  const openAbove = (y) => (x) => room.tiles[(Math.floor(y / TILE) - 1) * room.tw + Math.floor(x / TILE)] !== 1; // core only where it can be seen
  for (const run of hazardRuns(room)) if (run.horiz) wireRun(play, run.x, run.x + run.len, run.y, run.x, openAbove(run.y));
  for (const [a, b] of gaps) dangerPlate(play, px(a) + 4, bottom - 22);

  // front: fog in the drops, foreground cables, a near pipe
  gaps.forEach(([a, b]) => gapFog(front, px(a) - 4, px(b) + 4, bottom - 90, bottom));
  front.cable(300, 30, 520, 44, 14, R.wire); front.cable(1280, 26, 1480, 40, 12, R.wire); front.cable(1290, 28, 1480, 44, 16, R.wire);

  occludeTops(room, play);
  const wirePulse = gaps.map(([a, b]) => ({ x: px(a) + (px(b) - px(a)) / 2, y: bottom - 2 }));
  const blinkers = [aviation, { x: px(171) + 4, y: px(36) - 11 }];
  return finish(room, { far, mid: L.mid, play, front, farP: L.farP, midP: L.midP }, lights, {
    fans, steams, blinkers, wirePulse, signs: [chimSign, teal, mag], tvs: [bigWins.find((q) => !q.lit && q.i === 5), arcWins[0]].filter(Boolean),
  });
}

// ======================================================================================================
// k2 Sign Forest: magenta and teal signs on scaffolds rising out of the fog, a live-wire roof below, five dead
// sign-pole stumps to cross, the kite shack on the far west roof, then the lantern line back east.
// ======================================================================================================
function dressK2(room) {
  const { w, h } = room;
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  const L = layers(room, 211, { bands: 4, hz: 0.5 }, 213, { hz: 0.6, signs: 0.75 }, 0.18, 0.45);
  const lights = [], fans = [], steams = [];
  const floorY = px(92);

  // the forest: background sign towers at many depths on the play layer (dimmer and thinner the further back)
  const r = rng(29);
  for (let k = 0; k < 14; k++) {
    const x = 40 + k * 112 + r.int(-30, 30), top = r.int(40, 260), ww = r.int(6, 10);
    const a = 120 + r.int(0, 60);
    scaffold(play, x, top, floorY - 40, ww, a);
    // a dead sign box on it: dark tubes, unlit
    const sh = r.int(30, 70), sw = r.int(12, 22), sx = x + (r() < 0.5 ? -sw - 3 : ww + 4), sy = top + r.int(4, 40);
    for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
      const edge = i === 0 || i === sw - 1 || j === 0 || j === sh - 1;
      play.px(sx + i, sy + j, edge ? hex('#2a2830') : shade(hex('#1a1820'), 0.9 + hash2(sx + i, sy + j) * 0.2), a);
    }
    for (let c = 0; c < Math.floor(sh / 9); c++) glyph(play, GLYPHS7[(k + c) % GLYPHS7.length], sx + Math.floor((sw - 7) / 2), sy + 3 + c * 9, hex('#34303c'), -1, a);
    play.rect(sx - 1, sy + 4, sw + 2, 1, shade(R.pole, 1.3), a);
  }
  // cables between the towers, sagging across the whole forest
  for (let k = 0; k < 9; k++) { const x0 = r.int(0, w - 300), y0 = r.int(60, 420); play.cable(x0, y0, x0 + r.int(180, 360), y0 + r.int(-30, 30), r.int(16, 40), R.wire); }

  // a landmark: a giant broken billboard frame high in the west, its neon half dead, a vertical tower sign east
  const gb = { x0: 120, x1: 560, y0: 70, y1: 190 };
  for (const lx of [gb.x0 + 30, gb.x0 + 220, gb.x1 - 40]) scaffold(play, lx, gb.y1, floorY - 60, 8, 200);
  // the board: dark paper panels on a steel grid, a few torn away so the sky shows through
  for (let y = gb.y0; y < gb.y1; y++) for (let x = gb.x0; x < gb.x1; x++) {
    const grid = (x - gb.x0) % 40 === 0 || (y - gb.y0) % 40 === 0 || (x - gb.x0) % 40 === 1;
    const missing = hash2((x - gb.x0) / 40 | 0, (y - gb.y0) / 40 | 0) < 0.22 && (x - gb.x0) > 160;
    if (missing && !grid) continue;
    play.px(x, y, grid ? shade(R.pole, 1.3) : mix(hex('#221c2a'), hex('#2e2436'), hash2(x >> 3, y >> 2) * 0.6 + ((y - gb.y0) % 40 > 36 ? -0.3 : 0)));
  }
  play.rect(gb.x0, gb.y0 - 2, gb.x1 - gb.x0, 2, shade(R.pole, 1.6)); play.wet(gb.x0, gb.y0 - 2, gb.x1 - gb.x0, 1, 200);
  for (let x = gb.x0; x < gb.x1; x++) { play.px(x, gb.y1, shade(R.pole, 1.4)); if (x % 3 === 0) play.px(x, gb.y1 + 1, R.pole); } // catwalk under it
  // the surviving neon: two huge invented characters drawn as continuous tubes, a few segments dead
  [GLYPHS7[4], GLYPHS7[7]].forEach((gl, gi) => {
    const ox = gb.x0 + 20 + gi * 100, oy = gb.y0 + 18, S = 12;
    for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) {
      if (gl[j][i] !== '#') continue;
      const segs = [];
      if (i < 6 && gl[j][i + 1] === '#') segs.push([ox + i * S, oy + j * S, S + 2, 2]);
      if (j < 6 && gl[j + 1][i] === '#') segs.push([ox + i * S, oy + j * S, 2, S + 2]);
      if (!segs.length) segs.push([ox + i * S, oy + j * S, 4, 2]);
      for (const [x, y, ww, hh] of segs) {
        const dead = hash2(x + gi, y) < 0.18;
        play.rect(x, y, ww, hh, dead ? hex('#3a2236') : shade(C.magenta, 0.62));
        if (!dead) play.emit(x, y, ww, hh, 210);
      }
    }
  });
  lights.push({ id: 'giant', x: gb.x0 + 100, y: gb.y0 + 60, radius: 140, ...l3(NEON.magenta, 0.6), haze: 0.6, flicker: 0.05 });
  const tower = { x: 1300, y: 150, w: 14, h: 120, kind: 'amber', seed: 77 };
  scaffold(play, tower.x + 10, tower.y - 60, floorY - 30, 8, 230);
  neonBox(play, tower);
  lights.push({ id: 'tower', x: tower.x, y: tower.y, radius: 140, ...l3(NEON.amber, 0.7), haze: 0.6 });

  // the lantern posts (Dec 3): each old grapple sign is now a scaffold tower with a sign box bolted to its far side and
  // an arm reaching out over the gap; main.js hangs a paper lantern off the arm's wire. Signs glow but cast no light.
  const kinds = ['teal', 'magenta', 'teal', 'magenta', 'teal', 'magenta', 'teal', 'magenta', 'amber'];
  const signs = room.grapplePoints.map((g, i) => {
    const big_ = i % 3 === 0, side = i % 2 ? 1 : -1;
    const tx = Math.round(g.x + side * 24) - (side < 0 ? 8 : 0); // scaffold tower x (8 wide)
    const s = { x: tx + 4 + side * 15, y: g.y + 2, w: big_ ? 13 : 11, h: big_ ? 40 : 30, kind: g.y < px(35) ? 'amber' : kinds[i % kinds.length], seed: 40 + i * 7 };
    const armY = Math.round(g.y) - 26;
    scaffold(play, tx, armY - 10, floorY - (i % 2 ? 20 : 50), 8);
    // the arm: a steel tube with a brace back to the tower
    const ax0 = Math.min(g.x - 4, tx), ax1 = Math.max(g.x + 4, tx + 8);
    play.rect(ax0, armY, ax1 - ax0, 2, shade(R.pole, 1.45)); play.rect(ax0, armY, ax1 - ax0, 1, shade(R.metal, 1.5)); play.wet(ax0, armY, ax1 - ax0, 1, 170);
    play.line(side < 0 ? tx : tx + 8, armY + 12, Math.round(g.x) + side * 6, armY + 2, shade(R.pole, 1.2));
    lanternWire(play, g, Math.round(g.x), armY + 2);
    // sign brackets and the box
    play.rect(Math.min(s.x, tx + 4), Math.round(s.y - s.h / 2) + 3, Math.abs(tx + 4 - s.x) + 1, 1, shade(R.pole, 1.4));
    play.rect(Math.min(s.x, tx + 4), Math.round(s.y + s.h / 2) - 4, Math.abs(tx + 4 - s.x) + 1, 1, shade(R.pole, 1.4));
    play.cable(Math.round(s.x), Math.round(s.y + s.h / 2) + 3, Math.round(s.x) + 18 * side, Math.round(s.y + s.h / 2) + 46, 5, R.wire);
    neonBox(play, s);
    return s;
  });

  // the five dead sign-pole stumps: steel columns with the torn stub of their sign on top
  const stumps = [[62, 72], [80, 76], [100, 70], [120, 74], [138, 78]];
  stumps.forEach(([sx, top], i) => {
    const x0 = px(sx), x1 = px(sx + 4), y0 = px(top);
    for (let y = y0; y < floorY; y++) for (let x = x0; x < x1; x++) {
      const i_ = x - x0;
      let c = shade(hex('#3a3640'), 0.75 + hash2(x, y >> 1) * 0.1);
      if (i_ < 3) c = shade(hex('#3a3640'), 1.2 - i_ * 0.1);
      if (i_ > 28) c = shade(R.faceDark, 0.9);
      if (i_ === 10 || i_ === 21) c = shade(R.faceDark, 0.7); // I-beam flanges
      if ((y - y0) % 24 === 0 || (y - y0) % 24 === 1) c = shade(hex('#4a4450'), 1.2); // splice plates
      play.px(x, y, c);
    }
    for (let y = y0 + 4; y < floorY; y += 24) for (const bx of [x0 + 3, x0 + 14, x0 + 25]) play.px(bx, y, shade(R.metal, 1.9));
    // rust runs and old posters
    for (let k = 0; k < 6; k++) { const rx = x0 + 3 + ((k * 7 + i * 3) % 26); for (let j = 0; j < 10 + k * 3; j++) play.px(rx, y0 + 8 + j, R.rust, 140 - j * 3); }
    notice(play, x0 + 6, y0 + 30 + i * 6, 8, 11, 300 + i); notice(play, x0 + 17, y0 + 52, 7, 9, 310 + i);
    dangerPlate(play, x0 + 11, floorY - 26);
    // torn sign stub on top: a bent frame and hanging tubes (behind Kit, above the landing)
    play.rect(x0 - 2, y0, x1 - x0 + 4, 2, shade(R.pole, 1.6)); play.rect(x0 - 2, y0, x1 - x0 + 4, 1, shade(R.lip, 1.5)); play.wet(x0 - 2, y0, x1 - x0 + 4, 2, 240, y0);
    play.rect(x0 + 3, y0 - 14, 2, 14, shade(R.pole, 1.3)); play.line(x0 + 4, y0 - 14, x0 + 18, y0 - 22, shade(R.pole, 1.3));
    play.rect(x1 - 5, y0 - 9, 2, 9, shade(R.pole, 1.1));
    for (let k = 0; k < 3; k++) play.line(x0 + 8 + k * 6, y0 - 1, x0 + 6 + k * 7, y0 + 12 + k * 5, k === 1 ? hex('#5a2a4a') : hex('#2a4a48'));
    play.cable(x1 - 2, y0 + 6, x1 + 26, y0 + 30, 6, R.wire);
    play.occlude(x0, y0 + 3, x1 - x0, TILE - 3);
  });

  // the wire roof (floor) and the live-wire tangle on it
  tenement(play, px(1), px(168), floorY, h + 8, 221, { lit: [], edgeL: false });
  tenement(play, px(180), px(199), floorY, h + 8, 222, {});
  for (const run of hazardRuns(room)) {
    if (run.horiz) {
      wireRun(play, run.x, run.x + run.len, run.y + 2, run.x + 9);
      for (let x = run.x + 12; x < run.x + run.len; x += 56) { play.rect(x, run.y - 6, 2, 13, hex('#3a3a40')); play.rect(x - 3, run.y - 6, 8, 1, hex('#5a5a48')); }
    } else {
      // live neon wiring down the east wall: tube bundles in clips, flickering in drawDyn
      for (let y = run.y; y < run.y + run.len; y++) {
        play.px(run.x + 1, y, hex('#1c1a20')); play.px(run.x + 3, y, shade(C.magentaTube, 0.5)); play.px(run.x + 5, y, hex('#2a4a48')); play.px(run.x + 6, y, hex('#1c1a20'));
        if (y % 12 === 0) play.rect(run.x, y, 8, 2, shade(R.metal, 1.2));
      }
      for (let y = run.y + 20; y < run.y + run.len - 10; y += 60) dangerPlate(play, run.x - 11, y);
    }
  }
  // the east wall and the exit ledge (the one-way under exit 2)
  tenement(play, px(199), w, 0, h + 8, 223, { slab: false, edgeR: false, tone: shade(FACE, 0.8) });
  litDoor(play, px(199), px(50), TILE, px(5), hex('#ffc890'));
  lights.push({ id: 'door', x: px(199) + 6, y: px(52), radius: 80, ...LAMP, haze: 0.8 });
  for (let x = px(188); x < px(199); x++) { play.px(x, px(55), shade(R.lip, 1.4)); play.px(x, px(55) + 1, hex('#2a2a30')); if (x % 2 === 0) play.px(x, px(55) + 2, hex('#1c1c22')); }
  play.wet(px(188), px(55), px(11), 1, 230, px(55));
  for (let k = 0; k < 3; k++) play.line(px(188) + 4 + k * 28, px(55) + 3, px(198), px(55) + 22 + k * 4, R.pole);
  const exitLamp = lampPost(play, px(196), px(55), 22, -1);
  lights.push({ id: 'exit', x: exitLamp.x, y: exitLamp.y, radius: 70, ...LAMP, haze: 0.5 });
  // the hole down to the Tank Roofs: a grate (the one-way) over a dark shaft
  for (let x = px(168); x < px(180); x++) { play.px(x, floorY, shade(R.lip, 1.3)); play.px(x, floorY + 1, hex('#2a2a30')); if (x % 3 === 0) for (let j = 2; j < 6; j++) play.px(x, floorY + j, hex('#1c1c22')); }
  play.wet(px(168), floorY, px(12), 1, 200, floorY);
  for (let y = floorY + 6; y < h; y++) for (let x = px(168); x < px(180); x++) play.px(x, y, shade(R.faceDark, 0.4));

  // far west roof: the kite maker's shack, kites hung to dry, a warm lantern
  const kx = px(22), base = floorY;
  for (let y = base - 50; y < base; y++) for (let i = 0; i < 64; i++) play.px(kx + i, y, shade(i % 4 === 0 ? R.metalDark : R.metal, 0.75 + hash2(kx + i, y) * 0.2));
  for (let k = 0; k < 7; k++) { const y = base - 57 + k; for (let i = -8 + (k >> 1); i < 72; i++) play.px(kx + i, y, shade(((i + 40) % 3) === 0 ? R.metalDark : hex('#3a3440'), 0.85 + k * 0.04)); }
  play.rect(kx - 8, base - 51, 80, 1, shade(hex('#3a3440'), 1.35)); play.wet(kx - 8, base - 57, 80, 1, 160);
  // open front: warm interior with kite frames on the wall
  for (let y = base - 40; y < base - 4; y++) for (let x = kx + 20; x < kx + 54; x++) { play.px(x, y, shade(R.warm, 0.24 + hash2(x, y) * 0.06)); play.aux(x, y, 0, 28); }
  for (let k = 0; k < 3; k++) { const cx = kx + 26 + k * 10, cy = base - 30; for (let j = -6; j <= 6; j++) { const hw = 4 - Math.abs(j) * 0.6; for (let i = -hw; i <= hw; i++) play.px(cx + i, cy + j, [hex('#8a3a4a'), hex('#3a6a6a'), hex('#8a7a3a')][k]); } play.line(cx, cy + 6, cx + 2, cy + 14, hex('#6a6a60')); }
  // kites strung on a line above the roof
  play.cable(px(2), base - 78, px(20), base - 60, 6, R.wire); play.cable(kx + 64, base - 62, px(58), base - 84, 8, R.wire);
  for (let k = 0; k < 4; k++) {
    const cx = px(4) + k * 34, cy = base - 72 + (k % 2) * 6, col = [hex('#7a2a3a'), hex('#2a5a5a'), hex('#7a6a2a'), hex('#5a2a6a')][k];
    for (let j = -7; j <= 7; j++) { const hw = Math.round((7 - Math.abs(j)) * 0.7); for (let i = -hw; i <= hw; i++) play.px(cx + i, cy + j, shade(col, 0.8 + (i < 0 ? 0.15 : 0))); }
    play.line(cx - 5, cy, cx + 5, cy, shade(col, 0.5)); play.line(cx, cy - 7, cx, cy + 7, shade(col, 0.5));
    for (let j = 0; j < 12; j++) play.px(cx + Math.round(Math.sin(j * 0.8) * 2), cy + 8 + j, shade(col, 0.9));
  }
  const kl = { x: kx + 37, y: base - 46 };
  play.rect(kl.x - 3, kl.y - 2, 7, 9, hex('#8a2a24'));
  for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) { play.px(kl.x - 2 + i, kl.y - 1 + j, shade(hex('#ff7a48'), 0.7 + (j % 2) * 0.2)); play.aux(kl.x - 2 + i, kl.y - 1 + j, 0, 230); }
  lights.push({ id: 'kite', x: kl.x, y: kl.y + 6, radius: 96, r: 1.5, g: 0.62, b: 0.32, haze: 0.6 });
  fence(play, px(2), px(20), base, 16); pottedPlant(play, px(3), base, 21); bucket(play, px(12), base, hex('#3a5a7a'));
  const cp0 = lampPost(play, px(45) + 10, base, 30, -1);
  lights.push({ id: 'cp0', x: cp0.x, y: cp0.y, radius: 74, ...LAMP, haze: 0.5, cone: 0.3, dirX: 0, dirY: 1 });
  const cp1 = lampPost(play, px(184), base, 34, 1);
  lights.push({ id: 'cp1', x: cp1.x, y: cp1.y, radius: 80, ...LAMP, haze: 0.5, cone: 0.3, dirX: 0, dirY: 1 });
  fans.push(condenser(play, px(186), base)); binBag(play, px(194), base, 9);
  steams.push(pipes(play, px(52), base, 16));

  // Dec 3 detail: junk on the roofs, posters and dead blade signs on the east wall, sagging cables
  roofJunk(play, px(32) + 4, base, 22);
  bladeSign(play, px(199) + 10, px(60), 10, 36, 21); bladeSign(play, px(199) + 10, px(30), 10, 27, 22, 'magenta');
  posterCluster(play, px(203), px(44), 51); posterCluster(play, px(201), px(76), 52); tag(play, px(200), px(86), 24, 53);
  posterCluster(play, kx + 2, base - 46, 54); tag(play, kx + 4, base - 12, 14, 55);
  for (let k = 0; k < 6; k++) play.cable(px(2) + k * 300, 40 + (k % 3) * 90, px(2) + k * 300 + 260, 70 + (k % 2) * 110, 30, R.wire);

  // front: a low fog bank over the wires and two foreground cables
  gapFog(front, px(56), px(154), floorY - 70, floorY - 2);
  front.cable(200, 300, 430, 330, 20, R.wire); front.cable(900, 220, 1160, 250, 24, R.wire); front.cable(905, 224, 1160, 256, 26, R.wire);

  occludeTops(room, play);
  const wirePulse = [{ x: px(80), y: floorY - 6 }, { x: px(120), y: floorY - 6 }, { x: px(198) + 3, y: px(70) }];
  return finish(room, { far: L.far, mid: L.mid, play, front, farP: L.farP, midP: L.midP }, lights, {
    fans, steams, blinkers: [], wirePulse, signs: [...signs, tower], chaser: tower,
  });
}

// ======================================================================================================
// k3 Crane Yard: two tower cranes over a live-wire yard, lanterns on trolley lines, the Stacks roof hole, a gangway
// tower up to the Triad Tower.
// ======================================================================================================
function dressK3(room) {
  const { w, h } = room;
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  const L = layers(room, 311, { bands: 3, hz: 0.5, crane: true }, 313, { hz: 0.5, cranes: true }, 0.2, 0.5);
  const lights = [], fans = [], steams = [];
  const yardY = px(66);

  // the yard far below: set-back buildings and a half-built frame, sinking into fog over the wires
  gapFacade(play, px(15), px(191), px(46), yardY, 330, 0.3);
  // a concrete frame under construction in the drop: columns and floor slabs, rebar sticking up
  // (Dec 3: taller, behind green safety netting so the slabs never read as floors; a hoarding sign on its scaffold)
  for (const [fx0, fx1, ft, sd] of [[px(40), px(100), px(40), 1], [px(150), px(185), px(44), 2]]) {
    for (let fy = ft; fy < yardY; fy += 24) { play.rect(fx0, fy, fx1 - fx0, 3, shade(FACE, 0.42)); play.rect(fx0, fy, fx1 - fx0, 1, shade(FACE, 0.6)); }
    for (let x = fx0; x <= fx1; x += 30) { play.rect(x, ft, 4, yardY - ft, shade(FACE, 0.38)); for (let k = 0; k < 3; k++) play.rect(x + k * 2 - 1, ft - 8, 1, 8, shade(R.rust, 0.8)); }
    for (let y = ft + 4; y < yardY; y++) for (let x = fx0 + 2; x < fx1; x++) // netting over the frame, torn in places
      if ((x + y) % 3 === 0 && bayer(x, y) < 0.5 && hash2(x >> 3, y >> 3) > 0.18) play.px(x, y, mix(hex('#1e2a24'), hex('#2a3a2c'), hash2(x, y)), 150);
    scaffold(play, fx1 - 12, ft - 30, yardY, 10, 200);
    bladeSign(play, fx1 + 2, ft - 22, 10, 36, 70 + sd, sd === 1 ? 'teal' : null);
    posterCluster(play, fx0 + 10, yardY - 30, 80 + sd); tag(play, fx0 + 40, yardY - 12, 26, 90 + sd);
  }

  // --- crane A: tower 30..33 under jib A (row 20, x 30..100), apex with ties, cab, counterweights ---
  craneTower(play, px(30), px(34), px(21), yardY + 8);
  jib(play, px(30), px(101), px(20));
  const apexA = craneApex(play, px(30), px(34), px(20), [px(100), px(70)], [px(30) - 40]);
  const cabA = cab(play, px(34), px(21), 1);
  lights.push({ id: 'floodA', x: cabA.lx, y: cabA.ly, radius: 170, ...LAMP, haze: 1.0, cone: 0.55, dirX: 0.45, dirY: 0.9 });
  // --- crane B: tower 140..143 under jib B (row 30, x 110..200) ---
  craneTower(play, px(140), px(144), px(31), yardY + 8);
  jib(play, px(110), px(201), px(30));
  const apexB = craneApex(play, px(140), px(144), px(30), [px(200), px(110)], []);
  const cabB = cab(play, px(144), px(31), 1);
  lights.push({ id: 'floodB', x: cabB.lx, y: cabB.ly, radius: 170, ...LAMP, haze: 1.0, cone: 0.55, dirX: 0.4, dirY: 0.9 });
  // counterweight blocks stacked on jib B's west end (behind Kit), stencilled
  for (let k = 0; k < 3; k++) { const cx = px(112) + k * 12; play.rect(cx, px(30) - 10, 11, 10, shade(FACE, 0.8)); play.rect(cx, px(30) - 10, 11, 1, shade(FACE, 1.3)); play.px(cx + 5, px(30) - 6, hex('#8a7428')); }

  // lantern lines (Dec 3; the old grapple hook lamps are gone): a trolley under a jib, or a line dropped from the
  // crane apex ties, with a wire down to where main.js hangs its paper lantern. The lanterns bring their own light.
  const hooks = room.grapplePoints.map((g) => {
    let top = 0, cx = g.x;
    if (g.x < px(101) && g.x > px(30) && g.y > px(20)) top = px(21);            // under jib A
    else if (g.x < px(201) && g.x > px(110) && g.y > px(30)) top = px(31);      // under jib B
    else if (g.x > px(200) && g.y > px(30)) { top = px(31); cx = px(200) - 2; } // off jib B's tip
    if (top) { play.rect(cx - 5, top, 10, 4, shade(R.crane, 1.1)); play.rect(cx - 5, top, 10, 1, shade(R.crane, 1.5)); play.px(cx - 3, top + 4, R.craneDark); play.px(cx + 2, top + 4, R.craneDark); } // trolley
    else { // no jib above: a guy line strung between the room's top and the nearest crane apex, the lantern hangs off it
      top = Math.max(8, Math.round(g.y) - 60); play.cable(Math.round(g.x) - 70, top - 20, Math.round(g.x) + 70, top - 10, 12, R.wire);
      top = top - 15 + 12 - 4; // the cable's low point (the wire's clip sits on it)
    }
    lanternWire(play, g, Math.round(cx), top + 4);
    return { x: g.x, y: g.y };
  });

  // --- the west arrival roof and its wall ---
  tenement(play, px(1), px(15), px(31), h + 8, 341, { lit: [1], edgeL: false });
  tenement(play, 0, px(1), px(1), px(26), 342, { slab: false, edgeL: false, tone: shade(FACE, 0.8) });
  play.rect(0, px(26), 6, px(5), hex('#0a090c'));
  const cpW = lampPost(play, px(12), px(31), 30, -1);
  lights.push({ id: 'cpW', x: cpW.x, y: cpW.y, radius: 80, ...LAMP, haze: 0.5, cone: 0.3, dirX: 0, dirY: 1 });
  pottedPlant(play, px(2), px(31), 31); bucket(play, px(5), px(31), hex('#6a3a2a'));
  // a hoarding banner on the west face: a construction notice board with invented characters
  play.rect(px(15) - 30, px(38), 26, 34, hex('#5a5048')); play.rect(px(15) - 30, px(38), 26, 1, hex('#7a7068'));
  for (let k = 0; k < 3; k++) glyph(play, GLYPHS5[(k * 2) % 6], px(15) - 26 + (k % 2) * 9, px(38) + 4 + k * 9, hex('#6a2424'), -1, 220);
  for (let i = 0; i < 26; i += 2) play.px(px(15) - 30 + i, px(38) + 33, hex('#8a7428'));

  // --- the Stacks roof with the hole (exit 2 down) ---
  tenement(play, px(191), px(200), px(60), h + 8, 351, { edgeR: false });
  tenement(play, px(208), px(220), px(60), h + 8, 352, { edgeL: false });
  for (let y = px(60); y < h; y++) for (let x = px(200); x < px(208); x++) {
    const d = (y - px(60)) / (h - px(60));
    play.px(x, y, mix(hex('#050407'), hex('#3a5a34'), Math.max(0, d - 0.5) * 1.4 * (bayer(x, y) < 0.7 ? 1 : 0.6)));
    if (d > 0.55) play.aux(x, y, 0, Math.round((d - 0.55) * 240));
  }
  for (let x = px(198); x < px(210); x++) { play.px(x, px(64), shade(R.lip, 1.3)); play.px(x, px(64) + 1, hex('#2a2a30')); if (x % 2 === 0) play.px(x, px(64) + 2, hex('#1c1c22')); }
  play.wet(px(198), px(64), px(12), 1, 220, px(64));
  // a broken skylight frame leaning by the hole
  for (let k = 0; k < 16; k++) play.rect(px(208) + 2 + Math.round(k * 0.4), px(60) - 3 - k, 12, 1, k % 4 === 0 ? R.metalDark : shade(R.metal, 1.1));
  lights.push({ id: 'hole', x: px(204), y: px(66), radius: 46, r: 0.45, g: 0.85, b: 0.45, haze: 0.6 });
  fans.push(condenser(play, px(212), px(60)));
  binBag(play, px(192), px(60), 8);

  // --- the gangway tower up to the Triad Tower ---
  gangway(play, px(220), px(224), px(46), h);
  gangway(play, px(224), px(239), px(32), h);
  tenement(play, px(239), w, 0, px(27), 361, { slab: false, edgeR: false, tone: shade(FACE, 0.8) });
  litDoor(play, w - 6, px(27), 6, px(5), hex('#ff5a5a'));
  const cpE = lampPost(play, px(227), px(32), 30, 1);
  lights.push({ id: 'cpE', x: cpE.x, y: cpE.y, radius: 80, ...LAMP, haze: 0.5, cone: 0.3, dirX: 0, dirY: 1 });
  // the Triad Tower's red glow spilling in from the east exit
  lights.push({ id: 'triad', x: w + 10, y: px(28), radius: 120, r: 1.4, g: 0.2, b: 0.22, haze: 0.9 });
  dangerPlate(play, px(221), px(52));

  // live wires across the yard
  for (const run of hazardRuns(room)) if (run.horiz) wireRun(play, run.x, run.x + run.len, run.y, run.x + 3);
  for (const x of [px(20), px(90), px(160)]) dangerPlate(play, x, yardY - 14);
  for (let y = yardY + 8; y < h; y++) for (let x = px(15); x < px(191); x++) play.px(x, y, shade(R.faceDark, 0.5 + hash2(x, y) * 0.1));

  // Dec 3 detail: shipping containers and a site hut down in the yard, posters on the hoardings, junk on the roofs
  for (const [cx0, cw_, ch_, col, lvl] of [[px(18), 48, 20, hex('#3a2a2a'), 0], [px(18) + 6, 40, 20, hex('#24343e'), 1], [px(66), 48, 20, hex('#2e3a2a'), 0],
    [px(116), 48, 20, hex('#3a3024'), 0], [px(122), 40, 20, hex('#3a2a34'), 1], [px(166), 48, 20, hex('#24303a'), 0]]) {
    const cy0 = yardY - ch_ * (lvl + 1) - 2;
    corrugated(play, cx0, cy0, cw_, ch_, col);
    play.rect(cx0, cy0 + ch_ - 1, cw_, 1, shade(col, 0.5)); play.rect(cx0 + cw_ - 10, cy0 + 2, 1, ch_ - 3, shade(col, 0.5));
    play.rect(cx0 + cw_ - 6, cy0 + 6, 1, 8, shade(R.metal, 1.4)); play.rect(cx0 + cw_ - 3, cy0 + 6, 1, 8, shade(R.metal, 1.4));
    glyph(play, GLYPHS5[(cx0 >> 3) % 6], cx0 + 6, cy0 + 7, shade(hex('#c8c0b0'), 0.45), -1, 200);
  }
  corrugated(play, px(96), yardY - 22, 30, 20, hex('#3a3a44')); play.rect(px(96) + 4, yardY - 16, 8, 6, hex('#3a2a20')); play.aux(px(96) + 5, yardY - 15, 0, 60);
  posterCluster(play, px(15) - 30, px(38) + 38, 61); posterCluster(play, px(15) - 22, px(46), 62); tag(play, px(2), px(42), 24, 63);
  posterCluster(play, px(239) + 6, px(10), 64); bladeSign(play, px(239) + 14, px(14), 10, 36, 65, 'magenta');
  slatCrate(play, px(7), px(31) - 8, 12, 8, 66); slatCrate(play, px(195), px(60) - 8, 11, 8, 67); plasticCrate(play, px(215), px(60) - 7, 11, 7, hex('#244c72')); cardboard(play, px(216), px(60) - 12, 9, 5, 68);
  play.cable(px(15), px(31) + 6, px(30), px(36), 10, R.wire); play.cable(px(144), px(40), px(191), px(60) + 4, 18, R.wire);

  // front: fog in the yard, cables, a near crane hook block dangling in the foreground
  gapFog(front, px(15), px(191), yardY - 120, yardY);
  front.cable(340, 20, 600, 40, 16, R.wire); front.cable(1300, 14, 1560, 30, 12, R.wire);

  occludeTops(room, play);
  const wirePulse = [{ x: px(60), y: yardY }, { x: px(120), y: yardY }, { x: px(175), y: yardY }];
  const blinkers = [{ x: px(100) + 6, y: px(20) - 2 }, { x: px(200) + 6, y: px(30) - 2 }, apexA, apexB];
  return finish(room, { far: L.far, mid: L.mid, play, front, farP: L.farP, midP: L.midP }, lights, {
    fans, steams, blinkers, wirePulse, signs: [], hooks,
  });
}
// Crane tower: a square lattice mast in ochre steel (climbable), ladder inside.
function craneTower(L, x0, x1, top, bottom) {
  lattice(L, x0, x1, top, bottom, R.crane, { cap: false, step: 16 });
  for (let y = top + 40; y < bottom; y += 80) for (let i = 0; i < x1 - x0; i += 2) L.px(x0 + i, y, i % 4 ? R.stripeY : hex('#1a1a1a'));
}
// Jib: a one-tile truss Kit walks on: top chord with a wet lit lip, lacing, bottom chord, hazard stripes at the tip.
function jib(L, x0, x1, y) {
  for (let x = x0; x < x1; x++) {
    L.px(x, y, shade(R.lip, 1.45)); L.px(x, y + 1, shade(R.crane, 1.4));
    for (let j = 2; j < 8; j++) L.px(x, y + j, shade(R.faceDark, 0.5));
    L.px(x, y + 6, shade(R.crane, 1.1)); L.px(x, y + 7, shade(R.crane, 0.8));
    const k = (x - x0) % 12;
    if (k < 6) L.px(x, y + 2 + k, shade(R.crane, 1.2)); else L.px(x, y + 2 + (11 - k), shade(R.crane, 1.0));
    if (k === 0) L.rect(x, y + 1, 1, 7, shade(R.crane, 1.3));
  }
  for (let i = 0; i < 10; i++) for (let j = 2; j < 6; j++) L.px(x1 - 10 + i, y + j, ((i + j) >> 1) % 2 ? R.stripeY : hex('#1a1a1a'));
  // underslung truss: a lower chord 7 px below, hangers and diagonals (behind Kit, darker so it never reads as a floor)
  for (let x = x0 + 2; x < x1 - 6; x++) {
    L.px(x, y + 14, shade(R.crane, 0.75)); const k = (x - x0) % 24;
    if (k === 0) L.rect(x, y + 8, 1, 6, shade(R.crane, 0.8));
    if (k < 12) L.px(x, y + 8 + Math.round(k / 2), shade(R.crane, 0.65)); else L.px(x, y + 8 + Math.round((23 - k) / 2), shade(R.crane, 0.55));
  }
  L.wet(x0, y, x1 - x0, 1, 240, y); L.wet(x0, y + 1, x1 - x0, 1, 150, y);
  // a walkway handrail along the back (thin, behind Kit)
  for (let x = x0 + 4; x < x1 - 8; x += 16) L.rect(x, y - 9, 1, 9, shade(R.crane, 0.9), 200);
  L.rect(x0 + 4, y - 9, x1 - x0 - 12, 1, shade(R.crane, 1.2), 200); L.wet(x0 + 4, y - 9, x1 - x0 - 12, 1, 140);
}
// A-frame apex over a crane tower with tie bars to points on the jib; returns the tip light position.
function craneApex(L, x0, x1, jibY, ties, backTies) {
  const cx = Math.round((x0 + x1) / 2), top = jibY - 64;
  L.line(x0 + 2, jibY - 1, cx, top, shade(R.crane, 1.25)); L.line(x0 + 3, jibY - 1, cx + 1, top, shade(R.crane, 0.9));
  L.line(x1 - 3, jibY - 1, cx, top, shade(R.crane, 1.1)); L.line(x1 - 2, jibY - 1, cx + 1, top, shade(R.crane, 0.8));
  for (let k = 1; k < 4; k++) { const y = jibY - k * 16; const hw = Math.round((x1 - x0) / 2 * (1 - k * 16 / 64)); L.rect(cx - hw, y, hw * 2, 1, shade(R.crane, 1.1)); }
  for (const tx of ties) { L.line(cx, top + 1, tx, jibY - 1, shade(R.crane, 0.9), 220); L.line(cx + 1, top + 1, tx, jibY, R.craneDark, 200); }
  for (const tx of backTies) L.line(cx, top + 1, tx, jibY + 40, shade(R.crane, 0.9), 220);
  L.rect(cx - 2, top - 3, 5, 3, shade(R.crane, 1.3));
  return { x: cx, y: top - 5 };
}
// Operator's cab hung on the tower under the jib: steel box, lit window, floodlight under it. Returns the light.
function cab(L, x, y, dir) {
  const cw = 26, ch = 18, x0 = dir > 0 ? x : x - cw;
  L.rect(x0, y, cw, ch, shade(R.crane, 0.85)); L.rect(x0, y, cw, 1, shade(R.crane, 1.5)); L.rect(x0, y + ch - 1, cw, 1, R.craneDark);
  for (let j = 0; j < 9; j++) for (let i = 0; i < 16; i++) { const lx = x0 + (dir > 0 ? 8 : 2) + i, ly = y + 4 + j; L.px(lx, ly, shade(R.warm, 0.45 + hash2(lx, ly) * 0.12 - (i > 10 ? 0.12 : 0))); L.aux(lx, ly, 0, 55); }
  L.rect(x0 + (dir > 0 ? 8 : 2), y + 8, 16, 1, shade(R.crane, 0.7));
  L.rect(x0 + 2, y + 6, 4, 6, hex('#1a1820'));
  // the floodlight bar under the cab
  const fx = x0 + Math.floor(cw / 2);
  L.rect(fx - 6, y + ch, 13, 3, hex('#1c1a20')); L.rect(fx - 5, y + ch + 2, 11, 2, hex('#ffe8c0')); L.emit(fx - 5, y + ch + 2, 11, 2, 255);
  L.wet(x0, y, cw, 1, 200);
  return { lx: fx, ly: y + ch + 5 };
}
// Gangway stair tower: scaffold tubes, stair flights zig-zagging up the face, mesh, a lit lip on each landing.
function gangway(L, x0, x1, top, bottom) {
  for (let y = top; y < bottom; y++) for (let x = x0; x < x1; x++) {
    const mesh = ((x + y) % 4 === 0) || ((x - y + 400) % 4 === 0);
    L.px(x, y, mesh ? shade(R.metal, 0.55) : shade(R.faceDark, 0.55 + hash2(x, y) * 0.06));
  }
  for (let x = x0; x <= x1 - 2; x += Math.max(8, Math.floor((x1 - x0) / 3))) { L.rect(x, top, 2, bottom - top, shade(R.pole, 1.4)); L.rect(x, top, 1, bottom - top, shade(R.pole, 1.8)); }
  L.rect(x1 - 2, top, 2, bottom - top, shade(R.pole, 1.2));
  if (x1 - x0 > 40) for (let fy = top + 4, k = 0; fy < bottom - 10; fy += 28, k++) {
    const a = k % 2 === 0, sx0 = a ? x0 + 6 : x1 - 10, sx1 = a ? x1 - 10 : x0 + 6;
    for (let s = 0; s < 24; s += 3) { const t = s / 24, sx = Math.round(sx0 + (sx1 - sx0) * t); L.rect(sx - 3, fy + s, 7, 1, shade(R.metal, 1.35)); }
    L.line(sx0, fy - 6, sx1, fy + 18, shade(R.pole, 1.3));
    L.rect(x0 + 2, fy + 26, x1 - x0 - 4, 2, shade(R.metal, 1.2));
  }
  for (let y = top + 14; y < bottom; y += 14) L.rect(x0, y, x1 - x0, 1, shade(R.pole, 1.2));
  L.rect(x0 - 1, top, x1 - x0 + 2, 2, shade(R.metal, 1.5)); L.rect(x0 - 1, top, x1 - x0 + 2, 1, shade(R.lip, 1.5)); L.wet(x0 - 1, top, x1 - x0 + 2, 2, 235, top);
  L.wet(x0, top, 1, bottom - top, 140);
  for (let x = x0 + 2; x < x1 - 2; x += 10) { L.rect(x, top - 10, 1, 10, shade(R.pole, 1.3)); }
  L.rect(x0 + 2, top - 10, x1 - x0 - 4, 1, shade(R.pole, 1.4)); L.wet(x0 + 2, top - 10, x1 - x0 - 4, 1, 150);
}

const l3 = (n, k = 1) => ({ r: n.light[0] * k, g: n.light[1] * k, b: n.light[2] * k });

// Shared hooks: light culling, live-wire sparks, neon letter drop-outs, blinking red lights, condenser fans, steam,
// TV flicker, a chaser of bulbs on the tower sign.
function finish(room, ly, lights, life) {
  const runs = hazardRuns(room), arcs = arcColumns(room);
  arcEmitters(ly.play || room.play, arcs, room);
  const flick = life.signs.filter((s) => s.cells && s.cells.length > 1);
  Object.assign(room, {
    ...ly, ambient: [0.14, 0.125, 0.19], sky: [0.016, 0.014, 0.028], indoor: false, lights: [],
    hooks: {
      ...(room.hooks || {}),
      lights(api) {
        const t = api.game.time, cam = api.game.cam;
        const out = cullLights(lights, cam, t, 17);
        // live wires: a cold blue-white arc that pops near the camera now and then
        for (const p of life.wirePulse) {
          if (Math.abs(p.x - (cam.x + W / 2)) > W || Math.abs(p.y - (cam.y + H / 2)) > H) continue;
          const n = Math.sin(t * 23 + p.x) * Math.sin(t * 9.1 + p.x * 0.3);
          const k = n > 0.6 ? 1 : 0.05;
          out.push({ x: p.x, y: p.y, radius: 48, r: 0.5 * k, g: 0.7 * k, b: 1.4 * k, haze: 0.4, shadow: false });
        }
        // live arcs: a flickering cold blue wash on each wall (only a roll gets through)
        for (const c of arcs) {
          const mx = c.x + TILE / 2, my = (c.y0 + c.y1) / 2;
          if (Math.abs(mx - (cam.x + W / 2)) > W || Math.abs(my - (cam.y + H / 2)) > H) continue;
          const k = 0.65 + 0.35 * Math.abs(Math.sin(t * 31 + c.x)) * (hash2(Math.floor(t * 18), c.x) > 0.3 ? 1 : 0.3);
          out.push({ x: mx, y: my, radius: 56, r: 0.35 * k, g: 0.6 * k, b: 1.35 * k, haze: 0.5, shadow: false });
        }
        return out;
      },
      drawDyn(api, dyn, cam) {
        const t = api.game.time, cx = Math.round(cam.x), cy = Math.round(cam.y);
        const on = (x, y, m = 30) => x - cx > -m && x - cx < W + m && y - cy > -m && y - cy < H + m;
        // live arcs: jagged blue-white bolts flickering from emitter to emitter
        for (const c of arcs) {
          if (!on(c.x, c.y0, c.y1 - c.y0 + 30)) continue;
          const fr0 = Math.floor(t * 24);
          for (let k = 0; k < 3; k++) {
            const fr = fr0 + k * 7; let ax = c.x + 1 + Math.floor(hash2(c.x + k, fr) * (TILE - 2));
            for (let y = c.y0; y < c.y1; y++) {
              const hh = hash2(c.x + y, fr + y);
              ax += hh < 0.33 ? -1 : hh > 0.66 ? 1 : 0; ax = Math.max(c.x, Math.min(c.x + TILE - 1, ax));
              const col = hash2(ax, fr + y * 3) > 0.7 ? [255, 255, 255] : [120, 200, 255];
              dyn.px(ax - cx, y - cy, col); dyn.aux(ax - cx, y - cy, 0, 255);
              if (k === 0) { dyn.px(ax - 1 - cx, y - cy, [80, 140, 255], 90); dyn.px(ax + 1 - cx, y - cy, [80, 140, 255], 90); }
            }
          }
        }
        // live wires: crawling sparks along each run, and an arc that jumps now and then
        for (const z of runs) {
          if (!on(z.x + (z.horiz ? z.len / 2 : 0), z.y + (z.horiz ? 0 : z.len / 2), z.len / 2 + 30)) continue;
          for (let i = 0; i < z.len; i++) {
            const x = z.horiz ? z.x + i : z.x + 3 + Math.round(Math.sin((z.y + i) * 0.6)), y = z.horiz ? z.y + 2 + Math.round(Math.sin((z.x + i) * 0.7)) : z.y + i;
            const sx = x - cx, sy = y - cy;
            if (sx < 0 || sx >= W || sy < 0 || sy >= H) continue;
            const hsh = hash2(z.x + i, Math.floor(t * 20));
            if (hsh > 0.9) { dyn.px(sx, sy - (z.horiz ? 1 : 0), [190, 220, 255]); dyn.aux(sx, sy - (z.horiz ? 1 : 0), 0, 255); }
            else if (hsh > 0.82) { dyn.px(sx, sy, [120, 150, 255], 200); dyn.aux(sx, sy, 0, 160); }
          }
          // a jumping arc: a short jagged bolt above the wires
          const phase = Math.floor(t * 6 + z.x);
          if (hash2(phase, z.x) > 0.8) {
            const ax = z.horiz ? z.x + Math.floor(hash2(phase, 3) * z.len) : z.x + 3, ay = z.horiz ? z.y + 2 : z.y + Math.floor(hash2(phase, 3) * z.len);
            let qx = ax, qy = ay;
            for (let s = 0; s < 7; s++) {
              dyn.px(qx - cx, qy - cy, [230, 240, 255]); dyn.aux(qx - cx, qy - cy, 0, 255);
              if (z.horiz) { qy -= 1; qx += hash2(phase, s) < 0.5 ? -1 : 1; } else { qx -= 1; qy += hash2(phase, s) < 0.5 ? -1 : 1; }
            }
          }
        }
        // neon letters dropping out now and then
        flick.forEach((s, i) => {
          if (!on(s.x, s.y) || Math.sin(t * (1.3 + i * 0.37) + i) < 0.94) return;
          const cell = s.cells[(i + Math.floor(t * 0.3)) % s.cells.length], gc = shade(NEON[s.kind].glow, 0.9);
          for (let j = 0; j < 7; j++) for (let k = 0; k < 7; k++) if (cell.gl[j][k] === '#') { dyn.px(cell.x + k - cx, cell.y + j - cy, gc); dyn.aux(cell.x + k - cx, cell.y + j - cy, 0, 70); }
        });
        // red aviation lights blinking
        for (const b of life.blinkers) if (on(b.x, b.y) && (t * 0.9 + b.x * 0.001) % 1.6 < 0.7) {
          for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { dyn.px(b.x + i - cx, b.y + j - cy, [255, 60, 70]); dyn.aux(b.x + i - cx, b.y + j - cy, 0, 255); }
          dyn.px(b.x - 1 - cx, b.y - cy, [255, 60, 70], 90); dyn.px(b.x + 2 - cx, b.y + 1 - cy, [255, 60, 70], 90);
        }
        // condenser fans
        for (const f of life.fans) if (on(f.x, f.y)) {
          const a0 = t * 9 + f.x;
          for (let b = 0; b < 2; b++) { const a = a0 + b * Math.PI; for (let k = 1; k <= 3; k++) dyn.px(f.x + Math.cos(a) * k - cx, f.y + Math.sin(a) * k - cy, [70, 70, 78], 110); }
        }
        // steam off the vent pipes
        life.steams.forEach((p, s) => {
          if (!on(p.x, p.y)) return;
          for (let i = 0; i < 12; i++) {
            const ph = (t * 0.25 + i / 12 + s * 0.37) % 1;
            const x = p.x + Math.sin(ph * 6 + s + t) * (1 + ph * 5) + ph * 8, y = p.y - ph * 26;
            const a = Math.floor((1 - ph) * 60 * Math.min(1, ph * 6));
            dyn.px(x - cx, y - cy, [150, 150, 165], a); dyn.px(x - cx + 1, y - cy, [150, 150, 165], a * 0.6);
          }
        });
        // a TV flickering in a dark window
        for (const wv of life.tvs || []) if (on(wv.x, wv.y)) {
          const n = Math.sin(t * 13.1 + wv.x) * 0.5 + Math.sin(t * 5.3) * 0.3 + Math.sin(t * 29.7) * 0.2;
          const c = [70 + n * 30, 100 + n * 40, 160 + n * 40];
          for (let j = 1; j < 14; j++) for (let i = 0; i < 12; i++) { if (i === 6 || j === 6 || i < 2) continue; dyn.px(wv.x + i - cx, wv.y + j - cy, c, 100); dyn.aux(wv.x + i - cx, wv.y + j - cy, 0, 90 + n * 40); }
        }
        // marquee bulbs chasing round the tower sign
        const ch = life.chaser;
        if (ch && on(ch.x, ch.y, 80)) {
          const x0 = Math.round(ch.x - ch.w / 2) - 6, y0 = Math.round(ch.y - ch.h / 2) - 6, ww = ch.w + 12, hh = ch.h + 12;
          const per = 2 * (ww + hh);
          for (let p = 0; p < per; p += 4) {
            const lit = Math.floor(p / 4 + t * 8) % 3 === 0;
            const x = p < ww ? x0 + p : p < ww + hh ? x0 + ww : p < 2 * ww + hh ? x0 + ww - (p - ww - hh) : x0;
            const y = p < ww ? y0 : p < ww + hh ? y0 + (p - ww) : p < 2 * ww + hh ? y0 + hh : y0 + hh - (p - 2 * ww - hh);
            dyn.px(x - cx, y - cy, lit ? [255, 220, 150] : [90, 70, 50]); if (lit) dyn.aux(x - cx, y - cy, 0, 255);
          }
        }
      },
    },
  });
  return room;
}

// ======================================================================================================
// Stage 3 rebuild (Dec 4): painters shared by k4-k6, then one dresser per room. Every solid piece of K_PLANS is
// painted as a real thing: tenement roofs, a water tank, a billboard, fire escapes, a tower, a street arcade, a
// substation roof with live pits, machine rooms, gantries hung from an elevated line, chimney stacks, scaffolds, a
// big neon sign box, a skybridge. Amber and magenta key lights, the rest near-black, a lit wet lip on every surface.
// ======================================================================================================
const planOf = (id) => Object.fromEntries(K_PLANS[id].pieces.map((q) => [q.id, q]));

// A steel deck (gantry, scaffold deck, sign deck): grating top with a lit wet lip, a channel fascia with rivets and
// rust, a dark underside with bracing. opts.hang = y the hanger rods run up to; opts.col = fascia steel.
function deck(L, x0, x1, top, bot, seed, opts = {}) {
  const w = x1 - x0, hh = bot - top, col = opts.col || R.metal;
  for (let y = top; y < bot; y++) for (let x = x0; x < x1; x++) {
    const j = y - top, n = hash2(x, y);
    let c;
    if (j === 0) c = shade(R.lip, 1.3 + n * 0.1);
    else if (j === 1) c = x % 2 ? hex('#2c2c34') : hex('#3a3a44');
    else if (j === 2) c = x % 2 ? hex('#18171c') : hex('#24232a');
    else if (j === hh - 1) c = shade(R.metalDark, 0.7);
    else {
      const stiff = (x - x0) % 16 < 2;
      c = shade(col, (stiff ? 1.08 : 0.74) + n * 0.1 - (j / hh) * 0.22);
      if (j === 4 && (x - x0) % 8 === 4) c = shade(col, 1.55);
      if (hash2(x >> 2, (y >> 2) + seed) < 0.12) c = mix(c, C.rust, 0.55);
    }
    L.px(x, y, c);
  }
  L.rect(x0, top, 1, hh, shade(col, 1.4)); L.rect(x1 - 1, top, 1, hh, shade(col, 0.6));
  L.wet(x0, top, w, 1, 235, top); L.wet(x0, top + 1, w, 2, 150, top);
  for (let k = 0; k < w / 10; k++) streak(L, x0 + 2 + Math.floor(hash2(seed, k) * (w - 4)), bot, 3 + Math.floor(hash2(k, seed) * 12), 90, C.rust);
  // bracing under the deck
  if (opts.brace !== false) for (let x = x0 + 2; x < x1 - 10; x += 16) { L.line(x, bot, x + 8, bot + 6, shade(R.pole, 1.1)); L.line(x + 8, bot + 6, x + 16, bot, shade(R.pole, 1.1)); L.rect(x + 7, bot + 6, 3, 1, shade(R.pole, 1.3)); }
  if (opts.hang !== undefined) for (const hx of [x0 + 5, x1 - 6, ...(w > 120 ? [Math.round((x0 + x1) / 2)] : [])]) {
    L.rect(hx, opts.hang, 1, top - opts.hang, shade(R.pole, 1.45)); L.rect(hx + 1, opts.hang, 1, top - opts.hang, R.pole);
    L.rect(hx - 1, top - 6, 4, 3, shade(R.metal, 1.3)); // turnbuckle
    L.wet(hx, opts.hang, 1, top - opts.hang, 140);
  }
}
// Railing on top of a deck or bridge, behind Kit (see-through balusters).
function deckRail(L, x0, x1, base, h = 9) {
  L.rect(x0, base - h, x1 - x0, 1, shade(R.pole, 1.6)); L.rect(x0, base - Math.round(h / 2), x1 - x0, 1, shade(R.pole, 1.1));
  for (let x = x0; x < x1; x += 4) L.rect(x, base - h + 1, 1, h - 1, x % 16 === 0 ? shade(R.pole, 1.4) : R.pole, x % 16 === 0 ? 255 : 170);
  L.wet(x0, base - h, x1 - x0, 1, 170);
}
// A caged work lamp on a short arm: returns the bulb position for a light.
function cageLamp(L, x, y, dir = 1) {
  L.rect(x, y - 1, dir * 6, 1, shade(R.pole, 1.4)); if (dir < 0) L.rect(x - 6, y - 1, 6, 1, shade(R.pole, 1.4));
  const bx = x + dir * 7;
  L.rect(bx - 2, y - 2, 5, 2, shade(R.metal, 1.3));
  L.rect(bx - 1, y, 3, 2, hex('#ffd8a0')); L.emit(bx - 1, y, 3, 2, 255);
  L.px(bx - 2, y + 1, shade(R.pole, 1.2)); L.px(bx + 2, y + 1, shade(R.pole, 1.2));
  return { x: bx, y: y + 2 };
}
// Zig-zag fire-escape stairs between two landings on a wall face (x0..x1), the landings' floors at the given ys.
function escapeStairs(L, x0, x1, ys) {
  for (let k = 0; k + 1 < ys.length; k++) {
    const a = ys[k], b = ys[k + 1], l2r = k % 2 === 0;
    const sx = l2r ? x0 + 2 : x1 - 3, ex = l2r ? x1 - 3 : x0 + 2;
    L.line(sx, a, ex, b, shade(R.pole, 1.35)); L.line(sx, a + 2, ex, b + 2, R.pole);
    for (let s = 1; s < 8; s++) { const t = s / 8, x = Math.round(sx + (ex - sx) * t), y = Math.round(a + (b - a) * t); L.rect(x - 1, y, 3, 1, shade(R.metal, 1.2)); }
  }
}
// Electric pit cut into a roof: a dark shaft with stained walls, a broken skylight frame at the lip, hazard stripes.
// The live bars at the bottom are painted by wireRun (the ^ run) and sparked by finish().
function pitArt(L, x0, x1, top, depth, seed) {
  const bot = top + depth;
  for (let y = top; y < bot; y++) for (let x = x0; x < x1; x++) {
    const t = (y - top) / (bot - top), edge = Math.min(x - x0, x1 - 1 - x);
    let c = shade(hex('#16141c'), 0.7 + hash2(x, y) * 0.2 + (edge < 2 ? 0.25 : 0));
    c = mix(c, hex('#1a2a44'), t * 0.55); L.px(x, y, c); L.aux(x, y, 0, Math.round(t * t * 70));
  }
  for (let x = x0 - 3; x < x1 + 3; x++) { // yellow/black stripes on the lip, both sides
    if (x >= x0 && x < x1) continue;
    for (let j = 0; j < 3; j++) L.px(x, top + 3 + j, ((x + j) >> 1) % 2 ? hex('#8a7428') : hex('#16151a'));
  }
  // what is left of the skylight: bent mullions and a few glass teeth
  for (let x = x0 + 3; x < x1 - 2; x += 9) L.line(x, top + 1, x + 3 - (x % 3), top + 9, shade(R.metal, 1.1));
  for (let k = 0; k < 5; k++) { const gx = x0 + 2 + Math.floor(hash2(seed, k) * (x1 - x0 - 4)); L.px(gx, top + 1, hex('#6a8aa0'), 150); L.px(gx, top + 2, hex('#3a5060'), 150); }
  L.rect(x0, top, x1 - x0, 1, shade(R.metal, 0.9));
}
// A rooftop machine room (a solid box in the plan): concrete with a louvred vent, a steel door, a stencil, a lamp.
function machineRoom(L, x0, x1, top, bot, seed) {
  const w = x1 - x0, hh = bot - top;
  for (let y = top; y < bot; y++) for (let x = x0; x < x1; x++) {
    let k = 0.72 + hash2(x, y) * 0.14 + hash2(x >> 3, (y >> 3) + seed) * 0.12 - (y - top) / hh * 0.12;
    if (x - x0 < 2) k *= 1.18; if (x1 - x < 3) k *= 0.7;
    L.px(x, y, shade(hex('#3e3a44'), k));
  }
  L.rect(x0 - 1, top, w + 2, 3, shade(R.slab, 1.15)); L.rect(x0 - 1, top, w + 2, 1, shade(R.lip, 1.35)); L.wet(x0 - 1, top, w + 2, 3, 230, top);
  const lv = { x: x0 + 6, y: top + 8 }; // louvred vent
  L.rect(lv.x - 1, lv.y - 1, 20, 14, shade(R.metalDark, 0.9));
  for (let j = 0; j < 12; j += 2) { L.rect(lv.x, lv.y + j, 18, 1, shade(R.metal, 1.15)); L.rect(lv.x, lv.y + j + 1, 18, 1, hex('#121116')); }
  const dx = x1 - 18; // steel door
  L.rect(dx, bot - 24, 12, 24, shade(hex('#3a4048'), 0.85)); L.rect(dx, bot - 24, 12, 1, shade(hex('#3a4048'), 1.3)); L.rect(dx + 11, bot - 24, 1, 24, R.faceDark);
  L.px(dx + 2, bot - 12, hex('#9a9aa0')); for (let j = bot - 20; j < bot - 3; j += 5) L.rect(dx + 2, j, 8, 1, shade(hex('#3a4048'), 0.6));
  dangerPlate(L, dx - 12, bot - 22);
  glyph(L, GLYPHS5[seed % GLYPHS5.length], x0 + 30, top + 9, hex('#7a6a40'), -1, 170);
  pipes(L, x0 + 2, top, 8); stain(L, x0, w, bot);
  return cageLamp(L, dx + 6, bot - 28, -1);
}
// The wet asphalt of a street (k4): curb, gutter, lane paint, puddles; registers puddles on the room for splashes.
function street(room, L, x0, x1, top, bottom) {
  for (let y = top; y < bottom; y++) for (let x = x0; x < x1; x++) {
    const j = y - top, n = hash2(x, y);
    let c = shade(C.asphalt, 0.85 + n * 0.25);
    if (j === 0) c = shade(C.curb, 1.3); else if (j < 3) c = shade(C.curb, 0.9 + n * 0.1); else if (j === 3) c = shade(C.asphalt, 0.5);
    else if (j === 8 && (x >> 4) % 2 === 0) c = shade(hex('#8a7a40'), 0.55); // lane paint, worn
    L.px(x, y, c);
  }
  L.wet(x0, top, x1 - x0, 1, 240, top); L.wet(x0, top + 1, x1 - x0, bottom - top - 1, 120, top);
  for (const [a, b] of [[x0 + 30, x0 + 64], [x0 + 120, x0 + 150], [x1 - 70, x1 - 40]]) {
    for (let x = a; x < b; x++) { L.px(x, top, shade(C.puddle, 1.3)); L.wet(x, top, 1, 2, 255, top); }
    room.puddles.push([a, b]);
  }
}
// Shop front at street level: a shutter half up over a lit interior (a warm noodle bar or a cold kiosk).
function shopFront(L, x, y, w, h, seed, warm = true) {
  const glow = warm ? hex('#ffb070') : hex('#9ad0e0');
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const shut = j < h * 0.45, n = hash2(x + i, y + j);
    if (shut) { const rib = j % 3 === 0; L.px(x + i, y + j, shade(C.shutter, (rib ? 0.55 : 0.78) + n * 0.08)); }
    else { L.px(x + i, y + j, shade(glow, 0.3 + n * 0.1 + (j > h - 4 ? -0.12 : 0))); L.aux(x + i, y + j, 0, 120); }
  }
  // a counter and stools inside, silhouettes
  L.rect(x + 3, y + h - 7, w - 6, 2, shade(R.faceDark, 0.8));
  for (let k = x + 6; k < x + w - 6; k += 9) { L.rect(k, y + h - 5, 3, 1, R.faceDark); L.rect(k + 1, y + h - 4, 1, 4, R.faceDark); }
  L.rect(x - 1, y - 2, w + 2, 2, shade(R.metal, 1.2)); L.rect(x - 1, y + h, w + 2, 1, shade(R.lip, 1.2));
  hangulSyllable((a, b) => { L.px(a, b, shade(glow, 1.1)); L.aux(a, b, 0, 255); }, x + 4, y + Math.round(h * 0.45) + 2, 7, 7, seed);
}

// ======================================================================================================
// k4 Out of the Block (stage 3 section 1): out of a stair-head door onto the block's roof, over a deep gap to a long
// roof with a water tank, down a step under a billboard, up the tower's fire escape, down to a street arcade.
// ======================================================================================================
function dressK4(room) {
  const { w, h } = room, P = planOf('k4');
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  const L = layers(room, 401, { moon: [Math.round(w * 0.2 * 0.55), 40, 8], bands: 2, hz: 0.42 }, 407, { hz: 0.5 }, 0.2, 0.5);
  const lights = [], fans = [], steams = [], signs = [], blinkers = [];
  const bot = h + 8;

  // the deep gap after the start: set-back buildings sinking into fog, cables and a blade sign
  gapFacade(play, px(P.A.x1), px(P.B.x0), px(P.A.top) + 54, h, 411, 0.35);
  play.cable(px(P.A.x1) - 6, px(P.A.top) + 20, px(P.B.x0) + 8, px(P.B.top) + 10, 10, R.wire);
  play.cable(px(P.A.x1) - 4, px(P.A.top) + 34, px(P.B.x0) + 6, px(P.B.top) + 30, 14, R.wire);
  laundry(play, px(P.A.x1) - 2, px(P.A.top) + 44, px(P.B.x0) + 2, px(P.B.top) + 40, 8, 13);

  // --- A: the block Kit comes out of. A stair head with its door open behind him, a lamp over it.
  tenement(play, px(P.A.x0), px(P.A.x1), px(P.A.top), bot, 421, { lit: [3], edgeL: false });
  stairHead(play, 2, px(P.A.top), 34, 30, 7, true);
  litDoor(play, 8, px(P.A.top) - 22, 12, 22, hex('#ffc890'), -1);
  lights.push({ id: 'door', x: 18, y: px(P.A.top) - 10, radius: 86, ...LAMP, haze: 0.8 });
  antenna(play, px(P.A.x1) - 18, px(P.A.top), 30);
  pottedPlant(play, px(P.A.x1) - 30, px(P.A.top), 2); bucket(play, px(P.A.x1) - 14, px(P.A.top), hex('#3a5a7a'));
  bladeSign(play, px(P.A.x1) + 4, px(P.A.top) + 14, 10, 36, 12, 'magenta');
  const gapSign = { x: px(P.A.x1) + 9, y: px(P.A.top) + 32 };
  lights.push({ id: 'gap', x: gapSign.x, y: gapSign.y, radius: 96, ...l3(NEON.magenta, 0.75), haze: 0.9, flicker: 0.03 });

  // --- B: roof 1. The water tank on stilts (Kit ducks under it), condensers, laundry, junk, a lamp at the far end.
  tenement(play, px(P.B.x0), px(P.B.x1), px(P.B.top), bot, 431, { lit: [2, 7] });
  const tk = P.TK;
  for (const lx of [px(tk.x0) + 2, px(tk.x1) - 6]) { // stilts from the tank's ring beam down to the roof
    for (let y = px(tk.bot); y < px(P.B.top); y++) for (let i = 0; i < 4; i++) play.px(lx + i, y, shade(R.pole, (i === 0 ? 1.6 : i === 3 ? 0.8 : 1.15) + hash2(lx + i, y) * 0.1));
    play.wet(lx, px(tk.bot), 1, px(P.B.top - tk.bot), 160);
  }
  play.line(px(tk.x0) + 6, px(tk.bot) + 1, px(tk.x1) - 6, px(P.B.top) - 1, R.pole); play.line(px(tk.x1) - 6, px(tk.bot) + 1, px(tk.x0) + 6, px(P.B.top) - 1, R.pole);
  tankBody(play, px(tk.x0), px(tk.x1), px(tk.top), px(tk.bot));
  deckRail(play, px(tk.x0) + 1, px(tk.x1) - 1, px(tk.top), 7); // a service rail round its lid: a place to stand
  play.rect(px(tk.x0) - 3, px(tk.bot), px(tk.x1 - tk.x0) + 6, 2, shade(R.pole, 1.3));
  blinkers.push({ x: px(tk.x0) + Math.floor(px(tk.x1 - tk.x0) / 2), y: px(tk.top) - 11 });
  fans.push(condenser(play, px(P.B.x0) + 10, px(P.B.top)), condenser(play, px(P.B.x0) + 34, px(P.B.top)));
  laundry(play, px(50), px(P.B.top) - 30, px(63), px(P.B.top) - 28, 5, 17);
  play.rect(px(50), px(P.B.top) - 30, 1, 30, R.pole); play.rect(px(63), px(P.B.top) - 28, 1, 28, R.pole);
  roofJunk(play, px(56), px(P.B.top), 14); pottedPlant(play, px(29), px(P.B.top), 15); barrel(play, px(P.B.x1) - 14, px(P.B.top));
  const bLamp = lampPost(play, px(46), px(P.B.top), 36, 1);
  lights.push({ id: 'roof1', x: bLamp.x, y: bLamp.y, radius: 100, ...LAMP, haze: 0.6, cone: 0.25, dirX: 0, dirY: 1 });
  railing(play, px(P.B.x0) + 2, px(P.B.x0) + 30, px(P.B.top));
  steams.push(pipes(play, px(P.B.x1) - 26, px(P.B.top), 14));

  // --- C: roof 2, a step down, under the billboard. The billboard's deck is his floating box.
  tenement(play, px(P.C.x0), px(P.C.x1), px(P.C.top), bot, 441, { lit: [4], tiled: true });
  const bb = P.BB, bx0 = px(bb.x0), bx1 = px(bb.x1);
  for (const lx of [bx0 + 10, bx0 + 90, bx1 - 14]) { // the frame legs down to roof 2
    play.rect(lx, px(bb.bot), 3, px(P.C.top - bb.bot), shade(R.pole, 1.2)); play.rect(lx, px(bb.bot), 1, px(P.C.top - bb.bot), shade(R.pole, 1.7));
    play.line(lx + 3, px(bb.bot) + 4, lx + 22, px(P.C.top) - 2, R.pole);
  }
  // the board: steel frame, a faded painted ad (an invented drink, a pink sun), peeling paper
  const board = { x0: bx0 + 6, x1: bx1 - 6, y0: px(bb.top) - 70, y1: px(bb.top) - 10 };
  for (const lx of [board.x0 + 20, board.x1 - 24]) play.rect(lx, board.y1, 3, px(bb.top) - board.y1, shade(R.pole, 1.2));
  for (let y = board.y0; y < board.y1; y++) for (let x = board.x0; x < board.x1; x++) {
    const t = (y - board.y0) / (board.y1 - board.y0);
    let c = mix(hex('#4a3046'), hex('#26222e'), t * 0.8 + hash2(x >> 2, y >> 2) * 0.18);
    if ((x - board.x0) % 26 === 0) c = shade(c, 0.7);
    play.px(x, y, c);
  }
  for (let j = -18; j <= 18; j++) for (let i = -18; i <= 18; i++) if (i * i + j * j < 324) play.px(board.x0 + 46 + i, board.y0 + 32 + j, mix(hex('#9a4a50'), hex('#4a3046'), (i * i + j * j) / 420 + (j > 6 ? 0.25 : 0)));
  for (let i = -18; i <= 18; i += 3) play.rect(board.x0 + 46 + i, board.y0 + 40, 2, 1, hex('#4a3046')); // sunset bands
  [2, 7, 4, 9].forEach((g, k) => glyph(play, GLYPHS7[g], board.x0 + 82 + k * 10, board.y0 + 16, hex('#c8b8a0'), -1, 200));
  for (let i = 0; i < 64; i++) play.px(board.x0 + 82 + i, board.y0 + 30, hex('#8a6a50'));
  scribble(play, board.x0 + 82, board.y0 + 36, 60, 2, hex('#8a7a68'), 9, 160);
  for (let k = 0; k < 8; k++) { const qx = board.x0 + 6 + k * 23, qy = board.y0 + (k * 17) % 46; for (let j = 0; j < 7; j++) for (let i = 0; i < 6 - (j >> 1); i++) play.px(qx + i, qy + j, hex('#201c26')); }
  play.rect(board.x0 - 2, board.y0 - 2, board.x1 - board.x0 + 4, 2, shade(R.pole, 1.4)); play.rect(board.x0 - 2, board.y1, board.x1 - board.x0 + 4, 2, shade(R.pole, 1.2));
  play.wet(board.x0 - 2, board.y0 - 2, board.x1 - board.x0 + 4, 1, 200);
  deck(play, bx0, bx1, px(bb.top), px(bb.bot), 45, { brace: true });
  deckRail(play, bx0, bx1, px(bb.top), 8);
  const wl = cageLamp(play, bx0 + 130, px(bb.top) - 6, 1); // a work light on the rail, aimed up at the board
  lights.push({ id: 'board', x: wl.x, y: wl.y - 4, radius: 130, ...LAMP, haze: 0.8, cone: 0.3, dirX: -0.3, dirY: -1 });
  roofJunk(play, px(P.C.x0) + 6, px(P.C.top), 16); fans.push(condenser(play, px(100), px(P.C.top)));
  pottedPlant(play, px(92), px(P.C.top), 18); binBag(play, px(P.C.x1) - 40, px(P.C.top), 9);

  // --- T: the tower. Fire escape up its west face, an aviation mast on top, a tall magenta sign over the street.
  const tw0 = px(P.T.x0), tw1 = px(P.T.x1);
  tenement(play, tw0, tw1, px(P.T.top), bot, 451, { lit: [1, 6] });
  for (const q of [P.FE1, P.FE2]) fireEscape(play, px(q.x0), px(q.x1), px(q.row));
  escapeStairs(play, px(P.FE1.x0), px(P.FE1.x1), [px(P.C.top), px(P.FE1.row), px(P.FE2.row)]);
  play.rect(px(P.FE1.x0) + 2, px(P.FE2.row) - 12, 1, 12, shade(R.pole, 1.3));
  const feLamp = cageLamp(play, tw0, px(P.FE1.row) - 10, -1);
  lights.push({ id: 'fe', x: feLamp.x, y: feLamp.y, radius: 84, ...LAMP, haze: 0.5 });
  antenna(play, tw0 + 22, px(P.T.top), 34); dish(play, tw0 + 50, px(P.T.top) - 12, 1);
  blinkers.push({ x: tw0 + 22, y: px(P.T.top) - 35 });
  const tsign = { x: tw1 + 9, y: px(P.T.top) + 64, w: 12, h: 58, kind: 'magenta', seed: 61 };
  play.rect(tw1, tsign.y - 26, 4, 2, shade(R.metal, 1.2)); play.rect(tw1, tsign.y + 24, 4, 2, shade(R.metal, 1.2));
  neonBox(play, tsign); signs.push(tsign);
  lights.push({ id: 'tsign', x: tsign.x + 4, y: tsign.y + 10, radius: 170, ...l3(NEON.magenta), haze: 1 });

  // --- the slot between the tower and the overhang: wires and laundry across it, a low shop behind the street
  for (let k = 0; k < 4; k++) play.cable(tw1, px(18) + k * 26, px(P.O.x0), px(20) + k * 22, 6 + k * 2, R.wire);
  laundry(play, tw1 + 2, px(30), px(P.O.x0) - 2, px(29), 5, 23);
  gapFacade(play, tw1, px(P.O.x0), px(25), px(P.S.top), 455, 0.3); // set back from the street: clearly not a roof
  for (let y = px(P.S.top) - 40; y < px(P.S.top); y++) for (let x = tw1; x < px(P.O.x0); x++) play.px(x, y, shade(FACE, 0.34 + hash2(x >> 1, y) * 0.05));
  play.rect(tw1, px(P.S.top) - 41, px(P.O.x0) - tw1, 1, shade(R.faceDark, 0.7));
  shopFront(play, tw1 + 30, px(P.S.top) - 30, 50, 30, 3, true);
  lights.push({ id: 'noodle', x: tw1 + 55, y: px(P.S.top) - 10, radius: 76, r: 1.3, g: 0.75, b: 0.4, haze: 0.7 });

  // --- O: the overhang, a building on pilotis; the arcade under it with a kiosk; out at the far end
  tenement(play, px(P.O.x0), w, 0, px(P.O.bot), 461, { slab: false, edgeR: false, lit: [5, 11] });
  for (let x = px(P.O.x0); x < w; x++) { play.px(x, px(P.O.bot) - 1, shade(R.faceDark, 0.6)); play.px(x, px(P.O.bot) - 2, shade(R.slab, 1.1)); }
  for (let y = px(P.O.bot); y < px(P.S.top); y++) for (let x = px(P.O.x0); x < w; x++) play.px(x, y, shade(FACE, 0.38 + hash2(x >> 1, y) * 0.06));
  for (const xx of [px(P.O.x0), px(P.O.x0) + 82]) { play.rect(xx, px(P.O.bot), 5, px(P.S.top - P.O.bot), shade(FACE, 0.8)); play.rect(xx, px(P.O.bot), 1, px(P.S.top - P.O.bot), shade(FACE, 1.15)); }
  shopFront(play, px(P.O.x0) + 14, px(P.O.bot) + 8, 54, px(P.S.top - P.O.bot) - 8, 8, false);
  const strip = { x: px(P.O.x0) + 40, y: px(P.O.bot) + 1 };
  play.rect(strip.x - 20, strip.y, 40, 1, hex('#e8f0f0')); play.emit(strip.x - 20, strip.y, 40, 1, 255);
  lights.push({ id: 'arcade', x: strip.x, y: strip.y + 6, radius: 90, r: 0.75, g: 0.95, b: 1.05, haze: 0.6, cone: 0.5, dirX: 0, dirY: 1, flicker: 0.05 });
  play.rect(w - 12, px(P.O.bot) + 2, 12, px(P.S.top - P.O.bot) - 2, hex('#0a090c')); // the way out
  posterCluster(play, px(P.O.x0) + 96, px(P.O.bot) + 10, 64); tag(play, px(P.O.x0) + 100, px(P.S.top) - 8, 30, 65);
  bladeSign(play, px(P.O.x0) + 2, px(P.O.bot) - 50, 10, 36, 66, 'amber');

  // --- S: the street
  street(room, play, tw1, w, px(P.S.top), h);
  const sl = lampPost(play, tw1 + 18, px(P.S.top), 44, 1);
  lights.push({ id: 'street', x: sl.x, y: sl.y, radius: 104, ...LAMP, haze: 0.7, cone: 0.3, dirX: 0, dirY: 1 });
  binBag(play, px(P.O.x0) - 20, px(P.S.top), 10); bucket(play, px(P.O.x0) - 8, px(P.S.top), hex('#6a3a2a'));

  // Dec 4 detail: posters, tags, blade signs and cables between the roofs
  posterCluster(play, px(P.B.x0) + 70, px(P.B.top) + 30, 71); posterCluster(play, px(P.C.x0) + 150, px(P.C.top) + 26, 72);
  tag(play, px(P.B.x1) - 60, px(P.B.top) + 52, 26, 73); tag(play, px(P.C.x0) + 40, px(P.C.top) + 44, 22, 74);
  bladeSign(play, px(P.B.x1) - 12, px(P.B.top) + 10, 9, 27, 75); bladeSign(play, tw0 - 12, px(P.C.top) + 12, 9, 30, 76, 'teal');
  play.cable(px(P.A.x1) - 2, px(P.A.top) + 4, px(tk.x0), px(tk.top) - 4, 18, R.wire);
  play.cable(px(P.B.x1) - 10, px(P.B.top) - 24, bx0 + 4, board.y0 + 6, 12, R.wire);

  // front: fog in the gap, foreground cables, rain-dark eaves at the top of the overhang
  gapFog(front, px(P.A.x1) - 4, px(P.B.x0) + 4, h - 120, h);
  front.cable(150, 20, 420, 40, 16, R.wire); front.cable(700, 12, 980, 30, 18, R.wire); front.cable(706, 16, 980, 36, 20, R.wire);

  occludeTops(room, play);
  return finish(room, { far: L.far, mid: L.mid, play, front, farP: L.farP, midP: L.midP }, lights, {
    fans, steams, blinkers, wirePulse: [], signs, tvs: [],
  });
}

// ======================================================================================================
// k5 Electric Pits (stage 3 section 2): a substation roof with its skylights blown out over live bus bars, machine
// rooms, gantries hung from an elevated line, an old billboard deck, and the line itself out through a station portal.
// ======================================================================================================
function dressK5(room) {
  const { w, h } = room, P = planOf('k5');
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  const L = layers(room, 501, { moon: [Math.round(w * 0.2 * 0.7), 34, 7], bands: 3, hz: 0.4 }, 507, { hz: 0.46, signs: true }, 0.2, 0.5);
  const lights = [], fans = [], steams = [], signs = [], blinkers = [];
  const bot = h + 8, gy = px(P.G.top), lineY = px(P.TL.top), lineB = px(P.TL.bot);

  // the drop between the start step and the roof
  gapFacade(play, px(P.S0.x1), px(P.G.x0), px(P.S0.top) - 10, h, 511, 0.3);
  // --- S0: the low step Kit starts on, a lamp over it
  tenement(play, 0, px(P.S0.x1), px(P.S0.top), bot, 521, { edgeL: false });
  const s0 = lampPost(play, px(P.S0.x1) - 12, px(P.S0.top), 30, -1);
  lights.push({ id: 'start', x: s0.x, y: s0.y, radius: 78, ...LAMP, haze: 0.5, cone: 0.3, dirX: 0, dirY: 1 });

  // --- the elevated line's piers (set back, fogged) and the substation roof under it
  for (const [a, b] of [[92, 96], [140, 144]]) for (let y = lineB; y < gy; y++) for (let x = px(a); x < px(b); x++) {
    const t = (y - lineB) / (gy - lineB);
    play.px(x, y, mix(shade(hex('#2e2a34'), 0.8 + hash2(x, y) * 0.15 + (x === px(a) ? 0.3 : 0)), hex('#221e2a'), t * 0.6));
  }
  tenement(play, px(P.G.x0), w, gy, bot, 531, { tiled: true, lit: [3, 9], tone: shade(FACE, 0.9) });
  for (const q of [P.PIT1, P.PIT2]) {
    pitArt(play, px(q.x0), px(q.x1), px(q.top), px(q.depth), q.x0);
    dangerPlate(play, px(q.x0) - 14, gy - 12); play.rect(px(q.x0) - 10, gy - 3, 1, 3, R.pole);
    play.rect(px(q.x0) - 15, gy - 13, 11, 1, shade(R.pole, 1.3));
  }
  // live bus bars down in the pits (the ^ runs), crackling
  for (const run of hazardRuns(room)) if (run.horiz) wireRun(play, run.x, run.x + run.len, run.y, run.x);
  const wirePulse = [P.PIT1, P.PIT2].map((q) => ({ x: px(q.x0 + q.x1) / 2, y: px(q.top + q.depth) - 6 }));
  // transformers and insulators along the roof (behind, low)
  for (const x of [px(20), px(80), px(116), px(140), px(156)]) {
    play.rect(x, gy - 14, 14, 14, shade(hex('#3a3e44'), 0.9)); play.rect(x, gy - 14, 14, 1, shade(hex('#3a3e44'), 1.4));
    for (let j = gy - 12; j < gy - 2; j += 2) play.rect(x + 1, j, 12, 1, shade(hex('#3a3e44'), 0.6));
    for (const ix of [x + 2, x + 6, x + 10]) { play.rect(ix, gy - 20, 2, 6, hex('#6a6a58')); play.px(ix, gy - 21, hex('#9a9a80')); }
    play.wet(x, gy - 14, 14, 1, 160);
  }
  play.cable(px(20) + 4, gy - 20, px(44) - 6, gy - 16, 4, R.wire); play.cable(px(56) + 4, gy - 16, px(64), gy - 8, 3, R.wire);
  roofJunk(play, px(28), gy, 51); fans.push(condenser(play, px(78), gy));

  // --- B1, B2: machine rooms with lamps over their doors
  for (const [q, s] of [[P.B1, 3], [P.B2, 5]]) {
    const lamp = machineRoom(play, px(q.x0), px(q.x1), px(q.top), px(q.bot), s);
    lights.push({ id: 'mr' + s, x: lamp.x, y: lamp.y, radius: 82, ...LAMP, haze: 0.5 });
  }
  steams.push(pipes(play, px(P.B2.x0) + 2, px(P.B2.top), 10));

  // --- P1, P2: gantries hung from the line (and the bracket), a caged lamp under each lighting its pit
  for (const [q, s] of [[P.P1, 61], [P.P2, 62]]) {
    deck(play, px(q.x0), px(q.x1), px(q.top), px(q.bot), s, {});
    deckRail(play, px(q.x0), px(q.x1), px(q.top), 8);
    for (const hx of [px(q.x0) + 5, px(q.x1) - 6]) {
      const top = hx < px(P.TL.x0) ? px(P.ST.bot) : lineB;
      play.rect(hx, top, 1, px(q.top) - top, shade(R.pole, 1.45)); play.rect(hx + 1, top, 1, px(q.top) - top, R.pole);
      play.rect(hx - 1, px(q.top) - 7, 4, 3, shade(R.metal, 1.3)); play.wet(hx, top, 1, px(q.top) - top, 140);
    }
    const lb = { x: Math.round(px(q.x0 + q.x1) / 2), y: px(q.bot) + 3 };
    play.rect(lb.x, px(q.bot), 1, 3, R.pole); play.rect(lb.x - 2, lb.y, 5, 2, shade(R.metal, 1.3)); play.rect(lb.x - 1, lb.y + 2, 3, 1, hex('#ffd8a0')); play.emit(lb.x - 1, lb.y + 2, 3, 1, 255);
    lights.push({ id: 'g' + s, x: lb.x, y: lb.y + 3, radius: 92, ...LAMP, haze: 0.6, cone: 0.4, dirX: 0, dirY: 1 });
  }

  // --- HL: an old billboard's deck, its dead board above (torn, one bulb left), legs down to the roof
  const hl = P.HL, hx0 = px(hl.x0), hx1 = px(hl.x1), hy = px(hl.top);
  for (const lx of [hx0 + 8, hx1 - 12]) { play.rect(lx, px(hl.bot), 3, gy - px(hl.bot), shade(R.pole, 1.15)); play.rect(lx, px(hl.bot), 1, gy - px(hl.bot), shade(R.pole, 1.6)); }
  for (let y = px(hl.bot) + 12; y < gy - 4; y += 18) play.line(hx0 + 10, y, hx1 - 12, y + 14, R.pole);
  const bd = { x0: hx0 + 4, x1: hx1 - 4, y0: hy - 72, y1: hy - 12 };
  for (const lx of [bd.x0 + 14, bd.x1 - 18]) play.rect(lx, bd.y1, 3, hy - bd.y1, shade(R.pole, 1.2));
  for (let y = bd.y0; y < bd.y1; y++) for (let x = bd.x0; x < bd.x1; x++) {
    let c = mix(hex('#2e3a48'), hex('#1e1e28'), (y - bd.y0) / (bd.y1 - bd.y0) * 0.7 + hash2(x >> 2, y >> 2) * 0.2);
    if ((x - bd.x0) % 22 === 0) c = shade(c, 0.7);
    if (hash2(x >> 3, y >> 3) < 0.14) c = hex('#18161e'); // torn away
    play.px(x, y, c);
  }
  for (let j = 0; j < 30; j++) for (let i = 0; i < 18; i++) if (Math.abs(i - 9) < 9 - j * 0.2) play.px(bd.x0 + 16 + i, bd.y0 + 14 + j, mix(hex('#c8b090'), hex('#2e3a48'), 0.5 + j / 70)); // a faded face
  [1, 8, 3].forEach((g, k) => glyph(play, GLYPHS7[g], bd.x0 + 52 + k * 10, bd.y0 + 18, hex('#a8a090'), -1, 170));
  play.rect(bd.x0 - 2, bd.y0 - 2, bd.x1 - bd.x0 + 4, 2, shade(R.pole, 1.4)); play.wet(bd.x0 - 2, bd.y0 - 2, bd.x1 - bd.x0 + 4, 1, 200);
  deck(play, hx0, hx1, hy, px(hl.bot), 71, {}); deckRail(play, hx0, hx1, hy, 8);
  const bulb = cageLamp(play, bd.x1 - 30, bd.y0 - 6, 1);
  lights.push({ id: 'hl', x: bulb.x, y: bulb.y, radius: 96, ...LAMP, haze: 0.7, cone: 0.35, dirX: -0.2, dirY: 1, flicker: 0.06 });

  // --- ST: a sign bracket off the line's end: its arm is the step, an amber sign hangs under it and lights the way up
  const st = P.ST;
  deck(play, px(st.x0), px(st.x1), px(st.top), px(st.bot), 81, { brace: false });
  deckRail(play, px(st.x0), px(st.x1), px(st.top), 7);
  play.line(px(st.x1) - 2, px(st.bot), px(P.TL.x0), lineB - 4, shade(R.pole, 1.3)); play.line(px(st.x1) - 2, px(st.bot) + 1, px(P.TL.x0), lineB - 3, R.pole);
  const sts = { x: px(st.x0 + st.x1) / 2, y: px(st.bot) + 30, w: 12, h: 46, kind: 'amber', seed: 33 };
  play.rect(sts.x - 1, px(st.bot), 2, 4, shade(R.metal, 1.2));
  neonBox(play, sts); signs.push(sts);
  lights.push({ id: 'st', x: sts.x, y: sts.y - 6, radius: 110, ...l3(NEON.amber, 0.5), haze: 0.55 });

  // --- TL: the elevated line. Rails and sleepers on top, a concrete deck with an edge girder, catenary masts.
  const lx0 = px(P.TL.x0), lx1 = px(P.R.x0);
  for (let y = lineY; y < lineB; y++) for (let x = lx0; x < w; x++) {
    const j = y - lineY, n = hash2(x, y);
    let c;
    if (j === 0) c = shade(R.lip, 1.25 + n * 0.1);
    else if (j < 3) c = (x % 6 < 2) ? shade(R.wood, 0.9) : shade(hex('#2a2830'), 0.9 + n * 0.2); // sleepers in ballast
    else if (j < 5) c = shade(R.metalDark, 1.1);
    else if (j < 22) { c = shade(hex('#4e4a56'), 0.82 + n * 0.12 + hash2(x >> 4, 7) * 0.1 - (j - 5) * 0.012); if ((x - lx0) % 48 < 2) c = shade(c, 0.65); else if ((x - lx0) % 48 === 2) c = shade(c, 1.2); }
    else if (j < 25) c = shade(hex('#8a7428'), 0.55 + n * 0.1); // a worn safety stripe
    else c = shade(R.metal, 0.75 - (j - 25) / 20 + n * 0.08);
    play.px(x, y, c);
  }
  for (let x = lx0; x < w; x++) { play.px(x, lineY - 1, x % 3 ? shade(R.metal, 1.5) : shade(R.metal, 1.1)); } // the near rail
  play.wet(lx0, lineY - 1, w - lx0, 2, 235, lineY); play.wet(lx0, lineY + 2, w - lx0, 3, 140, lineY);
  for (let x = lx0 + 6; x < w; x += 12) { play.rect(x, lineY + 26, 2, 2, shade(R.metal, 1.4)); }
  play.rect(lx0, lineY, 2, lineB - lineY, shade(R.metal, 1.3));
  for (let k = 0; k < (w - lx0) / 14; k++) streak(play, lx0 + 4 + Math.floor(hash2(k, 5) * (w - lx0 - 8)), lineB, 4 + (k % 6) * 3, 90, C.rust);
  const wireY = lineY - 40;
  for (let x = lx0 + 40; x < lx1 - 10; x += 120) { // catenary masts
    play.rect(x, wireY - 4, 3, lineY - wireY + 4, shade(R.pole, 1.25)); play.rect(x, wireY - 4, 1, lineY - wireY + 4, shade(R.pole, 1.7));
    play.rect(x - 14, wireY, 30, 2, shade(R.pole, 1.3)); play.line(x + 2, wireY + 10, x + 14, wireY + 2, R.pole);
    for (const ix of [x - 12, x + 12]) { play.rect(ix, wireY + 2, 1, 4, hex('#6a6a58')); }
    play.wet(x, wireY - 4, 1, lineY - wireY, 150);
    if (((x - lx0 - 40) / 120) % 2 === 1) { const ll = cageLamp(play, x + 3, wireY + 14, 1); lights.push({ id: 'line' + x, x: ll.x, y: ll.y, radius: 96, ...LAMP, haze: 0.6, cone: 0.35, dirX: 0, dirY: 1 }); }
  }
  for (let x = lx0 + 70; x < lx1 - 30; x += 150) { // line plates on the girder: a number and a warning
    play.rect(x, lineY + 8, 14, 9, shade(hex('#d8d0b8'), 0.45)); play.rect(x, lineY + 8, 14, 1, shade(hex('#d8d0b8'), 0.7));
    glyph(play, GLYPHS5[(x >> 3) % GLYPHS5.length], x + 4, lineY + 10, hex('#2a2428'), -1, 230);
  }
  play.cable(lx0 + 28, wireY + 6, lx1, wireY + 6, 3, R.wire); play.cable(lx0 + 28, wireY + 10, lx1, wireY + 9, 4, hex('#1e1d24'));

  // --- R: the station block. The portal under it (the way out), a red signal, a big amber station sign.
  tenement(play, lx1, w, 0, px(P.R.bot), 541, { slab: false, edgeR: false, lit: [2] });
  tenement(play, lx1, w, lineB, gy, 542, { slab: false, edgeR: false, tone: shade(FACE, 0.8) });
  for (let y = px(P.R.bot); y < lineY; y++) for (let x = lx1; x < w; x++) { const d = (x - lx1) / (w - lx1); play.px(x, y, shade(hex('#c89060'), 0.06 + d * 0.22)); play.aux(x, y, 0, Math.round(d * 50)); }
  play.rect(lx1 - 3, px(P.R.bot) - 4, 6, lineY - px(P.R.bot) + 4, shade(FACE, 0.9)); play.rect(lx1 - 3, px(P.R.bot) - 4, 1, lineY - px(P.R.bot) + 4, shade(FACE, 1.3));
  play.rect(lx1 - 6, px(P.R.bot) - 6, w - lx1 + 6, 3, shade(R.metal, 1.3));
  lights.push({ id: 'portal', x: w - 16, y: lineY - 24, radius: 80, r: 0.85, g: 0.55, b: 0.3, haze: 0.4 });
  const sig = { x: lx1 - 14, y: lineY - 34 };
  play.rect(sig.x, sig.y + 6, 2, lineY - sig.y - 6, shade(R.pole, 1.3)); play.rect(sig.x - 3, sig.y - 2, 8, 10, hex('#16151a'));
  blinkers.push({ x: sig.x, y: sig.y + 1 });
  const stn = { x: lx1 - 30, y: px(6), w: 40, h: 14, kind: 'amber', seed: 44 };
  play.rect(stn.x + 18, stn.y - 2, lx1 - stn.x - 18, 2, shade(R.metal, 1.2));
  neonBox(play, stn); signs.push(stn);
  lights.push({ id: 'stn', x: stn.x, y: stn.y + 10, radius: 120, ...l3(NEON.amber, 0.5), haze: 0.6 });

  // detail: posters and tags on the machine rooms and the roof face, cables from the line to the roof
  posterCluster(play, px(P.B1.x0) + 4, px(P.B1.top) + 22, 91); tag(play, px(P.B2.x0) + 6, px(P.B2.bot) - 6, 22, 92);
  posterCluster(play, px(P.G.x0) + 20, gy + 20, 93); tag(play, px(110), gy + 30, 26, 94);
  for (const x of [px(70), px(118), px(156)]) play.cable(x, lineB + 2, x + 30, gy - 12, 10, R.wire);
  bladeSign(play, px(P.G.x0) + 2, gy - 50, 9, 30, 95, 'magenta');
  lights.push({ id: 'bs', x: px(P.G.x0) + 6, y: gy - 34, radius: 70, ...l3(NEON.magenta, 0.55), haze: 0.7, flicker: 0.04 });

  gapFog(front, px(P.S0.x1) - 4, px(P.G.x0) + 4, h - 60, h);
  front.cable(80, 30, 360, 50, 16, R.wire); front.cable(760, 6, 1060, 24, 18, R.wire); front.cable(766, 10, 1060, 30, 20, R.wire);

  occludeTops(room, play);
  return finish(room, { far: L.far, mid: L.mid, play, front, farP: L.farP, midP: L.midP }, lights, {
    fans, steams, blinkers, wirePulse, signs, tvs: [],
  });
}

// ======================================================================================================
// k6 The Long Way Up (stage 3 finale): chimney stacks and scaffold decks over a deep drop, up a fire escape, then
// back over a huge magenta sign box and a hanging sign to a skybridge and the door top left.
// ======================================================================================================
function dressK6(room) {
  const { w, h } = room, P = planOf('k6');
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  const L = layers(room, 601, { moon: [Math.round(w * 0.2 * 0.5), 30, 9], bands: 3, hz: 0.5, crane: true }, 607, { hz: 0.55, cranes: true }, 0.2, 0.5);
  const lights = [], fans = [], steams = [], signs = [], blinkers = [];
  const bot = h + 8;

  // the deep drops between the stacks, sinking into fog
  for (const [a, b, top, s] of [[P.S.x1, P.P1.x0, P.P1.top, 1], [P.P1.x1, P.P2.x0, P.M1.top, 2], [P.P2.x1, P.RB.x0, P.M2.top, 3]]) gapFacade(play, px(a), px(b), px(top) + 30, h, 610 + s, 0.32);
  // scaffold towers rising out of the drop under M1 and RL (behind)
  scaffold(play, px(P.M1.x0) + 12, px(P.M1.bot), h, 30, 210); scaffold(play, px(P.M1.x1) - 40, px(P.M1.bot), h, 24, 170);
  scaffold(play, px(P.RL.x0) + 10, px(P.RL.bot), h, 28, 210);

  // --- LB: the building on the left, its door at the top of the climb (the way out)
  tenement(play, 0, px(P.LB.x1), 0, px(P.LB.bot), 621, { slab: false, edgeL: false, lit: [1] });
  tenement(play, 0, px(P.LB.x1), px(P.LB2.top), bot, 622, { slab: false, edgeL: false, tone: shade(FACE, 0.85) });
  litDoor(play, 0, px(P.LB.bot), px(P.LB.x1) - 4, px(P.TLP.top - P.LB.bot), hex('#a87850'), -1);
  play.rect(px(P.LB.x1) - 4, px(P.LB.bot), 4, px(P.TLP.top - P.LB.bot), shade(FACE, 0.9));
  lights.push({ id: 'exit', x: 30, y: px(P.TLP.top) - 22, radius: 80, r: 0.9, g: 0.6, b: 0.32, haze: 0.45 });

  // --- TLP: the skybridge (concrete deck, rail, struts back to the building), a lamp halfway
  const tb = P.TLP;
  deck(play, px(tb.x0), px(tb.x1), px(tb.top), px(tb.bot), 631, { col: hex('#4a4650') });
  deckRail(play, px(P.LB.x1), px(tb.x1), px(tb.top), 10);
  for (let k = 0; k < 3; k++) play.line(px(P.LB.x1), px(tb.bot) + 20 + k * 22, px(P.LB.x1) + 60 + k * 70, px(tb.bot), shade(R.pole, 1.15));
  const tl = lampPost(play, px(26), px(tb.top), 34, 1);
  lights.push({ id: 'bridge', x: tl.x, y: tl.y, radius: 96, ...LAMP, haze: 0.6, cone: 0.3, dirX: 0, dirY: 1 });
  dangerPlate(play, px(tb.x1) - 14, px(tb.top) + 6);

  // --- S: the low step Kit starts on
  tenement(play, px(P.S.x0), px(P.S.x1), px(P.S.top), bot, 641, { lit: [1] });
  const sl = lampPost(play, px(P.S.x0) + 26, px(P.S.top), 30, 1);
  lights.push({ id: 'start', x: sl.x, y: sl.y, radius: 80, ...LAMP, haze: 0.5, cone: 0.3, dirX: 0, dirY: 1 });
  pottedPlant(play, px(P.S.x1) - 24, px(P.S.top), 4); bucket(play, px(P.S.x1) - 12, px(P.S.top), hex('#3a5a7a'));

  // --- P1, P2: the stacks (narrow towers), lamps on their roofs
  tenement(play, px(P.P1.x0), px(P.P1.x1), px(P.P1.top), bot, 651, { tiled: true, lit: [2] });
  tenement(play, px(P.P2.x0), px(P.P2.x1), px(P.P2.top), bot, 652, { lit: [3], tone: shade(FACE, 0.92) });
  for (const [q, d, s] of [[P.P1, 1, 'p1'], [P.P2, -1, 'p2']]) {
    const lp = lampPost(play, d > 0 ? px(q.x0) + 6 : px(q.x1) - 6, px(q.top), 32, d);
    lights.push({ id: s, x: lp.x, y: lp.y, radius: 88, ...LAMP, haze: 0.6, cone: 0.3, dirX: 0, dirY: 1 });
    antenna(play, px(q.x0 + q.x1) / 2, px(q.top), 24);
  }
  blinkers.push({ x: px(P.P1.x0 + P.P1.x1) / 2, y: px(P.P1.top) - 25 });
  steams.push(pipes(play, px(P.P2.x1) - 16, px(P.P2.top), 10));

  // --- M1, RL: scaffold decks (planks on steel); M2: a gantry hung from the sign box above it
  deck(play, px(P.M1.x0), px(P.M1.x1), px(P.M1.top), px(P.M1.bot), 661, { col: R.wood });
  deck(play, px(P.RL.x0), px(P.RL.x1), px(P.RL.top), px(P.RL.bot), 662, { col: R.wood });
  deck(play, px(P.M2.x0), px(P.M2.x1), px(P.M2.top), px(P.M2.bot), 663, { hang: px(P.BX.bot) });
  for (const q of [P.M1, P.RL]) deckRail(play, px(q.x0), px(q.x1), px(q.top), 8);
  const ml = cageLamp(play, px(P.M2.x1) - 2, px(P.M2.bot) + 2, 1);
  lights.push({ id: 'm2', x: ml.x, y: ml.y, radius: 84, ...LAMP, haze: 0.6 });
  const rl = cageLamp(play, px(P.RL.x0) + 4, px(P.RL.top) - 14, -1);
  lights.push({ id: 'rl', x: rl.x, y: rl.y, radius: 80, ...LAMP, haze: 0.5, flicker: 0.04 });

  // --- RB: the right building, its fire escape up the west face, a roof with a tank and a mast
  tenement(play, px(P.RB.x0), w, px(P.RB.top), bot, 671, { lit: [2, 5], edgeR: false });
  for (const q of [P.FE1, P.FE2]) fireEscape(play, px(q.x0), px(q.x1), px(q.row));
  escapeStairs(play, px(P.FE1.x0), px(P.FE1.x1), [px(P.RL.top), px(P.FE1.row), px(P.FE2.row)]);
  const fe = cageLamp(play, px(P.RB.x0), px(P.FE2.row) - 12, -1);
  lights.push({ id: 'fe', x: fe.x, y: fe.y, radius: 86, ...LAMP, haze: 0.5 });
  stairHead(play, w - 44, px(P.RB.top), 30, 24, 6, true);
  antenna(play, px(P.RB.x0) + 30, px(P.RB.top), 36); blinkers.push({ x: px(P.RB.x0) + 30, y: px(P.RB.top) - 37 });
  fans.push(condenser(play, px(P.RB.x0) + 4, px(P.RB.top)));
  const rbl = { x: w - 30, y: px(P.RB.top) - 26 };
  lights.push({ id: 'rbdoor', x: rbl.x, y: rbl.y, radius: 70, ...LAMP, haze: 0.5 });

  // --- BX: a steel service deck with a rail (the men stand on it); the huge magenta sign stands on posts above and
  // behind it, clear of their heads. FP: a hung deck with a rail, an amber sign under it.
  const bxt = px(P.BX.top), bx0 = px(P.BX.x0), bx1 = px(P.BX.x1);
  const bx = { x: Math.round((bx0 + bx1) / 2), y: bxt - 72, w: bx1 - bx0 - 40, h: 44, kind: 'magenta', seed: 77 };
  for (const sx of [bx0 + 30, bx0 + 110, bx1 - 32]) { // the sign's posts down to the deck, braced
    play.rect(sx, bx.y + bx.h / 2, 3, bxt - (bx.y + bx.h / 2), shade(R.pole, 1.2)); play.rect(sx, bx.y + bx.h / 2, 1, bxt - (bx.y + bx.h / 2), shade(R.pole, 1.7));
    play.line(sx + 3, bxt - 4, sx + 14, bx.y + bx.h / 2 + 2, R.pole);
  }
  neonBox(play, bx); signs.push(bx);
  deck(play, bx0, bx1, bxt, px(P.BX.bot), 77, { brace: true });
  deckRail(play, bx0, bx1, bxt, 9);
  for (const sx of [bx0 + 40, bx1 - 40]) play.rect(sx, px(P.BX.bot), 2, 4, shade(R.metal, 1.2));
  lights.push({ id: 'bx', x: bx.x, y: bx.y + 8, radius: 170, ...l3(NEON.magenta), haze: 1.1, flicker: 0.02 });
  lights.push({ id: 'bx2', x: bx.x - 90, y: bx.y + 8, radius: 120, ...l3(NEON.magenta, 0.6), haze: 0.8 });
  const fp = P.FP, fps = { x: px(fp.x0 + fp.x1) / 2, y: px(fp.bot) + 14, w: 70, h: 14, kind: 'amber', seed: 19 };
  deck(play, px(fp.x0), px(fp.x1), px(fp.top), px(fp.bot), 681, { brace: false, hang: 0 });
  deckRail(play, px(fp.x0), px(fp.x1), px(fp.top), 8);
  neonBox(play, fps); signs.push(fps);
  lights.push({ id: 'fp', x: fps.x, y: fps.y + 6, radius: 100, ...l3(NEON.amber, 0.5), haze: 0.55 });

  // detail: posters, tags, blade signs, cables over the drops
  posterCluster(play, px(P.P1.x0) + 10, px(P.P1.top) + 30, 691); posterCluster(play, px(P.RB.x0) + 50, px(P.RB.top) + 40, 692);
  tag(play, px(P.P2.x0) + 8, px(P.P2.top) + 60, 26, 693); tag(play, px(P.S.x0) + 10, px(P.S.top) + 30, 22, 694);
  bladeSign(play, px(P.P1.x1) + 4, px(P.P1.top) + 10, 9, 30, 695); bladeSign(play, px(P.RB.x0) - 12, px(P.RB.top) + 70, 10, 36, 696, 'magenta');
  for (const [a, b, y, s] of [[P.S.x1, P.P1.x0, P.P1.top + 4, 8], [P.P1.x1, P.P2.x0, P.P2.top + 2, 14], [P.P2.x1, P.RL.x0, P.RL.top + 6, 12]]) play.cable(px(a), px(y), px(b), px(y) + 8, s, R.wire);
  laundry(play, px(P.P1.x1), px(P.P1.top) + 26, px(P.M1.x0) + 30, px(P.M1.bot) + 20, 10, 31);

  for (const [a, b] of [[P.S.x1, P.P1.x0], [P.P1.x1, P.P2.x0], [P.P2.x1, P.RB.x0]]) gapFog(front, px(a) - 4, px(b) + 4, h - 110, h);
  front.cable(120, 26, 400, 46, 18, R.wire); front.cable(600, 8, 900, 28, 20, R.wire);

  occludeTops(room, play);
  return finish(room, { far: L.far, mid: L.mid, play, front, farP: L.farP, midP: L.midP }, lights, {
    fans, steams, blinkers, wirePulse: [], signs, tvs: [],
  });
}

export function dress(room, id) {
  if (id === 'k1') return dressK1(room);
  if (id === 'k2') return dressK2(room);
  if (id === 'k3') return dressK3(room);
  if (id === 'k4') return dressK4(room);
  if (id === 'k5') return dressK5(room);
  if (id === 'k6') return dressK6(room);
  return dressRoom(room, 'rooftop', { seed: id.charCodeAt(1) * 13 + id.charCodeAt(0) });
}

import { dressRoom } from './dress.js';
