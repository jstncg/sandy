// The Collector's counting floor (floor 5 boss arena, docs/ZONES-SPEC.md section 5, study section 16).
// One screen (60x34 tiles): two 20-tile side walls for wall jumps under heavy overhangs, two hanging one-way catwalks
// at mid height, a steel door in an alcove on each side (door waves), a lantern by each wall, rain through a broken
// skylight, lit mostly by one hard red sign. Triad Tower look: poured concrete, red and jade neon, near-black.
// In ?room=boss free roam (no zone system) the room's hooks run the fight itself, so main.js needs no change.
import { TILE, W, H, ART, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer, drawText } from '../../engine/painter.js';
import { hanzi, scribble, poster, streak, drainPipe } from './market.js';
import { slashActive, slashHit } from '../player.js';
import { createEnemy } from '../enemies.js';
import { createBoss, resetBossPhase, updateBoss, slashBoss, drawBoss, bossLights, drawBossBar } from '../boss.js';

const TW = 60, TH = 34;
// Geometry (tiles). Exported so boss.js and tests agree on the numbers.
export const ARENA = {
  floorRow: 30, wallL: 3, wallR: 57, overhang: 10, ceil: 3, sky0: 25, sky1: 35,
  ledgeRow: 23, ledges: [[14, 22], [38, 46]], doorRows: [25, 30],
  // Dec 4 (Justin's boss-entrance drawing): Kit drops in through the skylight shaft and lands mid-floor; the Collector
  // walks in through the freight door on the right. Every platform is a plain jump: a hanging step under the outer
  // end of each catwalk (3 up from the floor, then 4 up to the catwalk; the catwalks alone were 7 up).
  grate: [27, 33], grateRow: 2, steps: [[6, 10], [50, 54]], stepRow: 27, freightRows: [22, 30],
};
const A = ARENA;
export const FLOOR_Y = A.floorRow * TILE; // 240

const P = {
  conc: hex('#2c292e'), concD: hex('#151317'), lip: hex('#7a6c66'), wall: hex('#24212a'), wallB: hex('#1d1b22'),
  steel: hex('#3c3e46'), steelL: hex('#5c5e68'), steelD: hex('#1e1f25'), rust: hex('#5a3a2e'), cable: hex('#0e0d12'),
  red: hex('#ff3c40'), redTube: hex('#ff8a7a'), redGlow: hex('#6a1216'), jade: hex('#38f0a8'), jadeGlow: hex('#0e4a34'),
  warm: hex('#ffd8a0'), amber: hex('#ffb35c'), gold: hex('#b08a3a'), goldD: hex('#6a5022'), ivory: hex('#d8cfb4'),
  paper: hex('#8c8272'), wood: hex('#3c2a24'), woodD: hex('#231815'), glass: hex('#1a2634'), stain: hex('#120f12'),
};
const LIGHT = { red: [1.9, 0.26, 0.28], warm: [1.45, 0.95, 0.5], cool: [0.5, 0.68, 1.1], jade: [0.25, 1.35, 0.85] };
const rgb = (c, k = 1) => ({ r: c[0] * k, g: c[1] * k, b: c[2] * k });

function grime(x, y, s = 23) {
  const gx = x / 16, gy = y / 16, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  const a = hash2(x0 + s, y0), b = hash2(x0 + 1 + s, y0), c = hash2(x0 + s, y0 + 1), d = hash2(x0 + 1 + s, y0 + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

function layoutRows() {
  const rows = [];
  for (let y = 0; y < TH; y++) {
    let s = '';
    for (let x = 0; x < TW; x++) {
      let c = '.';
      if (y >= A.floorRow) c = '#';
      else if (x < A.wallL || x >= A.wallR) c = '#';
      else if (y < A.overhang && (x < A.overhang + 1 || x >= TW - A.overhang - 1)) c = '#';
      else if (y < A.ceil) c = '#';
      // no door alcoves in the side walls any more (Justin, Dec 4 pm: Kit could hide in them and slide through): both
      // walls are straight and solid. The doors are painted on; the Collector's walk-in and the door gunmen don't
      // need open tiles (boss.js moves him by x; the gunmen spawn just inside the walls).
      if (y < A.ceil && x >= A.sky0 && x < A.sky1) c = '.'; // skylight well: the shaft Kit drops down
      if (y === A.grateRow && x >= A.grate[0] && x < A.grate[1]) c = '='; // the skylight's last grate: Kit lands on it, it gives way
      if (y === A.ledgeRow && A.ledges.some(([a, b]) => x >= a && x < b)) c = '=';
      if (y === A.stepRow && A.steps.some(([a, b]) => x >= a && x < b)) c = '=';
      s += c;
    }
    rows.push(s);
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------------------------
// Layers

function farLayer(w, h) {
  // only seen through the broken skylight: low cloud lit red by the city, two tower tops, a crane light
  const L = createLayer(w, h, ART), r = rng(7);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = y / h, yq = Math.floor(y / 4) * 4 + (bayer(x, y) < (y % 4) / 4 ? 4 : 0);
    L.set(x, y, mix(hex('#140f1c'), hex('#4a2630'), Math.min(1, yq / h * 1.4) * (0.8 + t * 0.2)), 250);
  }
  for (const [x0, x1, top] of [[150, 210, 26], [228, 262, 6], [276, 340, 34]]) {
    for (let y = top; y < h; y++) for (let x = x0; x < x1; x++) L.set(x, y, shade(hex('#0c0a10'), 0.9 + hash2(x, y) * 0.1), 250);
    for (let k = 0; k < (x1 - x0) / 3; k++) { const wx = r.int(x0 + 2, x1 - 3), wy = r.int(top + 4, h - 4); if (r() < 0.3) { L.set(wx, wy, hex('#c87a50'), 250); L.aux(wx, wy, 0, 160); } }
  }
  L.set(244, 4, P.red, 250); L.aux(244, 4, 0, 255); L.set(244, 3, P.red, 250);
  return L;
}
function midLayer(w, h) { // hidden behind the opaque back wall except a sliver of roof truss in the skylight
  const L = createLayer(w, h, ART);
  for (let x = 0; x < w; x += 22) L.line(x, 0, x + 11, 20, hex('#0a090d'));
  return L;
}

// Steel strongbox, stacked on shelves and the floor.
function strongbox(L, x, y, w, h, seed) {
  const r = rng(seed);
  const base = r.pick([hex('#3a3c44'), hex('#2e3a34'), hex('#3c2c2a')]);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let k = 0.85 + hash2(x + i, y + j) * 0.12;
    if (j === 0) k = 1.35; else if (i === 0) k = 1.15; else if (i === w - 1 || j === h - 1) k = 0.55;
    L.px(x + i, y + j, shade(base, k));
  }
  L.rect(x + (w >> 1) - 1, y + 2, 3, 2, P.goldD); L.px(x + (w >> 1), y + 2, P.gold);
  if (r() < 0.5) L.rect(x + 2, y + h - 3, w - 4, 1, shade(base, 0.6));
}
function ledgerStack(L, x, y, n, seed) {
  for (let k = 0; k < n; k++) {
    const c = [hex('#5a2224'), hex('#2a3a4a'), hex('#4a3a22'), hex('#24402e')][(seed + k) % 4];
    L.rect(x + (k % 2), y - (k + 1) * 3, 10, 3, c); L.rect(x + (k % 2), y - (k + 1) * 3, 10, 1, shade(c, 1.4));
    L.rect(x + 9 + (k % 2), y - (k + 1) * 3 + 1, 1, 1, P.ivory);
  }
}
function shelf(L, x0, x1, y0, y1, seed) {
  const r = rng(seed);
  for (const x of [x0, x1 - 2]) L.rect(x, y0, 2, y1 - y0, P.steelD);
  for (let y = y0 + 4; y < y1; y += 22) {
    L.rect(x0, y, x1 - x0, 2, P.steel); L.rect(x0, y, x1 - x0, 1, P.steelL);
    let x = x0 + 3;
    while (x < x1 - 14) {
      const k = r();
      if (k < 0.45) { const w = r.int(10, 16), h = r.int(8, 14); strongbox(L, x, y - h, w, h, r.int(1, 999)); x += w + 2; }
      else if (k < 0.75) { ledgerStack(L, x, y, r.int(2, 5), r.int(0, 9)); x += 13; }
      else x += r.int(4, 10);
    }
  }
}
function hazardStripesA(L, x, y, w, h) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) L.px(x + i, y + j, ((x + i + y + j) >> 2) % 2 ? hex('#8a7a30') : hex('#1a1a1e')); }
// Steel door in a side alcove. side -1 = left wall.
function steelDoor(L, x, y, w, h, seed) {
  L.rect(x, y, w, h, hex('#2a2c32'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let k = 0.8 + grime(x + i, y + j, seed) * 0.35;
    if (j % 12 === 0) k *= 0.7;
    L.px(x + i, y + j, shade(hex('#34363e'), k));
  }
  L.rect(x, y, w, 1, P.steelL); L.rect(x + 1, y + 8, w - 2, 6, P.glass); for (let i = 1; i < w - 1; i += 2) L.px(x + i, y + 10, P.steelD); // wire glass
  L.rect(x + (w >> 1) - 1, y + 20, 2, 3, P.gold);
  for (let k = 0; k < 4; k++) L.px(x + 1 + k * 2, y + h - 6, hex('#8a7a30'));
}
function cageLamp(L, x, y) {
  L.rect(x - 4, y - 2, 9, 2, P.steelD);
  for (let j = 0; j < 6; j++) for (let i = -3; i <= 3; i++) {
    const cage = i === -3 || i === 3 || j === 5 || i === 0;
    L.px(x + i, y + j, cage ? P.steel : P.warm); if (!cage) L.aux(x + i, y + j, 0, 210);
  }
}

// The hard red sign: a tall hanzi panel hung on chains under the skylight. The arena's key light.
function redSign(L, x, y, n) {
  const cw = 18, w = cw + 6, h = n * 20 + 6;
  L.rect(x - 3, y - 3, w + 6, h + 6, hex('#121014'));
  L.rect(x - 3, y - 3, w + 6, 1, hex('#4a3c40'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const edge = i < 2 || j < 2 || i >= w - 2 || j >= h - 2;
    L.px(x + i, y + j, edge ? shade(P.redGlow, 1.6) : shade(P.redGlow, 0.75 + 0.25 * bayer(x + i, y + j)));
    L.aux(x + i, y + j, 0, edge ? 170 : 80);
  }
  const cells = [];
  for (let k = 0; k < n; k++) {
    const cpx = [];
    hanzi((qx, qy) => {
      const X = x + 3 + qx * 2, Y = y + 4 + k * 20 + qy * 2;
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { L.px(X + a, Y + b, P.redTube); L.aux(X + a, Y + b, 0, 255); cpx.push([X + a, Y + b]); }
    }, 0, 0, 51 + k * 5);
    cells.push(cpx);
  }
  return { cells, w, h };
}

function paint(room) {
  const { w, h } = room;
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  const T = (x, y) => (x < 0 || y < 0 || x >= room.tw || y >= room.th) ? 1 : room.tiles[y * room.tw + x];
  const r = rng(77);
  const SX0 = A.sky0 * TILE, SX1 = A.sky1 * TILE, FL = FLOOR_Y;

  // back wall: poured concrete blocks, pilasters, a steel beam, wainscot of steel sheet; darker toward the top
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (T(x >> 3, y >> 3) === 1) continue;
    if (y < A.ceil * TILE && x >= SX0 && x < SX1) continue; // skylight well: open to the sky (alpha 0)
    let k = (0.72 + grime(x, y, 9) * 0.34) * (0.92 + hash2(x, y) * 0.08);
    if (y % 20 === 0) k *= 0.7; else if (y % 20 === 1) k *= 1.08;
    if ((x + (Math.floor(y / 20) % 2) * 20) % 40 === 0) k *= 0.78;
    k *= 0.55 + 0.45 * Math.min(1, y / 150);
    let c = shade(P.wall, k);
    if (y > FL - 34) c = shade(hex('#2a2a30'), (y % 6 === 0 ? 0.65 : 0.9) * (0.85 + grime(x, y, 4) * 0.25)); // steel wainscot
    play.px(x, y, c);
  }
  // pilasters every 96 px and a riveted ring beam
  for (const px0 of [72, 168, 304, 400]) for (let y = A.ceil * TILE; y < FL - 34; y++) for (let i = 0; i < 10; i++) {
    if (T((px0 + i) >> 3, y >> 3) === 1) continue;
    play.px(px0 + i, y, shade(P.wallB, (i === 0 ? 1.5 : i === 9 ? 0.55 : 0.95) * (0.85 + grime(px0 + i, y, 3) * 0.3)));
  }
  for (let x = A.overhang * TILE + 8; x < w - A.overhang * TILE - 8; x++) {
    for (let j = 0; j < 6; j++) play.px(x, 84 + j, shade(P.steel, j === 0 ? 1.35 : j === 5 ? 0.5 : 0.85));
    if (x % 16 === 0) play.px(x, 87, P.steelL);
  }
  // rain stains down the wall from the skylight and the beam
  for (let k = 0; k < 18; k++) streak(play, r.int(30, w - 30), 90, r.int(10, 60), 70, P.stain);
  for (let k = 0; k < 10; k++) streak(play, SX0 + r.int(0, SX1 - SX0), 24, r.int(30, 120), 60, P.stain);

  // shelves of strongboxes and ledgers along the back wall (the debts he collects)
  shelf(play, 40, 150, 104, FL - 2, 3);
  shelf(play, 330, 440, 104, FL - 2, 5);
  // a cash cage in the middle-back: chain link with a counting table, an abacus, ledgers
  const CG0 = 176, CG1 = 304, CGT = 150;
  for (let y = CGT; y < FL; y++) for (let x = CG0; x < CG1; x++) if (((x + y) % 5 === 0) || ((x - y + 400) % 5 === 0)) play.px(x, y, shade(P.steel, 0.7), 170);
  for (const x of [CG0, CG0 + 64, CG1 - 2]) play.rect(x, CGT, 2, FL - CGT, P.steelD);
  play.rect(CG0, CGT, CG1 - CG0, 2, P.steel); play.rect(CG0, CGT, CG1 - CG0, 1, P.steelL);
  play.rect(196, FL - 20, 60, 3, P.wood); play.rect(196, FL - 20, 60, 1, hex('#6a4a34')); play.rect(198, FL - 17, 2, 17, P.woodD); play.rect(252, FL - 17, 2, 17, P.woodD);
  for (let k = 0; k < 6; k++) { play.rect(204, FL - 30 + k * 2, 18, 1, P.steelD); for (let b = 0; b < 4; b++) play.px(206 + ((k * 5 + b * 4) % 14), FL - 30 + k * 2, b % 2 ? P.red : P.ivory); } // abacus
  play.rect(202, FL - 32, 1, 13, P.woodD); play.rect(223, FL - 32, 1, 13, P.woodD);
  ledgerStack(play, 232, FL - 20, 4, 2);
  // (no coin sacks on the floor: red-lit, they read as the charge's warning chevrons; fun check)
  // pinned debt notices and posters, old ledger scribbles on the wall
  for (const [x, y] of [[92, 186], [118, 172], [360, 178], [384, 190], [182, 112], [282, 116]]) poster(play, x, y, 9, 12, x + y);
  for (const [x, y] of [[180, 128], [270, 132]]) scribble(play, x, y, 30, 3, shade(P.paper, 0.6), x, 140, 3);
  drainPipe(play, 60, A.overhang * TILE, FL - 2, hex('#3a3c40'));
  drainPipe(play, 416, A.overhang * TILE, FL - 2, hex('#3a3c40'));
  // dead pendant lamps on chains (nobody pays the power bill here)
  for (const x of [120, 360]) {
    play.line(x, A.ceil * TILE, x, 60, P.cable);
    for (let j = 0; j < 7; j++) for (let i = -3 - j; i <= 3 + j; i++) play.px(x + i, 60 + j, shade(hex('#1f4d38'), 0.6 + (i < 0 ? 0.2 : 0)));
    play.rect(x - 2, 67, 5, 1, hex('#3a3436'));
  }

  // the red sign under the skylight
  const sign = redSign(play, 228, 34, 2);
  for (const x of [229, 248]) play.line(x, A.ceil * TILE, x, 31, P.steelD);

  // solids: concrete with formwork lines; lit wet lips on tops; overhang faces as a dark office strip
  for (let y = 0; y < room.th; y++) for (let x = 0; x < room.tw; x++) {
    if (T(x, y) !== 1) continue;
    let depth = 5;
    for (let k = 1; k <= 4; k++) if (T(x, y - k) !== 1 || T(x, y + k) !== 1 || T(x - k, y) !== 1 || T(x + k, y) !== 1) { depth = k; break; }
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const X = x * TILE + i, Y = y * TILE + j;
      let k = (0.78 + grime(X, Y, 5) * 0.32) * (0.92 + hash2(X, Y) * 0.12);
      if (Y % 24 === 0) k *= 0.72; else if (Y % 24 === 1) k *= 1.08;
      if (X % 48 === 0) k *= 0.82;
      if (X % 48 === 24 && Y % 24 === 12) k *= 0.45;
      play.px(X, Y, shade(P.conc, k * Math.max(0.22, 1.08 - depth * 0.2)));
    }
  }
  for (let y = 0; y < room.th; y++) for (let x = 0; x < room.tw; x++) {
    const t = T(x, y), X = x * TILE, Y = y * TILE;
    if (t === 1) {
      play.occlude(X, Y, TILE, TILE);
      if (T(x, y - 1) !== 1 && y > 0) {
        for (let i = 0; i < TILE; i++) { play.px(X + i, Y, shade(P.lip, 1.05 + hash2(X + i, Y) * 0.2)); play.px(X + i, Y + 1, shade(P.lip, 0.62)); play.px(X + i, Y + 2, shade(P.lip, 0.32), 200); }
        play.wet(X, Y, TILE, 2, 110);
      }
      if (T(x - 1, y) !== 1 && x > 0) for (let j = 0; j < TILE; j++) play.px(X, Y + j, shade(P.lip, 0.55));
      if (T(x + 1, y) !== 1 && x < room.tw - 1) for (let j = 0; j < TILE; j++) play.px(X + TILE - 1, Y + j, shade(P.lip, 0.42));
      if (T(x, y + 1) !== 1 && y < room.th - 1) for (let i = 0; i < TILE; i++) { play.px(X + i, Y + TILE - 1, P.concD); play.px(X + i, Y + TILE - 2, shade(P.concD, 1.4)); }
    } else if (t === 2) { // hanging catwalk: lit nosing, grating, chains to the ceiling
      for (let i = 0; i < TILE; i++) {
        play.px(X + i, Y, (X + i) % 4 < 2 ? shade(P.lip, 1.3) : shade(P.lip, 0.9));
        play.px(X + i, Y + 1, (X + i) % 3 === 0 ? P.steelL : P.steel);
        play.px(X + i, Y + 2, shade(P.steel, 0.55)); if ((X + i) % 2 === 0) play.px(X + i, Y + 3, shade(P.steel, 0.4));
      }
      play.wet(X, Y, TILE, 1, 70);
    }
  }
  for (const [a, b] of A.steps) for (const tx of [a, b - 1]) { // the hanging steps: chained to the catwalks' beam line
    const x = tx * TILE + 3;
    for (let y = A.overhang * TILE; y < A.stepRow * TILE; y += 3) { play.px(x, y, P.steelD); play.px(x + 1, y + 1, shade(P.steel, 0.8)); }
  }
  for (const [a, b] of A.ledges) for (const tx of [a, b - 1]) {
    const x = tx * TILE + 3;
    for (let y = A.ceil * TILE; y < A.ledgeRow * TILE; y += 3) { play.px(x, y, P.steelD); play.px(x + 1, y + 1, shade(P.steel, 0.8)); }
  }
  // overhang faces: a dark counting-office window strip with one lit slat and a jade board
  for (const [x0, x1] of [[8, A.overhang * TILE + 4], [w - A.overhang * TILE - 4, w - 8]]) {
    const y = 40;
    play.rect(x0, y, x1 - x0, 18, hex('#0e0f14'));
    for (let x = x0; x < x1; x += 2) play.px(x, y + 1 + ((x >> 1) % 3), hex('#1a1e26'));
    play.rect(x0, y - 1, x1 - x0, 1, P.steelL); play.rect(x0, y + 18, x1 - x0, 2, P.steelD);
    for (let i = x0 + 6; i < x0 + 22; i++) { play.px(i, y + 9, P.amber); play.aux(i, y + 9, 0, 150); }
  }
  for (const x of [24, 410]) { // small jade boards over the office strips
    play.rect(x, 16, 46, 12, hex('#0b1712'));
    for (let k = 0; k < 4; k++) hanzi((qx, qy) => { play.px(x + 3 + k * 11 + qx, 18 + qy, P.jade); play.aux(x + 3 + k * 11 + qx, 18 + qy, 0, 190); }, 0, 0, 90 + k + x);
  }
  // doors in the alcoves, a caged lamp above each, hazard paint on the alcove floor
  for (const side of [-1, 1]) {
    const dx = side < 0 ? 0 : w - 8, y0 = (side < 0 ? A.doorRows[0] : A.freightRows[0]) * TILE;
    steelDoor(play, dx, y0, 8, FL - y0, 31 + side);
    if (side > 0) { hazardStripesA(play, w - 24, y0 - 4, 24, 3); play.rect(w - 24, y0 - 1, 24, 1, P.steelL); } // freight lintel
    cageLamp(play, side < 0 ? 12 : w - 12, y0 - 4);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) play.px((side < 0 ? 8 : w - 24) + i, FL + j, ((i + j) >> 1) % 2 ? hex('#8a7a30') : hex('#1a1a1e'));
  }
  // floor: scattered coins and shards of skylight glass, a puddle under the hole
  for (let k = 0; k < 40; k++) { const x = r.int(30, w - 30); play.px(x, FL - 1, k % 3 ? hex('#8a6a30') : hex('#d8b050')); if (k % 5 === 0) play.aux(x, FL - 1, 0, 90); }
  for (let k = 0; k < 22; k++) { const x = SX0 - 20 + r.int(0, SX1 - SX0 + 40); play.px(x, FL - 1, hex('#9ab0c8')); play.aux(x, FL - 1, 0, 60); }
  play.wet(SX0 - 16, FL, SX1 - SX0 + 32, 3, 255);

  // the broken skylight: steel frame across the well with a few panes left, the rest open (rain falls through)
  const SKY_Y = TILE; // row 1 top
  for (let x = SX0; x < SX1; x++) { play.px(x, SKY_Y, P.steelL); play.px(x, SKY_Y + 1, P.steel); }
  for (let x = SX0; x < SX1; x += 16) play.rect(x, SKY_Y, 2, 2 * TILE - SKY_Y + TILE, P.steelD);
  for (const [x0, tri] of [[SX0 + 2, 1], [SX0 + 50, -1], [SX0 + 66, 1]]) {
    for (let j = 0; j < 10; j++) for (let i = 0; i < 14; i++) if ((tri > 0 ? i : 13 - i) < 14 - j * 1.3) play.px(x0 + i, SKY_Y + 2 + j, mix(P.glass, hex('#3a5a7a'), hash2(i, j) * 0.4), 170);
  }
  for (const x of [SX0 + 18, SX0 + 36]) play.line(x, SKY_Y + 2, x + 3, SKY_Y + 9, hex('#6a8aa8'));

  // front: chains and a cable across the top corners
  front.cable(A.overhang * TILE, 30, SX0 - 6, 36, 10, P.cable);
  front.cable(SX1 + 6, 34, w - A.overhang * TILE, 28, 8, P.cable);
  for (const x of [100, 380]) for (let y = A.ceil * TILE; y < 46; y += 3) { front.px(x, y, P.steelD); front.px(x + 1, y + 1, P.steel); }
  return { play, front, sign };
}

// ---------------------------------------------------------------------------------------------------------------
// The room

const preview = () => { try { const q = new URLSearchParams(location.search); return q.get('room') === 'boss' && !q.has('floor'); } catch (e) { return false; } };

export function buildBossArena() {
  const rows = layoutRows();
  const tiles = new Uint8Array(TW * TH);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const c = rows[y][x]; tiles[y * TW + x] = c === '#' ? 1 : c === '=' ? 2 : 0; }
  const w = TW * TILE, h = TH * TILE;
  const start = { x: 76, y: FLOOR_Y };
  const room = {
    id: 'boss', name: 'THE COUNTING FLOOR', district: null, tw: TW, th: TH, w, h, tiles, rows,
    start, entries: { 1: { x: 76, y: FLOOR_Y, edge: 'left' } }, exits: [], checkpoints: [start],
    enemies: [], pickups: [], items: [], hazards: [], doors: [], hides: [],
    grapplePoints: [{ x: 40, y: 124, w: 10, h: 10 }, { x: w - 40, y: 124, w: 10, h: 10 }],
    puddles: [[A.sky0 * TILE - 16, A.sky1 * TILE + 16]],
    splashLines: [[A.sky0 * TILE - 4, A.sky1 * TILE + 4, FLOOR_Y]],
    drips: [[A.sky0 * TILE, A.sky1 * TILE, 3 * TILE, FLOOR_Y], [A.overhang * TILE + 2, A.overhang * TILE + 8, A.overhang * TILE, FLOOR_Y]],
    arena: {
      floorY: FLOOR_Y, x0: A.wallL * TILE, x1: A.wallR * TILE, cx: w / 2, ledgeY: A.ledgeRow * TILE,
      ledges: A.ledges.map(([a, b]) => [a * TILE, b * TILE]),
      doors: [{ x: A.wallL * TILE + 8, y: FLOOR_Y, face: 1 }, { x: A.wallR * TILE - 8, y: FLOOR_Y, face: -1 }],
      bossStart: { x: w - 120, y: FLOOR_Y, face: -1 },
      // the entrance (boss.js state 'enter'): the grate Kit starts on, and the freight door the Collector walks out of
      grate: { tx0: A.grate[0], tx1: A.grate[1], ty: A.grateRow },
      enter: { x: w - 12, door: { x0: (TW - 3) * TILE, x1: w, y0: A.freightRows[0] * TILE, y1: FLOOR_Y } },
    },
    noPopulate: true, notes: '',
  };
  const art = paint(room);
  const lights = [
    // the hard red sign: the key light of the whole fight
    { x: 240, y: 62, radius: 250, ...rgb(LIGHT.red, 0.85), haze: 0.9 },
    { x: 240, y: 40, radius: 90, ...rgb(LIGHT.red, 0.7), haze: 1.0, flicker: 0.02 },
    // cold city glow down through the skylight, a lamp over each door, a faint jade spill from the boards
    { x: 240, y: 14, radius: 230, ...rgb(LIGHT.cool, 0.55), haze: 0.7, cone: 0.32, dirX: 0, dirY: 1 },
    { x: 12, y: A.doorRows[0] * TILE, radius: 70, ...rgb(LIGHT.warm, 0.7), haze: 0.5, cone: 0.6, dirX: 0.3, dirY: 1 },
    { x: w - 12, y: A.doorRows[0] * TILE, radius: 70, ...rgb(LIGHT.warm, 0.7), haze: 0.5, cone: 0.6, dirX: -0.3, dirY: 1 },
    { x: 46, y: 26, radius: 60, ...rgb(LIGHT.jade, 0.45), haze: 0.4 },
    { x: w - 46, y: 26, radius: 60, ...rgb(LIGHT.jade, 0.45), haze: 0.4 },
  ];
  Object.assign(room, {
    far: farLayer(Math.ceil(W + (w - W) * 0.2) + 2, Math.ceil(H + (h - H) * 0.2) + 4), mid: midLayer(Math.ceil(W + (w - W) * 0.5) + 2, Math.ceil(H + (h - H) * 0.5) + 4),
    play: art.play, front: art.front, farP: 0.2, midP: 0.5,
    ambient: [0.13, 0.115, 0.15], sky: [0.012, 0.01, 0.016], indoor: true, rain: 1, lights,
  });
  room.hooks = arenaHooks(room, art.sign);
  return room;
}

// Rain shaft through the skylight (screen-space streaks, world-time driven so it slows with time), and the sign's
// dying character. In preview mode the hooks also run the boss fight (the zone engine calls boss.js itself).
function arenaHooks(room, sign) {
  const SX0 = A.sky0 * TILE, SX1 = A.sky1 * TILE;
  let st = null; // preview fight state
  return {
    init(api) {
      if (!preview()) return;
      st = { b: createBoss(room), deaths: api.game.deaths || 0 };
      api.game.boss = st.b;
    },
    update(api, dt, events) {
      if (!st) return;
      const g = api.game, p = api.player, b = st.b;
      if (!st.started) { st.started = true; g.enemies = g.enemies.filter((e) => !e.extra); g.items = []; } // free roam adds extras; the fight has none
      if ((g.deaths || 0) !== st.deaths) { // Kit died and main respawned him: restart the phase
        st.deaths = g.deaths || 0;
        resetBossPhase(b);
        g.enemies = g.enemies.filter((e) => !e.bossWave);
        g.items = g.items.filter((it) => !it.bossGun);
      }
      const wdt = dt * g.slow.k, n0 = events.length;
      updateBoss(b, { room, player: p, bullets: g.bullets, enemies: g.enemies, items: g.items, wtime: g.wtime, meter: g.slow.meter }, wdt, events);
      if (slashActive(p)) slashBoss(b, (x, y, r) => slashHit(p, x, y, r || 0), p.slash.dx, p.slash.dy, p, events);
      for (let i = n0; i < events.length; i++) {
        const ev = events[i];
        if (ev.type === 'spawn') for (const d of ev.defs) { const e = createEnemy(d); e.bossWave = true; g.enemies.push(e); }
        if (ev.type === 'drop') g.items.push(ev.item);
        if (ev.type === 'bossHit') { g.hitstop = Math.max(g.hitstop, 0.09); g.shake = Math.max(g.shake, 5); g.flash = Math.max(g.flash, 0.15); g.flashCol = [1, 0.85, 0.6]; api.audio.coin && api.audio.coin(); }
        if (ev.type === 'bossPhase') { api.say(ev.phase === 2 ? 'HE EMPTIES THE BOX' : 'HE BOLTS ON HIS ARMOUR', 2); g.slow.meter = 1; }
        if (ev.type === 'bossBlock') { g.shake = Math.max(g.shake, 1.5); api.audio.land && api.audio.land(); }
        if (ev.type === 'bossDown') api.say('HE DROPPED HIS GUN. THROW IT BACK (R-CLICK)', 4);
        if (ev.type === 'bossDead') { g.hitstop = 0.2; g.shake = 7; g.flash = 0.5; g.flashCol = [1, 0.9, 0.8]; api.say('THE COLLECTOR IS DOWN', 999); }
        if (ev.type === 'shake') g.shake = Math.max(g.shake, ev.k || 3);
      }
    },
    drawDyn(api, dyn, cam) {
      const t = api.game.time, wt = api.game.wtime;
      // rain shaft: falling streaks between the skylight and the floor, a little sideways wind
      for (let k = 0; k < 46; k++) {
        const x0 = SX0 + 2 + hash2(k, 7) * (SX1 - SX0 - 4), sp = 320 + hash2(k, 9) * 140;
        const y = 3 * TILE + ((wt * sp + hash2(k, 3) * 400) % (FLOOR_Y - 3 * TILE));
        const x = x0 + (y - 24) * 0.05;
        for (let j = 0; j < 5; j++) dyn.px(Math.round(x - cam.x), Math.round(y - j - cam.y), [150, 160, 190], 90 - j * 16);
      }
      // one character of the sign dies and stutters back
      const off = Math.sin(t * 1.3) > 0.6 && hash2(Math.floor(t * 12), 5) > 0.3;
      if (off) for (const [x, y] of sign.cells[1]) { dyn.px(x - cam.x, y - cam.y, [70, 26, 30]); dyn.aux(x - cam.x, y - cam.y, 0, 0); }
      if (st) drawBoss(st.b, dyn, cam, t);
    },
    drawHud(api, hud) { if (st) drawBossBar(st.b, hud); },
    lights(api) { return st ? bossLights(st.b) : []; },
  };
}
