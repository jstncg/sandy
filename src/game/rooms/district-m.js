// Gom Market district art (m1 Gom Market Gate, m2 Night Stalls, m3 Gutter Run). Owned by the Gom Market builder
// (docs/DISTRICT-BUILD.md). Collision comes from docs/blockouts/m*.txt and is never changed here: this file only
// paints what each tile already is (street, building mass, fire escape, awning, drain) and adds lights and life.
// Look: the approved market detail pass. 1 to 3 key lights per screen, everything else falls to near-black, every
// walkable surface has a lit wet lip, dense small readable things on every wall.
import { TILE, W, H, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer } from '../../engine/painter.js';
import {
  C, sign, hanziBoard, hangulSyllable, hanzi, scribble, wallBrick, wallPlaster, wallTile, streak, window_, fireEscape,
  laundry, acBox, drainPipe, meterBox, poster, stool, slatCrate, plasticCrate, binBag, bucket, gasCan, plant, styroBox,
  cardboard, wheelieBin, scooter, bicycle, bottleCrate, shutterFront, awning, stall, tarp, streetlight, waterTank,
  marketMid, marketFar,
} from './market.js';

const GY0 = 224; // the market painters draw street props against this ground line; we paint them on a strip and shift
// Detail palette (same values as market.js, which keeps its own private copy).
const D = {
  mortar: hex('#3d3a42'), brickA: hex('#3c2d31'), brickB: hex('#33292f'), plaster: hex('#3e3c44'), stain: hex('#141218'),
  frame: hex('#1a181e'), sill: hex('#56535c'), glass: hex('#151820'), metal: hex('#5c5e66'), metalDark: hex('#303238'),
  paper: hex('#9c9282'), paperDim: hex('#6c6558'), posterRed: hex('#7a3434'), posterBlue: hex('#34506e'),
  crateBlue: hex('#244c72'), crateRed: hex('#6e2a2c'), crateGreen: hex('#2c5a40'), copper: hex('#6a4a34'),
  boardRed: hex('#4a2226'), boardBlue: hex('#1e2c42'), boardGreen: hex('#1e3a30'), ink: hex('#d8ccb0'), deadTube: hex('#6a4a62'),
  concrete: hex('#34343c'), concreteHi: hex('#4c4c56'), slime: hex('#2a3a2c'), slimeHi: hex('#3e5a3a'), sewage: hex('#1a2420'),
  rebar: hex('#5a3a2a'), hazard: hex('#8a7a30'),
};
const DOOR_COL = { dash: [255, 90, 200], climb: [90, 230, 210], grapple: [255, 200, 90] };

// ---------------------------------------------------------------------------------------------------------------
// Shared helpers

// A strip layer for the street painters (which draw against y = 224), blitted onto the room at its own ground line.
function strip(w) { return createLayer(w, GY0 + 48); }
function blit(dst, src, dy) {
  const sw = src.w, A = src.albedo, X = src.auxBuf, DX = dst.auxBuf;
  for (let y = 0; y < src.h; y++) {
    const ty = y + dy; if (ty < 0 || ty >= dst.h) continue;
    for (let x = 0; x < sw && x < dst.w; x++) {
      const i = (y * sw + x) * 4, a = A[i + 3];
      if (a) dst.px(x, ty, [A[i], A[i + 1], A[i + 2]], a);
      const k = (ty * dst.w + x) * 4;
      if (X[i] > DX[k]) DX[k] = X[i];
      if (X[i + 1] > DX[k + 1]) { DX[k + 1] = X[i + 1]; DX[k + 2] = X[i + 2]; }
      if (X[i + 3]) DX[k + 3] = X[i + 3];
    }
  }
}

function grime(x, y, s = 23) {
  const gx = x / 16, gy = y / 16, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  const a = hash2(x0 + s, y0), b = hash2(x0 + 1 + s, y0), c = hash2(x0 + s, y0 + 1), d = hash2(x0 + 1 + s, y0 + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

// Parallax: the market's far sky and mid towers, with fog bands that get paler with depth.
function parallax(room, farP, midP, opts = {}) {
  const { w, h } = room;
  const fw = Math.ceil(W + (w - W) * farP) + 2, fh = Math.ceil(H + (h - H) * farP) + 4;
  const mw = Math.ceil(W + (w - W) * midP) + 2, mh = Math.ceil(H + (h - H) * midP) + 4;
  const far = marketFar(fw, fh), mid = marketMid(mw, mh);
  // far: the lower half of the distant towers sinks into lit haze (emissive, pale lavender)
  const haze = opts.haze || hex('#6a4e78');
  for (let y = 0; y < fh; y++) {
    const t = Math.max(0, Math.min(1, (y - fh * (opts.fogAt ?? 0.45)) / (fh * 0.5)));
    if (t <= 0) continue;
    for (let x = 0; x < fw; x++) {
      const i = (y * fw + x) * 4;
      if (far.albedo[i + 3] !== 255) continue;
      const f = t * (0.55 + 0.45 * bayer(x, y)) * (0.8 + 0.2 * Math.sin(x * 0.02 + y * 0.05));
      far.set(x, y, mix(shade([far.albedo[i], far.albedo[i + 1], far.albedo[i + 2]], 2.4), haze, Math.min(0.85, f)), 250);
    }
  }
  // mid: a dithered fog band at the foot of the towers (dark, lit only by ambient: depth without brightness)
  const fogY = Math.floor(mh * (opts.midFogAt ?? 0.62));
  for (let y = fogY; y < mh; y++) {
    const t = Math.min(1, (y - fogY) / (mh * 0.3));
    for (let x = 0; x < mw; x++) {
      const i = (y * mw + x) * 4;
      if (mid.albedo[i + 3] !== 255) continue;
      if (t * 0.7 > bayer(x, y)) mid.px(x, y, hex('#3a3448'), 120);
    }
  }
  return { far, mid, farP, midP };
}

// Solid tiles. matAt(tx, ty) -> material name; painters below. Every solid occludes; walkable tops get a lit wet lip.
function paintSolids(room, L, matAt) {
  const { tw, th, tiles } = room;
  const T = (x, y) => (x < 0 || y < 0 || x >= tw || y >= th) ? 1 : tiles[y * tw + x];
  const isDoor = new Set((room.doors || []).flatMap((d) => d.cells.map(([x, y]) => x + ',' + y)));
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    if (T(tx, ty) !== 1 || isDoor.has(tx + ',' + ty)) continue;
    const m = matAt(tx, ty);
    const x0 = tx * TILE, y0 = ty * TILE;
    // distance in tiles to open air (for falloff into the mass)
    let depth = 4;
    for (let k = 1; k < 4; k++) if (!T(tx, ty - k) || !T(tx, ty + k) || !T(tx - k, ty) || !T(tx + k, ty)) { depth = k; break; }
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const px = x0 + i, py = y0 + j;
      L.px(px, py, MAT[m] ? MAT[m](px, py, depth) : MAT.void(px, py, depth));
    }
    L.occlude(x0, y0, TILE, TILE);
  }
  // lips and rims, after the fill so they sit on top
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    if (T(tx, ty) !== 1 || isDoor.has(tx + ',' + ty)) continue;
    const m = matAt(tx, ty), x0 = tx * TILE, y0 = ty * TILE;
    if (m === 'void' || m === 'sky') continue;
    if (!T(tx, ty - 1) && m !== 'street') {
      const lip = LIP[m] || hex('#6a6672');
      L.rect(x0, y0, TILE, 1, shade(lip, 1.25)); L.rect(x0, y0 + 1, TILE, 1, shade(lip, 0.75)); L.rect(x0, y0 + 2, TILE, 1, shade(lip, 0.45));
      L.wet(x0, y0, TILE, 2, 110);
    }
    if (!T(tx, ty + 1) && m !== 'street') L.rect(x0, y0 + TILE - 1, TILE, 1, shade(LIP[m] || D.frame, 0.35));
    if (!T(tx - 1, ty)) { L.rect(x0, y0, 1, TILE, shade(LIP[m] || D.sill, 0.85)); L.rect(x0 + 1, y0, 1, TILE, shade(LIP[m] || D.sill, 0.5)); }
    if (!T(tx + 1, ty)) { L.rect(x0 + TILE - 1, y0, 1, TILE, shade(LIP[m] || D.sill, 0.6)); }
  }
}
const LIP = { street: hex('#5a5a64'), brick: hex('#6a5a5e'), plaster: hex('#66646e'), tile: hex('#6a6670'), concrete: hex('#5e5e68'), vault: hex('#4e4c56'), pipe: hex('#5a5e62') };
const brickC = (px, py, s) => {
  const row = py >> 2, off = (row & 1) * 4;
  const g = 0.82 + grime(px, py, s) * 0.26;
  if ((py & 3) === 3 || ((px + off) & 7) === 7) return shade(D.mortar, g * 0.9);
  const b = hash2(((px + off) >> 3) + s * 17, row);
  return shade(b < 0.35 ? D.brickA : b < 0.7 ? D.brickB : hex('#2b2630'), g * (0.9 + hash2(px, py) * 0.14) * ((py & 3) === 0 ? 1.08 : 1));
};
const MAT = {
  void: () => hex('#08070b'),
  street: (px, py, d) => shade(C.asphalt, 0.6 + hash2(px, py) * 0.15 - d * 0.04),
  brick: (px, py, d) => shade(brickC(px, py, 5), 1.12 - d * 0.12),
  plaster: (px, py, d) => shade(D.plaster, (0.82 + grime(px, py, 9) * 0.3) * (0.92 + hash2(px, py) * 0.12) * (1.1 - d * 0.12)),
  tile: (px, py, d) => ((px & 3) === 3 || py % 3 === 2) ? shade(hex('#2c2a32'), 1.1 - d * 0.1) : shade(hash2(px >> 2, (py / 3) | 0) < 0.5 ? hex('#4a464c') : hex('#3c3a42'), (0.82 + grime(px, py, 3) * 0.26) * (1.1 - d * 0.12)),
  concrete: (px, py, d) => {
    let c = shade(D.concrete, (0.8 + grime(px, py, 31) * 0.35) * (0.9 + hash2(px, py) * 0.14));
    if ((py % 24) === 0) c = shade(c, 0.7); // pour lines
    if (((px + (py / 24 | 0) * 13) % 40) === 0) c = shade(c, 0.75);
    return shade(c, 1.12 - d * 0.14);
  },
  vault: (px, py, d) => shade(brickC(px, py, 13), 0.95 - d * 0.14),
  pipe: (px, py, d) => shade(hex('#3c4044'), 0.85 + hash2(px, py) * 0.12 - d * 0.05),
};

// Back facade: buildings with brick/tile/plaster, floor slabs, windows (a few lit), AC boxes, downpipes, rooflines with
// tanks and antennas. Drawn on the play layer behind everything (unoccluded = soft back-wall light).
function facades(L, blds, gy, opts = {}) {
  const out = { acs: [], beacons: [], tv: null }, wins = [];
  const floors = []; for (let fy = gy - 92; fy > 4; fy -= 34) floors.push(fy);
  for (const b of blds) {
    const y0 = b.roof;
    if (b.kind === 'brick') wallBrick(L, b.x0, b.x1, y0, gy, b.x0 + 1);
    else if (b.kind === 'tile') wallTile(L, b.x0, b.x1, y0, gy, b.x0 + 1);
    else wallPlaster(L, b.x0, b.x1, y0, gy, b.x0 + 1);
    L.rect(b.x0, y0, 1, gy - y0, D.stain); L.rect(b.x0 + 1, y0, 1, gy - y0, shade(D.plaster, 1.1));
    for (const fy of floors) {
      const sy = fy - 6; if (sy < y0 + 6) continue;
      L.rect(b.x0 + 1, sy, b.x1 - b.x0 - 1, 1, shade(C.concrete, 1.15));
      L.rect(b.x0 + 1, sy + 1, b.x1 - b.x0 - 1, 2, shade(C.concrete, 0.8));
      L.rect(b.x0 + 1, sy + 3, b.x1 - b.x0 - 1, 1, shade(D.stain, 1.2), 160);
      for (let x = b.x0 + 4; x < b.x1; x += 7 + Math.floor(hash2(x, sy) * 9)) streak(L, x, sy + 4, 4 + Math.floor(hash2(x, sy + 1) * 12), 70);
    }
    // roofline
    const ry = y0;
    L.rect(b.x0, ry, b.x1 - b.x0, 4, shade(C.concrete, 0.9)); L.rect(b.x0, ry, b.x1 - b.x0, 1, shade(C.concrete, 1.3));
    for (let x = b.x0; x < b.x1; x += 4) L.px(x, ry + 3, D.stain);
    if (!b.bare) {
      for (let x = b.x0 + 2; x < b.x1 - 2; x += 5) L.rect(x, ry - 5, 1, 5, C.pole);
      L.rect(b.x0 + 2, ry - 6, b.x1 - b.x0 - 4, 1, shade(C.pole, 1.3));
      if (b.x1 - b.x0 > 60) waterTank(L, b.x0 + 10 + Math.floor(hash2(b.x0, 1) * 20), ry, 18, 13);
      const ax = b.x1 - 20 - Math.floor(hash2(b.x0, 2) * 20);
      L.rect(ax, ry - 34, 1, 34, shade(C.pole, 1.2)); for (let j = ry - 32; j < ry - 8; j += 6) L.rect(ax - 3, j, 7, 1, shade(C.pole, 1.2));
      L.line(ax, ry - 34, ax - 14, ry - 1, hex('#202024')); L.line(ax, ry - 34, ax + 12, ry - 1, hex('#202024'));
      out.beacons.push([ax, ry - 35]);
      if (b.x1 - b.x0 > 90) {
        L.rect(b.x0 + 46, ry - 11, 14, 11, shade(C.concrete, 0.7)); L.rect(b.x0 + 45, ry - 12, 16, 1, shade(D.metal, 0.8)); L.rect(b.x0 + 50, ry - 8, 4, 8, D.frame);
        const dx = b.x0 + 70; for (let k = 0; k < 7; k++) L.px(dx + k, ry - 4 - Math.round(Math.abs(k - 3) * 0.7), hex('#6a6a70')); L.rect(dx + 3, ry - 3, 1, 3, C.pole);
      }
    }
    let wi = 0;
    for (const fy of floors) {
      if (fy < y0 + 10) continue;
      const step = b.kind === 'tile' ? 24 : 30;
      for (let wx = b.x0 + 12; wx < b.x1 - 16; wx += step) {
        wi++;
        if ((opts.noWin || []).some(([a, c, bb, d]) => wx + 11 > a && wx - 1 < bb && fy + 13 > c && fy - 1 < d)) continue;
        wins.push({ x: wx, y: fy, seed: b.x0 * 7 + wi });
      }
    }
    drainPipe(L, b.x1 - 5, y0 + 2, gy);
  }
  const nearest = ([px, py]) => wins.reduce((best, w) => (Math.hypot(w.x - px, w.y - py) < Math.hypot(best.x - px, best.y - py) ? w : best), wins[0]);
  for (const p of opts.lit || []) if (wins.length) nearest(p).lit = true;
  if (opts.tv && wins.length) nearest(opts.tv).tv = true;
  for (const w of wins) {
    window_(L, w.x, w.y, !!w.lit, w.seed);
    if (w.tv) {
      L.rect(w.x, w.y, 10, 12, shade(D.glass, 0.7)); L.rect(w.x + 5, w.y, 1, 12, D.frame);
      L.rect(w.x + 1, w.y + 8, 8, 4, hex('#1e1a20')); L.rect(w.x + 3, w.y + 6, 2, 2, hex('#141216'));
      out.tv = { x: w.x, y: w.y };
    }
    if (!w.lit && !w.tv && hash2(w.x, w.y) < 0.22) { const hh = hash2(w.y, w.x); out.acs.push(acBox(L, w.x + (hh < 0.5 ? 12 : -18), w.y + (hh < 0.3 ? 15 : 2), w.seed, hh < 0.12 ? false : true)); }
  }
  out.acs = out.acs.filter((a, i) => i % 3 === 0); // animate a few fans only
  return out;
}

// Building mass in the play plane (solid tiles): its face gets windows, slabs, AC units and a parapet with a lit lip.
function blockFace(L, x0, y0, x1, y1, seed, opts = {}) {
  const r = rng(seed);
  for (let fy = y0 + 18; fy < y1 - 14; fy += 30) {
    L.rect(x0 + 2, fy - 5, x1 - x0 - 4, 1, shade(C.concrete, 1.2)); L.rect(x0 + 2, fy - 4, x1 - x0 - 4, 1, shade(C.concrete, 0.7));
    for (let wx = x0 + 6 + (opts.off || 0); wx < x1 - 14; wx += opts.step || 22) {
      if (opts.skip && opts.skip(wx, fy)) continue;
      window_(L, wx, fy, opts.lit && opts.lit.some(([a, b]) => Math.abs(a - wx) < 12 && Math.abs(b - fy) < 16), seed + wx + fy);
      if (r() < 0.25) acBox(L, wx + (r() < 0.5 ? 11 : -17), fy + 14, r.int(1, 99), true);
    }
  }
  if (opts.pipe !== false) drainPipe(L, x1 - 6, y0 + 3, y1, hex('#44484a'));
}


// A vertical fluorescent tube in a conduit cage on a wall: lights a shaft without looking like a sign or a hook point.
function wallTube(L, x, y0, y1, col) {
  L.rect(x - 2, y0 - 3, 5, y1 - y0 + 6, hex('#141418'));
  for (let y = y0; y < y1; y++) { L.px(x, y, col); L.emit(x, y, 1, 1, (y - y0) % 23 === 11 ? 120 : 255); L.px(x - 1, y, shade(col, 0.45)); L.emit(x - 1, y, 1, 1, 90); }
  for (let y = y0 - 2; y < y1 + 2; y += 6) { L.px(x - 2, y, D.metal); L.px(x + 2, y, D.metal); }
  L.rect(x - 2, y0 - 4, 5, 2, D.metalDark); L.rect(x - 2, y1 + 2, 5, 2, D.metalDark);
  L.line(x, y1 + 4, x + 3, y1 + 30, C.cable);
}

// A caged bulkhead lamp bolted to a wall (a box, not a line, so it never reads as a live wire).
function bulkhead(L, x, y, col = hex('#c8fff4')) {
  L.rect(x - 4, y - 3, 9, 7, hex('#1a1c20')); L.rect(x - 4, y - 3, 9, 1, D.metal);
  L.rect(x - 3, y - 2, 7, 5, col); L.emit(x - 3, y - 2, 7, 5, 230);
  for (const i of [-1, 1]) L.rect(x + i * 2, y - 2, 1, 5, hex('#2a3034'));
  L.rect(x - 3, y, 7, 1, hex('#2a3034'));
  L.line(x, y + 4, x, y + 12, C.cable);
}

// A wall face you can wall-jump on: a lit wet edge with scuff marks where shoes kick off, so the wall reads as a wall.
function kickWall(L, x, y0, y1, side) { // side: +1 the face looks right (wall is to the left), -1 looks left
  const e = side > 0 ? x - 1 : x, i2 = side > 0 ? x - 2 : x + 1;
  for (let y = y0; y < y1; y++) {
    L.px(e, y, shade(hex('#8a8896'), 0.9 + 0.2 * hash2(e, y >> 1))); L.px(i2, y, shade(hex('#5a5866'), 0.9));
    L.wet(e, y, 1, 1, 120);
    if (y % 9 === 4) { L.px(i2 - side, y, hex('#26242c')); L.px(i2 - side * 2, y + 1, hex('#26242c')); }
  }
}

// A hole torn in the street down to live wires (hazard tiles animate on top): ragged lip, dark throat, rebar, conduit.
function brokenPit(L, x0, x1, gy, depth = 24, seed = 0) {
  for (let y = gy; y < gy + depth; y++) for (let x = x0; x < x1; x++) L.px(x, y, shade(hex('#141218'), 1.1 - (y - gy) / depth * 0.6 + hash2(x, y) * 0.1));
  for (let x = x0; x < x1; x += 2) L.rect(x, gy, 2, Math.floor(hash2(x, 7 + seed) * 5), shade(C.asphalt, 0.8));
  for (let k = 0; k < Math.max(2, (x1 - x0) / 20); k++) { const rx = x0 + 3 + Math.floor(hash2(k, seed) * (x1 - x0 - 8)); L.line(rx, gy + 2 + (k % 4), rx + 2, gy + 9 + (k % 3), D.rebar); }
  L.rect(x0, gy + depth - 3, x1 - x0, 2, shade(D.metalDark, 0.8));
  // the lips are walkable: a lit wet edge on each side so the takeoff point reads
  for (const ex of [x0 - 6, x1]) { L.rect(ex, gy, 6, 1, shade(C.curb, 1.7)); L.wet(ex, gy, 6, 1, 140); }
}

// The mount for a hook ring (the engine draws the cyan ring itself): a steel arm or a chain down to a small cast
// hook block with a warm work lamp above it, so the ring sits in its own pool of light.
function ringMount(L, x, y, topY, arm = null) {
  if (arm) { // arm: [fromX, armY] a cantilever off a wall
    const [ax, ay] = arm, a0 = Math.min(ax, x - 4), a1 = Math.max(ax, x + 4);
    L.rect(a0, ay, a1 - a0, 2, shade(D.metal, 1.1)); L.rect(a0, ay + 2, a1 - a0, 1, shade(D.metalDark, 0.8));
    for (let k = a0 + 4; k < a1 - 2; k += 8) L.line(k, ay + 2, k + 4, ay, shade(D.metalDark, 1.2));
    L.line(ax, ay - 8, ax + (x < ax ? -10 : 10), ay, shade(D.metal, 0.9)); // brace
    topY = ay + 2;
  }
  for (let yy = topY; yy < y - 14; yy++) if (yy % 3 !== 2) L.px(x, yy, shade(D.metal, 1.2)); // chain
  L.rect(x - 3, y - 15, 7, 3, hex('#2a2c30')); L.rect(x - 3, y - 15, 7, 1, shade(D.metal, 1.4)); // hook block
  L.rect(x - 1, y - 18, 3, 2, hex('#ffe2b0')); L.emit(x - 1, y - 18, 3, 2, 255); // lamp bulb on the block
}
const ringLight = (id, x, y) => ({ id, x, y: y - 16, radius: 120, r: 1.3, g: 1.15, b: 0.85, haze: 0.85 });

// Neon light record (one place for the three district colours).
const NEON = {
  magenta: { tube: C.magentaTube, glow: shade(C.magenta, 0.55), l: [1.5, 0.3, 1.05] },
  teal: { tube: hex('#8ff4e8'), glow: shade(C.teal, 0.45), l: [0.22, 1.15, 1.02] },
  amber: { tube: hex('#ffd890'), glow: shade(C.amber, 0.45), l: [1.5, 0.9, 0.35] },
  red: { tube: hex('#ff8a7a'), glow: shade(hex('#ff4030'), 0.5), l: [1.5, 0.35, 0.25] },
};

// A hanging work lamp (cage bulb on a cord) with its light.
function cageLamp(L, x, y, len, col = hex('#ffd890')) {
  L.line(x, y - len, x, y - 2, C.cable);
  L.rect(x - 2, y - 2, 5, 1, hex('#4a4a40'));
  L.rect(x - 1, y - 1, 3, 3, col); L.emit(x - 1, y - 1, 3, 3, 255);
  L.px(x - 2, y, hex('#3a3a34')); L.px(x + 2, y, hex('#3a3a34')); L.px(x, y + 2, hex('#3a3a34'));
}

// Street ground below a surface line: curb, gutter, wet asphalt with mirror reflections.
function streetGround(L, x0, x1, gy, yEnd) {
  for (let y = gy; y < yEnd; y++) for (let x = x0; x < x1; x++) {
    const n = hash2(x, y);
    let c;
    if (y === gy) c = shade(C.curb, 1.3);
    else if (y < gy + 3) c = shade(C.curb, (x % 24 === 0 ? 0.55 : 0.85 + n * 0.15) * (y === gy + 2 ? 0.8 : 1));
    else if (y === gy + 3) c = shade(C.asphalt, 0.55);
    else {
      c = shade(C.asphalt, (0.85 + grime(x, y * 3, 41) * 0.2) * (0.85 + n * 0.3));
      if (hash2(x >> 1, y >> 1) > 0.985) c = shade(C.curb, 0.7);
    }
    L.px(x, y, c);
  }
  const r = rng(x0 + gy);
  for (let k = 0; k < (x1 - x0) / 60; k++) {
    let cx = r.int(x0, x1), cy = r.int(gy + 5, yEnd - 2);
    for (let s = 0; s < r.int(6, 20); s++) { L.px(cx, cy, shade(C.asphalt, 0.5)); cx += r() < 0.7 ? 1 : 0; cy += r() < 0.3 ? (r() < 0.5 ? 1 : -1) : 0; }
  }
  for (let x = x0 + 6; x < x1; x += 40) for (let i = 0; i < 18; i++) if (hash2(x + i, 3) > 0.3 && gy + 22 < yEnd) L.px(x + i, gy + 22, hex('#5a5640'), 150);
  L.wet(x0, gy, x1 - x0, yEnd - gy, 150, gy);
}

// Live wires on hazard tiles, closed ability doors, plus room-specific life. Shared dynamic drawing.
function commonDyn(room, api, dyn, cam, A) {
  const t = api.game.time, cx = Math.round(cam.x), cy = Math.round(cam.y);
  const vis = (x, y = cy + H / 2, m = 40) => x > cx - m && x < cx + W + m && y > cy - m - 40 && y < cy + H + m + 40;
  const put = (x, y, c, a = 255, e = -1) => {
    const sx = Math.round(x) - cx, sy = Math.round(y) - cy;
    if (sx < 0 || sy < 0 || sx >= W || sy >= H || dyn.getA(sx, sy) > 0) return;
    dyn.set(sx, sy, c, a); if (e >= 0) dyn.aux(sx, sy, 0, e);
  };
  // live wires: the one look reserved for "this kills you": a white-hot electric blue core that never goes dark,
  // a violet halo, crawling arcs that jump up off the cable and bright sparks. Nothing else in the district uses it.
  for (const z of room.hazards) {
    if (!vis(z.x, z.y)) continue;
    for (let i = 0; i < z.w; i++) {
      const wx = z.x + i, wy = z.y + 1 + Math.round(Math.sin(wx * 0.45 + t * 2) * 0.8);
      const hum = 0.7 + 0.3 * Math.sin(t * 40 + wx * 0.9);
      put(wx, wy, [170 * hum + 60, 210 * hum + 40, 255], 255, 255);
      put(wx, wy + 1, [90, 110, 220], 220, 160);
      put(wx, wy - 1, [120, 90, 230], 150, Math.floor(120 * hum));
      const s = hash2(wx, Math.floor(t * 18));
      if (s > 0.8) {
        const hgt = 2 + Math.floor(hash2(wx, Math.floor(t * 18) + 7) * 6);
        let ax = wx;
        for (let j = 1; j <= hgt; j++) { ax += hash2(wx + j, Math.floor(t * 30)) < 0.5 ? -1 : 1; put(ax, wy - j, j === hgt ? [255, 250, 200] : [200, 230, 255], 255, 255); }
      }
    }
  }
  // ability doors: closed until Kit has the ability
  for (const d of room.doors || []) {
    if (d.open) continue;
    if (A.drawDoor) { A.drawDoor(d, put, t); continue; }
    const col = DOOR_COL[d.ability] || [200, 200, 200];
    for (const [x, y] of d.cells) for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) put(x * TILE + i, y * TILE + j, j % 3 === 0 ? [40, 42, 50] : [70, 72, 82]);
    for (const [x, y] of d.cells) if ((x + y) % 2 === 0) put(x * TILE + 3, y * TILE + 3, col, 255, 200);
  }
  // AC fans
  for (const ac of A.acs || []) {
    if (!vis(ac.fx, ac.fy)) continue;
    const a0 = t * 5 + ac.fx;
    for (let b = 0; b < 3; b++) { const a = a0 + (b * Math.PI * 2) / 3; for (let rr = 1; rr <= 3; rr++) put(ac.fx + Math.cos(a + rr * 0.25) * rr, ac.fy + Math.sin(a + rr * 0.25) * rr, [92, 94, 102], 255, 0); }
    const ph = (t * 0.7 + ac.fx * 0.13) % 1;
    if (ph > 0.55) put(ac.dripX, ac.dripY + (ph - 0.55) * (ph - 0.55) * 300, [150, 160, 180], 110);
  }
  // pipe outlets dribbling
  for (const d of A.drips || []) {
    if (!vis(d.x, d.y)) continue;
    for (let k = 0; k < 3; k++) { const ph = (t * 1.6 + k / 3) % 1; put(d.x + 1 + ph * 2, d.y - 1 + ph * ph * 3, [140, 150, 170], 100); }
  }
  // falling water columns (gushers from pipes, run-off from roof edges)
  for (const g of A.gush || []) {
    if (!vis(g.x, g.y)) continue;
    for (let j = 0; j < g.len; j++) {
      const ph = hash2(g.x + Math.floor((j - t * 140) / 3), 5);
      if (ph < 0.6) put(g.x + (ph < 0.2 ? 1 : 0), g.y + j, [120, 130, 150], 90 + ph * 60);
    }
  }
  // steam
  for (const s of A.steam || []) {
    if (!vis(s.x, s.y)) continue;
    for (let i = 0; i < (s.n || 22); i++) {
      const ph = (t * 0.22 + i / (s.n || 22)) % 1;
      const x = s.x + ((i * 7) % s.w) + Math.sin(ph * 6 + i + t * 0.8) * (1 + ph * 4), y = s.y - ph * s.h;
      const a = (1 - ph) * Math.min(1, ph * 5) * (s.a || 90);
      put(x, y, s.c || [190, 186, 182], a); if (ph > 0.25) put(x + 1, y, s.c || [190, 186, 182], a * 0.6);
    }
  }
  // laundry sway: a few garments that move in the wind (drawn over the static line)
  for (const f of A.flags || []) {
    if (!vis(f.x, f.y)) continue;
    const sw = Math.sin(t * 1.7 + f.x * 0.1);
    for (let j = 0; j < f.h; j++) { const dx = Math.round(sw * j / f.h * 1.5); for (let i = 0; i < f.w; i++) put(f.x + i + dx, f.y + j, shade(f.c, j === 0 ? 1.2 : (i === 0 ? 0.8 : 1)), 255, 0); }
  }
  // TV flicker in a dark window
  if (A.tv && vis(A.tv.x, A.tv.y)) {
    const k = 0.55 + 0.45 * hash2(Math.floor(t * 7), 3), c = [80 + 60 * k, 110 + 60 * k, 200 + 40 * k];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) put(A.tv.x + 6 + i, A.tv.y + 3 + j, c, 255, Math.floor(170 * k));
  }
  // dying sign letters
  for (const f of A.flick || []) {
    if (!vis(f.x, f.y)) continue;
    const n = hash2(Math.floor(t * 4), f.seed);
    if (n < 0.13 || (n < 0.2 && Math.floor(t * 30) % 2)) for (const [x, y] of f.px) put(x, y, D.deadTube, 255, 20);
  }
  // aviation beacons
  for (const [bx, by] of A.beacons || []) if (vis(bx, by) && (t * 0.8 + bx * 0.01) % 1 < 0.35) put(bx, by, [255, 60, 60], 255, 255);
  // fish
  for (const fsh of A.fish || []) {
    if (!vis(fsh.x, fsh.y)) continue;
    for (let k = 0; k < 3; k++) {
      const u = Math.sin(t * (0.35 + k * 0.11) + k * 2.1), dir = Math.cos(t * (0.35 + k * 0.11) + k * 2.1) >= 0 ? 1 : -1;
      const fx = fsh.x + 3 + (u * 0.5 + 0.5) * (fsh.w - 8), fy = fsh.y + 2 + k * 3 + Math.sin(t * 1.3 + k) * 0.8;
      const col = k === 2 ? [220, 210, 190] : [224, 128, 58];
      put(fx, fy, col, 255, 200); put(fx + 1, fy, col, 255, 200); put(fx - dir, fy, shade(col, 0.7), 255, 150);
    }
  }
  if (A.extra) A.extra(put, t, vis);
}

// Finish a room: assign layers, lights, hooks.
function finish(room, layers, lights, A, extra = {}) {
  // Lights are culled to the ones that can reach the screen (every light costs a shadowed pass per pixel). Same flicker
  // rule as main.js allLights().
  // one buzzing electric light over each run of live wire, so the danger lights itself
  const runs = [];
  for (const z of room.hazards) { const r = runs[runs.length - 1]; if (r && Math.abs(r.y - z.y) < 1 && z.x <= r.x1 + 1) r.x1 = z.x + z.w; else runs.push({ x0: z.x, x1: z.x + z.w, y: z.y }); }
  for (const r of runs) lights.push({ id: 'wire', x: (r.x0 + r.x1) / 2, y: r.y - 6, radius: 40 + (r.x1 - r.x0) * 0.6, r: 0.7, g: 0.9, b: 1.6, haze: 1.0, flicker: 0.25 });
  const cull = (api) => {
    const g = api.game, cx = g.cam.x, cy = g.cam.y, out = [];
    for (const l of lights) {
      const m = l.radius + 16;
      if (l.x < cx - m || l.x > cx + W + m || l.y < cy - m || l.y > cy + H + m) continue;
      let k = 1;
      if (l.flicker) { const n = Math.sin(g.time * 31 + l.x) * Math.sin(g.time * 7.3 + l.y); if (n > 1 - l.flicker * 6) k = 0.25; }
      out.push(k === 1 ? l : { ...l, r: l.r * k, g: l.g * k, b: l.b * k });
    }
    return out;
  };
  Object.assign(room, layers, {
    ambient: extra.ambient || [0.13, 0.115, 0.18], sky: extra.sky || [0.02, 0.018, 0.034], indoor: !!extra.indoor, lights: [],
    allLights: lights, hides: extra.hides || room.hides, drips: extra.drips || room.drips,
    hooks: { ...(room.hooks || {}), lights: cull, drawDyn: (api, dyn, cam) => commonDyn(room, api, dyn, cam, A) },
  });
  if (extra.splash) room.splashLines.push(...extra.splash);
  return room;
}

// ---------------------------------------------------------------------------------------------------------------
// m1 Gom Market Gate (180x45): the start. Street with a fire-escape zig-zag, broken paving with live wires, the
// twin arcade blocks with a light well between them, the cracked drain grate, the way east to the stalls.

// Keep a street guard's patrol inside [x0, x1] so he never stands at a pit lip where Kit has to take off.
function trimPatrol(room, nearX, x0, x1) {
  const e = room.enemies.reduce((a, q) => (Math.abs(q.x - nearX) < Math.abs((a ? a.x : 1e9) - nearX) ? q : a), null);
  if (e && e.patrol) e.patrol = [Math.max(e.patrol[0], x0), Math.min(e.patrol[1], x1)];
}

function buildM1(room) {
  trimPatrol(room, 340, 0, 420); // the first guard turns 90 px short of the broken paving
  trimPatrol(room, 1044, 880, room.w); // the second guard stays clear of where the hook swing lands
  const { w, h } = room;
  const gy = 41 * TILE; // 328
  const play = createLayer(w, h), front = createLayer(w, h);
  const layers = parallax(room, 0.25, 0.55, { fogAt: 0.4 });
  const A = { acs: [], drips: [], steam: [], gush: [], flags: [], flick: [], beacons: [], fish: [] };

  // back facades (arcade gap at 760-980 drops low so the far city opens up behind the arcade roofs)
  const fx = facades(play, [
    { x0: 8, x1: 236, kind: 'brick', roof: 70 },
    { x0: 236, x1: 470, kind: 'plaster', roof: 34 },
    { x0: 470, x1: 640, kind: 'tile', roof: 118 },
    { x0: 640, x1: 768, kind: 'brick', roof: 150 },
    { x0: 768, x1: 968, kind: 'plaster', roof: 200, bare: true },
    { x0: 968, x1: 1120, kind: 'tile', roof: 132 },
    { x0: 1120, x1: 1300, kind: 'brick', roof: 60 },
    { x0: 1300, x1: 1432, kind: 'plaster', roof: 92 },
  ], gy, {
    lit: [[60, 90], [400, 130], [1210, 100], [1380, 160]], tv: [560, 200],
    noWin: [[0, 150, 200, 330], [200, 150, 290, 250], [840, 0, 900, 330], [1150, 160, 1270, 330]],
  });
  A.acs.push(...fx.acs); A.beacons.push(...fx.beacons); A.tv = fx.tv;

  // cables strung across the street high up
  const cr = rng(41);
  for (let k = 0; k < 10; k++) { const x0 = cr.int(0, w - 220), x1 = x0 + cr.int(90, 220); play.cable(x0, cr.int(110, 200), x1, cr.int(110, 200), cr.int(6, 18), C.cable); }
  for (let k = 0; k < 4; k++) { const x0 = cr.int(0, w - 160), x1 = x0 + cr.int(60, 160), y0 = cr.int(90, 150), y1 = cr.int(90, 150), sag = cr.int(8, 16); for (let q = 0; q < 3; q++) play.cable(x0, y0 + q, x1, y1 + q, sag + q, q === 1 ? shade(C.cable, 1.6) : C.cable); }

  // ---- screen 1: start. Brick tenement on the left with the fire-escape zig-zag, the magenta sign shop ----
  // west wall: building side (column 0 is solid)
  // fire escapes on the tenement: one-way rows 21 (x14-21), 26 (x3-12), 31 (x14-21), 36 (x3-12)
  fireEscape(play, 112, 176, 21 * TILE, { pots: [118, 166], laundry: true });
  fireEscape(play, 24, 104, 26 * TILE, { ladder: 92, pots: [34] });
  fireEscape(play, 112, 176, 31 * TILE, { ladder: 120 });
  fireEscape(play, 24, 104, 36 * TILE, { ladder: 92, laundry: true });
  // diagonal stair flights between landings (background), the classic zig-zag read
  for (const [ax, ay, bx, by] of [[104, 36 * 8, 112, 31 * 8], [104, 26 * 8, 112, 21 * 8], [104, 26 * 8 + 0, 112, 31 * 8]]) {
    play.line(ax, ay, bx, by, shade(C.pole, 1.3)); play.line(ax, ay - 8, bx, by - 8, shade(C.pole, 1.1));
  }
  for (const [a0, a1, ry] of [[112, 184, 21], [24, 104, 26], [112, 184, 31], [24, 104, 36]]) { play.rect(a0, ry * 8, a1 - a0, 1, hex('#9a98a6')); play.wet(a0, ry * 8, a1 - a0, 2, 120); }
  cageLamp(play, 100, 26 * 8 + 16, 14); cageLamp(play, 150, 31 * 8 + 14, 12, hex('#ffc890'));
  A.flags.push({ x: 128, y: 21 * 8 - 14, w: 5, h: 7, c: hex('#6a5a64') }, { x: 60, y: 36 * 8 - 14, w: 6, h: 6, c: hex('#3c4c66') });
  // the start shop under the fire escape: shutter half up, the magenta blade sign, stools, a board
  const S1 = strip(w);
  shutterFront(S1, 16, 64, 186, 1);
  awning(S1, 18, 104, 176, C.awnRed, C.awnCream);
  stool(S1, 44, C.stoolRed); stool(S1, 62, C.stoolBlue);
  bucket(S1, 8 + 4, D.crateBlue); plant(S1, 84, GY0, 5, 1);
  plasticCrate(S1, 150, GY0 - 8, 12, 8, D.crateRed); plasticCrate(S1, 151, GY0 - 15, 10, 7, shade(D.crateRed, 0.9));
  // crate stack (solid tiles 24-26, rows 38-40): slatted crates with a lit top so the first jump reads
  shutterFront(S1, 228, 70, 170, 3);
  hanziBoard(S1, 232, 150, 64, 12, 44, D.boardGreen, D.ink);
  binBag(S1, 300, 13, 10, 11); binBag(S1, 311, 11, 8, 12); wheelieBin(S1, 322);
  scooter(S1, 344); poster(S1, 372, 160, 10, 14, 21); poster(S1, 384, 166, 8, 10, 22);
  meterBox(S1, 398, 176, 2);
  // tarp hide in front of the second shop
  shutterFront(S1, 416, 46, 172, 4);
  gasCan(S1, 466); cardboard(S1, 476, GY0 - 10, 14, 10, 5);
  blit(play, S1, gy - GY0);
  hanziBoard(play, 64, gy - 104, 36, 14, 21, D.boardBlue, D.ink);
  const sg1 = sign(play, 226, 176, 13, 48, 11, NEON.magenta.tube, NEON.magenta.glow);
  A.flick.push({ x: 232, y: 200, px: sg1[sg1.length - 1], seed: 17 });
  A.drips.push(drainPipe(play, 214, 150, gy - 2));

  // ---- screen 2: broken paving with live wires, the streetlight, the arcade and its light well ----
  const S2 = strip(w);
  shutterFront(S2, 486, 30, 176, 6);
  hanziBoard(S2, 600, 150, 40, 12, 52, D.boardRed, D.ink);
  shutterFront(S2, 600, 40, 172, 7);
  // arcade ground floor (under the blocks): shop fronts deep in shadow, a bulb-lit noodle counter in block A
  shutterFront(S2, 772, 70, 176, 8);
  shutterFront(S2, 900, 64, 176, 9);
  stall(S2, 848, 900, {});
  binBag(S2, 776, 10, 8, 31); bottleCrate(S2, 790, GY0 - 7);
  plant(S2, 980, GY0, 14, 1.1); wheelieBin(S2, 1000, hex('#3a2e2a'));
  blit(play, S2, gy - GY0);
  // the streetlight over the broken paving (drawn on its own strip so its pole meets this street)
  {
    const S = strip(w); const p = streetlight(S, 612, 96); blit(play, S, gy - GY0);
    play.cable(p.topX - 8, p.topY - 3 + gy - GY0, 470, 120, 14, C.cable);
    play.cable(p.topX + 9, p.topY - 3 + gy - GY0, 770, 140, 16, C.cable);
  }
  // broken paving pit (x 512-560, rows 41-43): a plain running jump. Cones and a warning plate at the lip.
  {
    const px0 = 64 * 8, px1 = 70 * 8;
    brokenPit(play, px0, px1, gy, 24, 1);
    for (const cx of [px0 - 14, px1 + 6]) { const Q = play; for (let j = 0; j < 7; j++) Q.rect(cx + 3 - (j >> 1), gy - 7 + j, 1 + (j >> 1) * 2, 1, j === 2 || j === 3 ? hex('#c8c8c0') : hex('#b0501a')); Q.rect(cx, gy - 1, 8, 1, hex('#5a2a10')); play.wet(cx, gy - 7, 8, 7, 4); }
    play.rect(px0 - 28, gy - 30, 1, 30, C.pole); play.rect(px0 - 33, gy - 38, 11, 8, D.hazard); play.rect(px0 - 32, gy - 37, 9, 6, hex('#2a2a26'));
    for (let k = 0; k < 3; k++) play.line(px0 - 30 + k * 2, gy - 32, px0 - 29 + k * 2, gy - 36, D.hazard);
  }
  // the collapsed street over the canal (x 664-768): a running jump + dash clears it, the hook makes it easy, one hook ring on a gantry arm off the arcade
  {
    const px0 = 83 * 8, px1 = 96 * 8;
    brokenPit(play, px0, px1, gy, 24, 2);
    for (const [sx, sy, sw] of [[px0 + 20, gy + 8, 14], [px0 + 70, gy + 12, 18], [px1 - 30, gy + 7, 12]]) { play.rect(sx, sy, sw, 3, shade(C.asphalt, 0.7)); play.rect(sx, sy, sw, 1, shade(C.curb, 0.9)); } // fallen slabs
    for (let x = px0 + 4; x < px1 - 4; x += 3) if (hash2(x, 9) > 0.4) play.px(x, gy + 19, hex('#3a4a58'), 120); // canal water glints
    play.rect(px0 - 2, gy - 22, 1, 22, C.pole); play.rect(px0 - 8, gy - 30, 13, 9, D.hazard); play.rect(px0 - 7, gy - 29, 11, 7, hex('#2a2a26'));
    for (let k = 0; k < 4; k++) play.line(px0 - 5 + k * 2, gy - 23, px0 - 4 + k * 2, gy - 28, D.hazard);
    for (const g of room.grapplePoints.filter((q) => q.x > px0 && q.x < px1)) ringMount(play, g.x, g.y, 0, [px1, g.y - 34]);
  }
  // arcade blocks (solid, x 768-848 and 888-968, y 96-272): tall tiled and plaster faces with windows, AC, signs
  // light well between them (848-888): wet back wall, pipes, a cage lamp on the step, a teal blade sign up the well
  wallBrick(play, 848, 888, 96, gy, 77);
  for (let y = 100; y < gy; y += 28) { play.rect(850, y, 36, 1, shade(D.metalDark, 1.1)); }
  drainPipe(play, 852, 96, gy, hex('#3e4446')); drainPipe(play, 880, 96, 290, hex('#3e4446'));
  A.gush.push({ x: 882, y: 290, len: 38 });
  for (let k = 0; k < 4; k++) play.cable(850, 120 + k * 40, 886, 126 + k * 40, 4, C.cable);
  fireEscape(play, 848, 888, 37 * 8, {}); // the step (one-way row 37)
  cageLamp(play, 868, 37 * 8 + 14, 10);
  bulkhead(play, 856, 150); bulkhead(play, 880, 226);
  // twin roof billboard over the arcade: GOM in big magenta glyphs on a lattice frame (the district landmark)
  {
    const bx = 790, by = 6, bw = 150, bh = 44;
    for (let k = bx + 6; k < bx + bw; k += 24) { play.rect(k, by + bh, 2, 96 - by - bh, C.pole); play.line(k, by + bh + 4, k + 22, 92, shade(C.pole, 0.9)); }
    play.rect(bx - 2, by - 2, bw + 4, bh + 4, hex('#16141a')); play.rect(bx - 2, by - 2, bw + 4, 1, hex('#3a3640'));
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) play.px(bx + i, by + j, shade(hex('#2a1626'), 0.8 + 0.2 * bayer(bx + i, by + j)));
    // three big hangul blocks
    for (let k = 0; k < 3; k++) hangulSyllable((qx, qy) => { for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { play.px(qx * 2 - (bx + 10 + k * 46) + dx, qy * 2 - (by + 6) + dy, NEON.magenta.tube); play.aux(qx * 2 - (bx + 10 + k * 46) + dx, qy * 2 - (by + 6) + dy, 0, 255); } }, bx + 10 + k * 46, by + 6, 17, 17, 61 + k * 7);
    for (let i = 0; i < bw; i += 4) { play.px(bx + i, by - 3, hex('#ffd0f0')); play.aux(bx + i, by - 3, 0, 200); } // bulb rim
    // walkway grate and the service ladder
    play.rect(bx - 6, by + bh + 6, bw + 12, 1, shade(D.metal, 1.2)); for (let i = bx - 6; i < bx + bw + 6; i += 3) play.rect(i, by + bh + 7, 1, 3, C.pole);
  }
  // arcade underside: concrete soffit with strip lights off, beams
  for (const [ax0, ax1] of [[768, 848], [888, 968]]) {
    play.rect(ax0, 272, ax1 - ax0, 3, shade(C.concrete, 0.6));
    for (let x = ax0 + 6; x < ax1; x += 26) play.rect(x, 275, 2, gy - 275, shade(C.pole, 0.9)); // pillars
  }
  // rooftop clutter on the blocks (above row 12 = y 96): water tank, vents, an antenna, beacons
  waterTank(play, 774, 96, 16, 12); waterTank(play, 942, 96, 14, 10);
  for (const vx of [820, 912]) { play.rect(vx, 88, 8, 8, shade(C.concrete, 0.8)); play.rect(vx - 1, 87, 10, 1, D.metal); }
  play.rect(960, 50, 1, 46, shade(C.pole, 1.2)); A.beacons.push([960, 49]);

  // ---- screen 3: the cracked drain grate, the gate street east ----
  const S3 = strip(w);
  shutterFront(S3, 1000, 80, 168, 10);
  hanziBoard(S3, 1004, 150, 72, 12, 90, D.boardGreen, D.ink);
  shutterFront(S3, 1124, 60, 174, 11);
  awning(S3, 1250, 1340, 164, C.awnGreen, C.awnCream);
  stall(S3, 1250, 1340, { fruit: true });
  stool(S3, 1350, C.stoolRed); binBag(S3, 1370, 12, 9, 21); binBag(S3, 1381, 10, 7, 22);
  plant(S3, 1394, GY0, 31, 1.2); gasCan(S3, 1406, hex('#6a4a3a'));
  bicycle(S3, 1090);
  blit(play, S3, gy - GY0);
  // a second streetlight leaning over the grate (sodium cone marks it)
  { const S = strip(w); streetlight(S, 1252, 84); blit(play, S, gy - GY0); }
  const sg3 = sign(play, 1340, 150, 9, 40, 23, NEON.magenta.tube, NEON.magenta.glow); void sg3;
  meterBox(play, 1182, gy - 52, 3);
  poster(play, 1180, gy - 34, 9, 12, 31); poster(play, 1192, gy - 30, 7, 9, 32);
  fireEscape(play, 1130, 1210, 200, { pots: [1136, 1190], laundry: true });
  A.flags.push({ x: 1150, y: 200 - 14, w: 5, h: 7, c: hex('#5a3236') });
  // east edge: the street runs on under a gateway arch into the stalls (exit 1)
  for (let y = 200; y < gy; y++) { play.rect(1424, y, 8, 1, shade(D.concrete, 0.6 + hash2(1, y) * 0.05)); }
  play.rect(1408, 196, 24, 4, shade(C.concrete, 1.1));
  hanziBoard(play, 1390, 180, 40, 12, 99, D.boardRed, hex('#e0c890'), true);
  cageLamp(play, 1418, 292, 90); for (let y = 290; y < gy; y++) { play.px(1432, y, hex('#d8b070')); play.emit(1432, y, 1, 1, 120); } // lit gateway edge

  // ground: street with curb and wet asphalt (rows 41-44), the drain shaft under the grate
  streetGround(play, 8, 66 * 8, gy, h);
  streetGround(play, 74 * 8, 150 * 8, gy, h);
  streetGround(play, 154 * 8, 179 * 8, gy, h);
  streetGround(play, 150 * 8, 154 * 8, gy + 24, h);
  for (let y = gy; y < gy + 24; y++) for (let x = 1200; x < 1232; x++) play.px(x, y, shade(hex('#0c0b10'), 1 + hash2(x, y) * 0.3));
  for (let y = gy + 4; y < gy + 24; y += 5) { play.rect(1204, y, 1, 3, D.metalDark); play.rect(1227, y, 1, 3, D.metalDark); play.rect(1204, y + 1, 24, 1, shade(D.metalDark, 0.8)); }
  // puddles
  room.puddles.push([300, 340], [800, 840], [1100, 1180]);
  for (const [a, b] of [[300, 340], [800, 840], [1100, 1180]]) for (let x = a; x <= b; x++) { const e = Math.min(x - a, b - x) < 3; for (let y = gy; y < gy + (e ? 2 : 4); y++) { play.px(x, y, C.puddle); play.aux(x, y, 1, 255); play.aux(x, y, 2, y - gy); } }

  // solids: the street floor, the left wall building, the arcade blocks, the crate stack (drawn above), boundary
  paintSolids(room, play, (tx, ty) => {
    if (ty >= 41) return 'street';
    if (ty <= 0) return 'void';
    if (tx === 0 || tx === 179) return 'void';
    if (tx >= 27 && tx <= 29 && ty >= 33) return 'crate';
    if (tx >= 96 && tx <= 105) return 'tile';
    if (tx >= 111 && tx <= 120) return 'plaster';
    return 'brick';
  });
  // repaint the arcade faces over the material fill (paintSolids overwrote them): faces again, lips stay
  blockFace(play, 768, 96, 848, 272, 811, { lit: [[796, 144]] });
  blockFace(play, 888, 96, 968, 272, 911, { off: 6 });
  hanziBoard(play, 774, 238, 66, 14, 81, D.boardRed, hex('#e0c890'), true);
  hanziBoard(play, 894, 240, 66, 12, 82, D.boardBlue, D.ink);
  kickWall(play, 848, 96, 272, 1); kickWall(play, 888, 96, 272, -1);
  // the first wall jump: a 3-wide chimney between the tenement pier (x 176-192, y 224-304) and the crate stack
  // (x 216-240, y 264-328). Both faces are lit kick walls, a bulkhead on the pier lights the gap.
  for (let k = 0; k < 8; k++) slatCrate(play, 216, 264 + k * 8, 24, 8, 3 + k * 2, k === 0);
  kickWall(play, 192, 224, 304, 1); kickWall(play, 216, 264, 328, -1);
  play.rect(176, 303, 16, 1, shade(C.curb, 1.5)); play.wet(176, 302, 16, 2, 120); // the pier's dripping underside
  bulkhead(play, 186, 232, hex('#ffe2b0'));
  for (const [a, b] of [[768, 848], [888, 968]]) { play.rect(a, 96, b - a, 1, hex('#8a8690')); play.rect(a, 97, b - a, 1, hex('#5a5662')); play.wet(a, 96, b - a, 2, 110); }
  play.rect(216, 264, 24, 1, shade(C.crate, 2.0)); play.rect(216, 265, 24, 1, shade(C.crate, 1.4)); play.wet(216, 264, 24, 2, 140);

  // front layer: dark foreground cables and a lamp post silhouette near the camera
  front.cable(300, 4, 560, 10, 14, hex('#0c0c10')); front.cable(300, 5, 560, 11, 14, hex('#0c0c10'));
  front.cable(1000, 2, 1300, 12, 18, hex('#0c0c10'));
  { const F = strip(w); tarp(F, 426, 452, 178); blit(front, F, gy - GY0); }
  const lights = [
    { id: 'sign1', x: 232, y: 200, radius: 120, r: 1.5, g: 0.3, b: 1.05, haze: 0.9, flicker: 0.04 },
    { id: 'chimney', x: 204, y: 270, radius: 95, r: 1.45, g: 1.05, b: 0.7, haze: 0.6 },
    ...room.grapplePoints.map((g, i) => ringLight('ring' + i, g.x, g.y)),
    { id: 'street1', x: 600, y: gy - 124, radius: 210, r: 1.7, g: 0.95, b: 0.42, haze: 0.5, cone: 0.62, dirX: 0.05, dirY: 1 },
    { id: 'well', x: 860, y: 160, radius: 130, r: 0.22, g: 1.15, b: 1.02, haze: 0.9, flicker: 0.03 },
    { id: 'step', x: 868, y: 312, radius: 60, r: 1.4, g: 0.95, b: 0.5, haze: 0.5 },
    { id: 'gom', x: 865, y: 28, radius: 170, r: 1.5, g: 0.3, b: 1.05, haze: 0.8 },
    { id: 'street2', x: 1240, y: gy - 136, radius: 200, r: 1.7, g: 0.95, b: 0.42, haze: 0.5, cone: 0.6, dirX: -0.05, dirY: 1 },
    { id: 'sign3', x: 1344, y: 170, radius: 110, r: 1.4, g: 0.28, b: 1.0, haze: 0.9, flicker: 0.1 },
    { id: 'gate', x: 1418, y: 296, radius: 90, r: 1.5, g: 1.0, b: 0.6, haze: 0.7 },
    { id: 'esc', x: 120, y: 230, radius: 95, r: 1.3, g: 0.85, b: 0.5, haze: 0.6, flicker: 0.02 },
    { id: 'window', x: 70, y: 110, radius: 46, r: 0.6, g: 0.4, b: 0.2, haze: 0.2 },
  ];
  return finish(room, { ...layers, play, front }, lights, A, {
    hides: [{ x0: 426, x1: 452 }],
    drips: [[18, 104, gy - 36, gy], [1250, 1340, gy - 50, gy]],
    splash: [[18, 104, gy - 49], [1250, 1340, gy - 61]],
  });
}


// ---------------------------------------------------------------------------------------------------------------
// m2 Night Stalls (220x52): bulb-lit stall awnings over a lookout, the market hall roof and mezzanine, the tall block
// and the fish shop with the wall-jump shaft between them (Dash Boots on the fish-shop roof), the half-closed shutter
// into the Hwa tower and the tower face you can't climb yet.

function buildM2(room) {
  trimPatrol(room, 1476, 1400, room.w); // the shutter guard stays clear of the sunken street's east lip
  trimPatrol(room, 684, 0, 1150); trimPatrol(room, 260, 0, 1150); // the hall guard and the lookout never reach its west lip
  const { w, h } = room;
  const gy = 48 * TILE; // 384
  const play = createLayer(w, h), front = createLayer(w, h);
  const layers = parallax(room, 0.25, 0.55, { fogAt: 0.38 });
  const A = { acs: [], drips: [], steam: [], gush: [], flags: [], flick: [], beacons: [], fish: [] };

  const fx = facades(play, [
    { x0: 8, x1: 250, kind: 'brick', roof: 96 },
    { x0: 250, x1: 496, kind: 'tile', roof: 150 },
    { x0: 496, x1: 700, kind: 'plaster', roof: 64 },
    { x0: 700, x1: 888, kind: 'brick', roof: 112 },
    { x0: 888, x1: 1048, kind: 'plaster', roof: 40, bare: true },
    { x0: 1048, x1: 1096, kind: 'brick', roof: 0, bare: true },
    { x0: 1096, x1: 1210, kind: 'tile', roof: 60, bare: true },
    { x0: 1210, x1: 1380, kind: 'tile', roof: 128 },
    { x0: 1380, x1: 1544, kind: 'brick', roof: 84 },
  ], gy, {
    lit: [[60, 120], [380, 190], [1290, 160], [1440, 124]], tv: [620, 120],
    noWin: [[496, 240, 880, 400], [1040, 0, 1100, 400], [0, 300, 470, 400], [1090, 250, 1220, 400]],
  });
  A.acs.push(...fx.acs); A.beacons.push(...fx.beacons); A.tv = fx.tv;
  const cr = rng(52);
  for (let k = 0; k < 8; k++) { const x0 = cr.int(0, 900), x1 = x0 + cr.int(90, 220); play.cable(x0, cr.int(150, 230), x1, cr.int(150, 230), cr.int(6, 18), C.cable); }

  // ---- screen 1: stall row. Three awnings (one-way row 43 = y 344) on poles, bulbs strung under them ----
  const S1 = strip(w);
  const awnY = GY0 - (gy - 344);
  shutterFront(S1, 10, 50, awnY + 8, 21);
  for (const [a0, a1, cA, cB, opt] of [[64, 168, C.awnRed, C.awnCream, { steamer: false, cloth: [100, 130] }], [208, 312, C.awnGreen, C.awnCream, { steamer: true }], [352, 456, C.awnGreen, C.awnRed, { fruit: true }]]) {
    awning(S1, a0, a1, awnY, cA, cB);
    stall(S1, a0, a1, opt);
  }
  stool(S1, 176, C.stoolRed); stool(S1, 190, C.stoolBlue); bucket(S1, 330, D.crateBlue); bottleCrate(S1, 322, GY0 - 7);
  plasticCrate(S1, 462, GY0 - 8, 12, 8, D.crateBlue); binBag(S1, 476, 12, 9, 3);
  blit(play, S1, gy - GY0);
  // shop interiors behind the stalls (dark shelves) and boards above the awnings
  for (const [sx0, sx1] of [[70, 160], [214, 306], [358, 450]]) {
    play.rect(sx0, gy - 34, sx1 - sx0, 34, shade(D.frame, 1.2));
    for (let sy = gy - 28; sy < gy - 12; sy += 9) { play.rect(sx0, sy, sx1 - sx0, 1, shade(C.wood, 0.9)); for (let i = sx0 + 1; i < sx1 - 2; i += 3) if (hash2(i, sy) < 0.7) { const hh = 2 + Math.floor(hash2(i, sy + 1) * 4); play.rect(i, sy - hh, 2, hh, shade([D.posterRed, D.posterBlue, D.paperDim, C.amber, hex('#7c7c84')][Math.floor(hash2(i, sy + 2) * 5)], 0.5)); } }
  }
  hanziBoard(play, 74, 316, 60, 13, 201, D.boardRed, hex('#e0c890'), true);
  hanziBoard(play, 220, 318, 70, 12, 202, D.boardGreen, D.ink);
  hanziBoard(play, 362, 316, 60, 13, 203, D.boardBlue, D.ink);
  // bulb strings under each awning (warm, emissive; the middle one is the key light)
  for (const [a0, a1] of [[64, 168], [208, 312], [352, 456]]) {
    play.cable(a0 + 2, 357, a1 - 2, 357, 4, C.cable);
    for (let x = a0 + 8; x < a1 - 4; x += 12) { const yy = 357 + Math.round(Math.sin(((x - a0) / (a1 - a0)) * Math.PI) * 4); play.rect(x, yy + 1, 2, 2, hex('#ffd890')); play.emit(x, yy + 1, 2, 2, 230); }
  }
  A.steam.push({ x: 222, y: gy - 28, w: 22, h: 40 }, { x: 248, y: gy - 25, w: 10, h: 30 });
  // crate steps up to the hall roof: one-way rows 38 (x 400-472) and 34 (x 448-496)
  fireEscape(play, 400, 472, 304, { pots: [410] });
  fireEscape(play, 448, 496, 272, {});
  play.rect(470, 272, 2, gy - 272, C.pole); play.rect(402, 304, 2, gy - 304, C.pole);

  // ---- screen 2: the market hall. Roof slab (solid rows 30-31), a mezzanine walkway (one-way row 38) ----
  // hall interior back wall: corrugated sheet, strip lamps, hanging goods, a long counter
  for (let y = 256; y < gy; y++) for (let x = 496; x < 872; x++) {
    const rib = (x % 6) < 2 ? 0.8 : 1;
    play.px(x, y, shade(hex('#2a2c30'), rib * (0.75 + grime(x, y, 61) * 0.3) * (0.9 + hash2(x, y) * 0.08)));
  }
  for (const px of [500, 600, 700, 790, 866]) { play.rect(px, 256, 4, gy - 256, shade(C.pole, 1.1)); play.rect(px, 256, 1, gy - 256, shade(C.pole, 1.6)); for (let y = 270; y < gy; y += 30) play.rect(px - 1, y, 6, 1, shade(C.pole, 0.7)); }
  for (const [lx, ly] of [[560, 262], [650, 262], [740, 262], [820, 262]]) { play.rect(lx - 6, ly, 13, 2, D.metalDark); play.rect(lx - 5, ly + 2, 11, 1, hex('#c8e0d8')); play.emit(lx - 5, ly + 2, 11, 1, lx === 650 ? 180 : 60); }
  fireEscape(play, 528, 840, 304, { pots: [540, 820], laundry: false });
  for (let k = 0; k < 12; k++) { const lx = 560 + k * 22; play.line(lx, 258, lx, 266 + (k % 3) * 3, hex('#5a5a60')); play.rect(lx - 2, 267 + (k % 3) * 3, 5, 6, shade([D.posterRed, C.amber, D.crateGreen, D.paper][k % 4], 0.6)); }
  const S2 = strip(w);
  stall(S2, 520, 610, { steamer: true }); stall(S2, 640, 760, { fruit: true }); stall(S2, 780, 860, { cloth: [790, 840] });
  plasticCrate(S2, 612, GY0 - 8, 12, 8, D.crateRed); styroBox(S2, 764, GY0 - 8, 14, 8, 9);
  blit(play, S2, gy - GY0);
  A.steam.push({ x: 534, y: gy - 28, w: 20, h: 40 });
  // hall roof: corrugated edge, gutter, a rooftop vent and a water tank on top
  waterTank(play, 520, 240, 18, 13); for (const vx of [620, 760]) { play.rect(vx, 232, 8, 8, shade(C.concrete, 0.8)); play.rect(vx - 1, 231, 10, 1, D.metal); }
  const hsg = sign(play, 680, 120, 11, 52, 213, NEON.magenta.tube, NEON.magenta.glow);
  A.flick.push({ x: 686, y: 140, px: hsg[2], seed: 29 });

  // ---- screen 3: the tall block (solid x 888-1048, y 40-256), the shaft, the fish shop (solid x 1096-1208, y 112-256) ----
  // ground floor under the blocks: arcade with shutters, the fish shop with its glowing tank
  const S3 = strip(w);
  shutterFront(S3, 892, 70, GY0 - (gy - 262), 22); shutterFront(S3, 968, 76, GY0 - (gy - 262), 23);
  stall(S3, 1100, 1206, { tank: 1112 });
  binBag(S3, 1060, 12, 9, 4); bucket(S3, 1078, D.crateBlue);
  plant(S3, 1212, GY0, 9, 1.1); wheelieBin(S3, 1224);
  blit(play, S3, gy - GY0);
  A.fish.push({ x: 1112, y: gy - 26, w: 24 });
  // fish-shop interior behind the tank: tiled wall, styro boxes, nets, a menu board
  wallTile(play, 1098, 1206, 262, gy - 30, 7);
  hanziBoard(play, 1150, 272, 44, 16, 231, hex('#1e2420'), hex('#c8c0a8'));
  for (let k = 0; k < 3; k++) { play.line(1150 + k * 14, 300, 1146 + k * 14, 318, hex('#5a5040')); play.rect(1142 + k * 14, 318, 9, 6, shade(hex('#3a4a4a'), 0.8)); }
  // the shaft (x 1048-1096): wet back wall, pipes, the metal shelves (one-way rows 33, 38, 43)
  wallBrick(play, 1048, 1096, 0, gy, 91);
  drainPipe(play, 1052, 40, gy, hex('#3e4446')); drainPipe(play, 1088, 100, gy - 40, hex('#3e4446'));
  A.gush.push({ x: 1090, y: gy - 40, len: 40 });
  for (const sy of [264, 304, 344]) {
    play.rect(1048, sy, 48, 2, shade(D.metal, 1.2)); play.rect(1048, sy, 48, 1, hex('#a6a4b0')); play.wet(1048, sy, 48, 2, 120);
    play.line(1050, sy + 2, 1060, sy + 10, C.pole); play.line(1094, sy + 2, 1084, sy + 10, C.pole);
    for (let k = 0; k < 4; k++) { const ix = 1054 + k * 10; play.line(ix, sy + 2, ix, sy + 5 + (k % 2) * 2, hex('#5a5a60')); play.rect(ix - 1, sy + 6 + (k % 2) * 2, 3, 3, shade([C.fish, D.crateBlue, D.paper, C.amber][k], 0.7)); }
  }
  // a teal sign at the top of the shaft calls the route, the fish tank glows below
  bulkhead(play, 1052, 132); bulkhead(play, 1090, 206);
  // the blocks' faces
  // ---- screen 4: Hwa tower (solid from x 1544), the half-closed shutter (rows 41-46 at x 1544-1600) ----
  // the passage behind the shutter (x 1600-1752, y 328-384): dim service corridor towards the Stacks
  for (let y = 328; y < gy; y++) for (let x = 1600; x < 1752; x++) play.px(x, y, shade(hex('#1c1c22'), 0.8 + hash2(x >> 2, y >> 2) * 0.15));
  for (let x = 1610; x < 1752; x += 30) { play.rect(x, 330, 12, 2, D.metalDark); }
  cageLamp(play, 1680, 344, 14, hex('#c8f0e0'));
  const S4 = strip(w);
  awning(S4, 1420, 1528, GY0 - 70, C.awnRed, C.awnCream);
  stall(S4, 1420, 1528, { steamer: true });
  stool(S4, 1236, C.stoolRed); stool(S4, 1250, C.stoolBlue); scooter(S4, 1380); binBag(S4, 1404, 12, 9, 7);
  blit(play, S4, gy - GY0);
  A.steam.push({ x: 1434, y: gy - 28, w: 20, h: 40 });

  // ground
  streetGround(play, 8, 1544, gy, h);
  streetGround(play, 1544, 1760, gy, h);
  room.puddles.push([140, 190], [600, 660], [1190, 1230]);
  for (const [a, b] of [[140, 190], [600, 660], [1190, 1230]]) for (let x = a; x <= b; x++) { const e = Math.min(x - a, b - x) < 3; for (let y = gy; y < gy + (e ? 2 : 4); y++) { play.px(x, y, C.puddle); play.aux(x, y, 1, 255); play.aux(x, y, 2, y - gy); } }

  // the sunken street (x 1264-1360, live wires): a ring hangs from a cable strung between the fish shop and the tower
  brokenPit(play, 158 * 8, 170 * 8, gy, 24, 3);
  play.cable(1208, 276, 1544, 268, 16, C.cable); play.cable(1208, 278, 1544, 270, 16, shade(C.cable, 0.7));
  for (const g of room.grapplePoints) ringMount(play, g.x, g.y, 286);
  paintSolids(room, play, (tx, ty) => {
    if (ty >= 48) return 'street';
    if (ty <= 0 || tx === 0 || tx === 219) return 'void';
    if (tx >= 62 && tx <= 108) return 'concrete';
    if (tx >= 111 && tx <= 130) return 'plaster';
    if (tx >= 137 && tx <= 150) return 'tile';
    return 'brick';
  });
  // hall roof slab: corrugated eave with a gutter
  for (let x = 496; x < 872; x++) { for (let j = 3; j < 16; j++) if ((x % 6) < 2) play.px(x, 240 + j, shade(D.concrete, 0.75)); }
  play.rect(496, 254, 376, 2, D.metalDark);
  // tall block face, fish-shop face, Hwa tower face
  blockFace(play, 888, 40, 1048, 256, 301, { lit: [[960, 100]], step: 26 });
  blockFace(play, 1096, 112, 1208, 256, 302, { off: 4 });
  kickWall(play, 1048, 40, 256, 1); kickWall(play, 1096, 112, 256, -1);
  hanziBoard(play, 1104, 230, 96, 16, 233, D.boardBlue, hex('#e0f0e8'), true);
  // the treasure spot on the fish-shop roof (x 1156, y 112): a rooftop shrine with two red paper lanterns
  play.rect(1146, 100, 20, 12, shade(D.boardRed, 1.2)); play.rect(1144, 98, 24, 2, shade(C.wood, 1.2)); play.rect(1150, 92, 12, 6, shade(C.wood, 0.9));
  play.rect(1142, 96, 28, 1, shade(C.wood, 1.4));
  for (const lx of [1132, 1180]) {
    play.rect(lx, 84, 1, 28, C.pole); play.rect(lx - 3, 84, 7, 1, C.pole);
    for (let j = 0; j < 7; j++) { const ww = j === 0 || j === 6 ? 3 : 5; play.rect(lx - (ww >> 1), 86 + j, ww, 1, hex('#e04030')); play.emit(lx - (ww >> 1), 86 + j, ww, 1, 220); }
    play.px(lx, 93, hex('#ffd060')); play.px(lx, 94, hex('#ffd060'));
  }
  hanziBoard(play, 900, 230, 136, 16, 234, D.boardRed, hex('#e0c890'));
  // Hwa tower: dark granite face with a huge red vertical sign, window bands, the shutter
  for (let y = 40; y < 328; y++) for (let x = 1560; x < 1760; x++) {
    if (y < 112 && x < 1576) continue;
    const band = ((y - 40) % 36) < 4;
    play.px(x, y, shade(band ? hex('#3a3840') : hex('#2a2830'), (0.85 + grime(x, y, 71) * 0.25) * (0.92 + hash2(x, y) * 0.08)));
  }
  for (let y = 60; y < 320; y += 36) for (let x = 1600; x < 1750; x += 16) { if (x > 1624 && x < 1662 && y < 200) continue; window_(play, x, y, (x === 1696 && y === 132), 900 + x + y); }
  const hwa = sign(play, 1640, 70, 15, 120, 251, NEON.red.tube, NEON.red.glow);
  A.flick.push({ x: 1646, y: 140, px: hwa[3], seed: 31 });
  // the half-closed shutter: slats from y 328 to 376, a dark gap of one tile under it, hazard edge on the bar
  for (let y = 328; y < 376; y++) for (let x = 1544; x < 1600; x++) { const ph = (y - 328) % 3; play.px(x, y, shade(ph === 0 ? shade(C.shutter, 1.18) : ph === 2 ? C.shutterDark : C.shutter, 0.85 + hash2(x, y) * 0.1)); }
  play.rect(1544, 372, 56, 4, shade(C.shutter, 0.7)); for (let x = 1544; x < 1600; x += 4) { play.px(x, 375, C.stripe); play.px(x + 1, 375, C.stripe); }
  play.rect(1544, 376, 56, 8, hex('#050508'));
  play.rect(1548, 320, 48, 6, shade(C.shutter, 0.7)); play.rect(1548, 320, 48, 1, shade(C.shutter, 1.2)); // roller housing
  play.rect(1556, 300, 30, 9, D.hazard); play.rect(1557, 301, 28, 7, hex('#2a2a26')); hanzi((qx, qy) => play.px(qx, qy, D.hazard), 1567, 302, 11);
  play.rect(1576, 294, 1, 6, D.metalDark); play.rect(1566, 292, 22, 2, D.metalDark);
  for (let i = 0; i < 20; i++) { play.px(1567 + i, 294, hex('#e8f4ff')); play.emit(1567 + i, 294, 1, 1, i % 7 === 3 ? 60 : 220); }
  // the tower's ledge steps (x 1544-1560 top at y 248, 1560-1576 at y 112): lit lips already; add brackets
  play.rect(1546, 248, 12, 1, hex('#a09cae'));
  for (let y = 112; y < 248; y += 24) { play.rect(1560, y, 1, 10, D.metalDark); }

  // front: dark foreground cables, a near lamp post silhouette
  front.cable(100, 30, 420, 40, 20, hex('#0c0c10')); front.cable(1200, 20, 1500, 30, 16, hex('#0c0c10'));
  const lights = [
    { id: 'bulbs', x: 260, y: 362, radius: 110, r: 1.5, g: 1.0, b: 0.55, haze: 0.8, flicker: 0.02 },
    { id: 'bulbs2', x: 100, y: 362, radius: 70, r: 1.3, g: 0.9, b: 0.5, haze: 0.6 },
    { id: 'hallsign', x: 686, y: 146, radius: 130, r: 1.5, g: 0.3, b: 1.05, haze: 0.9, flicker: 0.04 },
    { id: 'hall', x: 650, y: 266, radius: 120, r: 0.9, g: 1.1, b: 1.0, haze: 0.4, cone: 0.7, dirX: 0, dirY: 1 },
    { id: 'shaft', x: 1070, y: 150, radius: 140, r: 0.22, g: 1.15, b: 1.02, haze: 0.9 },
    { id: 'shrine', x: 1156, y: 92, radius: 70, r: 1.5, g: 0.45, b: 0.25, haze: 0.7, flicker: 0.03 },
    { id: 'tank', x: 1124, y: gy - 20, radius: 90, r: 0.2, g: 0.9, b: 0.85, haze: 0.6 },
    { id: 'hwa', x: 1648, y: 130, radius: 150, r: 1.5, g: 0.35, b: 0.25, haze: 0.9, flicker: 0.06 },
    { id: 'shutter', x: 1577, y: 296, radius: 80, r: 0.9, g: 1.1, b: 1.2, haze: 0.5, cone: 0.8, dirX: 0, dirY: 1, flicker: 0.08 },
    { id: 'corridor', x: 1680, y: 346, radius: 70, r: 0.8, g: 1.1, b: 1.0, haze: 0.5 },
    ...room.grapplePoints.map((g, i) => ringLight('ring' + i, g.x, g.y)),
    { id: 'window', x: 1700, y: 140, radius: 46, r: 0.6, g: 0.4, b: 0.2, haze: 0.2 },
  ];
  return finish(room, { ...layers, play, front }, lights, A, {
    drips: [[64, 168, 356, gy], [208, 312, 356, gy], [352, 456, 356, gy], [1420, 1528, 330, gy]],
    splash: [[64, 168, 343], [208, 312, 343], [352, 456, 343]],
  });
}

// ---------------------------------------------------------------------------------------------------------------
// m3 Gutter Run (240x40): the storm drain under the market. A cut-away ceiling (street, soil, conduits, the brick
// vault), three hanging culvert pipes to ground-dash under, two sewage trenches with live wires, a sparking cable,
// a teal work lamp, an amber hazard beacon, wall-jump shafts at both ends (the grate in m1, the Stacks).

function buildM3(room) {
  trimPatrol(room, 804, 0, 1040); // the lookout turns before the trench 2 lip
  const { w, h } = room;
  const gy = 37 * TILE; // 296
  const play = createLayer(w, h), front = createLayer(w, h);
  const layers = parallax(room, 0.2, 0.5, { fogAt: 0.5 });
  const A = { acs: [], drips: [], steam: [], gush: [], flags: [], flick: [], beacons: [], fish: [] };

  // back wall of the tunnel (y 144-296) and both shafts: wet brick vault with concrete arch ribs every 128 px,
  // a slime line at the high-water mark, outfall grates, conduits, ladders and old stencils
  wallBrick(play, 0, w, 0, h, 301);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; const c = [play.albedo[i], play.albedo[i + 1], play.albedo[i + 2]];
    const v = y < 150 ? 0.85 : 1.0 + (y - 150) / 146 * 0.1;
    play.px(x, y, shade(mix(c, hex('#2a3034'), 0.2), v));
  }
  for (let x = 96; x < w - 64; x += 128) {
    for (let y = 144; y < gy; y++) { play.rect(x, y, 10, 1, shade(D.concrete, 0.95 + hash2(x, y) * 0.1)); play.px(x, y, shade(D.concreteHi, 0.9)); play.px(x + 9, y, shade(D.concrete, 0.6)); }
    for (let k = 0; k < 10; k++) { const ax = x - 54 + k * 12, ay = 150 + Math.round(Math.abs(k - 4.5) ** 2 * 0.35); play.rect(ax, ay, 12, 2, shade(D.concrete, 0.8)); } // arch springing
  }
  for (let x = 0; x < w; x++) { const sy = 252 + Math.round(Math.sin(x * 0.05) * 2 + hash2(x, 1) * 2); for (let y = sy; y < gy; y++) play.px(x, y, mix([play.albedo[(y * w + x) * 4], play.albedo[(y * w + x) * 4 + 1], play.albedo[(y * w + x) * 4 + 2]], D.slime, 0.45 + (y - sy) * 0.01)); play.px(x, sy, D.slimeHi); }
  // conduits along the back wall
  for (const [cy, col] of [[170, hex('#3a4248')], [176, hex('#4a3a30')], [214, hex('#2e3a34')]]) { play.rect(0, cy, w, 3, col); play.rect(0, cy, w, 1, shade(col, 1.4)); for (let x = 20; x < w; x += 64) play.rect(x, cy - 1, 3, 5, D.metalDark); }
  // outfall grates (round culverts in the back wall) that dribble water
  for (const ox of [180, 520, 860, 1300, 1660]) {
    for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) { const d = Math.hypot(i, j); if (d < 12) play.px(ox + i, 236 + j, d > 10 ? shade(D.concreteHi, 0.8) : shade(hex('#08090a'), 1 + hash2(i, j) * 0.4)); }
    for (let i = -9; i <= 9; i += 3) play.rect(ox + i, 226, 1, 20, shade(D.metal, 0.6));
    for (let j = 0; j < 30; j++) play.px(ox + Math.round(Math.sin(j * 0.5)), 248 + j, D.slimeHi, 120);
    A.gush.push({ x: ox, y: 247, len: gy - 247 });
  }
  // rungs and stencils
  const stencil = (x, y, s) => { drawStencil(play, x, y, s); };
  stencil(620, 196, 'M3'); stencil(1580, 196, 'S1'); stencil(110, 200, 'M1');
  scribble(play, 700, 232, 40, 2, hex('#6a4a7a'), 3, 160); scribble(play, 1450, 230, 50, 2, hex('#4a6a7a'), 5, 160);

  // the cut-away ceiling: street surface, soil with stones and roots, utility pipes, the brick vault
  const ceil = (tx, ty) => ty <= 17 && tx >= 8 && tx <= 231;
  for (let y = 8; y < 144; y++) for (let x = 64; x < 1856; x++) {
    let c;
    if (y < 14) c = shade(C.asphalt, 0.7 + hash2(x, y) * 0.2);
    else if (y < 30) c = shade(hex('#2a2620'), 0.8 + hash2(x >> 1, y >> 1) * 0.3);
    else if (y < 108) {
      c = shade(hex('#221e1c'), 0.7 + grime(x, y, 91) * 0.35);
      if (hash2(x >> 2, y >> 2) > 0.93) c = shade(hex('#3a3634'), 0.9 + hash2(x, y) * 0.2); // stones
    } else c = shade(brickC(x, y, 41), 0.85);
    play.px(x, y, c);
  }
  // utility pipes in the soil (coloured), a gas main and a fibre bundle
  for (const [py, col, d] of [[44, hex('#5a4a2a'), 6], [60, hex('#2e4a5a'), 4], [76, hex('#5a2a2a'), 5], [92, hex('#3a3a40'), 8]]) {
    for (let x = 64; x < 1856; x++) for (let j = 0; j < d; j++) play.px(x, py + j, shade(col, j === 0 ? 1.3 : j === d - 1 ? 0.6 : 0.95 + hash2(x, j) * 0.1));
    for (let x = 100; x < 1856; x += 160) play.rect(x, py - 1, 4, d + 2, shade(col, 1.15));
  }
  // manhole chimneys up to the street (darker columns) and the street surface line
  for (const mx of [420, 980, 1540]) { for (let y = 14; y < 108; y++) for (let x = mx; x < mx + 20; x++) play.px(x, y, shade(brickC(x, y, 7), 0.6)); for (let y = 20; y < 108; y += 6) play.rect(mx + 4, y, 12, 1, D.metalDark); play.rect(mx - 2, 8, 24, 4, shade(D.metal, 0.6)); }
  play.rect(64, 8, 1792, 1, shade(C.curb, 1.1));
  // vault arches along the tunnel top (y 108-144): voussoirs and keystones per bay
  for (let x = 32; x < w; x += 128) {
    for (let k = -60; k <= 60; k++) { const ay = 132 - Math.round(Math.sqrt(Math.max(0, 3600 - k * k)) * 0.22); play.px(x + k, ay, shade(D.concreteHi, 0.85)); play.px(x + k, ay + 1, shade(D.concrete, 0.6)); }
    play.rect(x - 3, 116, 7, 6, shade(D.concreteHi, 0.9));
  }

  // hanging culvert pipes (solid x 240-280, 960-1008, 1376-1416, y 144-288): corrugated steel with bands, rusted lip,
  // hazard stripes at the bottom so the low gap reads; water dribbles off the lip
  const pipes = [[240, 280], [960, 1008], [1376, 1416]];
  for (const [a, b] of pipes) A.gush.push({ x: a + 3, y: 288, len: 8 }, { x: b - 4, y: 288, len: 8 });

  // ground: concrete walkway with a lit wet lip, the trenches with sewage and live wires
  for (let y = gy; y < h; y++) for (let x = 8; x < w - 8; x++) {
    const n = hash2(x, y);
    let c = y === gy ? shade(D.concreteHi, 1.35) : y < gy + 3 ? shade(D.concrete, 1.05 - (y - gy) * 0.1) : shade(D.concrete, (0.55 + n * 0.12) * (1 - (y - gy) / 40));
    if (y > gy + 2 && (x % 32) === 0) c = shade(c, 0.6);
    play.px(x, y, c);
  }
  play.wet(8, gy, w - 16, 2, 160, gy);
  for (const [a, b] of [[400, 488], [1120, 1224]]) {
    for (let y = gy; y < 312; y++) for (let x = a; x < b; x++) play.px(x, y, y < 304 ? shade(hex('#0e1012'), 1 + hash2(x, y) * 0.3) : shade(D.sewage, 0.9 + 0.2 * Math.sin(x * 0.3)));
    play.wet(a, 304, b - a, 8, 220, 304);
    for (let x = a; x < b; x += 2) play.px(x, 304, D.slimeHi);
    // hazard chevrons on the trench lips
    for (const ex of [a - 10, b + 2]) for (let i = 0; i < 8; i++) if (((i >> 1) & 1) === 0) { play.px(ex + i, gy + 1, D.hazard); play.px(ex + i, gy + 2, D.hazard); }
  }
  // puddle on the walkway (x 560-648)
  for (let x = 560; x <= 648; x++) { const e = Math.min(x - 560, 648 - x) < 3; for (let y = gy; y < gy + (e ? 2 : 4); y++) { play.px(x, y, C.puddle); play.aux(x, y, 1, 255); play.aux(x, y, 2, y - gy); } }
  // the sparking ceiling cable (hazard tiles at row 18): a torn bundle hanging off the vault
  for (let k = 0; k < 4; k++) play.cable(712 + k * 3, 144, 816 - k * 2, 144, 4 + k, k % 2 ? hex('#2a2a30') : hex('#1a1a20'));
  play.rect(716, 141, 4, 4, D.metalDark); play.rect(808, 141, 4, 4, D.metalDark);
  // the teal work lamp on a tripod by the puddle, the amber hazard beacon at trench two, a cage lamp in each shaft
  {
    const lx = 676, ly = gy - 34;
    play.line(lx, ly + 4, lx - 8, gy, C.pole); play.line(lx, ly + 4, lx + 8, gy, C.pole); play.line(lx, ly + 4, lx, gy, shade(C.pole, 0.8));
    play.rect(lx - 5, ly - 2, 10, 6, D.metalDark); play.rect(lx - 4, ly + 3, 8, 1, hex('#bff8f0')); play.emit(lx - 4, ly + 3, 8, 1, 255);
    play.line(lx, gy - 2, lx + 30, gy - 1, C.cable);
    for (let k = 0; k < 2; k++) { play.rect(lx + 16 + k * 12, gy - 6, 10, 6, shade(D.hazard, 0.6)); play.rect(lx + 16 + k * 12, gy - 6, 10, 1, D.hazard); }
  }
  { const bx = 1236; play.rect(bx, gy - 10, 6, 10, D.metalDark); play.rect(bx + 1, gy - 14, 4, 4, hex('#a06010')); A.beacon = { x: bx + 3, y: gy - 12 }; }
  cageLamp(play, 36, 172, 20, hex('#ffc890')); cageLamp(play, 1884, 172, 20, hex('#c8f0e0'));
  for (const [lx, col] of [[330, hex('#ffc890')], [1080, hex('#ffc890')], [1580, hex('#c8f0e0')]]) cageLamp(play, lx, 176, 30, col);
  // street light leaking down the manhole chimneys: specks of sodium in the dark soil
  // (painted after paintSolids below)
  // light falling down the entry shaft from the m1 grate, and down the exit shaft from the Stacks
  for (const [sx, col] of [[16, hex('#5a4a30')], [1856, hex('#2e4a48')]]) for (let y = 0; y < 140; y += 1) for (let x = sx; x < sx + 48; x++) if (hash2(x, y) < 0.03 + (1 - y / 140) * 0.05) play.px(x, y, col, 120);

  paintSolids(room, play, (tx, ty) => {
    if (ty >= 37) return 'concrete';
    if (pipes.some(([a, b]) => tx * 8 >= a && tx * 8 < b) && ty >= 18) return 'pipe';
    if (ceil(tx, ty)) return 'vault';
    if (ty === 0 || tx === 0 || tx === 239) return 'void';
    return 'brick';
  });
  // repaint the cut-away ceiling over the material fill (keep its occlusion), then the culvert pipes' detail
  for (let y = 8; y < 144; y++) for (let x = 64; x < 1856; x++) {
    const k = (y * w + x) * 4;
    // dim the mass deeper from the tunnel: falloff to near-black above the vault
    const fall = Math.max(0.3, Math.min(1, 1 - (136 - y) / 110));
    const c = [play.albedo[k] * fall, play.albedo[k + 1] * fall, play.albedo[k + 2] * fall];
    play.albedo[k] = c[0]; play.albedo[k + 1] = c[1]; play.albedo[k + 2] = c[2];
  }
  for (let y = 136; y < 144; y++) for (let x = 64; x < 1856; x++) { if (pipes.some(([a, b]) => x >= a && x < b)) continue; play.px(x, y, shade(brickC(x, y, 41), 0.75)); }
  play.rect(64, 143, 1792, 1, shade(D.concreteHi, 0.7));
  // street light leaking down the manhole chimneys: a dithered sodium beam through the grate holes, dust in it
  for (const mx of [420, 980, 1540]) {
    for (let y = 9; y < 108; y++) for (let x = mx + 1; x < mx + 19; x++) {
      const t = 1 - y / 120, c = Math.abs(x - mx - 10) / 10;
      if (bayer(x, y) < t * (1 - c) * 0.7) { play.px(x, y, shade(hex('#c89058'), 0.5 + t * 0.5)); play.emit(x, y, 1, 1, Math.floor(40 + t * 90)); }
      else if (hash2(x * 3, y) < 0.04) { play.px(x, y, hex('#e8c080')); play.emit(x, y, 1, 1, 200); }
    }
    for (let i = 0; i < 20; i += 3) { play.rect(mx + i, 8, 2, 2, hex('#ffd890')); play.emit(mx + i, 8, 2, 2, 255); } // grate holes
    for (let y = 100; y < 136; y++) play.px(mx + 10, y, shade(hex('#c89058'), 0.3), 140); // drip line onto the vault
  }
  // the street above: wet asphalt surface catching a passing sign colour, kerb drains
  for (let x = 64; x < 1856; x++) { const g = Math.sin(x * 0.011) * 0.5 + 0.5; if (g > 0.75) { play.px(x, 9, mix(shade(C.asphalt, 0.8), hex('#a04a90'), (g - 0.75) * 2)); play.emit(x, 9, 1, 1, Math.floor((g - 0.75) * 300)); } }
  for (const [a, b] of pipes) {
    for (let y = 144; y < 288; y++) for (let x = a; x < b; x++) {
      const u = (x - a) / (b - a), round = 0.55 + Math.sin(u * Math.PI) * 0.6;
      const corr = (y % 6) < 2 ? 0.82 : 1;
      play.px(x, y, shade(hex('#4a4e54'), round * corr * (0.9 + hash2(x, y) * 0.1)));
    }
    for (let y = 160; y < 288; y += 36) { play.rect(a, y, b - a, 2, shade(D.metal, 0.8)); play.rect(a + 2, y + 2, 2, 2, D.metalDark); }
    for (let x = a; x < b; x++) { play.px(x, 286, D.hazard); play.px(x, 287, ((x >> 2) & 1) ? D.hazard : hex('#1a1a18')); }
    for (let k = 0; k < 6; k++) streak(play, a + 3 + k * 6, 180 + (k % 3) * 20, 40, 120, C.rust);
  }

  kickWall(play, 16, 8, 140, 1); kickWall(play, 64, 8, 140, -1); kickWall(play, 1856, 8, 140, 1); kickWall(play, 1904, 8, 140, -1);
  // painted dash-jump chevrons before trench 1 (the dash colour): "this one needs more than a jump". Trench 2 has a ring.
  for (const tx of [356]) for (let k = 0; k < 3; k++) for (let j = 0; j < 7; j++) {
    const xx = tx + k * 8 + (j < 4 ? j : 6 - j), yy = 236 + j;
    for (const dx of [0, 1]) { play.px(xx + dx, yy, hex('#ff5ac8')); play.emit(xx + dx, yy, 1, 1, 150); }
  }
  for (const g of room.grapplePoints) ringMount(play, g.x, g.y, 144); // chained from the vault over trench 2
  front.cable(300, 150, 560, 154, 10, hex('#0a0a0c')); front.cable(1250, 150, 1500, 152, 12, hex('#0a0a0c'));
  const lights = [
    { id: 'grate', x: 40, y: 4, radius: 220, r: 1.5, g: 0.95, b: 0.5, haze: 0.8, cone: 0.35, dirX: 0.05, dirY: 1 },
    { id: 'shaftL', x: 36, y: 174, radius: 80, r: 1.3, g: 0.9, b: 0.5, haze: 0.6 },
    { id: 'work', x: 676, y: gy - 31, radius: 200, r: 0.25, g: 1.15, b: 1.05, haze: 0.8, cone: 0.45, dirX: 0.1, dirY: 1 },
    { id: 'spark', x: 764, y: 148, radius: 90, r: 0.7, g: 0.85, b: 1.4, haze: 0.9, flicker: 0.5 },
    { id: 'bay1', x: 330, y: 178, radius: 120, r: 1.4, g: 0.95, b: 0.55, haze: 0.6, flicker: 0.02 },
    { id: 'bay2', x: 1080, y: 178, radius: 120, r: 1.4, g: 0.95, b: 0.55, haze: 0.6 },
    { id: 'bay3', x: 1580, y: 178, radius: 120, r: 0.35, g: 1.1, b: 1.0, haze: 0.6 },
    { id: 'beacon', x: 1239, y: gy - 12, radius: 130, r: 1.6, g: 0.8, b: 0.2, haze: 0.8 },
    { id: 'shaftR', x: 1884, y: 174, radius: 90, r: 0.5, g: 1.1, b: 1.0, haze: 0.6 },
    ...room.grapplePoints.map((g, i) => ringLight('ring' + i, g.x, g.y)),
    { id: 'exit', x: 1880, y: 4, radius: 220, r: 0.3, g: 0.9, b: 0.9, haze: 0.7, cone: 0.35, dirX: -0.05, dirY: 1 },
  ];
  A.extra = (put, t) => {
    // the beacon's rotating amber flash
    const b = A.beacon, ph = (t * 1.2) % 1;
    if (ph < 0.5) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) put(b.x + i, b.y + j, [255, 190, 60], 255, 255);
    // sparks dripping off the torn cable
    for (let k = 0; k < 5; k++) { const ph2 = (t * 1.3 + k * 0.21) % 1; if (hash2(k, Math.floor(t * 1.3 + k * 0.21)) < 0.5) put(730 + k * 17, 150 + ph2 * ph2 * 120, [255, 230, 140], 255 * (1 - ph2), 255); }
  };
  return finish(room, { ...layers, play, front }, lights, A, {
    ambient: [0.11, 0.115, 0.14], sky: [0.01, 0.012, 0.016], indoor: true,
    drips: [[300, 560, 144, gy], [1240, 1500, 144, gy], [24, 60, 0, gy]],
  });
}

// Stencilled letters (pixel font, faded paint).
function drawStencil(L, x, y, s) {
  for (let k = 0; k < s.length; k++) {
    const g = STENCIL[s[k]]; if (!g) continue;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === '1') L.rect(x + k * 9 + i * 2, y + j * 2, 2, 2, hex('#8a8670'), 150);
  }
}
const STENCIL = { M: '101111111101101', S: '011100010001110', 1: '010110010010111', 3: '110001010001110' };

// ---------------------------------------------------------------------------------------------------------------

export function dress(room, id) {
  if (id === 'm1') return buildM1(room);
  if (id === 'm2') return buildM2(room);
  if (id === 'm3') return buildM3(room);
  return dressFallback(room, id);
}

import { dressRoom } from './dress.js';
function dressFallback(room, id) { return dressRoom(room, 'market', { seed: id.charCodeAt(1) * 13 + id.charCodeAt(0) }); }
