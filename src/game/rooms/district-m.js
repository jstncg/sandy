// Gom Market district art (m1 Gom Market Gate, m2 Night Stalls, m3 Gutter Run; stage 1 rooms m4-m6 from Justin's drawings). Owned by the Gom Market builder
// (docs/DISTRICT-BUILD.md). Collision comes from docs/blockouts/m*.txt and is never changed here: this file only
// paints what each tile already is (street, building mass, fire escape, awning, drain) and adds lights and life.
// Look: the approved market detail pass. 1 to 3 key lights per screen, everything else falls to near-black, every
// walkable surface has a lit wet lip, dense small readable things on every wall.
import { TILE, W, H, ART, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer, drawText } from '../../engine/painter.js';
import { brickAt, tileAt, plasterAt, concreteAt, asphaltAt } from './hires.js';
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
function strip(w) { return createLayer(w, GY0 + 48, ART); }
function blit(dst, src, dy) { dst.blitFrom(src, 0, dy); }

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
  const far = cityFar(fw, fh, opts.seed || 91), mid = cityMid(mw, mh, (opts.seed || 91) + 7);
  // far: the lower half of the distant towers sinks into lit haze (emissive, pale lavender)
  const haze = opts.haze || hex('#6a4e78');
  far.remap(0, 0, fw, fh, (c, u, v, X, Y) => {
    const t = Math.max(0, Math.min(1, (v - fh * (opts.fogAt ?? 0.45)) / (fh * 0.5)));
    if (t <= 0 || c[3] !== 255) return null;
    const f = t * (0.55 + 0.45 * bayer(X, Y)) * (0.8 + 0.2 * Math.sin(u * 0.02 + v * 0.05));
    return [...mix(shade(c, 2.4), haze, Math.min(0.85, f)), 250];
  });
  // mid: a dithered fog band at the foot of the towers (dark, lit only by ambient: depth without brightness)
  const fogY = Math.floor(mh * (opts.midFogAt ?? 0.62));
  const fogC = hex('#3a3448');
  mid.remap(0, fogY, mw, mh, (c, u, v, X, Y) => {
    if (c[3] !== 255) return null;
    const t = Math.min(1, (v - fogY) / (mh * 0.3));
    return t * 0.7 > bayer(X, Y) ? mix(c, fogC, 120 / 255) : null;
  });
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
    if (m === 'skip') continue; // an unseen collision tile (m6's lid over the canal): the sky shows through
    const x0 = tx * TILE, y0 = ty * TILE;
    // distance in tiles to open air (for falloff into the mass)
    let depth = 4;
    for (let k = 1; k < 4; k++) if (!T(tx, ty - k) || !T(tx, ty + k) || !T(tx - k, ty) || !T(tx + k, ty)) { depth = k; break; }
    if (L.s > 1 && MAT_HI[m]) L.fill(x0, y0, x0 + TILE, y0 + TILE, (u, v) => MAT_HI[m](u, v, depth));
    else for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const px = x0 + i, py = y0 + j;
      L.px(px, py, MAT[m] ? MAT[m](px, py, depth) : MAT.void(px, py, depth));
    }
    L.occlude(x0, y0, TILE, TILE);
  }
  // lips and rims, after the fill so they sit on top
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    if (T(tx, ty) !== 1 || isDoor.has(tx + ',' + ty)) continue;
    const m = matAt(tx, ty), x0 = tx * TILE, y0 = ty * TILE;
    if (m === 'void' || m === 'sky' || m === 'skip') continue;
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

// The same materials per art px (art-scale layers): every brick, tile, pour line and form-tie hole has 1 art px edges.
const PAL_M = { mortar: D.mortar, brickA: D.brickA, brickB: D.brickB, brickC: hex('#2b2630'), brickD: hex('#40343a'), stain: D.stain,
  plaster: D.plaster, plasterB: hex('#35343c'), tileA: hex('#4a464c'), tileB: hex('#3c3a42'), grout: hex('#2c2a32') };
const MAT_HI = {
  street: (u, v, d) => shade(asphaltAt(u, v, C.asphalt), 1 - d * 0.06),
  brick: (u, v, d) => shade(brickAt(u, v, 5, PAL_M), 1.12 - d * 0.12),
  plaster: (u, v, d) => shade(plasterAt(u, v, 9, PAL_M), 1.1 - d * 0.12),
  tile: (u, v, d) => shade(tileAt(u, v, 3, PAL_M), 1.1 - d * 0.12),
  concrete: (u, v, d) => shade(concreteAt(u, v, 31, D.concrete), 1.12 - d * 0.14),
  vault: (u, v, d) => shade(brickAt(u, v, 13, PAL_M), 0.95 - d * 0.14),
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
    drainPipe(L, b.x1 - 5, y0 + 2, gy); pop(L, b.x1 - 7, y0 + 2, 8, gy - y0 - 2);
  }
  const nearest = ([px, py]) => wins.reduce((best, w) => (Math.hypot(w.x - px, w.y - py) < Math.hypot(best.x - px, best.y - py) ? w : best), wins[0]);
  for (const p of opts.lit || []) if (wins.length) nearest(p).lit = true;
  if (opts.tv && wins.length) nearest(opts.tv).tv = true;
  for (const w of wins) {
    window_(L, w.x, w.y, !!w.lit, w.seed);
    if (!w.lit && !w.tv && hash2(w.seed, 5) < 0.17) dimWindow(L, w.x, w.y, w.seed);
    if (w.tv) {
      L.rect(w.x, w.y, 10, 12, shade(D.glass, 0.7)); L.rect(w.x + 5, w.y, 1, 12, D.frame);
      L.rect(w.x + 1, w.y + 8, 8, 4, hex('#1e1a20')); L.rect(w.x + 3, w.y + 6, 2, 2, hex('#141216'));
      out.tv = { x: w.x, y: w.y };
    }
    pop(L, w.x - 2, w.y + 12, 14, 1);
    if (!w.lit && !w.tv && hash2(w.x, w.y) < 0.22) { const hh = hash2(w.y, w.x), ax = w.x + (hh < 0.5 ? 12 : -18), ay = w.y + (hh < 0.3 ? 15 : 2); out.acs.push(acBox(L, ax, ay, w.seed, hh < 0.12 ? false : true)); pop(L, ax - 1, ay, 19, 15); }
  }
  out.acs = out.acs.filter((a, i) => i % 3 === 0); // animate a few fans only
  // every wall carries small things: conduit between the window rows, posters at street level, grime, cracks
  const avoid = wins.map((w) => [w.x - 3, w.y - 3, w.x + 14, w.y + 16]).concat(opts.noWin || []);
  for (const b of blds) dressWall(L, b.x0 + 2, b.x1 - 2, b.roof + 4, gy, b.x0 * 3 + 1, { avoid, runYs: floors.filter((f) => f + 20 > b.roof + 20 && f + 20 < gy - 70).map((f) => f + 20).filter((f, i) => i % 2 === 0) });
  return out;
}

// Mark painted things that stick out of a wall (AC units, conduit, sills, boards) as objects, not back wall: the
// renderer then lights them fully (back wall gets about half), so they read as rim-lit shapes in the dark.
function pop(L, x, y, w, h, v = 4) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const px = x + i, py = y + j; if (px < 0 || py < 0 || px >= L.w || py >= L.h) continue;
    if (L.get(px, py)[3]) L.auxMax(px, py, 1, v);
  }
}

// A dark window with someone still up behind the curtain: a faint warm (or TV-blue) glow on the glass. Emissive only,
// no light: the reference's many small dim windows without adding light sources.
function dimWindow(L, x, y, seed) {
  const cool = hash2(seed, 9) < 0.25, col = cool ? hex('#5a7aa8') : hex('#a8703c'), e = 18 + Math.floor(hash2(seed, 11) * 20);
  L.remap(x, y, x + 10, y + 12, (c, u, v) => (Math.floor(u) - x === 5 ? null : mix(c, shade(col, 0.6 + (1 - (v - y) / 12) * 0.4), 0.55)));
  for (let j = 0; j < 12; j++) for (let i = 0; i < 10; i++) if (i !== 5) L.aux(x + i, y + j, 0, e);
}

// Building mass in the play plane (solid tiles): its face gets windows, slabs, AC units and a parapet with a lit lip.
function blockFace(L, x0, y0, x1, y1, seed, opts = {}) {
  const r = rng(seed);
  for (let fy = y0 + 18; fy < y1 - 14; fy += 30) {
    L.rect(x0 + 2, fy - 5, x1 - x0 - 4, 1, shade(C.concrete, 1.2)); L.rect(x0 + 2, fy - 4, x1 - x0 - 4, 1, shade(C.concrete, 0.7));
    for (let wx = x0 + 6 + (opts.off || 0); wx < x1 - 14; wx += opts.step || 22) {
      if (opts.skip && opts.skip(wx, fy)) continue;
      const lit = opts.lit && opts.lit.some(([a, b]) => Math.abs(a - wx) < 12 && Math.abs(b - fy) < 16);
      window_(L, wx, fy, lit, seed + wx + fy);
      if (!lit && hash2(wx, fy + seed) < 0.12) dimWindow(L, wx, fy, seed + wx);
      pop(L, wx - 2, fy + 12, 14, 1);
      if (r() < 0.25) { const ax = wx + (r() < 0.5 ? 11 : -17); acBox(L, ax, fy + 14, r.int(1, 99), true); pop(L, ax - 1, fy + 14, 19, 15); }
    }
    // conduit run under each window row, clamps every 12 px
    if (fy + 16 < y1 - 6) { const cy = fy + 17; L.rect(x0 + 2, cy, x1 - x0 - 4, 1, hex('#4a4e54')); L.rect(x0 + 2, cy + 1, x1 - x0 - 4, 1, hex('#2a2c30')); for (let x = x0 + 6; x < x1 - 4; x += 12) L.rect(x, cy - 1, 1, 3, D.metalDark); }
  }
  for (let x = x0 + 3; x < x1 - 3; x += 4 + Math.floor(hash2(x, seed) * 5)) streak(L, x, y0 + 2, 10 + Math.floor(hash2(x, seed + 1) * 40), 60);
  if (opts.pipe !== false) drainPipe(L, x1 - 6, y0 + 3, y1, hex('#44484a'));
}


// A vertical fluorescent tube in a conduit cage on a wall: lights a shaft without looking like a sign or a lantern spot.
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

// ---------------------------------------------------------------------------------------------------------------
// Dec 3 detail pass helpers (Katana Zero-style action game): denser walls, deeper backgrounds, fewer lights.

// Where a paper lantern hangs (old grapple spots; main.js draws the lantern and its wire from y-16): a steel bracket
// off a wall, or a drop from a cable or a vault chain. Nothing here reads as a hook point.
function lanternHang(L, g, from) {
  const tx = g.x, ty = g.y - 16;
  if (from.wallX !== undefined) { // a cantilever bracket off a wall face at wallX
    const ax = from.wallX, dir = tx > ax ? 1 : -1;
    L.rect(Math.min(ax, tx), ty - 1, Math.abs(tx - ax) + 1, 1, shade(D.metal, 0.9));
    L.rect(Math.min(ax, tx), ty, Math.abs(tx - ax) + 1, 1, shade(D.metalDark, 0.8));
    L.line(ax, ty + 8, ax + dir * Math.min(10, Math.abs(tx - ax) - 2), ty, shade(D.metalDark, 1.2)); // brace
    L.rect(ax - (dir > 0 ? 0 : 2), ty - 3, 3, 12, hex('#1e1e24')); L.px(ax + (dir > 0 ? 1 : -1), ty - 2, D.metal); L.px(ax + (dir > 0 ? 1 : -1), ty + 7, D.metal); // wall plate + bolts
    L.px(tx, ty + 1, shade(D.metal, 1.3)); // eye the lantern wire hangs from
  } else { // a plain wire dropping from y = from.topY (a cable, a beam, the vault)
    for (let y = from.topY; y <= ty; y++) L.px(tx, y, hex('#2a2830'));
    L.rect(tx - 1, from.topY, 3, 2, D.metalDark);
  }
}

// Background city, far layer: dark sky glow over two depths of towers with many tiny dim windows (emissive, no light),
// a few distant rooftop signs. Copies no real skyline.
function cityFar(w, h, seed) {
  const L = createLayer(w, h, ART), r = rng(seed);
  const s0 = hex('#0c0a14'), s1 = hex('#3a2a4c'), s2 = hex('#5a3a5a');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = Math.min(1, y / (h * 0.55)), q = t * 6, lo = Math.floor(q), tt = (lo + (q - lo > bayer(x, y) ? 1 : 0)) / 6;
    L.set(x, y, tt < 0.7 ? mix(s0, s1, tt / 0.7) : mix(s1, s2, (tt - 0.7) / 0.3), 250);
  }
  // depth 3: thin far towers, 1 px windows
  for (let x = -4; x < w;) {
    const bw = r.int(8, 22), top = r.int(Math.floor(h * 0.12), Math.floor(h * 0.42)), c = shade(hex('#16121e'), 0.9 + r() * 0.3);
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) L.set(x + i, y, shade(c, i === 0 ? 1.25 : 1), 255);
    for (let wy = top + 3; wy < h; wy += 3) for (let wx = x + 2; wx < x + bw - 1; wx += 2) {
      const v = hash2(wx * 7 + seed, wy * 3);
      if (v < 0.09) L.set(wx, wy, v < 0.015 ? hex('#8aa6c8') : shade(hex('#c89058'), 0.6 + v * 4), 250);
    }
    if (r() < 0.25) { L.rect(x + (bw >> 1), top - 10, 1, 10, c); L.set(x + (bw >> 1), top - 11, hex('#ff3040'), 250); }
    x += bw + r.int(0, 4);
  }
  // depth 2.5: wider blocks in front, 2x1 windows, some with stacked signs
  for (let x = r.int(-20, 0); x < w;) {
    const bw = r.int(18, 44), top = r.int(Math.floor(h * 0.3), Math.floor(h * 0.6)), c = shade(hex('#120f1a'), 0.85 + r() * 0.3);
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) L.set(x + i, y, shade(c, i === 0 ? 1.4 : (y - top) % 9 === 0 ? 1.12 : 1), 255);
    for (let wy = top + 3; wy < h; wy += 4) for (let wx = x + 2; wx < x + bw - 2; wx += 3) {
      const v = hash2(wx * 5 + 1, wy * 11 + seed);
      if (v < 0.08) { const wc = v < 0.012 ? hex('#a0c0e0') : hex('#d89860'); L.set(wx, wy, shade(wc, 0.7), 250); L.set(wx + 1, wy, shade(wc, 0.55), 250); }
    }
    if (r() < 0.3 && bw > 24) { // a distant vertical sign on the block's corner
      const sx = x + r.int(2, bw - 6), sy = top + r.int(4, 16), tc = r.pick([hex('#ff4fc8'), hex('#3fe0d0'), hex('#ff6040'), hex('#ffb35c')]);
      L.rect(sx - 1, sy - 1, 5, 22, hex('#0c0a10'));
      for (let k = 0; k < 3; k++) hangulSyllable((px, py) => L.set(px, py, shade(tc, 0.75), 250), sx, sy + k * 7, 3, 5, sx * 3 + k);
    }
    x += bw + r.int(2, 18);
  }
  return L;
}

// Background city, mid layer: tower blocks with floor slabs, many small dim windows (a few emissive), AC boxes,
// scaffolds with a sign board on them, roof tanks and cables between towers. Lit softly by room lights only.
function cityMid(w, h, seed) {
  const L = createLayer(w, h, ART), r = rng(seed);
  const tops = [];
  for (let x = r.int(-30, -4); x < w;) {
    const bw = r.int(34, 84), top = r.int(6, Math.floor(h * 0.32));
    const c = shade(r.pick([hex('#2a2634'), hex('#2c2830'), hex('#26262e')]), 0.8 + r() * 0.3);
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) {
      let k = (0.88 + hash2(x + i, y) * 0.12) * (0.85 + grime(x + i, y, seed) * 0.3);
      if (i < 1) k = 1.4; else if (i > bw - 3) k = 0.7;
      if ((y - top) % 14 === 0) k *= 1.2; else if ((y - top) % 14 === 1) k *= 0.75;
      L.px(x + i, y, shade(c, k));
    }
    // windows: 3x3 openings in rows; most dark with a sill line, ~9% dimly lit (emissive), one or two TV-blue
    for (let wy = top + 4; wy < h - 6; wy += 5) for (let wx = x + 3; wx < x + bw - 4; wx += 4) {
      const v = hash2(wx * 3 + seed, wy * 7);
      if (v < 0.075) {
        const wc = v < 0.01 ? hex('#7aa0d0') : v < 0.04 ? hex('#c88848') : hex('#8a5a38');
        L.set(wx, wy, shade(wc, 0.95), 250); L.set(wx + 1, wy, wc, 250); L.set(wx, wy + 1, shade(wc, 0.7), 250); L.set(wx + 1, wy + 1, shade(wc, 0.8), 250);
      } else {
        L.rect(wx, wy, 2, 2, shade(c, 0.45)); L.rect(wx, wy + 2, 2, 1, shade(c, 1.25));
        if (v > 0.93) L.rect(wx + 2, wy, 3, 2, shade(hex('#5a5a62'), 0.75)); // AC box
        if (v > 0.975) for (let j = 3; j < 9; j++) L.px(wx + 3, wy + j, shade(c, 0.6)); // drip stain
      }
    }
    // roofline clutter
    if (r() < 0.6) waterTank(L, x + r.int(4, Math.max(5, bw - 22)), top, r.int(10, 16), r.int(7, 10), shade(c, 1.15));
    if (r() < 0.45) { const ax = x + r.int(4, bw - 4); L.rect(ax, top - 16, 1, 16, shade(c, 1.2)); for (let j = top - 14; j < top; j += 5) L.rect(ax - 2, j, 5, 1, shade(c, 1.2)); L.set(ax, top - 17, hex('#ff3040'), 250); }
    // scaffold with a sign board on a few blocks (the sign is emissive and dim: glows without lighting anything)
    if (r() < 0.35 && bw > 44) {
      const sx = x + r.int(6, bw - 36), sy = top + r.int(6, 40), sw = 28, sh = 11, tc = r.pick([hex('#ff6ad0'), hex('#5fe8d8'), hex('#ffc070'), hex('#ff7060')]);
      for (let k = 0; k < 3; k++) { L.rect(sx + k * 14, sy - 6, 1, sh + 20, shade(c, 1.5)); }
      for (let j = sy - 6; j < sy + sh + 14; j += 6) { L.rect(sx, j, 29, 1, shade(c, 1.4)); L.line(sx, j, sx + 14, j + 6, shade(c, 1.2)); }
      L.rect(sx - 1, sy - 1, sw + 2, sh + 2, hex('#100e14'));
      for (let k = 0; k < 3; k++) hangulSyllable((px, py) => L.set(px, py, shade(tc, 0.8), 250), sx + 2 + k * 9, sy + 2, 7, 7, seed + sx + k);
    }
    tops.push([x, x + bw, top]);
    x += bw + r.int(3, 14);
  }
  // cables between neighbouring towers
  for (let k = 0; k + 1 < tops.length; k++) if (r() < 0.6) {
    const [, a1, t0] = tops[k], [b0, , t1] = tops[k + 1], y0 = t0 + r.int(10, 40), y1 = t1 + r.int(10, 40);
    L.cable(a1 - 1, y0, b0 + 1, y1, r.int(4, 10), hex('#121216'));
  }
  return L;
}

// A building wall full of small readable things: horizontal conduit runs with clamps and junction boxes, a vertical
// riser, rivet lines on the slabs, posters and stickers (invented Hangul and Hanzi) at street level, roof-to-ground
// grime, cracks, a sagging cable bundle, a small unlit board. avoid: rects [x0, y0, x1, y1] to keep clear (windows).
function dressWall(L, x0, x1, y0, y1, seed, opts = {}) {
  const r = rng(seed * 7 + 13), avoid = opts.avoid || [];
  const clear = (ax, ay, bw, bh) => ax >= x0 && ax + bw <= x1 && ay >= y0 && ay + bh <= y1 && !avoid.some(([a, b, c, d]) => ax < c && ax + bw > a && ay < d && ay + bh > b);
  // long grime from the roofline down (rain runs off the parapet)
  for (let x = x0 + 2; x < x1 - 2; x += 3 + Math.floor(hash2(x, seed) * 6)) streak(L, x, y0 + 4, 20 + Math.floor(hash2(x, seed + 1) * 60), 55);
  // conduit runs
  const runs = opts.runYs ? opts.runYs.length : (opts.runs ?? Math.max(1, Math.floor((y1 - y0) / 90)));
  for (let k = 0; k < runs; k++) {
    const cy = opts.runYs ? opts.runYs[k] : y0 + 20 + Math.floor((k + 0.5) * (y1 - y0 - 40) / runs) + r.int(-6, 6), col = r.pick([hex('#3a3e44'), hex('#44403a'), hex('#383c40')]);
    const a = x0 + r.int(0, 10), b = x1 - r.int(0, 10);
    L.rect(a, cy, b - a, 2, col); L.rect(a, cy, b - a, 1, shade(col, 1.45)); L.rect(a, cy + 2, b - a, 1, shade(D.stain, 1.1), 180);
    L.wet(a, cy, b - a, 1, 40); pop(L, a, cy - 1, b - a, 4);
    for (let x = a + 4; x < b; x += 14 + r.int(0, 6)) { L.rect(x, cy - 1, 2, 4, shade(D.metalDark, 1.1)); L.px(x, cy - 1, shade(D.metal, 1.2)); }
    if (r() < 0.8) { // junction box with a drip stain
      const jx = r.int(a + 8, Math.max(a + 9, b - 16));
      L.rect(jx, cy - 3, 9, 8, shade(D.metal, 0.6)); L.rect(jx, cy - 3, 9, 1, shade(D.metal, 1.15)); L.rect(jx + 1, cy - 1, 7, 1, D.frame);
      L.px(jx + 7, cy + 2, hex('#a03030')); streak(L, jx + 2, cy + 5, r.int(10, 24), 90, C.rust); pop(L, jx, cy - 3, 9, 8);
    }
  }
  // a riser down one edge
  if (opts.riser !== false) {
    const rx = r() < 0.5 ? x0 + 3 : x1 - 9;
    L.rect(rx, y0 + 6, 2, y1 - y0 - 6, hex('#2e3236')); L.rect(rx, y0 + 6, 1, y1 - y0 - 6, hex('#4a4e54'));
    for (let y = y0 + 12; y < y1; y += 22) { L.rect(rx - 1, y, 4, 2, D.metalDark); L.px(rx + 2, y + 1, shade(D.metal, 1.1)); }
    pop(L, rx - 1, y0 + 6, 4, y1 - y0 - 6);
  }
  // rivets along every fourth brick course near the roof (steel lintel)
  for (let x = x0 + 3; x < x1 - 3; x += 6) L.px(x, y0 + 6, shade(D.metal, 1.05), 200);
  // cracks
  for (let k = 0; k < Math.floor((x1 - x0) / 40); k++) {
    let cx = r.int(x0 + 4, x1 - 4), cy = r.int(y0 + 8, y1 - 10);
    for (let s = 0; s < r.int(5, 14); s++) { L.px(cx, cy, hex('#0c0a10'), 200); L.px(cx + 1, cy, shade(D.plaster, 1.3), 80); cy++; if (r() < 0.45) cx += r() < 0.5 ? -1 : 1; }
  }
  // posters and stickers at street level (the band above the shopfronts) and up the wall in clear spots
  const pb0 = opts.posterY0 ?? y1 - 80, pb1 = opts.posterY1 ?? y1 - 56;
  for (let k = 0; k < Math.floor((x1 - x0) / 22); k++) {
    const pw = r.int(7, 12), ph = r.int(9, 15), px = r.int(x0 + 2, x1 - pw - 2), py = r.int(pb0, Math.max(pb0, pb1 - ph));
    if (!clear(px, py, pw, ph)) continue;
    poster(L, px, py, pw, ph, seed * 3 + k); pop(L, px, py, pw + 8, ph + 6, 2);
    if (r() < 0.5) poster(L, px + pw - 3, py + r.int(3, 6), r.int(6, 9), r.int(8, 11), seed * 5 + k); // overlapped flyer
  }
  for (let k = 0; k < Math.floor((x1 - x0) / 26); k++) {
    const sx = r.int(x0 + 2, x1 - 6), sy = r.int(Math.max(y0, pb0 - 10), pb1 + 6);
    if (!clear(sx, sy, 4, 4)) continue;
    const sc = r.pick([hex('#a84040'), hex('#c8b070'), hex('#4a78a0'), hex('#d8d0c0')]);
    L.rect(sx, sy, 4, 3, shade(sc, 0.45)); L.px(sx + 1, sy + 1, shade(sc, 0.75)); L.px(sx + 3, sy, shade(D.stain, 1.2));
  }
  // a small painted board up the wall (unlit)
  if (opts.board !== false && x1 - x0 > 70) for (let t = 0; t < 6; t++) {
    const bw = r.int(22, 34), bx = r.int(x0 + 4, x1 - bw - 4), by = r.int(y0 + 20, Math.max(y0 + 21, y1 - 100));
    if (!clear(bx - 2, by - 6, bw + 4, 20)) continue;
    hanziBoard(L, bx, by, bw, 11, seed + t * 7, r.pick([D.boardRed, D.boardBlue, D.boardGreen]), shade(D.ink, 0.8)); pop(L, bx - 1, by - 1, bw + 2, 13);
    break;
  }
}

// Spray tag over a shutter or wall: invented letters, two-tone fill with a dark outline (paint, not light).
function tag(L, x, y, seed, col, a = 150) {
  const r = rng(seed * 11 + 3), word = Array.from({ length: r.int(3, 5) }, () => 'ABCDEFGHKMNOPRSTVWXYZ'[r.int(0, 20)]).join('');
  const sc = 2, pts = [];
  for (let k = 0; k < word.length; k++) {
    const yo = Math.round(Math.sin(k * 1.3 + seed) * 2);
    const tmp = { px: (px, py) => pts.push([px, py]) };
    drawText(tmp, word[k], 0, 0, 0);
    for (const [gx, gy] of pts.splice(0)) for (let j = 0; j < sc; j++) for (let i = 0; i < sc; i++) pts.push([x + k * 7 + gx * sc + i, y + yo + gy * sc + j, gy]);
  }
  const fill = new Set(pts.map(([px, py]) => px + ',' + py));
  for (const [px, py] of pts) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1]]) if (!fill.has((px + dx) + ',' + (py + dy))) L.px(px + dx, py + dy, hex('#121016'), a);
  for (const [px, py, gy] of pts) L.px(px, py, gy < 2 ? shade(col, 1.25) : col, a);
}

// Foreground clutter at the very bottom of the room, in front of the street (front layer): dumpsters, bags, crate
// stacks in near-silhouette with a wet rim on top. items: [x, 'bin' | 'crates', seed]. baseY: the room's bottom edge.
// Keeps to the bottom strip so it never hides a walkable edge.
function foreClutter(F, items, baseY) {
  const S = strip(F.w), b = GY0 + 1;
  for (const [x, kind, seed] of items) {
    if (kind === 'bin') {
      const w = 38, hgt = 16;
      for (let j = 0; j < hgt; j++) for (let i = 0; i < w; i++) S.px(x + i, b - hgt + j, shade(hex('#1c2a26'), (0.7 + hash2(x + i, j) * 0.15) * (i % 7 === 0 ? 0.7 : 1)));
      S.rect(x - 1, b - hgt - 2, w + 2, 2, hex('#2e3a36')); S.rect(x - 1, b - hgt - 2, w + 2, 1, hex('#9aaaa4')); S.wet(x - 1, b - hgt - 2, w + 2, 2, 200);
      S.rect(x - 1, b - hgt, 1, hgt, hex('#6a7a74')); S.rect(x + w, b - hgt, 1, hgt, hex('#3a4642'));
      S.rect(x + 4, b - hgt + 4, 8, 6, shade(D.paper, 0.35)); S.rect(x + 22, b - hgt + 5, 6, 5, shade(D.posterRed, 0.5));
      binBag(S, x + w - 4, 14, 10, seed); binBag(S, x - 9, 11, 8, seed + 1);
    } else {
      for (let k = 0; k < 2; k++) slatCrate(S, x + k * 3, b - 9 - k * 9, 22, 9, seed + k, false);
      S.rect(x + 3, b - 18, 22, 1, shade(C.crate, 2.2)); S.wet(x + 3, b - 18, 22, 2, 200); S.rect(x, b - 9, 22, 1, shade(C.crate, 1.7));
      plasticCrate(S, x + 26, b - 8, 14, 8, D.crateBlue); bottleCrate(S, x + 28, b - 15);
    }
  }
  blit(F, S, baseY - b);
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
  // one art px at a fractional world position (steam wisps, fan blades, drips, arcs): the fine-grain version of put
  const S = dyn.s || 1, ap = S === 1 ? put : (x, y, c, a = 255, e = -1) => {
    const X = Math.floor((x - cx) * S), Y = Math.floor((y - cy) * S);
    if (X < 0 || Y < 0 || X >= dyn.bw || Y >= dyn.bh || dyn.hgetA(X, Y) > 0) return;
    dyn.hset(X, Y, c, a); if (e >= 0) dyn.haux(X, Y, 0, e);
  };
  // live wires: the one look reserved for "this kills you": a white-hot electric blue core that never goes dark,
  // a violet halo, crawling arcs that jump up off the cable and bright sparks. Nothing else in the district uses it.
  for (const z of room.hazards) {
    if (!vis(z.x, z.y) || z.off) continue;
    if (z.arc) { // live arcs (Justin's z, Dec 4): jagged white-blue bolts jumping top to bottom of the tile; a roll gets through
      for (let k = 0; k < 2; k++) {
        const fr = Math.floor(t * 24) + k * 7; let ax = z.x + 1 + Math.floor(hash2(z.x + k + z.y, fr) * (z.w - 2));
        for (let j = 0; j < z.h; j++) {
          ax += hash2(z.x + j, fr + j + z.y) < 0.33 ? -1 : hash2(z.x + j, fr + j + z.y) > 0.66 ? 1 : 0;
          ax = Math.max(z.x, Math.min(z.x + z.w - 1, ax));
          put(ax, z.y + j, hash2(ax, fr + j * 3) > 0.7 ? [255, 255, 255] : [130, 205, 255], 255, 255);
          if (hash2(ax + 3, fr + j) > 0.8) put(ax + 1, z.y + j, [90, 120, 255], 200, 160);
        }
      }
      continue;
    }
    if (S > 1) { // art res: a 1 art px white-hot core on a sagging, swaying curve, a blue sheath, a violet halo, arcs
      for (let q = 0; q < z.w * S; q++) {
        const wx = z.x + q / S, wy = z.y + 1.5 + Math.sin(wx * 0.45 + t * 2) * 0.8, hum = 0.7 + 0.3 * Math.sin(t * 40 + wx * 0.9);
        ap(wx, wy, [200 + 55 * hum, 235 + 20 * hum, 255], 255, 255);
        ap(wx, wy + 1 / S, [120, 160, 255], 230, 200); ap(wx, wy - 1 / S, [140, 180, 255], 220, 200);
        ap(wx, wy + 2 / S, [70, 80, 200], 160, 120); ap(wx, wy - 2 / S, [110, 80, 220], 120, Math.floor(110 * hum));
      }
      for (let i = 0; i < z.w; i += 2) {
        const wx = z.x + i, fr = Math.floor(t * 18), sv = hash2(wx, fr);
        if (sv < 0.82) continue;
        const hgt = (2 + hash2(wx, fr + 7) * 7) * S, wy = z.y + 1.5 + Math.sin(wx * 0.45 + t * 2) * 0.8;
        let ax = wx;
        for (let j = 1; j <= hgt; j++) { ax += (hash2(wx * 3 + j, Math.floor(t * 30)) - 0.5) * 0.9; ap(ax, wy - j / S, j > hgt - 2 ? [255, 250, 210] : [210, 235, 255], 255, 255); }
      }
      continue;
    }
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
    if (S > 1) { // three curved blades in 1 art px strokes, a lit leading edge, a hub
      for (let b = 0; b < 3; b++) { const a = a0 + (b * Math.PI * 2) / 3; for (let rr = 0.6; rr <= 3.4; rr += 0.5 / S) { ap(ac.fx + 0.5 + Math.cos(a + rr * 0.3) * rr, ac.fy + 0.5 + Math.sin(a + rr * 0.3) * rr, [118, 120, 130], 255, 0); ap(ac.fx + 0.5 + Math.cos(a + rr * 0.3 + 0.22) * rr, ac.fy + 0.5 + Math.sin(a + rr * 0.3 + 0.22) * rr, [78, 80, 88], 255, 0); } }
      ap(ac.fx + 0.5, ac.fy + 0.5, [150, 150, 160], 255, 0);
    } else for (let b = 0; b < 3; b++) { const a = a0 + (b * Math.PI * 2) / 3; for (let rr = 1; rr <= 3; rr++) put(ac.fx + Math.cos(a + rr * 0.25) * rr, ac.fy + Math.sin(a + rr * 0.25) * rr, [92, 94, 102], 255, 0); }
    const ph = (t * 0.7 + ac.fx * 0.13) % 1;
    if (ph > 0.55) { const dy = ac.dripY + (ph - 0.55) * (ph - 0.55) * 300; ap(ac.dripX + 0.5, dy, [170, 180, 200], 150); ap(ac.dripX + 0.5, dy - 1 / S, [130, 140, 160], 90); }
  }
  // pipe outlets dribbling
  for (const d of A.drips || []) {
    if (!vis(d.x, d.y)) continue;
    for (let k = 0; k < 3; k++) { const ph = (t * 1.6 + k / 3) % 1; ap(d.x + 1 + ph * 2, d.y - 1 + ph * ph * 3, [160, 170, 190], 140); ap(d.x + 1 + ph * 2, d.y - 1 + ph * ph * 3 - 1 / S, [120, 130, 150], 80); }
  }
  // falling water columns (gushers from pipes, run-off from roof edges)
  for (const g of A.gush || []) {
    if (!vis(g.x, g.y)) continue;
    for (let j = 0; j < g.len; j++) {
      const ph = hash2(g.x + Math.floor((j - t * 140) / 3), 5);
      if (S > 1) { for (let q = 0; q < S; q++) { const hq = hash2(g.x * 7 + q, Math.floor((j * S + q - t * 140 * S) / 4)); if (hq < 0.7) ap(g.x + 0.3 + hq * 1.4, g.y + j + q / S, hq < 0.15 ? [200, 210, 230] : [120, 132, 152], 100 + hq * 90); } }
      else if (ph < 0.6) put(g.x + (ph < 0.2 ? 1 : 0), g.y + j, [120, 130, 150], 90 + ph * 60);
    }
  }
  // steam
  for (const s of A.steam || []) {
    if (!vis(s.x, s.y)) continue;
    if (S > 1) { // art res: many small puffs that grow, spread, curl and thin out as they rise
      const n = (s.n || 22) * 3, c = s.c || [190, 186, 182];
      for (let i = 0; i < n; i++) {
        const ph = (t * 0.22 + i / n) % 1, hs = hash2(i, s.x);
        const x = s.x + hs * s.w + Math.sin(ph * 6 + i + t * 0.8) * (1 + ph * 5), y = s.y - ph * s.h;
        const a = (1 - ph) * Math.min(1, ph * 5) * (s.a || 90), r = 0.4 + ph * 1.6;
        for (let q = 0; q < 5; q++) { const qa = q * 1.2566 + i; ap(x + Math.cos(qa) * r * hash2(i, q), y + Math.sin(qa) * r * 0.6 * hash2(q, i), c, a * (0.55 + 0.45 * hash2(i + q, 3))); }
      }
    } else for (let i = 0; i < (s.n || 22); i++) {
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
  const runs = [], arcs = [];
  for (const z of room.hazards.filter((q) => q.arc)) { // cluster touching arc tiles into boxes: one light per column of arcs
    const b = arcs.find((q) => z.x <= q.x1 && z.x + z.w >= q.x0 && z.y <= q.y1 && z.y + z.h >= q.y0);
    if (b) { b.x0 = Math.min(b.x0, z.x); b.x1 = Math.max(b.x1, z.x + z.w); b.y0 = Math.min(b.y0, z.y); b.y1 = Math.max(b.y1, z.y + z.h); }
    else arcs.push({ x0: z.x, x1: z.x + z.w, y0: z.y, y1: z.y + z.h });
  }
  for (const b of arcs) lights.push({ id: 'arcs', x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, radius: 46 + Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.7, r: 0.55, g: 0.85, b: 1.7, haze: 1.0, flicker: 0.3 });
  for (const z of room.hazards.filter((q) => !q.arc)) { const r = runs[runs.length - 1]; if (r && Math.abs(r.y - z.y) < 1 && z.x <= r.x1 + 1) r.x1 = z.x + z.w; else runs.push({ x0: z.x, x1: z.x + z.w, y: z.y }); }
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
  trimPatrol(room, 1044, 880, room.w); // the second guard stays clear of where the canal jump lands
  const { w, h } = room;
  const gy = 41 * TILE; // 328
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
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
  // the collapsed street over the canal (x 664-768): a running jump + air lunge clears it; the paper lantern over it
  // (main.js draws it) hangs off a steel bracket on the arcade wall and gives the lunge back mid-air
  {
    const px0 = 83 * 8, px1 = 96 * 8;
    brokenPit(play, px0, px1, gy, 24, 2);
    for (const [sx, sy, sw] of [[px0 + 20, gy + 8, 14], [px0 + 70, gy + 12, 18], [px1 - 30, gy + 7, 12]]) { play.rect(sx, sy, sw, 3, shade(C.asphalt, 0.7)); play.rect(sx, sy, sw, 1, shade(C.curb, 0.9)); } // fallen slabs
    for (let x = px0 + 4; x < px1 - 4; x += 3) if (hash2(x, 9) > 0.4) play.px(x, gy + 19, hex('#3a4a58'), 120); // canal water glints
    play.rect(px0 - 2, gy - 22, 1, 22, C.pole); play.rect(px0 - 8, gy - 30, 13, 9, D.hazard); play.rect(px0 - 7, gy - 29, 11, 7, hex('#2a2a26'));
    for (let k = 0; k < 4; k++) play.line(px0 - 5 + k * 2, gy - 23, px0 - 4 + k * 2, gy - 28, D.hazard);
    for (const g of room.grapplePoints.filter((q) => q.x > px0 && q.x < px1)) lanternHang(play, g, { wallX: px1 });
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

  // spray tags on the shutters, clutter in the near street (front layer, below the walk line)
  tag(play, 236, gy - 32, 11, hex('#7a4a8a')); tag(play, 22, gy - 26, 12, hex('#3a7a8a')); tag(play, 778, gy - 30, 13, hex('#8a4a4a'));
  tag(play, 1006, gy - 34, 14, hex('#5a8a4a')); tag(play, 1130, gy - 28, 15, hex('#7a5a8a'));
  foreClutter(front, [[262, 'bin', 5], [1044, 'crates', 6], [1352, 'bin', 7]], h);
  // a shoe pair and a dead sign hanging off the street cables (small readable things in the air)
  for (const [sx, sy] of [[390, 150], [1180, 132]]) { play.line(sx, sy, sx, sy + 6, C.cable); play.rect(sx - 3, sy + 6, 4, 3, hex('#3a3a44')); play.rect(sx + 1, sy + 8, 4, 3, hex('#4a3a3a')); play.px(sx - 3, sy + 8, hex('#8a8a90')); }
  // front layer: dark foreground cables and a lamp post silhouette near the camera
  front.cable(300, 4, 560, 10, 14, hex('#0c0c10')); front.cable(300, 5, 560, 11, 14, hex('#0c0c10'));
  front.cable(1000, 2, 1300, 12, 18, hex('#0c0c10'));
  { const F = strip(w); tarp(F, 426, 452, 178); blit(front, F, gy - GY0); }
  const lights = [
    { id: 'sign1', x: 232, y: 200, radius: 120, r: 1.5, g: 0.3, b: 1.05, haze: 0.9, flicker: 0.04 },
    { id: 'chimney', x: 204, y: 270, radius: 95, r: 1.45, g: 1.05, b: 0.7, haze: 0.6 },
    { id: 'street1', x: 600, y: gy - 124, radius: 210, r: 1.7, g: 0.95, b: 0.42, haze: 0.5, cone: 0.62, dirX: 0.05, dirY: 1 },
    { id: 'well', x: 860, y: 160, radius: 130, r: 0.22, g: 1.15, b: 1.02, haze: 0.9, flicker: 0.03 },
    { id: 'step', x: 868, y: 312, radius: 60, r: 1.4, g: 0.95, b: 0.5, haze: 0.5 },
    { id: 'gom', x: 865, y: 28, radius: 170, r: 1.5, g: 0.3, b: 1.05, haze: 0.8 },
    { id: 'street2', x: 1240, y: gy - 136, radius: 200, r: 1.7, g: 0.95, b: 0.42, haze: 0.5, cone: 0.6, dirX: -0.05, dirY: 1 },
    { id: 'sign3', x: 1344, y: 170, radius: 110, r: 1.4, g: 0.28, b: 1.0, haze: 0.9, flicker: 0.1 },
    { id: 'gate', x: 1418, y: 296, radius: 90, r: 1.5, g: 1.0, b: 0.6, haze: 0.7 },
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
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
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

  // the sunken street (x 1264-1360, live wires): a paper lantern hangs from a cable strung between the fish shop and the tower
  brokenPit(play, 158 * 8, 170 * 8, gy, 24, 3);
  play.cable(1208, 276, 1544, 268, 16, C.cable); play.cable(1208, 278, 1544, 270, 16, shade(C.cable, 0.7));
  for (const g of room.grapplePoints) lanternHang(play, g, { topY: 287 }); // a drop wire off the cable for the lantern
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

  // a dim teal blade sign between the first stalls (emissive only: it glows, it lights nothing)
  sign(play, 188, 250, 11, 40, 221, NEON.teal.tube, NEON.teal.glow);
  // spray tags on the shutters, clutter in the near street (front layer, below the walk line)
  tag(play, 14, gy - 30, 21, hex('#7a4a8a')); tag(play, 900, gy - 34, 22, hex('#3a7a8a')); tag(play, 980, gy - 30, 23, hex('#8a5a4a'));
  foreClutter(front, [[150, 'crates', 25], [606, 'bin', 26], [1450, 'bin', 27]], h);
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
  ];
  return finish(room, { ...layers, play, front }, lights, A, {
    drips: [[64, 168, 356, gy], [208, 312, 356, gy], [352, 456, 356, gy], [1420, 1528, 330, gy]],
    splash: [[64, 168, 343], [208, 312, 343], [352, 456, 343]],
  });
}

// ---------------------------------------------------------------------------------------------------------------
// m3 Gutter Run (240x40): the storm drain under the market. A cut-away ceiling (street, soil, conduits, the brick
// vault), three hanging culvert pipes to ground-dash under, two sewage trenches with live wires (a paper lantern over
// the second), a sparking cable,
// a teal work lamp, an amber hazard beacon, wall-jump shafts at both ends (the grate in m1, the Stacks).

function buildM3(room) {
  trimPatrol(room, 804, 0, 1040); // the lookout turns before the trench 2 lip
  const { w, h } = room;
  const gy = 37 * TILE; // 296
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  const layers = parallax(room, 0.2, 0.5, { fogAt: 0.5 });
  const A = { acs: [], drips: [], steam: [], gush: [], flags: [], flick: [], beacons: [], fish: [] };

  // back wall of the tunnel (y 144-296) and both shafts: wet brick vault with concrete arch ribs every 128 px,
  // a slime line at the high-water mark, outfall grates, conduits, ladders and old stencils
  wallBrick(play, 0, w, 0, h, 301);
  const vaultTint = hex('#2a3034');
  play.remap(0, 0, w, h, (c, u, v) => shade(mix(c, vaultTint, 0.2), v < 150 ? 0.85 : 1.0 + (Math.floor(v) - 150) / 146 * 0.1));
  for (let x = 96; x < w - 64; x += 128) {
    for (let y = 144; y < gy; y++) { play.rect(x, y, 10, 1, shade(D.concrete, 0.95 + hash2(x, y) * 0.1)); play.px(x, y, shade(D.concreteHi, 0.9)); play.px(x + 9, y, shade(D.concrete, 0.6)); }
    for (let k = 0; k < 10; k++) { const ax = x - 54 + k * 12, ay = 150 + Math.round(Math.abs(k - 4.5) ** 2 * 0.35); play.rect(ax, ay, 12, 2, shade(D.concrete, 0.8)); } // arch springing
  }
  for (let x = 0; x < w; x++) { const sy = 252 + Math.round(Math.sin(x * 0.05) * 2 + hash2(x, 1) * 2); play.remap(x, sy, x + 1, gy, (c, u, v) => mix(c, D.slime, 0.45 + (Math.floor(v) - sy) * 0.01)); play.px(x, sy, D.slimeHi); }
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
  for (const mx of MANHOLES) { for (let y = 14; y < 108; y++) for (let x = mx; x < mx + 20; x++) play.px(x, y, shade(brickC(x, y, 7), 0.6)); for (let y = 20; y < 108; y += 6) play.rect(mx + 4, y, 12, 1, D.metalDark); play.rect(mx - 2, 8, 24, 4, shade(D.metal, 0.6)); }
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
  // dim the mass deeper from the tunnel: falloff to near-black above the vault
  play.remap(64, 8, 1856, 144, (c, u, v) => shade(c, Math.max(0.3, Math.min(1, 1 - (136 - Math.floor(v)) / 110))));
  for (let y = 136; y < 144; y++) for (let x = 64; x < 1856; x++) { if (pipes.some(([a, b]) => x >= a && x < b)) continue; play.px(x, y, shade(brickC(x, y, 41), 0.75)); }
  play.rect(64, 143, 1792, 1, shade(D.concreteHi, 0.7));
  // street light leaking down the manhole chimneys: a dithered sodium beam through the grate holes, dust in it
  for (const mx of MANHOLES) {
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
  // painted dash-jump chevrons before trench 1 (the dash colour): "this one needs more than a jump". Trench 2 has a lantern.
  for (const tx of [356]) for (let k = 0; k < 3; k++) for (let j = 0; j < 7; j++) {
    const xx = tx + k * 8 + (j < 4 ? j : 6 - j), yy = 236 + j;
    for (const dx of [0, 1]) { play.px(xx + dx, yy, hex('#ff5ac8')); play.emit(xx + dx, yy, 1, 1, 150); }
  }
  // paper lanterns (main.js draws them): one on a wire from the vault over trench 2, three on brackets up the exit shaft
  for (const g of room.grapplePoints) lanternHang(play, g, g.x > 1856 ? { wallX: 1904 } : { topY: 144 });
  front.cable(300, 150, 560, 154, 10, hex('#0a0a0c')); front.cable(1250, 150, 1500, 152, 12, hex('#0a0a0c'));
  gutterDetail(room, play, front, gy, pipes);
  const lights = [
    { id: 'grate', x: 40, y: 4, radius: 220, r: 1.5, g: 0.95, b: 0.5, haze: 0.8, cone: 0.35, dirX: 0.05, dirY: 1 },
    { id: 'work', x: 676, y: gy - 31, radius: 200, r: 0.25, g: 1.15, b: 1.05, haze: 0.8, cone: 0.45, dirX: 0.1, dirY: 1 },
    { id: 'spark', x: 764, y: 148, radius: 90, r: 0.7, g: 0.85, b: 1.4, haze: 0.9, flicker: 0.5 },
    { id: 'bay1', x: 330, y: 178, radius: 120, r: 1.4, g: 0.95, b: 0.55, haze: 0.6, flicker: 0.02 },
    { id: 'bay2', x: 1080, y: 178, radius: 120, r: 1.4, g: 0.95, b: 0.55, haze: 0.6 },
    { id: 'bay3', x: 1580, y: 178, radius: 120, r: 0.35, g: 1.1, b: 1.0, haze: 0.6 },
    { id: 'beacon', x: 1239, y: gy - 12, radius: 130, r: 1.6, g: 0.8, b: 0.2, haze: 0.8 },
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

// m3 back-wall clutter: cable trays with loops, valve wheels and gauges on the conduits, maintenance plates, service
// doors with a dim green exit sign (emissive, not a light), graffiti, rust runs, and junk along the walkway.
function gutterDetail(room, L, F, gy, pipes) {
  const { w } = room, r = rng(303);
  const inPipe = (x, m = 4) => pipes.some(([a, b]) => x > a - m && x < b + m);
  const inTrench = (x) => (x > 392 && x < 496) || (x > 1112 && x < 1232);
  // cable tray at y 196 with drooping loops of cable between the hangers
  for (let x = 72; x < w - 72; x++) if (!inPipe(x)) { L.px(x, 196, shade(D.metal, 0.7)); L.px(x, 197, D.metalDark); if (x % 3 === 0) L.px(x, 198, shade(D.metalDark, 0.8)); }
  for (let x = 80; x < w - 90; x += 32) if (!inPipe(x) && !inPipe(x + 32)) { L.rect(x, 190, 1, 8, D.metalDark); L.cable(x + 2, 199, x + 30, 199, 3 + (x % 5), hex('#1a1a20')); if (x % 64 === 16) L.cable(x + 4, 200, x + 26, 200, 6, hex('#2a2220')); }
  // valve wheels and gauges on the conduits (y 170-178), rust runs below every clamp
  for (let x = 140; x < w - 80; x += 96 + r.int(0, 40)) {
    if (inPipe(x, 12)) continue;
    for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2; L.px(x + Math.round(Math.cos(t) * 4), 173 + Math.round(Math.sin(t) * 4), hex('#7a3030')); }
    L.line(x - 3, 173, x + 3, 173, hex('#5a2626')); L.line(x, 170, x, 176, hex('#5a2626')); L.px(x, 173, hex('#9a9aa0'));
    const gx = x + 14; L.rect(gx - 2, 162, 5, 5, hex('#c8c4b0')); L.px(gx, 164, hex('#a03030')); L.px(gx + 1, 163, hex('#202020')); L.rect(gx - 3, 161, 7, 1, D.metalDark); L.rect(gx, 167, 1, 3, D.metalDark);
    streak(L, x + 2, 180, r.int(20, 50), 110, C.rust);
  }
  // maintenance plates: hazard yellow and red boards with invented characters
  for (const [px, col] of [[300, D.hazard], [560, hex('#6a2626')], [1050, D.hazard], [1350, hex('#6a2626')], [1700, D.hazard]]) if (!inPipe(px, 30)) hanziBoard(L, px, 204, 26, 11, px, shade(col, 0.7), hex('#141210'));
  // service doors: steel, a small window, a dim green exit sign above
  for (const dx of [600, 1500]) {
    L.rect(dx - 2, gy - 42, 24, 42, hex('#141418')); L.rect(dx, gy - 40, 20, 40, hex('#3a3c42'));
    for (let y = gy - 40; y < gy; y += 5) L.rect(dx, y, 20, 1, hex('#32343a'));
    L.rect(dx + 6, gy - 34, 8, 6, hex('#0e1014')); L.rect(dx + 16, gy - 20, 2, 3, D.metal); streak(L, dx + 3, gy - 40, 30, 90, C.rust);
    L.rect(dx + 3, gy - 50, 14, 6, hex('#0a1a12')); for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) if ((i + j) % 3 !== 0 || j === 0) { L.px(dx + 4 + i, gy - 49 + j, hex('#3ac878')); L.emit(dx + 4 + i, gy - 49 + j, 1, 1, 90); }
  }
  // graffiti on the wall and old stencils of flood marks
  tag(L, 250, 226, 31, hex('#6a4a7a'), 120); tag(L, 820, 230, 32, hex('#4a6a7a'), 120); tag(L, 1290, 224, 33, hex('#7a5a3a'), 120); tag(L, 1640, 228, 34, hex('#4a7a5a'), 120);
  for (let x = 100; x < w - 100; x += 180) if (!inPipe(x, 20)) { drawText(L, 'H-2', x, 246, hex('#6a6858'), 120); L.rect(x - 2, 252, 16, 1, hex('#6a6858'), 120); }
  // under the vault: a ventilation duct on hangers, sagging cable bundles and mineral drips (kept clear of the culverts,
  // the sparking cable and the lantern wire so those stay readable)
  const busy = (x) => inPipe(x, 10) || (x > 700 && x < 830) || (x > 1160 && x < 1186);
  for (let x = 72; x < w - 72; x++) {
    if (busy(x)) continue;
    const f = (x % 24) < 2;
    for (let j = 0; j < 7; j++) L.px(x, 145 + j, shade(hex('#3e4046'), (j === 0 ? 1.4 : j === 6 ? 0.55 : 0.9 + (j === 1 ? 0.2 : 0)) * (f ? 1.25 : 1) * (0.92 + hash2(x, j) * 0.1)));
    if (x % 48 === 10) { L.rect(x, 144, 1, 1, D.metalDark); L.rect(x - 1, 152, 3, 1, D.metalDark); }
  }
  pop(L, 64, 144, w - 128, 9);
  for (let x = 90; x < w - 120; x += 52) if (!busy(x) && !busy(x + 40)) { L.cable(x, 153, x + 40, 153, 5 + (x % 4), hex('#16161a')); L.cable(x + 2, 154, x + 38, 154, 7, hex('#2a2422')); }
  for (let x = 70; x < w - 70; x += 5 + r.int(0, 9)) if (!busy(x)) { const n = r.int(1, 4); for (let j = 0; j < n; j++) L.px(x, 152 + j, shade(hex('#8a8a80'), 0.9 - j * 0.15)); }
  // control panels with a few tiny status LEDs (emissive specks, not lights)
  for (const px of [150, 980 + 40, 1440, 1780]) {
    if (inPipe(px, 14)) continue;
    L.rect(px, 214, 18, 22, hex('#2a2e30')); L.rect(px, 214, 18, 1, hex('#5a5e62')); L.rect(px + 2, 217, 14, 6, hex('#101214'));
    for (let k = 0; k < 4; k++) { const c = k === 2 ? hex('#ff4030') : hex('#40e070'); L.px(px + 3 + k * 3, 226, c); L.emit(px + 3 + k * 3, 226, 1, 1, 200); }
    L.rect(px + 4, 230, 10, 3, hex('#1a1c1e')); L.line(px + 9, 236, px + 9, gy, hex('#1a1a20')); pop(L, px, 214, 18, 22);
  }
  // junk on the walkway (props sit on the floor line), avoiding the trenches and the culvert gaps
  const S = strip(w);
  for (let x = 100; x < w - 100; x += 70 + r.int(0, 60)) {
    if (inTrench(x) || inTrench(x + 20) || inPipe(x, 16)) continue;
    const k = r.int(0, 4);
    if (k === 0) binBag(S, x, 12, 8, x); else if (k === 1) bucket(S, x, D.crateBlue); else if (k === 2) cardboard(S, x, GY0 - 8, 12, 8, x);
    else if (k === 3) styroBox(S, x, GY0 - 7, 12, 7, x); else plasticCrate(S, x, GY0 - 7, 12, 7, D.crateRed);
  }
  blit(L, S, gy - GY0);
  foreClutter(F, [[240 + 40, 'crates', 41], [900, 'bin', 42], [1600, 'crates', 43]], room.h);
}

const MANHOLES = [150, 420, 980, 1290, 1540, 1730];

// Stencilled letters (pixel font, faded paint).
function drawStencil(L, x, y, s) {
  for (let k = 0; k < s.length; k++) {
    const g = STENCIL[s[k]]; if (!g) continue;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === '1') L.rect(x + k * 9 + i * 2, y + j * 2, 2, 2, hex('#8a8670'), 150);
  }
}
const STENCIL = { M: '101111111101101', S: '011100010001110', P: '110101110100100', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110' };

// ---------------------------------------------------------------------------------------------------------------
// Stage 1 rebuild (Dec 4, Justin's drawings, wide pass): m4 Gom Market Gate, m5 Gom Market Roofs, m6 Gom Market Shaft.
// Collision comes from docs/blockouts/m4..m6.txt; every solid here is painted as the real thing it is (stall canopies,
// a box truck, the gate tower and its jammed shutter, pallets, a scaffold, a car park, a billboard, fire escapes,
// transformer cages, a pump house, a light well). Floor data: src/game/floors/floor1.js.

// A steel walkway one solid tile thick (Kit stands on its top): lit wet lip, grating, a railing behind the walk line,
// knee braces back to the wall at wallX, or posts down to postY.
function catwalk(L, x0, x1, y, opts = {}) {
  for (let x = x0; x < x1; x++) {
    L.px(x, y, shade(D.metal, 1.55)); L.px(x, y + 1, shade(D.metal, 1.0)); L.px(x, y + 2, x % 2 ? D.metalDark : shade(D.metal, 0.75));
    for (let j = 3; j < 7; j++) L.px(x, y + j, (x + j) % 3 === 0 ? hex('#0e0e12') : shade(D.metalDark, 0.85));
    L.px(x, y + 7, shade(D.metal, 0.8));
  }
  for (let x = x0 + 6; x < x1; x += 16) L.rect(x, y + 3, 1, 4, shade(D.metal, 0.6)); // cross beams seen through the grating
  L.wet(x0, y, x1 - x0, 2, 130);
  if (opts.rail !== false) {
    const ry = y - 11;
    L.rect(x0, ry, x1 - x0, 1, shade(C.pole, 1.7)); L.rect(x0, ry + 5, x1 - x0, 1, shade(C.pole, 1.15));
    for (let x = x0 + 1; x < x1; x += 12) L.rect(x, ry, 1, 11, shade(C.pole, 1.35));
    L.wet(x0, ry, x1 - x0, 1, 60);
  }
  if (opts.wallX !== undefined) { // knee braces under the deck back to a wall face
    const dir = opts.wallX < x0 + 4 ? 1 : -1;
    for (let k = 0; k < 3; k++) { const bx = opts.wallX + dir * (14 + k * 40); if (bx < x0 || bx > x1) continue; L.line(bx, y + 8, opts.wallX, y + 8 + Math.abs(bx - opts.wallX) * 0.55, shade(C.pole, 1.2)); }
  }
  for (const px of opts.posts || []) { L.rect(px, y + 8, 2, opts.postY - y - 8, shade(C.pole, 1.2)); L.px(px, y + 8, shade(D.metal, 1.2)); }
  pop(L, x0, y - 11, x1 - x0, 19);
}

// Corrugated steel canopy over a market stall (one solid tile Kit and thugs stand on): ridged edge with a lit wet lip,
// a striped scalloped valance, steel poles to the street, a bulb on a cord. The stall itself goes on a street strip.
function stallCanopy(L, x0, x1, y, gy, colA, colB) {
  if (L.s > 1) { stallCanopyHi(L, x0, x1, y, gy, colA, colB); return; }
  for (let x = x0; x < x1; x++) {
    const ridge = (x - x0) % 4, k = ridge === 0 ? 0.78 : ridge === 2 ? 1.12 : 1;
    for (let j = 0; j < 8; j++) L.px(x, y + j, shade(hex('#4c5058'), (j === 0 ? 1.65 : j === 1 ? 1.2 : 0.95 - j * 0.05) * k * (0.92 + hash2(x >> 2, j) * 0.12)));
    if (hash2(x >> 3, y) < 0.3) for (let j = 2; j < 7; j++) if (hash2(x, j) < 0.5) L.px(x, y + j, C.rust, 150);
  }
  L.wet(x0, y, x1 - x0, 2, 150);
  for (let x = x0 - 1; x < x1 + 1; x++) {
    const c = Math.floor((x - x0 + 6) / 6) % 2 ? colA : colB, hh = 5 + ((x - x0 + 60) % 6 < 3 ? 1 : 0);
    for (let j = 0; j < hh; j++) L.px(x, y + 8 + j, shade(c, (1 - j * 0.07) * ((x - x0) % 6 === 0 ? 0.8 : 1)));
  }
  for (const px of [x0 + 2, x1 - 4]) { L.rect(px, y + 13, 2, gy - y - 13, shade(C.pole, 1.4)); L.px(px, y + 13, shade(D.metal, 1.3)); L.rect(px - 1, gy - 2, 4, 2, D.metalDark); }
  pop(L, x0 - 1, y, x1 - x0 + 2, 14);
}

// Art-res canopy: a corrugated steel roof (round ridges lit on one flank, rust blooms that run down the troughs, a wet
// lit lip), then a fabric valance in 6 px stripes with soft fold shading, a stitched hem, scalloped tails and drips.
function stallCanopyHi(L, x0, x1, y, gy, colA, colB) {
  const P = 1 / ART;
  L.fill(x0, y, x1, y + 8, (u, v) => {
    const j = v - y, r4 = ((u - x0) % 4) / 4, prof = Math.sin(r4 * Math.PI * 2); // ridge profile
    let k = (j < P ? 1.9 : j < 2 * P ? 1.45 : j < 1 ? 1.2 : 0.98 - j * 0.045) * (1 + prof * 0.18);
    if (r4 > 0.7 && r4 < 0.78) k *= 0.6; // trough line
    k *= 0.92 + hash2(Math.floor((u - x0) / 4), Math.floor(j * 2)) * 0.1;
    let c = shade(hex('#4c5058'), k);
    const rust = grime(u * 3, y, x0 + 5);
    if (rust > 0.62 && j > 1.5) c = mix(c, shade(C.rust, k), Math.min(1, (rust - 0.62) * 4) * (0.5 + (j / 8) * 0.5));
    return c;
  });
  L.wet(x0, y, x1 - x0, 2, 150);
  L.fill(x0 - 1, y + 8, x1 + 1, y + 15, (u, v) => {
    const t = (u - x0 + 6) / 6, c = Math.floor(t) % 2 ? colA : colB, f = t - Math.floor(t), j = v - y - 8;
    const tail = 5 + 1.2 * Math.max(0, Math.sin(f * Math.PI)); // a scallop per stripe
    if (j > tail) return null;
    let k = (1 - j * 0.06) * (0.84 + Math.sin(f * Math.PI) * 0.22); // fold: round in the middle, dark at the seams
    if (f < 0.06 || f > 0.94) k *= 0.72;
    if (j < P) k *= 0.55; else if (j < 2 * P) k *= 1.2; // the roof's shadow line, then the lit top of the cloth
    if (Math.abs(j - 3.6) < P * 0.5 && Math.floor(u * ART) % 3 < 2) k *= 0.7; // stitched hem
    if (j > tail - P) k *= 0.6;
    return shade(c, k * (0.95 + hash2(Math.floor(u * ART) >> 1, Math.floor(v * ART) >> 1) * 0.08));
  });
  for (let x = x0; x < x1; x += 6) if (hash2(x, y) < 0.35) L.frect(x + 3, y + 15.4, 1 / ART, (2 + hash2(x, 9) * 4) / ART, hex('#8a9ab0'), 150); // drips
  for (const px of [x0 + 2, x1 - 4]) {
    L.fill(px, y + 13, px + 2, gy, (u) => shade(C.pole, (u - px) < 1 / ART ? 1.8 : (u - px) > 2 - 1 / ART ? 0.8 : 1.35));
    L.px(px, y + 13, shade(D.metal, 1.3)); L.rect(px - 1, gy - 2, 4, 2, D.metalDark); L.frect(px - 1, gy - 2, 4, 1 / ART, shade(D.metal, 1.2));
  }
  pop(L, x0 - 1, y, x1 - x0 + 2, 14);
}

// A parked box truck, side on, facing right (solid tiles x0..x1, y0..gy): cargo box with ribs and a faded board, a cab
// with a dark windscreen, wheels, tail and marker lights, a lit wet roof edge (Kit can stand on it).
function boxTruck(L, x0, x1, y0, gy, seed, col = hex('#5a5a62')) {
  const cab = 22, bx1 = x1 - cab, by1 = gy - 8, P = 1 / ART, hi = L.s > 1;
  if (hi) L.fill(x0, y0, bx1, by1, (u, v) => {
    // aluminium box: smooth panels between vertical posts (a lit left face, a dark right face), rivet lines along the
    // top and bottom rails, faint horizontal panel joints, a few dents, grime
    const pu = (u - x0) % 9;
    let k = (0.8 + grime(u, v, seed) * 0.28) * (0.96 + hash2(Math.floor(u * ART) >> 1, Math.floor(v * ART) >> 1) * 0.07);
    if (pu < P) k *= 1.5; else if (pu < 2 * P) k *= 1.22; else if (pu < 3 * P) k *= 0.62; else if (pu < 4 * P) k *= 0.85;
    const rv = (v - y0 - 3), rb = (by1 - 2 - v);
    if ((Math.abs(rv) < P * 0.6 || Math.abs(rb) < P * 0.6) && ((u - x0) * ART) % 4 < 1) k *= 1.45; // rivet heads
    else if ((Math.abs(rv - P) < P * 0.6 || Math.abs(rb + P) < P * 0.6) && ((u - x0) * ART) % 4 < 1) k *= 0.6;
    if (Math.abs(((v - y0) % 11) - 10.5) < P * 0.6) k *= 0.8; // panel joint
    const dn = hash2(Math.floor(u / 7), seed * 3 + Math.floor(v / 6));
    if (dn > 0.93) k *= 0.9 + ((u % 7) / 7) * 0.12; // a shallow dent catching light across it
    return shade(col, k);
  });
  else for (let y = y0; y < by1; y++) for (let x = x0; x < bx1; x++) {
    let k = 0.82 + grime(x, y, seed) * 0.25; if ((x - x0) % 9 === 0) k *= 1.25; else if ((x - x0) % 9 === 1) k *= 0.7;
    L.px(x, y, shade(col, k));
  }
  L.rect(x0, y0, bx1 - x0, 1, shade(col, 1.7)); L.rect(x0, y0 + 1, bx1 - x0, 1, shade(col, 1.25)); L.wet(x0, y0, bx1 - x0, 2, 150);
  hanziBoard(L, x0 + 10, y0 + 7, Math.min(40, bx1 - x0 - 20), 10, seed, shade(hex('#2a3a52'), 1.1), shade(D.ink, 0.8));
  for (let x = x0 + 2; x < bx1 - 2; x += 5 + Math.floor(hash2(x, seed) * 5)) streak(L, x, y0 + 2, 6 + Math.floor(hash2(x, 3) * 14), 70);
  L.rect(x0, y0 + 4, 2, 4, hex('#ff3a30')); L.emit(x0, y0 + 4, 2, 4, 200); // tail light
  L.rect(x0, by1, x1 - x0, 2, shade(D.metalDark, 0.9)); // chassis rail
  // cab
  const cabC = hex('#6a2a2e');
  if (hi) L.fill(bx1, y0 + 6, x1, by1, (u, v) => {
    // cab: a rounded nose (the old 2:1 slope as a curve), a lit crown, a dark seam where the cab meets the box,
    // a bumper line, wet sheen on the upper body
    const nu = u - (x1 - 6), nv = v - (y0 + 6);
    if (nu > 0 && nv < 12 && (nu / 6) ** 2 + ((12 - nv) / 12) ** 2 > 1 && nv < nu * 2.2) return null;
    let k = 0.8 + grime(u, v, seed + 1) * 0.3;
    if (nv < P) k *= 1.6; else if (nv < 2 * P) k *= 1.25;
    if (u - bx1 < P) k *= 0.45; else if (u - bx1 < 2 * P) k *= 1.2;
    if (nu > 0 && nv < 12 && (nu / 6) ** 2 + ((12 - nv) / 12) ** 2 > 0.82) k *= 1.3; // lit curve of the nose
    if (Math.abs(v - (by1 - 3)) < P) k *= 0.55; else if (Math.abs(v - (by1 - 3) - P * 1.5) < P * 0.6) k *= 1.2;
    return shade(cabC, k * (0.96 + hash2(Math.floor(u * ART) >> 1, Math.floor(v * ART) >> 1) * 0.07));
  });
  else for (let y = y0 + 6; y < by1; y++) for (let x = bx1; x < x1; x++) {
    const slope = x > x1 - 6 && y < y0 + 6 + (x - (x1 - 6)) * 2;
    if (slope) continue;
    L.px(x, y, shade(cabC, 0.8 + grime(x, y, seed + 1) * 0.3));
  }
  if (hi) L.fill(bx1 + 3, y0 + 9, bx1 + 15, y0 + 16, (u, v) => {
    // side window: a rubber surround, dark glass with the street's reflection in two diagonal bands, a mirror arm
    const wu = u - bx1 - 3, wv = v - y0 - 9;
    if (wu < P || wv < P || wu > 12 - P || wv > 7 - P) return hex('#0a0a0e');
    const d = wu - wv * 0.8;
    let c = mix(hex('#121820'), hex('#1e2838'), wv / 7);
    if ((d > 2 && d < 3.2) || (d > 4 && d < 4.6)) c = mix(c, hex('#6a7a94'), 0.55);
    if (wv < 2 * P && wu < 6) c = mix(c, hex('#8a9ab0'), 0.5);
    return c;
  });
  else { L.rect(bx1 + 3, y0 + 9, 12, 7, hex('#121820')); L.rect(bx1 + 4, y0 + 10, 4, 1, hex('#5a6a80')); } // windscreen + glint
  L.rect(bx1, y0 + 6, x1 - bx1 - 5, 1, shade(hex('#6a2a2e'), 1.6)); L.wet(bx1, y0 + 6, x1 - bx1 - 5, 1, 120);
  L.rect(x1 - 2, by1 - 7, 2, 3, hex('#ffd08a')); L.emit(x1 - 2, by1 - 7, 2, 3, 220); // headlight
  L.rect(bx1 + 1, y0 + 18, 10, 1, shade(D.metal, 1.1)); L.px(bx1 + 13, y0 + 19, shade(D.metal, 1.4)); // door line + handle
  // under the chassis: dark, then wheels
  for (let y = by1 + 2; y < gy; y++) for (let x = x0; x < x1; x++) L.px(x, y, hex('#08080b'));
  for (const wx of [x0 + 12, bx1 - 10, x1 - 9]) {
    if (hi) {
      // art-res wheel: a tyre with tread blocks and a wet lit crown, a steel rim with five lug nuts, a bright hub
      const cx = wx + 0.5, cy = gy - 4.5;
      L.fill(wx - 6, gy - 11, wx + 7, gy, (u, v) => {
        const dx = u - cx, dy = v - cy, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        if (d > 5.5) return null;
        const lit = 0.5 - (dx + dy) / (2 * d + 1e-3) * 0.5; // 1 toward the upper left
        if (d > 3.9) {
          let k = 0.85 + lit * 0.5; if (((a + 3.2) * 18 / Math.PI) % 2 < 0.5) k *= 1.5; if (d > 5.5 - P) k *= 0.6;
          if (d > 5.5 - 2 * P && dy < -3.5) k *= 2.2; // wet crown
          return shade(hex('#16161a'), k);
        }
        if (d > 3.9 - P) return hex('#060608');
        if (d > 1.7) {
          for (let n = 0; n < 5; n++) { const la = n * 1.2566 - 1.5708; if (Math.hypot(dx - Math.cos(la) * 2.75, dy - Math.sin(la) * 2.75) < 0.42) return shade(hex('#8a8a90'), 1.1 + lit * 0.5); }
          return shade(hex('#3a3a40'), 0.8 + lit * 0.7 + (d > 3.9 - 2 * P ? 0.35 : 0));
        }
        return d < 0.6 ? hex('#202024') : shade(hex('#6a6a70'), 0.9 + lit * 0.7);
      });
    } else for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const d = Math.hypot(i, j); if (d <= 5 && gy - 5 + j < gy) L.px(wx + i, gy - 5 + j, d > 3.6 ? hex('#16161a') : d > 1.6 ? hex('#3a3a40') : hex('#6a6a70')); }
  }
  pop(L, x0, y0, x1 - x0, gy - y0);
}

// Shrink-wrapped goods on pallets (solid stack): pallet slats, cardboard cases with tape and labels, a plastic sheen.
function palletStack(L, x0, x1, y0, gy, seed) {
  const r = rng(seed);
  for (let y = gy; y > y0; y -= 10) {
    const py = y - 3; // pallet
    for (let x = x0; x < x1; x++) { L.px(x, py, shade(C.wood, 1.2)); L.px(x, py + 1, (x - x0) % 9 < 3 ? shade(C.wood, 0.8) : hex('#0c0a0a')); L.px(x, py + 2, shade(C.wood, 0.9)); }
    const top = Math.max(y0, y - 10);
    for (let bx = x0; bx < x1; bx += 12) {
      const bw = Math.min(12, x1 - bx), c = r.pick([hex('#5a4630'), hex('#4e3e2c'), hex('#62503a')]);
      for (let j = top; j < py; j++) for (let i = 0; i < bw; i++) L.px(bx + i, j, shade(c, (i === 0 ? 0.7 : 1) * (0.9 + hash2(bx + i, j) * 0.15)));
      L.rect(bx + 4, top, 3, py - top, shade(hex('#8a7a5a'), 0.9)); // tape
      if (r() < 0.5) L.rect(bx + 2, top + 2, 4, 3, shade(D.paper, 0.9));
    }
    for (let x = x0; x < x1; x += 2) if (hash2(x, y) < 0.35) L.px(x, top + 1 + Math.floor(hash2(x, 1) * 5), hex('#9aa4b0'), 90); // wrap sheen
  }
  L.rect(x0, y0, x1 - x0, 1, shade(hex('#8a7a5a'), 1.4)); L.wet(x0, y0, x1 - x0, 2, 120);
  pop(L, x0, y0, x1 - x0, gy - y0);
}

// Tube-and-clamp scaffold against a wall, carrying a plank deck at y (a one-way platform): standards, ledgers, braces,
// toe board, a green debris net on one bay, a clamp lamp.
function scaffold(L, x0, x1, y, gy, opts = {}) {
  const tube = shade(hex('#6a6c70'), 1.0);
  for (let x = x0; x <= x1 - 2; x += 18) { L.rect(x, y - 22, 2, gy - y + 22, tube); L.px(x, y - 22, shade(tube, 1.5)); L.rect(x - 1, gy - 2, 4, 2, D.metalDark); }
  for (let ly = y + 24; ly < gy - 6; ly += 24) { L.rect(x0, ly, x1 - x0, 1, tube); for (let x = x0; x < x1 - 18; x += 18) L.line(x + 1, ly, x + 17, ly + 23 > gy ? gy : ly + 23, shade(tube, 0.8)); }
  L.rect(x0, y - 22, x1 - x0, 1, shade(tube, 1.4)); L.rect(x0, y - 11, x1 - x0, 1, tube); // guard rails
  // the deck: planks with a lit wet lip, a toe board, the ends of the boards
  for (let x = x0 - 2; x < x1 + 2; x++) { L.px(x, y, shade(hex('#8a6a44'), 1.35)); L.px(x, y + 1, shade(hex('#6a4e34'), (x % 11 === 0) ? 0.6 : 1)); L.px(x, y + 2, hex('#2a2018')); }
  L.rect(x0, y - 4, x1 - x0, 3, shade(hex('#5a4630'), 0.9)); L.wet(x0 - 2, y, x1 - x0 + 4, 2, 130);
  if (opts.net) for (let j = y + 4; j < gy - 4; j++) for (let x = opts.net[0]; x < opts.net[1]; x++) if ((x + j) % 3 === 0 || (x - j) % 3 === 0) L.px(x, j, hex('#2a5a3a'), 120);
  pop(L, x0 - 2, y - 22, x1 - x0 + 4, gy - y + 22);
}

// A big lit billboard panel with a bulb rim, giant invented glyphs and a sub line; emissive (light comes from the room
// light list). Frame and a short service ladder.
function billboard(L, x, y, w, h, seed, tube, panel) {
  L.rect(x - 3, y - 3, w + 6, h + 6, hex('#141218')); L.rect(x - 3, y - 3, w + 6, 1, hex('#3a3640'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { L.px(x + i, y + j, shade(panel, 0.75 + 0.25 * bayer(x + i, y + j) + (j < 2 ? 0.3 : 0))); L.aux(x + i, y + j, 0, 70); }
  const n = Math.max(1, Math.floor((w - 8) / 22)), gw = Math.floor((w - 8) / n);
  for (let k = 0; k < n; k++) hangulSyllable((qx, qy) => { for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const px = x + 4 + (qx - (x + 4 + k * gw)) * 2 + k * gw + dx, py = y + 5 + (qy - (y + 5)) * 2 + dy; if (px < x + w - 2 && py < y + h - 8) { L.px(px, py, tube); L.aux(px, py, 0, 255); } } }, x + 4 + k * gw, y + 5, Math.floor(gw / 2) - 1, Math.floor((h - 14) / 2), seed + k * 5);
  for (let i = 4; i < w - 4; i += 3) { L.px(x + i, y + h - 5, shade(tube, 0.75)); L.aux(x + i, y + h - 5, 0, 180); }
  for (let i = -2; i < w + 2; i += 4) { L.px(x + i, y - 2, hex('#fff0d0')); L.aux(x + i, y - 2, 0, 230); L.px(x + i, y + h + 1, hex('#fff0d0')); L.aux(x + i, y + h + 1, 0, 160); }
}

// A yellow high-voltage triangle with a black bolt.
function voltSign(L, x, y) {
  for (let j = 0; j < 8; j++) for (let i = -j / 2 - 0.5; i <= j / 2 + 0.5; i++) L.px(x + Math.round(i), y + j, j === 7 ? shade(D.hazard, 0.8) : shade(D.hazard, 1.35));
  for (const [dx, dy] of [[0, 2], [0, 3], [-1, 4], [0, 4], [0, 5], [1, 5]]) L.px(x + dx, y + dy, hex('#121010'));
  pop(L, x - 4, y, 9, 8);
}

// A side-on parked car in shadow (car park): body, glasshouse, wheels, a glint on the roofline, a tail light.
function parkedCar(L, x, gy, col, faceLeft = true) {
  const w = 44;
  for (let i = 0; i < w; i++) {
    const roof = i > 10 && i < 32 ? gy - 15 : gy - 9 + (i < 4 || i > w - 4 ? 2 : 0);
    for (let y = roof; y < gy - 3; y++) L.px(x + i, y, shade(col, (y === roof ? 1.5 : 0.85) * (0.9 + hash2(x + i, y) * 0.1)));
  }
  L.rect(x + 13, gy - 13, 8, 4, hex('#101822')); L.rect(x + 22, gy - 13, 8, 4, hex('#101822')); L.px(x + 14, gy - 13, hex('#6a7a90'));
  for (const wx of [x + 8, x + w - 9]) for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (Math.hypot(i, j) <= 3.2) L.px(wx + i, gy - 3 + j, Math.hypot(i, j) > 1.6 ? hex('#121216') : hex('#4a4a50'));
  const tx = faceLeft ? x + w - 2 : x; L.rect(tx, gy - 9, 2, 2, hex('#a02028')); L.emit(tx, gy - 9, 2, 2, 120);
  pop(L, x, gy - 15, w, 15);
}

// Chain-link fence panel (see-through diagonal mesh) with a top rail.
function chainLink(L, x0, x1, y0, y1, a = 130) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if ((x + y) % 4 === 0 || (x - y + 400) % 4 === 0) L.px(x, y, hex('#7a7e86'), a);
  L.rect(x0, y0, x1 - x0, 1, shade(D.metal, 1.2));
}

// A transformer cage in the canal: a steel roof deck (one solid tile: Kit stands on it), corner posts, mesh panels,
// porcelain insulators and a transformer body behind the live arcs (the arcs themselves are drawn live), warning signs.
function transformerCage(L, x0, x1, y, gy, ax0, ax1, seed) {
  for (let x = x0 - 2; x < x1 + 2; x++) for (let j = 0; j < 8; j++) L.px(x, y + j, shade(hex('#55585e'), (j === 0 ? 1.7 : j === 1 ? 1.2 : j === 7 ? 0.55 : 0.85) * ((x - x0) % 6 === 0 ? 0.8 : 1)));
  L.wet(x0 - 2, y, x1 - x0 + 4, 2, 150);
  for (let x = x0; x < x1; x += 8) { L.px(x, y + 3, hex('#d8c040')); L.px(x + 1, y + 3, hex('#141210')); } // hazard edge
  // back: the transformer tank with cooling fins and three insulator stacks over the arcs
  for (let yy = y + 8; yy < gy; yy++) for (let x = ax0 - 6; x < ax1 + 6; x++) L.px(x, yy, shade(hex('#2a2c32'), (x - ax0 + 6) % 3 === 0 ? 1.3 : 0.85));
  for (let k = 0; k < 3; k++) { const ix = ax0 + 4 + k * Math.floor((ax1 - ax0 - 8) / 2); for (let j = 0; j < 10; j++) L.rect(ix - (j % 3 === 1 ? 2 : 1), y + 9 + j, j % 3 === 1 ? 5 : 3, 1, shade(hex('#c8c4b8'), j % 3 === 1 ? 1 : 0.7)); }
  L.rect(ax0 - 6, gy - 4, ax1 - ax0 + 12, 4, shade(C.concrete, 0.8)); // plinth
  // mesh over the parts without arcs, posts at the corners and both sides of the arc bay
  chainLink(L, x0 + 2, ax0 - 1, y + 8, gy); chainLink(L, ax1 + 1, x1 - 2, y + 8, gy);
  for (const px of [x0, ax0 - 2, ax1, x1 - 2]) { L.rect(px, y + 8, 2, gy - y - 8, shade(C.pole, 1.4)); L.px(px, y + 8, shade(D.metal, 1.5)); }
  voltSign(L, x0 + 10, y + 22); voltSign(L, x1 - 10, y + 22);
  hanziBoard(L, x0 + 4, gy - 22, 16, 8, seed, shade(D.hazard, 0.6), hex('#141210'));
  pop(L, x0 - 2, y, x1 - x0 + 4, gy - y);
}

// Paint a puddle strip on a floor line (reflective, recorded as a room puddle for splashes).
function puddles(room, L, gy, spans) {
  for (const [a, b] of spans) {
    room.puddles.push([a, b]);
    for (let x = a; x <= b; x++) { const e = Math.min(x - a, b - x) < 3; for (let y = gy; y < gy + (e ? 2 : 4); y++) { L.px(x, y, C.puddle); L.aux(x, y, 1, 255); L.aux(x, y, 2, y - gy); } }
  }
}

// m4 Gom Market Gate (150x45, Justin's drawing 1): the market street at night. Stall canopies, a box truck, the gate
// tower over the street with its shutter jammed two tiles open and a torn cable arcing under it, then the climb east:
// pallets, a scaffold, the car park (two decks), the gate tower walkway, a billboard catwalk, the stair hut door.
function buildM4(room) {
  const { w, h } = room, gy = 41 * TILE; // 328
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  const layers = parallax(room, 0.22, 0.5, { fogAt: 0.42, seed: 404 });
  const A = { acs: [], drips: [], steam: [], gush: [], flags: [], flick: [], beacons: [], fish: [] };

  // back facades along the street (the car park and the gate tower are solid and painted over them below)
  const fx = facades(play, [
    { x0: 8, x1: 150, kind: 'brick', roof: 36 },
    { x0: 150, x1: 318, kind: 'plaster', roof: 92 },
    { x0: 318, x1: 470, kind: 'tile', roof: 28 },
    { x0: 470, x1: 580, kind: 'brick', roof: 128, bare: true },
    { x0: 580, x1: 704, kind: 'plaster', roof: 54 },
    { x0: 768, x1: 918, kind: 'brick', roof: 22 },
    { x0: 918, x1: 1024, kind: 'plaster', roof: 70 },
  ], gy, {
    lit: [[44, 100], [240, 170], [398, 66], [612, 120], [668, 160], [828, 96], [958, 120]], tv: [356, 168],
    noWin: [[88, 190, 130, 270], [718, 0, 768, 330], [768, 180, 1028, 215], [1004, 90, 1088, 175]],
  });
  A.acs.push(...fx.acs); A.beacons.push(...fx.beacons); A.tv = fx.tv;
  // cables strung across the street high up
  const cr = rng(404);
  for (let k = 0; k < 9; k++) { const x0 = cr.int(0, 620), x1 = x0 + cr.int(90, 200); play.cable(x0, cr.int(120, 200), x1, cr.int(120, 200), cr.int(6, 16), C.cable); }
  for (let k = 0; k < 3; k++) { const x0 = cr.int(768, 1028), x1 = x0 + cr.int(60, 140); play.cable(x0, cr.int(40, 90), x1, cr.int(40, 90), cr.int(6, 12), C.cable); }
  laundry(play, 160, 300, 150, 41); A.flags.push({ x: 200, y: 152, w: 5, h: 7, c: hex('#5a3a4a') });

  // ---- street level shops (strip painters draw against y = 224) ----
  const S = strip(w);
  plant(S, 100, GY0, 5, 1); bucket(S, 112, D.crateBlue);
  shutterFront(S, 136, 76, 176, 2);
  stall(S, 134, 202, { fruit: true }); plasticCrate(S, 112, GY0 - 8, 12, 8, D.crateRed);
  shutterFront(S, 226, 66, 178, 3); hanziBoard(S, 228, 160, 62, 12, 33, D.boardGreen, D.ink);
  binBag(S, 296, 12, 9, 7); wheelieBin(S, 308);
  shutterFront(S, 330, 70, 176, 4);
  stall(S, 326, 402, { cloth: [330, 360] }); styroBox(S, 404, GY0 - 7, 12, 7, 9);
  scooter(S, 420); bicycle(S, 444);
  poster(S, 542, 170, 10, 14, 5); poster(S, 554, 176, 8, 10, 6); gasCan(S, 548);
  // the open stretch before the gate (Justin, Dec 4: more room): a noodle bar, a shuttered shop, a bike rack
  shutterFront(S, 582, 98, 176, 7); hanziBoard(S, 590, 164, 80, 12, 81, D.boardGreen, D.ink, true);
  stall(S, 584, 676, { steamer: true });
  stool(S, 592, C.stoolRed); stool(S, 626, C.stoolBlue); stool(S, 660, C.stoolRed);
  plant(S, 682, GY0, 4, 1); bicycle(S, 640 + 56); plasticCrate(S, 572, GY0 - 8, 12, 8, D.crateBlue);
  shutterFront(S, 778, 50, 174, 5); shutterFront(S, 840, 46, 178, 6);
  hanziBoard(S, 780, 156, 46, 12, 61, D.boardRed, D.ink, true);
  binBag(S, 888, 12, 8, 8); bottleCrate(S, 902, GY0 - 7); cardboard(S, 914, GY0 - 10, 14, 10, 4);
  blit(play, S, gy - GY0);
  { const L2 = strip(w); const p = streetlight(L2, 262, 92); const q = streetlight(L2, 690, 92); blit(play, L2, gy - GY0); play.cable(p.topX + 9, p.topY - 3 + gy - GY0, 470, 150, 14, C.cable); play.cable(470, 150, q.topX - 4, q.topY - 3 + gy - GY0, 16, C.cable); }

  // neon: the start shop's magenta blade sign, a small amber one at the tile block
  const sg1 = sign(play, 96, 196, 12, 52, 3, NEON.magenta.tube, NEON.magenta.glow);
  A.flick.push({ x: 100, y: 220, px: sg1[sg1.length - 1], seed: 4 });
  sign(play, 452, 160, 10, 40, 8, NEON.amber.tube, NEON.amber.glow);
  A.drips.push(drainPipe(play, 146, 40, gy - 2)); A.drips.push(drainPipe(play, 702, 60, gy - 2));
  sign(play, 614, 150, 10, 36, 12, NEON.teal.tube, NEON.teal.glow);

  // ---- solids ----
  paintSolids(room, play, (tx, ty) => {
    if (tx === 0 && ty < 41) return 'skip';
    if (tx >= 8 && tx <= 11 && ty >= 34 && ty <= 38) return 'skip'; // the jammed shutter, painted below
    if (tx === 165 && ty < 14) return 'skip';
    if (ty >= 41) return 'street';
    if (tx >= 88 && tx <= 95) return 'concrete';
    if (tx >= 128) return 'concrete';
    return 'brick';
  });
  streetGround(play, 8, w - 8, gy, h);

  // ---- the start shop (Dec 4 teaching beat): Kit wakes inside a dark noodle shop; its roll shutter is jammed 2 tiles off
  // the street (x 64..96) and a torn cable fills the gap with live arcs, so the only way out is a roll. The building above it carries windows and the blade sign.
  {
    blockFace(play, 0, 0, 96, 268, 41, { lit: [[30, 168], [54, 78]], step: 24, pipe: false });
    // interior: back wall, a counter, shelves of tins and bottles, a bare bulb, a stack of chairs
    for (let y = 272; y < gy; y++) for (let x = 8; x < 64; x++) play.px(x, y, shade(hex('#2a2228'), 0.7 + hash2(x >> 2, y >> 2) * 0.15 + (y - 272) / 56 * 0.2));
    play.rect(8, 272, 56, 3, hex('#141016'));
    for (const sy of [284, 298]) { play.rect(12, sy, 30, 1, shade(C.wood, 1.2)); for (let x = 13; x < 41; x += 3) { const c = [hex('#a04a3a'), hex('#c8a040'), hex('#4a8a6a'), hex('#d8d0c0')][(x + sy) % 4]; play.rect(x, sy - 4 + (x % 2), 2, 4 - (x % 2), c); } }
    play.rect(36, 310, 26, 2, shade(C.wood, 1.35)); play.rect(36, 312, 26, 16, shade(C.wood, 0.7)); play.rect(37, 314, 24, 1, shade(C.wood, 0.9)); // counter
    play.rect(44, 304, 8, 6, hex('#6a6a70')); play.rect(44, 304, 8, 1, hex('#9a9aa0')); // a pot on the counter
    for (let k = 0; k < 3; k++) { play.rect(14, 320 - k * 4, 10, 1, C.stoolRed); play.rect(15, 321 - k * 4, 1, 7 - k, shade(C.stoolRed, 0.7)); play.rect(22, 321 - k * 4, 1, 7 - k, shade(C.stoolRed, 0.7)); }
    cageLamp(play, 30, 286, 12, hex('#ffd890'));
    hanziBoard(play, 44, 278, 18, 8, 12, D.boardRed, hex('#ffe0a0'), true);
    // the roll shutter: housing, slats, a bent bottom bar one tile off the street, street light spilling under it
    play.rect(62, 268, 36, 6, shade(C.shutter, 0.7)); play.rect(62, 268, 36, 1, shade(C.shutter, 1.2));
    for (let y = 274; y < 312; y++) for (let x = 64; x < 96; x++) {
      const k = (y - 274) % 4; let c = shade(C.shutter, k === 0 ? 1.25 : k === 3 ? 0.55 : 0.9);
      if (hash2(x >> 2, y >> 2) < 0.1) c = shade(C.rust, 1.1);
      play.px(x, y, c);
    }
    play.rect(64, 310, 32, 2, shade(D.metal, 1.4)); play.line(72, 311, 86, 309, shade(D.metal, 0.8));
    play.line(92, 274, 95, 300, C.cable); play.line(95, 300, 90, gy - 1, C.cable); voltSign(play, 100, 296); // the torn cable
    tag(play, 66, 290, 19, hex('#c84a8a'), 190);
    for (let x = 64; x < 96; x++) { play.px(x, gy - 1, hex('#d8b070')); play.emit(x, gy - 1, 1, 1, 90); } // the lit gap
    play.rect(62, 274, 2, 38, D.frame); play.rect(96, 268, 2, 44, D.frame);
  }
  puddles(room, play, gy, [[236, 280], [540, 568], [620, 660], [788, 828], [1138, 1188]]);

  // stall canopies (rows 38) and the box truck (61..69, rows 37..40)
  stallCanopy(play, 128, 208, 304, gy, C.awnGreen, C.awnCream);
  stallCanopy(play, 320, 408, 304, gy, C.awnRed, C.awnCream);
  cageLamp(play, 168, 320, 6); cageLamp(play, 364, 320, 6, hex('#ffc890'));
  boxTruck(play, 488, 560, 296, gy, 7);

  // ---- the gate tower (88..95, y 0..312): concrete piers, the name board, the giant GOM blade sign, the shutter jammed
  // 16 px off the street, the torn cable under it (the live arcs are drawn live), hazard plates ----
  {
    const x0 = 704, x1 = 768, yb = 312;
    for (let y = 0; y < yb; y++) for (let x = x0; x < x1; x++) {
      const pier = x - x0 < 8 || x1 - x < 8;
      let c = shade(pier ? hex('#3c3a44') : hex('#34323c'), (0.8 + grime(x, y, 72) * 0.3) * (0.92 + hash2(x, y) * 0.1));
      if (!pier && y % 32 === 0) c = shade(c, 0.6);
      if (pier && (x - x0 === 7 || x1 - x === 8)) c = shade(c, 0.55);
      play.px(x, y, c);
    }
    for (let x = x0 + 2; x < x1 - 2; x += 3) streak(play, x, 4 + Math.floor(hash2(x, 1) * 40), 20 + Math.floor(hash2(x, 2) * 60), 60);
    for (let y = 0; y < yb; y++) { play.px(x0 - 1, y, hex('#0a090d')); play.px(x1, y, hex('#0a090d')); play.px(x0, y, shade(hex('#7a7886'), 0.9 + hash2(1, y >> 1) * 0.2)); play.px(x1 - 1, y, shade(hex('#5a5866'), 0.9)); }
    play.wet(x0, 0, 1, yb, 110); play.wet(x1 - 1, 0, 1, yb, 80);
    for (let y = 40; y < yb - 60; y += 52) { play.rect(x0, y, 8, 2, shade(hex('#5a5866'), 1.1)); play.rect(x1 - 8, y, 8, 2, shade(hex('#4a4856'), 1.0)); } // pier bands
    for (let y = 24; y < 200; y += 48) { play.rect(x0 + 10, y, x1 - x0 - 20, 14, hex('#121118')); window_(play, x0 + 14, y + 1, y === 72, 70 + y); window_(play, x0 + 40, y + 1, false, 71 + y); }
    // the GOM blade sign hangs off the tower's west pier (magenta, the district landmark)
    const gs = sign(play, x0 - 14, 112, 14, 76, 61, NEON.magenta.tube, NEON.magenta.glow);
    A.flick.push({ x: x0 - 8, y: 150, px: gs[1], seed: 9 });
    hanziBoard(play, x0 + 6, 222, x1 - x0 - 12, 14, 72, D.boardRed, hex('#e8d0a0'), true);
    // shutter housing and the jammed roll shutter
    play.rect(x0 + 2, 244, x1 - x0 - 4, 8, shade(C.shutter, 0.7)); play.rect(x0 + 2, 244, x1 - x0 - 4, 1, shade(C.shutter, 1.2));
    for (let y = 252; y < yb; y++) for (let x = x0 + 4; x < x1 - 4; x++) {
      const s = (y - 252) % 4; let c = shade(C.shutter, s === 0 ? 1.25 : s === 3 ? 0.55 : 0.9);
      if (hash2(x >> 2, y >> 2) < 0.08) c = shade(C.rust, 1.1);
      play.px(x, y, c);
    }
    tag(play, x0 + 8, 266, 77, hex('#4a8a8a'), 170);
    play.rect(x0 + 4, yb - 2, x1 - x0 - 8, 2, shade(D.metal, 1.4)); // bottom bar, bent
    play.line(x0 + 20, yb - 1, x0 + 34, yb - 3, shade(D.metal, 0.8));
    voltSign(play, x0 - 6, 286); voltSign(play, x1 + 5, 286);
    // the torn cable: hangs out of the housing on the east pier and lies across the street under the shutter
    play.line(x1 - 6, 252, x1 - 2, 300, C.cable); play.line(x1 - 2, 300, x1 - 10, gy - 1, C.cable);
    for (let x = x0 + 2; x < x1 - 4; x++) play.px(x, gy - 1 - Math.round(Math.abs(Math.sin(x * 0.2)) * 1.2), hex('#1a1820'));
    play.rect(x0 - 2, yb, 4, 2, shade(D.metal, 0.9)); play.rect(x1 - 2, yb, 4, 2, shade(D.metal, 0.9));
    // the tower walkway (row 25, x 768..992): steel catwalk with knee braces back to the east pier
    catwalk(play, 768, 992, 200, { wallX: 768 });
    bulkhead(play, 780, 176, hex('#ffe2b0'));
  }

  // ---- east of the gate: pallets (104..109, rows 37..40), scaffold deck (116..122, row 33) ----
  palletStack(play, 832, 880, 296, gy, 88);
  scaffold(play, 928, 984, 264, gy, { net: [948, 966] });
  cageLamp(play, 974, 282, 8, hex('#ffd890'));

  // ---- the car park (128..164): deck 1 (rows 29..30), the roof (rows 17..18), the stair hut (rows 10..13) ----
  {
    const cx0 = 1024, cx1 = 1320;
    const band = (x0, y0, y1, n) => { // one storey's back wall: dark concrete, a painted band, the level number
      for (let y = y0; y < y1; y++) for (let x = x0; x < cx1; x++) play.px(x, y, shade(hex('#26262e'), (0.85 + grime(x, y, n) * 0.25) * (y > y1 - 10 ? 0.75 : 1)));
      play.rect(x0, y0 + 16, cx1 - x0, 3, shade(D.hazard, 0.55));
      drawStencil(play, x0 + 26, y0 + 26, 'P' + n);
      for (let x = x0 + 4; x < cx1 - 8; x += 80) { // columns in front of the back wall
        play.rect(x, y0, 10, y1 - y0, shade(hex('#3a3a44'), 1.0)); play.rect(x, y0, 1, y1 - y0, shade(hex('#5a5a66'), 1)); play.rect(x + 9, y0, 1, y1 - y0, hex('#1c1c22'));
        for (let y = y1 - 18; y < y1 - 2; y += 4) play.rect(x, y, 10, 2, (y >> 2) % 2 ? shade(D.hazard, 0.8) : hex('#141414'));
        pop(play, x, y0, 10, y1 - y0);
      }
      for (let x = x0 + 30; x < cx1 - 20; x += 40) { play.rect(x, y0 + 2, 18, 2, hex('#cfefff')); play.emit(x, y0 + 2, 18, 2, x % 80 < 40 ? 255 : 90); } // strip lights
    };
    band(cx0, 248, gy, 1);
    band(1088, 152, 232, 2);
    parkedCar(play, 1158, gy, hex('#3a4a5a')); parkedCar(play, 1248, gy, hex('#5a2a2e'), false);
    parkedCar(play, 1208, 232, hex('#4a4a52'));
    play.line(1268, 232, 1320, 200, shade(C.concrete, 0.9)); play.line(1268, 231, 1320, 199, shade(C.concrete, 1.3)); // ramp up the back
    // slab faces: a hazard-striped edge and a dripping underside
    for (const [a, b, y] of [[cx0, 1320, 232], [1088, 1320, 136]]) {
      for (let x = a; x < b; x++) if (Math.floor(x / 6) % 2) play.px(x, y + 9, shade(D.hazard, 0.9));
      for (let x = a + 6; x < b; x += 23) A.drips.push({ x, y: y + 16 });
    }
    hanziBoard(play, 1138, 236, 44, 10, 91, D.boardBlue, D.ink);
    // the stair hut (rows 10..13 solid) and its door at the east edge (rows 14..16)
    for (let y = 112; y < 136; y++) for (let x = 1272; x < 1320; x++) play.px(x, y, shade(hex('#34323a'), 0.85 + grime(x, y, 5) * 0.25));
    play.rect(1308, 112, 12, 24, hex('#d8b070')); play.emit(1308, 112, 12, 24, 120); play.rect(1310, 116, 8, 20, hex('#f0d8a0')); // lit stairwell through the door
    play.rect(1306, 112, 2, 24, D.frame);
    play.rect(1286, 116, 12, 6, hex('#0a1a12')); for (let i = 0; i < 10; i++) for (let j = 0; j < 4; j++) if ((i + j) % 3) { play.px(1287 + i, 117 + j, hex('#3ac878')); play.emit(1287 + i, 117 + j, 1, 1, 120); }
    waterTank(play, 1104, 136, 18, 13); acBox(play, 1164, 125, 4, true); acBox(play, 1182, 125, 5, false);
    play.rect(1248, 96, 1, 40, shade(C.pole, 1.3)); A.beacons.push([1248, 95]);
    play.line(1248, 96, 1232, 135, hex('#202024')); play.line(1248, 96, 1262, 135, hex('#202024'));
  }
  // the billboard on the car park's west corner and its catwalk (row 21, one-way)
  billboard(play, 1012, 98, 64, 58, 31, hex('#9ff8ee'), shade(C.teal, 0.32));
  for (const lx of [1024, 1064]) { play.rect(lx, 176, 2, 56, shade(C.pole, 1.1)); play.line(lx, 176, lx + 14, 230, shade(C.pole, 0.8)); }
  catwalk(play, 1008, 1064, 168, { rail: false });
  play.rect(1008, 157, 56, 1, shade(C.pole, 1.6)); for (let x = 1009; x < 1064; x += 9) play.rect(x, 157, 1, 11, shade(C.pole, 1.3));

  // ---- foreground and life ----
  tag(play, 104, gy - 40, 21, hex('#7a4a8a')); tag(play, 232, gy - 34, 22, hex('#3a7a8a')); tag(play, 780, gy - 30, 23, hex('#8a4a4a')); tag(play, 650, gy - 34, 24, hex('#4a8a5a'));
  foreClutter(front, [[430, 'bin', 3], [600, 'crates', 6], [898, 'crates', 4], [1218, 'bin', 5]], h);
  front.cable(150, 3, 470, 10, 16, hex('#0c0c10')); front.cable(520, 6, 720, 4, 14, hex('#0c0c10')); front.cable(788, 2, 1008, 12, 12, hex('#0c0c10'));
  A.steam.push({ x: 540, y: gy - 2, w: 12, h: 40, n: 16 }, { x: 626, y: gy - 30, w: 8, h: 30, n: 10 }, { x: 1258, y: 248, w: 10, h: 30, n: 12 });
  A.gush.push({ x: 1318, y: 248, len: 80 });

  const lights = [
    { id: 'shop', x: 30, y: 290, radius: 64, r: 1.5, g: 1.0, b: 0.55, haze: 0.5 },
    { id: 'sign1', x: 102, y: 222, radius: 120, r: 1.5, g: 0.3, b: 1.05, haze: 0.9, flicker: 0.04 },
    { id: 'canopy1', x: 168, y: 324, radius: 72, r: 1.5, g: 1.0, b: 0.55, haze: 0.5 },
    { id: 'street1', x: 250, y: gy - 128, radius: 200, r: 1.7, g: 0.95, b: 0.42, haze: 0.5, cone: 0.62, dirX: 0.05, dirY: 1 },
    { id: 'canopy2', x: 364, y: 324, radius: 72, r: 1.5, g: 0.9, b: 0.5, haze: 0.5 },
    { id: 'amber', x: 457, y: 180, radius: 90, r: 1.5, g: 0.9, b: 0.35, haze: 0.8 },
    { id: 'noodle', x: 614, y: 300, radius: 80, r: 1.5, g: 0.95, b: 0.5, haze: 0.5 },
    { id: 'teal', x: 619, y: 168, radius: 90, r: 0.22, g: 1.15, b: 1.02, haze: 0.8 },
    { id: 'street2', x: 678, y: gy - 128, radius: 180, r: 1.7, g: 0.95, b: 0.42, haze: 0.5, cone: 0.62, dirX: 0.05, dirY: 1 },
    { id: 'gom', x: 696, y: 150, radius: 175, r: 1.5, g: 0.3, b: 1.05, haze: 0.9 },
    { id: 'walk', x: 780, y: 180, radius: 120, r: 1.45, g: 1.05, b: 0.7, haze: 0.6 },
    { id: 'scaffold', x: 974, y: 284, radius: 90, r: 1.5, g: 1.0, b: 0.5, haze: 0.6 },
    { id: 'p1', x: 1168, y: 256, radius: 140, r: 0.8, g: 1.1, b: 1.3, haze: 0.4, flicker: 0.02 },
    { id: 'billboard', x: 1044, y: 128, radius: 165, r: 0.25, g: 1.15, b: 1.05, haze: 0.9 },
    { id: 'p2', x: 1208, y: 160, radius: 110, r: 0.8, g: 1.1, b: 1.3, haze: 0.4 },
    { id: 'door', x: 1312, y: 122, radius: 80, r: 1.5, g: 1.05, b: 0.6, haze: 0.6 },
  ];
  return finish(room, { ...layers, play, front }, lights, A, {
    ambient: [0.15, 0.13, 0.2],
    drips: [[128, 208, 312, gy], [320, 408, 312, gy], [1024, 1320, 248, gy]],
  });
}

// Rooftop clutter on a roof line ry between x0 and x1 (behind the walk line): parapet rail, a tank, vents, an antenna
// with a beacon, a satellite dish, a stair hut. Returns beacon points.
function roofTop(L, x0, x1, ry, seed, opts = {}) {
  const r = rng(seed), out = [];
  for (let x = x0 + 2; x < x1 - 2; x += 5) L.rect(x, ry - 5, 1, 5, C.pole);
  L.rect(x0 + 2, ry - 6, x1 - x0 - 4, 1, shade(C.pole, 1.4));
  if (opts.hut) { const [hx, hw] = opts.hut; L.rect(hx, ry - 22, hw, 22, shade(C.concrete, 0.75)); L.rect(hx - 1, ry - 23, hw + 2, 2, shade(C.concrete, 1.15)); L.rect(hx + 4, ry - 16, 7, 16, D.frame); L.rect(hx + 5, ry - 15, 5, 15, hex('#2a2c32')); pop(L, hx, ry - 23, hw, 23); }
  if (opts.tank) waterTank(L, opts.tank, ry, 18, 13);
  for (let k = 0; k < (opts.vents ?? 2); k++) { const vx = r.int(x0 + 6, x1 - 16); L.rect(vx, ry - 7, 8, 7, shade(C.concrete, 0.8)); L.rect(vx - 1, ry - 8, 10, 1, D.metal); pop(L, vx - 1, ry - 8, 10, 8); }
  if (opts.antenna) { const ax = opts.antenna; L.rect(ax, ry - 40, 1, 40, shade(C.pole, 1.2)); for (let j = ry - 38; j < ry - 8; j += 6) L.rect(ax - 3, j, 7, 1, shade(C.pole, 1.2)); L.line(ax, ry - 40, ax - 14, ry - 1, hex('#202024')); L.line(ax, ry - 40, ax + 12, ry - 1, hex('#202024')); out.push([ax, ry - 41]); }
  if (opts.dish) { const dx = opts.dish; for (let k = 0; k < 9; k++) L.px(dx + k, ry - 6 - Math.round(Math.abs(k - 4) * 0.8), hex('#7a7a80')); L.rect(dx + 4, ry - 5, 1, 5, C.pole); }
  return out;
}

// m5 Gom Market Roofs (150x40, Justin's drawing 2): the tenement roof start, its fire escape, the billboard walkway on a
// steel truss, the market tower (roof, arcade passage at street level, the wall laser on its east face), a van, the
// right block's fire escape landing and roof, out east over the roof.
function buildM5(room) {
  const { w, h } = room, gy = 34 * TILE; // 272
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  const layers = parallax(room, 0.25, 0.55, { fogAt: 0.4, seed: 505 });
  const A = { acs: [], drips: [], steam: [], gush: [], flags: [], flick: [], beacons: [], fish: [] };

  // back facades between the masses
  const fx = facades(play, [
    { x0: 192, x1: 424, kind: 'brick', roof: 18 },
    { x0: 648, x1: 780, kind: 'plaster', roof: 60 },
    { x0: 780, x1: 896, kind: 'tile', roof: 96 },
  ], gy, { lit: [[214, 60], [700, 120], [820, 160]], tv: [740, 196], noWin: [[272, 80, 404, 280], [396, 170, 424, 240]] });
  A.acs.push(...fx.acs); A.beacons.push(...fx.beacons); A.tv = fx.tv;
  const cr = rng(505);
  for (let k = 0; k < 5; k++) { const x0 = cr.int(640, 1000), x1 = x0 + cr.int(80, 180); play.cable(x0, cr.int(60, 150), x1, cr.int(60, 150), cr.int(6, 14), C.cable); }

  // street level shops in the gaps
  const S = strip(w);
  shutterFront(S, 652, 56, 176, 11); hanziBoard(S, 654, 158, 52, 12, 71, D.boardBlue, D.ink);
  shutterFront(S, 790, 44, 180, 12); binBag(S, 838, 12, 9, 3); plasticCrate(S, 852, GY0 - 8, 12, 8, D.crateBlue);
  meterBox(S, 708, 186, 2); poster(S, 724, 178, 9, 13, 8);
  binBag(S, 200, 12, 9, 4); wheelieBin(S, 214); cardboard(S, 384, GY0 - 10, 14, 10, 6); bucket(S, 402, D.crateRed);
  blit(play, S, gy - GY0);
  { const L2 = strip(w); streetlight(L2, 712, 96); blit(play, L2, gy - GY0); }

  // ---- solids ----
  paintSolids(room, play, (tx, ty) => {
    if (tx === 0 && ty < 16) return 'skip';
    if (ty >= 34) return 'street';
    if (tx <= 23) return 'brick';
    if (tx >= 53 && tx <= 80) return 'tile';
    return 'plaster';
  });
  streetGround(play, 0, w, gy, h);
  puddles(room, play, gy, [[300, 340], [690, 730], [820, 846]]);

  // ---- the tenement (0..23, roof y 128): window rows, a shop at street level, roof clutter, the fire escape ----
  blockFace(play, 0, 128, 192, 236, 501, { lit: [[30, 146], [118, 206]], off: 2 });
  { const T2 = strip(w); shutterFront(T2, 20, 64, 190, 13); awning(T2, 18, 92, 180, C.awnGreen, C.awnCream); shutterFront(T2, 110, 60, 186, 14); blit(play, T2, gy - GY0); }
  A.beacons.push(...roofTop(play, 0, 192, 128, 51, { tank: 26, hut: [120, 30], antenna: 170, dish: 80 }));
  laundry(play, 52, 110, 108, 52); A.flags.push({ x: 70, y: 110, w: 5, h: 7, c: hex('#4a5a7a') });
  for (const [y, lad] of [[240, 0], [208, 222], [176, 200]]) fireEscape(play, 192, 232, y, { ladder: lad || undefined, pots: y === 208 ? [198] : undefined, laundry: y === 176 });
  for (const [ax, ay, bx, by] of [[196, 240, 228, 208], [228, 208, 196, 176]]) { play.line(ax, ay - 1, bx, by - 1, shade(C.pole, 1.3)); play.line(ax, ay - 8, bx, by - 8, shade(C.pole, 1.0)); }
  cageLamp(play, 212, 190, 10);

  // ---- the billboard walkway (31..46, row 20 solid) on its truss, the giant lit ad above it ----
  billboard(play, 286, 86, 100, 60, 77, C.magentaTube, shade(C.magenta, 0.3));
  for (const lx of [290, 320, 350, 378]) { play.rect(lx, 168, 2, gy - 168, shade(C.pole, 1.25)); play.rect(lx - 1, gy - 2, 4, 2, D.metalDark); }
  for (let y = 176; y < gy - 8; y += 20) { play.rect(290, y, 90, 1, shade(C.pole, 1.0)); for (let x = 290; x < 378; x += 30) play.line(x + 1, y, x + 29, y + 19, shade(C.pole, 0.8)); }
  catwalk(play, 280, 384, 160, {});
  A.flick.push({ x: 332, y: 100, px: [[332, 100], [333, 100], [334, 100], [332, 101]], seed: 5 });

  // ---- the market tower (53..80): window rows, a teal blade sign off its west face, the arcade passage (rows 30..33)
  // with a lit noodle counter, the laser mount on its east face, roof clutter and a dead roof sign ----
  blockFace(play, 424, 128, 648, 236, 531, { lit: [[468, 150], [590, 180]], step: 24 });
  const bs = sign(play, 404, 180, 12, 46, 17, NEON.teal.tube, NEON.teal.glow); A.flick.push({ x: 408, y: 200, px: bs[0], seed: 6 });
  for (let y = 240; y < gy; y++) for (let x = 424; x < 648; x++) { const t = (x & 7) === 7 || y % 6 === 5; play.px(x, y, t ? hex('#24222a') : shade(hex('#3a3640'), 0.85 + hash2(x >> 3, (y / 6) | 0) * 0.2)); }
  play.rect(424, 240, 224, 3, shade(C.concrete, 0.55));
  play.rect(424, 226, 224, 14, shade(C.concrete, 0.85)); play.rect(424, 226, 224, 1, shade(D.concreteHi, 1.3)); play.rect(424, 239, 224, 1, hex('#121016'));
  hanziBoard(play, 470, 228, 130, 9, 54, D.boardGreen, hex('#e8d8a8'), true);
  for (const mx of [424, 640]) { play.rect(mx, 226, 8, 46, shade(C.concrete, 0.7)); play.rect(mx + (mx < 500 ? 7 : 0), 226, 1, 46, mx < 500 ? hex('#7a7886') : hex('#121016')); }
  for (let x = 440; x < 640; x += 48) { play.rect(x, 243, 14, 1, hex('#ffe8c0')); play.emit(x, 243, 14, 1, 200); }
  { const P = strip(w); shutterFront(P, 440, 60, 196, 21); stall(P, 520, 584, { cloth: [522, 548] }); shutterFront(P, 594, 46, 198, 22); blit(play, P, gy - GY0); }
  hanziBoard(play, 520, 248, 64, 10, 53, D.boardRed, hex('#ffe0a0'), true);
  play.rect(648, 188, 4, 16, shade(D.metal, 0.8)); play.rect(648, 188, 4, 1, shade(D.metal, 1.3)); play.px(650, 196, hex('#a03030')); // laser mount plate
  play.line(650, 204, 650, 236, C.cable);
  A.beacons.push(...roofTop(play, 424, 648, 128, 53, { tank: 440, antenna: 626, vents: 2 }));
  { // a dead rooftop sign frame: lattice, a few amber letters still lit
    const bx = 480, by = 70, bw = 110, bh = 30;
    for (let x = bx; x < bx + bw; x += 22) play.rect(x, by + bh, 1, 128 - by - bh, C.pole);
    play.rect(bx, by, bw, bh, hex('#141218'));
    for (let k = 0; k < 4; k++) hangulSyllable((qx, qy) => { const lit = k === 1 || k === 3; play.px(qx, qy, lit ? NEON.amber.tube : D.deadTube); if (lit) play.aux(qx, qy, 0, 230); }, bx + 6 + k * 26, by + 5, 18, 20, 91 + k);
  }

  // ---- the van (92..100, rows 31..33), the right block's fire escape landing (106..111, row 27) ----
  boxTruck(play, 736, 808, 248, gy, 9, hex('#4a5a6a'));
  fireEscape(play, 848, 896, 216, { ladder: 856, pots: [884] });
  cageLamp(play, 872, 232, 8);

  // ---- the right block (112..149, roof y 184): window rows, a shop, roof clutter, an amber roof sign ----
  blockFace(play, 896, 184, 1200, 236, 561, { lit: [[960, 196], [1120, 196]] });
  { const R2 = strip(w); shutterFront(R2, 908, 70, 188, 23); awning(R2, 906, 980, 178, C.awnRed, C.awnCream); shutterFront(R2, 1000, 60, 190, 24); shutterFront(R2, 1080, 90, 188, 25); blit(play, R2, gy - GY0); }
  A.beacons.push(...roofTop(play, 896, 1200, 184, 56, { tank: 920, vents: 3, dish: 1010 }));
  const rs = sign(play, 1040, 128, 44, 14, 33, NEON.amber.tube, NEON.amber.glow); void rs;
  for (const lx of [1046, 1076]) play.rect(lx, 144, 1, 40, C.pole);
  for (let x = 1170; x < 1200; x += 6) { play.px(x, 176, hex('#ffd890')); play.emit(x, 176, 1, 1, 200); } // a string of bulbs over the way out
  play.cable(1140, 170, 1200, 172, 4, C.cable);

  tag(play, 40, gy - 30, 31, hex('#7a4a8a')); tag(play, 660, gy - 34, 32, hex('#3a7a8a')); tag(play, 1004, gy - 30, 33, hex('#5a8a4a'));
  foreClutter(front, [[150, 'bin', 11], [700, 'crates', 12], [1000, 'bin', 13]], h);
  front.cable(380, 2, 640, 14, 16, hex('#0c0c10')); front.cable(900, 4, 1160, 10, 14, hex('#0c0c10'));
  A.steam.push({ x: 560, y: 236, w: 14, h: 30, n: 14 }, { x: 140, y: 122, w: 10, h: 40, n: 14 });

  const lights = [
    { id: 'fe', x: 212, y: 196, radius: 80, r: 1.45, g: 1.0, b: 0.6, haze: 0.5 },
    { id: 'billboard', x: 336, y: 120, radius: 195, r: 1.5, g: 0.3, b: 1.05, haze: 0.9 },
    { id: 'blade', x: 410, y: 204, radius: 110, r: 0.22, g: 1.15, b: 1.02, haze: 0.9, flicker: 0.03 },
    { id: 'passage', x: 552, y: 250, radius: 115, r: 1.5, g: 1.0, b: 0.55, haze: 0.5 },
    { id: 'street', x: 700, y: gy - 124, radius: 190, r: 1.7, g: 0.95, b: 0.42, haze: 0.5, cone: 0.62, dirX: 0.05, dirY: 1 },
    { id: 'fe2', x: 872, y: 236, radius: 80, r: 1.45, g: 1.0, b: 0.6, haze: 0.5 },
    { id: 'roofsign', x: 1062, y: 140, radius: 150, r: 1.5, g: 0.9, b: 0.35, haze: 0.8 },
  ];
  return finish(room, { ...layers, play, front }, lights, A, {
    ambient: [0.15, 0.13, 0.2],
    drips: [[192, 232, 176, gy], [280, 384, 168, gy]],
  });
}

// m6 Gom Market Shaft (132x48, Justin's drawing 3), the stage finale: the stepped canal bank, the canal (a back
// retaining wall with outfalls under the city), two transformer cages on columns of live arcs, the pump house, the
// building hanging over the canal with a culvert under it, the light well (wall-hop shaft) out to the sky.
function buildM6(room) {
  const { w, h } = room, gy = 44 * TILE; // 352
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  const layers = parallax(room, 0.2, 0.5, { fogAt: 0.35, seed: 606 });
  const A = { acs: [], drips: [], steam: [], gush: [], flags: [], flick: [], beacons: [], fish: [] };
  const wy = 200; // top of the canal's back retaining wall (the street above it)

  // the city above the canal
  const fx = facades(play, [
    { x0: 0, x1: 160, kind: 'brick', roof: 30 },
    { x0: 160, x1: 330, kind: 'tile', roof: 8 },
    { x0: 330, x1: 520, kind: 'plaster', roof: 52 },
    { x0: 520, x1: 700, kind: 'brick', roof: 18 },
    { x0: 700, x1: 896, kind: 'plaster', roof: 70 },
  ], wy, { lit: [[60, 80], [250, 40], [420, 120], [610, 60], [790, 110]], tv: [470, 150], noWin: [[214, 70, 262, 150], [740, 100, 790, 170]] });
  A.acs.push(...fx.acs); A.beacons.push(...fx.beacons); A.tv = fx.tv;
  const s1 = sign(play, 226, 76, 14, 62, 13, NEON.magenta.tube, NEON.magenta.glow); A.flick.push({ x: 230, y: 100, px: s1[0], seed: 3 });
  sign(play, 752, 104, 12, 50, 29, NEON.amber.tube, NEON.amber.glow);
  // the street above the canal: railing, lamp posts (their light is low and warm), parked scooter silhouettes
  { const T2 = strip(w); streetlight(T2, 420, 120); scooter(T2, 300); bicycle(T2, 610); binBag(T2, 680, 12, 9, 2); blit(play, T2, wy - GY0); }
  // the retaining wall: concrete panels with seams, a slime line, outfalls that dribble, graffiti
  for (let y = wy; y < gy; y++) for (let x = 0; x < 896; x++) {
    let c = shade(D.concrete, (0.72 + grime(x, y, 66) * 0.3) * (0.92 + hash2(x, y) * 0.1) * (1 - (y - wy) / (gy - wy) * 0.25));
    if (x % 64 === 0 || (y - wy) % 48 === 0) c = shade(c, 0.6);
    if (y > gy - 30) c = mix(c, D.slime, Math.min(0.6, (y - gy + 30) / 40));
    play.px(x, y, c);
  }
  play.rect(0, wy, 896, 2, shade(C.curb, 1.5)); play.wet(0, wy, 896, 1, 120);
  for (let x = 0; x < 896; x += 4) play.rect(x, wy - 10, 1, 10, shade(C.pole, 1.1)); play.rect(0, wy - 10, 896, 1, shade(C.pole, 1.5)); play.rect(0, wy - 5, 896, 1, C.pole);
  for (const ox of [300, 600, 840]) {
    for (let j = -10; j <= 10; j++) for (let i = -10; i <= 10; i++) { const d = Math.hypot(i, j); if (d < 10) play.px(ox + i, 300 + j, d > 8 ? shade(D.concreteHi, 0.8) : shade(hex('#08090a'), 1 + hash2(i, j) * 0.4)); }
    for (let i = -7; i <= 7; i += 3) play.rect(ox + i, 291, 1, 18, shade(D.metal, 0.6));
    A.gush.push({ x: ox, y: 308, len: gy - 308 });
  }
  for (let x = 20; x < 880; x += 140) streak(play, x, wy + 4, 60, 90, C.rust);
  tag(play, 380, 260, 41, hex('#6a4a7a'), 150); tag(play, 690, 250, 42, hex('#4a7a6a'), 150); tag(play, 160, 270, 43, hex('#7a6a3a'), 150);
  drawStencil(play, 520, 240, 'M3');
  for (const [cy, col] of [[244, hex('#3a4248')], [250, hex('#4a3a30')]]) { play.rect(176, cy, 720, 4, col); play.rect(176, cy, 720, 1, shade(col, 1.45)); play.rect(176, cy + 4, 720, 1, hex('#0e0e12')); for (let x = 190; x < 896; x += 48) { play.rect(x, cy - 1, 3, 6, D.metalDark); streak(play, x + 1, cy + 5, 14 + (x % 30), 90, C.rust); } pop(play, 176, cy - 1, 720, 7); }
  for (const vx of [270, 520, 760]) { for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2; play.px(vx + Math.round(Math.cos(t) * 4), 246 + Math.round(Math.sin(t) * 4), hex('#8a3030')); } play.line(vx - 3, 246, vx + 3, 246, hex('#5a2626')); play.line(vx, 243, vx, 249, hex('#5a2626')); }
  for (const lx of [200, 470, 700]) { play.rect(lx, wy, 1, gy - wy, shade(C.pole, 1.3)); play.rect(lx + 7, wy, 1, gy - wy, shade(C.pole, 1.3)); for (let y = wy + 4; y < gy; y += 6) play.rect(lx, y, 8, 1, shade(C.pole, 1.5)); pop(play, lx, wy, 8, gy - wy); }
  for (let x = 0; x < 896; x++) { const n = Math.floor(hash2(x, 77) * 7) + (hash2(x >> 3, 5) < 0.3 ? 8 : 0); for (let j = 0; j < n; j++) play.px(x, wy + 2 + j, shade(D.slimeHi, 1.1 - j * 0.08), 200 - j * 12); } // moss off the lip
  for (let x = 180; x < 880; x += 150) { for (let y = 286; y < 330; y += 8) { play.rect(x, y, 6, 1, hex('#8a8670'), 140); } drawText(play, 'H-1', x + 8, 300, hex('#8a8670'), 140); }
  bulkhead(play, 330, 272, hex('#ffd8a0')); bulkhead(play, 820, 272, hex('#c8fff4'));
  for (const [px, py, pw] of [[440, 268, 24], [580, 262, 30]]) { poster(play, px, py, 10, 13, px); poster(play, px + 12, py + 3, 9, 11, px + 1); hanziBoard(play, px - 6, py - 14, pw, 9, px, D.boardRed, D.ink); }

  // ---- solids ----
  paintSolids(room, play, (tx, ty) => {
    if (ty === 0 && tx >= 1 && tx <= 111) return 'skip';
    if (tx === 0 && ty < 30) return 'skip';
    if (ty >= 44) return 'concrete';
    if (tx <= 21) return 'concrete';
    if (tx >= 60 && tx <= 72) return 'brick';
    if (tx >= 112 && tx <= 121) return 'plaster';
    return 'brick';
  });
  // the canal floor: a shallow stream channel, puddles
  for (let x = 176; x < 1024; x++) for (let y = gy; y < gy + 5; y++) { play.px(x, y, shade(hex('#1a2228'), 0.9 + hash2(x, y) * 0.2)); play.aux(x, y, 1, 230); play.aux(x, y, 2, y - gy); }
  play.rect(176, gy, 848, 1, shade(C.curb, 1.3));
  puddles(room, play, gy, [[230, 300], [600, 640], [760, 820]]);

  // the canal bank steps: a railing along the top ledge, a lamp post at the start, moss on each riser
  for (let k = 0; k < 7; k++) { const sx = (10 + k * 2) * TILE, sy = (30 + k * 2) * TILE; for (let y = sy; y < sy + 16; y++) for (let x = 0; x < sx; x++) if (hash2(x, y) < 0.05 && y > sy + 3) play.px(x, y, D.slimeHi, 120); play.rect(sx - 1, sy, 1, 16, shade(D.concreteHi, 1.1)); }
  for (let k = 0; k < 7; k++) { const sx = (10 + k * 2) * TILE, sy = (30 + k * 2) * TILE; play.rect(sx - 10, sy, 10, 1, shade(D.hazard, 1.1)); play.rect(sx - 10, sy + 1, 10, 1, shade(D.hazard, 0.6)); }
  play.line(84, 228, 180, 324, shade(C.pole, 1.5)); play.line(84, 232, 180, 328, C.pole); for (let k = 0; k < 7; k++) play.rect(84 + k * 16, 228 + k * 16, 1, 12, shade(C.pole, 1.3)); // handrail down the steps
  for (let x = 4; x < 76; x += 4) play.rect(x, 228, 1, 12, shade(C.pole, 1.3)); play.rect(2, 228, 76, 1, shade(C.pole, 1.6)); play.rect(2, 233, 76, 1, C.pole);
  play.rect(60, 196, 2, 44, shade(C.pole, 1.3)); play.rect(54, 194, 10, 3, shade(C.pole, 1.5)); play.rect(55, 197, 8, 1, hex('#ffd8a0')); play.emit(55, 197, 8, 1, 255);
  hanziBoard(play, 12, 290, 40, 12, 15, D.boardGreen, D.ink); drawStencil(play, 30, 320, 'S1');
  A.drips.push(drainPipe(play, 150, 270, 330));

  // transformer cages (roof row 36, arcs 47..51 and 81..85) and the pump house (60..72, rows 40..43)
  transformerCage(play, 352, 440, 288, gy, 384, 416, 7);
  transformerCage(play, 624, 712, 288, gy, 656, 688, 8);
  {
    const x0 = 480, x1 = 584, y0 = 320;
    play.rect(x0 + 40, y0 + 6, 16, 26, D.frame); play.rect(x0 + 41, y0 + 7, 14, 25, hex('#3a3c42')); for (let y = y0 + 9; y < gy; y += 4) play.rect(x0 + 41, y, 14, 1, hex('#30323a'));
    play.rect(x0 + 52, y0 + 18, 2, 3, D.metal);
    play.rect(x0 + 10, y0 + 10, 12, 8, hex('#c8a060')); play.emit(x0 + 10, y0 + 10, 12, 8, 160); play.rect(x0 + 15, y0 + 10, 1, 8, D.frame); // lit window
    for (const px of [x0 + 66, x0 + 80]) { play.rect(px, y0 + 4, 6, gy - y0 - 4, shade(hex('#3a4a4a'), 1)); play.rect(px, y0 + 4, 1, gy - y0 - 4, shade(hex('#5a6a6a'), 1.2)); }
    for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2; play.px(x0 + 92 + Math.round(Math.cos(t) * 4), y0 + 16 + Math.round(Math.sin(t) * 4), hex('#8a3030')); }
    bulkhead(play, x0 + 48, y0 + 2, hex('#ffe2b0'));
    voltSign(play, x0 + 30, y0 + 8);
    A.steam.push({ x: x0 + 70, y: y0, w: 10, h: 40, n: 14 });
  }

  // the building over the canal (112..121, bottom row 40): window rows, a culvert lintel; the laser mount on its west face
  blockFace(play, 896, 0, 976, 300, 611, { lit: [[920, 60], [940, 180]], step: 26 });
  play.rect(896, 320, 80, 8, shade(D.concrete, 0.9)); play.rect(896, 327, 80, 1, shade(D.concreteHi, 1.2));
  for (let x = 900; x < 976; x += 9) A.drips.push({ x, y: 329 });
  for (let y = 328; y < gy; y++) for (let x = 896; x < 976; x++) play.px(x, y, shade(hex('#101418'), 0.8 + (x - 896) / 80 * 0.6 + hash2(x, y) * 0.1)); // the culvert, lit from the well
  play.rect(890, 292, 6, 16, shade(D.metal, 0.8)); play.rect(890, 292, 6, 1, shade(D.metal, 1.3)); // laser mount
  hanziBoard(play, 902, 262, 40, 10, 66, D.boardRed, D.ink);
  // the light well: wet brick back wall, kick walls on both faces, teal tubes, pipes, AC boxes; the sky at the top
  wallBrick(play, 976, 1024, 0, gy, 77);
  play.remap(976, 0, 1024, gy, (c) => shade(c, 0.7));
  drainPipe(play, 1004, 0, gy, hex('#3e4446')); drainPipe(play, 986, 40, gy, hex('#3e4446'));
  wallTube(play, 996, 60, 110, hex('#9ff8ee')); wallTube(play, 1014, 230, 280, hex('#9ff8ee'));
  for (let y = 30; y < gy - 20; y += 70) { A.acs.push(acBox(play, 990 + (y % 140 ? 12 : 0), y + 10, y, true)); }
  kickWall(play, 976, 0, 328, 1); kickWall(play, 1024, 0, gy, -1);
  A.gush.push({ x: 1006, y: gy - 1, len: 1 });
  laundry(play, 978, 1022, 150, 61);

  // the service gantry under the street lip (row 26, x 88..792, Justin Dec 4: fill the top): steel grating on brackets
  // bolted to the retaining wall, hanging work lamps, a cable tray along the wall above it, warning stencils; and the
  // fire-escape ladder (100..105, landings rows 40, 36, 32, 28) back up to it from the canal floor
  {
    const gy2 = 208, gx0 = 88, gx1 = 792;
    for (let x = gx0 + 10; x < gx1; x += 48) { // wall brackets: a plate on the wall, a strut down to it
      play.rect(x - 1, gy2 + 8, 3, 18, hex('#1e1e24')); play.px(x, gy2 + 10, D.metal); play.px(x, gy2 + 23, D.metal);
      play.line(x + 18, gy2 + 8, x + 1, gy2 + 24, shade(C.pole, 1.15)); play.line(x - 18, gy2 + 8, x - 1, gy2 + 24, shade(C.pole, 0.9));
    }
    catwalk(play, gx0, gx1, gy2, {});
    for (let x = gx0; x < gx1; x += 3) play.px(x, gy2 - 17 + Math.round(Math.sin(x * 0.04) * 1), hex('#2a2a30')); // cable tray
    play.rect(gx0, gy2 - 20, gx1 - gx0, 1, shade(D.metal, 0.9));
    for (const lx of [180, 370, 560, 740]) cageLamp(play, lx, gy2 - 4, 8, hex('#ffe2b0'));
    for (let x = gx0 + 40; x < gx1 - 40; x += 160) { for (let i = 0; i < 20; i++) if (Math.floor(i / 3) % 2) play.rect(x + i, gy2 + 3, 1, 3, shade(D.hazard, 0.9)); }
    hanziBoard(play, 456, gy2 - 34, 40, 10, 92, D.boardGreen, D.ink);
    for (let x = gx0 + 20; x < gx1; x += 37) A.drips.push({ x, y: gy2 + 8 });
    for (const ly of [224, 256, 288, 320]) fireEscape(play, 800, 848, ly, {});
    play.rect(838, 224, 1, gy - 224, shade(C.pole, 1.3)); play.rect(845, 224, 1, gy - 224, shade(C.pole, 1.3));
    for (let y = 228; y < gy; y += 6) play.rect(838, y, 8, 1, shade(C.pole, 1.5));
    pop(play, 838, 224, 8, gy - 224);
  }
  front.cable(100, 4, 400, 14, 18, hex('#0c0c10')); front.cable(500, 2, 860, 12, 20, hex('#0c0c10'));
  foreClutter(front, [[250, 'crates', 21], [780, 'bin', 22]], h);

  const lights = [
    { id: 'start', x: 58, y: 200, radius: 110, r: 1.5, g: 1.0, b: 0.55, haze: 0.6, cone: 0.7, dirX: 0, dirY: 1 },
    { id: 'sign1', x: 233, y: 108, radius: 165, r: 1.5, g: 0.3, b: 1.05, haze: 0.9 },
    { id: 'street', x: 408, y: wy - 124, radius: 170, r: 1.7, g: 0.95, b: 0.42, haze: 0.5, cone: 0.6, dirX: 0.05, dirY: 1 },
    { id: 'gant1', x: 180, y: 206, radius: 80, r: 1.5, g: 1.05, b: 0.65, haze: 0.6, cone: 0.7, dirX: 0, dirY: 1 },
    { id: 'gant2', x: 560, y: 206, radius: 80, r: 1.5, g: 1.05, b: 0.65, haze: 0.6, cone: 0.7, dirX: 0, dirY: 1 },
    { id: 'wall1', x: 330, y: 276, radius: 120, r: 1.45, g: 1.0, b: 0.6, haze: 0.6 },
    { id: 'pump', x: 528, y: 326, radius: 100, r: 1.45, g: 1.05, b: 0.7, haze: 0.6 },
    { id: 'wall2', x: 820, y: 276, radius: 110, r: 0.3, g: 1.1, b: 1.0, haze: 0.6 },
    { id: 'sign2', x: 758, y: 130, radius: 150, r: 1.5, g: 0.9, b: 0.35, haze: 0.8 },
    { id: 'culvert', x: 960, y: 342, radius: 80, r: 0.22, g: 1.1, b: 1.0, haze: 0.6 },
    { id: 'well1', x: 1000, y: 270, radius: 130, r: 0.22, g: 1.15, b: 1.02, haze: 0.8 },
    { id: 'well2', x: 1000, y: 90, radius: 130, r: 0.22, g: 1.15, b: 1.02, haze: 0.8, flicker: 0.03 },
  ];
  return finish(room, { ...layers, play, front }, lights, A, {
    ambient: [0.15, 0.13, 0.2],
    drips: [[976, 1024, 0, gy]],
  });
}

// ---------------------------------------------------------------------------------------------------------------

export function dress(room, id) {
  if (id === 'm1') return buildM1(room);
  if (id === 'm2') return buildM2(room);
  if (id === 'm3') return buildM3(room);
  if (id === 'm4') return buildM4(room);
  if (id === 'm5') return buildM5(room);
  if (id === 'm6') return buildM6(room);
  return dressFallback(room, id);
}

import { dressRoom } from './dress.js';
function dressFallback(room, id) { return dressRoom(room, 'market', { seed: id.charCodeAt(1) * 13 + id.charCodeAt(0) }); }
