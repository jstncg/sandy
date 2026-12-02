// A1, the back alley shaft. Built to match refs/locked/mood-teal/mood-teal.png and refs/main-ref/KOWSEO.png:
// a teal fish-shop sign and tank at the bottom, one warm window high up the shaft, a lookout's flashlight on a
// fire-escape landing, everything else falling off to near-black. Kit finds the Grip Gloves by the fish tank and
// wall-jumps up the narrow gap between two buildings to the roof.
import { TILE, W, H, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix } from '../../engine/painter.js';
import { parseTiles } from '../world.js';
import { resetEnemy } from '../enemies.js';
import { C, acUnit as acUnitBright, crate, farLayer, midLayer } from './market.js';

const TW = 60, TH = 70, GROUND = 64;
const RW = TW * TILE, RH = TH * TILE, GY = GROUND * TILE; // 480 x 560, alley floor at y 512

// The climb, in pixels. The shaft is the 48 px gap between the two building masses.
const SX0 = 168, SX1 = 216;            // shaft walls (left mass right face, right mass left face)
const LROOF = 40, RROOF = 64;           // roof surfaces of the left and right buildings
const MASS_BOT = 384;                   // underside of both masses (top of the alley floor zone)
const NOTCH = { x0: 216, x1: 320, y0: 216, y1: 256 }; // lookout's fire-escape landing, cut into the right mass
const STEPS = [[248, 288, 480], [208, 264, 448], [160, 224, 416], [SX0, SX1, 384]]; // fire-escape stairs into the shaft mouth
const LEDGE = [SX0, SX0 + 16, 232];      // fire-escape ledge on the left wall, across from the landing

const A = {
  ...C,
  tealTube: hex('#9ff8ec'), tealGlow: hex('#1f8a80'), water: hex('#1a5a5e'), weed: hex('#24584a'),
  corr: hex('#6a3222'), corrLight: hex('#84422a'), corrDark: hex('#361812'), metal: hex('#34363e'),
  metalLight: hex('#44474f'), wall: hex('#34383e'), wallDark: hex('#1c1d22'), back: hex('#282a30'),
  door: hex('#262a2e'), shrine: hex('#6a1e22'), cloth1: hex('#6a3a3a'), cloth2: hex('#34466a'), cloth3: hex('#7a7466'),
  cloth4: hex('#3e5a4a'), poster: hex('#4a3e44'), bin: hex('#22302a'),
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

// ---------- painters ----------

// The market's AC unit, pushed darker: up here only ambient and rim light reach it.
function acUnit(L, x, y) {
  acUnitBright(L, x, y);
  for (let j = 0; j < 10; j++) for (let i = 0; i < 14; i++) {
    const k = ((y + j) * L.w + x + i) * 4;
    L.albedo[k] *= 0.55; L.albedo[k + 1] *= 0.55; L.albedo[k + 2] *= 0.6;
  }
}

function concrete(L, x0, y0, x1, y1, base, seed, bands = true) {
  // weathered concrete / render: per-pixel grime, floor bands, vertical rain stains
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const n = hash2(x + seed * 17, y);
    const b = bands ? (y - y0) % 34 : 9;
    const c = b === 0 ? shade(base, 1.12) : b === 1 ? shade(base, 0.7) : base; // floor ledge: lit lip, shadow
    L.px(x, y, shade(c, 0.82 + n * 0.22));
  }
  const r = rng(seed);
  for (let k = 0; k < (x1 - x0) / 5; k++) {
    const sx = r.int(x0, x1 - 1), sy = r.int(y0, y1 - 8), len = r.int(8, 60);
    for (let j = 0; j < len && sy + j < y1; j++) if (r() < 0.85) L.px(sx, sy + j, shade(base, 0.62), 140);
  }
}

function window2(L, x, y, w, h, seed, lit) {
  L.rect(x - 1, y - 1, w + 2, h + 2, A.wallDark);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const frame = i === Math.floor(w / 2) || j === Math.floor(h / 2);
    if (frame) { L.px(x + i, y + j, A.wallDark); continue; }
    if (lit) {
      // warm room behind the glass: brighter at the top, a plant silhouette in the corner
      const plant = i > w - 5 && j > h - 6 && hash2(x + i, y + j) < 0.6;
      const c = plant ? hex('#3a2a18') : shade(A.windowLit, 0.75 + 0.35 * (1 - j / h) + hash2(x + i, y + j) * 0.12);
      L.px(x + i, y + j, c); L.aux(x + i, y + j, 0, plant ? 40 : 150);
    } else {
      // dark glass with a cool streak of sky caught in it
      const glint = (i + j + seed) % 7 === 0 && j < h / 2;
      L.px(x + i, y + j, glint ? hex('#3a4458') : shade(A.windowDim, 0.8 + hash2(x + i + seed, y + j) * 0.3));
    }
  }
  L.rect(x - 2, y + h + 1, w + 4, 1, A.concrete);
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
        if (r() < 0.3) {
          // cage grille: a box of bars sticking out from the window
          L.rect(x - 3, fy - 3, w + 6, 1, A.metalLight);
          for (let i = -2; i < w + 3; i += 3) L.rect(x + i, fy - 2, 1, h + 4, A.metal);
          L.rect(x - 3, fy + h + 2, w + 6, 1, A.metal);
        } else if (r() < 0.35) acUnit(L, x + Math.floor(w / 2) - 7, fy + h + 3);
      }
      x += w + r.int(14, 26);
    }
  }
}

function cableRun(L, x, y0, y1, n) {
  for (let k = 0; k < n; k++) for (let y = y0; y < y1; y++) L.px(x + k * 2 + Math.round(Math.sin(y * 0.05 + k) * 0.6), y, A.cable);
}

function drainpipe(L, x, y0, y1) {
  L.rect(x, y0, 3, y1 - y0, A.metal);
  L.rect(x, y0, 1, y1 - y0, A.metalLight);
  for (let y = y0 + 10; y < y1; y += 26) { L.rect(x - 1, y, 5, 2, A.wallDark); }
}

function laundry(L, x0, y0, x1, y1, seed) {
  L.cable(x0, y0, x1, y1, 4, A.cable);
  const r = rng(seed);
  const cols = [A.cloth1, A.cloth2, A.cloth3, A.cloth4];
  let x = x0 + 3;
  while (x < x1 - 6) {
    const w = r.int(5, 9), h = r.int(6, 11), c = r.pick(cols);
    const t = (x - x0) / (x1 - x0), y = Math.round(y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * 4);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const ragged = j === h - 1 && hash2(x + i, y + j) < 0.4;
      if (!ragged) L.px(x + i, y + 1 + j, shade(c, 0.85 + (i % 3 === 0 ? -0.15 : 0) + hash2(x + i, j) * 0.15));
    }
    L.px(x, y, A.metalLight); L.px(x + w - 1, y, A.metalLight); // pegs
    x += w + r.int(2, 6);
  }
}

function railing(L, x0, x1, y, h) {
  L.rect(x0, y - h, x1 - x0, 1, hex('#5c606c'));
  L.rect(x0, y - Math.floor(h / 2), x1 - x0, 1, A.metal);
  for (let x = x0; x < x1; x += 6) L.rect(x, y - h, 1, h, A.metal);
}

function grating(L, x0, x1, y) {
  for (let x = x0; x < x1; x++) {
    L.px(x, y, hex('#8a8f9c')); L.px(x, y + 1, (x % 3) ? A.metal : A.wallDark); L.px(x, y + 2, A.wallDark);
  }
  L.wet(x0, y, x1 - x0, 1, 120);
}

function stool(L, x, y, c) {
  L.rect(x, y - 6, 5, 1, shade(c, 1.2)); L.rect(x, y - 5, 5, 1, c); L.rect(x, y - 4, 1, 4, c); L.rect(x + 4, y - 4, 1, 4, c);
}

function corrugatedAwning(L, x0, x1, y) {
  // rusty corrugated sheet seen from the front and a little above, like the mood-teal reference
  const AH = 12;
  for (let x = x0; x <= x1; x++) {
    const rib = (x - x0) % 4;
    for (let j = 0; j < AH; j++) {
      let c = rib === 0 ? A.corrLight : rib === 3 ? A.corrDark : A.corr;
      const rust = hash2(Math.floor(x / 3), Math.floor((y + j) / 2)) < 0.25;
      if (rust) c = mix(c, A.rust, 0.6);
      L.px(x, y + j, shade(c, 0.7 + j * 0.03 + hash2(x, y + j) * 0.1));
    }
    if (hash2(x, 91) < 0.12) L.px(x, y + AH + 1 + Math.floor(hash2(x, 92) * 3), hex('#7a8aa0'), 150); // hanging drops
  }
  L.rect(x0 - 1, y - 1, x1 - x0 + 3, 1, shade(A.corrLight, 1.2));
  L.rect(x0, y + AH, x1 - x0 + 1, 1, A.corrDark);
  L.wet(x0, y, x1 - x0 + 1, AH, 40);
}

function fishTank(L, x, y, w, h) {
  L.rect(x - 2, y - 2, w + 4, h + 4, hex('#2a2e34'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = mix(A.water, A.teal, 0.1 + 0.12 * Math.sin((i + j * 0.6) * 0.35) + (j < 3 ? 0.35 - j * 0.1 : 0));
    L.px(x + i, y + j, c); L.aux(x + i, y + j, 0, 46 + Math.floor((1 - j / h) * 30 + hash2(x + i, y + j) * 18));
  }
  // weeds and gravel
  for (let i = 0; i < w; i += 1) {
    if (hash2(i, 5) < 0.35) { const hh = 3 + Math.floor(hash2(i, 6) * 7); for (let j = 0; j < hh; j++) { L.px(x + i, y + h - 1 - j, A.weed); L.aux(x + i, y + h - 1 - j, 0, 20); } }
    L.px(x + i, y + h - 1, shade(A.awnCream, 0.5));
  }
  for (const [fx, fy] of [[6, 6], [16, 10], [27, 5], [34, 12], [22, 15]]) {
    if (fx + 3 >= w) continue;
    L.rect(x + fx, y + fy, 3, 2, A.fish); L.px(x + fx - 1, y + fy, A.fish); L.emit(x + fx - 1, y + fy, 4, 2, 90);
  }
  L.rect(x, y - 1, w, 1, shade(A.teal, 1.1)); L.emit(x, y - 1, w, 1, 255); // tube light on the lid
}

function shutter(L, x, w, top, bottom, seed) {
  L.rect(x - 1, top - 4, w + 2, 4, A.concreteDark);
  for (let y = top; y < bottom; y++) {
    const band = (y - top) % 3 === 2;
    for (let i = 0; i < w; i++) L.px(x + i, y, shade(band ? A.shutterDark : A.shutter, 0.7 + hash2(x + i, y + seed) * 0.15));
  }
  const r = rng(seed);
  for (let k = 0; k < w / 5; k++) {
    const sx = x + r.int(0, w - 1), sy = top + r.int(0, 6), len = r.int(6, bottom - sy);
    for (let j = 0; j < len; j++) if (r() < 0.8) L.px(sx, sy + j, A.rust, 80);
  }
}

function backDoor(L, x, y, w, h) {
  L.rect(x - 2, y - 2, w + 4, h + 2, A.wallDark);
  L.noisy(x, y, w, h, A.door, 0.15, x);
  L.rect(x + 2, y + 3, w - 4, 1, shade(A.door, 0.7)); L.rect(x + 2, y + h - 10, w - 4, 1, shade(A.door, 0.7));
  L.rect(x + w - 4, y + Math.floor(h / 2), 2, 2, A.metalLight); // handle
  L.rect(x - 3, y - 5, w + 6, 2, A.metal); // little rain hood over the door
}

function ground(L) {
  for (let y = GY; y < RH; y++) for (let x = 0; x < RW; x++) {
    const c = y < GY + 2 ? A.curb : shade(A.asphalt, 0.85 + hash2(x, y) * 0.3);
    L.px(x, y, c);
  }
  // a drain grate and a few cracks
  for (let i = 0; i < 12; i++) L.px(330 + i, GY + 3, i % 2 ? A.wallDark : A.metal);
  L.wet(0, GY, RW, RH - GY, 150, GY);
}

function puddle(L, x0, x1) {
  for (let x = x0; x <= x1; x++) {
    const edge = Math.min(x - x0, x1 - x) < 3;
    for (let y = GY; y < GY + (edge ? 2 : 4); y++) { L.px(x, y, A.puddle); L.aux(x, y, 1, 255); L.aux(x, y, 2, y - GY); }
  }
}

function shrine(L, x, y) {
  // tiny wall shrine on the landing: the checkpoint. One glowing incense tip.
  L.rect(x, y - 12, 9, 8, A.shrine); L.rect(x - 1, y - 13, 11, 1, shade(A.shrine, 1.3));
  L.rect(x + 2, y - 10, 5, 4, hex('#2a0c0e'));
  L.px(x + 4, y - 8, hex('#ffb060')); L.aux(x + 4, y - 8, 0, 255);
  L.px(x + 4, y - 4, A.metal); L.px(x + 4, y - 3, A.metal);
  L.rect(x - 1, y - 4, 11, 1, shade(A.wood, 0.8));
}

// Vertical fish-shop sign: a lit teal panel with brighter tube glyphs and a tube border, like mood-teal.png.
function tealSign(L, x, y, w, h, seed) {
  L.rect(x - 2, y - 2, w + 4, h + 4, hex('#101317'));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const edge = i === 0 || j === 0 || i === w - 1 || j === h - 1;
    L.px(x + i, y + j, edge ? A.tealTube : shade(A.tealGlow, 0.8 + hash2(x + i, y + j) * 0.2));
    L.aux(x + i, y + j, 0, edge ? 200 : 95);
  }
  const r = rng(seed);
  for (let c = 0; c < Math.floor((h - 4) / 10); c++) {
    // one invented hangul-like block per cell: a vertical, a bar, and sometimes a ring
    const cy = y + 3 + c * 10, cx = x + 2;
    const vx = cx + r.int(4, w - 6);
    for (let k = 0; k < 7; k++) { L.px(vx, cy + k, A.tealTube); L.aux(vx, cy + k, 0, 255); }
    const by = cy + r.int(1, 5);
    for (let k = 0; k < vx - cx; k++) { L.px(cx + k, by, A.tealTube); L.aux(cx + k, by, 0, 255); }
    if (r() < 0.5) for (const [dx, dy] of [[1, 5], [2, 5], [3, 6], [2, 7], [1, 7], [0, 6]]) { L.px(cx + dx, cy + dy, A.tealTube); L.aux(cx + dx, cy + dy, 0, 255); }
  }
  L.line(x + Math.floor(w / 2), y - 7, x + Math.floor(w / 2), y - 3, A.pole);
}

function farAlley(w, h) {
  // reuse the market skyline, then a faint second teal sign far away for the mood
  const L = farLayer(w, h);
  for (let j = 0; j < 14; j++) for (let i = 0; i < 3; i++) if (hash2(i, j) < 0.7) L.set(400 + i, 52 + j, hex('#3fb8b0'), 250);
  return L;
}

export function buildAlley() {
  const rows = tileRows();
  const { tiles } = parseTiles(rows);
  const play = createLayer(RW, RH), front = createLayer(RW, RH);
  const midP = 0.6, farP = 0.25;
  const far = farAlley(Math.ceil(W + (RW - W) * farP) + 2, Math.ceil(H + (RH - H) * farP) + 4);
  const mid = midLayer(Math.ceil(W + (RW - W) * midP) + 2, Math.ceil(H + (RH - H) * midP) + 4);

  // --- the shaft's back wall: a deeper, darker building seen between the two near ones ---
  concrete(play, SX0, 24, SX1, MASS_BOT, A.back, 3);
  play.rect(SX0, 20, SX1 - SX0, 4, A.wallDark);                       // its roofline
  play.rect(176, 6, 20, 12, shade(A.back, 1.15)); play.rect(178, 18, 1, 4, A.back); play.rect(193, 18, 1, 4, A.back); // water tank
  for (const wy of [64, 98, 200, 268, 334]) window2(play, 184, wy, 8, 10, wy, false);
  window2(play, 186, 128, 12, 14, 77, true);                         // THE warm window, high up
  play.rect(200, 30, 2, MASS_BOT - 30, A.metal); play.rect(204, 40, 1, MASS_BOT - 40, A.metal); // service pipes
  for (let y = 60; y < MASS_BOT; y += 40) play.rect(199, y, 7, 2, A.wallDark);
  laundry(play, SX0, 112, SX1, 110, 4);
  laundry(play, SX0, 186, SX1, 190, 9);  // above the landing, clear of the ledge
  for (let k = 0; k < 4; k++) play.cable(SX0, 52 + k * 70, SX1, 60 + k * 66, 6 + k, A.cable);

  // --- left building ---
  concrete(play, 0, LROOF, SX0, MASS_BOT, A.wall, 11);
  play.rect(0, LROOF, SX0, 3, shade(A.concrete, 1.05)); play.wet(0, LROOF, SX0, 1, 140); // parapet cap
  play.rect(52, 6, 1, LROOF - 6, A.pole); play.rect(46, 12, 13, 1, A.pole); play.rect(48, 20, 9, 1, A.pole); // antenna
  play.px(52, 5, hex('#ff3040')); play.aux(52, 5, 0, 255);
  windows(play, 4, SX0 - 8, LROOF, MASS_BOT, 11, (x, y, w) => x + w > 112 && x < 132 && y > 150 && y < 216);
  cableRun(play, 98, LROOF + 3, MASS_BOT, 3);
  drainpipe(play, SX0 - 5, LROOF + 3, MASS_BOT);
  play.rect(SX0 - 1, LROOF, 1, MASS_BOT - LROOF, shade(A.concrete, 0.9)); // edge catches light
  // a faded vertical sign box on the left building (unlit, just a form in the dark)
  play.rect(118, 170, 10, 38, A.wallDark); play.rect(119, 171, 8, 36, hex('#2c2630'));

  // --- right building ---
  concrete(play, SX1, RROOF, RW, MASS_BOT, A.wall, 23);
  play.rect(SX1, RROOF, RW - SX1, 3, shade(A.concrete, 1.05)); play.wet(SX1, RROOF, RW - SX1, 1, 140);
  windows(play, SX1 + 8, RW, RROOF, MASS_BOT, 23, (x, y, w) => y + 20 > NOTCH.y0 - 6 && y < NOTCH.y1 + 6 && x < NOTCH.x1 + 8);
  cableRun(play, 352, RROOF + 3, MASS_BOT, 2);
  drainpipe(play, 420, RROOF + 3, MASS_BOT);
  drainpipe(play, SX1 + 2, RROOF + 3, MASS_BOT);
  play.rect(SX1, RROOF, 1, MASS_BOT - RROOF, shade(A.concrete, 0.9));
  // rooftop: water tank on legs and a stair hut, both just forms against the sky
  play.rect(330, 30, 34, 26, shade(A.metal, 1.1)); play.rect(330, 30, 34, 2, A.metalLight);
  for (let k = 0; k < 4; k++) play.rect(331 + k * 10, 56, 2, RROOF - 56, A.pole);
  for (let y = 34; y < 56; y += 5) play.rect(330, y, 34, 1, A.metal);
  play.rect(392, 40, 34, 24, A.wallDark); play.rect(390, 38, 38, 3, A.concreteDark); play.rect(400, 48, 10, 16, A.door);
  railing(play, 432, RW, RROOF, 7);

  // --- the landing (fire-escape notch) ---
  concrete(play, NOTCH.x0, NOTCH.y0, NOTCH.x1, NOTCH.y1, shade(A.back, 0.85), 41);
  play.rect(NOTCH.x0, NOTCH.y0, NOTCH.x1 - NOTCH.x0, 3, A.wallDark);       // soffit
  backDoor(play, 292, 230, 16, NOTCH.y1 - 230);                            // the lookout came out here
  shrine(play, 222, NOTCH.y1);
  railing(play, 236, 286, NOTCH.y1, 9);
  grating(play, NOTCH.x0, NOTCH.x1, NOTCH.y1);
  // the ledge: one clean steel lip so it reads as a foothold, not a scribble
  play.rect(LEDGE[0], LEDGE[2], LEDGE[1] - LEDGE[0], 1, hex('#6a6e78')); play.rect(LEDGE[0], LEDGE[2] + 1, LEDGE[1] - LEDGE[0], 2, A.wallDark);
  play.wet(LEDGE[0], LEDGE[2], LEDGE[1] - LEDGE[0], 1, 70);
  play.rect(LEDGE[1] - 1, LEDGE[2] - 7, 1, 7, A.metal); play.rect(LEDGE[0], LEDGE[2] - 7, LEDGE[1] - LEDGE[0], 1, A.metal);
  play.line(LEDGE[1] - 1, LEDGE[2] + 2, SX0 + 1, LEDGE[2] + 14, A.metal); // bracket
  play.rect(250, 219, 1, 6, A.cable); play.rect(249, 225, 3, 2, hex('#c8a870')); play.emit(249, 225, 3, 2, 150); // weak bulb on a cord: just enough to rim the lookout

  // --- alley floor zone (back plane) ---
  concrete(play, 0, MASS_BOT, RW, GY, A.wall, 57, false); // no floor ledges here: only the stairs read as ledges
  for (const x of [0, RW - 2 * TILE]) { play.rect(x, MASS_BOT, 2 * TILE, GY - MASS_BOT, shade(A.wall, 0.8)); play.rect(x + (x ? 0 : 2 * TILE - 1), MASS_BOT, 1, GY - MASS_BOT, A.wallDark); } // corner pillars
  play.rect(0, MASS_BOT, RW, 3, A.wallDark); // underside of the masses
  for (let x = 16; x < RW - 16; x++) if (hash2(x, 3) < 0.08) play.px(x, MASS_BOT + 3 + Math.floor(hash2(x, 4) * 2), hex('#7a8aa0'), 120);
  // fish shop
  play.rect(20, 392, 132, 10, hex('#16171c'));                 // fascia
  for (let i = 0; i < 6; i++) play.rect(30 + i * 20, 395, 12, 3, shade(A.awnCream, 0.28)); // faded painted letters
  tealSign(play, 26, 410, 12, 44, 17);
  corrugatedAwning(play, 46, 152, 430);
  backDoor(play, 50, 452, 18, GY - 452);
  fishTank(play, 76, 458, 42, 26);
  play.rect(74, 486, 46, 3, A.concreteDark);                    // counter under the tank
  shutter(play, 124, 26, 452, GY, 5);
  stool(play, 86, GY, A.stoolRed); stool(play, 100, GY, A.stoolBlue);
  crate(play, 128, GY - 8, 12, 8);
  // middle: pipes, meters, posters under the shaft mouth
  drainpipe(play, 160, MASS_BOT + 3, GY);
  for (const [px, py] of [[238, 410], [266, 404]]) { play.rect(px, py, 12, 16, A.poster); play.rect(px + 1, py + 1, 10, 3, shade(A.poster, 1.3)); }
  play.rect(220, 470, 8, 10, A.metal); play.rect(221, 471, 6, 3, A.metalLight);   // meter box
  // fire-escape stairs: gratings, railings, stringers bolted to the wall
  for (const [x0, x1, y] of STEPS) { grating(play, x0, x1, y); railing(play, x0, x1, y, 8); }
  play.line(248, 480, 230, 450, A.metal); play.line(208, 448, 190, 418, A.metal); play.line(170, 416, 170, 386, A.metal);
  play.line(288, 482, 300, GY, A.metal);
  // right side: garage shutter, back door, bins, crates
  shutter(play, 300, 74, 440, GY, 9);
  backDoor(play, 412, 466, 18, GY - 466);
  acUnit(play, 434, 424);
  play.rect(436, GY - 16, 14, 16, A.bin); play.rect(435, GY - 17, 16, 2, shade(A.bin, 1.4));
  crate(play, 380, GY - 10, 14, 10); crate(play, 384, GY - 18, 10, 8);
  // caged bulb over the back door: the only light on the enforcer besides his cigarette
  play.rect(419, 448, 1, 10, A.cable); play.rect(417, 458, 5, 1, A.metal);
  play.rect(418, 459, 3, 3, hex('#e8c890')); play.emit(418, 459, 3, 3, 255);
  play.px(417, 460, A.metal); play.px(421, 460, A.metal);

  ground(play);
  puddle(play, 56, 116); puddle(play, 300, 352); puddle(play, 392, 420);

  // occluders: every solid tile blocks light
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) if (tiles[ty * TW + tx] === 1) play.occlude(tx * TILE, ty * TILE, TILE, TILE);

  // front layer: one laundry line across the lower shaft, a power pole and its cables at the alley mouth
  laundry(front, SX0, 330, SX1, 326, 13);
  front.rect(466, 380, 4, GY - 380, hex('#1a1a20')); front.rect(466, 380, 1, GY - 380, hex('#2a2a32'));
  for (let y = 420; y < 470; y += 14) front.rect(463, y, 10, 1, hex('#1a1a20'));
  front.cable(440, 384, 468, 392, 3, A.cable);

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
    },
    exits: [{ x0: 440, x1: RW, y0: 0, y1: RROOF + 2, to: 'roofs', entry: 'west' }],
    splashLines: [[16, RW - 16, GY], [46, 152, 430], [0, SX0, LROOF], [SX1, RW, RROOF], ...STEPS, LEDGE, [434, 448, 424]],
    drips: [[46, 152, 444, GY], [172, 212, 120, MASS_BOT], [NOTCH.x0, NOTCH.x1, NOTCH.y0 + 3, NOTCH.y1], [16, SX0, 387, GY], [SX1, RW - 16, 387, GY], [434, 448, 434, GY]],
  };
}
