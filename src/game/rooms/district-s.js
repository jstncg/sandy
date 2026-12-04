// The Stacks (s1 Stacks Foot, s2 Laundry Canyon, s3 Boiler Court, s4 Stacks Crown): art, light and life.
// A vertical tower-block canyon: teal fish-shop glow at street level, sodium lamps, laundry everywhere, orange boiler
// light in the court, three neon signs in the sky above the Crown. Same low-key look as the market detail pass:
// 1 to 3 key lights per screen, everything else falls to near-black, every walkable top has a lit wet lip.
// Gameplay (tiles, exits, pickups, guards) comes from docs/blockouts and is never changed here.
// Dec 3 detail pass: lanterns replace the hook signs (wires and brackets only), about half the lights, darker
// parallax, and a detail kit on every wall (tags, stickers, bills, conduit, cracks, damp, scaffolds, puddles, bags).
import { TILE, W, H, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer } from '../../engine/painter.js';
import {
  C, sign, window_, acBox, drainPipe, meterBox, poster, hanziBoard, wallBrick, wallPlaster, wallTile, streak,
  laundry, plant, cardboard, styroBox, bottleCrate, plasticCrate, slatCrate, shutterFront, awning, streetlight,
  wheelieBin, scooter, bicycle, stool, hanzi, scribble, binBag, gasCan,
} from './market.js';

const MGY = 224; // the market's ground line, which some shared props draw against
const SOLIDK = 0.6; // solids read as dark masses against the hazier back wall
const SP = {
  concrete: hex('#3a3c45'), concreteB: hex('#33353d'), slab: hex('#4a4c56'), dark: hex('#17181e'), seam: hex('#101116'),
  lip: hex('#a4a9be'), lipShadow: hex('#202128'), metal: hex('#5c5e66'), metalDark: hex('#2a2b31'), rail: hex('#34353c'),
  tileT: hex('#34403f'), tileTB: hex('#2c3536'), rust: hex('#5a3a2e'), pipe: hex('#4a4e50'), cable: hex('#0d0d11'),
  steel: hex('#3e4048'), steelHi: hex('#62646e'), hot: hex('#ff7a2a'), hotDeep: hex('#a8361a'), ember: hex('#ffb060'),
  teal: hex('#3fe0d0'), tealTube: hex('#8ff4e8'), magenta: hex('#ff4fc8'), magTube: hex('#ff86dc'), amber: hex('#ffb35c'),
  amberTube: hex('#ffd890'), red: hex('#ff3a3a'), redTube: hex('#ff8a80'), sodium: hex('#ffb060'),
};
const NEON = {
  teal: { tube: SP.tealTube, glow: shade(SP.teal, 0.45), light: [0.22, 1.15, 1.02] },
  magenta: { tube: SP.magTube, glow: shade(SP.magenta, 0.5), light: [1.5, 0.3, 1.05] },
  amber: { tube: SP.amberTube, glow: shade(SP.amber, 0.45), light: [1.5, 0.9, 0.35] },
  red: { tube: SP.redTube, glow: shade(SP.red, 0.45), light: [1.6, 0.25, 0.22] },
};
const DOOR_COL = { dash: [255, 90, 200], climb: [90, 230, 210], grapple: [255, 200, 90] };

// ---------------------------------------------------------------------------------------------------------------
// Small helpers

// A view of a layer moved by (dx, dy), so props drawn against the market's ground line land on any floor.
function shifted(L, dx, dy) {
  const off = (dy * L.w + dx) * 4;
  const Q = { w: L.w, h: L.h, albedo: L.albedo, auxBuf: off >= 0 ? L.auxBuf.subarray(off) : L.auxBuf };
  Q.px = (x, y, c, a) => L.px(x + dx, y + dy, c, a);
  Q.set = (x, y, c, a) => L.set(x + dx, y + dy, c, a);
  Q.aux = (x, y, ch, v) => L.aux(x + dx, y + dy, ch, v);
  Q.getA = (x, y) => L.getA(x + dx, y + dy);
  Q.rect = (x, y, w, h, c, a) => L.rect(x + dx, y + dy, w, h, c, a);
  Q.line = (x0, y0, x1, y1, c, a) => L.line(x0 + dx, y0 + dy, x1 + dx, y1 + dy, c, a);
  Q.cable = (x0, y0, x1, y1, s, c) => L.cable(x0 + dx, y0 + dy, x1 + dx, y1 + dy, s, c);
  Q.noisy = (x, y, w, h, c, amt, seed) => L.noisy(x + dx, y + dy, w, h, c, amt, seed);
  Q.grad = (x, y, w, h, c0, c1) => L.grad(x + dx, y + dy, w, h, c0, c1);
  Q.emit = (x, y, w, h, v) => L.emit(x + dx, y + dy, w, h, v);
  Q.wet = (x, y, w, h, v, s) => L.wet(x + dx, y + dy, w, h, v, s === undefined ? undefined : s + dy);
  Q.occlude = (x, y, w, h) => L.occlude(x + dx, y + dy, w, h);
  return Q;
}
const atFloor = (L, floorY) => shifted(L, 0, floorY - MGY);
// A view of a layer that only paints the back wall (skips solid tiles), for set dressing drawn after the solids.
function behind(L, T) {
  const ok = (x, y) => T(x >> 3, y >> 3) !== 1;
  const Q = Object.create(L);
  Q.px = (x, y, c, a) => { if (ok(x | 0, y | 0)) L.px(x, y, c, a); };
  Q.set = (x, y, c, a) => { if (ok(x | 0, y | 0)) L.set(x, y, c, a); };
  Q.aux = (x, y, ch, v) => { if (ok(x | 0, y | 0)) L.aux(x, y, ch, v); };
  Q.rect = (x, y, w, h, c, a) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) Q.px(x + i, y + j, c, a); };
  Q.line = (x0, y0, x1, y1, c, a) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let k = 0; k <= n; k++) Q.px(Math.round(x0 + (x1 - x0) * k / n), Math.round(y0 + (y1 - y0) * k / n), c, a); };
  Q.emit = (x, y, w, h, v) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) Q.aux(x + i, y + j, 0, v); };
  return Q;
}
const smooth = (x, y, s) => { // bilinear value noise on a 16 px grid
  const gx = x / 16, gy = y / 16, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  const a = hash2(x0 + s, y0), b = hash2(x0 + 1 + s, y0), c = hash2(x0 + s, y0 + 1), d = hash2(x0 + 1 + s, y0 + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
};
// Ladder bolted to a wall (decor).
function ladder(L, x, y0, y1, c = SP.rail) {
  L.rect(x, y0, 1, y1 - y0, c); L.rect(x + 5, y0, 1, y1 - y0, shade(c, 0.8));
  for (let y = y0 + 2; y < y1; y += 4) L.rect(x, y, 6, 1, shade(c, 1.25));
}
// Concrete panel wall with joints, form-tie holes and rain streaks.
function wallConcrete(L, x0, x1, y0, y1, seed, base = SP.concrete) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const g = 0.8 + smooth(x, y * 1.5, seed) * 0.3, n = hash2(x, y);
    let c = shade(base, g * (0.9 + n * 0.14));
    if ((x - x0) % 40 === 0 || (y - y0) % 24 === 0) c = shade(base, 0.62);
    else if ((x - x0) % 40 === 1) c = shade(base, g * 1.08);
    if ((x - x0) % 40 === 10 && (y - y0) % 24 === 8) c = shade(base, 0.45);
    L.px(x, y, c);
  }
  const r = rng(seed * 7 + 1);
  for (let k = 0; k < Math.floor((x1 - x0) / 14); k++) streak(L, r.int(x0, x1 - 2), y0 + r.int(0, 6), r.int(10, Math.max(12, Math.min(90, y1 - y0))), 70);
}
// ---------------------------------------------------------------------------------------------------------------
// Detail kit (Dec 3 detail pass): small readable things for every wall. All dark and unlit; nothing here is a light.

const GRAF = [hex('#7a3a6a'), hex('#3a6a72'), hex('#7a6a3a'), hex('#6a3a3a'), hex('#4a5a8a'), hex('#5a7a4a')];
const PAPER = [hex('#8a7e6a'), hex('#6a3434'), hex('#2e4a6a'), hex('#76703c'), hex('#5a3a5a'), hex('#9c9282'), hex('#3c5a44')];
// A sticker or a small flyer: a dull rect, a mark, sometimes a torn corner.
function sticker(L, x, y, seed) {
  const r = rng(seed * 11 + 3), w = r.int(3, 6), h = r.int(3, 7), col = shade(r.pick(PAPER), 0.5 + r() * 0.25);
  L.rect(x, y, w, h, col);
  if (h > 4) scribble(L, x + 1, y + 1, w - 1, Math.floor(h / 2), shade(col, 0.45), seed, 220);
  if (r() < 0.5) L.px(x + w - 1, y, shade(col, 0.35));
  if (r() < 0.3) L.px(x, y, shade(col, 1.4));
}
// Bubble-letter throw-up: 2-4 fat letters with a dark outline, a flat fill and a highlight, faded by the rain.
function graffiti(L, x, y, w, h, seed, a = 150) {
  const r = rng(seed * 7 + 5), col = r.pick(GRAF), n = Math.max(2, Math.min(4, Math.floor(w / 8)));
  const lw = Math.floor(w / n), mask = new Uint8Array(w * h);
  for (let k = 0; k < n; k++) {
    const lx = k * lw, top = r.int(0, 2), bot = h - r.int(0, 2), kind = r.int(0, 3), cx = lx + Math.floor(lw / 2);
    for (let j = top; j < bot; j++) for (let i = lx; i < lx + lw; i++) {
      const ex = Math.min(i - lx, lx + lw - 1 - i), ey = Math.min(j - top, bot - 1 - j);
      if (ex + ey < 2) continue; // rounded corners
      if (kind === 0 && Math.abs(i - cx) < 1 && j > top + 2 && j < bot - 3) continue; // slot
      if (kind === 1 && j === Math.floor((top + bot) / 2) && i > lx + 2) continue; // bar
      if (kind === 2 && i > cx && j > top + 2 && j < bot - 2 && i < lx + lw - 2) continue; // notch
      mask[j * w + i] = 1;
    }
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const m = mask[j * w + i], fade = hash2(x + i, y + j) < 0.18;
    if (m) { if (!fade) L.px(x + i, y + j, j < 2 || hash2(i, j + seed) < 0.06 ? shade(col, 1.35) : col, a); }
    else if ((i > 0 && mask[j * w + i - 1]) || (i < w - 1 && mask[j * w + i + 1]) || (j > 0 && mask[(j - 1) * w + i]) || (j < h - 1 && mask[(j + 1) * w + i])) L.px(x + i, y + j, hex('#0e0c12'), a);
  }
  for (let k = 0; k < 3; k++) { const dx = x + r.int(1, w - 2); streak(L, dx, y + h - 1, r.int(3, 9), 90, col); } // paint runs
}
// Conduit along a wall: a two-tone tube, saddle clips, a junction box with a cable dropping out of it.
function conduit(L, x0, x1, y, seed, col = hex('#3c3e44')) {
  const r = rng(seed * 5 + 9);
  for (let x = x0; x < x1; x++) { L.px(x, y, shade(col, 1.35)); L.px(x, y + 1, shade(col, 0.75)); L.px(x, y + 2, hex('#0e0e12'), 120); }
  for (let x = x0 + 4; x < x1; x += 14) { L.rect(x, y - 1, 2, 4, shade(col, 1.1)); L.px(x, y + 3, hex('#0c0c10')); }
  if (x1 - x0 > 30) {
    const jx = r.int(x0 + 6, x1 - 12);
    L.rect(jx, y - 3, 8, 8, shade(col, 0.9)); L.rect(jx, y - 3, 8, 1, shade(col, 1.4)); L.rect(jx + 7, y - 3, 1, 8, shade(col, 0.55));
    L.px(jx + 2, y, hex('#a03030')); L.px(jx + 1, y - 2, shade(col, 1.6)); L.px(jx + 6, y + 3, shade(col, 1.6));
    L.line(jx + 4, y + 5, jx + 4, y + 5 + r.int(8, 30), SP.cable);
    streak(L, jx + 3, y + 6, r.int(8, 20), 90, SP.rust);
  }
}
// A hairline crack that wanders down and sideways.
function crack(L, x, y, len, seed) {
  let cx = x, cy = y;
  for (let k = 0; k < len; k++) {
    L.px(cx, cy, hex('#0a0a0e'), 200); if (hash2(cx, cy + seed) < 0.3) L.px(cx + 1, cy, shade(SP.concrete, 1.25), 90);
    const h = hash2(k + seed, cy); cy++; if (h < 0.3) cx--; else if (h > 0.7) cx++;
  }
}
// Darken a rect of the wall (dithered gradient), e.g. rising damp above a floor or soot under a slab.
function darken(L, x0, y0, w, h, k0, k1, up = true) {
  for (let j = 0; j < h; j++) {
    const t = up ? 1 - j / h : j / h, k = k1 + (k0 - k1) * t;
    for (let i = 0; i < w; i++) {
      const x = x0 + i, y = y0 + j; if (x < 0 || y < 0 || x >= L.w || y >= L.h) continue;
      const q = (y * L.w + x) * 4; if (!L.albedo[q + 3] || L.auxBuf[q] > 20) continue;
      const kk = k * (0.92 + bayer(x, y) * 0.16);
      L.albedo[q] *= kk; L.albedo[q + 1] *= kk; L.albedo[q + 2] *= kk;
    }
  }
}
// A bamboo scaffold patch on a wall: poles, ledgers, braces, tied joints, a boarded sign on it.
function scaffold(L, x, y, w, h, seed, signCol) {
  const r = rng(seed), pole = hex('#4a4232'), poleD = hex('#2e2a20');
  for (let px = x; px <= x + w; px += 12) { L.rect(px, y, 1, h, pole); L.rect(px + 1, y, 1, h, poleD); }
  for (let py = y + 4; py < y + h; py += 14) { L.rect(x - 2, py, w + 5, 1, pole); for (let px = x; px <= x + w; px += 12) L.px(px, py + 1, hex('#8a7a5a')); }
  for (let px = x; px < x + w; px += 24) L.line(px, y + h - 2, px + 12, y + 6, poleD);
  if (signCol) {
    const sw = Math.min(w - 6, 40), sh = 14, sx = x + Math.floor((w - sw) / 2), sy = y + 6 + r.int(0, Math.max(0, h - 40));
    hanziBoard(L, sx, sy, sw, sh, seed, signCol[0], signCol[1], false);
    for (let i = 0; i < sw; i++) if (hash2(sx + i, sy) < 0.15) streak(L, sx + i, sy + sh + 1, 6, 80);
  }
  // a tarp hung on part of it, torn
  if (r() < 0.6) { const tx = x + r.int(0, Math.max(1, w - 20)); for (let j = 0; j < h - 8; j++) for (let i = 0; i < 16; i++) if (hash2(tx + i, j) > 0.12 + j / h * 0.4) L.px(tx + i, y + 4 + j, shade(C.tarp, 0.7 + (i % 4 === 0 ? -0.15 : 0) + hash2(i, j >> 2) * 0.2)); }
}
// Wall plate and a rag of torn bills around a doorway or a lamp.
function billCluster(L, x, y, w, h, seed) {
  const r = rng(seed * 3 + 1);
  for (let k = 0; k < Math.floor(w * h / 50) + 2; k++) {
    const bx = x + r.int(0, Math.max(1, w - 8)), by = y + r.int(0, Math.max(1, h - 10));
    if (r() < 0.4) poster(L, bx, by, r.int(6, 9), r.int(8, 11), seed + k * 13); else sticker(L, bx, by, seed + k * 7);
  }
}

// Detail pass over the back wall: grime near every floor, stickers, posters and tags at eye level, conduit runs,
// cracks, rising damp, and props on the floors. Skips solids (painted later) and emissive pixels.
function wallDetail(play, room, cfg, T, out) {
  const { tw, th } = room, r = rng(cfg.seed * 41 + 7);
  const air = (px, py) => T(px >> 3, py >> 3) === 0 && play.getA(px, py) > 0; // open air in front of a wall, not sky
  const boxAir = (x0, y0, w, h) => { for (let yy = y0; yy < y0 + h; yy += 3) for (let xx = x0; xx < x0 + w; xx += 3) if (!air(xx, yy)) return false; return air(x0 + w - 1, y0 + h - 1); };
  // floor runs (solid tops with air above)
  const runs = [];
  for (let ty = 1; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    if (T(tx, ty) !== 1 || T(tx, ty - 1) !== 0 || (T(tx - 1, ty) === 1 && T(tx - 1, ty - 1) === 0)) continue;
    let tx1 = tx; while (T(tx1 + 1, ty) === 1 && T(tx1 + 1, ty - 1) === 0) tx1++;
    runs.push({ x0: tx * TILE, x1: (tx1 + 1) * TILE, y: ty * TILE });
  }
  out.floorRuns = runs;
  for (const run of runs) {
    const { x0, x1, y } = run, w = x1 - x0;
    darken(play, x0, y - 22, w, 22, 1, 0.55); // rising damp and splash dirt
    for (let x = x0; x < x1; x++) if (hash2(x, y) < 0.35) play.px(x, y - 1 - Math.floor(hash2(x, 3) * 3), hex('#0c0c10'), 140);
    // eye-level clutter: tags, stickers, bills, a conduit
    for (let x = x0 + r.int(4, 20); x < x1 - 30; x += r.int(26, 60)) {
      const k = r();
      if (k < 0.3 && boxAir(x, y - 30, 30, 14)) graffiti(play, x, y - r.int(26, 32), r.int(22, 34), r.int(9, 12), r.int(1, 999));
      else if (k < 0.55 && boxAir(x, y - 44, 18, 20)) billCluster(play, x, y - 44, 18, 20, r.int(1, 999));
      else if (k < 0.75) for (let q = 0; q < 3; q++) { const sx = x + r.int(0, 14), sy = y - r.int(12, 40); if (air(sx, sy) && air(sx + 6, sy + 7)) sticker(play, sx, sy, r.int(1, 999)); }
    }
    if (w > 60 && r() < 0.6) { const cy = y - r.int(46, 70), a = x0 + r.int(0, 20), b = Math.min(x1, a + r.int(50, 160)); if (boxAir(a, cy - 3, b - a, 8)) conduit(play, a, b, cy, r.int(1, 999)); }
  }
  // scaffolds with board signs on the back wall, where there is a big enough patch of open wall
  let sc = 0;
  for (let k = 0; k < 60 && sc < Math.max(1, Math.floor(room.w * room.h / 200000)); k++) {
    const sw = r.int(40, 64), sh = r.int(60, 100), x = r.int(8, room.w - sw - 8), y = r.int(8, room.h - sh - 30);
    if (!boxAir(x - 4, y - 4, sw + 8, sh + 8)) continue;
    scaffold(play, x, y, sw, sh, r.int(1, 999), r() < 0.8 ? r.pick([[hex('#2a1626'), shade(hex('#c890b0'), 0.6)], [hex('#14262a'), shade(hex('#90c8c0'), 0.6)], [hex('#2a2414'), shade(hex('#d0b080'), 0.6)]]) : null);
    sc++;
  }
  // more cables and phone lines sagging across the gaps, with junk caught on them
  for (let k = 0; k < Math.floor(room.w * room.h / 40000) + 2; k++) {
    const x0 = r.int(0, room.w - 80), x1 = x0 + r.int(60, 200), y0 = r.int(10, room.h - 80), y1 = y0 + r.int(-20, 20), sag = r.int(6, 22);
    play.cable(x0, y0, x1, y1, sag, hex('#0a0a0d'));
    if (r() < 0.5) play.cable(x0, y0 + 3, x1, y1 + 2, sag + 2, hex('#121216'));
    if (r() < 0.4) { const t = 0.3 + r() * 0.4, cx = Math.round(x0 + (x1 - x0) * t), cy = Math.round(y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag); play.line(cx, cy, cx, cy + 4, hex('#2a2a30')); play.rect(cx - 1, cy + 4, 3, 3, r.pick([hex('#3a3440'), hex('#5a3a2a'), hex('#2e3e4a')])); }
  }
  // cracks and hairline damage all over the back wall, rust under every ledge
  for (let k = 0; k < Math.floor(room.w * room.h / 2600); k++) {
    const x = r.int(0, room.w - 1), y = r.int(0, room.h - 20);
    if (air(x, y) && air(x, y + 14)) crack(play, x, y, r.int(5, 16), k);
  }
}

// After the solids: puddles on the floors (dark, reflective, the lit lip kept at their edges), bin bags, grit.
function floorDetail(play, room, cfg, out) {
  const r = rng(cfg.seed * 43 + 1);
  const hot = (x, y) => (room.hazards || []).some((z) => x >= z.x - 8 && x <= z.x + z.w + 8 && Math.abs(z.y - y) < 16);
  for (const { x0, x1, y } of out.floorRuns || []) {
    for (let x = x0 + r.int(6, 30); x < x1 - 14; x += r.int(36, 80)) {
      if (hot(x, y)) continue;
      const pw = r.int(10, 28);
      for (let i = 0; i < pw; i++) {
        const edge = Math.min(i, pw - 1 - i) < 2;
        play.aux(x + i, y, 1, 255); play.aux(x + i, y, 2, 0);
        if (!edge) for (let j = 1; j < 3; j++) { play.px(x + i, y + j, hex('#0e0f14')); play.aux(x + i, y + j, 1, 255); play.aux(x + i, y + j, 2, j); }
      }
    }
    if (x1 - x0 < 40) continue;
    for (let x = x0 + r.int(10, 40); x < x1 - 20; x += r.int(70, 160)) {
      if (hot(x, y) || r() < 0.35) continue;
      const Q = atFloor(play, y), k = r();
      if (k < 0.5) { binBag(Q, x, r.int(8, 12), r.int(6, 8), r.int(1, 99)); if (r() < 0.6) binBag(Q, x + r.int(6, 9), r.int(7, 10), r.int(5, 7), r.int(1, 99)); }
      else if (k < 0.7) cardboard(play, x, y - 8, r.int(10, 14), 8, r.int(1, 9));
      else if (k < 0.85) plasticCrate(play, x, y - 8, 14, 8, r.pick([hex('#244c72'), hex('#6e2a2c'), hex('#2c5a40')]));
      else gasCan(Q, x);
    }
  }
}

function material(L, kind, x0, x1, y0, y1, seed) {
  if (x1 <= x0 || y1 <= y0) return;
  if (kind === 'brick') wallBrick(L, x0, x1, y0, y1, seed);
  else if (kind === 'tile') {
    // small teal-grey mosaic tiles, the Stacks' signature facade
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const g = 0.8 + smooth(x, y, seed) * 0.28, tid = hash2(Math.floor(x / 3) + seed * 5, Math.floor(y / 3));
      let c = (x % 3 === 2 || y % 3 === 2) ? shade(SP.tileTB, g * 0.8) : shade(tid < 0.5 ? SP.tileT : SP.tileTB, g * (0.9 + tid * 0.15));
      if (tid > 0.985) c = shade(SP.dark, 1.3);
      L.px(x, y, c);
    }
  } else if (kind === 'plaster') wallPlaster(L, x0, x1, y0, y1, seed);
  else if (kind === 'wtile') wallTile(L, x0, x1, y0, y1, seed);
  else wallConcrete(L, x0, x1, y0, y1, seed);
}

// ---------------------------------------------------------------------------------------------------------------
// Parallax: far towers and mid blocks (all emissive, alpha 250, so the fog bands hold their value)

const HZ = { top: hex('#090a0f'), band: hex('#181d27'), fog: hex('#1b212b'), tower: hex('#161920'), body: hex('#0c0d12'), mfog: hex('#13161c'), glass: hex('#1c222a') };
function hazeAt(t) { return t < 0.6 ? mix(HZ.top, HZ.band, Math.pow(t / 0.6, 1.5)) : mix(HZ.band, HZ.fog, Math.min(1, (t - 0.6) / 0.3)); }

function stacksFar(w, h, seed, opts = {}) {
  const L = createLayer(w, h), E = (x, y, c) => L.set(x, y, c, 250);
  const r = rng(seed);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const yq = Math.floor(y / 6) * 6 + (bayer(x, y) < (y % 6) / 6 ? 6 : 0);
    E(x, y, hazeAt(yq / h));
  }
  if (opts.moon) { // a pale moon behind thin cloud
    const [mx, my, mr] = opts.moon;
    for (let j = -mr - 6; j <= mr + 6; j++) for (let i = -mr - 6; i <= mr + 6; i++) {
      const d = Math.hypot(i, j);
      if (d <= mr) E(mx + i, my + j, mix(hex('#d4dae0'), hex('#a4aebc'), Math.max(0, (i + j) / (mr * 2.5))));
      else if (d <= mr + 6 && bayer(mx + i, my + j) < (1 - (d - mr) / 6) * 0.5) E(mx + i, my + j, shade(hazeAt(my / h), 1.35));
    }
    for (const [i, j, rr] of [[-2, -2, 2], [3, 1, 1], [-1, 3, 1]]) for (let b = -rr; b <= rr; b++) for (let a = -rr; a <= rr; a++) if (a * a + b * b <= rr * rr) E(mx + i + a, my + j + b, hex('#8a96a4'));
    for (let i = -mr - 24; i < mr + 30; i++) if (bayer(mx + i, my + mr - 2) < 0.35) E(mx + i, my + mr - 2, shade(hazeAt(my / h), 1.25));
  }
  for (let k = 0; k < 30; k++) { // rain cloud wisps
    const cy = r.int(2, Math.floor(h * 0.4)), cx = r.int(-40, w), cw = r.int(50, 200), ch = r.int(2, 5);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const e = Math.sin((i / cw) * Math.PI) * (1 - Math.abs(j - ch / 2) / ch);
      if (bayer(cx + i, cy + j) < e * 0.5) E(cx + i, cy + j, shade(hazeAt((cy + j) / h), 1.15));
    }
  }
  // three rows of towers, each darker and lower-fogged than the one behind it
  const rows = [
    { k: 0.95, fogFrom: 0.35, top: [0.15, 0.45], bw: [14, 30], lit: 0.03, gap: 0.15 },
    { k: 0.82, fogFrom: 0.5, top: [0.2, 0.6], bw: [20, 42], lit: 0.04, gap: 0.2 },
    { k: 0.68, fogFrom: 0.65, top: [0.3, 0.75], bw: [26, 52], lit: 0.05, gap: 0.3 },
  ];
  rows.forEach((row, ri) => {
    let x = -8 - ri * 7; const rr = rng(seed * 3 + ri * 101);
    while (x < w) {
      const bw = rr.int(row.bw[0], row.bw[1]);
      if (rr() < row.gap) { x += rr.int(8, 30); continue; }
      const top = Math.floor(h * (row.top[0] + rr() * (row.top[1] - row.top[0])));
      const c = shade(HZ.tower, row.k + rr() * 0.12);
      const at = (xx, y, kk) => {
        const t = y / h, f = Math.min(1, Math.max(0, (t - row.fogFrom) / (1 - row.fogFrom)) * 1.3 + (bayer(xx, y) - 0.5) * 0.25);
        E(xx, y, mix(shade(c, kk), hazeAt(t), Math.max(0, Math.min(1, f + (ri === 0 ? 0.35 : 0)))));
      };
      const floorH = 4 + ri;
      for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) {
        let kk = i > bw * 0.7 ? 0.86 : 1;
        if ((y - top) % floorH === 0) kk *= 1.08;
        else if (i % 3 === 1 && (y - top) % floorH > 1) kk *= 0.9;
        if (i === 0) kk *= 1.15;
        at(x + i, y, kk);
      }
      // lit windows, rooftop masts with red lights, cage balconies on the nearest row
      for (let wy = top + 3; wy < h - 6; wy += floorH) for (let wx = x + 1; wx < x + bw - 2; wx += 3)
        if (rr() < row.lit * (1 - wy / h)) { const lc = shade(rr.pick([hex('#d89a58'), hex('#c08850'), hex('#7ab0b0'), hex('#a86a8a')]), 0.55 + rr() * 0.3); E(wx, wy + 1, mix(lc, hazeAt(wy / h), ri === 0 ? 0.6 : 0.3)); E(wx + 1, wy + 1, mix(lc, hazeAt(wy / h), ri === 0 ? 0.6 : 0.35)); }
      if (rr() < 0.35) { const ax = x + rr.int(2, bw - 3), ah = rr.int(6, 16); for (let j = 0; j < ah; j++) at(ax, top - ah + j, 1.05); if (rr() < 0.6) E(ax, top - ah - 1, hex('#ff3040')); }
      else if (rr() < 0.4) { const tx = x + rr.int(1, Math.max(2, bw - 9)); for (let j = 0; j < 6; j++) for (let i = 0; i < 8; i++) at(tx + i, top - 9 + j, 1.08); for (let j = 0; j < 3; j++) { at(tx + 1, top - 3 + j, 1); at(tx + 6, top - 3 + j, 1); } }
      if (ri === 2) for (let wy = top + 6; wy < h * 0.8; wy += floorH * 2) if (rr() < 0.25) { const bx = x + rr.int(1, bw - 8); for (let i = 0; i < 7; i++) { at(bx + i, wy, 1.25); if (i % 2 === 0) at(bx + i, wy + 1, 1.15); } }
      x += bw + rr.int(0, 6);
    }
  });
  if (opts.triad) { // the Triad Tower far above the Crown: a black slab with a huge red neon blade
    const [tx, ty, tw] = opts.triad;
    for (let y = ty; y < h; y++) for (let i = 0; i < tw; i++) {
      const t = y / h, f = Math.max(0, (t - 0.55) * 1.6 + (bayer(tx + i, y) - 0.5) * 0.2);
      E(tx + i, y, mix(shade(HZ.tower, i < 2 ? 1.1 : (i % 5 === 2 && (y - ty) % 6 > 1 ? 0.8 : 0.72)), hazeAt(t), Math.min(1, f)));
    }
    for (let i = 0; i < tw - 8; i++) E(tx + 4 + i, ty - 2, shade(HZ.tower, 0.9));
    const mx = tx + Math.floor(tw / 2); for (let j = 0; j < 20; j++) E(mx, ty - 22 + j, shade(HZ.tower, 0.9)); E(mx, ty - 23, hex('#ff4040'));
    // red blade sign down the face
    const sx = tx + tw - 9, sy = ty + 8, sh = 46;
    for (let j = 0; j < sh; j++) for (let i = 0; i < 7; i++) {
      const edge = i === 0 || i === 6 || j === 0 || j === sh - 1, stroke = !edge && ((j % 9 === 3 && i > 0 && i < 6) || (i === 3 && j % 9 > 3 && j % 9 < 8) || (i === 1 + ((j >> 2) & 1) * 4 && j % 9 === 6));
      E(sx + i, sy + j, edge || stroke ? hex('#ff6a5a') : hex('#4a1418'));
    }
    for (let k = 0; k < 4; k++) { const wy = ty + 12 + k * 14; for (let i = 3; i < tw - 12; i += 4) if (hash2(i, wy) < 0.12) { E(tx + i, wy, hex('#c04030')); E(tx + i + 1, wy, hex('#c04030')); } }
  }
  return L;
}

function stacksMid(w, h, seed, opts = {}) {
  const L = createLayer(w, h), E = (x, y, c) => L.set(x, y, c, 250);
  const r = rng(seed);
  let x = -10;
  while (x < w) {
    const bw = r.int(46, 96);
    if (r() < (opts.gap ?? 0.22)) { x += r.int(20, 60); continue; }
    const top = Math.floor(h * (opts.top ? opts.top[0] + r() * (opts.top[1] - opts.top[0]) : 0.15 + r() * 0.45));
    const c = shade(HZ.body, 0.9 + r() * 0.3);
    const fogAt = (y) => Math.min(1, Math.max(0, (y / h - (opts.fogFrom ?? 0.55)) / 0.45) * 1.2);
    const body = (xx, y, k = 1) => {
      const f = Math.min(1, fogAt(y) + (bayer(xx, y) - 0.5) * 0.3);
      E(xx, y, mix(shade(c, k * (0.94 + hash2(xx, y) * 0.1)), HZ.mfog, Math.max(0, f)));
    };
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) body(x + i, y, i > bw * 0.78 ? 0.84 : 1);
    for (let y = top; y < h; y++) { body(x, y, 1.3); body(x + bw - 1, y, 0.7); }
    // floors: slab ledge, windows (dark glass, a rare warm one), cage balconies, AC boxes, laundry poles
    for (let wy = top + 8; wy < h - 10; wy += 14) {
      for (let i = 0; i < bw; i++) body(x + i, wy - 2, 1.28);
      if (fogAt(wy) > 0.85) continue;
      for (let wx = x + 5; wx < x + bw - 8; wx += 11) {
        const lit = r() < 0.03 * (1 - fogAt(wy)), show = lit || r() < 0.55;
        if (!show) continue;
        for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) {
          if (lit) E(wx + i, wy + j, mix(shade(r() < 0.8 ? hex('#d89a58') : hex('#7ac8c0'), 0.55 + hash2(wx + i, wy + j) * 0.25), HZ.mfog, fogAt(wy) * 0.7));
          else if (j === 0 || i === 0) body(wx + i, wy + j, 0.75);
          else E(wx + i, wy + j, mix(shade(HZ.glass, 0.75 + hash2(wx + i, wy + j) * 0.3), HZ.mfog, fogAt(wy)));
        }
        if (r() < 0.22) { for (let i = -1; i < 7; i++) { body(wx + i, wy + 7, 1.4); if (i % 2 === 0) for (let j = 2; j < 7; j++) body(wx + i, wy + j, 1.2); } body(wx - 1, wy + 1, 1.35); body(wx + 6, wy + 1, 1.35); }
        else if (r() < 0.2) { for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) body(wx + 6 + i, wy + 8 + j, j === 0 ? 1.45 : 1.2); }
        if (r() < 0.08) { for (let i = 0; i < 12; i++) body(wx - 2 + i, wy + 1, 1.15); for (let k = 0; k < 4; k++) if (r() < 0.7) { const col = r.pick([hex('#5a3a44'), hex('#2e3e56'), hex('#5a5448')]); for (let j = 0; j < 4; j++) E(wx - 1 + k * 3, wy + 2 + j, mix(col, HZ.mfog, fogAt(wy) * 0.5 + 0.2)); } }
      }
    }
    if (r() < 0.6) { const px = x + r.int(3, bw - 4); for (let y = top + 3; y < h; y++) body(px, y, 1.3); }
    // bamboo scaffold up part of the face, a board sign tied to it (dark, a dim lit edge)
    if (r() < 0.4) {
      const sx0 = x + r.int(2, Math.max(3, bw - 34)), sw = Math.min(bw - 4, r.int(24, 40)), sy0 = top + r.int(4, 30), shh = r.int(40, 90);
      for (let i = 0; i <= sw; i += 6) for (let y = sy0; y < sy0 + shh; y++) body(sx0 + i, y, 1.6);
      for (let y = sy0 + 3; y < sy0 + shh; y += 8) for (let i = -1; i <= sw + 1; i++) body(sx0 + i, y, 1.5);
      const bcol = r.pick([hex('#2a1420'), hex('#10242a'), hex('#2a2210')]), ink = r.pick([hex('#7a4a68'), hex('#3a7a74'), hex('#8a6a3a')]);
      const by = sy0 + r.int(6, Math.max(7, shh - 20)), bh = 12, bx = sx0 + 2, bww = sw - 3;
      for (let j = 0; j < bh; j++) for (let i = 0; i < bww; i++) {
        const edge = j === 0 || j === bh - 1 || i === 0 || i === bww - 1;
        E(bx + i, by + j, mix(edge ? shade(ink, 0.6) : bcol, HZ.mfog, fogAt(by) * 0.5));
      }
      for (let k = 0; k < Math.floor((bww - 4) / 9); k++) hanzi((px, py) => E(px, py, mix(ink, HZ.mfog, fogAt(by) * 0.5)), bx + 2 + k * 9, by + 3, r.int(0, 99));
    }
    // dim distant vertical sign
    if (r() < 0.5) {
      const sxx = r() < 0.5 ? x + 2 : x + bw - 8, syy = top + r.int(10, 40), sh = r.int(16, 30);
      const tube = r.pick([SP.teal, SP.magenta, SP.amber, SP.teal]);
      for (let j = 0; j < sh; j++) for (let i = 0; i < 6; i++) {
        const edge = i === 0 || i === 5 || j === 0 || j === sh - 1;
        const stroke = !edge && ((j % 6 === 2 && i > 0 && i < 5) || (i === 2 + ((j >> 3) & 1) && j % 6 !== 0));
        E(sxx + i, syy + j, edge || stroke ? mix(shade(tube, edge ? 0.2 : 0.3), HZ.mfog, fogAt(syy) * 0.6) : mix(shade(tube, 0.06), c, 0.5));
      }
    }
    // rooftop: water tank, antenna or a stair head, parapet rail
    const k = r(), sil = (x0, y0, rw, rh, kk) => { for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) E(x0 + i, y0 + j, shade(c, kk)); };
    if (k < 0.4) { const tx = x + r.int(6, bw - 24); sil(tx, top - 20, 16, 12, 1.12); sil(tx + 2, top - 22, 12, 2, 1.05); sil(tx + 2, top - 8, 1, 8, 1); sil(tx + 13, top - 8, 1, 8, 1); }
    else if (k < 0.7) { const ax = x + r.int(8, bw - 8); sil(ax, top - 28, 1, 28, 1.15); for (let j = 0; j < 3; j++) sil(ax - 6 + j * 2, top - 24 + j * 5, 13 - j * 4, 1, 1.15); E(ax, top - 29, hex('#ff3040')); }
    else { const sx0 = x + r.int(4, bw - 22); sil(sx0, top - 11, 16, 11, 1.08); sil(sx0 + 4, top - 8, 5, 8, 0.8); }
    for (let i = 0; i < bw; i++) { E(x + i, top - 4, shade(c, 1.22)); if (i % 4 === 0) for (let j = -3; j < 0; j++) E(x + i, top + j, shade(c, 1.1)); }
    x += bw + r.int(4, 30);
  }
  return L;
}

// ---------------------------------------------------------------------------------------------------------------
// Back wall: tenement facades behind the open air. Each column is one building with its own skin, windows per floor,
// AC boxes, cage balconies, drain pipes and signs. Above a column's roofline the sky and the parallax show through.

function backdrop(play, room, cfg, T) {
  const { w, h } = room;
  const r = rng(cfg.seed * 17 + 3);
  const cols = [];
  let x = 0;
  while (x < w) {
    const bw = Math.min(w - x, r.int(cfg.colW?.[0] ?? 56, cfg.colW?.[1] ?? 120));
    const cx = x + bw / 2;
    const top = cfg.roof(cx, r);
    cols.push({ x0: x, x1: x + bw, top: Math.max(0, Math.round(top)), mat: r.pick(cfg.mats || ['brick', 'plaster', 'tile', 'concrete', 'brick']), seed: r.int(1, 9999) });
    x += bw;
  }
  const solidAt = (px, py) => T(px >> 3, py >> 3) === 1;
  const boxFree = (x0, y0, bw, bh) => { for (let yy = y0; yy < y0 + bh; yy += 4) for (let xx = x0; xx < x0 + bw; xx += 4) if (solidAt(xx, yy)) return false; return !solidAt(x0 + bw - 1, y0 + bh - 1); };
  const litWins = [];
  for (const c of cols) {
    if (c.top >= h) continue;
    // body, skipping pixels hidden behind solid tiles
    for (let ty = c.top >> 3; ty < (h >> 3); ty++) {
      let tx = c.x0 >> 3;
      while (tx * 8 < c.x1) {
        if (T(tx, ty) === 1) { tx++; continue; }
        let tx1 = tx; while (tx1 * 8 < c.x1 && T(tx1, ty) !== 1) tx1++;
        material(play, c.mat, Math.max(c.x0, tx * 8), Math.min(c.x1, tx1 * 8), Math.max(c.top, ty * 8), ty * 8 + 8, c.seed);
        tx = tx1;
      }
    }
    // the far-ness of the back wall: a touch of cool fog and less contrast
    for (let y = c.top; y < h; y++) for (let xx = c.x0; xx < c.x1; xx++) {
      const i = (y * w + xx) * 4; if (!play.albedo[i + 3]) continue;
      const k = cfg.backK ?? 0.6, fg = cfg.fog || [30, 33, 44];
      play.albedo[i] = play.albedo[i] * k + fg[0] * (1 - k); play.albedo[i + 1] = play.albedo[i + 1] * k + fg[1] * (1 - k); play.albedo[i + 2] = play.albedo[i + 2] * k + fg[2] * (1 - k);
    }
    // parapet and roof clutter
    if (c.top > 12) {
      play.rect(c.x0, c.top, c.x1 - c.x0, 2, shade(SP.slab, 0.8)); play.rect(c.x0, c.top + 2, c.x1 - c.x0, 1, SP.seam);
      const k = r();
      if (k < 0.3 && c.x1 - c.x0 > 40) { // rooftop water tank on legs (dark, small)
        const tx = c.x0 + r.int(6, c.x1 - c.x0 - 26), col = hex('#2c2d34');
        for (let j = 0; j < 12; j++) for (let i = 0; i < 18; i++) play.px(tx + i, c.top - 18 + j, shade(col, (i === 0 ? 1.3 : i > 15 ? 0.7 : 0.95) * (j === 3 || j === 9 ? 0.75 : 1)));
        play.rect(tx + 2, c.top - 6, 1, 6, SP.rail); play.rect(tx + 15, c.top - 6, 1, 6, SP.rail); play.line(tx + 2, c.top - 1, tx + 15, c.top - 6, SP.rail);
        play.rect(tx + 3, c.top - 20, 12, 2, shade(col, 1.15));
      } else if (k < 0.55) { // antenna mast with guy wires and a dish
        const ax = c.x0 + r.int(6, c.x1 - c.x0 - 6), ah = r.int(18, 40);
        play.rect(ax, c.top - ah, 1, ah, SP.rail);
        for (let j = 0; j < 3; j++) play.rect(ax - 5 + j * 2, c.top - ah + 4 + j * 6, 11 - j * 4, 1, SP.rail);
        play.line(ax, c.top - ah + 6, ax - 12, c.top, SP.cable); play.line(ax, c.top - ah + 6, ax + 12, c.top, SP.cable);
        cols.antenna = cols.antenna || []; cols.antenna.push([ax, c.top - ah - 1]);
      } else if (k < 0.75) { // stair head with a door
        const sx = c.x0 + r.int(4, Math.max(5, c.x1 - c.x0 - 26));
        material(play, 'concrete', sx, sx + 22, c.top - 14, c.top, c.seed + 5);
        play.rect(sx - 1, c.top - 15, 24, 1, shade(SP.slab, 0.9)); play.rect(sx + 6, c.top - 11, 7, 11, hex('#1e1f26')); play.px(sx + 11, c.top - 6, SP.metal);
      }
      // railing
      if (r() < 0.6) { play.rect(c.x0, c.top - 6, c.x1 - c.x0, 1, SP.rail); for (let i = c.x0; i < c.x1; i += 4) play.rect(i, c.top - 5, 1, 5, shade(SP.rail, 0.8)); }
    }
    // floors
    const floorH = cfg.floorH || 32, win = r.int(16, 24);
    for (let fy = c.top + 10; fy < h - 16; fy += floorH) {
      // slab band
      for (let xx = c.x0; xx < c.x1; xx++) if (!solidAt(xx, fy - 4)) { play.px(xx, fy - 4, shade(SP.slab, 0.75)); play.px(xx, fy - 3, SP.seam); }
      for (let wx = c.x0 + 5 + (c.seed % 5); wx < c.x1 - 14; wx += win) {
        if (!boxFree(wx - 2, fy - 2, 16, 30)) continue;
        const roll = r();
        if (roll < (cfg.blank ?? 0.3)) continue;
        const lit = roll > 1 - (cfg.litP ?? 0.035);
        window_(play, wx, fy, lit, c.seed + wx);
        if (lit) litWins.push([wx + 5, fy + 6]);
        const deco = r();
        if (deco < 0.18 && boxFree(wx - 1, fy + 15, 18, 14)) acBox(play, wx - 1, fy + 15, c.seed + wx, true);
        else if (deco < 0.3) { // cage balcony (window grille box sticking out)
          for (let i = -2; i < 13; i += 3) play.rect(wx + i, fy - 3, 1, 17, SP.rail);
          play.rect(wx - 2, fy - 3, 15, 1, shade(SP.rail, 1.3)); play.rect(wx - 2, fy + 13, 15, 1, shade(SP.rail, 1.2));
          if (r() < 0.5) plant(play, wx + 2, fy + 13, c.seed + wx, 0.6);
        } else if (deco < 0.4) { // laundry pole out of the window
          laundry(play, wx - 3, wx + 18, fy + 3, c.seed + wx);
        } else if (deco < 0.46) hanziBoard(play, wx + 1, fy + 16, 9, 8, c.seed + wx, r.pick([hex('#2e2226'), hex('#1e2c34'), hex('#2a2e22')]), shade(hex('#b8a888'), 0.6));
      }
    }
    // a drain pipe down one side and a seam to the next building
    if (r() < 0.75) drainPipe(play, c.x1 - 5, Math.max(0, c.top + 3), h, hex('#3a3e42'));
    for (let y = c.top; y < h; y++) { if (!solidAt(c.x0, y)) { play.px(c.x0, y, SP.seam); play.px(c.x0 + 1, y, shade(SP.seam, 1.6)); } }
  }
  // cables strung between buildings
  for (let k = 0; k < Math.floor(w * h / 60000) + 2; k++) {
    const x0 = r.int(0, w - 60), x1 = x0 + r.int(40, 160), y0 = r.int(20, h - 60), y1 = y0 + r.int(-14, 14);
    play.cable(x0, y0, x1, y1, r.int(4, 14), SP.cable);
  }
  return { cols, litWins };
}

// Darken the back wall right next to solids (contact shadow), so solids stand off the wall.
function contactShadow(play, room, T) {
  const { w, h } = room;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (T(x >> 3, y >> 3) === 1) continue;
    const i = (y * w + x) * 4; if (!play.albedo[i + 3] || play.auxBuf[i + 1] > 2) continue;
    let d = 99;
    for (let k = 1; k <= 8 && d === 99; k++) if (T((x - k) >> 3, y >> 3) === 1 || T(x >> 3, (y - k) >> 3) === 1 || T((x + k) >> 3, y >> 3) === 1 || T(x >> 3, (y + k) >> 3) === 1) d = k;
    if (d > 8) continue;
    const f = d <= 1 ? 0.15 : 0.35 + d * 0.08;
    play.albedo[i] *= f; play.albedo[i + 1] *= f; play.albedo[i + 2] *= f;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Solids. Each room lists pieces (tile rects) with a kind; everything else is plain dark concrete.

function facade(L, x0, x1, y0, y1, seed, opts = {}) {
  const r = rng(seed);
  material(L, opts.mat || 'concrete', x0, x1, y0, y1, seed);
  const floorH = opts.floorH || 32;
  for (let fy = y0 + (opts.first ?? 12); fy < y1 - 8; fy += floorH) {
    L.rect(x0, fy - 4, x1 - x0, 1, shade(SP.slab, 1.05)); L.rect(x0, fy - 3, x1 - x0, 1, SP.seam);
    const ww = x1 - x0;
    const n = Math.max(1, Math.floor((ww - 8) / 22));
    const pitch = (ww - 4) / n;
    for (let k = 0; k < n; k++) {
      const wx = Math.round(x0 + 4 + k * pitch + (pitch - 12) / 2);
      if (wx + 11 >= x1 - 1 || fy + 14 > y1 - 2) continue;
      if (r() < (opts.blank ?? 0.15)) continue;
      const lit = r() < (opts.litP ?? 0.06);
      window_(L, wx, fy, lit, seed + wx + fy);
      if (r() < 0.2 && fy + 26 < y1 && wx + 16 < x1) acBox(L, wx - 2, fy + 15, seed + k + fy, true);
    }
  }
  if (x1 - x0 >= 40) drainPipe(L, x1 - 6, y0 + 4, y1, hex('#3e4246'));
  for (let k = 0; k < Math.floor((x1 - x0) / 30) + 1; k++) poster(L, r.int(x0 + 2, Math.max(x0 + 3, x1 - 12)), r.int(y0 + 20, Math.max(y0 + 21, y1 - 30)), 8, 10, seed + k);
  // detail pass: soot under every slab, conduit and cable runs, stickers, cracks, a tag low down, AC drip stains
  for (let fy = y0 + (opts.first ?? 12); fy < y1 - 8; fy += floorH) darken(L, x0, fy - 2, x1 - x0, 6, 0.55, 1, false);
  const h = y1 - y0, w = x1 - x0;
  for (let k = 0; k < Math.floor(w * h / 900); k++) sticker(L, r.int(x0 + 2, x1 - 8), r.int(y0 + 6, y1 - 10), seed * 3 + k);
  for (let k = 0; k < Math.floor(w * h / 1400); k++) crack(L, r.int(x0 + 2, x1 - 3), r.int(y0 + 2, y1 - 12), r.int(5, 14), seed + k);
  if (w >= 40) for (let cy = y0 + 22 + (seed % 3) * 8; cy < y1 - 20; cy += r.int(60, 110)) conduit(L, x0 + 2, x1 - 8, cy, seed + cy);
  if (h > 80 && w >= 34) graffiti(L, x0 + r.int(3, Math.max(4, w - 34)), y1 - r.int(26, 40), Math.min(30, w - 6), 11, seed, 170);
  for (let k = 0; k < Math.floor(w / 6); k++) streak(L, r.int(x0, x1 - 1), y0 + r.int(0, 8), r.int(16, Math.min(120, h)), 60);
  // corners: lit left edge, shadowed right edge
  L.rect(x0, y0, 1, y1 - y0, shade(SP.slab, 0.95)); L.rect(x1 - 2, y0, 2, y1 - y0, SP.seam);
}

function street(L, x0, x1, y0, y1, seed) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const n = hash2(x, y), d = y - y0;
    let c;
    if (d === 0) c = shade(SP.slab, 1.2);
    else if (d < 4) c = shade(SP.concrete, (x % 24 === 0 ? 0.55 : 0.82 + n * 0.15) * (d === 3 ? 0.75 : 1));
    else if (d === 4) c = shade(C.asphalt, 0.5);
    else { const g = 0.82 + smooth(x, y * 3, seed) * 0.22; c = shade(C.asphalt, g * (0.85 + n * 0.3)); if (hash2(x >> 1, y >> 1) > 0.985) c = shade(SP.concrete, 0.7); }
    L.px(x, y, c);
  }
  L.wet(x0, y0, x1 - x0, Math.min(y1 - y0, 14), 150, y0);
}

function boiler(L, x0, x1, y0, y1, seed, out) {
  // riveted steel boiler: drum top, bands, rivets, a gauge, a furnace door glowing at the bottom, rust runs
  const bw = x1 - x0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const u = (x - x0) / (bw - 1);
    let k = 0.55 + Math.sin(u * Math.PI) * 0.55 - u * 0.25; // cylinder shading, light from the left
    if ((y - y0) % 18 === 2) k *= 1.35; else if ((y - y0) % 18 === 3) k *= 0.6;
    const c = shade(SP.steel, k * (0.92 + hash2(x, y) * 0.12));
    L.px(x, y, c);
    if ((y - y0) % 18 === 5 && (x - x0) % 5 === 2) L.px(x, y, shade(SP.steelHi, k));
  }
  for (let x = x0; x < x1; x++) { L.px(x, y0, shade(SP.steelHi, 1.2)); L.px(x, y0 + 1, shade(SP.steel, 0.8)); }
  for (let k = 0; k < Math.floor(bw / 6); k++) streak(L, x0 + 2 + k * 6 + (seed % 3), y0 + 4, 8 + ((seed + k) % 5) * 6, 120, SP.rust);
  // gauge
  const gx = x0 + Math.floor(bw / 2) - 3, gy = y0 + 8;
  for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) { const d = Math.hypot(i - 3, j - 3); if (d <= 3.4) L.px(gx + i, gy + j, d > 2.4 ? SP.metalDark : hex('#c8c0a8')); }
  L.line(gx + 3, gy + 3, gx + 5, gy + 1, hex('#a02020'));
  // furnace door near the bottom: glowing slots
  const dy = y1 - 18, dw = Math.min(14, bw - 8), dx = x0 + Math.floor((bw - dw) / 2);
  if (dy > y0 + 18) {
    L.rect(dx - 1, dy - 1, dw + 2, 12, SP.metalDark);
    for (let j = 0; j < 10; j++) for (let i = 0; i < dw; i++) {
      const slot = j % 3 === 1 && i > 1 && i < dw - 2;
      L.px(dx + i, dy + j, slot ? mix(SP.ember, SP.hotDeep, hash2(i, j) * 0.6) : shade(SP.steel, 0.7));
      if (slot) L.aux(dx + i, dy + j, 0, 200);
    }
    if (out) out.push([dx + dw / 2, dy + 5]);
  }
}

function flue(L, x0, x1, y0, y1, seed) {
  // a brick chimney stack with steel straps and a soot-black crown
  wallBrick(L, x0, x1, y0, y1, seed);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * L.w + x) * 4, u = (x - x0) / (x1 - x0 - 1);
    const k = 0.7 + Math.sin(u * Math.PI) * 0.4 - u * 0.15;
    L.albedo[i] *= k * 1.1; L.albedo[i + 1] *= k * 0.95; L.albedo[i + 2] *= k * 0.9;
  }
  for (let y = y0 + 20; y < y1; y += 46) { L.rect(x0, y, x1 - x0, 2, SP.metalDark); L.rect(x0, y, x1 - x0, 1, shade(SP.metal, 0.9)); }
  for (let j = 0; j < 10; j++) L.rect(x0, y0 + j, x1 - x0, 1, mix(hex('#141214'), hex('#3a2e2a'), j / 10));
}

function tankStage(L, x0, x1, y0, y1, seed) {
  // big rooftop water tank: riveted steel drum with hoops, a lid on top, a ladder, a stencil number, rust running down
  const bw = x1 - x0, bh = y1 - y0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const u = (x - x0) / (bw - 1), v = (y - y0) / bh;
    let k = 0.5 + Math.sin(u * Math.PI) * 0.5 - u * 0.22;
    if ((x - x0) % 6 === 0) k *= 0.8;
    const hoop = (y - y0) % 22;
    if (hoop === 8) k *= 1.5; else if (hoop === 9) k *= 1.15; else if (hoop === 10) k *= 0.5;
    let c = shade(hex('#4c4a48'), k * (0.9 + hash2(x, y) * 0.14));
    c = mix(c, shade(SP.rust, k), Math.max(0, smooth(x, y * 0.5, seed) - 0.45) * 1.2 + v * 0.15);
    L.px(x, y, c);
    if (hoop === 8 && (x - x0) % 4 === 1) L.px(x, y - 1, shade(hex('#7a7670'), k));
  }
  // lid: a shallow dark cone overhanging the drum, a vent cap
  for (let j = 0; j < 6; j++) L.rect(x0 + 2 + j * 0, y0 + j, bw - 4, 1, shade(hex('#2a2826'), 1 - j * 0.08));
  L.rect(x0 + Math.floor(bw / 2) - 3, y0 + 1, 6, 2, hex('#5a5652'));
  for (let k = 0; k < Math.floor(bw / 5); k++) streak(L, x0 + 2 + k * 5, y0 + 10 + (k % 3) * 9, 14 + ((seed + k) % 4) * 10, 140, SP.rust);
  ladder(L, x1 - 12, y0 + 6, y1, shade(SP.rail, 1.4));
  // stencil number and a faded hazard plate
  const sx = x0 + 10, sy = y0 + 26;
  for (const [i, ch] of [[0, '7'], [5, '0'], [10, '3']]) { const g = { 7: '111001010010010', 0: '111101101101111', 3: '110001010001110' }[ch]; for (let j = 0; j < 5; j++) for (let q = 0; q < 3; q++) if (g[j * 3 + q] === '1') L.rect(sx + i + q, sy + j * 2, 1, 2, hex('#a09888')); }
  if (bh > 60) { L.rect(x0 + 10, sy + 20, 16, 10, hex('#6a5a2a')); for (let i = 0; i < 16; i += 4) L.line(x0 + 10 + i, sy + 29, x0 + 13 + i, sy + 20, hex('#1a1a1a')); }
  // underside: a dark rim where the drum sits on the next stage
  L.rect(x0, y1 - 3, bw, 3, hex('#1a1918'));
}

function blockBox(L, x0, x1, y0, y1, seed) {
  // a small solid (an AC condenser on a steel frame, or a utility box) that Kit stands on
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) L.px(x, y, shade(C.ac, 0.62 * (0.9 + hash2(x, y) * 0.15)));
  for (let k = 0; k < Math.floor((x1 - x0) / 18) + 1; k++) acBox(L, x0 + 2 + k * 18, y0 + 2, seed + k, false);
  L.rect(x0, y1 - 2, x1 - x0, 2, SP.metalDark);
}

function paintSolids(play, room, cfg, T, out) {
  const { tw, th } = room;
  const pieceAt = new Int16Array(tw * th).fill(-1);
  (cfg.pieces || []).forEach((p, i) => {
    let air = 0;
    for (let y = p[1]; y <= p[3]; y++) for (let x = p[0]; x <= p[2]; x++) if (x >= 0 && y >= 0 && x < tw && y < th) { pieceAt[y * tw + x] = i; if (T(x, y) !== 1) air++; }
    if (air) console.warn(`district-s ${room.id}: piece ${i} (${p[4]}) covers ${air} air tiles`);
  });
  // plain concrete for everything not in a piece (room borders, the deep ground)
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    if (T(tx, ty) !== 1 || pieceAt[ty * tw + tx] >= 0) continue;
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const px = tx * TILE + i, py = ty * TILE + j;
      const depth = Math.min(3, [1, 2, 3].findIndex((k) => !T(tx, ty - k) || !T(tx, ty + k) || !T(tx - k, ty) || !T(tx + k, ty)) + 1 || 4);
      play.px(px, py, shade(SP.concreteB, (0.75 + smooth(px, py, 3) * 0.3) * (1.05 - depth * 0.2) * (0.92 + hash2(px, py) * 0.12)));
    }
  }
  (cfg.pieces || []).forEach((p, i) => {
    const [a, b, c, d, kind, opt] = p, x0 = a * TILE, y0 = b * TILE, x1 = (c + 1) * TILE, y1 = (d + 1) * TILE;
    const seed = cfg.seed * 31 + i * 7;
    if (kind === 'facade') facade(play, x0, x1, y0, y1, seed, opt);
    else if (kind === 'street') street(play, x0, x1, y0, y1, seed);
    else if (kind === 'boiler') boiler(play, x0, x1, y0, y1, seed, out.furnaces);
    else if (kind === 'flue') flue(play, x0, x1, y0, y1, seed);
    else if (kind === 'tank') tankStage(play, x0, x1, y0, y1, seed);
    else if (kind === 'box') blockBox(play, x0, x1, y0, y1, seed);
    else if (kind === 'pipes') pipeStack(play, x0, x1, y0, y1, seed);
    else material(play, opt?.mat || 'concrete', x0, x1, y0, y1, seed);
  });
  const BRIGHT = { boiler: 1, flue: 0.95, tank: 0.95 };
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    if (T(tx, ty) !== 1) continue;
    const pi = pieceAt[ty * tw + tx], SOLIDK = (pi >= 0 && BRIGHT[cfg.pieces[pi][4]]) || cfg.solidK || 0.6;
    for (let j = 0; j < TILE; j++) { const i0 = ((ty * TILE + j) * room.w + tx * TILE) * 4; for (let i = 0; i < TILE; i++) { const k = i0 + i * 4; play.albedo[k] *= SOLIDK; play.albedo[k + 1] *= SOLIDK; play.albedo[k + 2] *= SOLIDK * 1.05; } }
  }
  // edges, lit wet lips on every walkable top, occlusion; the underside of an overhang gets a dark soffit
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    if (T(tx, ty) !== 1) continue;
    const x = tx * TILE, y = ty * TILE;
    if (T(tx, ty - 1) !== 1) {
      play.rect(x, y, TILE, 1, SP.lip); play.rect(x, y + 1, TILE, 1, shade(SP.lip, 0.72)); play.rect(x, y + 2, TILE, 1, shade(SP.lip, 0.38)); play.rect(x, y + 3, TILE, 1, SP.lipShadow);
      play.wet(x, y, TILE, 3, 170, y);
      if (hash2(tx, ty) < 0.25) play.px(x + ((tx * 5) % 7), y - 1, shade(SP.lip, 0.5)); // grit on the edge
    }
    if (T(tx - 1, ty) !== 1) { play.rect(x, y, 1, TILE, shade(SP.lip, 0.8)); play.rect(x + 1, y, 1, TILE, shade(SP.lip, 0.42)); play.wet(x, y, 2, TILE, 120); }
    if (T(tx + 1, ty) !== 1) { play.rect(x + TILE - 1, y, 1, TILE, shade(SP.lip, 0.7)); play.rect(x + TILE - 2, y, 1, TILE, shade(SP.lip, 0.34)); play.wet(x + TILE - 2, y, 2, TILE, 120); }
    if (T(tx, ty + 1) === 0 && T(tx, ty - 1) === 1) { play.rect(x, y + TILE - 2, TILE, 2, SP.seam); }
    play.occlude(x, y, TILE, TILE);
  }
}

function pipeStack(L, x0, x1, y0, y1, seed) {
  // a bundle of vertical iron pipes with collars and valves: the inner wall of the chimney climb
  const n = Math.max(2, Math.floor((x1 - x0) / 6));
  L.rect(x0, y0, x1 - x0, y1 - y0, hex('#121216'));
  for (let k = 0; k < n; k++) {
    const px = x0 + 1 + k * Math.floor((x1 - x0) / n), pw = 5, col = k % 2 ? hex('#3a3e44') : hex('#46423e');
    for (let y = y0; y < y1; y++) for (let i = 0; i < pw; i++) {
      const kk = i === 0 ? 1.35 : i === pw - 1 ? 0.55 : 0.9 + (i === 1 ? 0.15 : 0);
      L.px(px + i, y, shade(col, kk * (0.9 + hash2(px + i, y) * 0.12)));
    }
    for (let y = y0 + 6 + k * 9; y < y1; y += 34) { L.rect(px - 1, y, pw + 2, 3, shade(col, 1.2)); L.rect(px - 1, y + 2, pw + 2, 1, shade(col, 0.5)); }
    streak(L, px + 2, y0 + 10 + k * 13, 30, 110, SP.rust);
  }
  for (let y = y0 + 40; y < y1; y += 70) { L.rect(x0 + 2, y, 4, 4, hex('#7a2a22')); L.rect(x0 + 1, y + 1, 6, 2, hex('#5a1e1a')); }
}

// ---------------------------------------------------------------------------------------------------------------
// One-way platforms: fire-escape landings, laundry poles, the drying balcony, catwalks.

function paintOneWays(play, room, cfg, T, out) {
  const { tw, th } = room;
  const runs = [];
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    if (T(tx, ty) !== 2 || T(tx - 1, ty) === 2) continue;
    let tx1 = tx; while (T(tx1 + 1, ty) === 2) tx1++;
    runs.push({ x0: tx * TILE, x1: (tx1 + 1) * TILE, y: ty * TILE, tx, tx1, ty });
  }
  for (const run of runs) {
    const kind = (cfg.oneway && cfg.oneway(run)) || 'escape';
    const { x0, x1, y } = run;
    if (kind === 'line') { // laundry pole: a bamboo/steel pole between two brackets, clothes hanging under it
      for (const bx of [x0, x1 - 2]) { play.rect(bx, y - 2, 2, 12, SP.rail); play.line(bx + 1, y + 10, bx + (bx === x0 ? -6 : 6), y + 22, SP.rail); }
      for (let x = x0; x < x1; x++) { play.px(x, y, hex('#e4dcc0')); play.px(x, y + 1, hex('#b0a684')); play.px(x, y + 2, hex('#6a6048')); play.px(x, y + 3, hex('#2a261c')); if (x % 7 === 0) play.px(x, y + 2, hex('#2a2820')); }
      for (const bx of [x0, x1 - 3]) play.rect(bx, y - 1, 3, 4, hex('#8a8478')); // end clamps
      play.wet(x0, y, x1 - x0, 2, 190, y);
      out.garments.push(...hangClothes(play, x0 + 3, x1 - 3, y + 2, cfg.seed * 13 + run.tx));
    } else if (kind === 'balcony') { // long drying balcony: concrete slab edge, railing, clothes and pots
      play.rect(x0, y, x1 - x0, 1, shade(SP.lip, 1.05)); play.rect(x0, y + 1, x1 - x0, 1, shade(SP.slab, 0.9));
      for (let x = x0; x < x1; x++) { play.px(x, y + 2, shade(SP.concrete, 0.7 + hash2(x, y) * 0.2)); play.px(x, y + 3, shade(SP.concrete, 0.5)); if (x % 2) play.px(x, y + 4, SP.seam); }
      for (let x = x0 + 6; x < x1; x += 22) { play.rect(x, y + 4, 2, 6, shade(SP.concrete, 0.55)); }
      play.wet(x0, y, x1 - x0, 2, 120);
      const top = y - 11;
      play.rect(x0, top, x1 - x0, 1, shade(SP.rail, 1.6));
      for (let x = x0; x < x1; x += 3) play.rect(x, top + 1, 1, 10, SP.rail);
      play.rect(x0, top + 6, x1 - x0, 1, shade(SP.rail, 1.2));
    } else if (kind === 'catwalk') { // steel catwalk with open grating and a handrail
      play.rect(x0, y, x1 - x0, 1, shade(SP.steelHi, 1.2)); play.rect(x0, y + 1, x1 - x0, 1, SP.metalDark);
      for (let x = x0; x < x1; x += 2) play.px(x, y + 2, SP.metalDark);
      play.wet(x0, y, x1 - x0, 1, 70);
      for (let x = x0 + 2; x < x1; x += 16) play.line(x, y + 2, x + 5, y + 10, SP.rail);
    } else { // fire-escape landing: lit grate edge, grating, brackets, railing on the back side
      play.rect(x0, y, x1 - x0, 1, SP.lip); play.rect(x0, y + 1, x1 - x0, 1, shade(SP.lip, 0.6)); play.rect(x0, y + 2, x1 - x0, 1, SP.metalDark);
      for (let x = x0; x < x1; x++) if (x % 2 === 0) play.px(x, y + 3, shade(SP.metalDark, 0.85));
      play.wet(x0, y, x1 - x0, 2, 150, y);
      for (let x = x0 + 3; x < x1; x += 18) { play.line(x, y + 2, x + 6, y + 10, SP.rail); play.rect(x + 6, y + 10, 2, 2, shade(SP.rail, 0.8)); }
      const top = y - 10;
      play.rect(x0, top, x1 - x0, 1, shade(SP.rail, 1.5), 230);
      for (let x = x0; x < x1; x += 3) play.rect(x, top + 1, 1, 9, SP.rail, 200);
      play.rect(x0, top + 5, x1 - x0, 1, shade(SP.rail, 1.1), 200);
      play.rect(x0, top, 1, 10, shade(SP.rail, 1.4)); play.rect(x1 - 1, top, 1, 10, shade(SP.rail, 1.4));
    }
  }
  return runs;
}

// Clothes on a line, baked; returns a few to animate (sway) in drawDyn.
function hangClothes(L, x0, x1, y, seed) {
  const r = rng(seed * 3 + 7), list = [];
  let x = x0;
  const cols = [hex('#6a5a64'), hex('#3c4c66'), hex('#7a7468'), hex('#5a3236'), hex('#40524a'), hex('#8a7a5a'), hex('#4a3a5a')];
  while (x < x1 - 6) {
    const kind = r.int(0, 4), col = r.pick(cols);
    if (r() < 0.2) { x += r.int(3, 8); continue; }
    if (kind === 0) { L.rect(x, y, 7, 2, col); L.rect(x + 1, y + 2, 5, 7, col); L.rect(x + 1, y + 2, 1, 7, shade(col, 0.8)); L.px(x + 3, y, shade(col, 0.6)); x += 9; }
    else if (kind === 1) { L.rect(x, y, 5, 2, col); L.rect(x, y + 2, 2, 9, col); L.rect(x + 3, y + 2, 2, 9, shade(col, 0.85)); x += 7; }
    else if (kind === 2) { const g = { x, y, w: 6, h: 10, col, ph: r() * 6 }; list.push(g); x += 8; } // towel or sheet that sways
    else if (kind === 3) { L.rect(x, y, 2, 4, col); L.rect(x + 1, y + 3, 2, 1, col); L.rect(x + 4, y, 2, 4, shade(col, 0.9)); x += 7; }
    else { L.rect(x, y, 10, 1, shade(col, 1.2)); for (let j = 1; j < 14; j++) L.rect(x + (j > 10 ? 1 : 0), y + j, 10 - (j > 10 ? 2 : 0), 1, shade(col, 0.9 - (j % 4 === 0 ? 0.1 : 0))); x += 12; }
    L.px(x - 2, y - 1, hex('#9a9aa0'));
  }
  return list;
}

// ---------------------------------------------------------------------------------------------------------------
// Neon street signs: a blade box with Hangul strokes, brackets, a feed cable.

function neon(play, x, y, w, h, kind, seed, opts = {}) {
  const n = NEON[kind];
  // mount: a pole up to the top of the frame or an arm to the side
  if (opts.mast) { const mx = x + Math.floor(w / 2); play.rect(mx, y + h + 2, 2, opts.mast, shade(SP.rail, 1.1)); for (let j = y + h + 8; j < y + h + opts.mast; j += 10) play.line(mx - 3, j, mx + 4, j + 7, SP.rail); }
  if (opts.hang) { play.line(x + 1, y - 2, x - 6, y - opts.hang, SP.cable); play.line(x + w - 2, y - 2, x + w + 5, y - opts.hang, SP.cable); }
  const cells = sign(play, x, y, w, h, seed, n.tube, n.glow);
  return cells;
}

// The mount for a dash-refill lantern (main.js draws the lantern and its short string from gy-16 down). A wire across
// a gap between two walls, else a steel arm from the nearest wall, else a wire from the ceiling, else (s4) a lattice
// mast from the roofs with an arm. No rings and nothing at the lantern itself: the lantern is the only light there.
function lanternMount(play, T, gx, gy, mastBase, i) {
  const hy = gy - 16;
  if (hy <= 2) return;
  const solid = (x, y) => T(x >> 3, y >> 3) === 1;
  let L = null, R = null;
  for (let d = 2; d < 140; d++) { if (L === null && solid(gx - d, hy)) L = gx - d + 1; if (R === null && solid(gx + d, hy)) R = gx + d - 1; }
  const plate = (x, y) => { play.rect(x - 1, y - 2, 3, 5, SP.metalDark); play.px(x, y - 1, SP.steelHi); };
  if (L !== null && R !== null && R - L < 120) { // a wire strung across the gap, tied off on wall plates
    play.cable(L, hy - 10, gx, hy, 3, SP.cable); play.cable(gx, hy, R, hy - 10, 3, SP.cable);
    plate(L + 1, hy - 10); plate(R - 1, hy - 10);
    play.rect(gx - 1, hy - 1, 3, 2, SP.metal); // the clip
    return;
  }
  const wx = L !== null && (R === null || gx - L <= R - gx) ? L : R;
  if (wx !== null && Math.abs(gx - wx) < 70) { // a steel arm off the wall with a diagonal strut and a clip
    const s = gx > wx ? 1 : -1;
    for (let x = wx; x !== gx + s; x += s) { play.px(x, hy - 1, SP.steelHi); play.px(x, hy, SP.metalDark); }
    play.line(wx, hy + Math.min(14, Math.abs(gx - wx)), wx + s * Math.min(14, Math.abs(gx - wx)), hy, SP.rail);
    plate(wx, hy); plate(wx, hy + Math.min(14, Math.abs(gx - wx)));
    play.px(gx, hy + 1, SP.metal);
    return;
  }
  let up = null; for (let d = 0; d < 260; d++) if (solid(gx, hy - d)) { up = hy - d + 1; break; }
  if (up !== null && !mastBase) { play.line(gx, up, gx, hy, SP.cable); plate(gx, up + 1); return; }
  if (mastBase) { // lattice mast from the roofs, a crossarm at the top, guy wires, a dead sign board halfway up
    const mx = gx + 10, top = hy - 4;
    for (let yy = top; yy < mastBase; yy++) { play.px(mx - 2, yy, SP.rail); play.px(mx + 2, yy, shade(SP.rail, 0.75)); if ((yy - top) % 8 === 0) play.line(mx - 2, yy, mx + 2, yy + 7, shade(SP.rail, 0.9)); }
    for (let x = gx - 2; x <= mx + 4; x++) { play.px(x, top, SP.steelHi); play.px(x, top + 1, SP.metalDark); }
    play.line(gx, top, gx, hy, SP.cable);
    play.px(mx, top - 4, hex('#ff3040')); play.emit(mx, top - 4, 1, 1, 255); play.rect(mx, top - 3, 1, 3, SP.rail); // aircraft light (emissive)
    const gyw = Math.min(mastBase - 20, top + 60);
    play.line(mx, gyw, mx - 70, mastBase, SP.cable); play.line(mx, gyw, mx + 70, mastBase, SP.cable);
    const sy = Math.round((top + mastBase) / 2) + 10;
    // a neon blade halfway down the mast: emissive only (not a light), never magenta so the lantern stays the one magenta thing
    if (mastBase - top > 120) { const n = NEON[['teal', 'amber', 'red'][i % 3]]; play.rect(mx + 3, sy + 4, 6, 1, SP.rail); play.rect(mx + 3, sy + 28, 6, 1, SP.rail); sign(play, mx + 9, sy, 10, 34, 80 + i * 7, shade(n.tube, 0.8), shade(n.glow, 0.6)); }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Rooms

function floorBelow(T, tx, ty, th) { let y = ty; while (y < th && T(tx, y) === 0) y++; return y * TILE; }

const ROOMCFG = {
  // s1 Stacks Foot: street with the teal fish shop, fire-escape zig-zag up the west tower, the wall-jump canyon
  s1: {
    seed: 11, floorH: 32, litP: 0.03,
    roof: (x) => (x < 90 ? 150 : x < 300 ? 210 : x < 480 ? 120 : x < 690 ? 330 : x < 800 ? 90 : 180),
    pieces: [
      [0, 64, 119, 67, 'street'],
      [0, 19, 9, 58, 'facade', { mat: 'brick', first: 14, litP: 0.04 }],
      [62, 8, 70, 50, 'facade', { mat: 'tile', first: 10, litP: 0.08 }],
      [76, 8, 84, 50, 'facade', { mat: 'plaster', first: 10, litP: 0.08 }],
      [100, 20, 119, 63, 'facade', { mat: 'brick', first: 14, litP: 0.05 }],
      [52, 26, 54, 27, 'box'], [44, 30, 46, 31, 'box'],
    ],
    oneway: (run) => (run.ty === 6 ? 'line' : 'escape'),
    farOpts: { moon: null }, ambient: [0.12, 0.125, 0.17],
  },
  // s2 Laundry Canyon: sodium lamp at the bottom, laundry hops, chimney, drying balcony, the head wall
  s2: {
    seed: 23, floorH: 30, litP: 0.03, colW: [60, 110],
    roof: (x) => (x < 110 ? 120 : x < 380 ? 560 + Math.sin(x * 0.05) * 80 : 40),
    pieces: [
      [0, 133, 79, 135, 'street'], [1, 132, 17, 132, 'street'], [30, 132, 78, 132, 'street'],
      [51, 53, 79, 90, 'facade', { mat: 'tile', first: 14, litP: 0.07 }],
      [53, 36, 79, 52, 'facade', { mat: 'tile', first: 10, litP: 0.06 }],
      [55, 19, 79, 35, 'facade', { mat: 'plaster', first: 10, litP: 0.06 }],
      [59, 4, 79, 18, 'facade', { mat: 'plaster', first: 10, litP: 0.05 }],
      [9, 72, 11, 100, 'pipes'],
    ],
    oneway: (run) => (run.ty === 70 ? 'balcony' : run.ty === 132 ? 'catwalk' : 'line'),
    farOpts: { moon: [70, 40, 9] }, ambient: [0.12, 0.125, 0.17],
  },
  // s3 Boiler Court: a covered court of boilers over a scalding pipe floor, flues up to the Grip Gloves
  s3: {
    seed: 37, floorH: 40, litP: 0.0, indoor: true, colW: [90, 150], mats: ['brick', 'brick', 'concrete'],
    roof: () => 0, blank: 1,
    pieces: [
      [13, 14, 17, 62, 'flue'], [23, 14, 27, 58, 'flue'],
      [30, 52, 36, 62, 'boiler'], [50, 46, 54, 62, 'boiler'], [66, 50, 71, 62, 'boiler'],
      [84, 54, 88, 62, 'boiler'], [100, 48, 105, 62, 'boiler'], [116, 52, 121, 62, 'boiler'],
      [130, 51, 149, 67, 'facade', { mat: 'concrete', first: 16, litP: 0, blank: 1 }],
    ],
    farOpts: {}, ambient: [0.11, 0.1, 0.12],
  },
  // s4 Stacks Crown: rooftops, the water-tank tower on stilts, three neon signs in open sky, the Triad Tower beyond
  s4: {
    seed: 41, floorH: 30, litP: 0.05, colW: [50, 90],
    roof: (x) => (x < 210 ? 380 : x < 330 ? 460 : x < 600 ? 360 + Math.sin(x * 0.04) * 20 : 395),
    pieces: [
      [0, 56, 99, 59, 'street'],
      [28, 6, 36, 20, 'tank'], [28, 21, 38, 34, 'tank'], [28, 35, 40, 48, 'tank'],
    ],
    farOpts: { triad: [290, 60, 34], moon: [40, 26, 7] }, ambient: [0.13, 0.12, 0.18],
  },
};

// Per-room set pieces and lights (pixel coords). Returns { lights, steam, drips, fans, flick }.
function setPieces(id, room, play, front, T, out) {
  const L = [], add = (o) => L.push(o);
  const g = room.grapplePoints;
  if (id === 's1') {
    const GYs = 512;
    const Q = atFloor(play, GYs);
    // teal fish shop under the west fire escapes: shutters, a lit counter with a tank, the blade sign
    shutterFront(Q, 92, 44, 168, 5); shutterFront(Q, 196, 52, 172, 9);
    awning(Q, 146, 190, 178, hex('#1e4a44'), hex('#5a6a64'));
    // the fish shop window: a glowing tank behind glass
    for (let j = 0; j < 30; j++) for (let i = 0; i < 40; i++) {
      const glass = mix(hex('#0e3a3c'), hex('#2a8a84'), 1 - j / 30) , bub = hash2(i, j) < 0.04;
      play.px(148 + i, GYs - 34 + j, bub ? hex('#bff8f0') : shade(glass, 0.8 + hash2(i >> 2, j >> 2) * 0.3));
      play.aux(148 + i, GYs - 34 + j, 0, j < 4 ? 210 : 150);
    }
    for (let k = 0; k < 4; k++) { const fx = 152 + k * 9, fy = GYs - 26 + (k % 2) * 8; play.rect(fx, fy, 4, 2, C.fish); play.px(fx + 4, fy, C.fish); play.aux(fx, fy, 0, 120); }
    play.rect(146, GYs - 36, 44, 2, SP.metalDark); play.rect(146, GYs - 4, 44, 4, shade(SP.steel, 0.8));
    styroBox(play, 140, GYs - 10, 10, 6, 3); styroBox(play, 192, GYs - 12, 12, 8, 4); bucket2(play, 205, GYs);
    neon(play, 304, 404, 12, 30, 'teal', 7, { hang: 14 }); // the fish sign: the one key light of the street
    hanziBoard(play, 244, 404, 40, 12, 21, hex('#1e2c34'), shade(hex('#b8a888'), 0.7));
    add({ id: 'fish', x: 310, y: 420, radius: 150, r: 0.25, g: 1.15, b: 1.0, haze: 1.0 });
    // street clutter
    wheelieBin(Q, 300); bicycle(Q, 330); stool(Q, 360, C.stoolRed); stool(Q, 369, C.stoolBlue); scooter(Q, 760); bottleCrate(play, 400, GYs - 7);
    plasticCrate(play, 590, GYs - 8, 14, 8, hex('#244c72')); cardboard(play, 606, GYs - 9, 12, 9, 2);
    // sodium streetlight by the checkpoint, the canyon mouth
    streetlight(Q, 688, 160);
    add({ id: 'sodium', x: 674, y: GYs - 60, radius: 150, r: 1.5, g: 0.85, b: 0.4, haze: 0.8, cone: 0.35, dirX: 0, dirY: 1 });
    // the fire escapes: one caged wall lamp on the brick tower by the lookout landing
    play.rect(82, 244, 6, 4, SP.metalDark); play.rect(83, 248, 4, 2, hex('#ffd0a0')); play.emit(83, 248, 4, 2, 255); billCluster(play, 90, 222, 20, 18, 61);
    add({ id: 'escapeLamp', x: 88, y: 252, radius: 130, r: 1.1, g: 0.72, b: 0.42, haze: 0.45, cone: 0.15, dirX: 0.4, dirY: 1 });
    // ladders between the fire-escape landings
    for (const [lx, y0, y1] of [[100, 160, 200], [150, 200, 240], [100, 240, 280], [150, 280, 320], [100, 320, 360], [150, 360, 400], [100, 400, 440], [150, 440, 480]]) ladder(play, lx + 30, y0, y1);
    // the canyon: a teal sign on the west tower face (washes both faces), a hot window high up
    hanziBoard(play, 548, 236, 14, 30, 13, hex('#14282a'), shade(hex('#a0e0d0'), 0.8), true);
    add({ id: 'canyonSign', x: 566, y: 300, radius: 90, r: 0.25, g: 0.75, b: 0.7, haze: 0.4, shadow: false, flicker: 0.04 });
    // the roof door (exit 4) on the west tower roof: a bulb over a steel door
    play.rect(2, 116, 12, 36, hex('#1b1c22')); play.rect(2, 116, 12, 1, SP.metal); play.rect(3, 118, 10, 34, hex('#2a2c34')); play.px(11, 136, SP.metal);
    play.rect(6, 110, 4, 2, hex('#ffd8a0')); play.emit(6, 110, 4, 2, 255);
    add({ id: 'roofdoor', x: 10, y: 114, radius: 70, r: 1.3, g: 0.85, b: 0.5, haze: 0.5 });
    // the way on: a warm glow from the Laundry Canyon above exit 3
    add({ id: 'exitGlow', x: 352, y: 4, radius: 90, r: 1.2, g: 0.8, b: 0.45, haze: 0.9 });
    // roofs at the top of the canyon: moonlight on the laundry line, a magenta sign on the east block
    add({ id: 'sky', x: 380, y: -30, radius: 180, r: 0.25, g: 0.3, b: 0.45, haze: 0.3, shadow: false });
    neon(play, 868, 210, 12, 34, 'amber', 29, {});
    add({ id: 'eastSign', x: 874, y: 228, radius: 120, r: 1.4, g: 0.85, b: 0.35, haze: 0.8 });
    // grate shortcut: a drain hole behind the dash door
    for (const d of room.doors) for (const [x, y] of d.cells) play.rect(x * TILE, y * TILE, TILE, TILE, hex('#0a0a0e'));
    out.steam.push([600, 470], [890, 150]); out.drips.push([150, 400], [196, 337], [320, 470], [570, 420], [610, 300], [790, 470]);
  } else if (id === 's2') {
    const GYs = 1056;
    const Q = atFloor(play, GYs);
    // bottom: a noodle/fish shop under the head wall overhang (teal), the sodium lamp, crates
    shutterFront(Q, 420, 60, 168, 11);
    awning(Q, 488, 560, 172, hex('#1e4a44'), hex('#5a6a64'));
    for (let j = 0; j < 26; j++) for (let i = 0; i < 64; i++) {
      const c = mix(hex('#123c3c'), hex('#3a9a8c'), 1 - j / 26);
      play.px(492 + i, GYs - 30 + j, shade(c, 0.75 + hash2(i >> 2, j >> 1) * 0.35)); play.aux(492 + i, GYs - 30 + j, 0, 130);
    }
    for (let k = 0; k < 6; k++) { const fx = 498 + k * 10, fy = GYs - 22 + (k % 3) * 5; play.rect(fx, fy, 4, 2, C.fish); play.aux(fx, fy, 0, 120); }
    hanziBoard(play, 494, 986, 56, 12, 31, hex('#1e3a30'), shade(hex('#c8e0d0'), 0.8), true);
    add({ id: 'shop', x: 524, y: 1020, radius: 140, r: 0.25, g: 1.05, b: 0.95, haze: 0.9 });
    streetlight(Q, 140, 150);
    add({ id: 'sodium', x: 126, y: GYs - 70, radius: 170, r: 1.55, g: 0.85, b: 0.4, haze: 0.9, cone: 0.3, dirX: 0, dirY: 1 });
    stool(Q, 300, C.stoolRed); wheelieBin(Q, 240); plasticCrate(play, 380, GYs - 8, 14, 8, hex('#6e2a2c')); slatCrate(play, 396, GYs - 10, 16, 10, 4);
    // the soffit under the head wall: a caged bulb
    play.rect(600, 728, 6, 3, SP.metalDark); play.rect(601, 731, 4, 2, hex('#ffd0a0')); play.emit(601, 731, 4, 2, 255);
    add({ id: 'soffit', x: 603, y: 736, radius: 80, r: 1.2, g: 0.8, b: 0.5, haze: 0.5, cone: 0.2, dirX: 0, dirY: 1 });
    // the boiler-court doorway (exit 2) glows orange on the balcony
    play.rect(0, 516, 14, 44, hex('#2a1408'));
    for (let j = 0; j < 40; j++) for (let i = 0; i < 10; i++) { play.px(i, 520 + j, mix(hex('#ff8a3a'), hex('#5a1e0a'), i / 10 + hash2(i, j) * 0.2)); play.aux(i, 520 + j, 0, 160 - i * 12); }
    add({ id: 'boilerDoor', x: 14, y: 540, radius: 130, r: 1.5, g: 0.6, b: 0.2, haze: 0.9, flicker: 0.03 });
    // mid canyon: a warm lamp hanging from the head wall's step
    play.line(416, 288, 404, 300, SP.cable); play.rect(400, 300, 8, 3, SP.metalDark); play.rect(401, 303, 6, 2, hex('#ffd8a0')); play.emit(401, 303, 6, 2, 255);
    add({ id: 'midLamp', x: 404, y: 308, radius: 120, r: 1.3, g: 0.8, b: 0.45, haze: 0.6 });
    // the laundry lines mid-canyon: a bare bulb on a flex hanging off a pole, the only light between the lines
    { const B = behind(play, T); B.cable(96, 742, 236, 752, 5, SP.cable); B.rect(96, 740, 2, 5, SP.metalDark); B.line(236, 752, 236, 762, SP.cable); B.rect(233, 762, 7, 3, SP.metalDark); B.rect(235, 765, 3, 3, hex('#ffd8a0')); B.emit(235, 765, 3, 3, 255); }
    add({ id: 'lineBulb', x: 236, y: 772, radius: 120, r: 1.15, g: 0.75, b: 0.45, haze: 0.5 });
    // the way on: a lamp over exit 3 to the Crown
    play.rect(536, 8, 16, 3, SP.metalDark); play.rect(538, 11, 12, 2, hex('#ffd8a0')); play.emit(538, 11, 12, 2, 255);
    add({ id: 'exitLamp', x: 544, y: 16, radius: 100, r: 1.3, g: 0.85, b: 0.5, haze: 0.8, cone: 0.1, dirX: 0, dirY: 1 });
    // the lantern over the laundry line (36,26), and the moon at the top
    add({ id: 'sky', x: 250, y: -40, radius: 240, r: 0.4, g: 0.48, b: 0.68, haze: 0.4, shadow: false });
    out.steam.push([120, 1020], [600, 830], [20, 500]); out.drips.push([90, 1000], [260, 980], [420, 820], [470, 830], [520, 830], [200, 570], [330, 570], [300, 300]);
  } else if (id === 's3') {
    // the court: brick walls with tall factory windows (rain and the city behind the glass), pipes, gauges
    const r = rng(5);
    for (const wx of [60, 250, 470, 690, 900]) factoryWindow(play, wx, 60, 120, 150, r.int(1, 99), T);
    const B = behind(play, T);
    for (let y of [300, 318]) { B.rect(0, y, 1200, 3, hex('#3a3632')); B.rect(0, y, 1200, 1, hex('#5a5048')); }
    for (let x = 40; x < 1200; x += 130) { drainPipe(B, x, 32, 500, hex('#4a4440')); }
    meterBox(B, 980, 380, 3); meterBox(B, 340, 250, 2);
    // hanging chain hoists and a gantry rail under the roof, a tool board and stacked coal sacks by the walls
    for (let x = 0; x < 1200; x++) { B.px(x, 40, hex('#3a3834')); B.px(x, 41, hex('#1a1816')); if (x % 30 === 0) B.rect(x, 36, 2, 5, hex('#2a2826')); }
    for (const [hx, len] of [[330, 120], [610, 90], [870, 140], [1060, 70]]) { for (let y = 42; y < 42 + len; y++) if (y % 3) B.px(hx, y, hex('#4a4640')); else B.px(hx + 1, y, hex('#2a2826')); B.rect(hx - 3, 42 + len, 7, 4, hex('#3a3632')); B.line(hx - 2, 46 + len, hx + 2, 50 + len, hex('#5a5048')); }
    for (const [px, py] of [[150, 380], [420, 300], [760, 360], [1030, 330]]) billCluster(B, px, py, 26, 30, px);
    for (const gx of [190, 640, 1000]) graffiti(B, gx, 470, 34, 12, gx, 140);
    // the steam pipe along row 40 (hazard), vents marked
    for (let x = 560; x < 808; x++) { play.px(x, 324, hex('#6a5a50')); play.px(x, 325, hex('#4a3c34')); play.px(x, 326, hex('#2a201c')); if (x % 12 === 0) { play.rect(x, 323, 3, 5, hex('#8a6a50')); } }
    for (let x = 562; x < 808; x += 24) { play.rect(x, 327, 2, 2, hex('#ffa060')); play.emit(x, 327, 2, 2, 200); }
    // the scalding floor: red-hot pipe bundle glowing up
    for (let x = 224; x < 1032; x++) for (let j = 0; j < 8; j++) {
      const y = 507 + j, band = j % 3;
      const bar = x % 6 === 0 || x % 6 === 1; // iron grill bars over the fire
      if (bar) { play.px(x, y, hex('#1a100c')); play.aux(x, y, 0, 0); continue; }
      const crack = hash2(x >> 1, j + 7) > 0.93;
      play.px(x, y, crack ? hex('#ffd890') : mix(SP.hot, hex('#5a160c'), (band === 0 ? 0.35 : band === 1 ? 0.65 : 0.9) + hash2(x >> 2, j) * 0.1));
      play.aux(x, y, 0, crack ? 255 : band === 0 ? 150 : band === 1 ? 100 : 50);
    }
    // scorched floor edges and a stencilled warning plate on each boiler foot
    for (const bx of [260, 412, 540, 684, 816, 944]) { play.rect(bx, 490, 14, 9, hex('#2a2a2e')); for (let i = 0; i < 14; i++) for (let j = 1; j < 8; j++) if (((i + j) >> 1) % 2 === 0) play.px(bx + i, 490 + j, hex('#c89a28')); play.rect(bx, 490, 14, 1, hex('#6a6a70')); }
    for (const x of [330, 630, 930]) add({ id: 'floor' + x, x, y: 512, radius: 200, r: 1.0, g: 0.3, b: 0.09, haze: 0.25, flicker: 0.02, shadow: false });
    // entry shelf: a caged work lamp and the checkpoint
    play.rect(1112, 330, 10, 4, SP.metalDark); play.rect(1114, 334, 6, 3, hex('#ffd8a8')); play.emit(1114, 334, 6, 3, 255);
    add({ id: 'shelf', x: 1117, y: 340, radius: 120, r: 1.3, g: 0.85, b: 0.55, haze: 0.6, cone: 0.25, dirX: 0, dirY: 1 });
    // skylight over the flues: a shaft of cool light down to the Grip Gloves
    for (let x = 96; x < 176; x++) for (let y = 0; y < 32; y++) { const glass = x % 20 > 1 && y > 8 && y < 30; if (glass) { play.px(x, y, mix(hex('#3a4a5a'), hex('#20262e'), y / 32), 90); } }
    add({ id: 'skylight', x: 136, y: 40, radius: 220, r: 0.55, g: 0.8, b: 1.05, haze: 0.6, cone: 0.5, dirX: 0, dirY: 1 });
    out.steam.push([610, 330], [680, 330], [760, 330], [260, 505], [440, 505], [620, 505], [800, 505], [980, 505], [120, 112], [200, 112]);
    out.drips.push([300, 32], [700, 32], [1000, 32]);
  } else if (id === 's4') {
    const GYs = 448;
    const Q = atFloor(play, GYs);
    // stilts under the tank tower and a lamp between them
    for (const sx of [228, 252, 300, 322]) { play.rect(sx, 392, 3, 56, SP.rail); play.rect(sx, 392, 1, 56, shade(SP.rail, 1.5)); }
    play.line(228, 400, 322, 440, SP.rail); play.line(228, 440, 322, 400, SP.rail);
    play.rect(272, 396, 8, 3, SP.metalDark); play.rect(273, 399, 6, 2, hex('#ffd0a0')); play.emit(273, 399, 6, 2, 255);
    add({ id: 'under', x: 276, y: 404, radius: 90, r: 1.25, g: 0.8, b: 0.5, haze: 0.5, cone: 0.2, dirX: 0, dirY: 1 });
    // rooftop shanty with a lit window by the checkpoint, potted plants, a satellite dish
    shanty(play, 440, GYs, 60, 40, 5);
    add({ id: 'shanty', x: 470, y: GYs - 24, radius: 90, r: 1.3, g: 0.85, b: 0.5, haze: 0.5 });
    for (let k = 0; k < 4; k++) plant(play, 520 + k * 9, GYs, 30 + k, 0.8);
    bottleCrate(play, 556, GYs - 7); stool(Q, 420, C.stoolRed); wheelieBin(Q, 150);
    // a sign mast under each sky sign, guy wires to the roofs
    // the way on: a lit stair-door at the west edge (exit 2 to the Tank Roofs)
    play.rect(0, 400, 20, 48, hex('#1a1612'));
    for (let j = 0; j < 40; j++) for (let i = 0; i < 12; i++) { play.px(i, 406 + j, mix(hex('#ffc880'), hex('#6a3a18'), i / 12 + j / 120)); play.aux(i, 406 + j, 0, 170 - i * 10); }
    play.rect(0, 398, 24, 3, SP.slab);
    add({ id: 'westDoor', x: 10, y: 424, radius: 110, r: 1.4, g: 0.9, b: 0.5, haze: 0.8 });
    add({ id: 'sky', x: 300, y: -40, radius: 240, r: 0.25, g: 0.28, b: 0.45, haze: 0.3, shadow: false });
    add({ id: 'triad', x: 380, y: -10, radius: 160, r: 0.7, g: 0.1, b: 0.1, haze: 0.4, shadow: false });
    out.steam.push([180, 440], [700, 440]); out.drips.push([232, 384], [330, 290], [220, 160]);
  }
  return L;
}

function bucket2(L, x, base) { L.rect(x, base - 7, 6, 7, hex('#3a5a7a')); L.rect(x, base - 7, 6, 1, hex('#5a7a9a')); L.rect(x + 1, base - 1, 4, 1, hex('#24384a')); }

function factoryWindow(L, x, y, w, h, seed, T) {
  // tall steel-framed window behind the solids: grimy glass with the night city faintly glowing through, a broken pane
  const wall = (px, py) => !T || T(px >> 3, py >> 3) !== 1;
  for (let j = -3; j < h + 3; j++) for (let i = -3; i < w + 3; i++) if (wall(x + i, y + j)) L.px(x + i, y + j, hex('#1a1614'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!wall(x + i, y + j)) continue;
    const frame = i % 20 === 0 || j % 24 === 0 || i === w - 1 || j === h - 1;
    if (frame) { L.px(x + i, y + j, hex('#2a2624')); continue; }
    const broken = hash2(Math.floor(i / 20) + seed, Math.floor(j / 24)) > 0.86;
    if (broken) { L.px(x + i, y + j, hex('#08090c')); continue; }
    const grime = smooth(x + i, y + j, seed) * 0.5 + (j / h) * 0.3, run = hash2(x + i, 77) < 0.12 && hash2(x + i, (y + j) >> 3) < 0.7;
    // the night city through grimy glass: a faint cool glow (emissive, not a light), rain runs, a far window or two
    const speck = hash2((x + i) >> 1, (y + j) >> 1) > 0.992;
    L.set(x + i, y + j, speck ? hex('#c89a60') : mix(run ? hex('#3a4858') : hex('#1e2a36'), hex('#2a2620'), grime), 255);
    L.aux(x + i, y + j, 0, speck ? 120 : Math.max(0, 16 - Math.floor(grime * 16) + (run ? 6 : 0)));
  }
  for (let i = -4; i < w + 4; i++) if (wall(x + i, y + h + 2)) { L.px(x + i, y + h + 2, hex('#4a4440')); L.px(x + i, y + h + 3, hex('#4a4440')); }
}

function shanty(L, x, base, w, h, seed) {
  // corrugated rooftop hut: tin walls, a lit window, a door, a tarp roof with weights
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) L.px(x + i, base - h + j, shade(hex('#3a3c40'), (i % 3 === 0 ? 0.75 : 1) * (0.85 + smooth(x + i, j * 2, seed) * 0.3)));
  for (let i = -3; i < w + 3; i++) { L.px(x + i, base - h - 1, shade(C.tarp, 1.2)); L.px(x + i, base - h, C.tarp); }
  L.rect(x + 6, base - h + 10, 14, 10, hex('#1a1612'));
  for (let j = 0; j < 8; j++) for (let i = 0; i < 12; i++) { L.px(x + 7 + i, base - h + 11 + j, mix(C.windowLit, hex('#8a4e26'), j / 9)); L.aux(x + 7 + i, base - h + 11 + j, 0, 90); }
  L.rect(x + 13, base - h + 11, 1, 8, hex('#1a1612'));
  L.rect(x + 34, base - 26, 12, 26, hex('#24262c')); L.rect(x + 34, base - 26, 12, 1, SP.metal); L.px(x + 43, base - 13, SP.metal);
  for (const tx of [x + 4, x + 28, x + 52]) L.rect(tx, base - h - 3, 4, 2, hex('#5a5a5e'));
  L.rect(x + w - 6, base - h - 14, 1, 13, SP.rail); L.rect(x + w - 10, base - h - 17, 9, 3, hex('#6a6c72'));
}

// ---------------------------------------------------------------------------------------------------------------

export function dress(room, id) {
  if (!ROOMCFG[id]) return dressRoom(room, 'block', { seed: id.charCodeAt(1) * 13 + id.charCodeAt(0) }); // Justin's stage 2 (s5-s7, Dec 4)
  const cfg = ROOMCFG[id];
  const { tw, th, w, h, tiles } = room;
  const T = (x, y) => (x < 0 || y < 0 || x >= tw || y >= th) ? 1 : tiles[y * tw + x];
  const play = createLayer(w, h), front = createLayer(w, h);
  const farP = 0.22, midP = 0.5;
  const fw = Math.ceil(W + (w - W) * farP) + 2, fh = Math.ceil(H + (h - H) * farP) + 4;
  const mw = Math.ceil(W + (w - W) * midP) + 2, mh = Math.ceil(H + (h - H) * midP) + 4;
  const far = stacksFar(fw, fh, cfg.seed, cfg.farOpts || {});
  const mid = stacksMid(mw, mh, cfg.seed + 5, cfg.midOpts || {});
  const out = { furnaces: [], garments: [], steam: [], drips: [] };

  backdrop(play, room, cfg, T);
  wallDetail(play, room, cfg, T, out);
  paintSolids(play, room, cfg, T, out);
  contactShadow(play, room, T);
  floorDetail(play, room, cfg, out);
  paintOneWays(play, room, cfg, T, out);
  // every walkable edge keeps a faint glow of its own (the wet rim catching the sky), so the route reads in the dark
  // without spending a light on it
  for (let ty = 1; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const t = T(tx, ty); if (!t || T(tx, ty - 1) !== 0) continue;
    for (let i = 0; i < TILE; i++) { const x = tx * TILE + i, y = ty * TILE, q = (y * w + x) * 4; if (play.auxBuf[q] < 40) play.aux(x, y, 0, t === 2 ? 40 : 30 + (hash2(x, y) < 0.2 ? 14 : 0)); }
  }
  const lights = setPieces(id, room, play, front, T, out);

  // extra lanterns on the main route (the blockouts gave s1 and s3 none): one more air-lunge refill per room
  for (const [x, y] of EXTRA_LANTERNS[id] || []) room.grapplePoints.push({ x, y, w: 10, h: 10 });
  // the paper lanterns (drawn and lit by main.js where the old hook points were): only a wire or a bracket here
  room.grapplePoints.forEach((g, i) => lanternMount(play, T, Math.round(g.x), Math.round(g.y), id === 's4' ? 448 : 0, i));
  // furnace glow (s3): small, low-haze pockets at each furnace door
  out.furnaces.forEach(([fx, fy], i) => lights.push({ id: 'furnace' + i, x: fx, y: fy + 4, radius: 48, r: 1.3, g: 0.5, b: 0.18, haze: 0.2, flicker: 0.05 }));
  // lamps at the checkpoints after the first (the safe spots read as lit pockets), unless a set piece lights them
  room.checkpoints.forEach((cp, i) => {
    if (i === 0 || lights.some((l) => Math.hypot(l.x - cp.x, l.y - cp.y) < 130) || room.checkpoints.slice(0, i).some((c) => Math.hypot(c.x - cp.x, c.y - cp.y) < 120)) return;
    play.rect(cp.x - 1, cp.y - 30, 2, 30, C.pole); play.rect(cp.x - 4, cp.y - 32, 8, 2, shade(C.pole, 1.3));
    play.set(cp.x - 2, cp.y - 30, hex('#ffd0a0')); play.set(cp.x + 1, cp.y - 30, hex('#ffd0a0')); play.emit(cp.x - 2, cp.y - 30, 4, 1, 255);
    lights.push({ id: 'cp' + i, x: cp.x, y: cp.y - 28, radius: 80, r: 1.4, g: 0.9, b: 0.5, haze: 0.5, cone: 0.5, dirX: 0, dirY: 1 });
  });

  // front layer: a few dark cables and a hanging line of laundry, high, off the jump lines
  const fr = rng(cfg.seed * 5 + 1);
  for (let k = 0; k < Math.max(2, Math.floor(w * h / 120000)); k++) {
    const x0 = fr.int(-20, w - 100), y0 = fr.int(4, Math.max(5, Math.floor(h * 0.3))), x1 = x0 + fr.int(120, 260);
    front.cable(x0, y0, x1, y0 + fr.int(-10, 10), fr.int(8, 20), hex('#08080b'));
  }

  // splash lines for rain: indoor court gets none
  const anim = { t: 0 };
  const dynList = buildDyn(room, cfg, out);
  Object.assign(room, {
    far, mid, play, front, farP, midP,
    ambient: cfg.ambient || [0.12, 0.12, 0.17], sky: [0.016, 0.017, 0.03], indoor: !!cfg.indoor, lights: [],
    stacksLights: lights,
  });
  if (cfg.indoor) { room.splashLines = []; room.drips = []; }
  room.hooks = {
    ...(room.hooks || {}),
    lights(api) { // only the lights near the camera, so guards' flashlights always fit in the 24-light budget
      const cam = api.game.cam, t = api.game.time, res = [];
      for (const l of lights) {
        if (l.x + l.radius < cam.x || l.x - l.radius > cam.x + W || l.y + l.radius < cam.y || l.y - l.radius > cam.y + H) continue;
        let k = 1;
        if (l.flicker) { const n = Math.sin(t * 31 + l.x) * Math.sin(t * 7.3 + l.y); if (n > 1 - l.flicker * 6) k = 0.3; }
        res.push(k === 1 ? l : { ...l, r: l.r * k, g: l.g * k, b: l.b * k });
      }
      return res.slice(0, 10);
    },
    drawDyn(api, dyn, cam) { dynList(api, dyn, cam); },
  };
  return room;
}

// ---------------------------------------------------------------------------------------------------------------
// Cheap life: live wires or steam on hazards, ability doors, steam puffs, drips, swaying laundry.

// s1: over the gap from the canyon roofs to the laundry line under the exit; s2: from the fourth laundry line up to
// the fifth, by the chimney; s3: over the scalding floor between boilers 66 and 50
const EXTRA_LANTERNS = { s1: [[472, 14]], s2: [[140, 772]], s3: [[480, 280]] };

function buildDyn(room, cfg, out) {
  const steamHaz = room.id === 's3';
  return (api, dyn, cam) => {
    const t = api.game.time, cx = Math.round(cam.x), cy = Math.round(cam.y);
    const vis = (x, y, m = 16) => x > cx - m && x < cx + W + m && y > cy - m && y < cy + H + m;
    for (const z of room.hazards) {
      const sx = z.x - cx, sy = z.y - cy;
      if (sx < -8 || sx > W || sy < -30 || sy > H + 8) continue;
      if (steamHaz) {
        // shimmering heat and rising wisps over each scalding tile
        for (let i = 0; i < z.w; i++) {
          const ph = hash2(z.x + i, 3);
          if (hash2(z.x + i, Math.floor(t * 12)) > 0.9) { dyn.px(sx + i, sy + 1, [255, 220, 150]); dyn.aux(sx + i, sy + 1, 0, 255); }
          const life = (t * 0.7 + ph) % 1;
          if (ph < 0.25) { const yy = sy - life * 26, xx = sx + i + Math.sin(t * 3 + ph * 20) * 2; dyn.px(xx, yy, [150, 140, 140], 90 * (1 - life)); }
          // low flames licking up through the grill: fire reads as danger at a glance
          const fl = z.y > 480 ? Math.max(0, Math.sin(t * 6 + ph * 40) * 3 + Math.sin(t * 2.3 + i * 0.9) * 2 + 2) : 0; // floor only
          for (let k = 1; k <= fl; k++) { const u = k / (fl + 1); dyn.px(sx + i, sy + 3 - k, u < 0.4 ? [255, 150, 60] : u < 0.75 ? [230, 80, 24] : [160, 34, 16]); dyn.aux(sx + i, sy + 3 - k, 0, 130 * (1 - u * 0.7)); }
          if (ph > 0.96) { const e = (t * 1.3 + ph * 9) % 1, ey = sy - e * 40, ex = sx + i + Math.sin(t * 5 + ph * 30) * 3; dyn.px(ex, ey, [255, 170, 80]); dyn.aux(ex, ey, 0, 255 * (1 - e)); }
        }
      } else {
        for (let i = 0; i < z.w; i++) {
          const wy = sy + 2 + Math.round(Math.sin((z.x + i) * 0.7));
          dyn.px(sx + i, wy, [24, 22, 30]);
          if (hash2(z.x + i, Math.floor(t * 20)) > 0.86) { dyn.px(sx + i, wy - 1, [255, 240, 140]); dyn.aux(sx + i, wy - 1, 0, 255); }
        }
      }
    }
    // ability doors: a steel grate, closed until Kit has the ability, pips in that ability's color
    for (const d of room.doors || []) {
      if (d.open) continue;
      const col = DOOR_COL[d.ability] || [200, 200, 200];
      const pulse = 150 + Math.sin(t * 4) * 80;
      for (const [x, y] of d.cells) {
        const sx = x * TILE - cx, sy = y * TILE - cy;
        if (sx < -8 || sx > W || sy < -8 || sy > H) continue;
        for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) dyn.px(sx + i, sy + j, (i % 3 === 0) ? [34, 36, 44] : j === 0 ? [96, 98, 110] : [62, 64, 74]);
        for (let k = 0; k < TILE; k++) { const cxk = (k + (x * 3 + y * 5)) % TILE, cyk = k; if (hash2(x * 8 + cxk, y * 8 + cyk) < 0.55) dyn.px(sx + cxk, sy + cyk, [14, 12, 16]); } // cracks
        dyn.px(sx, sy, [150, 150, 160]); dyn.px(sx + TILE - 1, sy + TILE - 1, [150, 150, 160]); // bolts
        if ((x + y) % 2 === 0) { dyn.px(sx + 4, sy + 3, col); dyn.px(sx + 4, sy + 4, col); dyn.aux(sx + 4, sy + 3, 0, pulse); dyn.aux(sx + 4, sy + 4, 0, pulse); }
      }
    }
    // steam puffs
    for (const [x, y] of out.steam) {
      if (!vis(x, y, 40)) continue;
      for (let k = 0; k < 7; k++) {
        const ph = (t * 0.45 + k / 7 + hash2(x, y)) % 1, sx = x - cx + Math.sin(t * 1.3 + k) * 3 + ph * 6, sy = y - cy - ph * 34;
        const a = 70 * (1 - ph), rr = 1 + Math.floor(ph * 3);
        for (let j = -rr; j <= rr; j++) for (let i = -rr; i <= rr; i++) if (i * i + j * j <= rr * rr && bayer(sx + i, sy + j) < 0.6) dyn.px(sx + i, sy + j, [130, 134, 144], a);
      }
    }
    // drips falling from ledges
    for (const [x, y] of out.drips) {
      if (!vis(x, y, 60)) continue;
      const ph = (t * 0.9 + hash2(x, y) * 3) % 1.4;
      if (ph < 1) { const sy = y - cy + ph * ph * 60; dyn.px(x - cx, sy, [120, 140, 170], 200); dyn.px(x - cx, sy - 1, [80, 96, 120], 120); }
    }
    // laundry sway
    for (const g of out.garments) {
      if (!vis(g.x, g.y)) continue;
      const sw = Math.sin(t * 1.6 + g.ph) * 1.6;
      for (let j = 0; j < g.h; j++) {
        const off = Math.round(sw * (j / g.h));
        for (let i = 0; i < g.w; i++) dyn.px(g.x - cx + i + off, g.y - cy + j, shade(g.col, (i === 0 ? 1.15 : 0.95) - (j % 4 === 0 ? 0.08 : 0)));
      }
      dyn.px(g.x - cx + 1, g.y - cy - 1, [150, 150, 156]); dyn.px(g.x - cx + g.w - 2, g.y - cy - 1, [150, 150, 156]);
    }
  };
}

import { dressRoom } from './dress.js';
