// Rooftops (R1 + R2). Built to match refs/locked/rooftops/rooftops.png: dark tenement roofs with shacks, water tanks,
// antennas and laundry, gaps too wide to jump that fall away into fog, and neon signs on scaffolds that are the only
// strong lights and the grapple anchors. Kit comes up from the alley on the west roof and leaves through a roof vent
// at the east end into the back room.
import { TILE, W, H, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer } from '../../engine/painter.js';
import { parseTiles } from '../world.js';
import { C, neonGlyphs, acUnit, crate } from './market.js';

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

function building(L, r, seed, lit) {
  const x0 = px(r.x0), x1 = px(r.x1 + 1), top = px(r.top), rnd = rng(seed);
  const w = x1 - x0;
  // face: stained concrete with floor bands
  for (let y = top; y < RH; y++) for (let x = x0; x < x1; x++) {
    const n = hash2(x, y), band = (y - top) % 38 === 37;
    let c = shade(band ? R.faceDark : R.face, 0.82 + n * 0.22);
    if (x - x0 < 2 || x1 - x < 3) c = shade(R.faceDark, 0.8 + n * 0.2); // dark corners at the gaps
    L.px(x, y, c);
  }
  // rain streaks under the slab
  for (let k = 0; k < w / 5; k++) {
    const sx = x0 + rnd.int(2, w - 3), len = rnd.int(8, 60);
    for (let j = 0; j < len; j++) if (hash2(sx, j + seed) < 0.75) L.px(sx, top + 7 + j, shade(R.faceDark, 0.9), 150);
  }
  // windows: rows under the roof, mostly dark, the odd one lit
  let wi = 0;
  for (let fy = top + 20; fy < RH - 10; fy += 38) {
    for (let wx = x0 + 12 + (seed % 3) * 4; wx < x1 - 22; wx += 34) {
      wi++;
      const isLit = lit.includes(wi);
      L.rect(wx - 1, fy - 1, 14, 16, R.faceDark);
      for (let j = 0; j < 14; j++) for (let i = 0; i < 12; i++) {
        if (i === 6 || j === 7) { L.px(wx + i, fy + j, R.faceDark); continue; }
        if (isLit) {
          const blind = j % 3 === 0;
          L.px(wx + i, fy + j, shade(blind ? shade(R.warm, 0.55) : R.warm, 0.78 + hash2(wx + i, fy + j) * 0.3));
          L.aux(wx + i, fy + j, 0, blind ? 90 : 170);
        } else L.px(wx + i, fy + j, shade(C.windowDim, 0.75 + hash2(wx + i, fy + j) * 0.25));
      }
      L.rect(wx - 2, fy + 14, 16, 1, shade(R.slab, 0.9));
      if (rnd() < 0.18) acUnit(L, wx + 14, fy + 6);
    }
  }
  // drain pipe on one side
  const pxp = rnd() < 0.5 ? x0 + 4 : x1 - 6;
  L.rect(pxp, top + 6, 2, RH - top, shade(R.pole, 1.2));
  for (let y = top + 20; y < RH; y += 26) L.rect(pxp - 1, y, 4, 1, shade(R.pole, 1.4));
  // roof slab: wet top surface, lit lip, thick edge
  L.rect(x0, top, w, 2, R.roofTop);
  L.rect(x0, top + 2, w, 1, R.lip);
  L.noisy(x0, top + 3, w, 5, R.slab, 0.15, seed);
  L.rect(x0, top + 8, w, 1, R.faceDark);
  L.wet(x0, top, w, 8, 170, top);
  // rooftop puddle glints
  for (let k = 0; k < w / 40; k++) {
    const sx = x0 + rnd.int(4, w - 30), pw = rnd.int(8, 24);
    for (let i = 0; i < pw; i++) { L.px(sx + i, top, shade(R.roofTop, 0.55)); L.wet(sx + i, top, 1, 1, 255, top); }
  }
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
  const over = 6;
  for (let k = 0; k < 7; k++) {
    const y = top - 7 + k;
    for (let i = -over + Math.floor(k / 2); i < w + over - Math.floor(k / 2) * 0 + (k > 4 ? 0 : 0); i++) {
      const rib = ((i + 40) % 3) === 0;
      L.px(x + i, y, shade(rib ? R.metalDark : hex('#3a3440'), 0.85 + k * 0.04));
    }
  }
  L.rect(x - over, top, w + over * 2, 1, R.faceDark);
  L.wet(x - over, top - 7, w + over * 2, 1, 120);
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
  // lattice tower: two uprights, rungs, x bracing
  L.rect(x, top, 1, bottom - top, shade(R.pole, 1.35));
  L.rect(x + w, top, 1, bottom - top, shade(R.pole, 1.35));
  for (let y = top; y < bottom; y += 12) {
    L.rect(x, y, w + 1, 1, shade(R.pole, 1.25));
    for (let k = 0; k < 12 && y + k < bottom; k++) {
      L.px(x + Math.round(k / 12 * w), y + k, R.pole);
      L.px(x + w - Math.round(k / 12 * w), y + k, R.pole);
    }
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
  // box + tubes
  L.rect(x - 2, y - 2, s.w + 4, s.h + 4, hex('#141218'));
  L.rect(x - 1, y - 1, s.w + 2, 1, s.kind === 'teal' ? shade(n.tube, 0.7) : shade(n.tube, 0.8)); L.emit(x - 1, y - 1, s.w + 2, 1, 255);
  L.rect(x - 1, y + s.h, s.w + 2, 1, shade(n.tube, 0.8)); L.emit(x - 1, y + s.h, s.w + 2, 1, 255);
  L.rect(x - 1, y, 1, s.h, shade(n.tube, 0.8)); L.emit(x - 1, y, 1, s.h, 255);
  L.rect(x + s.w, y, 1, s.h, shade(n.tube, 0.8)); L.emit(x + s.w, y, 1, s.h, 255);
  neonGlyphs(L, x, y, s.w, s.h, s.seed, n.tube, n.glow);
  // hanging cable off the bottom
  L.cable(x + 2, y + s.h + 2, x - 18, y + s.h + 40, 4, R.wire);
}

function laundry(L, x0, y0, x1, y1, sag, seed, opts = {}) {
  L.cable(x0, y0, x1, y1, sag, R.wire);
  const r = rng(seed);
  for (let x = x0 + 6; x < x1 - 8;) {
    const t = (x - x0) / (x1 - x0), y = Math.round(y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag) + 1;
    const kind = r.int(0, 2), c = r.pick(R.cloth);
    if (kind === 0) { // shirt
      const w = 9;
      for (let j = 0; j < 12; j++) for (let i = 0; i < w; i++) {
        if (j < 3 || (i > 1 && i < w - 2)) L.px(x + i, y + j, shade(c, 0.8 + hash2(x + i, y + j) * 0.25 - (i > w / 2 ? 0.1 : 0)));
      }
      x += w + r.int(3, 6);
    } else if (kind === 1) { // trousers
      for (let j = 0; j < 16; j++) for (let i = 0; i < 7; i++) if (j < 5 || i !== 3) L.px(x + i, y + j, shade(c, 0.75 + hash2(x + i, y + j) * 0.2));
      x += 7 + r.int(3, 6);
    } else { // towel
      const w = r.int(8, 12), h = r.int(10, 15);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) L.px(x + i, y + j, shade(c, 0.7 + (j % 4 === 0 ? 0.1 : 0) + hash2(x + i, y + j) * 0.2));
      x += w + r.int(2, 5);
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
  for (let y = base - 12; y < base; y++) for (let i = 0; i < 9; i++) {
    const c = (y - base + 12) % 5 === 1 ? R.tankBand : R.rust;
    L.px(x + i, y, shade(c, 0.7 + Math.min(i, 8 - i) * 0.07));
  }
}

function pipes(L, x, base, h) {
  L.rect(x, base - h, 3, h, shade(R.metal, 1.1));
  L.rect(x - 1, base - h - 2, 5, 2, shade(R.metal, 1.3));
  L.rect(x + 7, base - h + 6, 2, h - 6, R.metal);
  L.rect(x + 3, base - h + 8, 4, 2, R.metal);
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

// ---------- background layers ----------

// Aerial perspective, as in the ref: the rain-hazed sky behind the city is lighter than the roofs in front of it, so
// near roofs read as dark silhouettes against it and the gaps fall away into pale fog. Far pixels are emissive (alpha
// 250, drawn at 0.3x before the ACES tonemap), so the stored colors are the ref's on-screen values run back through
// the tonemap and divided by 0.3. Comments give the on-screen target, sampled from refs/locked/rooftops.
const HAZE = {
  top: hex('#1a1924'),    // ~ (14,13,22) on screen
  band: hex('#322c3c'),   // ~ (37,31,45): the lit rain haze behind the towers
  fog: hex('#37323f'),    // ~ (42,38,50): the fog drop
  tower: hex('#25232d'),  // ~ (23,22,31): distant towers, a step darker than the haze
};
function hazeAt(y, h) {
  const t = y / h;
  if (t < 0.55) return mix(HAZE.top, HAZE.band, Math.pow(t / 0.55, 1.4));
  return mix(HAZE.band, HAZE.fog, Math.min(1, (t - 0.55) / 0.35));
}

function farLayer(w, h) {
  const L = createLayer(w, h);
  const r = rng(13);
  // sky: dark at the top, hazy toward the horizon (dithered in steps, not a smooth ramp)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const yq = Math.floor(y / 6) * 6 + (bayer(x, y) < (y % 6) / 6 ? 6 : 0);
    L.set(x, y, hazeAt(yq, h), 250);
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
      const f = Math.min(1, fogT * 1.1 + (bayer(x + i, y) - 0.5) * 0.25);
      L.set(x + i, y, mix(shade(c, k), hazeAt(y, h), Math.max(0, f)), 250);
    }
    if (r() < 0.5) { const bx = x + r.int(3, bw - 10); for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) L.set(bx + i, top - 6 + j, c, 250); }
    for (let wy = top + 8; wy < Math.min(h - 40, top + 120); wy += 9) for (let wx = x + 4; wx < x + bw - 4; wx += 6)
      if (r() < 0.01) { L.set(wx, wy, hex('#d09050'), 250); L.set(wx + 1, wy, hex('#d09050'), 250); L.set(wx, wy + 1, hex('#a07040'), 250); L.set(wx + 1, wy + 1, hex('#a07040'), 250); }
    if (r() < 0.25) { for (let j = 0; j < 10; j++) L.set(x + Math.floor(bw / 2), top - 16 + j, c, 250); L.set(x + Math.floor(bw / 2), top - 17, hex('#ff3040'), 250); }
    x += bw + r.int(2, 14);
  }
  return L;
}

// Mid buildings: between the far towers and the near roofs in value (emissive, drawn at 0.55x; stored values are
// worked back through the tonemap like HAZE), sinking into the fog lower down. Window glass is the one non-emissive part: dark in the rain, it catches a
// sign's color when one hangs nearby, so the signs still read as lighting the city behind them.
const MIDC = { body: hex('#121219'), fog: hex('#1d1a24'), glass: hex('#2e2a3a') };
function midLayer(w, h) {
  const L = createLayer(w, h);
  const r = rng(17);
  const E = (x, y, c) => L.set(x, y, c, 250);
  let x = 0;
  while (x < w) {
    const bw = r.int(60, 120), top = r.int(70, 170);
    if (r() < 0.2) { x += r.int(20, 50); continue; }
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
      if (fogAt(wy) > 0.5) continue;
      // sparse, low-contrast windows: at this distance the rain hides most of them (the ref shows silhouettes)
      for (let wx = x + 6; wx < x + bw - 10; wx += 13) {
        const lit = r() < 0.012, show = lit || r() < 0.35;
        if (!show) continue;
        for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) {
          if (lit) E(wx + i, wy + j, shade(hex('#d89a58'), 0.6 + hash2(wx + i, wy + j) * 0.25));
          else if (j === 0) body(wx + i, wy + j, 0.8);
          else L.px(wx + i, wy + j, shade(MIDC.glass, 0.8 + hash2(wx + i, wy + j) * 0.3));
        }
      }
    }
    for (let y = top; y < h; y++) { body(x, y, 1.3); body(x + bw - 1, y, 0.7); }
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
    }
    x += bw + r.int(0, 20);
  }
  return L;
}

// ---------- room ----------

export function buildRoofs() {
  const rows = tileRows();
  const { tiles } = parseTiles(rows);
  const play = createLayer(RW, RH), front = createLayer(RW, RH);
  const midP = 0.55, farP = 0.2;
  const far = farLayer(Math.ceil(W + (RW - W) * farP) + 2, Math.ceil(H + (RH - H) * farP) + 4);
  const mid = midLayer(Math.ceil(W + (RW - W) * midP) + 2, Math.ceil(H + (RH - H) * midP) + 4);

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
  // B1: chain-link fence, big shack with a lit window and door, water tank on the shack, antenna
  fence(play, 2, 150, b1, 18);
  shack(play, 40, 112, b1, 56, { window: 18, lit: true, door: 64 });
  waterTank(play, 96, b1 - 63, 34, 30, 22);
  antenna(play, 196, b1, 54);
  barrel(play, 170, b1); barrel(play, 182, b1);
  pipes(play, 250, b1, 16);
  acUnit(play, 280, b1 - 10);
  // B2: laundry line between poles, vent pipes, AC unit, water tank at the east end
  play.rect(476, b2 - 40, 2, 40, R.pole); play.rect(676, b2 - 40, 2, 40, R.pole);
  laundry(play, 477, b2 - 40, 677, b2 - 38, 6, 21);
  pipes(play, 520, b2, 14);
  waterTank(play, 712, b2, 26, 22, 18);
  barrel(play, 448, b2);
  // B3: shack with a dark window, antenna, low fence, AC
  shack(play, 960, 80, b3, b3 - px(PERCH[2].row) - 7, { window: 54, lit: false, door: 14 });
  crate(play, px(PERCH[0].x0), px(PERCH[0].row), 16, b3 - px(PERCH[0].row));
  crate(play, px(PERCH[1].x0), px(PERCH[1].row), 16, b3 - px(PERCH[1].row));
  play.wet(px(PERCH[0].x0), px(PERCH[0].row), 32, 1, 120);
  antenna(play, 1010, px(PERCH[2].row), 26);
  fence(play, 1050, 1120, b3, 14);
  acUnit(play, 1074, b3 - 10);
  barrel(play, 912, b3);
  // B4: water tank, pipes
  waterTank(play, 1300, b4, 30, 26, 24);
  pipes(play, 1250, b4, 18);
  antenna(play, 1380, b4, 40);
  // B5: small shack, the vent
  shack(play, 1628, 40, b5, 34, { window: 12, lit: false });
  barrel(play, 1736, b5);

  // building faces and roof slabs (drawn last so they sit in front of scaffolds that rise from the fog)
  const lit = [[3], [5], [2], [], [1]];
  ROOFS.forEach((r, i) => building(play, r, 11 + i * 7, lit[i]));
  ventHatch(play);

  // front layer: bedsheets on B2 (hiding spot) and fog low in the gaps
  sheets(front, 600, 630, b2 - 36, b2);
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
      { kind: 'lookout', x: 1000, y: b3, patrol: [870, 1060], face: -1, loot: 30, roof: roofRange(2) },
    ],
    pickups: [{ kind: 'hook', x: 150, y: b1 }],
    exits: [{ x0: px(VENT.x0), x1: px(VENT.x1 + 1), y0: b5 + 14, y1: b5 + VENT.depth * TILE, to: 'backroom', entry: 'vent' }],
    splashLines: ROOFS.map((r) => [px(r.x0), px(r.x1 + 1), px(r.top)]).concat([[34, 158, b1 - 63], [690, 726, b2 - 47], [954, 1046, px(PERCH[2].row)]]),
    drips: [[px(41) - 2, px(41), b1 + 8, RH], [px(54), px(54) + 2, b2 + 8, RH], [px(93) - 2, px(93), b2 + 8, RH],
      [px(107), px(107) + 2, b3 + 8, RH], [px(141) - 2, px(141), b3 + 8, RH], [px(176) - 2, px(176), b4 + 8, RH],
      [34, 158, b1 - 49, b1]],
    hooks: {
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
          hinted = true; api.say('CLICK AND HOLD ON A SIGN TO SWING. LET GO TO FLY. F WORKS TOO.', 5);
        }
        if (!perchHint && p.grounded && p.x > 860 && p.x < 925 && p.y > roofY(2) - 2 && g.msgT < 0.5) {
          perchHint = true; api.say('HIS LIGHT NEVER LOOKS UP. CLIMB THE CRATES.', 4);
        }
        if (!chainHint && p.abilities.grapple && p.x > 1330 && p.x < px(176) && g.msgT < 0.5) {
          chainHint = true; api.say('LET GO, THEN GRAB THE NEXT SIGN IN THE AIR', 4);
        }
      },
    },
  };
}
