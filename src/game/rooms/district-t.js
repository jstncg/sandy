// Triad Tower district art (t1 Tower Face, t2 Tower Stairs, t3 Jade Hall, t4 Chute Escape).
// Built for docs/DISTRICT-BUILD.md: the gameplay data comes baked from docs/blockouts/t*.txt; this file only paints it.
// Look: the approved moody, low-key rainy neon pixel art. Red and jade neon, interior lamps, 1-3 key lights per
// screen, everything else falls to near-black, every walkable top has a lit lip. Lights are culled to the camera in
// hooks.lights so tall rooms can carry many sources without passing the renderer's 24-light limit.
import { TILE, W, H, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer, drawText } from '../../engine/painter.js';
import { C, hanzi, hangulSyllable, scribble, window_, acBox, drainPipe, meterBox, poster, laundry, streak, crate, sign as bladeSign } from './market.js';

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
  return { play: createLayer(w, h), front: createLayer(w, h), farP, midP, fw, fh, mw, mh, T, solidPx };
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
  const L = createLayer(w, h), r = rng(seed);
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
  const L = createLayer(w, h), r = rng(seed);
  let x = -10;
  const minTop = opts.minTop ?? 0.05;
  while (x < w) {
    const bw = r.int(40, 110), tp = Math.floor(h * (minTop + r() * 0.35));
    if (r() < 0.12) { x += r.int(20, 50); continue; }
    const c = shade(hex('#121118'), 0.85 + r() * 0.35);
    for (let y = tp; y < h; y++) for (let i = 0; i < bw; i++) {
      let k = 0.9 + hash2(x + i, y) * 0.12;
      if (i < 1) k = 1.35; else if (i > bw - 4) k = 0.75;
      if ((y - tp) % 14 === 0) k *= 1.12;
      L.set(x + i, y, shade(c, k), 250);
    }
    for (let wy = tp + 6; wy < h - 6; wy += 14) for (let wx = x + 5; wx < x + bw - 8; wx += 10) {
      const v = hash2(wx * 3 + seed, wy * 7);
      if (v < 0.045) {
        const wc = v < 0.005 ? hex('#c04048') : v < 0.008 ? hex('#50c090') : hex('#d09860');
        for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) L.set(wx + i, wy + j, shade(wc, 0.6 + hash2(wx + i, wy + j) * 0.4 - j * 0.05), 250);
      } else for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) L.set(wx + i, wy + j, shade(c, 0.6), 250);
    }
    const E = (xx, yy, ww, hh, cc) => { for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) L.set(xx + i, yy + j, cc, 250); };
    if (r() < 0.45) { const tx = x + r.int(6, Math.max(7, bw - 24)); E(tx, tp - 14, 18, 10, shade(c, 1.15)); E(tx + 2, tp - 4, 1, 4, c); E(tx + 15, tp - 4, 1, 4, c); }
    if (r() < 0.35) { const ax = x + r.int(4, bw - 4); E(ax, tp - 22, 1, 22, shade(c, 1.2)); L.set(ax, tp - 23, hex('#ff3040'), 250); }
    if (r() < 0.3 && bw > 50) {
      const sx = x + bw - 10, sy = tp + r.int(10, 40), tc = r.pick([hex('#ff4050'), hex('#40e0a0'), hex('#ff4fc8')]);
      E(sx - 1, sy - 1, 8, 40, hex('#0e0c12'));
      for (let k = 0; k < 4; k++) hanzi((qx, qy) => L.set(qx, qy, shade(tc, 0.75), 250), sx - 0, sy + 1 + k * 9, sx + k);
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
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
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
    if (r() < 0.3 && !skip(wx, wy + 16)) acBox(L, wx - 2, wy + 17, r.int(1, 99));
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

// A grapple sign: market's blade sign with hanzi in this district's tubes (wider frame), hung from what's around it.
function neonBlade(L, cx, cy, kind, seed, vertical = true) {
  const tube = kind === 'red' ? P.redTube : P.jadeTube, glow = kind === 'red' ? P.redGlow : P.jadeGlow;
  const w = vertical ? 11 : 30, h = vertical ? 30 : 11;
  const x = Math.round(cx - w / 2), y = Math.round(cy - h / 2);
  L.rect(x - 2, y - 2, w + 4, h + 4, hex('#16141a'));
  L.rect(x - 2, y - 2, w + 4, 1, hex('#3c3640'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const edge = i === 0 || j === 0 || i === w - 1 || j === h - 1;
    L.px(x + i, y + j, edge ? shade(glow, 1.4) : shade(glow, 0.8 + 0.2 * bayer(x + i, y + j)));
    L.aux(x + i, y + j, 0, edge ? 130 : 60);
  }
  const n = vertical ? 3 : 3;
  for (let k = 0; k < n; k++) {
    const gx = vertical ? x + 2 : x + 2 + k * 9, gy = vertical ? y + 2 + k * 9 : y + 2;
    hanzi((qx, qy) => { L.px(qx, qy, tube); L.aux(qx, qy, 0, 255); }, gx, gy, seed + k);
  }
  return { x, y, w, h };
}

// Big vertical Triad sign: hanzi at 2x in red tubes, a deep panel, frame, wall brackets. Returns per-character
// tube pixels (so a hook can kill one).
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
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const g = 0.7 + grime(x, y, seed) * 0.35;
    let k = g * (0.9 + hash2(x, y) * 0.1);
    if ((y - y0) % 30 === 0) k *= 1.3; else if ((y - y0) % 30 === 1) k *= 0.6;
    if (x === x0 || x === x1 - 1) k *= x === x0 ? 1.3 : 0.6;
    L.px(x, y, shade(base, k));
  }
  for (let wy = y0 + 9; wy < y1 - 16; wy += 30) for (let wx = x0 + 8; wx < x1 - 12; wx += opts.step || 26) {
    if (r() < 0.25) continue;
    if (opts.skip && opts.skip(wx, wy)) continue;
    const lit = r() < (opts.lit ?? 0.05);
    window_(L, wx, wy, lit, r.int(1, 999));
    if (r() < 0.25) acBox(L, wx - 1, wy + 16, r.int(1, 99));
  }
  for (let k = 0; k < (x1 - x0) / 70; k++) drainPipe(L, x0 + r.int(4, Math.max(5, x1 - x0 - 6)), y0, y1);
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
  for (let j = 0; j < 8; j++) for (let i = 0; i < 20; i++) L.aux(x + i, y + j, 0, L.albedo[((y + j) * L.w + x + i) * 4 + 1] > 150 ? 220 : 50);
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
    else L.set(X, Y, P.glass, 34 + Math.floor(hash2(X, Y) * 14));
  }
  L.rect(x - 6, y + h + 4, w + 12, 2, shade(P.plaster, 1.2)); L.rect(x - 6, y + h + 6, w + 12, 1, P.concD);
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
    const vert = style === 'tube';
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
// t1 Tower Face: the canyon between the billboard and the tower, a 3-sign grapple chain to the roof.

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
  }
  // hanging dead boards on the left wall, cables across the canyon (a sign forest feel), laundry high up
  for (const [y, sag] of [[120, 20], [236, 16], [380, 26], [520, 22], [690, 18]]) play.cable(8, y, TOWER, y + 12, sag, P.cable);
  for (const [x, y] of [[40, 260], [96, 470], [30, 610]]) {
    play.rect(x - 1, y - 1, 12, 40, hex('#101014'));
    for (let k = 0; k < 4; k++) hanzi((qx, qy) => play.px(qx, qy, hex('#4a3a40')), x + 2, y + 2 + k * 9, x + k);
    play.rect(x + 13, y + 6, 6, 2, P.steelD); play.rect(x + 13, y + 30, 6, 2, P.steelD);
  }
  laundry(play, 160, 330, 136, 7); laundry(play, 170, 290, 560, 9);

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
  for (const wi of wins) if (wi.kind !== 'dark') lights.push({ x: wi.x + 5, y: wi.y + 8, radius: 46, ...rgb(wi.kind === 'red' ? LIGHT.red : wi.kind === 'jade' ? LIGHT.jade : LIGHT.warm, 0.5), haze: 0.4 });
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
  // the canyon, so it is in reach from the jade sign's back-swing and its swing carries Kit up over the roof lip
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
  // the grapple signs: S1 red on the roof mast, S2 jade off a bracket on the tower, S3 red hung on the canyon cable
  const signs = room.grapplePoints.slice().sort((a, b) => a.y - b.y);
  signs.forEach((g, i) => {
    const kind = i === 1 ? 'jade' : 'red';
    if (i === 1) { play.rect(g.x + 6, g.y - 6, TOWER - g.x - 6, 2, P.steelD); play.line(g.x + 6, g.y - 12, TOWER, g.y - 40, P.steelD); }
    if (i === 2) { play.line(g.x, g.y - 15, g.x - 30, g.y - 60, P.cable); play.line(g.x, g.y - 15, g.x + 40, g.y - 70, P.cable); }
    const b = neonBlade(play, g.x, g.y, kind, 60 + i * 5);
    g.w = b.w + 2; g.h = b.h + 2;
    lights.push({ x: g.x, y: g.y, radius: 110, ...rgb(kind === 'jade' ? LIGHT.jade : LIGHT.red), haze: 0.9 });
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
  for (const ly of [990, 870, 750, 630, 520]) { cageLamp(play, 428, ly, true); lights.push({ x: 430, y: ly + 4, radius: 64, ...rgb(LIGHT.lamp, 0.75), haze: 0.5 }); }

  // front: cables and a hanging line across the top of the canyon, rain gutter drips
  front.cable(8, 40, TOWER, 60, 18, P.cable);
  front.cable(8, 860, 120, 846, 6, P.cable);

  const brokenChar = big.cells[5];
  const fan = { x: 607, y: ROOF - 9 };
  Object.assign(room, {
    far: cityFar(S.fw, S.fh, 41), mid: cityMid(S.mw, S.mh, 43), play, front, farP: S.farP, midP: S.midP,
    ambient: [0.13, 0.115, 0.15], sky: [0.012, 0.01, 0.016], indoor: false, rain: 1, lights: [],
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
    lights.push({ x: lp.x, y: lp.y - 4, radius: 60, ...rgb(LIGHT.lamp, 0.35), haze: 0.2 });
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
  for (let y = 160; y < 200; y++) { play.px(768, y, P.steelL); play.px(783, y, P.steelD); } // hoistway door frame at F4
  play.rect(768, 158, 16, 2, P.steelL);
  beacon(play, 808, 40); lights.push({ x: 808, y: 40, radius: 120, ...rgb(LIGHT.red, 0.7), haze: 0.7, flicker: 0.03 });
  interiorWall(play, 832, 952, 32, 104, 290, { wall: hex('#26242a'), wain: hex('#1a191e'), wainH: 10, pipes: false });
  liftMotor(play, 870, 64);
  const ex = exitSign(play, 922, 40); lights.push({ x: ex.x + 10, y: ex.y + 30, radius: 80, ...rgb(LIGHT.green, 0.9), haze: 0.5 });

  concreteSolids(room, S, hex('#29272c'));
  edges(room, S, { lip: hex('#8a7a70'), wet: 70, skip: (x, y) => y < 4 && y === 0, nosing: hex('#d8b050'), nosingGlow: 150 });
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
  // the jade dragon neon over the balcony; its two medallions are the hook points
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
  for (const g of sg) {
    // a square jade hook plate the dragon carries: dark steel frame, glowing panel, one character
    play.rect(g.x - 9, g.y - 9, 19, 19, hex('#16141a')); play.rect(g.x - 9, g.y - 9, 19, 1, P.steelL);
    for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) { const edge = Math.abs(i) === 7 || Math.abs(j) === 7; play.px(g.x + i, g.y + j, edge ? shade(P.jadeGlow, 1.8) : shade(P.jadeGlow, 0.9 + 0.2 * bayer(i, j))); play.aux(g.x + i, g.y + j, 0, edge ? 150 : 70); }
    hanzi((qx, qy) => { play.px(qx, qy, P.jadeTube); play.aux(qx, qy, 0, 255); }, g.x - 3, g.y - 3, g.x);
    play.line(g.x - 6, g.y - 10, g.x - 6, CEIL + 3, P.steelD); play.line(g.x + 6, g.y - 10, g.x + 6, CEIL + 3, P.steelD);
    g.w = 18; g.h = 18;
    lights.push({ x: g.x, y: g.y, radius: 120, ...rgb(LIGHT.jade, 0.95), haze: 0.9 });
  }
  // the hatch at the far end: open lid, chute rim, warning stripes, beacon above
  hazardStripes(play, HATCH0 - 6, FLOOR - 4, 4, 4); hazardStripes(play, HATCH1 + 2, FLOOR - 4, 4, 4);
  for (let y = FLOOR - 40; y < FLOOR; y++) for (let x = HATCH1 + 2; x < HATCH1 + 6; x++) play.px(x, y, shade(P.steel, 0.9));
  beacon(play, 1232, 120);
  // spotlight on the cabinet top
  lights.push({ x: (CAB0 + CAB1) >> 1, y: CEIL + 6, radius: 150, ...rgb(LIGHT.warm, 0.9), haze: 0.7, cone: 0.55, dirX: 0, dirY: 1 });
  play.rect(1080, CEIL + 2, 9, 4, P.steelD); play.rect(1082, CEIL + 6, 5, 2, P.warm); play.emit(1082, CEIL + 6, 5, 2, 255);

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
  play.wet(8, FLOOR, room.w - 16, 30, 120, FLOOR);
  for (const [a, b] of tables) mahjongBlock(play, a, b, 224, FLOOR);
  cabinet(play, CAB0, CABT, CAB1, FLOOR);
  edges(room, S, { lip: hex('#8a7058'), wet: 110, skip: (x, y) => (y >= 28 && y <= 30 && x < 70) || (x >= 130 && x <= 140 && y > 12) });
  for (const [a, b] of tables) for (let x = a; x < b; x++) { play.px(x, 224, shade(P.felt, 1.9)); play.px(x, 225, shade(P.felt, 1.3)); }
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
  // a hook over every live wire run (added for an easy first run): an overhead laundry conveyor rail with a red
  // hook plate hanging off its carriage. Jump at the wires, hook, swing over, let go. A checkpoint lamp past each.
  const plate = (gx, gy, rail, r0, r1, ceil) => {
    const g = { x: gx, y: gy, w: 18, h: 18 }; room.grapplePoints.push(g);
    for (const rx of [r0 + 12, (r0 + r1) >> 1, r1 - 12]) play.line(rx, ceil, rx, rail, P.steelD); // rods up to the slab above
    play.rect(r0, rail, r1 - r0, 4, P.steel); play.rect(r0, rail, r1 - r0, 1, P.steelL);
    for (let x = r0 + 6; x < r1 - 2; x += 10) play.px(x, rail + 2, P.steel);
    for (let x = gx - 80; x < gx + 80; x++) play.aux(x, rail + 3, 0, 60); // underside lit red by the plate
    play.rect(gx - 6, rail + 4, 13, 5, hex('#2a2628')); play.px(gx - 4, rail + 6, P.steelL); play.px(gx + 4, rail + 6, P.steelL); // carriage
    play.line(gx, rail + 9, gx, gy - 10, P.steel); play.line(gx + 1, rail + 9, gx + 1, gy - 10, P.steelL);
    play.rect(gx - 9, gy - 9, 19, 19, hex('#16141a')); play.rect(gx - 9, gy - 9, 19, 1, P.steelL);
    for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) { const edge = Math.abs(i) === 7 || Math.abs(j) === 7; play.px(gx + i, gy + j, edge ? shade(P.redGlow, 1.6) : shade(P.redGlow, 0.85 + 0.2 * bayer(i, j))); play.aux(gx + i, gy + j, 0, edge ? 150 : 70); }
    hanzi((qx, qy) => { play.px(qx, qy, P.redTube); play.aux(qx, qy, 0, 255); }, gx - 3, gy - 3, gx + 7);
    lights.push({ x: gx, y: gy, radius: 110, ...rgb(LIGHT.red, 0.9), haze: 0.8 });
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
        out.push({ x, y: y + 10, radius: 170, ...rgb(LIGHT.strobe, 0.45 + 0.25 * Math.max(0, Math.sin(a * 2))), haze: 0.5 });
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
