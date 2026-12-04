// Triad Tower district art (t1 Tower Face, t2 Tower Stairs, t3 Jade Hall, t4 Chute Escape).
// Built for docs/DISTRICT-BUILD.md: the gameplay data comes baked from docs/blockouts/t*.txt; this file only paints it.
// Look: the approved moody, low-key rainy neon pixel art. Red and jade neon, interior lamps, 1-3 key lights per
// screen, everything else falls to near-black, every walkable top has a lit lip. Lights are culled to the camera in
// hooks.lights so tall rooms can carry many sources without passing the renderer's 24-light limit.
import { TILE, W, H, ART, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer, drawText } from '../../engine/painter.js';
import { C, hanzi, hangulSyllable, scribble, window_, acBox, drainPipe, meterBox, poster, laundry, streak, crate, sign as bladeSign, plasticCrate, cardboard, plant, slatCrate, awning } from './market.js';

import { T_GEO } from './t-geo.js';

const px = (t) => t * TILE;

// ---------------------------------------------------------------------------------------------------------------
// Palette

const P = {
  conc: hex('#2e2b30'), concD: hex('#17161a'), lip: hex('#7a6c66'), lipCool: hex('#6a6a76'),
  clad: hex('#3a2729'), cladB: hex('#30222a'), cladC: hex('#41302c'), grout: hex('#1a1214'), band: hex('#2a2426'),
  steel: hex('#3c3e46'), steelL: hex('#5c5e68'), steelD: hex('#1e1f25'), rust: hex('#5a3a2e'),
  red: hex('#ff3c40'), redTube: hex('#ff8a7a'), redGlow: hex('#6a1216'), redDeep: hex('#3a0c0e'),
  jade: hex('#38f0a8'), jadeTube: hex('#b0ffdc'), jadeGlow: hex('#0e4a34'),
  amber: hex('#ffb35c'), warm: hex('#ffd8a0'), green: hex('#5ae08a'), greenBox: hex('#0c2a18'),
  wood: hex('#3c2a24'), woodD: hex('#231815'), woodL: hex('#5a4030'),
  lacq: hex('#5e1a1c'), lacqD: hex('#33100f'), lacqL: hex('#82302a'), gold: hex('#b08a3a'), goldD: hex('#6a5022'),
  felt: hex('#1f5c3e'), feltD: hex('#16402c'), ivory: hex('#d8cfb4'),
  plaster: hex('#36323a'), plasterB: hex('#2e2b33'), paper: hex('#8c8272'), glass: hex('#141c26'),
  canvas: hex('#6a6258'), canvasD: hex('#4a443e'), cable: hex('#0e0d12'),
};
const LIGHT = {
  red: [1.7, 0.28, 0.3], jade: [0.25, 1.35, 0.85], warm: [1.45, 0.95, 0.5], lamp: [1.25, 1.15, 0.85],
  green: [0.3, 1.1, 0.5], cool: [0.55, 0.75, 1.15], strobe: [2.2, 0.18, 0.15], spark: [1.6, 1.4, 0.7],
};

function grime(x, y, s = 23) {
  const gx = x / 16, gy = y / 16, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  const a = hash2(x0 + s, y0), b = hash2(x0 + 1 + s, y0), c = hash2(x0 + s, y0 + 1), d = hash2(x0 + 1 + s, y0 + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

// ---------------------------------------------------------------------------------------------------------------
// Room scaffolding

function setup(room, farP, midP) {
  const { w, h } = room;
  const fw = Math.ceil(W + (w - W) * farP) + 2, fh = Math.ceil(H + (h - H) * farP) + 4;
  const mw = Math.ceil(W + (w - W) * midP) + 2, mh = Math.ceil(H + (h - H) * midP) + 4;
  const T = (x, y) => (x < 0 || y < 0 || x >= room.tw || y >= room.th) ? 1 : room.tiles[y * room.tw + x];
  const solidPx = (x, y) => T(Math.floor(x / TILE), Math.floor(y / TILE)) === 1;
  return { play: createLayer(w, h, ART), front: createLayer(w, h, ART), farP, midP, fw, fh, mw, mh, T, solidPx };
}

// Fill every solid tile with poured concrete (formwork lines, tie holes, grime), darker deeper into the mass.
function concreteSolids(room, S, base = P.conc, skip = () => false) {
  const { T, play } = S;
  for (let y = 0; y < room.th; y++) for (let x = 0; x < room.tw; x++) {
    if (T(x, y) !== 1 || skip(x, y)) continue;
    let depth = 5;
    for (let k = 1; k <= 4; k++) if (T(x, y - k) !== 1 || T(x, y + k) !== 1 || T(x - k, y) !== 1 || T(x + k, y) !== 1) { depth = k; break; }
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const X = x * TILE + i, Y = y * TILE + j;
      let k = (0.78 + grime(X, Y, 5) * 0.32) * (0.92 + hash2(X, Y) * 0.12);
      if (Y % 24 === 0) k *= 0.72;
      else if (Y % 24 === 1) k *= 1.08;
      if (X % 48 === 0) k *= 0.82;
      if (X % 48 === 24 && Y % 24 === 12) k *= 0.45;
      play.px(X, Y, shade(base, k * Math.max(0.22, 1.08 - depth * 0.2)));
    }
  }
}

// Lit wet lips on walkable tops, edge highlights, dark undersides, fire-escape grating on one-ways, occlusion.
function edges(room, S, opts = {}) {
  const { T, play } = S;
  const lip = opts.lip || P.lip, wet = opts.wet ?? 90, grate = opts.grate || P.steel;
  for (let y = 0; y < room.th; y++) for (let x = 0; x < room.tw; x++) {
    const t = T(x, y), X = x * TILE, Y = y * TILE;
    if (t === 1) {
      play.occlude(X, Y, TILE, TILE);
      if (opts.skip && opts.skip(x, y)) continue;
      if (T(x, y - 1) !== 1) {
        for (let i = 0; i < TILE; i++) {
          play.px(X + i, Y, shade(lip, 1.05 + hash2(X + i, Y) * 0.2));
          play.px(X + i, Y + 1, shade(lip, 0.62));
          play.px(X + i, Y + 2, shade(lip, 0.32), 200);
        }
        play.wet(X, Y, TILE, 2, wet);
        if (hash2(x, y) < 0.18) { play.px(X + 2, Y + 3, shade(lip, 0.3)); play.px(X + 2, Y + 4, shade(lip, 0.25), 150); }
      }
      if (T(x - 1, y) !== 1) for (let j = 0; j < TILE; j++) play.px(X, Y + j, shade(lip, 0.55 + (j % 4 === 0 ? 0.08 : 0)));
      if (T(x + 1, y) !== 1) for (let j = 0; j < TILE; j++) play.px(X + TILE - 1, Y + j, shade(lip, 0.42));
      if (T(x, y + 1) !== 1 && y < room.th - 1) for (let i = 0; i < TILE; i++) { play.px(X + i, Y + TILE - 1, P.concD); play.px(X + i, Y + TILE - 2, shade(P.concD, 1.4)); }
    } else if (t === 2) {
      // steel landing: lit nosing, chequer plate, grating underside, a bracket every few tiles
      for (let i = 0; i < TILE; i++) {
        play.px(X + i, Y, opts.nosing ? ((X + i) % 4 < 2 ? opts.nosing : shade(opts.nosing, 0.6)) : shade(lip, 1.25));
        if (opts.nosingGlow) play.aux(X + i, Y, 0, opts.nosingGlow);
        play.px(X + i, Y + 1, (X + i) % 3 === 0 ? shade(grate, 1.2) : grate);
        play.px(X + i, Y + 2, shade(grate, 0.55));
        if ((X + i) % 2 === 0) play.px(X + i, Y + 3, shade(grate, 0.4));
      }
      play.wet(X, Y, TILE, 1, Math.min(wet, 70));
      if (T(x - 1, y) !== 2) { play.line(X, Y + 3, X + 5, Y + 9, shade(grate, 0.8)); play.rect(X, Y, 1, 4, shade(grate, 0.7)); }
      if (T(x + 1, y) !== 2) { play.line(X + 7, Y + 3, X + 2, Y + 9, shade(grate, 0.8)); play.rect(X + 7, Y, 1, 4, shade(grate, 0.7)); }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Parallax: hazy city with fog bands that get paler with depth (far), dark mid towers with a few lit windows (mid).

function cityFar(w, h, seed, glow = hex('#7a3040')) {
  const L = createLayer(w, h, ART), r = rng(seed);
  const top = hex('#161220'), band = mix(hex('#5a4658'), glow, 0.45), fog = hex('#6a5a68');
  const haze = (y) => { const t = y / h; return t < 0.6 ? mix(top, band, Math.pow(t / 0.6, 1.3)) : mix(band, fog, Math.min(1, (t - 0.6) / 0.4)); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const yq = Math.floor(y / 5) * 5 + (bayer(x, y) < (y % 5) / 5 ? 5 : 0);
    L.set(x, y, haze(yq), 250);
  }
  // cloud wisps
  for (let k = 0; k < Math.floor(w * h / 9000); k++) {
    const cy = r.int(0, h - 10), cx = r.int(-40, w), cw = r.int(60, 200), ch = r.int(2, 5);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const e = Math.sin((i / cw) * Math.PI) * (1 - Math.abs(j - ch / 2) / ch);
      if (bayer(cx + i, cy + j) < e * 0.5) L.set(cx + i, cy + j, shade(haze(cy + j), 1.2), 250);
    }
  }
  // two rows of towers: the farther one barely darker than the haze
  for (const [k0, dark, minTop, litP] of [[0, 0.88, 0.1, 0.006], [1, 0.62, 0.22, 0.014]]) {
    let x = -8; const r2 = rng(seed * 7 + k0);
    while (x < w) {
      const bw = r2.int(16, 44), tp = Math.floor(h * (minTop + r2() * 0.45));
      const c = shade(haze(tp), dark);
      for (let y = tp; y < h; y++) for (let i = 0; i < bw; i++) {
        let kk = i > bw * 0.7 ? 0.9 : 1;
        if ((y - tp) % 7 === 0) kk *= 0.93;
        const f = Math.min(1, Math.max(0, (y - tp - 30) / (h * 0.6)) + (bayer(x + i, y) - 0.5) * 0.2);
        L.set(x + i, y, mix(shade(c, kk), haze(y), Math.max(0, f * 0.8)), 250);
      }
      for (let wy = tp + 5; wy < h - 10; wy += 7) for (let wx = x + 3; wx < x + bw - 3; wx += 5)
        if (r2() < litP) { const lc = r2() < 0.25 ? hex('#d04048') : hex('#d09a58'); L.set(wx, wy, lc, 250); L.set(wx + 1, wy, shade(lc, 0.8), 250); }
      if (r2() < 0.35) { const ax = x + (bw >> 1); for (let j = 1; j < 12; j++) L.set(ax, tp - j, c, 250); L.set(ax, tp - 12, hex('#ff3040'), 250); }
      x += bw + r2.int(0, 10);
    }
  }
  // fog bands: pale horizontal veils, thicker lower down
  for (let fy = Math.floor(h * 0.35); fy < h; fy += r.int(50, 90)) {
    const th = r.int(8, 18);
    for (let j = 0; j < th; j++) for (let x = 0; x < w; x++) {
      const e = Math.sin((j / th) * Math.PI) * (0.35 + 0.25 * Math.sin(x * 0.013 + fy));
      if (bayer(x, fy + j) < e) L.set(x, fy + j, shade(fog, 1.1), 250);
    }
  }
  return L;
}

function cityMid(w, h, seed, opts = {}) {
  const L = createLayer(w, h, ART), r = rng(seed);
  const E = (xx, yy, ww, hh, cc) => { for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) L.set(xx + i, yy + j, cc, 250); };
  // back row: hazier slabs packed with tiny windows (the 2nd depth between the far haze and the near towers)
  let bx = -6; const rb = rng(seed * 3 + 1);
  while (bx < w) {
    const bw = rb.int(24, 60), tp = Math.floor(h * (0.12 + rb() * 0.4)), c = shade(hex('#15121b'), 0.8 + rb() * 0.2);
    for (let y = tp; y < h; y++) for (let i = 0; i < bw; i++) L.set(bx + i, y, shade(c, (i === 0 ? 1.25 : i > bw - 3 ? 0.8 : 1) * ((y - tp) % 9 === 0 ? 1.08 : 1)), 250);
    for (let wy = tp + 4; wy < h - 4; wy += 5) for (let wx = bx + 2; wx < bx + bw - 2; wx += 4) {
      const v = hash2(wx * 7 + seed, wy * 3);
      L.set(wx, wy, v < 0.008 ? hex('#7a5438') : v < 0.011 ? hex('#7a2c3a') : shade(c, 0.62), 250);
      L.set(wx + 1, wy, v < 0.011 ? hex('#4a3428') : shade(c, 0.7), 250);
    }
    if (rb() < 0.3) { const ax = bx + rb.int(3, bw - 3); E(ax, tp - 14, 1, 14, c); L.set(ax, tp - 15, hex('#a02030'), 250); }
    bx += bw + rb.int(4, 30);
  }
  let x = -10;
  const minTop = opts.minTop ?? 0.05;
  while (x < w) {
    const bw = r.int(40, 110), tp = Math.floor(h * (minTop + r() * 0.35));
    if (r() < 0.12) { x += r.int(20, 50); continue; }
    const c = shade(hex('#100f15'), 0.75 + r() * 0.3);
    for (let y = tp; y < h; y++) for (let i = 0; i < bw; i++) {
      let k = 0.9 + hash2(x + i, y) * 0.12;
      if (i < 1) k = 1.35; else if (i > bw - 4) k = 0.75;
      if ((y - tp) % 10 === 0) k *= 1.14;
      L.set(x + i, y, shade(c, k), 250);
    }
    // dense small windows: 3x4, almost all dark, a few dim warm or red ones; some with AC boxes under them
    for (let wy = tp + 4; wy < h - 6; wy += 10) for (let wx = x + 3; wx < x + bw - 5; wx += 6) {
      const v = hash2(wx * 3 + seed, wy * 7);
      if (v < 0.03) {
        const wc = v < 0.004 ? hex('#b03844') : v < 0.007 ? hex('#40a080') : hex('#b08050');
        for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) L.set(wx + i, wy + j, shade(wc, 0.55 + hash2(wx + i, wy + j) * 0.3 - j * 0.06), 250);
      } else for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) L.set(wx + i, wy + j, shade(c, 0.5 + (j === 0 ? 0.15 : 0)), 250);
      if (v > 0.93) E(wx - 1, wy + 5, 5, 3, shade(c, 1.5)); // AC box
      if (v > 0.97) for (let j = 8; j < 16; j++) L.set(wx + 1, wy + j, shade(c, 0.7), 250); // drip stain
    }
    if (r() < 0.45) { const tx = x + r.int(6, Math.max(7, bw - 24)); E(tx, tp - 14, 18, 10, shade(c, 1.15)); E(tx + 2, tp - 4, 1, 4, c); E(tx + 15, tp - 4, 1, 4, c); E(tx, tp - 14, 18, 1, shade(c, 1.6)); }
    if (r() < 0.35) { const ax = x + r.int(4, bw - 4); E(ax, tp - 22, 1, 22, shade(c, 1.2)); L.set(ax, tp - 23, hex('#ff3040'), 250); }
    // scaffold with an unlit board on some tops
    if (r() < 0.25 && bw > 50) { const sx = x + r.int(4, bw - 40); for (let k = 0; k < 4; k++) E(sx + k * 12, tp - 26, 1, 26, shade(c, 1.4)); E(sx, tp - 26, 37, 1, shade(c, 1.5)); E(sx + 2, tp - 24, 33, 10, shade(hex('#2a1418'), 0.9)); for (let k = 0; k < 3; k++) hanzi((qx, qy) => L.set(qx, qy, hex('#4a2a2e'), 250), sx + 4 + k * 10, tp - 23, seed + k + x); }
    if (r() < 0.3 && bw > 50) {
      const sx = x + bw - 10, sy = tp + r.int(10, 40), tc = r.pick([hex('#ff4050'), hex('#40e0a0'), hex('#ff4fc8')]);
      E(sx - 1, sy - 1, 8, 40, hex('#0e0c12'));
      for (let k = 0; k < 4; k++) hanzi((qx, qy) => L.set(qx, qy, shade(tc, 0.6), 250), sx - 0, sy + 1 + k * 9, sx + k);
    }
    x += bw + r.int(2, 14);
  }
  // fog veils between the mid towers (emissive, faint)
  for (let fy = Math.floor(h * 0.3); fy < h; fy += r.int(70, 120)) {
    const th = r.int(10, 22);
    for (let j = 0; j < th; j++) for (let xx = 0; xx < w; xx++) {
      const e = Math.sin((j / th) * Math.PI) * 0.14;
      if (bayer(xx, fy + j) < e * (0.6 + 0.4 * Math.sin(xx * 0.01 + fy))) L.set(xx, fy + j, hex('#2c2632'), 250);
    }
  }
  return L;
}

// ---------------------------------------------------------------------------------------------------------------
// Painters

// Tower cladding: maroon ceramic tiles, concrete floor bands, a window per bay (mostly dark), AC boxes, pipes.
function towerFacade(L, x0, y0, x1, y1, seed, skip = () => false) {
  const r = rng(seed);
  if (L.s > 1) { // art res: 4 x 3 glazed cladding, 1 art px grout, a glossy top-left catch light per tile, bevelled bands
    const Q = 1 / L.s, fl = Math.floor;
    L.fill(x0, y0, x1, y1, (u, v) => {
      const g = 0.75 + grime(u, v, seed) * 0.35, fy = (v - y0) % 36;
      if (fy < 3) { const k = fy < Q ? 1.6 : fy < 1 ? 1.3 : fy > 3 - Q ? 0.5 : fy > 2 ? 0.7 : 1 - (fy - 1) * 0.15; return shade(P.band, k * g * (0.96 + hash2(fl(u * 3), fl(v)) * 0.08)); }
      const tu = u % 4, tv = v % 3, tid = hash2(fl(u / 4) + seed, fl(v / 3));
      if (tu > 4 - Q || tv > 3 - Q) return shade(P.grout, g * (0.95 + hash2(fl(u * 3), fl(v * 3)) * 0.2));
      if (tid > 0.985) return shade(P.grout, 0.8);
      let k = g * (0.9 + tid * 0.15) * (1.07 - tv / 3 * 0.14);
      if (tv < Q) k *= 1.2; else if (tu < Q) k *= 1.08;
      if (tv < 2 * Q && tu > Q && tu < 3 * Q) k *= 1.3; // the glaze catches the street light
      if (tv > 3 - 2 * Q || tu > 4 - 2 * Q) k *= 0.86;
      return shade(tid < 0.4 ? P.clad : tid < 0.8 ? P.cladB : P.cladC, k * (1 + (hash2(fl(u * 1.5), fl(v * 1.5) + seed) - 0.5) * 0.06));
    });
  } else for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const g = 0.75 + grime(x, y, seed) * 0.35;
    const fy = (y - y0) % 36;
    let c;
    if (fy < 3) c = shade(P.band, (fy === 0 ? 1.45 : fy === 2 ? 0.6 : 1) * g);
    else {
      const tid = hash2(Math.floor(x / 4) + seed, Math.floor(y / 3));
      if (x % 4 === 3 || y % 3 === 2) c = shade(P.grout, g * 1.1);
      else c = shade(tid < 0.4 ? P.clad : tid < 0.8 ? P.cladB : P.cladC, g * (0.9 + tid * 0.15) * (y % 3 === 0 ? 1.06 : 1));
      if (tid > 0.985) c = shade(P.grout, 0.8);
    }
    L.px(x, y, c);
  }
  // rust and rain streaks down from every band
  for (let y = y0 + 36; y < y1; y += 36) for (let k = 0; k < (x1 - x0) / 18; k++) streak(L, x0 + r.int(2, x1 - x0 - 2), y + 3, r.int(6, 26), 70, r() < 0.3 ? P.rust : P.grout);
  // windows
  const wins = [];
  for (let wy = y0 + 12; wy < y1 - 20; wy += 36) for (let wx = x0 + 16; wx < x1 - 14; wx += 40) {
    if (skip(wx, wy)) continue;
    const v = r();
    const kind = v < 0.05 ? 'red' : v < 0.08 ? 'jade' : v < 0.13 ? 'warm' : 'dark';
    towerWindow(L, wx, wy, kind, r.int(1, 999));
    wins.push({ x: wx, y: wy, kind });
    if (kind === 'dark' && r() < 0.3) { for (let i = -1; i < 11; i += 2) L.rect(wx + i, wy - 1, 1, 14, hex('#18161a')); L.rect(wx - 2, wy - 2, 14, 1, hex('#3a3238')); L.rect(wx - 2, wy + 12, 14, 1, hex('#2a2428')); }
    if (r() < 0.3 && !skip(wx, wy + 16)) acBox(L, wx - 2, wy + 17, r.int(1, 99));
    else if (r() < 0.08 && !skip(wx + 14, wy)) hanziBoardT(L, wx + 14, wy - 2, 10, 26, r.int(1, 99), r.pick([hex('#2a1214'), hex('#122620')]), hex('#6a5048'));
  }
  // missing and cracked tiles: patches of bare concrete with ragged edges
  for (let k = 0; k < (x1 - x0) * (y1 - y0) / 7000; k++) {
    const px0 = x0 + r.int(4, x1 - x0 - 20), py0 = y0 + r.int(4, y1 - y0 - 16), pw = r.int(5, 16), ph = r.int(4, 10);
    if (skip(px0, py0)) continue;
    for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) if (hash2(px0 + i, py0 + j) > Math.abs(i - pw / 2) / pw + Math.abs(j - ph / 2) / ph - 0.2) L.px(px0 + i, py0 + j, shade(P.conc, 0.6 + hash2(px0 + i, py0 + j) * 0.2));
    crack(L, px0 + (pw >> 1), py0 + ph, r.int(4, 14), k + seed);
  }
  return wins;
}

function towerWindow(L, x, y, kind, seed) {
  if (kind === 'dark') { window_(L, x, y, false, seed); return; }
  if (kind === 'warm') { window_(L, x, y, true, seed); return; }
  const glowC = kind === 'red' ? hex('#c0303a') : hex('#2aa874');
  L.rect(x - 1, y - 1, 12, 14, hex('#1a181e'));
  for (let j = 0; j < 12; j++) for (let i = 0; i < 10; i++) {
    const fr = i === 5;
    if (fr) { L.px(x + i, y + j, hex('#1a181e')); continue; }
    const blind = j % 3 === 2;
    L.px(x + i, y + j, shade(glowC, blind ? 0.25 : 0.5 - j * 0.02 + hash2(x + i, y + j) * 0.1));
    L.aux(x + i, y + j, 0, blind ? 6 : 34);
  }
  L.rect(x - 2, y + 12, 14, 1, hex('#56535c')); L.rect(x - 2, y + 13, 14, 1, hex('#2a282e'));
}

// Big vertical Triad sign: hanzi at 2x in red tubes, a deep panel, frame, wall brackets. Returns per-character
// tube pixels (so one character can die and stutter back).
function bigSign(L, x, y, n, seed, tube = P.redTube, glow = P.redGlow) {
  const cw = 18, w = cw + 6, h = n * 20 + 6;
  L.rect(x - 3, y - 3, w + 6, h + 6, hex('#121014'));
  L.rect(x - 3, y - 3, w + 6, 1, hex('#4a3c40'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const edge = i < 2 || j < 2 || i >= w - 2 || j >= h - 2;
    L.px(x + i, y + j, edge ? shade(glow, 1.6) : shade(glow, 0.75 + 0.25 * bayer(x + i, y + j)));
    L.aux(x + i, y + j, 0, edge ? 160 : 70);
  }
  const cells = [];
  for (let k = 0; k < n; k++) {
    const cpx = [];
    hanzi((qx, qy) => {
      const X = x + 3 + (qx - 0) * 2, Y = y + 4 + k * 20 + qy * 2;
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { L.px(X + a, Y + b, tube); L.aux(X + a, Y + b, 0, 255); cpx.push([X + a, Y + b]); }
    }, 0, 0, seed + k * 3);
    cells.push(cpx);
  }
  // brackets into the wall on the right, a service ladder, feed conduit
  for (let k = 0; k < n; k += 2) { L.rect(x + w + 3, y + 8 + k * 20, 8, 2, P.steelD); L.rect(x + w + 3, y + 8 + k * 20, 8, 1, P.steel); }
  L.rect(x + w + 1, y + h + 3, 2, 30, P.cable);
  return { cells, w, h };
}

// Background building face (not solid): darker plaster/tile with windows, AC units, stains. Lit at back-wall strength.
function bgFacade(L, x0, y0, x1, y1, seed, opts = {}) {
  const r = rng(seed), base = opts.base || hex('#262329');
  if (L.s > 1) { // art res: mottled render, a bevelled slab edge every floor, patched squares with a 1 art px seam
    const Q = 1 / L.s, fl = Math.floor;
    L.fill(x0, y0, x1, y1, (u, v) => {
      const g = 0.7 + grime(u, v, seed) * 0.35, fy = (v - y0) % 30;
      let k = g * (0.92 + grime(u * 4, v * 4, seed + 5) * 0.1) * (1 + (hash2(fl(u * 1.5), fl(v * 1.5)) - 0.5) * 0.07);
      if (fy < Q) k *= 1.45; else if (fy < 1) k *= 1.18; else if (fy < 1 + Q) k *= 0.55; else if (fy < 2) k *= 0.8;
      if (u - x0 < 1) k *= u - x0 < Q ? 1.4 : 1.15; else if (x1 - u < 1) k *= 0.6;
      const pu = (u % 14) / 14, pv = (v % 11) / 11;
      if (hash2(fl(u / 14) + seed, fl(v / 11)) > 0.93) { k *= 1.1; if (pu < Q / 14 || pv < Q / 11) k *= 0.75; }
      return shade(base, k);
    });
  } else for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const g = 0.7 + grime(x, y, seed) * 0.35;
    let k = g * (0.9 + hash2(x, y) * 0.1);
    if ((y - y0) % 30 === 0) k *= 1.3; else if ((y - y0) % 30 === 1) k *= 0.6;
    if (x === x0 || x === x1 - 1) k *= x === x0 ? 1.3 : 0.6;
    // patched render: squares of newer, slightly different plaster
    if (hash2(Math.floor(x / 14) + seed, Math.floor(y / 11)) > 0.93) k *= 1.1;
    L.px(x, y, shade(base, k));
  }
  // rain streaks down from every floor band
  for (let y = y0 + 30; y < y1; y += 30) for (let k = 0; k < (x1 - x0) / 22; k++) streak(L, x0 + r.int(1, x1 - x0 - 2), y + 1, r.int(6, 24), 80, K.stain);
  for (let wy = y0 + 9; wy < y1 - 16; wy += 30) for (let wx = x0 + 8; wx < x1 - 12; wx += opts.step || 26) {
    if (r() < 0.2) { if (r() < 0.5) vent(L, wx, wy + 3, 8, 5); continue; }
    if (opts.skip && opts.skip(wx, wy)) continue;
    const lit = r() < (opts.lit ?? 0.05);
    window_(L, wx, wy, lit, r.int(1, 999));
    if (r() < 0.35) { for (let i = -1; i < 11; i += 2) L.rect(wx + i, wy - 1, 1, 14, hex('#1c1c22')); L.rect(wx - 2, wy - 2, 14, 1, hex('#34343c')); } // window grille cage
    else if (r() < 0.18) balcony(L, wx - 3, wy + 2, 17, r.int(1, 999));
    if (r() < 0.3) acBox(L, wx - 1, wy + 16, r.int(1, 99));
  }
  for (let k = 0; k < (x1 - x0) / 70; k++) drainPipe(L, x0 + r.int(4, Math.max(5, x1 - x0 - 6)), y0, y1);
  for (let k = 0; k < (x1 - x0) * (y1 - y0) / 9000; k++) crack(L, x0 + r.int(4, x1 - x0 - 4), y0 + r.int(2, y1 - y0 - 30), r.int(6, 20), seed + k);
  if (x1 - x0 > 60) conduitV(L, x0 + r.int(6, x1 - x0 - 6), y0 + 4, y1);
}

// Pendant lamp with a green enamel shade (the interiors' key light). Returns the light position.
function pendant(L, x, y, ceil, shadeC = hex('#1f4d38')) {
  L.line(x, ceil, x, y - 12, P.cable);
  L.rect(x - 2, y - 13, 5, 2, P.steelD);
  for (let j = 0; j < 10; j++) {
    const half = 4 + Math.round(j * 1.2);
    for (let i = -half; i <= half; i++) L.px(x + i, y - 11 + j, shade(i < -half + 2 ? shade(shadeC, 1.8) : shadeC, 0.85 + (j === 0 ? 0.3 : 0) + hash2(x + i, j) * 0.15));
  }
  L.rect(x - 16, y - 1, 33, 1, shade(shadeC, 2.2));
  for (let i = -9; i <= 9; i++) { L.px(x + i, y, P.warm); L.aux(x + i, y, 0, 255); }
  L.rect(x - 2, y - 2, 5, 2, P.warm); L.emit(x - 2, y - 2, 5, 2, 255);
  return { x, y: y + 2 };
}

// Caged bulkhead lamp (service areas).
function cageLamp(L, x, y, on = false) {
  L.rect(x - 4, y - 2, 9, 2, P.steelD);
  for (let j = 0; j < 6; j++) for (let i = -3; i <= 3; i++) {
    const cage = i === -3 || i === 3 || j === 5 || i === 0;
    L.px(x + i, y + j, cage ? P.steel : on ? P.warm : hex('#3a3436'));
    if (!cage && on) L.aux(x + i, y + j, 0, 200);
  }
}

// Green exit box with a running figure.
function exitSign(L, x, y) {
  L.rect(x - 1, y - 1, 22, 10, P.steelD);
  L.rect(x, y, 20, 8, P.greenBox);
  drawText(L, 'EXIT', x + 3, y + 2, P.green);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 20; i++) L.aux(x + i, y + j, 0, L.get(x + i, y + j)[1] > 150 ? 220 : 50);
  L.rect(x + 9, y - 6, 2, 5, P.steelD);
  return { x: x + 10, y: y + 4 };
}

// Red rotating alarm beacon on a bracket (the light itself is animated in hooks.lights).
function beacon(L, x, y) {
  L.rect(x - 5, y + 4, 11, 2, P.steelD); L.rect(x - 4, y + 3, 9, 1, P.steel);
  for (let j = 0; j < 6; j++) for (let i = -3; i <= 3; i++) if (i * i + (j - 3) * (j - 3) * 0.6 < 11) { L.px(x + i, y - 3 + j, shade(P.red, 0.55 + (i < 0 ? 0.2 : 0))); L.aux(x + i, y - 3 + j, 0, 90); }
  L.px(x - 1, y - 2, hex('#ffb0a0')); L.aux(x - 1, y - 2, 0, 255);
}

function pipeRun(L, x0, x1, y, col = hex('#3a3c42'), d = 4) {
  for (let x = x0; x < x1; x++) for (let j = 0; j < d; j++) L.px(x, y + j, shade(col, j === 0 ? 1.4 : j === d - 1 ? 0.55 : 0.9 + hash2(x, y) * 0.1));
  for (let x = x0 + 12; x < x1; x += 40) { L.rect(x, y - 1, 3, d + 2, shade(col, 1.15)); L.rect(x + 1, y - 6, 1, 5, P.steelD); }
}
function vPipe(L, x, y0, y1, col = hex('#3a3c42'), d = 4) {
  for (let y = y0; y < y1; y++) for (let i = 0; i < d; i++) L.px(x + i, y, shade(col, i === 0 ? 1.4 : i === d - 1 ? 0.55 : 0.9 + hash2(x, y) * 0.1));
  for (let y = y0 + 10; y < y1; y += 44) L.rect(x - 1, y, d + 2, 3, shade(col, 1.15));
}

function lantern(L, x, y, cordTop) {
  L.line(x, cordTop, x, y - 6, P.cable);
  L.rect(x - 2, y - 6, 5, 1, P.gold);
  for (let j = 0; j < 9; j++) for (let i = -4; i <= 4; i++) if (i * i / 18 + (j - 4) * (j - 4) / 22 < 1) {
    const rib = i === -2 || i === 2;
    L.px(x + i, y - 5 + j, shade(P.red, rib ? 0.45 : 0.6 + (i < 0 ? 0.15 : 0)));
    L.aux(x + i, y - 5 + j, 0, rib ? 40 : 110);
  }
  L.rect(x - 2, y + 4, 5, 1, P.gold);
  for (let j = 0; j < 4; j++) L.px(x, y + 5 + j, hex('#c09040'));
}

function door(L, x, y, w, h, seed, num) {
  const r = rng(seed);
  L.rect(x - 2, y - 2, w + 4, h + 2, P.woodD);
  L.noisy(x, y, w, h, r() < 0.5 ? hex('#3a3c44') : hex('#3c2a26'), 0.12, seed);
  L.rect(x, y, w, 1, shade(P.steelL, 0.9)); L.rect(x + w - 1, y, 1, h, shade(P.steelD, 1.1));
  L.rect(x + w - 5, y + h / 2, 2, 2, P.gold);
  L.rect(x + 3, y + 6, w - 6, 3, shade(P.paper, 0.6));
  if (num != null) { L.rect(x + w / 2 - 4, y - 8, 9, 6, P.steelD); scribble(L, x + w / 2 - 3, y - 6, 7, 1, P.ivory, num, 220); }
  if (r() < 0.5) poster(L, x + 3, y + 14, 8, 10, seed);
  // a spill of light under some doors
  if (r() < 0.35) for (let i = 1; i < w - 1; i++) { L.px(x + i, y + h - 1, hex('#e0a060')); L.aux(x + i, y + h - 1, 0, 120); }
}

// Mahjong table (solid tile block): felt top, carved apron, tiles standing on the felt above it.
function mahjongBlock(L, x0, x1, top, bottom) {
  for (let y = top; y < bottom; y++) for (let x = x0; x < x1; x++) {
    let c;
    if (y < top + 3) c = shade(P.felt, y === top ? 1.5 : 1 + hash2(x, y) * 0.1);
    else if (y < top + 6) c = shade(P.woodL, y === top + 3 ? 1.2 : 0.85);
    else {
      const apr = y < top + 12;
      c = shade(apr ? P.lacq : P.woodD, 0.85 + hash2(x, y) * 0.15);
      if (apr && (x - x0) % 10 === 5) c = shade(P.gold, 0.6);
      if (!apr && (x - x0 < 5 || x1 - x < 5)) c = shade(P.wood, 0.9); // legs
      else if (!apr) c = shade(P.woodD, 0.55);
    }
    L.px(x, y, c);
  }
  const mid = (x0 + x1) >> 1;
  for (let k = mid - 22; k < mid + 22; k += 4) {
    L.rect(k, top - 4, 3, 4, P.ivory); L.px(k + 1, top - 3, (k >> 2) % 3 === 0 ? hex('#a03030') : hex('#2e6a48'));
    L.rect(k, top - 1, 3, 1, shade(P.ivory, 0.7));
  }
  for (const [cx, n] of [[x0 + 4, 3], [x1 - 10, 4]]) for (let k = 0; k < n; k++) L.rect(cx, top - 2 - k * 2, 6, 2, k % 2 ? P.ivory : shade(P.gold, 0.9));
}

function seated(L, x, floorY, seed) {
  const top = floorY - 22, r = rng(seed);
  const suit = r() < 0.5 ? hex('#1e1e26') : hex('#2a1a1c'), suitL = shade(suit, 1.4), skin = hex('#9a6a52'), hair = hex('#0e0e12');
  for (let y = top - 14; y < top + 2; y++) for (let i = -7; i <= 7; i++) { if (y < top - 11 && Math.abs(i) > 5) continue; L.px(x + i, y, i < -3 ? suit : suitL); }
  for (let y = top - 22; y < top - 14; y++) for (let i = -3; i <= 3; i++) L.px(x + i, y, y < top - 20 ? hair : skin);
  L.px(x - 4, top - 20, hair); L.px(x + 4, top - 20, hair);
  if (r() < 0.5) { L.px(x + 3, top - 16, hex('#ff7020')); L.aux(x + 3, top - 16, 0, 255); }
  // chair back
  L.rect(x - 8, top - 4, 1, 26, shade(P.lacq, 0.8)); L.rect(x + 8, top - 4, 1, 26, shade(P.lacq, 0.8));
  L.rect(x - 8, top - 5, 17, 2, P.lacqL);
}

function laundrySack(L, x, y, w, h, seed) {
  const r = rng(seed);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const e = Math.pow(Math.abs((i - w / 2) / (w / 2)), 2) + Math.pow(Math.max(0, (h * 0.35 - j) / (h * 0.6)), 2);
    if (e > 1) continue;
    const fold = hash2(Math.floor((x + i) / 3), seed) > 0.7;
    L.px(x + i, y + j, shade(r() < 0.5 ? P.canvas : P.canvasD, (0.7 + (i / w) * 0.35) * (fold ? 0.82 : 1)));
  }
  L.rect(x + (w >> 1) - 1, y - 2, 3, 3, shade(P.canvasD, 0.7));
}

function cart(L, x, floorY, seed) {
  const r = rng(seed);
  L.rect(x, floorY - 22, 30, 16, hex('#3a4048')); L.rect(x, floorY - 22, 30, 1, hex('#6a7078'));
  for (let i = 2; i < 30; i += 4) L.rect(x + i, floorY - 20, 1, 13, hex('#262a30'));
  for (let k = 0; k < 4; k++) laundrySack(L, x + k * 7 - 1, floorY - 30 - r.int(0, 3), 10, 10, seed + k);
  L.rect(x + 2, floorY - 6, 2, 4, P.steelD); L.rect(x + 26, floorY - 6, 2, 4, P.steelD);
  L.rect(x + 1, floorY - 3, 4, 3, hex('#111114')); L.rect(x + 25, floorY - 3, 4, 3, hex('#111114'));
}

function hazardStripes(L, x, y, w, h) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) L.px(x + i, y + j, ((x + i + y + j) >> 2) % 2 ? hex('#8a7a30') : hex('#1a1a1e'));
}

// Interior back wall with plaster above and a dark wainscot below, plus a ceiling beam under the slab above.
function interiorWall(L, x0, x1, ceil, floor, seed, opts = {}) {
  const wall = opts.wall || P.plaster, wain = opts.wain || P.woodD, wainH = opts.wainH ?? 30;
  const r = rng(seed);
  for (let y = ceil; y < floor; y++) for (let x = x0; x < x1; x++) {
    const g = 0.78 + grime(x, y, seed) * 0.3;
    let c;
    if (y >= floor - wainH) {
      c = shade(wain, g * (0.85 + hash2(x, y) * 0.15));
      if (x % 24 === 0) c = shade(wain, 0.55);
      if (y === floor - wainH || y === floor - wainH + 1) c = shade(wain, 1.5);
      if (y >= floor - 3) c = shade(P.concD, 1.2);
    } else {
      c = shade(wall, g * (0.88 + hash2(x, y) * 0.12));
      if (opts.panel && (x % opts.panel === 0 || x % opts.panel === 1)) c = shade(wall, 0.62);
    }
    L.px(x, y, c);
  }
  // water stains from the ceiling
  for (let k = 0; k < (x1 - x0) / 30; k++) {
    const sx = r.int(x0, x1 - 1), len = r.int(8, (floor - ceil) * 0.6);
    for (let j = 0; j < len; j++) if (r() < 0.85) L.px(sx, ceil + 6 + j, P.concD, 60 + Math.floor((1 - j / len) * 60));
  }
  if (opts.detail !== false) {
    const top = ceil + 12, bot = floor - wainH - 2;
    // peeling paint: ragged patches with the older, paler coat showing and a dark curled rim
    for (let k = 0; k < (x1 - x0) / 80; k++) {
      const px0 = r.int(x0 + 4, x1 - 30), py0 = r.int(top, Math.max(top + 1, bot - 14)), pw = r.int(8, 26), ph = r.int(5, 14);
      for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) {
        const e = Math.hypot((i - pw / 2) / (pw / 2), (j - ph / 2) / (ph / 2)) + (grime(px0 * 3 + i * 4, py0 + j * 4, k) - 0.5) * 0.9;
        if (e < 0.9) L.px(px0 + i, py0 + j, shade(wall, 1.22 + hash2(px0 + i, py0 + j) * 0.1));
        else if (e < 1.05) L.px(px0 + i, py0 + j, shade(wall, 0.55));
      }
    }
    for (let k = 0; k < (x1 - x0) / 120; k++) crack(L, r.int(x0 + 4, x1 - 4), r.int(top, Math.max(top + 1, bot - 20)), r.int(6, 22), seed * 3 + k);
    // outlets and switches on the wainscot, scuffs along the skirting
    for (let x = x0 + r.int(20, 60); x < x1 - 8; x += r.int(70, 150)) { const oy = floor - wainH - 8; L.rect(x, oy, 4, 5, hex('#8a8478')); L.px(x + 1, oy + 1, K.ink); L.px(x + 2, oy + 3, K.ink); L.line(x + 1, oy - 1, x + 1, oy - 12, hex('#2a2a30')); }
    for (let x = x0; x < x1; x++) for (let j = 1; j < 7; j++) if (hash2(x, floor - j + seed) < 0.45 - j * 0.06) L.px(x, floor - 3 - j, K.stain, 110);
    if (opts.conduit !== false) conduitH(L, x0 + 4, x1 - 4, ceil + 14, seed);
  }
  // ceiling beam + pipes
  L.rect(x0, ceil, x1 - x0, 4, hex('#1a181e')); L.rect(x0, ceil + 4, x1 - x0, 1, hex('#0e0d12'));
  if (opts.pipes !== false) pipeRun(L, x0, x1, ceil + 7, hex('#34363c'), 3);
}

function windowCity(L, x, y, w, h, blinds = 0.5) {
  // see-through glass: the parallax city and the rain show through it
  L.rect(x - 4, y - 4, w + 8, h + 8, hex('#141218'));
  L.rect(x - 3, y - 3, w + 6, 1, shade(P.plaster, 1.3));
  const bt = Math.floor(w * blinds);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const X = x + i, Y = y + j;
    const mull = i === bt || (i > bt && (i - bt) % 26 === 0) || j === Math.floor(h * 0.4);
    if (mull) { L.px(X, Y, hex('#121016')); continue; }
    if (i < bt && j % 4 !== 3) L.px(X, Y, shade(hex('#3a3540'), (j % 4 === 0 ? 1.15 : 0.9) * (0.85 + hash2(X, Y) * 0.2)));
    else L.set(X, Y, P.glass, 80 + Math.floor(hash2(X, Y) * 20));
  }
  L.rect(x - 6, y + h + 4, w + 12, 2, shade(P.plaster, 1.2)); L.rect(x - 6, y + h + 6, w + 12, 1, P.concD);
}

// ---------------------------------------------------------------------------------------------------------------
// Detail kit (Dec 3 pass): small readable things for every wall and floor. Everything here is unlit paint (no
// lights); a few bits glow faintly (emissive) so the screen stays dark with 1-3 key lights.

const K = {
  ink: hex('#0c0b0f'), stain: hex('#120f12'), paperA: hex('#8a8070'), paperB: hex('#a09068'), paperR: hex('#8a3a36'),
  paperG: hex('#3e6a52'), paperBl: hex('#3a4e72'), bag: hex('#16161c'), bagHi: hex('#3c3e4a'), blueBag: hex('#1e2c48'),
  tagA: hex('#7a3a6a'), tagB: hex('#3a6a7a'), tagC: hex('#8a5a2a'), tagD: hex('#5a2a8a'),
};
// Marks painted pixels as props (aux G = 4) so the lighting treats them as standing objects, not back wall.
function prop(L) {
  const Q = Object.create(L);
  const mark = (x, y) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= L.w || y >= L.h) return; L.auxMax(x, y, 1, 4); };
  Q.px = (x, y, c, a = 255) => { L.px(x, y, c, a); if (a > 128) mark(x, y); };
  Q.rect = (x, y, w, h, c, a = 255) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) Q.px(x + i, y + j, c, a); };
  Q.line = (x0, y0, x1, y1, c, a = 255) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let k = 0; k <= n; k++) Q.px(Math.round(x0 + (x1 - x0) * k / n), Math.round(y0 + (y1 - y0) * k / n), c, a); };
  return Q;
}

// A jagged crack in plaster or tile: a dark line with a lit lower lip, one or two short branches.
function crack(L, x, y, len, seed) {
  const r = rng(seed * 11 + 3);
  let cx = x, cy = y;
  for (let k = 0; k < len; k++) {
    L.px(cx, cy, K.ink, 220); L.px(cx + 1, cy, shade(P.plaster, 1.25), 90);
    if (r() < 0.12) { let bx = cx, by = cy; const d = r() < 0.5 ? -1 : 1; for (let q = 0; q < r.int(2, 5); q++) { bx += d; by += r() < 0.6 ? 1 : 0; L.px(bx, by, K.ink, 170); } }
    cy += 1; if (r() < 0.45) cx += r() < 0.5 ? -1 : 1;
  }
}

// Sticker and flyer cluster: overlapping small papers with invented Hangul/Hanzi, torn ones, old glue ghosts.
function stickers(L, x, y, w, h, seed, n = 6) {
  const r = rng(seed * 7 + 1);
  for (let k = 0; k < n; k++) {
    const sw = r.int(4, 9), sh = r.int(5, 10), sx = x + r.int(0, Math.max(0, w - sw)), sy = y + r.int(0, Math.max(0, h - sh));
    const col = r.pick([K.paperA, K.paperA, K.paperB, K.paperR, K.paperG, K.paperBl]);
    if (r() < 0.25) { L.rect(sx, sy, sw, sh, K.stain, 90); continue; } // a scraped-off one: glue ghost
    const torn = r() < 0.35;
    for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
      if (torn && j > sh * 0.55 && hash2(sx + i, sy + j) < 0.55) continue;
      L.px(sx + i, sy + j, shade(col, 0.5 + hash2(sx + i, sy + j) * 0.14 + (j === 0 ? 0.08 : 0)));
    }
    const ink = col === K.paperA || col === K.paperB ? K.ink : shade(K.paperA, 0.8);
    if (sw >= 7 && sh >= 8) hangulSyllable((qx, qy) => L.px(qx, qy, ink, 200), sx + 1, sy + 1, sw - 2, Math.min(sh - 3, 7), seed + k);
    else scribble(L, sx + 1, sy + 1, sw - 2, Math.max(1, (sh - 2) >> 1), ink, seed + k, 170);
    L.px(sx + sw - 1, sy, K.stain); // curled corner
  }
}

// Spray-paint tag: looping strokes, drips, an outline pass.
function graffiti(L, x, y, w, seed, col) {
  const r = rng(seed * 3 + 9), c = col || r.pick([K.tagA, K.tagB, K.tagC, K.tagD]);
  for (let k = 0; k < w; k++) {
    const yy = y + Math.round(Math.sin(k * 0.7 + seed) * 3 + Math.sin(k * 1.9) * 1.4);
    L.px(x + k, yy, c, 190); L.px(x + k, yy + 1, shade(c, 0.6), 150);
    if (k % 6 === 3) L.line(x + k, yy, x + k + 2, yy - 5, c, 170);
    if (r() < 0.08) for (let j = 2; j < r.int(4, 9); j++) L.px(x + k, yy + j, c, 120 - j * 8);
  }
  L.line(x - 1, y + 5, x + w, y + 4, shade(c, 1.2), 110);
}

// Electrical conduit with clips and junction boxes (horizontal or vertical).
function conduitH(L, x0, x1, y, seed = 1) {
  for (let x = x0; x < x1; x++) { L.px(x, y, hex('#4a4a52')); L.px(x, y + 1, hex('#26262c')); if ((x - x0) % 22 === 0) L.rect(x, y - 1, 2, 4, hex('#5a5a62')); }
  for (let x = x0 + 30 + (seed % 40); x < x1 - 10; x += 90 + (seed % 30)) junctionBox(L, x, y - 4);
}
function conduitV(L, x, y0, y1) {
  for (let y = y0; y < y1; y++) { L.px(x, y, hex('#4a4a52')); L.px(x + 1, y, hex('#26262c')); if ((y - y0) % 22 === 0) L.rect(x - 1, y, 4, 2, hex('#5a5a62')); }
}
function junctionBox(L, x, y) {
  L.rect(x, y, 9, 8, hex('#3a3c42')); L.rect(x, y, 9, 1, hex('#5a5c64')); L.rect(x + 8, y, 1, 8, hex('#1e1f24'));
  L.px(x + 1, y + 1, hex('#7a7a80')); L.px(x + 7, y + 6, hex('#7a7a80'));
  L.rect(x + 2, y + 3, 5, 2, hex('#8a7a30')); L.px(x + 4, y + 3, K.ink); // hazard sticker
}
// Louvred vent grille with a soot halo above it.
function vent(L, x, y, w = 12, h = 8) {
  L.rect(x - 1, y - 1, w + 2, h + 2, hex('#1a191e'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) L.px(x + i, y + j, j % 2 ? hex('#0e0d12') : hex('#4a4a52'));
  for (let j = 1; j < 8; j++) for (let i = -1; i <= w; i++) if (hash2(x + i, y - j) < 0.6 - j * 0.07) L.px(x + i, y - 1 - j, K.stain, 70);
}

// Floor clutter along a walkable floor (props: they get full light). opts.avoid(x) keeps spots clear.
function floorClutter(L, x0, x1, floorY, seed, opts = {}) {
  const Q = prop(L), r = rng(seed * 5 + 17);
  let x = x0 + r.int(0, 10);
  while (x < x1 - 8) {
    if (opts.avoid && opts.avoid(x)) { x += 12; continue; }
    const kind = r.pick(opts.kinds || ['bags', 'bags', 'crates', 'bucket', 'bottles', 'box', 'gap', 'gap', 'gap']);
    if (kind === 'gap') { x += r.int(16, 50); continue; }
    if (kind === 'bags') { const n = r.int(1, 3); for (let k = 0; k < n; k++) { bagAt(Q, x + k * 7, floorY, r.int(8, 12), r.int(6, 9), seed + x + k, r() < 0.3); } x += n * 7 + 8; }
    else if (kind === 'crates') { plasticCrate(Q, x, floorY - 7, 12, 7, r.pick([hex('#2a4a6a'), hex('#6a2a2a'), hex('#2a5a3a')])); if (r() < 0.5) plasticCrate(Q, x + 1, floorY - 14, 12, 7, hex('#4a4a2a')); x += 18; }
    else if (kind === 'bucket') { bucketAt(Q, x, floorY, r.pick([hex('#3a5a7a'), hex('#7a3a3a'), hex('#5a5a5a')])); x += 12; }
    else if (kind === 'bottles') { for (let k = 0; k < r.int(2, 5); k++) { const bc = r.pick([hex('#2a5a3a'), hex('#5a3a1a'), hex('#3a4a5a')]); Q.rect(x + k * 3, floorY - 6, 2, 6, bc); Q.px(x + k * 3, floorY - 7, shade(bc, 1.3)); Q.px(x + k * 3, floorY - 5, shade(bc, 1.8)); } x += 18; }
    else if (kind === 'box') { cardboard(Q, x, floorY - 9, 14, 9, seed + x); if (r() < 0.4) cardboard(Q, x + 2, floorY - 16, 10, 7, seed + x + 1); x += 20; }
    else if (kind === 'can') { gasCanAt(Q, x, floorY); x += 10; }
  }
  // puddles: reflective dark patches on the floor surface
  if (opts.puddles !== false) for (let k = 0; k < Math.max(1, (x1 - x0) / 120); k++) {
    const px0 = x0 + r.int(0, Math.max(1, x1 - x0 - 30)), pw = r.int(14, 36);
    for (let i = 0; i < pw; i++) {
      const edge = Math.min(i, pw - 1 - i) < 2;
      L.px(px0 + i, floorY, shade(opts.lip || P.lip, 0.85)); L.aux(px0 + i, floorY, 1, 255); L.aux(px0 + i, floorY, 2, 0); // the lit lip stays
      for (let j = 1; j < (edge ? 2 : 4); j++) { L.px(px0 + i, floorY + j, C.puddle); L.aux(px0 + i, floorY + j, 1, 255); L.aux(px0 + i, floorY + j, 2, j); }
    }
  }
}
function bagAt(Q, x, floorY, w, h, seed, blue = false) {
  const col = blue ? K.blueBag : K.bag;
  for (let i = 0; i < w; i++) {
    const t = (i - (w - 1) / 2) / (w / 2), hh = Math.round(h * Math.sqrt(Math.max(0, 1 - t * t)) * (0.85 + 0.15 * hash2(i, seed)));
    for (let j = 0; j < hh; j++) {
      let c = shade(col, 0.9 + hash2(x + i, j) * 0.3);
      if (j === hh - 1 && t < 0.2) c = blue ? shade(K.blueBag, 2) : K.bagHi;
      if ((i + j * 2 + seed) % 9 === 0 && j > 1) c = shade(K.bagHi, 0.6);
      Q.px(x + i, floorY - 1 - j, c);
    }
  }
  const kx = x + (w >> 1) - 1; Q.px(kx, floorY - h - 1, K.bagHi); Q.px(kx + 2, floorY - h - 1, K.bagHi);
}
function bucketAt(Q, x, floorY, col) {
  for (let j = 0; j < 7; j++) { const inset = j > 4 ? 1 : 0; Q.rect(x + inset, floorY - 7 + j, 7 - inset * 2, 1, shade(col, 0.8 + (j === 0 ? 0.5 : 0))); }
  Q.line(x, floorY - 7, x + 3, floorY - 10, hex('#5a5a60'), 200); Q.line(x + 3, floorY - 10, x + 6, floorY - 7, hex('#5a5a60'), 200);
}
function gasCanAt(Q, x, floorY) {
  const col = hex('#6a2a2a');
  for (let j = 0; j < 11; j++) for (let i = 0; i < 6; i++) Q.px(x + i, floorY - 11 + j, shade(col, i === 1 ? 1.35 : i === 5 ? 0.6 : 1));
  Q.rect(x + 1, floorY - 13, 2, 2, hex('#6a6a70'));
}

// Scaffold tower with planks, braces and a board bolted on (background: not solid). Unlit.
function scaffold(L, x0, x1, y0, y1, seed, board = true) {
  const r = rng(seed), pole = hex('#3a3a40'), poleL = hex('#5a5a62');
  for (let x = x0; x <= x1; x += 24) for (let y = y0; y < y1; y++) { L.px(x, y, pole); L.px(x + 1, y, shade(pole, 0.6)); if ((y - y0) % 30 === 0) L.px(x, y, poleL); }
  for (let y = y0; y < y1; y += 30) {
    L.rect(x0, y, x1 - x0 + 2, 1, poleL); L.rect(x0, y + 1, x1 - x0 + 2, 1, shade(pole, 0.6));
    for (let x = x0; x < x1; x += 24) { if (r() < 0.6) L.line(x, y + 1, x + 24, y + 29, shade(pole, 0.8)); }
    if (r() < 0.6) { L.rect(x0 + 2, y - 2, x1 - x0 - 2, 2, hex('#3c2e24')); for (let x = x0 + 2; x < x1; x += 7) L.px(x, y - 2, hex('#1c1612')); } // planks
  }
  // green debris netting draped on part of it
  const nx = x0 + r.int(0, Math.max(1, (x1 - x0) >> 1)), nw = Math.min(x1 - nx, r.int(20, 50)), ny = y0 + r.int(0, 40);
  for (let j = 0; j < Math.min(y1 - ny, 90); j++) for (let i = 0; i < nw; i++) if ((i + j) % 3 === 0 || (i - j) % 3 === 0) L.px(nx + i, ny + j, hex('#1c3a2c'), 150);
  if (board) {
    const bw = Math.min(50, x1 - x0 - 4), bh = 16, bx = x0 + 2, by = y0 + 34;
    hanziBoardT(L, bx, by, bw, bh, seed, r.pick([hex('#3a1416'), hex('#14302a'), hex('#2a2a32')]), hex('#8a7a6a'));
  }
}
// Unlit painted board with invented hanzi (tower-district version of the market hanziBoard).
function hanziBoardT(L, x, y, w, h, seed, bg, fg) {
  L.rect(x - 1, y - 1, w + 2, h + 2, hex('#0e0d12'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) L.px(x + i, y + j, shade(bg, 0.8 + hash2(x + i * 3, y + j) * 0.16 + (j < 2 ? 0.1 : 0)));
  const n = Math.max(1, Math.floor((w - 4) / 9)), cx = x + ((w - (9 * n - 2)) >> 1), cy = y + Math.max(1, (h - 7) >> 1);
  for (let k = 0; k < n; k++) hanzi((qx, qy) => L.px(qx, qy, fg), cx + k * 9, cy, seed + k * 7);
  for (let j = 1; j < 9; j++) { L.px(x, y + h + j, C.rust, 110 - j * 12); L.px(x + w - 1, y + h + j, C.rust, 110 - j * 12); }
}
// Small dim windows for a far block face painted on the play layer (2-3 px windows, almost all dark).
function smallWindows(L, x0, y0, x1, y1, seed, litP = 0.03, step = [6, 8]) {
  for (let y = y0; y < y1 - 4; y += step[1]) for (let x = x0; x < x1 - 3; x += step[0]) {
    const v = hash2(x * 3 + seed, y * 5);
    const c = v < litP * 0.3 ? hex('#a04048') : v < litP ? hex('#b08048') : shade(hex('#08080c'), 1 + hash2(x, y + seed) * 0.6);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) L.px(x + i, y + j, c);
    if (v < litP) L.emit(x, y, 2, 3, 90);
    L.px(x, y + 3, hex('#2a282e'), 160);
  }
}
// Caged balcony on a back facade: railing, a plant, boxes or a bike, laundry on a pole.
function balcony(L, x, y, w, seed) {
  const r = rng(seed);
  L.rect(x, y + 10, w, 2, hex('#2a2a30')); L.rect(x, y + 10, w, 1, hex('#4a4a52'));
  for (let i = 0; i < w; i += 3) L.rect(x + i, y - 8, 1, 18, hex('#24242a'));
  L.rect(x, y - 9, w, 1, hex('#3a3a42'));
  if (r() < 0.6) for (let k = 0; k < r.int(2, 4); k++) L.rect(x + 2 + k * 5, y - 4 - (k % 2) * 2, 4, 6 + (k % 2) * 2, r.pick([hex('#5a4a3a'), hex('#3a4a5a'), hex('#6a3a3a'), hex('#4a5a3a')]));
  if (r() < 0.5) { L.rect(x + w - 8, y + 4, 6, 6, hex('#3a2a22')); for (let k = 0; k < 6; k++) L.px(x + w - 7 + k, y + 3 - (k % 3), hex('#2a4a2a')); }
  for (let j = 1; j < 14; j++) L.px(x + 2 + (j % 3), y + 11 + j, K.stain, 90 - j * 5);
}

// ---------------------------------------------------------------------------------------------------------------
// Hooks shared by every room: culled lights, flicker, hazards that read as live, coin bags, the room's own life.

function flickerK(l, t) {
  if (!l.flicker) return 1;
  const n = Math.sin(t * 31 + l.x) * Math.sin(t * 7.3 + l.y);
  return n > 1 - l.flicker * 6 ? 0.25 : 1;
}

function hooksFor(room, cfg) {
  const statics = cfg.lights;
  const base = room.hooks || {};
  return {
    ...base,
    init(api) { if (base.init) base.init(api); if (cfg.init) cfg.init(api); },
    update(api, dt, events) { if (base.update) base.update(api, dt, events); if (cfg.update) cfg.update(api, dt, events); },
    lights(api) {
      const g = api.game, cam = g.cam, t = g.time;
      const all = statics.concat(cfg.dynLights ? cfg.dynLights(api) : []);
      const cx = cam.x + W / 2, cy = cam.y + H / 2;
      const vis = [];
      for (const l of all) {
        if (l.x + l.radius < cam.x - 20 || l.x - l.radius > cam.x + W + 20 || l.y + l.radius < cam.y - 20 || l.y - l.radius > cam.y + H + 20) continue;
        const k = flickerK(l, t);
        vis.push(k === 1 ? l : { ...l, r: l.r * k, g: l.g * k, b: l.b * k });
      }
      const max = 23 - (g.enemies ? g.enemies.length : 0);
      if (vis.length > max) vis.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) / a.radius - Math.hypot(b.x - cx, b.y - cy) / b.radius);
      return vis.slice(0, max);
    },
    drawDyn(api, dyn, cam) {
      const t = api.game.time;
      drawHazards(room, dyn, cam, t, cfg.hazardStyle || 'wire');
      for (const k of api.game.pickups) if (!k.taken && k.kind === 'coins') drawCoin(dyn, k, cam, t, cfg.special && cfg.special(k));
      if (cfg.drawDyn) cfg.drawDyn(api, dyn, cam, t);
      if (base.drawDyn) base.drawDyn(api, dyn, cam);
    },
  };
}

const inView = (sx, sy, m = 16) => sx > -m && sx < W + m && sy > -m && sy < H + m;

function drawHazards(room, dyn, cam, t, style) {
  for (const z of room.hazards) {
    const sx = z.x - cam.x, sy = z.y - cam.y;
    if (!inView(sx, sy)) continue;
    const st = typeof style === 'function' ? style(z) : style;
    if (st === 'arc') { drawArc(dyn, z, sx, sy, t); continue; }
    const vert = st === 'tube';
    if (vert) {
      // a broken neon tube hanging off the tower: glass segments, live ends, crawling arcs
      for (let j = -3; j < TILE; j++) {
        const yy = sy + j, xx = sx + 4 + Math.round(Math.sin((z.y + j) * 0.21) * 1.2);
        const on = hash2(z.y + j, Math.floor(t * 14)) > 0.35;
        dyn.px(xx, yy, on ? [255, 120, 110] : [90, 40, 44]); dyn.aux(xx, yy, 0, on ? 230 : 0);
        dyn.px(xx + 1, yy, [40, 18, 22]);
        if (hash2(z.y + j, Math.floor(t * 22)) > 0.9) { const d = hash2(j, Math.floor(t * 30)) > 0.5 ? 2 : -2; dyn.px(xx + d, yy, [255, 250, 200]); dyn.aux(xx + d, yy, 0, 255); dyn.px(xx + d * 2, yy - 1, [255, 220, 160]); dyn.aux(xx + d * 2, yy - 1, 0, 255); }
      }
    } else {
      for (let i = 0; i < z.w; i++) {
        const wy = sy + 2 + Math.round(Math.sin((z.x + i) * 0.55 + t * 2) * 1);
        // a live cable glowing red-hot, with blue-white arcs jumping off it
        const hot = 170 + Math.round(Math.sin(t * 9 + i * 0.7) * 60);
        dyn.px(sx + i, wy, [255, 60, 50]); dyn.aux(sx + i, wy, 0, hot); dyn.px(sx + i, wy + 1, [120, 20, 24]); dyn.aux(sx + i, wy + 1, 0, 90);
        if (hash2(z.x + i, Math.floor(t * 18)) > 0.8) {
          const h2 = 2 + Math.floor(hash2(z.x + i + 3, Math.floor(t * 18)) * 4);
          for (let k = 1; k <= h2; k++) { const ox = Math.round(Math.sin(k * 2.1 + i) * 1); dyn.px(sx + i + ox, wy - k, k === h2 ? [255, 255, 255] : [170, 200, 255]); dyn.aux(sx + i + ox, wy - k, 0, 255); }
        }
      }
      // warning tag on the first tile of each run
      // red-and-black warning posts at both ends of each run, with a lit bolt
      const first = !room.hazards.some((q) => q.y === z.y && q.x === z.x - TILE), last = !room.hazards.some((q) => q.y === z.y && q.x === z.x + TILE);
      for (const [isEnd, px0] of [[first, sx - 3], [last, sx + TILE + 1]]) if (isEnd) {
        for (let j = 0; j < 12; j++) for (let i = 0; i < 2; i++) dyn.px(px0 + i, sy + 5 - j, (j >> 1) % 2 ? [220, 40, 40] : [24, 18, 20]);
        const blink = Math.sin(t * 6) > 0;
        for (const [bx, by] of [[1, -9], [0, -8], [1, -8], [0, -7]]) { dyn.px(px0 + bx, sy + by, blink ? [255, 90, 70] : [120, 30, 30]); if (blink) dyn.aux(px0 + bx, sy + by, 0, 255); }
      }
    }
  }
}

// Live arcs (stage 4, Dec 4): a curtain of crawling blue-white bolts. Only a roll gets through, so it must read as
// electric and see-through, never as a wall.
function drawArc(dyn, z, sx, sy, t) {
  const f = Math.floor(t * 20);
  for (let k = 0; k < 2; k++) {
    if (k && hash2(z.x, z.y + f) < 0.4) continue;
    let x = sx + 1 + Math.floor(hash2(z.x + k * 7, z.y + f) * 6);
    for (let j = 0; j < TILE; j++) {
      x = Math.max(sx, Math.min(sx + TILE - 1, x + Math.round((hash2(z.x + j * 3 + k * 13, z.y + f) - 0.5) * 2.6)));
      const c = k ? [150, 190, 255] : (hash2(z.y + j, f) > 0.3 ? [235, 245, 255] : [120, 170, 255]);
      dyn.px(x, sy + j, c); dyn.aux(x, sy + j, 0, 255);
      if (!k && hash2(z.x + j, z.y + f + 5) > 0.93) { dyn.px(x + 1, sy + j, [90, 130, 255], 160); dyn.aux(x + 1, sy + j, 0, 180); }
    }
  }
}

function drawCoin(dyn, k, cam, t, special) {
  const sx = Math.round(k.x - cam.x), sy = Math.round(k.y - cam.y + Math.sin(t * 3 + k.x) * 1.2);
  if (!inView(sx, sy)) return;
  if (special === 'envelope') {
    // the red envelope: red paper, gold seal, a soft pulse
    const pulse = 150 + Math.round(Math.sin(t * 4) * 80);
    for (let j = 0; j < 7; j++) for (let i = -5; i <= 5; i++) { dyn.px(sx + i, sy - 9 + j, j === 0 ? [255, 110, 100] : [200, 30, 40]); dyn.aux(sx + i, sy - 9 + j, 0, 90); }
    for (const [i, j] of [[-5, 0], [-3, 1], [-1, 2], [0, 3], [1, 2], [3, 1], [5, 0]]) dyn.px(sx + i, sy - 9 + j, [130, 14, 22]);
    for (let j = 0; j < 3; j++) for (let i = -1; i <= 1; i++) { dyn.px(sx + i, sy - 6 + j, [255, 210, 90]); dyn.aux(sx + i, sy - 6 + j, 0, pulse); }
    return;
  }
  // cloth coin bag with a gold glint
  const c = [120, 92, 60], d = [80, 60, 40];
  for (let j = 0; j < 6; j++) for (let i = -3; i <= 3; i++) if (i * i + (j - 3) * (j - 3) < 11) dyn.px(sx + i, sy - 7 + j, i < 0 ? c : d);
  dyn.rect(sx - 1, sy - 9, 3, 2, d); dyn.px(sx - 2, sy - 10, c); dyn.px(sx + 2, sy - 10, c);
  const gl = (Math.floor(t * 2 + k.x) % 3) === 0;
  dyn.px(sx, sy - 5, [255, 210, 90]); dyn.aux(sx, sy - 5, 0, gl ? 255 : 160);
  dyn.px(sx, sy - 4, [255, 210, 90]); dyn.aux(sx, sy - 4, 0, gl ? 255 : 160);
}

// Steam puffs and drips: cheap particles drawn from a hash of time (no state).
function steam(dyn, sx, sy, t, n = 6, spread = 6) {
  for (let k = 0; k < n; k++) {
    const life = ((t * 0.6 + k / n) % 1);
    const x = sx + Math.round(Math.sin(k * 3.1 + t) * spread * life), y = sy - Math.round(life * 26);
    const a = Math.round((1 - life) * 90);
    dyn.px(x, y, [150, 148, 160], a); dyn.px(x + 1, y, [150, 148, 160], a * 0.6); dyn.px(x, y - 1, [150, 148, 160], a * 0.5);
  }
}
function drip(dyn, sx, sy, len, t, seed) {
  const ph = (t * 1.3 + hash2(seed, 3)) % 1;
  const y = sy + Math.round(ph * ph * len);
  dyn.px(sx, y, [150, 170, 200], 180); dyn.px(sx, y - 1, [150, 170, 200], 90);
}

// ---------------------------------------------------------------------------------------------------------------
// t1 Tower Face: the canyon between the billboard and the tower, a 3-lantern chain up to the roof.

function dressT1(room) {
  const S = setup(room, 0.22, 0.5);
  const { play, front } = S;
  const TOWER = 464, ROOF = 80, TRUSS0 = 400, TRUSS1 = 424, BB_TOP = 416, BB_BOT = 1000, BASE = 1056, LBLOCK = 120, LROOF = 792;
  const r = rng(101);
  const lights = [];

  // background buildings in the canyon (not solid, darker): the neighbor on the left and the podium wall at the base
  bgFacade(play, 8, 150, 150, LROOF, 11, { lit: 0.06 });
  for (let x = 8; x < 150; x++) for (let j = 0; j < 6; j++) play.px(x, 150 - j, shade(hex('#1c1a20'), 1 - j * 0.1)); // parapet
  bgFacade(play, 150, 640, 260, BASE, 12, { lit: 0.04, base: hex('#221f25') });
  bgFacade(play, LBLOCK, 900, TRUSS0, BASE, 13, { lit: 0.03, base: hex('#24212a'), step: 34 });
  bgFacade(play, TRUSS1, 300, TOWER, BASE, 14, { lit: 0.08, base: hex('#1e1b21'), step: 24 }); // deep recess behind the slot
  // podium shop fronts at the base: shutters and a back door
  for (const [sx, sw] of [[140, 60], [220, 70], [310, 64]]) {
    play.rect(sx - 2, BASE - 52, sw + 4, 52, hex('#141216'));
    for (let y = BASE - 50; y < BASE; y++) for (let x = sx; x < sx + sw; x++) play.px(x, y, shade(hex('#3a3c44'), (y % 3 === 0 ? 0.6 : 0.85) * (0.85 + grime(x, y, 4) * 0.25)));
    play.rect(sx, BASE - 52, sw, 2, P.steelL);
    poster(play, sx + 8, BASE - 40, 10, 14, sx); poster(play, sx + sw - 20, BASE - 36, 9, 12, sx + 3);
    streak(play, sx + 4, BASE - 50, 30, 80, P.rust);
    graffiti(play, sx + 6, BASE - 22, sw - 14, sx);
    stickers(play, sx + 2, BASE - 48, sw - 4, 14, sx + 5, 5);
    hanziBoardT(play, sx + 4, BASE - 70, sw - 8, 14, sx, sx === 220 ? hex('#3a1416') : hex('#14302a'), hex('#8a7a6a'));
  }
  // one buzzing tube over the middle shop: the base's key light, raking down the shutters
  play.rect(232, BASE - 58, 44, 3, P.steelD); for (let i = 0; i < 40; i++) { play.px(234 + i, BASE - 55, hex('#d8e8e0')); play.aux(234 + i, BASE - 55, 0, 200); }
  lights.push({ x: 254, y: BASE - 52, radius: 120, ...rgb(LIGHT.cool, 0.8), haze: 0.5, cone: 0.5, dirX: 0, dirY: 1, flicker: 0.02 });
  // a sodium lamp on the scaffold across the canyon washes the left block's face
  play.rect(104, 472, 8, 3, P.steelD); play.rect(106, 475, 4, 2, P.amber); play.emit(106, 475, 4, 2, 255);
  lights.push({ x: 108, y: 478, radius: 150, ...rgb(LIGHT.warm, 0.6), haze: 0.6, cone: 0.6, dirX: -0.3, dirY: 1 });

  // hanging dead boards on the left wall, cables across the canyon (a sign forest feel), laundry high up
  for (const [y, sag] of [[120, 20], [236, 16], [380, 26], [520, 22], [690, 18]]) play.cable(8, y, TOWER, y + 12, sag, P.cable);
  for (const [x, y] of [[40, 260], [96, 470], [30, 610]]) {
    play.rect(x - 1, y - 1, 12, 40, hex('#101014'));
    for (let k = 0; k < 4; k++) hanzi((qx, qy) => play.px(qx, qy, hex('#4a3a40')), x + 2, y + 2 + k * 9, x + k);
    play.rect(x + 13, y + 6, 6, 2, P.steelD); play.rect(x + 13, y + 30, 6, 2, P.steelD);
  }
  laundry(play, 160, 330, 136, 7); laundry(play, 170, 290, 560, 9);
  roofTank(play, 40, 150, 20, 14); play.rect(118, 104, 1, 46, P.steelD); for (let j = 108; j < 150; j += 7) play.rect(115, j, 7, 1, P.steelD);
  for (let y = 126; y < 150; y++) for (let x = 64; x < 96; x++) play.px(x, y, shade(hex('#24212a'), 0.8 + hash2(x, y) * 0.15)); play.rect(62, 124, 36, 2, shade(P.lip, 0.6)); play.rect(70, 132, 8, 18, hex('#141216'));
  scaffold(play, 14, 110, 470, 600, 17);
  scaffold(play, 160, 250, 660, 790, 19, false);
  // a magenta Hangul blade on the left block: it glows (emissive) but casts no light of its own
  bladeSign(play, 130, 300, 12, 52, 23, hex('#ff86dc'), hex('#5a1448'));
  bladeSign(play, 132, 700, 12, 40, 29, hex('#9ae8ff'), hex('#123a4a'));
  for (const [y0, y1, sag] of [[180, 200, 10], [300, 330, 14], [450, 440, 12], [610, 640, 20], [760, 780, 9]]) play.cable(150, y0, TOWER, y1, sag, hex('#18161c'));
  for (const [x, y] of [[230, 196], [330, 338], [270, 458]]) { play.line(x, y, x, y + 6, P.cable); play.rect(x - 2, y + 6, 5, 3, hex('#2a2428')); } // shoes and junk hung on the lines

  // the billboard: a big faded ad on a steel frame, hung off the truss (background), lamp arms on top
  const BBX0 = 236, BBX1 = TRUSS0 - 2, BBY0 = BB_TOP + 14, BBY1 = BB_TOP + 132;
  play.rect(BBX0 - 4, BBY0 - 4, BBX1 - BBX0 + 8, BBY1 - BBY0 + 8, hex('#141218'));
  for (let y = BBY0; y < BBY1; y++) for (let x = BBX0; x < BBX1; x++) {
    const u = (x - BBX0) / (BBX1 - BBX0), v = (y - BBY0) / (BBY1 - BBY0);
    let c = mix(hex('#1c3a40'), hex('#10222a'), v); // teal ground
    const bx = Math.abs(u - 0.28), by = v - 0.18; // a tall soda bottle
    const bottle = (by > 0 && by < 0.68 && bx < (by < 0.18 ? 0.03 + by * 0.25 : 0.075));
    if (bottle) c = mix(hex('#c8c0a8'), hex('#7a7462'), u * 2);
    if (bottle && v > 0.5 && v < 0.62) c = hex('#b03030');
    if (u > 0.5 && u < 0.94 && v > 0.12 && v < 0.88) c = mix(hex('#7a2228'), hex('#4a1418'), v); // red text slab
    if ((x - BBX0) % 30 === 0) c = shade(c, 0.7); // paper seams
    if (grime(x * 2, y, 31) > 0.8) c = shade(c, 0.7); // weathered patches
    play.px(x, y, shade(c, 0.85 + hash2(x, y) * 0.15));
  }
  for (let k = 0; k < 3; k++) hanzi((qx, qy) => { play.px(BBX0 + 96 + (qx) * 2, BBY0 + 20 + k * 30 + qy * 2, hex('#e8d8c0')); play.px(BBX0 + 97 + qx * 2, BBY0 + 20 + k * 30 + qy * 2, hex('#e8d8c0')); play.px(BBX0 + 96 + qx * 2, BBY0 + 21 + k * 30 + qy * 2, hex('#c8b8a0')); }, 0, 0, 40 + k);
  scribble(play, BBX0 + 12, BBY1 - 14, 70, 3, hex('#c8b8a0'), 5, 160, 3);
  for (const lx of [BBX0 + 30, BBX0 + 90]) { // lamp arms over the board
    play.rect(lx, BBY0 - 12, 1, 10, P.steelD); play.rect(lx - 3, BBY0 - 13, 8, 2, P.steel);
    play.px(lx - 1, BBY0 - 11, P.warm); play.px(lx + 1, BBY0 - 11, P.warm); play.emit(lx - 1, BBY0 - 11, 3, 1, 255);
  }
  for (let x = BBX0; x < BBX1; x += 24) { play.line(x, BBY1 + 4, x + 12, BBY1 + 30, P.steelD); }
  lights.push({ x: BBX0 + 60, y: BBY0 - 10, radius: 150, ...rgb(LIGHT.warm, 0.7), haze: 0.6, cone: 0.35, dirX: 0, dirY: 1 });

  // solids: concrete everywhere, then the tower cladding, the left block, the truss
  concreteSolids(room, S);
  const skipWin = (wx, wy) => (wx < TOWER + 56 && wy > 100 && wy < 700);
  const wins = towerFacade(play, TOWER, ROOF, room.w - 8, room.h, 7, skipWin);
  void wins; // lit windows glow (emissive) but cast no light: the tower face stays dark
  // the wall Kit climbs: a clean pilaster with a lit edge and a drain pipe
  for (let y = ROOF; y < room.h; y++) for (let i = 0; i < 6; i++) play.px(TOWER + i, y, shade(P.band, (i === 0 ? 1.5 : 0.95) * (0.85 + grime(TOWER + i, y, 3) * 0.3)));
  drainPipe(play, TOWER + 8, ROOF + 4, room.h - 2, hex('#3a3c40'));
  towerFacade(play, 0, LROOF, LBLOCK, room.h, 21);
  for (let y = 0; y < LROOF; y++) for (let x = 0; x < 8; x++) play.px(x, y, shade(hex('#201d22'), 0.7 + grime(x, y, 2) * 0.3));
  // truss: two rails, X bracing, rivets
  for (let y = BB_TOP; y < BB_BOT; y++) for (let x = TRUSS0; x < TRUSS1; x++) {
    const i = x - TRUSS0, j = (y - BB_TOP) % 24;
    let c = null;
    if (i < 3 || i > 20) c = shade(P.steel, i === 0 || i === 21 ? 1.4 : 0.9);
    else if (Math.abs(i - 3 - j * 17 / 24) < 1.2 || Math.abs(i - 20 + j * 17 / 24) < 1.2) c = shade(P.steel, 0.8);
    else if (j === 0) c = shade(P.steel, 1.1);
    else c = shade(hex('#0e0d12'), 1);
    if ((i === 1 || i === 22) && j % 6 === 3) c = P.steelL;
    play.px(x, y, c);
  }
  play.wet(TRUSS0, BB_TOP, TRUSS1 - TRUSS0, room.h - BB_TOP, 30);
  // catwalk plate on top of the truss with a railing (the lookout's perch)
  play.rect(TRUSS0 - 2, BB_TOP - 12, 1, 12, P.steel); play.rect(TRUSS1 + 1, BB_TOP - 12, 1, 12, P.steel); play.rect(TRUSS0 - 2, BB_TOP - 12, TRUSS1 - TRUSS0 + 4, 1, P.steelL);
  // base deck under the truss: the walkway stays clear (rows 125-131)

  edges(room, S, { skip: (x, y) => y === 0 });
  floorClutter(play, LBLOCK + 4, TRUSS0 - 6, BASE, 3, { avoid: (x) => x > 255 && x < 352 });
  floorClutter(play, 4, LBLOCK - 4, LROOF, 5, { kinds: ['bags', 'box', 'gap', 'gap'] });
  // a lighter roof parapet on the tower so the landing reads
  for (let x = TOWER; x < room.w - 8; x++) { play.px(x, ROOF - 1, shade(P.lip, 0.6)); }

  // tower roof: water tank, condensers, antenna, the stair hut with the way in (exit 2)
  roofTank(play, 560, ROOF, 26, 18);
  for (let k = 0; k < 3; k++) acBox(play, 600 + k * 18, ROOF - 14, 40 + k, false);
  play.rect(656, ROOF - 62, 1, 62, P.steelD); for (let j = ROOF - 60; j < ROOF; j += 6) play.rect(653, j, 7, 1, P.steelD); play.set(656, ROOF - 63, P.red); play.emit(656, ROOF - 63, 1, 1, 255);
  for (let y = 28; y < ROOF; y++) for (let x = 676; x < room.w; x++) play.px(x, y, shade(hex('#2c2628'), 0.8 + grime(x, y, 9) * 0.3));
  play.rect(674, 26, room.w - 674, 3, shade(P.lip, 0.9));
  for (let y = 44; y < ROOF; y++) for (let x = 690; x < 712; x++) { play.px(x, y, mix(hex('#3a5a40'), hex('#18221a'), (y - 44) / 40)); play.aux(x, y, 0, 40); }
  exitSign(play, 690, 32);
  lights.push({ x: 704, y: 50, radius: 70, ...rgb(LIGHT.green, 0.8), haze: 0.5 });
  // S1 (softened for a first run): moved off the far side of the roof to an outrigger arm the tower holds out over
  // the canyon, so it is in reach from the second lantern
  const g1 = room.grapplePoints.reduce((a, g) => (g.y < a.y ? g : a));
  g1.x = 392; g1.y = 60;
  const BEAM = g1.y - 20;
  play.rect(g1.x - 8, BEAM, TOWER + 14 - (g1.x - 8), 3, P.steel); play.rect(g1.x - 8, BEAM, TOWER + 14 - (g1.x - 8), 1, P.steelL);
  for (let x = g1.x - 8; x < TOWER + 6; x++) play.aux(x, BEAM, 0, 70); // wet top edge catches the sign's glow
  for (let x = g1.x - 6; x < TOWER + 12; x += 8) play.line(x, BEAM + 3, x + 4, BEAM + 7, P.steelD); // lattice under the arm
  play.rect(g1.x - 8, BEAM + 7, TOWER + 14 - (g1.x - 8), 1, P.steelD);
  play.rect(TOWER + 10, BEAM - 6, 3, ROOF - BEAM + 6, P.steelD); play.rect(TOWER + 10, BEAM - 6, 1, ROOF - BEAM + 6, P.steel); // post on the roof
  play.line(TOWER + 10, BEAM - 6, g1.x + 20, BEAM, P.cable); // stay cable
  play.line(g1.x - 4, BEAM + 3, g1.x - 4, g1.y - 16, P.steelD); play.line(g1.x + 4, BEAM + 3, g1.x + 4, g1.y - 16, P.steelD); // hangers
  const signs = room.grapplePoints.slice().sort((a, b) => a.y - b.y);
  // the lantern spots (main.js hangs a magenta lantern at each): plain wire and bracket work, no light of their own
  signs.forEach((g, i) => {
    if (i === 1) { play.rect(g.x - 2, g.y - 18, TOWER - g.x + 2, 2, P.steelD); play.rect(g.x - 2, g.y - 18, TOWER - g.x + 2, 1, P.steel); play.line(g.x + 10, g.y - 16, TOWER, g.y - 40, P.steelD); play.rect(g.x - 1, g.y - 17, 3, 2, P.steelL); }
    if (i === 2) { play.line(g.x, g.y - 16, g.x - 30, g.y - 60, P.cable); play.line(g.x, g.y - 16, g.x + 40, g.y - 70, P.cable); play.rect(g.x - 1, g.y - 17, 3, 2, P.steelD); }
  });

  // the huge red Triad sign on the facade, and the dead sign whose tube hangs into the slot (the live hazard)
  const big = bigSign(play, TOWER + 12, 130, 8, 3);
  lights.push({ x: TOWER + 24, y: 220, radius: 190, ...rgb(LIGHT.red, 0.9), haze: 0.8 });
  lights.push({ x: TOWER + 24, y: 380, radius: 170, ...rgb(LIGHT.red, 0.8), haze: 0.7, flicker: 0.04 });
  const dead = { x: TOWER + 12, y: 540 };
  play.rect(dead.x - 3, dead.y - 3, 30, 110, hex('#121014'));
  for (let j = 0; j < 104; j++) for (let i = 0; i < 24; i++) play.px(dead.x + i, dead.y + j, shade(hex('#2a1418'), 0.7 + bayer(i, j) * 0.3));
  for (let k = 0; k < 4; k++) hanzi((qx, qy) => { play.px(dead.x + 3 + qx * 2, dead.y + 6 + k * 24 + qy * 2, hex('#5a2a2e')); }, 0, 0, 11 + k);
  play.line(dead.x - 3, dead.y + 30, TOWER - 6, dead.y + 26, hex('#6a3a3e'));
  lights.push({ x: TOWER - 4, y: 596, radius: 70, ...rgb(LIGHT.red, 0.9), haze: 1.0, flicker: 0.12 });

  // left block roof (gangway landing): railing stub, water tank, lamp at the checkpoint
  for (let x = 0; x < 30; x++) { play.px(x, LROOF - 12, P.steelL); if (x % 3 === 0) play.rect(x, LROOF - 11, 1, 11, P.steel); }
  roofTank(play, 82, LROOF, 22, 16);
  // base roof: condenser bank and pipes along the podium wall, clear floor for the run
  for (let k = 0; k < 4; k++) acBox(play, 272 + k * 18, BASE - 14, 70 + k, k !== 1);
  pipeRun(play, LBLOCK, TRUSS0, BASE - 60, hex('#36383e'), 4);
  for (const g of room.checkpoints.slice(1)) lights.push(...streetLamp(play, g.x, g.y));
  // work lamps clamped to the truss up the slot: they light the climb (and say "this side" past the live tube)
  for (const ly of [990, 870, 750, 630, 520]) { const on = ly === 990 || ly === 750 || ly === 520; cageLamp(play, 428, ly, on); if (on) lights.push({ x: 430, y: ly + 4, radius: 72, ...rgb(LIGHT.lamp, 0.75), haze: 0.5 }); }

  // front: cables and a hanging line across the top of the canyon, rain gutter drips
  front.cable(8, 40, TOWER, 60, 18, P.cable);
  front.cable(8, 860, 120, 846, 6, P.cable);

  const brokenChar = big.cells[5];
  const fan = { x: 607, y: ROOF - 9 };
  Object.assign(room, {
    far: cityFar(S.fw, S.fh, 41), mid: cityMid(S.mw, S.mh, 43), play, front, farP: S.farP, midP: S.midP,
    ambient: [0.145, 0.125, 0.16], sky: [0.012, 0.01, 0.016], indoor: false, rain: 1, lights: [],
  });
  room.hooks = hooksFor(room, {
    lights, hazardStyle: 'tube',
    drawDyn(api, dyn, cam, t) {
      // one character of the big sign dies and stutters back
      const off = Math.sin(t * 1.7) > 0.55 && hash2(Math.floor(t * 12), 5) > 0.3;
      if (off) for (const [x, y] of brokenChar) { const sx = x - cam.x, sy = y - cam.y; if (inView(sx, sy)) { dyn.px(sx, sy, [70, 26, 30]); dyn.aux(sx, sy, 0, 0); } }
      // spinning roof fan
      const sx = fan.x - cam.x, sy = fan.y - cam.y;
      if (inView(sx, sy)) { const a = t * 9; for (let k = 0; k < 3; k++) { const ang = a + k * 2.09; dyn.px(sx + Math.round(Math.cos(ang) * 2.5), sy + Math.round(Math.sin(ang) * 2.5), [70, 72, 80]); } }
      // drips off the billboard's bottom edge and the roof gutter
      for (let k = 0; k < 6; k++) drip(dyn, BBX0 + 10 + k * 27 - cam.x, BBY1 + 4 - cam.y, 60, t + k * 0.37, k);
      for (let k = 0; k < 4; k++) drip(dyn, TOWER + 2 - cam.x, ROOF + 2 + k * 3 - cam.y, 90, t * 0.8 + k * 0.5, k + 20);
    },
  });
  return room;
}

function rgb(c, k = 1) { return { r: c[0] * k, g: c[1] * k, b: c[2] * k }; }

function roofTank(L, x, base, w, h) {
  for (const lx of [x + 2, x + w - 3]) L.rect(lx, base - 8, 1, 8, P.steelD);
  L.line(x + 2, base - 1, x + w - 3, base - 8, P.steelD);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = i === 0 ? 1.3 : i === w - 1 ? 0.55 : 0.85 + hash2(x + i, j) * 0.12;
    L.px(x + i, base - 8 - h + j, shade(hex('#44424a'), k * ((j === 3 || j === h - 4) ? 0.7 : 1)));
  }
  L.rect(x + 1, base - 9 - h, w - 2, 1, shade(hex('#44424a'), 1.3)); L.rect(x + 4, base - 10 - h, w - 8, 1, shade(hex('#44424a'), 1.1));
  for (let j = base - 8 - h; j < base; j += 2) L.rect(x + w, j, 2, 1, P.steelD);
  streak(L, x + 4, base - 8, 10, 80, P.rust);
}

function streetLamp(L, x, floorY) {
  L.rect(x - 1, floorY - 34, 2, 34, C.pole); L.rect(x - 1, floorY - 36, 9, 2, shade(C.pole, 1.3));
  L.rect(x + 4, floorY - 35, 5, 2, hex('#1a1a1e'));
  L.set(x + 5, floorY - 33, P.warm); L.set(x + 6, floorY - 33, P.warm); L.emit(x + 5, floorY - 33, 2, 1, 255);
  return [{ x: x + 6, y: floorY - 32, radius: 80, ...rgb(LIGHT.warm, 0.9), haze: 0.6, cone: 0.45, dirX: 0, dirY: 1 }];
}

// ---------------------------------------------------------------------------------------------------------------

export function dress(room, id) {
  if (id === 't1') return dressT1(room);
  if (id === 't2') return dressT2(room);
  if (id === 't3') return dressT3(room);
  if (id === 't4') return dressT4(room);
  if (id === 't5') return dressT5(room);
  if (id === 't6') return dressT6(room);
  if (id === 't7') return dressT7(room);
  return room;
}

// ---------------------------------------------------------------------------------------------------------------
// t2 Tower Stairs: four guarded floors (lobby, corridor, office, the Triad floor), switching stairs, an empty lift
// shaft to wall-jump up, the machine room at the top.

function stairFlight(L, x0, y0, x1, y1) {
  // a steel stair flight in the background between two landings, with stringer and handrail
  const n = Math.max(2, Math.floor(Math.abs(y1 - y0) / 6));
  for (let k = 0; k < n; k++) {
    const t = k / n, x = Math.round(x0 + (x1 - x0) * t), y = Math.round(y0 + (y1 - y0) * t);
    L.rect(x - 3, y, 7, 1, shade(P.steelL, 0.8)); L.rect(x - 3, y + 1, 7, 1, P.steelD);
  }
  L.line(x0, y0 + 3, x1, y1 + 3, P.steelD); L.line(x0, y0 + 4, x1, y1 + 4, shade(P.steelD, 0.8));
  L.line(x0, y0 - 14, x1, y1 - 14, P.steel);
  for (let k = 0; k <= 4; k++) { const x = Math.round(x0 + (x1 - x0) * k / 4), y = Math.round(y0 + (y1 - y0) * k / 4); L.rect(x, y - 14, 1, 14, P.steelD); }
}

function dressT2(room) {
  const S = setup(room, 0.2, 0.45);
  const { play, front } = S;
  const lights = [];
  const FL = [ // ceiling, floor, x range of the open floor, theme
    { c: 32, f: 200, name: 'F4', wall: hex('#3a1a1c'), wain: hex('#2a1010'), lamp: 470 },
    { c: 216, f: 344, name: 'F3', wall: hex('#34323a'), wain: hex('#26242a'), lamp: 330 },
    { c: 360, f: 488, name: 'F2', wall: hex('#3a2a2e'), wain: hex('#221816'), lamp: 520 },
    { c: 504, f: 632, name: 'F1', wall: hex('#2c3432'), wain: hex('#1c2422'), lamp: 400 },
  ];
  for (const [i, F] of FL.entries()) {
    interiorWall(play, 8, 768, F.c, F.f, 200 + i, { wall: F.wall, wain: F.wain, wainH: i === 3 ? 40 : 28, panel: i === 0 ? 48 : 0 });
    windowCity(play, 30, F.c + 34, 52, Math.min(60, F.f - F.c - 80), 0.45);
    const lp = pendant(play, F.lamp, F.c + 54, F.c + 5, i === 0 ? hex('#5a1a1c') : hex('#1f4d38'));
    lights.push({ x: lp.x, y: lp.y, radius: 170, ...rgb(i === 0 ? LIGHT.warm : LIGHT.lamp, 0.95), haze: 0.6, cone: 0.25, dirX: 0, dirY: 1 });
  }
  // F4: the Triad floor. Red lacquer, a shrine, lanterns, gold-framed doors
  for (let x = 200; x < 760; x += 96) { for (let y = 36; y < 200; y++) for (let i = 0; i < 6; i++) play.px(x + i, y, shade(P.lacq, (i === 0 ? 1.3 : i === 5 ? 0.6 : 1) * (0.85 + hash2(x + i, y) * 0.15))); play.rect(x - 1, 172, 8, 2, P.gold); }
  shrineSmall(play, 600, 200); lights.push({ x: 622, y: 150, radius: 70, ...rgb(LIGHT.red, 0.8), haze: 0.5 });
  for (const lx of [260, 380, 700]) lantern(play, lx, 70, 36);
  door(play, 300, 156, 22, 44, 31, 41); door(play, 410, 156, 22, 44, 32, 42);
  for (let k = 0; k < 2; k++) poster(play, 520 + k * 14, 120, 10, 26, 60 + k);
  // F3: office floor. Filing cabinets, blinds, a notice board, a water cooler, desks in silhouette
  for (let k = 0; k < 4; k++) filing(play, 110 + k * 16, 344);
  for (const dx of [250, 420, 520]) desk(play, dx, 344, dx);
  noticeBoard(play, 300, 250); door(play, 600, 300, 22, 44, 33, 31);
  // F2: corridor. Numbered doors, a fire hose cabinet, a vending machine (dim, one glowing panel)
  for (const [k, dx] of [260, 360, 460, 600].entries()) door(play, dx, 444, 22, 44, 40 + k, 21 + k);
  hoseCabinet(play, 560, 420); vending(play, 680, 488); lights.push({ x: 692, y: 460, radius: 60, ...rgb(LIGHT.cool, 0.6), haze: 0.3 });
  // F1: lobby. Mailboxes, a guard desk with CCTV screens, terrazzo
  mailboxes(play, 250, 570); guardDesk(play, 520, 632); lights.push({ x: 540, y: 594, radius: 70, ...rgb(LIGHT.cool, 0.7), haze: 0.3 });
  // Dec 3 detail: every floor gets its own small things
  // F4: banners, scrolls, frames, a clock, tea table, vases, shoe rack and umbrellas at the doors, liquor crates
  banner(play, 226, 52, 14, 64, 71); banner(play, 708, 52, 14, 64, 75);
  hangScroll(play, 344, 64, 81); hangScroll(play, 446, 64, 84);
  for (let k = 0; k < 3; k++) photoFrame(play, 512 + k * 18, 70, 12, 14);
  wallClock(play, 560, 50);
  teaTable(play, 508, 200); vase(play, 376, 200); vase(play, 660, 200, 12);
  umbrellaStand(play, 326, 200); shoeRack(play, 436, 200, 3);
  for (let k = 0; k < 2; k++) slatCrate(play, 724 + k * 2, 200 - 10 - k * 10, 16, 10, 91 + k);
  // F3: the office. Whiteboard, clock, calendar, fan, cooler, copier, archive boxes, a plant
  whiteboard(play, 182, 238, 48, 28, 5); wallClock(play, 386, 240); wallFan(play, 486, 256); poster(play, 400, 258, 12, 16, 77);
  waterCooler(play, 196, 344); copier(play, 618, 344);
  for (let k = 0; k < 3; k++) cardboard(play, 470 + (k % 2) * 4, 344 - 9 - k * 8, 16, 8, 50 + k);
  plant(play, 580, 344, 5, 1.4);
  stickers(play, 600, 290, 22, 10, 9, 3);
  // F2: the corridor. Shoe racks, bags, stickers on every door, a bike, meters, a mop bucket, a tag
  for (const dx of [260, 360, 460]) { shoeRack(play, dx + 26, 488, dx); stickers(play, dx - 2, 452, 26, 30, dx + 1, 5); }
  bikeAt(play, 494, 488); mopBucket(play, 634, 488); meterBox(play, 300, 392, 3); meterBox(play, 520, 392, 2);
  graffiti(play, 410, 470, 34, 6); graffiti(play, 196, 462, 26, 8, K.tagB);
  // F1: the lobby. Notices and stickers, plants, a bike, bins, a wet-floor sign
  stickers(play, 150, 540, 60, 40, 31, 10); stickers(play, 340, 560, 40, 24, 33, 6);
  plant(play, 340, 632, 8, 1.6); plant(play, 600, 632, 9, 1.3); bikeAt(play, 650, 632, hex('#5a2a2a')); wetFloorSign(play, 450, 632);
  for (let k = 0; k < 2; k++) { const bx = 700 + k * 15; const Q = prop(play); Q.rect(bx, 632 - 18, 12, 18, hex('#24403a')); Q.rect(bx, 632 - 18, 12, 2, hex('#3a5a50')); }
  // (no EXIT signs on the floors: the only EXIT in the stairwell is the real one in the machine room)
  // stair flights behind the landings
  stairFlight(play, 40, 632, 60, 592); stairFlight(play, 110, 592, 150, 552); stairFlight(play, 150, 552, 110, 512); stairFlight(play, 110, 512, 140, 488);
  stairFlight(play, 650, 488, 690, 448); stairFlight(play, 740, 448, 700, 408); stairFlight(play, 690, 408, 660, 376); stairFlight(play, 660, 376, 640, 344);
  stairFlight(play, 40, 344, 60, 304); stairFlight(play, 110, 304, 150, 264); stairFlight(play, 150, 264, 110, 224); stairFlight(play, 110, 224, 140, 200);

  // lift shaft: dark, guide rails, cables, floor numbers by each opening; machine room at the top
  for (let y = 32; y < 632; y++) for (let x = 784; x < 832; x++) play.px(x, y, shade(hex('#1a191e'), 0.7 + grime(x, y, 77) * 0.35 + ((y % 48) < 2 ? 0.2 : 0)));
  for (const rx of [788, 824]) for (let y = 32; y < 632; y++) { play.px(rx, y, P.steel); play.px(rx + 1, y, P.steelD); if (y % 40 === 0) play.rect(rx - 1, y, 4, 2, P.steelL); }
  for (const cx of [802, 806, 814]) play.line(cx, 32, cx, 620, hex('#24242a'));
  for (const [k, F] of FL.entries()) { const n = 4 - k; scribble(play, 796, F.f - 40, 10, 1, shade(P.ivory, 0.6), n, 180); hanzi((qx, qy) => play.px(qx, qy, shade(P.ivory, 0.5)), 800, F.f - 30, n); }
  for (let y = 160; y < 200; y++) for (let x = 769; x < 783; x++) play.px(x, y, shade(hex('#141318'), 0.8 + hash2(x, y) * 0.2)); // open hoistway doors: dark
  for (let y = 160; y < 200; y++) { play.px(768, y, P.steelL); play.px(783, y, P.steelD); } // hoistway door frame at F4
  play.rect(768, 158, 16, 2, P.steelL);
  beacon(play, 808, 40); lights.push({ x: 808, y: 40, radius: 120, ...rgb(LIGHT.red, 0.7), haze: 0.7, flicker: 0.03 });
  interiorWall(play, 832, 952, 32, 104, 290, { wall: hex('#26242a'), wain: hex('#1a191e'), wainH: 10, pipes: false });
  liftMotor(play, 870, 64);
  const ex = exitSign(play, 922, 40); lights.push({ x: ex.x + 10, y: ex.y + 30, radius: 80, ...rgb(LIGHT.green, 0.9), haze: 0.5 });

  concreteSolids(room, S, hex('#29272c'));
  edges(room, S, { lip: hex('#8a7a70'), wet: 70, skip: (x, y) => y < 4 && y === 0, nosing: hex('#d8b050'), nosingGlow: 150 });
  floorClutter(play, 560, 760, 200, 41, { kinds: ['bottles', 'gap', 'box'], lip: hex('#8a7a70') });
  floorClutter(play, 280, 600, 344, 43, { kinds: ['box', 'gap', 'gap', 'bags'], avoid: (x) => (x > 412 && x < 470) || (x > 512 && x < 566), lip: hex('#8a7a70') });
  floorClutter(play, 190, 640, 488, 45, { avoid: (x) => [260, 360, 460, 600].some((d) => x > d - 6 && x < d + 46) || (x > 490 && x < 524), lip: hex('#8a7a70') });
  floorClutter(play, 70, 500, 632, 47, { kinds: ['bags', 'box', 'gap', 'gap', 'bucket'], avoid: (x) => (x > 240 && x < 330) || (x > 330 && x < 360) || (x > 440 && x < 462), lip: hex('#8a7a70') });
  for (const g of room.checkpoints.slice(1)) { cageLamp(play, g.x, g.y - 34, true); lights.push({ x: g.x, y: g.y - 30, radius: 60, ...rgb(LIGHT.warm, 0.6), haze: 0.3 }); }
  // front: a hanging cable bundle under each slab
  for (const F of FL) front.cable(10, F.c + 2, 760, F.c + 3, 4, P.cable);

  Object.assign(room, {
    far: cityFar(S.fw, S.fh, 51), mid: cityMid(S.mw, S.mh, 53), play, front, farP: S.farP, midP: S.midP,
    ambient: [0.16, 0.145, 0.175], sky: [0.01, 0.01, 0.014], indoor: true, lights: [],
  });
  room.hooks = hooksFor(room, {
    lights,
    drawDyn(api, dyn, cam, t) {
      // CCTV screens flicker, the vending panel hums, a drip in the shaft
      for (let k = 0; k < 3; k++) {
        const sx = 524 + k * 10 - cam.x, sy = 604 - cam.y;
        if (!inView(sx, sy)) continue;
        const ph = hash2(k, Math.floor(t * 3));
        for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) { const v = 60 + ph * 80 + (j === Math.floor(t * 8 + k) % 5 ? 60 : 0); dyn.px(sx + i, sy + j, [v * 0.6, v, v * 0.8]); dyn.aux(sx + i, sy + j, 0, 140); }
      }
      for (let k = 0; k < 3; k++) drip(dyn, 796 + k * 13 - cam.x, 100 + k * 90 - cam.y, 160, t * 0.7 + k * 0.4, k + 9);
    },
  });
  return room;
}


// t2 furniture: small readable things for the floors.
function bikeAt(L, x, floorY, col = hex('#2e3e52')) {
  const Q = prop(L), fr = hex('#141418');
  const wheel = (cx) => { for (let k = 0; k < 28; k++) { const a = (k / 28) * Math.PI * 2; Q.px(Math.round(cx + Math.cos(a) * 5), Math.round(floorY - 6 + Math.sin(a) * 5), fr); } Q.px(cx, floorY - 6, hex('#5a5a60')); };
  wheel(x + 5); wheel(x + 21);
  Q.line(x + 5, floorY - 6, x + 11, floorY - 6, col); Q.line(x + 11, floorY - 6, x + 9, floorY - 13, col); Q.line(x + 9, floorY - 13, x + 18, floorY - 13, col);
  Q.line(x + 11, floorY - 6, x + 18, floorY - 13, col); Q.line(x + 18, floorY - 13, x + 21, floorY - 6, col);
  Q.rect(x + 7, floorY - 15, 4, 1, hex('#1e1e24')); Q.line(x + 18, floorY - 13, x + 18, floorY - 16, col); Q.rect(x + 16, floorY - 17, 5, 1, fr);
}
function shoeRack(L, x, floorY, seed) {
  const Q = prop(L), r = rng(seed);
  Q.rect(x, floorY - 14, 18, 1, hex('#4a4a52')); Q.rect(x, floorY - 7, 18, 1, hex('#4a4a52')); Q.rect(x, floorY - 14, 1, 14, hex('#2a2a30')); Q.rect(x + 17, floorY - 14, 1, 14, hex('#2a2a30'));
  for (const sy of [floorY - 15, floorY - 8, floorY - 1]) for (let k = 0; k < 3; k++) if (r() < 0.75) { const c = r.pick([hex('#d0c8b8'), hex('#2a2a30'), hex('#7a2a2a'), hex('#3a4a6a')]); Q.rect(x + 1 + k * 6, sy - 2, 5, 2, c); Q.px(x + 1 + k * 6, sy - 3, c); }
}
function umbrellaStand(L, x, floorY) {
  const Q = prop(L);
  Q.rect(x, floorY - 9, 7, 9, hex('#3a3a42')); Q.rect(x, floorY - 9, 7, 1, hex('#5a5a62'));
  for (const [dx, c] of [[1, hex('#6a1a20')], [3, hex('#1a2a4a')], [5, hex('#2a2a2a')]]) { Q.line(x + dx, floorY - 9, x + dx - 1 + (dx >> 1), floorY - 22, c); Q.px(x + dx - 1 + (dx >> 1), floorY - 23, hex('#8a8a80')); }
}
function wallClock(L, x, y) {
  for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const d = i * i + j * j; if (d <= 25) L.px(x + i, y + j, d > 17 ? hex('#2a2224') : hex('#a8a090')); }
  L.line(x, y, x, y - 3, K.ink); L.line(x, y, x + 2, y + 1, K.ink);
}
function whiteboard(L, x, y, w, h, seed) {
  L.rect(x - 1, y - 1, w + 2, h + 2, hex('#5a5c64')); L.rect(x, y, w, h, hex('#7a7c80'));
  scribble(L, x + 3, y + 3, w - 8, Math.floor((h - 6) / 3), hex('#2a3a7a'), seed, 220, 3);
  L.line(x + w - 20, y + h - 10, x + w - 8, y + h - 6, hex('#8a2a2a')); L.line(x + w - 8, y + h - 6, x + w - 12, y + h - 4, hex('#8a2a2a'));
  L.rect(x + 4, y + h + 1, w - 8, 1, hex('#3a3a42')); L.rect(x + 8, y + h, 4, 1, hex('#2a5a3a'));
}
function waterCooler(L, x, floorY) {
  const Q = prop(L);
  Q.rect(x, floorY - 22, 10, 22, hex('#8a8a86')); Q.rect(x, floorY - 22, 10, 1, hex('#aaa8a0')); Q.rect(x + 9, floorY - 22, 1, 22, hex('#5a5a58'));
  for (let j = 0; j < 12; j++) for (let i = 1; i < 9; i++) Q.px(x + i, floorY - 35 + j, shade(hex('#3a6a8a'), 0.7 + (i < 3 ? 0.3 : 0) + (j < 3 ? 0.1 : 0)));
  Q.rect(x + 2, floorY - 16, 2, 2, hex('#2a5aa0')); Q.rect(x + 6, floorY - 16, 2, 2, hex('#a02a2a'));
}
function wallFan(L, x, y) {
  for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const d = i * i + j * j; if (d <= 36 && (d > 28 || (i + j) % 3 === 0)) L.px(x + i, y + j, hex('#4a4c52')); }
  L.rect(x - 1, y - 1, 3, 3, hex('#6a6c72')); L.rect(x - 1, y + 6, 3, 6, hex('#2a2a30'));
}
function copier(L, x, floorY) {
  const Q = prop(L);
  Q.rect(x, floorY - 24, 26, 24, hex('#5a5a5c')); Q.rect(x, floorY - 24, 26, 2, hex('#7a7a78')); Q.rect(x + 2, floorY - 18, 22, 1, hex('#2a2a2c')); Q.rect(x + 2, floorY - 10, 22, 1, hex('#2a2a2c'));
  Q.rect(x + 18, floorY - 22, 4, 2, hex('#1a3a2a')); L.px(x + 21, floorY - 22, hex('#40ff80')); L.aux(x + 21, floorY - 22, 0, 200);
  Q.rect(x - 4, floorY - 20, 4, 1, hex('#d8d0c0'));
}
function wetFloorSign(L, x, floorY) {
  const Q = prop(L);
  Q.line(x, floorY, x + 4, floorY - 14, hex('#b09020')); Q.line(x + 8, floorY, x + 4, floorY - 14, hex('#b09020'));
  for (let j = 4; j < 13; j++) Q.rect(x + 1 + ((13 - j) >> 2), floorY - j, 7 - ((13 - j) >> 1), 1, hex('#a08018'));
  Q.px(x + 4, floorY - 9, K.ink); Q.px(x + 4, floorY - 7, K.ink);
}
function banner(L, x, y, w, h, seed) {
  L.rect(x - 2, y - 2, w + 4, 2, P.woodD);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) L.px(x + i, y + j, shade(P.lacq, 0.8 + hash2(x + i, y + j) * 0.12 + (i < 2 ? 0.15 : 0)));
  for (let k = 0; k < Math.floor((h - 6) / 10); k++) hanzi((qx, qy) => L.px(qx, qy, shade(P.gold, 0.85)), x + ((w - 7) >> 1), y + 4 + k * 10, seed + k);
  for (let i = 0; i < w; i += 2) L.px(x + i, y + h, shade(P.gold, 0.6));
}
function vase(L, x, floorY, h = 16) {
  const Q = prop(L);
  for (let j = 0; j < h; j++) { const t = j / h, half = Math.round(2 + Math.sin(t * Math.PI) * 4 - (j < 3 ? 0 : 0)); for (let i = -half; i <= half; i++) Q.px(x + i, floorY - h + j, shade(hex('#2a3a5a'), (i < -half + 2 ? 1.4 : 0.9) * ((j % 5 === 2) ? 1.2 : 1))); }
  Q.rect(x - 2, floorY - h - 1, 5, 1, hex('#3a4a6a'));
}
function teaTable(L, x, floorY) {
  const Q = prop(L);
  Q.rect(x, floorY - 12, 30, 2, P.lacqL); Q.rect(x + 2, floorY - 10, 2, 10, P.lacqD); Q.rect(x + 26, floorY - 10, 2, 10, P.lacqD);
  Q.rect(x + 8, floorY - 16, 6, 4, hex('#c8c0a8')); Q.px(x + 14, floorY - 15, hex('#c8c0a8')); Q.rect(x + 17, floorY - 14, 3, 2, hex('#c8c0a8')); Q.rect(x + 22, floorY - 14, 3, 2, hex('#c8c0a8'));
  for (const sx of [x - 8, x + 32]) { Q.rect(sx, floorY - 8, 6, 2, P.lacq); Q.rect(sx + 1, floorY - 6, 1, 6, P.lacqD); Q.rect(sx + 4, floorY - 6, 1, 6, P.lacqD); }
}
function photoFrame(L, x, y, w, h) {
  L.rect(x - 1, y - 1, w + 2, h + 2, P.gold); L.rect(x, y, w, h, hex('#2a2624'));
  for (let j = 2; j < h; j++) for (let i = 2; i < w - 2; i++) if (Math.hypot(i - w / 2, j - h * 0.45) < w * 0.28) L.px(x + i, y + j, hex('#5a4a40'));
}
function mopBucket(L, x, floorY) {
  const Q = prop(L);
  Q.rect(x, floorY - 8, 12, 8, hex('#a08018')); Q.rect(x, floorY - 8, 12, 1, hex('#c0a030')); Q.rect(x + 1, floorY - 2, 2, 2, K.ink); Q.rect(x + 9, floorY - 2, 2, 2, K.ink);
  Q.line(x + 6, floorY - 8, x + 10, floorY - 34, hex('#6a5a40')); for (let k = -2; k <= 2; k++) Q.line(x + 6 + k, floorY - 8, x + 6 + k * 2, floorY - 3, hex('#8a8478'));
}

function shrineSmall(L, x, floor) {
  L.noisy(x, floor - 26, 44, 26, P.lacqD, 0.15, 5); L.rect(x - 2, floor - 28, 48, 2, P.lacqL);
  const hx = x + 8, hy = floor - 64;
  L.rect(hx - 4, hy - 4, 36, 4, P.lacqL); L.noisy(hx, hy, 28, 30, P.lacqD, 0.15, 6); L.rect(hx + 4, hy + 4, 20, 22, hex('#160808'));
  for (let j = 0; j < 6; j++) for (let i = -3; i <= 3; i++) if (i * i + (j - 3) * (j - 3) <= 9) L.px(hx + 14 + i, hy + 8 + j, shade(P.gold, 0.6));
  L.rect(hx + 9, hy + 14, 11, 10, shade(P.gold, 0.5));
  for (const cx of [x + 6, x + 36]) { L.rect(cx, floor - 35, 2, 7, hex('#b02028')); L.px(cx, floor - 36, hex('#ff6040')); L.aux(cx, floor - 36, 0, 255); }
  for (let i = 0; i < 20; i++) L.aux(hx + 4 + i, hy + 4, 0, 120);
  for (const ox of [x + 18, x + 22, x + 26]) { L.rect(ox, floor - 31, 3, 3, hex('#c0601a')); }
}
function filing(L, x, floor) {
  L.noisy(x, floor - 34, 14, 34, hex('#3a3e44'), 0.1, x); L.rect(x, floor - 34, 14, 1, hex('#5a5e66'));
  for (let k = 0; k < 4; k++) { L.rect(x + 1, floor - 32 + k * 8, 12, 1, hex('#202228')); L.rect(x + 5, floor - 29 + k * 8, 4, 1, hex('#8a8a90')); }
}
function desk(L, x, floor, seed) {
  L.rect(x, floor - 16, 40, 2, P.woodL); L.rect(x + 2, floor - 14, 2, 14, P.woodD); L.rect(x + 36, floor - 14, 2, 14, P.woodD);
  L.rect(x + 26, floor - 14, 10, 12, P.woodD);
  L.rect(x + 8, floor - 28, 14, 10, hex('#202228')); L.rect(x + 9, floor - 27, 12, 8, hex('#141a20')); L.rect(x + 13, floor - 18, 4, 2, hex('#202228'));
  if (hash2(seed, 2) < 0.5) { L.rect(x + 9, floor - 27, 12, 8, hex('#1a3040')); L.emit(x + 9, floor - 27, 12, 8, 40); }
  scribble(L, x + 26, floor - 19, 10, 2, P.paper, seed, 200);
  // chair
  L.rect(x - 6, floor - 22, 2, 14, hex('#2a2a30')); L.rect(x - 6, floor - 10, 10, 2, hex('#2a2a30')); L.rect(x - 2, floor - 8, 1, 8, P.steelD);
}
function noticeBoard(L, x, y) {
  L.rect(x - 2, y - 2, 54, 34, P.woodD); L.noisy(x, y, 50, 30, hex('#4a3a2a'), 0.15, 3);
  const r = rng(x);
  for (let k = 0; k < 7; k++) { const w = r.int(8, 14), h = r.int(8, 12); poster(L, x + r.int(1, 50 - w), y + r.int(1, 30 - h), w, h, k + x); }
}
function hoseCabinet(L, x, y) {
  L.rect(x, y, 22, 28, hex('#6a1a1c')); L.rect(x, y, 22, 1, hex('#a03030')); L.rect(x + 2, y + 2, 18, 24, hex('#3a0c0e'));
  for (let a = 0; a < 20; a++) L.px(x + 11 + Math.round(Math.cos(a / 3.2) * 6), y + 13 + Math.round(Math.sin(a / 3.2) * 6), hex('#a08a40'));
  L.rect(x + 3, y - 8, 16, 6, hex('#6a1a1c')); scribble(L, x + 4, y - 6, 14, 1, P.ivory, 7, 200);
}
function vending(L, x, floor) {
  L.rect(x, floor - 52, 28, 52, hex('#2a3038')); L.rect(x, floor - 52, 28, 1, hex('#4a5058'));
  for (let j = 0; j < 30; j++) for (let i = 0; i < 16; i++) { const c = (i % 4 === 3 || j % 8 === 7) ? hex('#10141a') : [hex('#a03030'), hex('#3060a0'), hex('#c0a040'), hex('#40a060')][(i >> 2 + (j >> 3)) % 4]; L.px(x + 3 + i, floor - 48 + j, shade(c, 0.7)); L.aux(x + 3 + i, floor - 48 + j, 0, 30); }
  L.rect(x + 21, floor - 46, 4, 14, hex('#10141a')); L.rect(x + 3, floor - 12, 16, 6, hex('#0c0e12'));
}
function mailboxes(L, x, y) {
  for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) {
    const bx = x + i * 9, by = y + j * 9;
    L.rect(bx, by, 8, 8, hex('#4a4c52')); L.rect(bx, by, 8, 1, hex('#6a6c72')); L.rect(bx + 2, by + 3, 4, 1, hex('#1a1a1e'));
    if (hash2(i, j) < 0.3) L.rect(bx + 1, by + 1, 3, 2, P.paper);
  }
  L.rect(x - 2, y - 2, 76, 1, P.steelD);
}
function guardDesk(L, x, floor) {
  L.rect(x, floor - 22, 60, 22, hex('#2a2224')); L.rect(x, floor - 22, 60, 2, P.woodL);
  for (let k = 0; k < 3; k++) { L.rect(x + 2 + k * 10, floor - 30, 9, 8, hex('#101216')); L.rect(x + 3 + k * 10, floor - 29, 7, 5, hex('#1a2a22')); }
  L.rect(x + 40, floor - 26, 8, 4, P.paper); L.rect(x + 50, floor - 28, 3, 6, hex('#6a6a70'));
}
function liftMotor(L, x, y) {
  for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) { const d = Math.hypot(i, j); if (d < 12) L.px(x + i, y + j, shade(P.steel, d > 10 ? 1.3 : d < 3 ? 0.5 : 0.9 + ((Math.atan2(j, i) * 4) | 0) % 2 * 0.15)); }
  L.rect(x + 14, y - 8, 30, 20, hex('#2e3036')); L.rect(x + 14, y - 8, 30, 1, P.steelL);
  for (let k = 0; k < 4; k++) { L.px(x + 18 + k * 6, y - 3, k % 2 ? hex('#ff4040') : hex('#40ff80')); L.aux(x + 18 + k * 6, y - 3, 0, 255); }
  L.rect(x - 14, y + 12, 60, 3, P.steelD);
  for (const cx of [x - 8, x - 3]) L.line(cx, y, cx, y + 60, hex('#24242a'));
}

// ---------------------------------------------------------------------------------------------------------------
// t3 Jade Hall: the heist. Mahjong tables under green lamps, a lookout balcony under a jade dragon, the tall
// cabinet with the red envelope, the laundry-chute hatch.

function dressT3(room) {
  const S = setup(room, 0.2, 0.45);
  const { play, front } = S;
  const lights = [];
  const CEIL = 32, FLOOR = 248, BAL = 152, BX0 = 640, BX1 = 968, CAB0 = 1040, CAB1 = 1128, CABT = 96, HATCH0 = 1200, HATCH1 = 1264;
  // back wall: dark jade plaster with carved lattice panels between lacquered red columns, a dark wood wainscot
  for (let y = CEIL; y < FLOOR; y++) for (let x = 8; x < room.w - 8; x++) {
    const g = 0.78 + grime(x, y, 9) * 0.3;
    let c;
    if (y >= FLOOR - 46) {
      c = shade(P.woodD, g * (0.85 + hash2(x, y) * 0.15));
      if (x % 20 === 0) c = shade(P.woodD, 0.55);
      if (y === FLOOR - 46) c = shade(P.gold, 0.7);
      if (y === FLOOR - 45) c = shade(P.woodL, 0.9);
    } else {
      c = shade(hex('#1c2a26'), g * (0.88 + hash2(x, y) * 0.1));
      const bx = x % 160, by = y - CEIL;
      if (bx > 24 && bx < 136 && by > 16 && by < 150) { // lattice panel
        const lx = (bx - 24) % 12, ly = (by - 16) % 12;
        if (lx === 0 || ly === 0 || (lx === 6 && ly > 3 && ly < 9) || (ly === 6 && lx > 3 && lx < 9)) c = shade(hex('#2e4a40'), g * 1.05);
        if (bx === 25 || bx === 135 || by === 17 || by === 149) c = shade(P.gold, 0.55);
      }
    }
    play.px(x, y, c);
  }
  for (let x = 0; x < room.w; x += 160) for (let y = CEIL; y < FLOOR; y++) for (let i = 0; i < 12; i++) {
    const X = x + i; if (X < 8 || X >= room.w - 8) continue;
    play.px(X, y, shade(P.lacq, (i === 0 ? 1.4 : i === 11 ? 0.55 : 1) * (0.85 + hash2(X, y) * 0.15)));
    if (y === CEIL + 6 || y === FLOOR - 46) play.px(X, y, P.gold);
  }
  // the coffered ceiling between the slab and the cornice (y 16-32 is open air in the blockout)
  for (let y = 14; y < CEIL; y++) for (let x = 8; x < room.w - 8; x++) { let c = shade(hex('#1a1412'), 0.8 + hash2(x, y) * 0.15); if (x % 40 < 3) c = shade(P.lacqD, 1.1); if (y === CEIL - 1) c = shade(P.gold, 0.4); play.px(x, y, c); }
  // a couple of tall windows (rain and the city through them) inside the lattice bays
  windowCity(play, 196, 64, 48, 70, 0); windowCity(play, 356, 64, 48, 70, 0.3);
  // scrolls, a clock, lanterns, a coffered ceiling beam
  for (const sx of [70, 270, 430, 590]) hangScroll(play, sx, 70, sx);
  for (let x = 8; x < room.w - 8; x++) { play.px(x, CEIL, hex('#120e0c')); play.px(x, CEIL + 1, shade(P.lacq, 0.8)); play.px(x, CEIL + 2, shade(P.gold, 0.6)); }
  for (const lx of [100, 280, 440, 600, 1000, 1160]) lantern(play, lx, 60, CEIL + 3);
  // entry door at the left with its exit sign; the small shrine by it
  for (let y = 200; y < FLOOR; y++) for (let x = 8; x < 30; x++) play.px(x, y, shade(hex('#2a2224'), 0.8 + hash2(x, y) * 0.1));
  lights.push({ x: 24, y: 200, radius: 50, ...rgb(LIGHT.warm, 0.5), haze: 0.4 }); // door lamp, no EXIT sign behind the player
  shrineSmall(play, 100, FLOOR); lights.push({ x: 122, y: 200, radius: 80, ...rgb(LIGHT.red, 0.9), haze: 0.5 });
  // players behind the tables, then lamps over them (the three key lights of the floor)
  const tables = [[160, 224], [320, 384], [488, 544]];
  for (const [a, b] of tables) { seated(play, a + 14, FLOOR, a); seated(play, b - 14, FLOOR, b); }
  for (const [a, b] of tables) { const lp = pendant(play, (a + b) >> 1, 160, CEIL + 3); lights.push({ x: lp.x, y: lp.y, radius: 140, ...rgb(LIGHT.lamp, 1.0), haze: 0.6, cone: 0.3, dirX: 0, dirY: 1 }); }
  // aquarium on a stand: jade glow and fish
  const AQ = { x: 584, y: 190, w: 48, h: 30 };
  play.rect(AQ.x - 2, AQ.y - 3, AQ.w + 4, AQ.h + 5, hex('#141218'));
  for (let j = 0; j < AQ.h; j++) for (let i = 0; i < AQ.w; i++) { play.px(AQ.x + i, AQ.y + j, mix(hex('#2a8a74'), hex('#0e3a30'), j / AQ.h)); play.aux(AQ.x + i, AQ.y + j, 0, 70 - j); }
  for (let i = 0; i < AQ.w; i += 3) { play.px(AQ.x + i, AQ.y + AQ.h - 2, hex('#3a5a3a')); play.px(AQ.x + i + 1, AQ.y + AQ.h - 4 - (i % 5), hex('#2a6a3a')); }
  play.rect(AQ.x - 2, AQ.y + AQ.h + 2, AQ.w + 4, FLOOR - AQ.y - AQ.h - 2, P.woodD); play.rect(AQ.x - 2, AQ.y + AQ.h + 2, AQ.w + 4, 1, P.woodL);
  lights.push({ x: AQ.x + 24, y: AQ.y + 14, radius: 80, ...rgb(LIGHT.jade, 0.7), haze: 0.4 });
  // balcony: carved railing, fascia, support columns, a curtained doorway behind it
  for (let y = 90; y < BAL; y++) for (let x = 760; x < 820; x++) play.px(x, y, shade(hex('#4a1418'), 0.6 + ((x >> 2) % 2) * 0.15 + hash2(x, y) * 0.1));
  play.rect(756, 86, 68, 4, P.lacqL);
  for (let x = BX0; x < BX1; x++) { play.px(x, BAL - 12, P.lacqL); play.px(x, BAL - 11, P.lacq); if ((x - BX0) % 8 === 0) play.rect(x, BAL - 10, 2, 10, P.lacq); if ((x - BX0) % 8 === 4) play.px(x, BAL - 6, P.gold); }
  for (let x = BX0; x < BX1; x++) for (let j = 1; j < 10; j++) play.px(x, BAL + j, shade(j < 3 ? P.gold : P.lacqD, j < 3 ? 0.6 : 0.9 + hash2(x, j) * 0.1));
  for (const cx of [BX0 + 2, BX1 - 10]) for (let y = BAL + 10; y < FLOOR; y++) for (let i = 0; i < 8; i++) play.px(cx + i, y, shade(P.lacq, (i === 0 ? 1.3 : i === 7 ? 0.55 : 0.95) * (0.85 + hash2(cx + i, y) * 0.1)));
  // the jade dragon neon over the balcony; the two lantern spots sit on its path
  const sg = room.grapplePoints.slice().sort((a, b) => a.x - b.x);
  const path = [[650, 84], [690, 60], [sg[0].x, sg[0].y], [760, 88], [800, 74], [840, 50], [sg[1].x, sg[1].y], [916, 40]];
  const tubePx = [];
  for (let k = 0; k < path.length - 1; k++) {
    const [x0, y0] = path[k], [x1, y1] = path[k + 1], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let s2 = 0; s2 <= n; s2++) {
      const tt = s2 / n, xx = Math.round(x0 + (x1 - x0) * (tt * tt * (3 - 2 * tt)) * 0 + (x1 - x0) * tt), yy = Math.round(y0 + (y1 - y0) * (tt * tt * (3 - 2 * tt)));
      for (const d of [-1, 0, 1]) { play.px(xx, yy + d, d === 0 ? P.jadeTube : P.jade); play.aux(xx, yy + d, 0, d === 0 ? 255 : 180); }
      if (s2 % 6 === 0) { play.px(xx, yy - 3, P.jade); play.aux(xx, yy - 3, 0, 200); tubePx.push([xx, yy]); }
    }
  }
  // head: horns, jaw, whiskers
  const hx = 916, hy = 40;
  for (const [i, j] of [[0, 0], [4, -3], [8, -5], [10, -2], [8, 2], [4, 4], [12, 3], [16, 4], [6, -8], [2, -9]]) { play.rect(hx + i, hy + j, 2, 2, P.jadeTube); play.emit(hx + i, hy + j, 2, 2, 255); }
  play.line(hx + 14, hy + 4, hx + 26, hy + 12, P.jade); play.line(hx + 14, hy, hx + 28, hy - 6, P.jade);
  // the dragon hangs on rods from the ceiling; at the two lantern spots a plain wire drops from a ceiling eye
  for (const [x, y] of [[670, 72], [790, 82], [880, 46]]) play.line(x, CEIL + 3, x, y - 3, P.steelD);
  for (const g of sg) { play.line(g.x, CEIL + 3, g.x, g.y - 16, hex('#2a2830')); play.rect(g.x - 1, CEIL + 3, 3, 2, P.steelL); }
  lights.push({ x: 790, y: 64, radius: 170, ...rgb(LIGHT.jade, 0.65), haze: 0.8 }); // the dragon's glow (one light)
  // the hatch at the far end: open lid, chute rim, warning stripes, beacon above
  hazardStripes(play, HATCH0 - 6, FLOOR - 4, 4, 4); hazardStripes(play, HATCH1 + 2, FLOOR - 4, 4, 4);
  for (let y = FLOOR - 40; y < FLOOR; y++) for (let x = HATCH1 + 2; x < HATCH1 + 6; x++) play.px(x, y, shade(P.steel, 0.9));
  beacon(play, 1232, 120);
  // spotlight on the cabinet top
  lights.push({ x: (CAB0 + CAB1) >> 1, y: CEIL + 6, radius: 150, ...rgb(LIGHT.warm, 0.9), haze: 0.7, cone: 0.55, dirX: 0, dirY: 1 });
  play.rect(1080, CEIL + 2, 9, 4, P.steelD); play.rect(1082, CEIL + 6, 5, 2, P.warm); play.emit(1082, CEIL + 6, 5, 2, 255);

  // Dec 3 detail: grime, cracks and water stains on the jade plaster; under the balcony a dim bar; sideboards with
  // bottles and vases along the wainscot; frames, a clock, a gong; ceiling fans (spun in drawDyn)
  const r2 = rng(500);
  for (let k = 0; k < 22; k++) crack(play, r2.int(20, room.w - 20), r2.int(CEIL + 10, FLOOR - 70), r2.int(6, 18), 600 + k);
  for (let k = 0; k < 50; k++) { const sx = r2.int(10, room.w - 10), len = r2.int(10, 70); for (let j = 0; j < len; j++) if (r2() < 0.85) play.px(sx, CEIL + 4 + j, K.stain, 50 + Math.floor((1 - j / len) * 80)); }
  for (let x = 8; x < room.w - 8; x++) for (let j = 1; j < 6; j++) if (hash2(x, j + 31) < 0.4 - j * 0.06) play.px(x, FLOOR - j, K.stain, 120);
  // the bar under the balcony: a back shelf of bottles, a counter, stools
  for (let y = BAL + 14; y < FLOOR - 46; y++) for (let x = 664; x < 940; x++) play.px(x, y, shade(hex('#1a1210'), 0.8 + hash2(x, y) * 0.1));
  for (const sy of [BAL + 24, BAL + 38]) {
    play.rect(664, sy, 276, 2, P.woodL);
    for (let x = 668; x < 936; x += 4) { const v = hash2(x, sy); if (v < 0.2) continue; const bc = v < 0.45 ? hex('#3a6a4a') : v < 0.7 ? hex('#7a4a20') : v < 0.85 ? hex('#8a8a90') : hex('#6a1a22'); const bh = 6 + Math.floor(v * 5); play.rect(x, sy - bh, 2, bh, bc); play.px(x, sy - bh - 1, shade(bc, 1.3)); play.px(x, sy - bh + 2, shade(bc, 1.9)); play.aux(x, sy - bh + 2, 0, 50); }
  }
  // the counter sits back against the wall (half light, dark top) so it never reads as a ledge
  play.rect(676, FLOOR - 20, 252, 2, shade(P.lacqD, 1.3)); play.rect(676, FLOOR - 18, 252, 18, shade(P.lacqD, 0.8)); for (let x = 682; x < 924; x += 20) play.rect(x, FLOOR - 15, 14, 12, shade(P.lacqD, 1.1));
  for (let x = 690; x < 920; x += 34) { play.rect(x, FLOOR - 12, 8, 2, P.woodD); play.rect(x + 3, FLOOR - 10, 2, 10, P.steelD); }
  for (let k = 0; k < 4; k++) { play.rect(700 + k * 60, FLOOR - 23, 5, 3, hex('#8a8478')); play.px(702 + k * 60, FLOOR - 24, hex('#ffb070')); play.aux(702 + k * 60, FLOOR - 24, 0, 160); } // ashtrays with a lit stub
  // sideboards with bottles, vases and a bonsai along the left wall bays
  for (const [sx, sw] of [[40, 50], [244, 60], [404, 70]]) {
    const Q = prop(play); Q.rect(sx, FLOOR - 20, sw, 2, P.woodL); Q.rect(sx, FLOOR - 18, sw, 18, P.woodD); for (let x = sx + 3; x < sx + sw - 3; x += 12) { Q.rect(x, FLOOR - 15, 9, 12, shade(P.wood, 0.8)); Q.px(x + 4, FLOOR - 9, P.gold); }
    vase(play, sx + 8, FLOOR - 20, 12); for (let k = 0; k < 3; k++) { const bc = [hex('#6a1a22'), hex('#3a6a4a'), hex('#7a4a20')][k]; Q.rect(sx + sw - 18 + k * 4, FLOOR - 28, 2, 8, bc); Q.px(sx + sw - 18 + k * 4, FLOOR - 29, shade(bc, 1.3)); }
  }
  for (let k = 0; k < 3; k++) photoFrame(play, 1150 + k * 20, 140, 14, 16);
  wallClock(play, 1000, 120);
  { const gx = 1180, gy = 200; play.rect(gx - 14, gy - 26, 2, 26, P.woodD); play.rect(gx + 12, gy - 26, 2, 26, P.woodD); play.rect(gx - 16, gy - 28, 32, 3, P.lacqL); for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) { const d = i * i + j * j; if (d <= 81) play.px(gx + i, gy - 12 + j, shade(P.gold, d > 64 ? 0.5 : d < 9 ? 1.1 : 0.75 + hash2(i, j) * 0.1)); } }
  for (const fx of [560, 1000]) { play.rect(fx - 1, CEIL + 3, 2, 8, P.steelD); play.rect(fx - 3, CEIL + 11, 7, 3, hex('#2a2224')); }
  concreteSolids(room, S, hex('#241f20'));
  // floor: polished dark wood with reflections
  for (let y = FLOOR; y < room.h; y++) for (let x = 0; x < room.w; x++) {
    if (!S.solidPx(x, y)) continue;
    const d = y - FLOOR;
    let c;
    if (d < 8) { c = shade(P.wood, 0.75 + hash2(x >> 4, y >> 2) * 0.2); if ((x + ((y >> 2) % 2) * 16) % 32 === 0 || y % 4 === 3) c = shade(c, 0.6); }
    else if (d < 12) c = shade(P.woodD, 0.7);
    else {
      // under the floor: joists, a concrete slab with a service pipe, cables
      const jx = x % 40;
      c = shade(hex('#231e1e'), 0.7 + grime(x, y, 12) * 0.3);
      if (jx < 6 && d < 34) c = shade(P.woodD, jx === 0 ? 1.3 : 0.9);
      if (d === 34 || d === 35) c = shade(hex('#3a3434'), d === 34 ? 1.2 : 0.7);
      if (d > 50 && d < 56) c = shade(hex('#3a3c42'), d === 51 ? 1.3 : 0.8);
      if (d > 56) c = shade(c, Math.max(0.45, 1 - (d - 56) / 80));
    }
    play.px(x, y, c);
  }
  for (let x = 40; x < 1000; x++) for (let j = 1; j < 6; j++) { if (!S.solidPx(x, FLOOR + j)) continue; const c = j === 1 || j === 5 ? shade(P.gold, 0.45) : shade(P.lacq, 0.6 + hash2(x >> 1, j) * 0.1 + ((x >> 2) % 6 === 0 ? 0.15 : 0)); play.px(x, FLOOR + j, c); }
  play.wet(8, FLOOR, room.w - 16, 30, 120, FLOOR);
  for (const [a, b] of tables) mahjongBlock(play, a, b, 232, FLOOR); // art top = the solid tile top (was 8 px above it: enemies looked sunk in)
  cabinet(play, CAB0, CABT, CAB1, FLOOR);
  edges(room, S, { lip: hex('#8a7058'), wet: 110, skip: (x, y) => (y >= 28 && y <= 30 && x < 70) || (x >= 130 && x <= 140 && y > 12) });
  for (const [a, b] of tables) for (let x = a; x < b; x++) { play.px(x, 232, shade(P.felt, 1.9)); play.px(x, 233, shade(P.felt, 1.3)); }
  for (const [a, b] of tables) for (let y = 232; y < FLOOR; y++) { play.px(a, y, shade(P.woodL, 1.25)); play.px(b - 1, y, shade(P.woodD, 0.5)); } // lit corners: a solid block, not wall art (fun check)
  for (const [a, b] of tables) { play.aux(a, 232, 0, 90); play.aux(b - 1, 232, 0, 90); for (let x = a; x < b; x += 2) play.aux(x, 232, 0, 60); } // the felt lip glows faintly
  for (let x = CAB0 - 4; x < CAB1 + 4; x++) { play.px(x, CABT, hex('#b08a5a')); play.px(x, CABT + 1, P.goldD); }
  for (const g of room.checkpoints.slice(1)) { cageLamp(play, g.x, g.y - 40, true); lights.push({ x: g.x, y: g.y - 36, radius: 60, ...rgb(LIGHT.warm, 0.6), haze: 0.3 }); }
  // front: a lantern string across the top and the chair backs nearest us
  front.cable(8, 46, 640, 50, 10, P.cable);
  for (const [a, b] of tables) { chairBack(front, a - 18, FLOOR); chairBack(front, b + 6, FLOOR); }

  Object.assign(room, {
    far: cityFar(S.fw, S.fh, 61), mid: cityMid(S.mw, S.mh, 63), play, front, farP: S.farP, midP: S.midP,
    ambient: [0.11, 0.115, 0.125], sky: [0.01, 0.01, 0.014], indoor: true, lights: [],
  });
  const ENV = room.pickups.find((k) => k.kind === 'coins' && k.x >= CAB0 && k.x <= CAB1);
  const state = { alarm: false, t: 0 };
  room.hooks = hooksFor(room, {
    lights,
    special: (k) => (ENV && Math.abs(k.x - ENV.x) < 2 && Math.abs(k.y - ENV.y) < 2 ? 'envelope' : null),
    update(api, dt) {
      if (!state.alarm && ENV) {
        const k = api.game.pickups.find((q) => Math.abs(q.x - ENV.x) < 2 && Math.abs(q.y - ENV.y) < 2);
        if (k && k.taken) { state.alarm = true; api.say('ALARM! DROP DOWN THE HATCH', 3); }
      }
      if (state.alarm) state.t += dt;
    },
    dynLights(api) {
      if (!state.alarm) return [];
      const t = state.t;
      return [0, 1].map((k) => ({ x: 1232 - k * 520, y: 124, radius: 240, ...rgb(LIGHT.strobe, 0.9), haze: 1.0, cone: 0.7, dirX: Math.cos(t * 5 + k * 3), dirY: Math.abs(Math.sin(t * 5 + k * 3)) * 0.8 + 0.2 }));
    },
    drawDyn(api, dyn, cam, t) {
      // fish
      for (let k = 0; k < 4; k++) {
        const fx = AQ.x + 6 + ((t * (8 + k * 3) + k * 17) % (AQ.w - 12)), fy = AQ.y + 8 + k * 5 + Math.round(Math.sin(t * 2 + k));
        const sx = Math.round(fx - cam.x), sy = Math.round(fy - cam.y);
        if (inView(sx, sy)) { dyn.px(sx, sy, [230, 140, 60]); dyn.px(sx + 1, sy, [230, 140, 60]); dyn.px(sx - 1, sy, [160, 90, 40]); }
      }
      // incense smoke from the shrine, ash glowing on the seated players' cigarettes
      steam(dyn, 122 - cam.x, FLOOR - 40 - cam.y, t, 5, 3);
      // the beacon spins when the alarm is on
      if (state.alarm) {
        const on = Math.sin(state.t * 10) > 0;
        const sx = 1232 - cam.x, sy = 120 - cam.y;
        if (inView(sx, sy)) for (let j = -3; j <= 2; j++) for (let i = -3; i <= 3; i++) { dyn.px(sx + i, sy + j, on ? [255, 70, 60] : [120, 20, 20]); dyn.aux(sx + i, sy + j, 0, on ? 255 : 60); }
      }
      // ceiling fans: two blades sweeping
      for (const fx of [560, 1000]) { const sx = fx - cam.x, sy = CEIL + 13 - cam.y; if (!inView(sx, sy, 30)) continue; const a = t * 6; for (let k = 0; k < 2; k++) { const ca = Math.cos(a + k * Math.PI); for (let d = 3; d < 18; d++) dyn.px(sx + Math.round(ca * d), sy + (d > 10 ? 0 : 0), [42, 34, 36]); } }
      // dragon shimmer: a bright pulse runs along the body
      const n = tubePx.length, k0 = Math.floor((t * 12) % n);
      for (let d = 0; d < 3; d++) { const q = tubePx[(k0 + d) % n]; if (!q) continue; const sx = q[0] - cam.x, sy = q[1] - cam.y; dyn.px(sx, sy, [220, 255, 235]); dyn.aux(sx, sy, 0, 255); }
    },
  });
  return room;
}

function hangScroll(L, x, y, seed) {
  L.rect(x - 1, y - 2, 18, 2, P.woodD);
  for (let j = 0; j < 46; j++) for (let i = 0; i < 16; i++) L.px(x + i, y + j, shade(hex('#b8ac8c'), 0.55 + hash2(x + i, y + j) * 0.08));
  for (let k = 0; k < 4; k++) hanzi((qx, qy) => L.px(qx, qy, hex('#1a1614')), x + 4, y + 4 + k * 10, seed + k);
  L.rect(x - 1, y + 46, 18, 2, P.woodD);
}
function chairBack(F, x, floor) {
  const c = shade(P.lacq, 0.7);
  F.rect(x, floor - 30, 1, 30, c); F.rect(x + 12, floor - 30, 1, 30, c);
  F.rect(x, floor - 30, 13, 2, shade(c, 1.4)); F.rect(x + 3, floor - 26, 7, 10, shade(c, 0.8)); F.rect(x, floor - 13, 13, 2, shade(c, 1.2));
}
// The tall cabinet (solid): rosewood with a crown cornice, drawer grid with brass pulls, the safe door built in.
function cabinet(L, x0, top, x1, floor) {
  for (let y = top; y < floor; y++) for (let x = x0; x < x1; x++) {
    const i = x - x0, j = y - top;
    let c = shade(hex('#3a1e18'), 0.8 + hash2(x >> 1, y) * 0.15 + ((x + (y >> 3)) % 7 === 0 ? -0.1 : 0));
    if (i < 6 || i > x1 - x0 - 7) c = shade(hex('#4a2820'), i === 0 ? 1.4 : 0.9); // pilasters
    if (j < 8) c = shade(hex('#5a3022'), j === 2 ? 1.4 : 1); // cornice
    if (j > 8 && j < 70 && i >= 8 && i < x1 - x0 - 8) {
      const di = (i - 8) % 18, dj = (j - 10) % 15;
      if (di === 0 || dj === 0) c = shade(hex('#1e100c'), 1);
      else if (di === 9 && dj === 7) c = P.gold;
    }
    L.px(x, y, c);
  }
  // the safe door
  const sx = x0 + 16, sy = top + 78, sw = x1 - x0 - 32, sh = 52;
  L.noisy(sx, sy, sw, sh, P.steel, 0.1, 4); L.rect(sx, sy, sw, 1, P.steelL); L.rect(sx + sw - 1, sy, 1, sh, P.steelD);
  const dx = sx + (sw >> 1), dy = sy + 22;
  for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) { const d = i * i + j * j; if (d <= 49) L.px(dx + i, dy + j, d > 36 ? P.steelD : shade(P.steelL, 1.1 - d * 0.01)); }
  L.px(dx, dy - 5, hex('#e0e0d0')); L.rect(sx + 6, sy + 18, 3, 10, P.steelL);
  // gold dragon relief on the lower doors
  for (let k = 0; k < 18; k++) L.px(x0 + 20 + k * 2.6, floor - 24 + Math.round(Math.sin(k * 0.8) * 4), P.gold);
  L.rect(x0 + 10, floor - 6, x1 - x0 - 20, 2, P.goldD);
}

// ---------------------------------------------------------------------------------------------------------------
// t4 Chute Escape: the service core, lit only by red alarm strobes. Down and back and forth through four slabs.

function dressT4(room) {
  const S = setup(room, 0.2, 0.45);
  const { play, front } = S;
  const lights = [];
  const LV = [[8, 336], [352, 528], [544, 720], [736, 912], [928, 1056]]; // [ceiling, floor] of each level
  for (const [i, [c, f]] of LV.entries()) {
    interiorWall(play, 8, room.w - 8, c, f, 400 + i, { wall: hex('#3c3638'), wain: i % 2 ? hex('#4a2222') : hex('#363a3c'), wainH: 22, pipes: i > 0 });
    // block wall courses
    for (let y = c + 8; y < f - 22; y += 12) for (let x = 8; x < room.w - 8; x++) if (hash2(x >> 3, y) > 0.2) play.px(x, y, hex('#1e1c20'), 140);
    for (let y = c + 8; y < f - 22; y++) for (let x = 8 + ((((y - c) / 12) | 0) % 2) * 12; x < room.w - 8; x += 24) play.px(x, y, hex('#1e1c20'), 120);
  }
  // big vertical pipes and ducts through all levels
  for (const [x, col] of [[36, hex('#3a3c42')], [44, hex('#4a3a30')], [760, hex('#3a3c42')], [770, hex('#30343a')]]) vPipe(play, x, 8, room.h - 32, col, x % 2 ? 5 : 6);
  // the laundry chute coming in from the hall above: a steel duct whose mouth opens over the first slab
  for (let y = 8; y < 120; y++) for (let x = 72; x < 152; x++) {
    const edge = x < 76 || x >= 148;
    play.px(x, y, shade(P.steel, edge ? 1.2 : 0.35 + ((y >> 3) % 2) * 0.05));
  }
  for (let x = 68; x < 156; x++) { play.px(x, 120, P.steelL); play.px(x, 121, P.steelD); }
  for (let y = 8; y < 120; y += 16) play.rect(70, y, 84, 2, P.steelD);
  // sack pile under it (soft landing), carts and shelves of linen on the levels
  for (let k = 0; k < 7; k++) laundrySack(play, 30 + k * 13 + (k % 2) * 4, 336 - 14 - (k % 3) * 2, 14, 14, k + 3);
  for (let k = 0; k < 4; k++) laundrySack(play, 50 + k * 16, 336 - 24, 14, 12, k + 30);
  cart(play, 200, 336, 1); cart(play, 520, 528, 2); cart(play, 140, 912, 3); cart(play, 600, 720, 4);
  for (let k = 0; k < 4; k++) washer(play, 300 + k * 34, 912);
  for (let k = 0; k < 3; k++) washer(play, 420 + k * 34, 336);
  linenShelf(play, 500, 1056); linenShelf(play, 40, 720); boiler(play, 640, 528);
  for (const [x, y] of [[300, 400], [100, 780], [480, 980]]) meterBox(play, x, y, 3);
  // Dec 3 detail: level stencils, ducts, fuse panels, extinguishers, placards at the live wires, posters, tags,
  // linen cages, hanging (dead) work lamps
  for (const [i, [c, f]] of LV.entries()) {
    stencil(play, 'B' + (i + 1), i % 2 ? 690 : 190, c + 36, 6, hex('#a08a30'), 110);
    stencil(play, 'B' + (i + 1), i % 2 ? 60 : 600, f - 64, 3, hex('#8a8478'), 90);
    if (i > 0) duct(play, i % 2 ? 30 : 380, i % 2 ? 380 : 740, c + 22);
    stickers(play, i % 2 ? 560 : 170, f - 60, 40, 20, 300 + i, 6);
    graffiti(play, i % 2 ? 250 : 470, f - 40, 40, 310 + i);
    poster(play, i % 2 ? 470 : 260, f - 70, 12, 16, 320 + i); poster(play, i % 2 ? 486 : 276, f - 66, 10, 14, 330 + i);
    // one hanging work lamp per level: a weak sodium cone, the level's steady key light under the sweeping strobes
    const wl = [560, 600, 420, 560, 160][i];
    const wy = Math.max(c + 40, f - 110);
    cageLamp(play, wl, wy, true); play.line(wl, c + 5, wl, wy - 2, P.cable);
    lights.push({ x: wl, y: wy + 6, radius: 130, ...rgb(LIGHT.warm, 0.55), haze: 0.5, cone: 0.55, dirX: 0, dirY: 1, flicker: 0.015 });
  }
  fusePanel(play, 560, 400); fusePanel(play, 380, 780); fusePanel(play, 120, 590);
  extinguisher(play, 700, 336); extinguisher(play, 200, 528); extinguisher(play, 690, 912); extinguisher(play, 30, 1056);
  for (const [x, y] of [[312, 300], [456, 300], [394, 492], [496, 492], [232, 1020], [352, 1020]]) hazardPlacard(play, x, y);
  linenCage(play, 540, 720, 4); linenCage(play, 700, 528, 6); linenCage(play, 590, 1056, 8);
  // a lantern spot over every live wire run (gameplay data, kept): an overhead laundry conveyor rail whose carriage
  // drops a plain wire to the spot; main.js hangs the lantern on it. A checkpoint lamp past each.
  const plate = (gx, gy, rail, r0, r1, ceil) => {
    const g = { x: gx, y: gy, w: 18, h: 18 }; room.grapplePoints.push(g);
    for (const rx of [r0 + 12, (r0 + r1) >> 1, r1 - 12]) play.line(rx, ceil, rx, rail, P.steelD); // rods up to the slab above
    play.rect(r0, rail, r1 - r0, 4, P.steel); play.rect(r0, rail, r1 - r0, 1, P.steelL);
    for (let x = r0 + 6; x < r1 - 2; x += 10) play.px(x, rail + 2, P.steel);
    for (let x = r0 + 20; x < r1 - 20; x += 46) if (Math.abs(x - gx) > 20) { play.line(x, rail + 4, x, rail + 10, P.steelD); laundrySack(play, x - 6, rail + 10, 12, 12, x); } // sacks riding the rail
    play.rect(gx - 6, rail + 4, 13, 5, hex('#2a2628')); play.px(gx - 4, rail + 6, P.steelL); play.px(gx + 4, rail + 6, P.steelL); // carriage
    play.line(gx, rail + 9, gx, gy - 16, P.steelD);
  };
  plate(384, 210, 150, 220, 550, 8);      // slab 1 wires x 320-448
  plate(444, 412, 370, 330, 560, 352);    // slab 2 wires x 400-488 (heading west)
  plate(292, 966, 940, 200, 400, 928);    // street floor wires x 240-344
  room.checkpoints.push({ x: 600, y: 336 }, { x: 320, y: 528 }, { x: 440, y: 1056 });
  // the fallen shutter (solid): slats, rust, a bent bottom lip with warning paint; guide rails up to the ceiling
  for (const gx of [236, 330]) for (let y = 544; y < 712; y++) { play.px(gx, y, P.steelL); play.px(gx + 1, y, P.steelD); }
  // exit at the bottom: the street door is below the floor gap, cool light comes up through it
  lights.push({ x: 672, y: 1084, radius: 150, ...rgb(LIGHT.cool, 1.1), haze: 1.0 });
  for (let y = 1000; y < 1056; y++) for (let x = 636; x < 708; x++) { if (x < 640 || x >= 704) play.px(x, y, P.steelD); }
  for (let y = 1056; y < room.h; y++) for (let x = 640; x < 704; x++) { // the way out: wet steps down to the street door
    const st = (y - 1056) % 6 === 0;
    play.px(x, y, st ? hex('#6a7890') : mix(hex('#2a3448'), hex('#141a26'), (y - 1056) / 32));
    if (st) play.aux(x, y, 0, 60);
  }
  const ex = exitSign(play, 662, 984); lights.push({ x: ex.x, y: ex.y + 8, radius: 40, ...rgb(LIGHT.green, 0.5), haze: 0.4 });
  // red alarm beacons (animated in dynLights)
  const BEAC = [[560, 40], [700, 368], [90, 560], [700, 752], [300, 944]];
  for (const [x, y] of BEAC) beacon(play, x, y);

  concreteSolids(room, S, hex('#2a2729'));
  // fallen shutter over the solid block
  for (let y = 560; y < 712; y++) for (let x = 240; x < 328; x++) {
    const j = y - 560;
    let c = shade(hex('#4a4c54'), (j % 5 === 0 ? 0.55 : j % 5 === 1 ? 1.2 : 0.9) * (0.8 + grime(x, y, 6) * 0.3));
    if (grime(x * 2, y, 8) > 0.72) c = mix(c, P.rust, 0.6);
    play.px(x, y, c);
  }
  hazardStripes(play, 240, 704, 88, 8);
  edges(room, S, { lip: hex('#7a6e68'), wet: 80 });
  const hz = (x, y) => room.hazards.some((z) => Math.abs(z.y - y) < 16 && x > z.x - 20 && x < z.x + z.w + 12);
  floorClutter(play, 150, 640, 336, 61, { avoid: (x) => hz(x, 336) || (x > 196 && x < 236) || (x > 410 && x < 530), lip: hex('#7a6e68') });
  floorClutter(play, 170, 780, 528, 63, { avoid: (x) => hz(x, 528) || (x > 510 && x < 560) || (x > 630 && x < 740), lip: hex('#7a6e68') });
  floorClutter(play, 100, 640, 720, 65, { avoid: (x) => (x > 230 && x < 335) || (x > 530 && x < 640), lip: hex('#7a6e68') });
  floorClutter(play, 170, 780, 912, 67, { avoid: (x) => (x > 136 && x < 176) || (x > 296 && x < 440) || (x > 680 && x < 700), lip: hex('#7a6e68') });
  floorClutter(play, 60, 630, 1056, 69, { avoid: (x) => hz(x, 1056) || (x > 496 && x < 625), lip: hex('#7a6e68') });
  for (const g of room.checkpoints.slice(1)) { cageLamp(play, g.x, g.y - 40, true); lights.push({ x: g.x, y: g.y - 36, radius: 54, ...rgb(LIGHT.warm, 0.55), haze: 0.3 }); }
  // spark glow by each live wire run
  const runs = [];
  for (const z of room.hazards) { const last = runs[runs.length - 1]; if (last && last.y === z.y && last.x1 === z.x) last.x1 = z.x + z.w; else runs.push({ y: z.y, x0: z.x, x1: z.x + z.w }); }
  for (const rn of runs) lights.push({ x: (rn.x0 + rn.x1) >> 1, y: rn.y, radius: Math.max(70, (rn.x1 - rn.x0) * 0.7), ...rgb(LIGHT.red, 0.8), haze: 0.7, flicker: 0.1 });
  // front: hanging linen on overhead rails, high up out of the jump lines
  for (const [x0, x1, y] of [[180, 300, 380], [420, 560, 760], [200, 320, 950]]) { front.rect(x0, y - 6, x1 - x0, 1, P.steelD); for (let x = x0 + 4; x < x1 - 8; x += 14) for (let j = 0; j < 16; j++) for (let i = 0; i < 9; i++) front.px(x + i, y - 5 + j, shade(i < 2 ? P.canvas : P.canvasD, 0.8 + (j > 12 ? -0.2 : 0)), 230); }

  Object.assign(room, {
    far: cityFar(S.fw, S.fh, 71), mid: cityMid(S.mw, S.mh, 73), play, front, farP: S.farP, midP: S.midP,
    ambient: [0.145, 0.115, 0.125], sky: [0.01, 0.008, 0.01], indoor: true, lights: [],
  });
  room.hooks = hooksFor(room, {
    lights,
    dynLights(api) {
      const t = api.game.time;
      const out = [];
      BEAC.forEach(([x, y], k) => {
        const a = t * 4.5 + k * 1.3;
        out.push({ x, y, radius: 230, ...rgb(LIGHT.strobe, 0.95), haze: 1.1, cone: 0.72, dirX: Math.cos(a), dirY: Math.sin(a) });
      });
      return out;
    },
    drawDyn(api, dyn, cam, t) {
      for (const [k, [x, y]] of BEAC.entries()) {
        const sx = x - cam.x, sy = y - cam.y;
        if (!inView(sx, sy)) continue;
        const a = t * 4.5 + k * 1.3, hot = Math.cos(a) > 0;
        dyn.px(sx + Math.round(Math.cos(a) * 2), sy - 1, [255, 200, 190]); dyn.aux(sx + Math.round(Math.cos(a) * 2), sy - 1, 0, 255);
        if (hot) { dyn.px(sx + 1, sy - 2, [255, 120, 100]); dyn.aux(sx + 1, sy - 2, 0, 255); }
      }
      steam(dyn, 660 - cam.x, 470 - cam.y, t, 8, 8);
      steam(dyn, 48 - cam.x, 600 - cam.y, t + 0.5, 5, 4);
      for (let k = 0; k < 5; k++) drip(dyn, 100 + k * 150 - cam.x, 360 + (k % 2) * 380 - cam.y, 160, t * 0.9 + k * 0.33, k + 40);
      // the chute flap swings a little
      const fl = Math.round(Math.sin(t * 1.5) * 2);
      for (let i = 0; i < 70; i++) { const sx = 78 + i - cam.x, sy = 122 + Math.round(fl * (i / 70)) - cam.y; dyn.px(sx, sy, [70, 72, 80]); }
    },
  });
  return room;
}


// t4 service-core furniture.
// Big faded stencil text (scaled 3x5 font) with spray overspray and wear.
function stencil(L, text, x, y, sc, col, a = 150) {
  const S2 = { px: (px, py) => { for (let j = 0; j < sc; j++) for (let i = 0; i < sc; i++) { const X = x + px * sc + i, Y = y + py * sc + j; if (hash2(X, Y) > 0.18) L.px(X, Y, col, a * (0.75 + hash2(Y, X) * 0.25)); } } };
  drawText(S2, text, 0, 0, col);
}
function hazardPlacard(L, x, y) {
  for (let j = 0; j < 11; j++) for (let i = -j; i <= j; i++) L.px(x + i, y + j, j === 10 || Math.abs(i) === j ? K.ink : hex('#a08a20'));
  for (const [i, j] of [[1, 3], [0, 4], [0, 5], [-1, 6], [1, 6], [0, 7], [-1, 8]]) L.px(x + i, y + j, K.ink);
  scribble(L, x - 8, y + 13, 17, 2, hex('#8a8478'), x, 200);
}
function fusePanel(L, x, y) {
  L.rect(x, y, 26, 34, hex('#3a3c40')); L.rect(x, y, 26, 1, hex('#5a5c62')); L.rect(x + 25, y, 1, 34, hex('#1e1f24'));
  L.rect(x + 2, y + 3, 22, 28, hex('#24262a'));
  for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) { L.rect(x + 4 + i * 4, y + 5 + j * 6, 3, 4, hex('#5a5a5e')); L.px(x + 5 + i * 4, y + 6 + j * 6 + ((i + j) % 2), K.ink); }
  L.px(x + 22, y + 4, hex('#ff4030')); L.aux(x + 22, y + 4, 0, 200);
  conduitV(L, x + 12, y - 40, y); hazardPlacard(L, x + 13, y + 38);
}
function extinguisher(L, x, floorY) {
  L.rect(x - 2, floorY - 40, 9, 2, P.steelD);
  for (let j = 0; j < 14; j++) L.rect(x, floorY - 36 + j, 5, 1, shade(hex('#a02020'), j === 0 ? 1.3 : 0.9 + (j % 4 === 0 ? 0.1 : 0)));
  L.rect(x + 1, floorY - 38, 3, 2, hex('#2a2a2e')); L.line(x + 4, floorY - 37, x + 7, floorY - 30, K.ink);
  L.rect(x - 3, floorY - 54, 11, 10, hex('#8a2020')); L.rect(x - 2, floorY - 53, 9, 8, hex('#a8a090')); L.rect(x, floorY - 51, 5, 4, hex('#a02020'));
}
function linenCage(L, x, floorY, seed) {
  const Q = prop(L), r = rng(seed);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const c = r.pick([hex('#7a7468'), hex('#5a6470'), hex('#6a5a5a'), hex('#8a8478')]); Q.rect(x + 2 + i * 7, floorY - 30 + j * 7, 6, 6, shade(c, 0.75)); Q.rect(x + 2 + i * 7, floorY - 30 + j * 7, 6, 1, shade(c, 0.95)); }
  for (let i = 0; i <= 30; i += 3) Q.rect(x + i, floorY - 32, 1, 30, hex('#2a2c32'));
  Q.rect(x, floorY - 33, 31, 1, hex('#4a4c54')); Q.rect(x, floorY - 3, 31, 1, hex('#4a4c54'));
  Q.rect(x + 2, floorY - 2, 3, 2, K.ink); Q.rect(x + 26, floorY - 2, 3, 2, K.ink);
}
function duct(L, x0, x1, y, h = 12) {
  for (let x = x0; x < x1; x++) for (let j = 0; j < h; j++) L.px(x, y + j, shade(hex('#4a4c50'), (j === 0 ? 1.35 : j === h - 1 ? 0.5 : 0.85 + ((x - x0) % 24 === 0 ? 0.3 : 0)) * (0.9 + hash2(x, y + j) * 0.12)));
  for (let x = x0 + 18; x < x1 - 10; x += 60) vent(L, x, y + h + 1, 10, 4);
  for (let x = x0 + 10; x < x1; x += 50) { L.line(x, y - 1, x, y - 8, P.steelD); }
}

function washer(L, x, floor) {
  L.rect(x, floor - 30, 30, 30, hex('#4a4c52')); L.rect(x, floor - 30, 30, 1, hex('#6a6c72')); L.rect(x + 29, floor - 30, 1, 30, hex('#2a2c30'));
  for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) { const d = Math.hypot(i, j); if (d < 9) L.px(x + 15 + i, floor - 14 + j, d > 7.5 ? hex('#8a8c92') : shade(hex('#1a2228'), 0.8 + (i + j < -4 ? 0.4 : 0))); }
  L.rect(x + 3, floor - 27, 10, 3, hex('#202226')); L.px(x + 22, floor - 26, hex('#40ff60')); L.aux(x + 22, floor - 26, 0, 180);
}
function linenShelf(L, x, floor) {
  L.rect(x, floor - 60, 2, 60, P.steelD); L.rect(x + 46, floor - 60, 2, 60, P.steelD);
  for (let k = 0; k < 4; k++) { const y = floor - 58 + k * 15; L.rect(x, y + 12, 48, 2, P.steel); for (let i = 2; i < 46; i += 7) L.rect(x + i, y + 4, 6, 8, shade([hex('#8a8478'), hex('#6a7480'), hex('#7a6a6a')][(i + k) % 3], 0.75)); }
}
function boiler(L, x, floor) {
  for (let y = floor - 70; y < floor; y++) for (let i = 0; i < 40; i++) L.px(x + i, y, shade(hex('#3a3634'), (i < 3 ? 1.3 : i > 36 ? 0.6 : 0.9) * (0.85 + grime(x + i, y, 3) * 0.25)));
  for (let y = floor - 66; y < floor; y += 14) L.rect(x, y, 40, 2, P.steelD);
  for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (i * i + j * j < 25) L.px(x + 20 + i, floor - 50 + j, i * i + j * j > 16 ? P.steelD : hex('#c8c0a8'));
  L.line(x + 20, floor - 50, x + 23, floor - 53, hex('#a02020'));
  vPipe(L, x + 16, floor - 130, floor - 70, hex('#4a3a30'), 5);
}

// ---------------------------------------------------------------------------------------------------------------
// Stage 4 rooms t5, t6, t7 (Justin's Dec 4 drawings). Geometry comes from t-geo.js; these builders paint around it.

const g4 = (id, tag) => T_GEO[id].pieces.find((p) => p[5] === tag); // [char, x0, x1, y0, y1, tag] in tiles
const box4 = (id, tag) => { const p = g4(id, tag); return { x0: px(p[1]), x1: px(p[2] + 1), y0: px(p[3]), y1: px(p[4] + 1) }; };

// A street-level shop front (any floor height): a lit counter shop or a closed roller shutter, a board above.
function shopT(L, x, w, top, floor, seed, lit) {
  const r = rng(seed), Q = prop(L);
  L.rect(x - 3, top - 18, w + 6, floor - top + 18, hex('#131116'));
  hanziBoardT(L, x, top - 15, w, 11, seed, r.pick([hex('#3a1416'), hex('#14302a'), hex('#2a2238')]), lit ? hex('#e8c890') : hex('#7a6a5a'));
  if (lit) for (let j = 0; j < 11; j++) for (let i = 0; i < w; i++) L.aux(x + i, top - 15 + j, 0, 40);
  if (!lit) {
    for (let y = top; y < floor; y++) for (let i = 0; i < w; i++) {
      const ph = (y - top) % 3;
      L.px(x + i, y, shade(ph === 0 ? shade(C.shutter, 1.15) : ph === 2 ? C.shutterDark : C.shutter, (0.8 + hash2(x + i, y) * 0.12) * (0.9 + hash2((x + i) >> 3, (y - top) / 3 | 0) * 0.1)));
    }
    L.rect(x, top - 4, w, 4, shade(C.shutter, 0.6)); L.rect(x, floor - 4, w, 3, shade(C.shutter, 0.7));
    graffiti(L, x + 4, floor - 20, w - 10, seed); stickers(L, x + 2, top + 4, w - 4, 16, seed, 4);
    return null;
  }
  // lit interior: warm wash, a counter, shelves of tins, hanging roast ducks, a cook's pot with steam
  for (let y = top; y < floor; y++) for (let i = 0; i < w; i++) {
    const v = (y - top) / (floor - top);
    L.px(x + i, y, shade(mix(hex('#c08048'), hex('#5a3020'), v), 0.75 + hash2(x + i, y) * 0.1)); L.aux(x + i, y, 0, 70 - Math.floor(v * 40));
  }
  for (const sy of [top + 8, top + 16]) { L.rect(x + 2, sy, w - 4, 1, hex('#3a2218')); for (let i = x + 4; i < x + w - 4; i += 4) L.rect(i, sy - 3, 3, 3, r.pick([hex('#a04030'), hex('#d0b070'), hex('#507050')])); }
  for (let k = 0; k < Math.floor(w / 14); k++) { const dx = x + 6 + k * 12; L.line(dx, top, dx, top + 4, hex('#2a2020')); for (let j = 0; j < 7; j++) L.rect(dx - 2 + (j > 3 ? 1 : 0), top + 5 + j, 5 - (j > 3 ? 2 : 0), 1, shade(hex('#9a4a1c'), 0.8 + j * 0.05)); }
  Q.rect(x, floor - 12, w, 2, hex('#8a7a68')); Q.rect(x, floor - 10, w, 10, hex('#3a2a24')); for (let i = x + 4; i < x + w - 4; i += 10) Q.rect(i, floor - 8, 7, 6, hex('#2a1e1a'));
  L.rect(x, top - 2, w, 2, hex('#e8e0c8')); L.emit(x, top - 2, w, 2, 220); // the strip light under the board
  return { x: x + w / 2, y: top + 2 };
}

// Roof edge parapet with a coping line (painted above a solid top, never solid itself).
function parapet(L, x0, x1, y, h = 5) {
  for (let x = x0; x < x1; x++) for (let j = 1; j <= h; j++) L.px(x, y - j, shade(hex('#2a2629'), (j === h ? 1.5 : 0.8) * (0.85 + hash2(x, j) * 0.15)));
}
function railing(L, x0, x1, y, h = 11, col = P.steel) {
  L.rect(x0, y - h, x1 - x0, 1, shade(col, 1.3)); L.rect(x0, y - (h >> 1), x1 - x0, 1, shade(col, 0.8));
  for (let x = x0; x < x1; x += 6) L.rect(x, y - h, 1, h, col);
}
function antenna(L, x, top, base) {
  L.rect(x, top, 1, base - top, P.steelD); for (let j = top + 4; j < base - 2; j += 7) L.rect(x - 3, j, 7, 1, P.steelD);
  L.set(x, top - 1, P.red); L.emit(x, top - 1, 1, 1, 255);
}
function dish(L, x, base) {
  for (let j = 0; j < 9; j++) for (let i = -5; i <= 5; i++) if (i * i / 25 + (j - 4) * (j - 4) / 18 < 1 && i < 2) L.px(x + i, base - 14 + j, shade(hex('#7a7a80'), 0.6 + (i + 5) * 0.06));
  L.line(x - 1, base - 10, x + 5, base - 12, P.steelD); L.rect(x - 1, base - 6, 2, 6, P.steelD);
}

// Practical light spill baked into the paint (Dec 4 polish): every light a room lists also warms the wall and floor
// around its source a little (tint + emissive falloff). The renderer only keeps about 23 dynamic lights minus the
// enemies on screen, so in a crowded section most lamps would otherwise light nothing. Sky (alpha 0) is left alone.
function bakeLights(L, lights, k = 1, reach = 0.6) {
  const { w, h } = L;
  for (const l of lights) {
    const R = Math.round(l.radius * reach), m = Math.max(l.r, l.g, l.b) || 1, cr = l.r / m, cg = l.g / m, cb = l.b / m;
    const strength = Math.min(0.6, 0.3 * k * m);
    const x0 = Math.max(0, Math.round(l.x - R)), x1 = Math.min(w - 1, Math.round(l.x + R)), y0 = Math.max(0, Math.round(l.y - R)), y1 = Math.min(h - 1, Math.round(l.y + R));
    const fall = (x, y) => { let d = Math.hypot(x - l.x, y - l.y) / R; if (l.cone && l.dirY > 0 && y < l.y - 4) d = Math.min(1, d * 1.8); return d >= 1 ? 0 : (1 - d) * (1 - d); }; // a shaded lamp spills mostly downward
    L.remap(x0, y0, x1 + 1, y1 + 1, (q, u, v) => { // per art px, so the spill is a smooth gradient at art scale
      const f = fall(u - 0.5, v - 0.5); if (!f || q[3] < 128) return null;
      const t = f * 0.35;
      return [q[0] + (Math.min(255, q[0] * 1.6 + 40) * cr - q[0]) * t, q[1] + (Math.min(255, q[1] * 1.6 + 40) * cg - q[1]) * t, q[2] + (Math.min(255, q[2] * 1.6 + 40) * cb - q[2]) * t];
    });
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const f = fall(x, y); if (f && L.getA(x, y) >= 128) L.auxMax(x, y, 0, Math.round(f * strength * 255)); }
  }
}
// Lit windows across a block face (on its own window grid), each with a faint spill of its own.
function litWindows(L, lights, x0, y0, x1, y1, seed, rate, gx = 40, gy = 36, ox = 16, oy = 12) {
  for (let wy = y0 + oy; wy < y1 - 20; wy += gy) for (let wx = x0 + ox; wx < x1 - 14; wx += gx) {
    const v = hash2(wx + seed, wy);
    if (v > rate) continue;
    const kind = v < rate * 0.15 ? 'red' : v < rate * 0.3 ? 'jade' : 'warm';
    towerWindow(L, wx, wy, kind, (wx * 7 + wy) % 997);
    lights.push({ x: wx + 5, y: wy + 6, radius: 50, ...rgb(kind === 'red' ? LIGHT.red : kind === 'jade' ? LIGHT.jade : LIGHT.warm, 0.35), haze: 0.3, baked: true });
  }
}

// t5 Annex Climb: the street, the arcade under the neighbour, the light-well climbed with wall hops, the sign gantry,
// the flat annex roof with the dead sign mast, and the service door into the Triad Tower (top left).
function dressT5(room) {
  const S = setup(room, 0.22, 0.5);
  const { play, front } = S;
  const lights = [];
  const street = box4('t5', 'street'), nb = box4('t5', 'neighbour'), t1 = box4('t5', 'tier1'), t2 = box4('t5', 'tier2'), roof = box4('t5', 'roof');
  const tower = box4('t5', 'tower'), gant = box4('t5', 'gantry'), awn = box4('t5', 'awning'), mast = box4('t5', 'mast');
  const ST = street.y0, WELL0 = t1.x1, WELL1 = nb.x0, ARC0 = nb.y1, R = roof.y0;

  // -- background (not solid) --------------------------------------------------------------------------------
  // the Triad Tower's shaft rising behind the annex roof, the huge red sign on it (the roof's key light)
  bgFacade(play, tower.x1, 0, 196, R, 61, { lit: 0.04, base: hex('#2a2024'), step: 30 });
  for (let y = 0; y < R; y++) for (let i = 0; i < 4; i++) play.px(196 + i, y, shade(P.band, i === 0 ? 1.2 : 0.6));
  const big = bigSign(play, 132, 8, 5, 17);
  lights.push({ x: 144, y: 60, radius: 200, ...rgb(LIGHT.red, 0.95), haze: 0.8 });
  // across the street: two old tenements (one lit window in ten), their shop fronts at street level
  bgFacade(play, nb.x1 + 8, 150, 1010, ST, 62, { lit: 0.07, base: hex('#28252c') });
  bgFacade(play, 1010, 70, street.x1, ST, 63, { lit: 0.05, base: hex('#232027'), step: 28 });
  parapet(play, nb.x1 + 8, 1010, 150, 6); parapet(play, 1010, street.x1, 70, 6);
  roofTank(play, 930, 150, 24, 16); antenna(play, 1100, 10, 70); laundry(play, 1020, 1180, 120, 5);
  litWindows(play, lights, nb.x1 + 8, 150, 1010, ST - 60, 7, 0.2, 26, 30, 8, 9);
  litWindows(play, lights, 1010, 70, street.x1, ST - 60, 8, 0.2, 28, 30, 8, 9);
  // a hotel's neon box up on the far roof (the street screen's sky)
  { const nx = 1030, ny = 26, n = 5; play.rect(nx - 3, ny - 3, n * 20 + 8, 28, hex('#121014')); for (let j = 0; j < 22; j++) for (let i = 0; i < n * 20 + 2; i++) { play.px(nx + i, ny + j, shade(P.jadeGlow, 0.75 + 0.25 * bayer(i, j))); play.aux(nx + i, ny + j, 0, 70); }
    for (let k = 0; k < n; k++) hanzi((qx, qy) => { for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { play.px(nx + 4 + k * 20 + qx * 2 + u, ny + 4 + qy * 2 + v, P.jadeTube); play.aux(nx + 4 + k * 20 + qx * 2 + u, ny + 4 + qy * 2 + v, 0, 255); } }, 0, 0, 60 + k);
    for (const lx of [nx + 10, nx + n * 20 - 10]) play.rect(lx, ny + 25, 2, 70 - ny - 25, P.steelD);
    lights.push({ x: nx + n * 10, y: ny + 12, radius: 150, ...rgb(LIGHT.jade, 0.7), haze: 0.7 }); }
  fireEscapeT(play, 880, 990, [210, 270, 330], 64);
  const shopL = shopT(play, 868, 52, 412, ST, 71, true), shopR = shopT(play, 1040, 64, 404, ST, 72, false);
  shopT(play, 1120, 56, 404, ST, 73, false);
  lights.push({ x: shopL.x, y: shopL.y + 10, radius: 110, ...rgb(LIGHT.warm, 0.85), haze: 0.5 }); void shopR;
  // the light-well: a deep slot between the annex and the neighbour, black but for pipes, cables and a lit window
  bgFacade(play, roof.x1, R, WELL1, ST, 64, { lit: 0.1, base: hex('#1b191e'), step: 30 }); // behind the setbacks too (solids paint over it)
  for (const y of [190, 262, 330, 404]) play.cable(WELL0, y, WELL1, y + 6, 8, P.cable);
  laundry(play, WELL0 + 4, WELL1 - 4, 300, 9);
  litWindows(play, lights, roof.x1, R, WELL1, ST, 9, 0.3, 30, 30, 8, 9);
  play.cable(roof.x1 + 4, 210, WELL1 - 4, 214, 10, P.cable); // a lantern string across the well (the climb's red glow)
  for (const lx of [roof.x1 + 40, roof.x1 + 110, roof.x1 + 180]) { lantern(play, lx, 222, 212); lights.push({ x: lx, y: 222, radius: 70, ...rgb(LIGHT.red, 0.6), haze: 0.5 }); }
  vPipe(play, WELL0 + 6, R + 8, ST, hex('#34363c'), 3); vPipe(play, WELL1 - 10, R + 8, ST, hex('#2e3036'), 3);
  // the sign gantry's billboard hangs over the well, lamp arms on top (lights the gantry and the neighbour's roof)
  const BB = { x0: gant.x0 + 20, x1: gant.x1 - 20, y0: 52, y1: gant.y0 - 26 };
  billboardT(play, BB, 5);
  for (let x = BB.x0 + 12; x < BB.x1; x += 36) { play.rect(x, BB.y1, 2, gant.y0 - BB.y1, P.steelD); play.rect(x, BB.y1, 1, gant.y0 - BB.y1, P.steel); }
  for (const lx of [BB.x0 + 40, BB.x1 - 40]) { play.rect(lx, BB.y0 - 12, 1, 10, P.steelD); play.rect(lx - 3, BB.y0 - 13, 8, 2, P.steel); play.rect(lx - 1, BB.y0 - 11, 3, 1, P.warm); play.emit(lx - 1, BB.y0 - 11, 3, 1, 255); }
  lights.push({ x: (BB.x0 + BB.x1) >> 1, y: BB.y0 - 8, radius: 150, ...rgb(LIGHT.warm, 0.7), haze: 0.6, cone: 0.4, dirX: 0, dirY: 1 });
  // the arcade under the neighbour: soffit, a buzzing tube, two shop fronts on its back wall
  for (let y = ARC0; y < ST; y++) for (let x = nb.x0; x < nb.x1; x++) play.px(x, y, shade(hex('#1a181c'), 0.75 + grime(x, y, 7) * 0.3));
  shopT(play, nb.x0 + 14, 70, ARC0 + 26, ST, 74, false);
  const arcShop = shopT(play, nb.x1 - 50, 40, ARC0 + 26, ST, 75, true);
  lights.push({ x: arcShop.x, y: arcShop.y + 8, radius: 70, ...rgb(LIGHT.warm, 0.6), haze: 0.4 });
  play.rect(nb.x0 + 96, ARC0 + 3, 40, 2, P.steelD); for (let i = 0; i < 36; i++) { play.px(nb.x0 + 98 + i, ARC0 + 5, hex('#d8e8e0')); play.aux(nb.x0 + 98 + i, ARC0 + 5, 0, 200); }
  lights.push({ x: nb.x0 + 116, y: ARC0 + 10, radius: 110, ...rgb(LIGHT.cool, 0.75), haze: 0.5, cone: 0.5, dirX: 0, dirY: 1, flicker: 0.03 });
  // the dead sign mast on the roof: a lattice pole, the dead box up top, the severed feed the arcs crawl down
  const MX = mast.x0 - 10;
  for (let y = 0; y < R; y++) { play.px(MX, y, P.steel); play.px(MX + 3, y, P.steelD); if (y % 6 === 0) play.line(MX, y, MX + 3, y + 5, P.steelD); }
  play.rect(MX - 2, 4, mast.x1 - MX + 10, 3, P.steel); play.rect(MX - 2, 4, mast.x1 - MX + 10, 1, P.steelL);
  play.rect(mast.x1 + 2, 0, 30, 50, hex('#121014')); for (let j = 0; j < 46; j++) for (let i = 0; i < 26; i++) play.px(mast.x1 + 4 + i, 2 + j, shade(hex('#2a1418'), 0.6 + bayer(i, j) * 0.3));
  for (let k = 0; k < 2; k++) hanzi((qx, qy) => play.px(mast.x1 + 7 + qx * 2, 6 + k * 20 + qy * 2, hex('#5a2a2e')), 0, 0, 51 + k);
  junctionBox(play, MX - 4, R - 22);
  hazardStripes(play, mast.x0 - 4, R - 3, mast.x1 - mast.x0 + 8, 3);
  lights.push({ x: (mast.x0 + mast.x1) >> 1, y: 80, radius: 90, ...rgb(LIGHT.cool, 0.9), haze: 0.9, flicker: 0.12 });

  // -- solids -------------------------------------------------------------------------------------------------
  concreteSolids(room, S);
  towerFacade(play, roof.x0, roof.y0, roof.x1, roof.y1, 31, (x) => x < tower.x1 + 6);
  towerFacade(play, t2.x0, t2.y0, t2.x1, t2.y1, 32, (x) => x < tower.x1 + 6);
  towerFacade(play, t1.x0, t1.y0, t1.x1, t1.y1, 33, (x) => x < tower.x1 + 6);
  towerFacade(play, tower.x0, tower.y0, tower.x1, tower.y1, 34, () => true);
  // polish (Dec 4): the annex is a lived-in block at night, not a black mass: lit flats, two neon boards on its face
  for (const b of [roof, t2, t1]) litWindows(play, lights, b.x0 + 40, b.y0, b.x1, b.y1, 5 + b.y0, 0.24);
  bigSign(play, 300, t2.y0 + 12, 4, 23);
  lights.push({ x: 312, y: t2.y0 + 52, radius: 130, ...rgb(LIGHT.red, 0.8), haze: 0.6 });
  bigSign(play, 420, t1.y0 + 16, 6, 37, P.jadeTube, P.jadeGlow);
  lights.push({ x: 432, y: t1.y0 + 76, radius: 140, ...rgb(LIGHT.jade, 0.75), haze: 0.6 });
  for (let y = 0; y < room.h; y++) for (let i = 0; i < 4; i++) if (S.solidPx(tower.x1 - 4 + i, y) && y < roof.y0) play.px(tower.x1 - 4 + i, y, shade(P.band, i === 3 ? 1.4 : 0.8));
  // the neighbour: an older plaster slab block over the arcade, caged windows, AC units, a magenta blade sign
  for (let y = nb.y0; y < nb.y1; y++) for (let x = nb.x0; x < nb.x1; x++) {
    let k = (0.72 + grime(x, y, 41) * 0.35) * (0.9 + hash2(x, y) * 0.1);
    if ((y - nb.y0) % 32 < 2) k *= (y - nb.y0) % 32 === 0 ? 1.35 : 0.6;
    if (x - nb.x0 < 3) k *= 1.25;
    play.px(x, y, shade(hex('#34303a'), k));
  }
  for (let wy = nb.y0 + 10; wy < nb.y1 - 20; wy += 32) for (let wx = nb.x0 + 14; wx < nb.x1 - 14; wx += 30) {
    const v = hash2(wx, wy);
    window_(play, wx, wy, v < 0.12, (wx * 7 + wy) % 997);
    if (v > 0.6) { for (let i = -1; i < 11; i += 2) play.rect(wx + i, wy - 1, 1, 14, hex('#18161a')); play.rect(wx - 2, wy - 2, 14, 1, hex('#3a3238')); }
    if (v > 0.35 && v < 0.6) acBox(play, wx - 1, wy + 16, (wx + wy) % 99);
  }
  litWindows(play, lights, nb.x0, nb.y0, nb.x1, nb.y1, 11, 0.3, 30, 32, 14, 10);
  for (let y = nb.y0; y < nb.y1; y += 32) streak(play, nb.x0 + 30 + (y % 60), y + 2, 20, 70, P.rust);
  drainPipe(play, nb.x0 + 4, nb.y0 + 4, nb.y1, hex('#3a3c40'));
  const blade = bladeSign(play, nb.x1 + 8, nb.y0 + 70, 13, 64, 81, hex('#ff86dc'), hex('#5a1448'));
  lights.push({ x: nb.x1 + 14, y: nb.y0 + 100, radius: 90, ...rgb([1.5, 0.35, 1.2], 0.6), haze: 0.6 });
  // the shutter lintel under the arcade: a steel box beam
  const lin = box4('t5', 'lintel');
  for (let y = lin.y0; y < lin.y1; y++) for (let x = lin.x0 - 2; x < lin.x1 + 2; x++) play.px(x, y, shade(P.steel, x === lin.x0 - 2 ? 1.3 : 0.75 + hash2(x, y) * 0.1));
  // the annex's tower-side face: lit wet pilaster down the climb face, cage lamps on each setback
  for (const b of [t1, t2, roof]) for (let y = b.y0; y < b.y1; y++) for (let i = 0; i < 4; i++) play.px(b.x1 - 4 + i, y, shade(P.band, (i === 3 ? 1.5 : 0.9) * (0.85 + grime(b.x1 + i, y, 3) * 0.3)));
  edges(room, S, { skip: (x, y) => y === 0 });

  // -- on the setbacks and roofs -------------------------------------------------------------------------------
  // setback B and A: railings at the inner end, AC boxes, a cage lamp each (the climb's warm lights)
  for (const [b, inner] of [[t1, t2.x1], [t2, roof.x1]]) {
    railing(play, inner + 2, inner + 14, b.y0, 10);
    for (let k = 0; k < 2; k++) acBox(play, inner + 22 + k * 16, b.y0 - 14, 90 + k, k === 0);
    cageLamp(play, inner - 6, b.y0 - 34, true);
    lights.push({ x: inner - 6, y: b.y0 - 28, radius: 80, ...rgb(LIGHT.lamp, 0.7), haze: 0.5 });
  }
  // the gantry: a steel truss under the walkway plates, a railing on top, stencil on the beam
  for (let x = gant.x0; x < gant.x1; x++) for (let j = 8; j < 20; j++) {
    const jj = j - 8, i = (x - gant.x0) % 16;
    let c = null;
    if (jj === 0 || jj === 11) c = shade(P.steel, jj === 0 ? 1.1 : 0.8);
    else if (Math.abs(i - jj * 16 / 11) < 1 || Math.abs(16 - i - jj * 16 / 11) < 1) c = shade(P.steel, 0.75);
    if (c) play.px(x, gant.y0 + j, c);
  }
  railing(play, gant.x0 + 4, gant.x1 - 4, gant.y0, 9, P.steelD);
  // the neighbour's roof: parapet ends, a stair hut, a tank, an antenna with a red light
  for (let y = nb.y0 - 30; y < nb.y0; y++) for (let x = nb.x1 - 56; x < nb.x1 - 20; x++) play.px(x, y, shade(hex('#2c2830'), 0.8 + grime(x, y, 4) * 0.3));
  play.rect(nb.x1 - 58, nb.y0 - 32, 40, 2, shade(P.lip, 0.8)); play.rect(nb.x1 - 46, nb.y0 - 22, 10, 22, hex('#141216'));
  roofTank(play, nb.x0 + 20, nb.y0, 22, 14); antenna(play, nb.x0 + 60, nb.y0 - 60, nb.y0);
  // the annex roof: condensers, a dish, pipes, vents, a water tank by the tower
  roofTank(play, 60, R, 22, 16); dish(play, 300, R);
  for (let k = 0; k < 3; k++) acBox(play, 330 + k * 18, R - 14, 120 + k, k !== 1);
  pipeRun(play, 40, 230, R - 6, hex('#36383e'), 3); vent(play, 100, R - 9, 12, 8); vent(play, 380, R - 9, 10, 7);
  floorClutter(play, 40, 430, R, 11, { kinds: ['bags', 'box', 'gap', 'gap', 'gap', 'bucket'], avoid: (x) => (x > 50 && x < 96) || (x > mast.x0 - 20 && x < mast.x1 + 20) || x > 290 });
  // the service door into the tower: frame, warm spill, the green exit sign over it
  play.rect(tower.x0, tower.y1, tower.x1, R - tower.y1, hex('#2a2224'));
  for (let y = tower.y1 + 2; y < R; y++) for (let x = 0; x < tower.x1 - 4; x++) { play.px(x, y, mix(hex('#c09060'), hex('#3a2a22'), (tower.x1 - x) / tower.x1)); play.aux(x, y, 0, 60); }
  play.rect(tower.x1 - 4, tower.y1, 3, R - tower.y1, P.steelL);
  exitSign(play, 6, tower.y1 - 14);
  lights.push({ x: 18, y: tower.y1 + 12, radius: 70, ...rgb(LIGHT.green, 0.8), haze: 0.5 });
  // the street: newsstand under the awning, a street lamp, bins, a scooter, puddles
  newsstand(play, awn.x0, awn.x1, awn.y0, ST);
  lights.push({ x: (awn.x0 + awn.x1) >> 1, y: awn.y0 + 14, radius: 70, ...rgb(LIGHT.warm, 0.7), haze: 0.5 });
  lights.push(...streetLamp(play, 1080, ST));
  lights.push(...streetLamp(play, WELL0 + 30, ST));
  floorClutter(play, WELL0 + 4, street.x1 - 8, ST, 12, { kinds: ['bags', 'crates', 'gap', 'gap', 'gap', 'box'], avoid: (x) => (x > lin.x0 - 30 && x < lin.x1 + 30) || (x > awn.x0 - 4 && x < awn.x1 + 4) });
  for (let x = WELL0; x < street.x1; x++) for (let j = 4; j < 8; j++) if (S.solidPx(x, ST + j)) play.px(x, ST + j, shade(C.asphalt, 0.8 + hash2(x >> 2, j) * 0.2));
  for (let x = WELL0 + 20; x < street.x1; x += 34) play.rect(x, ST + 10, 14, 1, shade(P.amber, 0.35)); // road markings

  // front: cables strung across the well and street, a sign cable off the blade
  front.cable(WELL0 - 30, 36, nb.x0 + 40, 70, 14, P.cable);
  front.cable(nb.x1 + 10, 40, street.x1, 60, 20, P.cable);
  front.cable(nb.x1 + 30, 140, 1100, 150, 10, P.cable);

  const dead = big.cells[2];
  bakeLights(play, lights);
  lights.splice(0, lights.length, ...lights.filter((l) => !l.baked));
  Object.assign(room, {
    far: cityFar(S.fw, S.fh, 91), mid: cityMid(S.mw, S.mh, 93), play, front, farP: S.farP, midP: S.midP,
    ambient: [0.15, 0.13, 0.165], sky: [0.012, 0.01, 0.016], indoor: false, rain: 1, lights: [],
  });
  room.hooks = hooksFor(room, {
    lights, hazardStyle: (z) => (z.arc ? 'arc' : 'wire'),
    drawDyn(api, dyn, cam, t) {
      const off = Math.sin(t * 1.3) > 0.6 && hash2(Math.floor(t * 10), 9) > 0.3;
      if (off) for (const [x, y] of dead) { const sx = x - cam.x, sy = y - cam.y; if (inView(sx, sy)) { dyn.px(sx, sy, [70, 26, 30]); dyn.aux(sx, sy, 0, 0); } }
      if (hash2(Math.floor(t * 6), 3) > 0.85) for (const cell of blade) for (const [x, y] of cell) { const sx = x - cam.x, sy = y - cam.y; if (inView(sx, sy)) { dyn.px(sx, sy, [90, 30, 80]); dyn.aux(sx, sy, 0, 0); } }
      for (let k = 0; k < 6; k++) drip(dyn, BB.x0 + 10 + k * 30 - cam.x, gant.y0 + 20 - cam.y, 120, t + k * 0.41, k);
      for (let k = 0; k < 5; k++) drip(dyn, nb.x0 + 8 + k * 38 - cam.x, ARC0 + 1 - cam.y, ST - ARC0, t * 0.9 + k * 0.3, k + 40);
      for (let k = 0; k < 4; k++) drip(dyn, awn.x0 + 4 + k * 18 - cam.x, awn.y0 + 12 - cam.y, ST - awn.y0 - 12, t * 1.1 + k * 0.5, k + 60);
      steam(dyn, shopL.x - cam.x, shopL.y + 20 - cam.y, t, 5, 4);
    },
  });
  return room;
}

// A fire escape on a background facade: landings with railings, a zig-zag ladder between them.
function fireEscapeT(L, x0, x1, ys, seed) {
  const r = rng(seed);
  ys.forEach((y, i) => {
    L.rect(x0, y, x1 - x0, 2, P.steelD); L.rect(x0, y, x1 - x0, 1, shade(P.steel, 1.1));
    railing(L, x0, x1, y, 9, P.steelD);
    for (let k = x0 + 6; k < x1; k += 24) L.line(k, y + 2, k + 6, y + 10, P.steelD);
    if (i < ys.length - 1) { const a = i % 2 ? x0 + 8 : x1 - 20; L.line(a, y, a + (i % 2 ? 12 : -12) + 12, ys[i + 1], P.steel); L.line(a + 5, y, a + (i % 2 ? 12 : -12) + 17, ys[i + 1], P.steel); }
    if (r() < 0.6) for (let k = 0; k < 3; k++) L.rect(x0 + 6 + k * 6, y - 5, 4, 5, r.pick([hex('#5a3a2a'), hex('#3a4a2a'), hex('#2a3a4a')]));
  });
}

// The gantry billboard: a faded cigarette ad, paper seams, weathered patches, a steel frame.
function billboardT(L, B, seed) {
  L.rect(B.x0 - 4, B.y0 - 4, B.x1 - B.x0 + 8, B.y1 - B.y0 + 8, hex('#141218'));
  for (let y = B.y0; y < B.y1; y++) for (let x = B.x0; x < B.x1; x++) {
    const u = (x - B.x0) / (B.x1 - B.x0), v = (y - B.y0) / (B.y1 - B.y0);
    let c = mix(hex('#3a1c22'), hex('#1a0e12'), v);
    if (u > 0.08 && u < 0.42 && v > 0.15 && v < 0.85) c = mix(hex('#c8b898'), hex('#7a6a58'), v); // the pack
    if (u > 0.08 && u < 0.42 && v > 0.15 && v < 0.35) c = hex('#a02a2a');
    if (u > 0.5 && u < 0.92 && v > 0.2 && v < 0.75) c = mix(hex('#d8c070'), hex('#8a7040'), v * 0.6); // the slogan slab
    if ((x - B.x0) % 28 === 0) c = shade(c, 0.7);
    if (grime(x * 2, y, seed + 30) > 0.78) c = shade(c, 0.65);
    L.px(x, y, shade(c, 0.85 + hash2(x, y) * 0.15));
  }
  for (let k = 0; k < 4; k++) hanzi((qx, qy) => { L.px(B.x0 + (B.x1 - B.x0) * 0.54 + k * 18 + qx * 2, B.y0 + 22 + qy * 2, hex('#3a1a12')); }, 0, 0, seed + k);
  scribble(L, B.x0 + (B.x1 - B.x0) * 0.52, B.y1 - 14, 60, 2, hex('#3a2a18'), seed, 200, 3);
}

// Newsstand under an awning (one-way on top): racks of magazines, a lit bulb, a stool and crates.
function newsstand(L, x0, x1, top, floor) {
  awning(L, x0, x1, top, C.awnGreen, C.awnCream);
  L.rect(x0, top + 12, 1, floor - top - 12, C.pole); L.rect(x1, top + 12, 1, floor - top - 12, C.pole);
  const Q = prop(L);
  Q.rect(x0 + 2, floor - 30, x1 - x0 - 4, 30, hex('#2a2224'));
  for (let y = floor - 28; y < floor - 4; y += 8) for (let x = x0 + 4; x < x1 - 4; x += 5) Q.rect(x, y, 4, 6, shade([hex('#a03a3a'), hex('#3a6a8a'), hex('#c0a060'), hex('#5a8a5a'), hex('#8a5a9a')][(x * 3 + y) % 5], 0.7 + hash2(x, y) * 0.2));
  L.line((x0 + x1) >> 1, top + 12, (x0 + x1) >> 1, top + 16, P.cable); L.rect(((x0 + x1) >> 1) - 1, top + 17, 3, 3, P.warm); L.emit(((x0 + x1) >> 1) - 1, top + 17, 3, 3, 255);
  plasticCrate(Q, x1 + 4, floor - 7, 12, 7, hex('#2a4a6a')); plasticCrate(Q, x1 + 5, floor - 14, 12, 7, hex('#6a2a2a'));
}

// t6 Counting House: the Triad's money building, four storeys zig-zagging up. The basement cash cage and garage, the
// storey-1 offices, the atrium with its glass wall and stair, the jade counting hall with the mezzanine and safes,
// the top-floor office, and the concrete fire stairwell up the right side to the fire door (top right).
function dressT6(room) {
  const S = setup(room, 0.2, 0.45);
  const { play, front } = S;
  const lights = [];
  const s1 = box4('t6', 'slab1'), s2 = box4('t6', 'slab2'), s3 = box4('t6', 'slab3'), f0 = box4('t6', 'floor0'), hole = box4('t6', 'hole');
  const mezz = box4('t6', 'mezz'), safe = box4('t6', 'safe'), arcs = box4('t6', 'arcs'), ent = box4('t6', 'entry');
  const CEIL = px(4), B = f0.y0, WR = room.w - TILE;
  const linB = { x: px(80), y0: px(49), y1: px(55) }, linS = { x: px(84), y0: px(33), y1: px(39) };
  const r = rng(606);

  // -- back walls ---------------------------------------------------------------------------------------------
  // basement: bare concrete block, painted grey to waist height, a yellow safety line, the cash cage behind mesh
  interiorWall(play, TILE, WR, s2.y1, B, 61, { wall: hex('#2c2c30'), wain: hex('#3a3c40'), wainH: 26, panel: 32 });
  for (let x = TILE; x < WR; x++) { play.px(x, B - 27, shade(P.amber, 0.45)); play.px(x, B - 28, shade(P.amber, 0.3)); }
  // storey 1: the offices (plaster, wood wainscot); the atrium wall to its right is glass
  interiorWall(play, hole.x0, s2.x1, s2.y1, s1.y0, 62, { wall: hex('#34303a'), wain: P.woodD, wainH: 28, panel: 64 });
  interiorWall(play, s2.x1, s1.x1, s3.y1, s1.y0, 63, { wall: hex('#2a2a30'), wain: hex('#1e1c22'), wainH: 18, pipes: false });
  windowCity(play, s2.x1 + 24, s3.y1 + 22, s1.x1 - s2.x1 - 48, 130, 0.12);
  // the hall: jade plaster with lattice bays between red lacquer pillars (the Triad's own floor), open to the roof
  for (let y = CEIL; y < s2.y0; y++) for (let x = TILE; x < s2.x1; x++) {
    if (y < s3.y1 && x >= s3.x0) continue;
    const g = 0.78 + grime(x, y, 9) * 0.3;
    let c;
    if (y >= s2.y0 - 34) { c = shade(P.woodD, g * (0.85 + hash2(x, y) * 0.15)); if (x % 20 === 0) c = shade(P.woodD, 0.55); if (y === s2.y0 - 34) c = shade(P.gold, 0.7); }
    else {
      c = shade(hex('#1c2a26'), g * (0.88 + hash2(x, y) * 0.1));
      const bx = x % 120, by = (y - CEIL) % 100;
      if (bx > 20 && bx < 100 && by > 14 && by < 86) { const lx = (bx - 20) % 10, ly = (by - 14) % 10; if (lx === 0 || ly === 0) c = shade(hex('#2e4a40'), g); }
    }
    play.px(x, y, c);
  }
  for (let x = 0; x < s2.x1; x += 120) for (let y = CEIL; y < s2.y0; y++) for (let i = 0; i < 10; i++) {
    const X = x + i; if (X < TILE || (y < s3.y1 && X >= s3.x0)) continue;
    play.px(X, y, shade(P.lacq, (i === 0 ? 1.4 : i === 9 ? 0.55 : 1) * (0.85 + hash2(X, y) * 0.15)));
  }
  windowCity(play, 140, CEIL + 16, 60, 70, 0.4); windowCity(play, 300, CEIL + 16, 60, 70, 0);
  // the top floor: the boss's office, dark wood panels and a long window
  interiorWall(play, s3.x0, s3.x1 + TILE * 4, CEIL, s3.y0, 64, { wall: hex('#2a2024'), wain: hex('#3a2420'), wainH: 22, panel: 40, conduit: false });
  windowCity(play, 620, CEIL + 10, 220, 34, 0.25);
  // the stairwell up the right side: bare concrete, floor numbers stencilled, a standpipe
  for (let y = CEIL; y < B; y++) for (let x = s1.x1; x < WR; x++) { if (y < s1.y0 && x < s3.x1 + 32 && y > s3.y1) continue; play.px(x, y, shade(hex('#2a2a2e'), (0.75 + grime(x, y, 13) * 0.3) * (y % 40 === 0 ? 0.7 : 1))); }
  for (let y = CEIL; y < s3.y1; y++) for (let x = s3.x1; x < s1.x1; x++) play.px(x, y, shade(hex('#2a2a2e'), 0.75 + grime(x, y, 13) * 0.3));
  for (const [t, y] of [['B1', 452], ['1', 330], ['2', 200], ['3', 70]]) stencil(play, t, 1240, y, 2, hex('#7a7468'), 150);
  vPipe(play, WR - 6, CEIL + 4, B, hex('#6a1e1e'), 3);
  hoseCabinet(play, 1196, 300);
  // the back stairs (left): bare block wall, the open back door with rain behind it
  for (let y = s2.y1; y < B; y++) for (let x = TILE; x < hole.x0; x++) {
    // painted block: pale grey-green below the dado line, grey above, mortar courses
    const low = y > ent.y0 - 2 + (x - ent.x1) * 0.55 + 20;
    let c = shade(low ? hex('#2c3a34') : hex('#34343a'), (0.78 + grime(x, y, 15) * 0.3) * (y % 8 === 0 || (x + ((y >> 3) % 2) * 8) % 16 === 0 ? 0.72 : 1));
    if (Math.abs(y - (ent.y0 - 2 + (x - ent.x1) * 0.55 + 20)) < 1) c = shade(P.amber, 0.4);
    play.px(x, y, c);
  }
  for (let y = hole.y0; y < hole.y1; y++) for (let x = hole.x0; x < hole.x1; x++) play.px(x, y, shade(hex('#26262a'), 0.7 + grime(x, y, 17) * 0.3)); // the stair well through the hall floor
  stencil(play, 'B', 150, 300, 4, hex('#8a8270'), 120); play.line(140, 340, 196, 370, hex('#8a8270'), 110); play.line(196, 370, 188, 362, hex('#8a8270'), 110); play.line(196, 370, 186, 371, hex('#8a8270'), 110);
  mailboxes(play, 76, ent.y0 - 44); noticeBoard(play, 230, 300);
  play.rect(110, s2.y1 + 2, 50, 3, P.steelD); for (let i = 0; i < 46; i++) { play.px(112 + i, s2.y1 + 5, hex('#d8e8e0')); play.aux(112 + i, s2.y1 + 5, 0, 200); }
  lights.push({ x: 135, y: s2.y1 + 10, radius: 140, ...rgb(LIGHT.cool, 0.7), haze: 0.5, cone: 0.6, dirX: 0, dirY: 1, flicker: 0.03 });
  cageLamp(play, 260, 420, true); lights.push({ x: 260, y: 426, radius: 90, ...rgb(LIGHT.lamp, 0.7), haze: 0.4 });
  cageLamp(play, 140, 440, true); lights.push({ x: 140, y: 446, radius: 80, ...rgb(LIGHT.lamp, 0.6), haze: 0.4, baked: true }); // stair lamps
  cageLamp(play, 200, s2.y1 + 30, true); lights.push({ x: 200, y: s2.y1 + 36, radius: 80, ...rgb(LIGHT.lamp, 0.6), haze: 0.4, baked: true });
  for (let y = ent.y0 - 32; y < ent.y0; y++) for (let x = TILE; x < TILE + 22; x++) play.aux(x, y, 0, 40); // the street's glow through the back door
  lights.push({ x: TILE + 14, y: ent.y0 - 14, radius: 90, ...rgb(LIGHT.cool, 0.5), haze: 0.4, baked: true });
  for (let y = ent.y0 - 32; y < ent.y0; y++) for (let x = TILE; x < TILE + 22; x++) { play.px(x, y, shade(hex('#20242c'), 0.6 + hash2(x, y) * 0.1)); play.set(x, y, P.glass, 60); }
  play.rect(TILE + 22, ent.y0 - 34, 2, 34, P.steelL); play.rect(TILE, ent.y0 - 34, 24, 2, P.steelD);
  for (let k = 0; k < 4; k++) stairFlight(play, [72, 128, 184][Math.min(k, 2)] + 4, [384, 416, 448][Math.min(k, 2)], [128, 184, 240][Math.min(k, 2)], [416, 448, 480][Math.min(k, 2)]);

  // -- solids -------------------------------------------------------------------------------------------------
  concreteSolids(room, S, hex('#2a2628'));
  // floor finishes: basement paint, storey-1 linoleum, hall dark wood with a lacquer border, top-floor carpet
  const finish = (b, fn) => { for (let y = b.y0; y < b.y0 + 6; y++) for (let x = b.x0; x < b.x1; x++) if (S.solidPx(x, y)) play.px(x, y, fn(x, y - b.y0)); };
  finish(f0, (x, d) => shade(hex('#3a3a3e'), 0.7 + hash2(x >> 3, d) * 0.2));
  finish(s1, (x, d) => shade(d < 3 ? hex('#4a4a3e') : hex('#2a2a26'), 0.8 + ((x >> 3) % 2) * 0.1));
  finish(s2, (x, d) => d < 4 ? shade(P.wood, 0.75 + hash2(x >> 4, d) * 0.2) : shade(P.lacq, 0.7));
  finish(s3, (x, d) => d < 4 ? shade(hex('#4a1a1e'), 0.8 + hash2(x >> 1, d) * 0.15) : shade(P.gold, 0.45));
  // the mezzanine: a lacquered balcony slab with a gold fascia; the safes: a stack of steel safes and cabinets
  for (let y = mezz.y0; y < mezz.y1; y++) for (let x = mezz.x0; x < mezz.x1; x++) play.px(x, y, shade(y - mezz.y0 < 2 ? P.gold : P.lacqD, y - mezz.y0 < 2 ? 0.7 : 0.9 + hash2(x, y) * 0.1));
  safeStack(play, safe.x0, safe.y0, safe.x1, safe.y1);
  // shutter lintels: steel box beams
  for (const L0 of [linB, linS]) for (let y = L0.y0; y < L0.y1; y++) for (let x = L0.x - 2; x < L0.x + TILE + 2; x++) play.px(x, y, shade(P.steel, x === L0.x - 2 ? 1.3 : 0.75 + hash2(x, y) * 0.1));
  edges(room, S, { lip: hex('#8a7a70'), skip: (x, y) => y < 4 || (y === mezz.y0 / TILE && x >= mezz.x0 / TILE && x < mezz.x1 / TILE) });
  railing(play, mezz.x0, mezz.x1, mezz.y0, 10, P.lacqL);
  for (let x = mezz.x0; x < mezz.x1; x++) play.px(x, mezz.y0, shade(P.gold, 1.1));

  // -- the basement: the cash cage (mesh, pallets of bagged cash), the garage with a car, cage lamps -----------
  const CG0 = 300, CG1 = 600;
  for (let y = s1.y1 + 6; y < B; y++) for (let x = CG0; x < CG1; x++) if ((x + y) % 4 === 0 || (x - y) % 4 === 0) play.px(x, y, hex('#3a3c44'), 180);
  for (let x = CG0; x < CG1; x += 50) play.rect(x, s1.y1 + 4, 2, B - s1.y1 - 4, P.steelL);
  const Q = prop(play);
  for (const px0 of [330, 420, 520]) { Q.rect(px0, B - 4, 40, 4, P.woodL); for (let k = 0; k < 5; k++) bagAt(Q, px0 + k * 8, B - 4, 9, 8 + (k % 2) * 2, px0 + k, false); for (let k = 0; k < 3; k++) bagAt(Q, px0 + 6 + k * 9, B - 12, 8, 7, px0 + k + 9, false); }
  stencil(play, '$$$', 440, s1.y1 + 18, 2, hex('#8a7a30'), 130);
  sedan(play, 860, B);
  for (const lx of [360, 560, 760, 960, 1140]) { cageLamp(play, lx, s1.y1 + 6, true); lights.push({ x: lx, y: s1.y1 + 12, radius: 120, ...rgb(LIGHT.lamp, 0.8), haze: 0.5, cone: 0.6, dirX: 0, dirY: 1 }); }
  for (let k = 0; k < 3; k++) { slatCrate(Q, 1110 + k * 16, B - 14, 14, 14, 80 + k); } duct(play, s1.x0, s1.x1, s1.y1 + 2, 8);
  floorClutter(play, 680, 1180, B, 61, { kinds: ['box', 'gap', 'crates', 'gap', 'bucket'], avoid: (x) => (x > 620 && x < 700) || (x > 840 && x < 960) || x > 1100, puddles: true, lip: hex('#8a7a70') });
  // the back stairs: a lamp over the back door, bins
  cageLamp(play, 40, ent.y0 - 44, true); lights.push({ x: 40, y: ent.y0 - 38, radius: 90, ...rgb(LIGHT.warm, 0.7), haze: 0.5 });
  bucketAt(Q, 200, B, hex('#3a5a7a')); mopBucket(play, 240, B);

  // -- storey 1: offices --------------------------------------------------------------------------------------
  const F1 = s1.y0;
  for (const dx of [380, 520, 700]) desk(play, dx, F1, dx);
  // polish (Dec 4): wall sconces down the office floor and light spilling out of an open office door
  for (let sx = 372; sx < s2.x1 - 20; sx += 110) { play.rect(sx - 2, F1 - 58, 6, 2, P.steelD); play.rect(sx - 1, F1 - 56, 4, 4, hex('#f0e0b0')); play.emit(sx - 1, F1 - 56, 4, 4, 255); lights.push({ x: sx + 1, y: F1 - 54, radius: 80, ...rgb(LIGHT.lamp, 0.6), haze: 0.4, baked: true }); }
  { const dx = 790; play.rect(dx - 2, F1 - 50, 22, 50, P.woodD); for (let y = F1 - 48; y < F1; y++) for (let x = dx; x < dx + 18; x++) { play.px(x, y, mix(hex('#e8c890'), hex('#a07040'), (y - F1 + 48) / 48)); play.aux(x, y, 0, 120); } lights.push({ x: dx + 9, y: F1 - 20, radius: 90, ...rgb(LIGHT.warm, 0.7), haze: 0.5, baked: true }); }
  filing(play, 470, F1); filing(play, 484, F1); copier(play, 600, F1); waterCooler(play, 760, F1);
  whiteboard(play, 400, F1 - 70, 50, 28, 7); noticeBoard(play, 560, F1 - 64); wallClock(play, 640, F1 - 72);
  for (const lx of [440, 620, 760]) { const lp = pendant(play, lx, s2.y1 + 26, s2.y1); lights.push({ x: lp.x, y: lp.y, radius: 150, ...rgb(LIGHT.lamp, 0.85), haze: 0.5, cone: 0.35, dirX: 0, dirY: 1 }); }
  // the atrium: a red banner on the glass, a planter, the stair drawn between the landings, a lantern chandelier
  banner(play, 1100, s3.y1 + 30, 24, 90, 3);
  for (const [x0, y0, x1, y1] of [[904, 320, 912, 288], [968, 288, 976, 256], [1032, 256, 1040, 224]]) { play.line(x0, y0, x1 + 4, y1, P.steelD); play.line(x0, y0 + 3, x1 + 4, y1 + 3, shade(P.steelD, 0.8)); }
  stairFlight(play, s1.x0 + 520, F1, 848, 320);
  plant(play, 1140, F1, 7, 1); plant(play, 820, F1, 8, 0.9);
  for (const lx of [940, 1010]) lantern(play, lx, s3.y1 + 40, s3.y1);
  lights.push({ x: 975, y: s3.y1 + 46, radius: 150, ...rgb(LIGHT.red, 0.6), haze: 0.6 });
  lights.push({ x: 1000, y: s3.y1 + 90, radius: 200, ...rgb(LIGHT.cool, 0.45), haze: 0.5 }); // the city through the glass

  // -- the hall: counting tables, lanterns, the shrine, a huge red neon over the stair hole ---------------------
  const FH = s2.y0;
  for (const [a, b] of [[380, 440], [600, 680]]) { countingTable(play, a, b, FH); seated(play, a - 8, FH, a); seated(play, b + 8, FH, b); }
  for (const tx of [410, 640]) { const lp = pendant(play, tx, s3.y1 + 30, s3.y1); lights.push({ x: lp.x, y: lp.y, radius: 120, ...rgb(LIGHT.lamp, 0.95), haze: 0.6, cone: 0.35, dirX: 0, dirY: 1 }); }
  shrineSmall(play, 30, FH); lights.push({ x: 50, y: FH - 24, radius: 70, ...rgb(LIGHT.red, 0.8), haze: 0.4 });
  for (const lx of [100, 180, 260, 360]) { lantern(play, lx, CEIL + 50, CEIL); lights.push({ x: lx, y: CEIL + 50, radius: 70, ...rgb(LIGHT.red, 0.6), haze: 0.4, baked: true }); }
  // polish (Dec 4): paper-screen windows lit from the rooms behind the hall, sconces under the mezzanine
  for (const wx of [40, 380, 700]) { const wy = wx === 700 ? s3.y1 + 14 : CEIL + 110; for (let j = 0; j < 30; j++) for (let i = 0; i < 26; i++) { const fr = i % 9 === 0 || j % 10 === 0; play.px(wx + i, wy + j, fr ? P.woodD : mix(hex('#e0c890'), hex('#b08850'), j / 30)); if (!fr) play.aux(wx + i, wy + j, 0, 110); } lights.push({ x: wx + 13, y: wy + 15, radius: 80, ...rgb(LIGHT.warm, 0.6), haze: 0.4, baked: true }); }
  for (const sx of [96, 200]) { play.rect(sx, mezz.y1 + 8, 4, 6, P.gold); play.rect(sx + 1, mezz.y1 + 9, 2, 4, P.warm); play.emit(sx + 1, mezz.y1 + 9, 2, 4, 255); lights.push({ x: sx + 2, y: mezz.y1 + 12, radius: 70, ...rgb(LIGHT.warm, 0.7), haze: 0.4, baked: true }); }
  const hallSign = bigSign(play, 240, CEIL + 8, 4, 29, P.jadeTube, P.jadeGlow);
  lights.push({ x: 252, y: CEIL + 50, radius: 160, ...rgb(LIGHT.jade, 0.7), haze: 0.7 });
  for (let k = 0; k < 3; k++) photoFrame(play, 110 + k * 22, mezz.y0 - 40, 14, 16);
  hangScroll(play, 60, CEIL + 40, 5);
  // the live arcs: a ripped-out feed hanging from the slab above, junction box, scorch marks
  junctionBox(play, arcs.x0 + 2, arcs.y0 + 2);
  for (let j = 0; j < 20; j++) for (let i = -6; i < 22; i++) if (hash2(arcs.x0 + i, j) < 0.3 - j * 0.012) play.px(arcs.x0 + i, FH - 1 - j, hex('#0e0c0c'), 140);
  hazardStripes(play, arcs.x0 - 6, FH - 3, arcs.x1 - arcs.x0 + 12, 3);
  lights.push({ x: (arcs.x0 + arcs.x1) >> 1, y: arcs.y0 + 40, radius: 80, ...rgb(LIGHT.cool, 0.9), haze: 0.8, flicker: 0.12 });

  // -- the top floor: the boss's desk, a safe, a fish tank, a pendant --------------------------------------------
  const FT = s3.y0;
  const QD = prop(play);
  QD.rect(700, FT - 16, 70, 2, P.woodL); QD.rect(702, FT - 14, 66, 14, P.woodD); for (let x = 708; x < 764; x += 18) QD.rect(x, FT - 11, 12, 8, shade(P.wood, 0.8));
  QD.rect(726, FT - 22, 14, 6, hex('#2a2a30')); QD.rect(727, FT - 21, 12, 4, hex('#3a6a8a')); play.aux(727, FT - 21, 0, 60);
  chairBack(play, 760, FT);
  { const AQ = { x: 920, y: FT - 40, w: 40, h: 24 }; play.rect(AQ.x - 2, AQ.y - 2, AQ.w + 4, AQ.h + 4, hex('#141218')); for (let j = 0; j < AQ.h; j++) for (let i = 0; i < AQ.w; i++) { play.px(AQ.x + i, AQ.y + j, mix(hex('#2a8a74'), hex('#0e3a30'), j / AQ.h)); play.aux(AQ.x + i, AQ.y + j, 0, 60 - j); } play.rect(AQ.x - 2, AQ.y + AQ.h + 2, AQ.w + 4, FT - AQ.y - AQ.h - 2, P.woodD); lights.push({ x: AQ.x + 20, y: AQ.y + 12, radius: 70, ...rgb(LIGHT.jade, 0.6), haze: 0.4 }); }
  for (const tx of [560, 1060]) { const lp = pendant(play, tx, CEIL + 26, CEIL); lights.push({ x: lp.x, y: lp.y, radius: 110, ...rgb(LIGHT.lamp, 0.8), haze: 0.5, cone: 0.35, dirX: 0, dirY: 1 }); }
  vase(play, 500, FT, 16); vase(play, 1110, FT, 14);
  // the fire stairs and the exit: cage lamps, the exit sign over the fire door
  for (const ly of [130, 260, 400]) { cageLamp(play, 1230, ly, true); lights.push({ x: 1230, y: ly + 6, radius: 80, ...rgb(LIGHT.lamp, 0.65), haze: 0.4 }); }
  exitSign(play, 1244, 34); lights.push({ x: 1262, y: 70, radius: 70, ...rgb(LIGHT.green, 0.8), haze: 0.5 });
  for (let y = 48; y < 96; y++) play.rect(WR, y, TILE, 1, hex('#101418'));

  // front: cable bundles under the slabs, a dangling bulb
  front.cable(TILE, s2.y1 + 3, hole.x0 - 4, s2.y1 + 5, 4, P.cable);
  front.cable(s1.x0 + 40, s1.y1 + 3, s1.x1 - 40, s1.y1 + 4, 6, P.cable);

  Object.assign(room, {
    far: cityFar(S.fw, S.fh, 71), mid: cityMid(S.mw, S.mh, 73), play, front, farP: S.farP, midP: S.midP,
    ambient: [0.17, 0.155, 0.18], sky: [0.01, 0.01, 0.014], indoor: true, lights: [],
  });
  const dead = hallSign.cells[1];
  bakeLights(play, lights);
  lights.splice(0, lights.length, ...lights.filter((l) => !l.baked));
  room.hooks = hooksFor(room, {
    lights, hazardStyle: (z) => (z.arc ? 'arc' : 'wire'),
    drawDyn(api, dyn, cam, t) {
      const off = Math.sin(t * 1.1) > 0.7 && hash2(Math.floor(t * 9), 4) > 0.3;
      if (off) for (const [x, y] of dead) { const sx = x - cam.x, sy = y - cam.y; if (inView(sx, sy)) { dyn.px(sx, sy, [20, 60, 44]); dyn.aux(sx, sy, 0, 0); } }
      for (let k = 0; k < 3; k++) drip(dyn, 330 + k * 300 - cam.x, s1.y1 + 2 - cam.y, B - s1.y1 - 2, t * 0.7 + k * 0.4, k + 5);
      void r;
    },
  });
  return room;
}

function safeStack(L, x0, y0, x1, y1) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const j = (y - y0) % 16, i = x - x0;
    let c = shade(P.steel, 0.75 + hash2(x >> 1, y) * 0.1);
    if (j === 0) c = shade(P.steelL, 1.1); else if (j === 15) c = P.steelD;
    if (i === 0) c = shade(P.steelL, 0.9); else if (i === x1 - x0 - 1) c = P.steelD;
    L.px(x, y, c);
  }
  for (let y = y0 + 8; y < y1; y += 16) { const cx = (x0 + x1) >> 1; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j <= 9) L.px(cx + i, y + j, i * i + j * j > 6 ? P.steelD : shade(P.steelL, 1.1)); L.px(cx, y - 2, hex('#e0e0d0')); L.rect(x0 + 3, y - 2, 2, 5, P.gold); }
}
function countingTable(L, a, b, floor) {
  const Q = prop(L);
  Q.rect(a, floor - 14, b - a, 2, P.feltD); Q.rect(a, floor - 12, b - a, 3, P.lacq); for (const lx of [a + 2, b - 4]) Q.rect(lx, floor - 9, 2, 9, P.woodD);
  for (let x = a + 4; x < b - 6; x += 7) { const h = 2 + Math.floor(hash2(x, floor) * 4); for (let j = 0; j < h; j++) Q.rect(x, floor - 15 - j, 5, 1, j % 2 ? hex('#6a7a5a') : hex('#8a9a72')); Q.rect(x + 2, floor - 15 - h, 1, h, hex('#c0a060')); }
  Q.rect(((a + b) >> 1) - 4, floor - 18, 8, 4, hex('#2a2a30')); Q.rect(((a + b) >> 1) - 3, floor - 17, 6, 1, hex('#5ae08a')); L.aux(((a + b) >> 1) - 3, floor - 17, 0, 160); // a cash counter
}
function sedan(L, x, floor) {
  const Q = prop(L), body = hex('#2a2e3a'), w = 80;
  for (let i = 0; i < w; i++) {
    const t = i / w, roof = t > 0.25 && t < 0.72 ? 22 : t > 0.12 && t < 0.86 ? 13 : 10;
    for (let j = 0; j < roof; j++) {
      const y = floor - 6 - j;
      let c = shade(body, 0.8 + (j === roof - 1 ? 0.5 : 0) + hash2(x + i, y) * 0.08);
      if (j >= 13 && j < roof - 2 && t > 0.28 && t < 0.69 && Math.abs(t - 0.48) > 0.012) c = shade(P.glass, 1.6);
      if (j === 6) c = shade(body, 1.25);
      Q.px(x + i, y, c);
    }
  }
  for (const wx of [x + 16, x + 62]) for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const d = i * i + j * j; if (d <= 36) Q.px(wx + i, floor - 6 + j, d <= 6 ? hex('#5a5a62') : hex('#0e0e12')); }
  Q.rect(x + w - 3, floor - 14, 3, 3, hex('#ffe0a0')); L.emit(x + w - 3, floor - 14, 3, 3, 120);
  Q.rect(x, floor - 14, 2, 3, hex('#a02020')); L.aux(x, floor - 14, 0, 100);
}

// t7 Pagoda Roofs: back outside. The den block (its roof with the dead sign mast, the gambling den inside it), the
// scaffold beside it, the street, the pagoda sign tower, the live pit in the alley, the stepped roofs of the last
// block and the stair hut door out (top right).
function dressT7(room) {
  const S = setup(room, 0.22, 0.5);
  const { play, front } = S;
  const lights = [];
  const st = box4('t7', 'street'), den = box4('t7', 'den'), dr = box4('t7', 'denRoom'), mast = box4('t7', 'mast'), pag = box4('t7', 'pagoda');
  const pit = box4('t7', 'pit'), blk = box4('t7', 'block'), sp2 = box4('t7', 'step2'), sp3 = box4('t7', 'step3'), edge = box4('t7', 'edge');
  const ST = st.y0, SC0 = 432, SC1 = 680;
  const boards = T_GEO.t7.pieces.filter((p) => p[0] === '=').map((p) => ({ x0: px(p[1]), x1: px(p[2] + 1), y: px(p[3]) }));

  // -- background ---------------------------------------------------------------------------------------------
  bgFacade(play, den.x1, 90, pag.x0, ST, 81, { lit: 0.06, base: hex('#242128'), step: 28 }); // the block behind the scaffold
  parapet(play, den.x1, pag.x0, 90, 6); roofTank(play, 640, 90, 24, 16); antenna(play, 560, 30, 90);
  bgFacade(play, pag.x1, 200, blk.x0, ST, 82, { lit: 0.02, base: hex('#1a181c'), step: 40 }); // the alley's back wall
  for (const y of [230, 290, 350]) play.cable(pag.x1, y, blk.x0, y + 8, 6, P.cable);
  // the stair hut on the top step: a taller hut behind the edge, the door open, warm light inside, exit sign over it
  for (let y = 0; y < sp3.y0; y++) for (let x = 1290; x < room.w; x++) play.px(x, y, shade(hex('#2c2628'), (0.78 + grime(x, y, 19) * 0.3) * (x === 1290 ? 1.4 : 1)));
  play.rect(1288, 0, room.w - 1288, 3, shade(P.lip, 0.8));
  for (let y = edge.y1 + 2; y < sp3.y0; y++) for (let x = 1318; x < edge.x0; x++) { play.px(x, y, mix(hex('#3a2a22'), hex('#c09060'), (x - 1318) / (edge.x0 - 1318))); play.aux(x, y, 0, 50); }
  play.rect(1316, edge.y1, 2, sp3.y0 - edge.y1, P.steelL); play.rect(1316, edge.y1, edge.x0 - 1316, 2, P.steelD);
  exitSign(play, 1322, edge.y1 - 14); lights.push({ x: 1334, y: edge.y1 + 10, radius: 80, ...rgb(LIGHT.green, 0.8), haze: 0.5 });
  // the dead sign mast on the den roof
  const MX = mast.x0 - 10;
  for (let y = 0; y < den.y0; y++) { play.px(MX, y, P.steel); play.px(MX + 3, y, P.steelD); if (y % 6 === 0) play.line(MX, y, MX + 3, y + 5, P.steelD); }
  play.rect(MX - 2, 4, mast.x1 - MX + 12, 3, P.steel); play.rect(MX - 2, 4, mast.x1 - MX + 12, 1, P.steelL);
  play.rect(mast.x1 + 4, 0, 24, 58, hex('#121014')); for (let j = 0; j < 54; j++) for (let i = 0; i < 20; i++) play.px(mast.x1 + 6 + i, 2 + j, shade(hex('#14282a'), 0.6 + bayer(i, j) * 0.3));
  for (let k = 0; k < 2; k++) hanzi((qx, qy) => play.px(mast.x1 + 8 + qx * 2, 8 + k * 22 + qy * 2, hex('#2a5a4a')), 0, 0, 71 + k);
  junctionBox(play, MX - 4, den.y0 - 22); hazardStripes(play, mast.x0 - 4, den.y0 - 3, mast.x1 - mast.x0 + 8, 3);
  lights.push({ x: (mast.x0 + mast.x1) >> 1, y: 80, radius: 90, ...rgb(LIGHT.cool, 0.9), haze: 0.9, flicker: 0.12 });
  // the den: red wallpaper, a gold dado, mahjong tables and players, lanterns, a bead curtain at the back, an altar
  for (let y = dr.y0; y < dr.y1; y++) for (let x = dr.x0; x < dr.x1; x++) {
    let c = shade(hex('#3a1418'), (0.78 + grime(x, y, 21) * 0.3) * (0.9 + hash2(x, y) * 0.1));
    if ((x >> 3) % 2 === 0 && (y >> 3) % 2 === 0 && hash2(x >> 3, y >> 3) > 0.5) c = shade(c, 1.15); // the paper's pattern
    if (y >= dr.y1 - 20) c = shade(P.woodD, 0.8 + hash2(x, y) * 0.15);
    if (y === dr.y1 - 20) c = shade(P.gold, 0.7);
    play.px(x, y, c);
  }
  for (let x = dr.x0; x < dr.x1; x++) { play.px(x, dr.y0, hex('#120e0c')); play.px(x, dr.y0 + 1, P.lacq); play.px(x, dr.y0 + 2, shade(P.gold, 0.6)); }
  for (let x = dr.x0 + 2; x < dr.x0 + 20; x += 2) for (let y = dr.y0 + 4; y < dr.y1 - 2; y++) if ((y + x) % 3) play.px(x, y, (y >> 1) % 3 ? hex('#8a2a2a') : P.gold, 200); // bead curtain
  shrineSmall(play, dr.x0 + 30, dr.y1); lights.push({ x: dr.x0 + 52, y: dr.y1 - 24, radius: 60, ...rgb(LIGHT.red, 0.8), haze: 0.4 });
  for (const [a, b] of [[120, 160], [220, 260]]) { seated(play, a - 10, dr.y1, a); seated(play, b + 10, dr.y1, b); const Qm = prop(play); Qm.rect(a, dr.y1 - 13, b - a, 3, P.felt); Qm.rect(a, dr.y1 - 10, b - a, 4, P.lacq); Qm.rect(a + 2, dr.y1 - 6, 2, 6, P.woodD); Qm.rect(b - 4, dr.y1 - 6, 2, 6, P.woodD); for (let k = a + 4; k < b - 4; k += 4) { Qm.rect(k, dr.y1 - 16, 3, 3, P.ivory); Qm.px(k + 1, dr.y1 - 15, (k >> 2) % 2 ? hex('#a03030') : hex('#2e6a48')); } }
  for (const lx of [140, 240]) { const lp = pendant(play, lx, dr.y0 + 22, dr.y0 + 3, hex('#5a1a1c')); lights.push({ x: lp.x, y: lp.y, radius: 100, ...rgb(LIGHT.warm, 0.9), haze: 0.6, cone: 0.4, dirX: 0, dirY: 1 }); }
  for (const lx of [70, 190, 300, 340]) lantern(play, lx, dr.y0 + 14, dr.y0 + 3);
  { const tv = { x: 290, y: dr.y0 + 12 }; play.rect(tv.x, tv.y, 22, 14, hex('#141216')); for (let j = 1; j < 13; j++) for (let i = 1; i < 21; i++) { play.px(tv.x + i, tv.y + j, mix(hex('#3a6a8a'), hex('#8ab0c0'), hash2(i, j))); play.aux(tv.x + i, tv.y + j, 0, 90); } }

  // -- solids -------------------------------------------------------------------------------------------------
  concreteSolids(room, S);
  // the den block: an older tenement face (windows, AC units), a shuttered shop at street level, a red blade sign
  towerFacade(play, den.x0, den.y0, den.x1, dr.y0, 41);
  towerFacade(play, den.x0, dr.y1 + 6, den.x1, ST, 42, (x, y) => y > ST - 60);
  for (let y = dr.y1; y < dr.y1 + 6; y++) for (let x = den.x0; x < den.x1; x++) play.px(x, y, y === dr.y1 ? shade(P.wood, 1.1) : shade(P.woodD, 0.8));
  for (const [sx, sw] of [[24, 90], [140, 100], [262, 80]]) {
    play.rect(sx - 2, ST - 46, sw + 4, 46, hex('#141216'));
    for (let y = ST - 44; y < ST; y++) for (let x = sx; x < sx + sw; x++) play.px(x, y, shade(C.shutter, ((y - ST) % 3 === 0 ? 1.15 : 0.85) * (0.85 + grime(x, y, 4) * 0.25)));
    hanziBoardT(play, sx + 6, ST - 60, sw - 12, 11, sx, sx === 140 ? hex('#3a1416') : hex('#14302a'), hex('#8a7a6a'));
    graffiti(play, sx + 6, ST - 20, sw - 14, sx);
  }
  const blade = bladeSign(play, den.x1 + 6, den.y0 + 20, 12, 52, 91, P.redTube, P.redGlow);
  lights.push({ x: den.x1 + 12, y: den.y0 + 46, radius: 90, ...rgb(LIGHT.red, 0.7), haze: 0.6 });
  // the pagoda sign tower: lacquered storeys under small upturned eaves, a jade sign down its face
  for (let y = pag.y0; y < pag.y1; y++) for (let x = pag.x0; x < pag.x1; x++) {
    const j = (y - pag.y0) % 64, i = x - pag.x0;
    let c = shade(P.lacq, (0.7 + grime(x, y, 25) * 0.3) * (i < 3 ? 1.4 : i > pag.x1 - pag.x0 - 4 ? 0.6 : 1));
    if (j < 8) { c = shade(hex('#2a2e2c'), (j === 0 ? 1.6 : 0.8 + (j % 2) * 0.15)); if (i < 4 + (8 - j) || i > pag.x1 - pag.x0 - 5 - (8 - j)) c = shade(hex('#3a4a44'), 1.2); } // eave tiles
    if (j === 8) c = shade(P.gold, 0.7);
    play.px(x, y, c);
  }
  const jade = bigSign(play, pag.x0 + 24, pag.y0 + 30, 9, 13, P.jadeTube, P.jadeGlow);
  lights.push({ x: pag.x0 + 36, y: pag.y0 + 80, radius: 180, ...rgb(LIGHT.jade, 0.75), haze: 0.7 });
  lights.push({ x: pag.x0 + 36, y: pag.y0 + 180, radius: 150, ...rgb(LIGHT.jade, 0.6), haze: 0.6, flicker: 0.03 });
  // the last block: tower cladding, a penthouse on the step, the stair hut on the top step
  towerFacade(play, blk.x0, blk.y0, blk.x1, blk.y1, 43);
  towerFacade(play, sp2.x0, sp2.y0, sp2.x1, sp2.y1, 44);
  for (let y = sp3.y0; y < sp3.y1; y++) for (let x = sp3.x0; x < sp3.x1; x++) play.px(x, y, shade(hex('#2c2628'), 0.78 + grime(x, y, 19) * 0.3));
  for (const wx of [1150, 1190, 1230]) towerWindow(play, wx, sp2.y0 + 10, wx === 1190 ? 'warm' : 'dark', wx);
  lights.push({ x: 1195, y: sp2.y0 + 16, radius: 70, ...rgb(LIGHT.warm, 0.6), haze: 0.4 });
  // the pit: the alley's broken paving, exposed feeds, warning stripes on both walls
  for (let y = pit.y0 - 2; y < ST; y++) for (let x = pit.x0; x < pit.x1; x++) play.px(x, y, shade(hex('#0e0c10'), 0.8 + hash2(x, y) * 0.3));
  hazardStripes(play, pag.x1 - 6, pit.y0 - 40, 6, 40); hazardStripes(play, blk.x0, pit.y0 - 40, 6, 40);
  hazardPlacard(play, (pit.x0 + pit.x1) >> 1, pit.y0 - 70);
  lights.push({ x: (pit.x0 + pit.x1) >> 1, y: pit.y0 - 4, radius: 90, ...rgb(LIGHT.red, 0.8), haze: 0.7, flicker: 0.08 });
  edges(room, S, { skip: (x, y) => y === 0 });

  // -- the scaffold: poles, braces, netting; boards as wooden planks on steel ledgers -----------------------------
  for (let x = SC0; x <= SC1; x += 62) for (let y = 176; y < ST; y++) { play.px(x, y, hex('#4a4a52')); play.px(x + 1, y, hex('#2a2a30')); if (y % 32 === 0) { play.rect(x - 2, y, 6, 2, hex('#6a6a72')); } }
  for (let x = SC0; x < SC1; x += 62) for (let y = 192; y < ST - 32; y += 64) play.line(x, y + 4, x + 62, y + 60, hex('#3a3a42'));
  for (let j = 0; j < 150; j++) for (let i = 0; i < 70; i++) if ((i + j) % 3 === 0 || (i - j) % 3 === 0) play.px(SC1 - 70 + i, 196 + j, hex('#1c3a2c'), 150);
  for (const b of boards) {
    for (let x = b.x0; x < b.x1; x++) {
      const seam = (x - b.x0) % 24 === 0;
      play.px(x, b.y, shade(hex('#8a6a44'), 0.9 + hash2(x >> 3, b.y) * 0.25)); play.px(x, b.y + 1, shade(hex('#6a4a2e'), seam ? 0.5 : 1));
      play.px(x, b.y + 2, shade(hex('#4a3422'), seam ? 0.5 : 0.9)); play.px(x, b.y + 3, hex('#1e1812'));
      play.px(x, b.y + 5, shade(hex('#5a5a62'), 0.9)); play.px(x, b.y + 6, hex('#2a2a30')); // the steel ledger under the planks
    }
    for (let x = b.x0 + 4; x < b.x1; x += 31) play.rect(x, b.y + 4, 2, 4, hex('#3a3a42')); // couplers
  }
  hanziBoardT(play, SC0 + 70, 280, 60, 16, 7, hex('#2a2a32'), hex('#8a7a6a'));
  for (const [lx, ly] of [[SC0 + 4, 230], [SC0 + 4, 330]]) { cageLamp(play, lx, ly, true); lights.push({ x: lx, y: ly + 6, radius: 90, ...rgb(LIGHT.lamp, 0.75), haze: 0.5 }); }
  floorClutter(play, SC0, SC1, boards.find((b) => b.y === 256).y, 33, { kinds: ['bucket', 'gap', 'box', 'gap', 'gap'], puddles: false });

  // -- rooftops and the street ---------------------------------------------------------------------------------
  parapet(play, den.x0, MX - 30, den.y0, 4); roofTank(play, 60, den.y0, 22, 14); acBox(play, 260, den.y0 - 14, 7, true); acBox(play, 300, den.y0 - 14, 8, false);
  pipeRun(play, 240, den.x1 - 4, den.y0 - 6, hex('#36383e'), 3);
  floorClutter(play, blk.x0 + 10, sp2.x0 - 10, blk.y0, 34, { kinds: ['bags', 'box', 'gap', 'gap', 'bucket'] });
  for (let k = 0; k < 3; k++) acBox(play, 1140 + k * 18, sp2.y0 - 14, 50 + k, k === 1);
  dish(play, 1300, sp3.y0); antenna(play, 1250, 40, sp2.y0);
  railing(play, blk.x0 + 2, blk.x0 + 40, blk.y0, 10);
  for (const lx of [600, 1000]) lights.push(...streetLamp(play, lx, ST));
  floorClutter(play, 360, pag.x0 - 4, ST, 35, { avoid: (x) => x > 590 && x < 612 });
  floorClutter(play, blk.x0 + 4, room.w - 8, ST, 36, { avoid: (x) => x > 990 && x < 1012 });
  for (let x = 0; x < room.w; x++) for (let j = 4; j < 8; j++) if (S.solidPx(x, ST + j)) play.px(x, ST + j, shade(C.asphalt, 0.8 + hash2(x >> 2, j) * 0.2));

  // front: cables strung over the alley and the street, a lantern string across the scaffold
  front.cable(den.x1 - 40, 120, pag.x0 + 10, 150, 18, P.cable);
  front.cable(pag.x1 - 10, 120, blk.x0 + 60, 110, 8, P.cable);

  Object.assign(room, {
    far: cityFar(S.fw, S.fh, 101), mid: cityMid(S.mw, S.mh, 103), play, front, farP: S.farP, midP: S.midP,
    ambient: [0.15, 0.13, 0.165], sky: [0.012, 0.01, 0.016], indoor: false, rain: 1, lights: [],
  });
  const dead = jade.cells[4];
  room.hooks = hooksFor(room, {
    lights, hazardStyle: (z) => (z.arc ? 'arc' : 'wire'),
    drawDyn(api, dyn, cam, t) {
      const off = Math.sin(t * 1.5) > 0.6 && hash2(Math.floor(t * 11), 6) > 0.3;
      if (off) for (const [x, y] of dead) { const sx = x - cam.x, sy = y - cam.y; if (inView(sx, sy)) { dyn.px(sx, sy, [20, 60, 44]); dyn.aux(sx, sy, 0, 0); } }
      if (hash2(Math.floor(t * 5), 8) > 0.88) for (const cell of blade) for (const [x, y] of cell) { const sx = x - cam.x, sy = y - cam.y; if (inView(sx, sy)) { dyn.px(sx, sy, [90, 30, 34]); dyn.aux(sx, sy, 0, 0); } }
      for (const b of boards) if (b.x1 - b.x0 > 60) for (let k = 0; k < 2; k++) drip(dyn, b.x0 + 20 + k * 120 - cam.x, b.y + 3 - cam.y, 28, t + k * 0.6 + b.y * 0.01, k + b.y);
      for (let k = 0; k < 4; k++) drip(dyn, dr.x1 - 4 - cam.x, dr.y0 + k * 2 - cam.y, ST - dr.y0, t * 0.9 + k * 0.4, k + 90);
    },
  });
  return room;
}
