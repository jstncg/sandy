// Gom Market (M1 + M2). Built to match refs/main-ref/KOWSEO.png and refs/locked/market/market.png:
// shuttered shop fronts, rusty awnings, one magenta sign, one sodium streetlight cone, a bulb-lit stall with a
// fish tank, everything else falling off to near-black.
import { TILE, W, H, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer } from '../../engine/painter.js';
import { parseTiles } from '../world.js';

const TW = 180, TH = 34, GROUND = 28;
const RW = TW * TILE, RH = TH * TILE, GY = GROUND * TILE; // ground surface y = 224

export const C = {
  brick: hex('#2f2a33'), brickDark: hex('#1d1a22'), concrete: hex('#3a3a42'), concreteDark: hex('#25252c'),
  shutter: hex('#4a4c54'), shutterDark: hex('#2e3038'), rust: hex('#5a3a2e'), asphalt: hex('#1b1b22'),
  curb: hex('#3c3c44'), puddle: hex('#101018'), awnRed: hex('#6e2a2e'), awnCream: hex('#7d7468'),
  awnGreen: hex('#24503f'), pole: hex('#2a2a30'), stripe: hex('#8a7a30'), wood: hex('#4a3426'),
  table: hex('#3a3236'), crate: hex('#4a3a2c'), stoolRed: hex('#7a2228'), stoolBlue: hex('#23406a'),
  windowLit: hex('#d9a35c'), windowDim: hex('#2a2630'), ac: hex('#6a6a70'), tarp: hex('#2d3a4a'),
  magenta: hex('#ff4fc8'), magentaTube: hex('#ff86dc'), teal: hex('#3fe0d0'), amber: hex('#ffb35c'),
  glass: hex('#1d3a44'), fish: hex('#e0803a'), steam: hex('#8a8a94'), cable: hex('#141418'),
};

export function tileRows() {
  const g = [];
  for (let y = 0; y < TH; y++) g.push(new Array(TW).fill('.'));
  const rect = (ch, x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = ch; };
  rect('#', 0, GROUND, TW - 1, TH - 1);            // street
  rect('#', 0, 0, 1, GROUND - 1);                  // west wall
  rect('#', TW - 1, 0, TW - 1, GROUND - 1);        // east wall
  rect('=', 3, 20, 13, 20);                        // start awning
  rect('=', 19, 16, 25, 16);                       // AC ledge / fire escape
  rect('=', 35, 15, 41, 15);
  rect('=', 60, 19, 73, 19);                       // stall awnings
  rect('=', 78, 19, 91, 19);
  rect('=', 96, 19, 111, 19);
  rect('#', 114, 26, 116, 27);                     // crate stack (checkpoint cat sits here)
  rect('=', 128, 17, 136, 17);                     // balcony
  rect('#', 166, 0, 169, GROUND - 2);              // shuttered building: only an 8 px gap at the bottom
  return g.map((r) => r.join(''));
}

// Hangul-ish neon glyph strokes inside a box.
export function neonGlyphs(L, x, y, w, h, seed, tube, glow) {
  const r = rng(seed);
  const cells = Math.floor(h / 9);
  for (let c = 0; c < cells; c++) {
    const cy = y + 2 + c * 9;
    const strokes = r.int(2, 3);
    for (let s = 0; s < strokes; s++) {
      const horiz = r() < 0.5;
      const sx = x + 2 + r.int(0, w - 6), sy = cy + r.int(0, 5);
      const len = horiz ? r.int(2, w - 4) : r.int(3, 6);
      for (let k = 0; k < len; k++) {
        const px = horiz ? Math.min(x + w - 3, sx + k) : sx, py = horiz ? sy : Math.min(cy + 7, sy + k);
        L.px(px, py, tube); L.aux(px, py, 0, 255);
      }
    }
    // small circle (ieung)
    if (r() < 0.5) {
      const ox = x + Math.floor(w / 2) - 1, oy = cy + 5;
      for (const [dx, dy] of [[0, 0], [1, 0], [2, 1], [1, 2], [0, 2], [-1, 1]]) { L.px(ox + dx, oy + dy, tube); L.aux(ox + dx, oy + dy, 0, 255); }
    }
  }
  // dim glow fill
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const idx = ((y + j) * L.w + (x + i)) * 4;
    if (L.auxBuf[idx] === 0) { L.px(x + i, y + j, glow, 255); L.aux(x + i, y + j, 0, 70); }
  }
}

export function sign(L, x, y, w, h, seed, tube, glow) {
  L.rect(x - 1, y - 1, w + 2, h + 2, hex('#15141a'));
  neonGlyphs(L, x, y, w, h, seed, tube, glow);
  L.line(x + Math.floor(w / 2), y - 6, x + Math.floor(w / 2), y - 2, C.pole); // bracket
}

export function shutterFront(L, x, w, top, seed) {
  // roll shutter from top to ground
  L.rect(x, top - 3, w, 3, C.concreteDark);
  for (let y = top; y < GY; y++) {
    const band = (y - top) % 3 === 2;
    for (let i = 0; i < w; i++) {
      const n = hash2(x + i, y + seed) * 0.18;
      L.px(x + i, y, shade(band ? C.shutterDark : C.shutter, 0.85 + n));
    }
  }
  // grime + rust streaks
  const r = rng(seed);
  for (let k = 0; k < w / 6; k++) {
    const sx = x + r.int(0, w - 1), sy = top + r.int(0, 10), len = r.int(6, GY - top - sy + top);
    for (let j = 0; j < len; j += 1) if (r() < 0.8) L.px(sx, sy + j, C.rust, 90);
  }
  // graffiti tag
  if (r() < 0.6) {
    const gx = x + r.int(4, Math.max(5, w - 20)), gy = GY - r.int(14, 22);
    for (let k = 0; k < 14; k++) L.px(gx + k, gy + Math.round(Math.sin(k * 0.9 + seed) * 2), hex('#6a4a7a'), 160);
  }
}

export function awning(L, x0, x1, y, colA, colB) {
  // front view of a sloped canopy: vertical stripes, lit lip on top, scalloped valance, drips
  const AH = 9;
  for (let x = x0; x <= x1; x++) {
    const stripe = Math.floor((x - x0) / 5) % 2 === 0;
    const c = stripe ? colA : colB;
    for (let j = 0; j < AH; j++) L.px(x, y + j, shade(c, 0.75 + j * 0.035 + hash2(x, y + j) * 0.12));
    // valance: scallops 5 px wide, 3 px deep
    const u = (x - x0) % 5;
    const depth = u === 0 ? 0 : u === 2 ? 3 : 2;
    for (let j = 0; j < depth; j++) L.px(x, y + AH + j, shade(c, 0.62));
    if (hash2(x, 77) < 0.07) L.px(x, y + AH + 3 + Math.floor(hash2(x, 78) * 3), hex('#7a8aa0'), 140);
    L.wet(x, y, 1, 1, 90);
  }
  L.rect(x0 - 1, y - 1, x1 - x0 + 3, 1, shade(colB, 1.25)); // wet lip catches light
  L.rect(x0, y + AH + 3, 1, GY - y - AH - 3, C.pole);
  L.rect(x1, y + AH + 3, 1, GY - y - AH - 3, C.pole);
}

export function stool(L, x, c) { L.rect(x, GY - 6, 5, 1, shade(c, 1.2)); L.rect(x, GY - 5, 5, 1, c); L.rect(x, GY - 4, 1, 4, c); L.rect(x + 4, GY - 4, 1, 4, c); }
export function crate(L, x, y, w, h) {
  L.noisy(x, y, w, h, C.crate, 0.2, x);
  L.rect(x, y, w, 1, shade(C.crate, 1.3)); L.rect(x, y + h - 1, w, 1, shade(C.crate, 0.6));
  for (let k = 3; k < w; k += 4) L.rect(x + k, y + 1, 1, h - 2, shade(C.crate, 0.75));
}
export function acUnit(L, x, y) {
  L.rect(x, y, 14, 10, C.ac); L.rect(x, y, 14, 1, shade(C.ac, 1.3)); L.rect(x, y + 9, 14, 1, shade(C.ac, 0.6));
  for (let k = 0; k < 4; k++) { L.px(x + 4 + k, y + 3, shade(C.ac, 0.5)); L.px(x + 3, y + 4 + k, shade(C.ac, 0.5)); L.px(x + 8, y + 4 + k, shade(C.ac, 0.5)); L.px(x + 4 + k, y + 8, shade(C.ac, 0.5)); }
  L.rect(x + 10, y + 3, 3, 5, shade(C.ac, 0.7));
}
export function window_(L, x, y, lit, seed) {
  L.rect(x - 1, y - 1, 12, 14, C.brickDark);
  const r = rng(seed);
  for (let j = 0; j < 12; j++) for (let i = 0; i < 10; i++) {
    const frame = i === 5 || j === 6;
    if (frame) { L.px(x + i, y + j, C.brickDark); continue; }
    if (lit) { L.px(x + i, y + j, shade(C.windowLit, 0.8 + 0.3 * hash2(x + i, y + j))); L.aux(x + i, y + j, 0, 70); }
    else L.px(x + i, y + j, shade(C.windowDim, 0.9 + r() * 0.2));
  }
  L.rect(x - 2, y + 12, 14, 1, C.concrete); // sill
}

export function facade(L) {
  // continuous wall of old buildings behind the street (y 0..GY)
  const r = rng(7);
  let x = 0;
  const lit = new Set([6, 19, 31]); // one or two lit windows per screen at most
  let b = 0;
  while (x < RW) {
    const bw = r.int(110, 190);
    const base = r() < 0.5 ? C.brick : C.concrete;
    for (let y = 0; y < GY; y++) for (let i = 0; i < bw && x + i < RW; i++) {
      const brick = base === C.brick && ((y % 4 === 0) || ((x + i + (Math.floor(y / 4) % 2) * 4) % 8 === 0));
      L.px(x + i, y, shade(brick ? C.brickDark : base, 0.8 + hash2(x + i, y) * 0.25));
    }
    // edge pipe
    L.rect(x + bw - 3, 0, 2, GY, shade(C.pole, 1.2));
    // floors of windows
    for (let fy = 18; fy < 150; fy += 34) {
      for (let wx = x + 14; wx < x + bw - 20; wx += 30) {
        b++;
        window_(L, wx, fy, lit.has(b), b);
        if (r() < 0.25) acUnit(L, wx + 12, fy + 16);
      }
    }
    x += bw;
  }
}

export function ground(L) {
  for (let y = GY; y < RH; y++) for (let x = 0; x < RW; x++) {
    const n = hash2(x, y);
    const c = y < GY + 2 ? C.curb : shade(C.asphalt, 0.85 + n * 0.3);
    L.px(x, y, c);
  }
  L.wet(0, GY, RW, RH - GY, 150, GY);
}

export function puddle(L, x0, x1) {
  for (let x = x0; x <= x1; x++) {
    const edge = Math.min(x - x0, x1 - x) < 3;
    for (let y = GY; y < GY + (edge ? 2 : 4); y++) { L.px(x, y, C.puddle); L.aux(x, y, 1, 255); L.aux(x, y, 2, y - GY); }
  }
}

export function streetlight(L, x, top) {
  L.rect(x, top, 2, GY - top, C.pole);
  L.rect(x - 1, GY - 10, 4, 10, shade(C.pole, 1.2));
  for (let k = 0; k < 12; k++) L.px(x - k, top + Math.floor(k / 4), C.pole); // arm
  L.rect(x - 15, top + 2, 6, 2, hex('#3a3a3a'));
  L.rect(x - 14, top + 4, 4, 1, C.amber); L.aux(x - 14, top + 4, 0, 255); L.aux(x - 13, top + 4, 0, 255); L.aux(x - 12, top + 4, 0, 255); L.aux(x - 11, top + 4, 0, 255);
  // hazard stripes on pole base
  for (let y = GY - 30; y < GY - 12; y++) if (Math.floor(y / 3) % 2) L.rect(x, y, 2, 1, C.stripe);
}

export function stall(L, x0, x1, opts) {
  // table + goods under an awning
  L.rect(x0 + 2, GY - 12, x1 - x0 - 3, 2, C.table);
  L.rect(x0 + 3, GY - 10, 1, 10, C.table); L.rect(x1 - 3, GY - 10, 1, 10, C.table);
  if (opts.steamer) {
    for (let k = 0; k < 3; k++) { const sx = x0 + 8 + k * 9; L.rect(sx, GY - 18, 7, 6, C.wood); L.rect(sx, GY - 19, 7, 1, shade(C.wood, 1.4)); }
  }
  if (opts.fruit) {
    for (let k = 0; k < 18; k++) { const fx = x0 + 20 + (k % 9) * 2, fy = GY - 14 - Math.floor(k / 9) * 2; L.px(fx, fy, k % 3 ? hex('#b0502a') : hex('#6a8a2a')); }
  }
  if (opts.tank) {
    const tx = opts.tank, ty = GY - 26;
    L.rect(tx - 1, ty - 1, 26, 16, hex('#2a2e34'));
    for (let j = 0; j < 14; j++) for (let i = 0; i < 24; i++) {
      const c = mix(C.glass, C.teal, 0.25 + 0.2 * Math.sin((i + j) * 0.4));
      L.px(tx + i, ty + j, c); L.aux(tx + i, ty + j, 0, 150 + Math.floor(hash2(tx + i, ty + j) * 60));
    }
    for (const [fx, fy] of [[5, 5], [14, 8], [18, 3]]) { L.rect(tx + fx, ty + fy, 3, 2, C.fish); L.aux(tx + fx, ty + fy, 0, 200); }
  }
}

export function tarp(F, x0, x1, top) {
  // hanging tarp in the FRONT layer: Kit can hide behind it
  for (let x = x0; x <= x1; x++) {
    const sag = Math.round(Math.sin(((x - x0) / (x1 - x0)) * Math.PI) * 2);
    for (let y = top + sag; y < GY; y++) {
      const fold = Math.floor((x - x0) / 3) % 2;
      F.px(x, y, shade(C.tarp, (fold ? 0.85 : 1) * (0.9 + hash2(x, y) * 0.15)));
    }
  }
}

export function cables(L) {
  const r = rng(31);
  for (let k = 0; k < 14; k++) {
    const x0 = r.int(0, RW - 200), x1 = x0 + r.int(80, 220);
    L.cable(x0, r.int(40, 120), x1, r.int(40, 120), r.int(6, 18), C.cable);
  }
}

export function farLayer(w, h) {
  const L = createLayer(w, h);
  const r = rng(3);
  let x = 0;
  while (x < w) {
    const bw = r.int(26, 60), top = r.int(20, 120);
    const c = shade(hex('#3a3550'), 0.6 + r() * 0.4);
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) L.px(x + i, y, c);
    for (let wy = top + 6; wy < h - 10; wy += 7) for (let wx = x + 3; wx < x + bw - 3; wx += 5)
      if (r() < 0.04) { L.set(wx, wy, hex('#e0a868'), 250); L.set(wx + 1, wy, hex('#e0a868'), 250); }
    if (r() < 0.3) { L.rect(x + bw / 2, top - 10, 1, 10, c); L.set(x + bw / 2, top - 11, hex('#ff3040'), 250); }
    x += bw + r.int(0, 6);
  }
  return L;
}

export function midLayer(w, h) {
  const L = createLayer(w, h);
  const r = rng(5);
  let x = 0;
  while (x < w) {
    const bw = r.int(70, 130), top = r.int(10, 60);
    const c = shade(hex('#2c2834'), 0.8 + r() * 0.3);
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) L.px(x + i, y, shade(c, 0.9 + hash2(x + i, y) * 0.15));
    for (let wy = top + 8; wy < h - 30; wy += 14) for (let wx = x + 6; wx < x + bw - 8; wx += 12) {
      const lit = r() < 0.07;
      for (let j = 0; j < 6; j++) for (let i = 0; i < 5; i++) {
        if (lit) L.set(wx + i, wy + j, shade(hex('#e8a860'), 0.7 + hash2(wx + i, wy + j) * 0.4), 250);
        else L.px(wx + i, wy + j, shade(c, 0.6));
      }
    }
    // water tank
    if (r() < 0.4) { const tx = x + r.int(10, bw - 30); L.rect(tx, top - 16, 18, 12, shade(c, 1.1)); L.rect(tx + 2, top - 4, 1, 4, c); L.rect(tx + 15, top - 4, 1, 4, c); }
    x += bw;
  }
  return L;
}

export function buildMarket() {
  const rows = tileRows();
  const { tiles } = parseTiles(rows);
  const play = createLayer(RW, RH), front = createLayer(RW, RH);
  const midP = 0.6, farP = 0.25;
  const far = farLayer(Math.ceil(W + (RW - W) * farP) + 2, H + 4);
  const mid = midLayer(Math.ceil(W + (RW - W) * midP) + 2, H + 4);

  facade(play);
  cables(play);
  // shop fronts at street level
  shutterFront(play, 16, 70, 170, 1);
  shutterFront(play, 120, 40, 176, 2);
  shutterFront(play, 236, 90, 168, 3);
  shutterFront(play, 470, 60, 172, 4);
  shutterFront(play, 930, 120, 166, 5);
  shutterFront(play, 1180, 70, 170, 6);
  shutterFront(play, 1328, 52, 40, 7); // the gated building (solid tiles); bottom gap is open
  play.rect(1328, GY - 8, 32, 8, hex('#050508')); // dark gap under the shutter
  // start: awning + stools (ref: kid under awning by the magenta sign)
  awning(play, 24, 111, 160, C.awnRed, C.awnCream);
  stool(play, 52, C.stoolRed); stool(play, 70, C.stoolBlue);
  sign(play, 30, 110, 13, 44, 11, C.magentaTube, shade(C.magenta, 0.55));
  // fire escape ledges
  play.rect(152, 128, 56, 2, C.pole); for (let k = 152; k < 208; k += 6) play.rect(k, 130, 1, 6, C.pole);
  play.rect(280, 120, 56, 2, C.pole); for (let k = 280; k < 336; k += 6) play.rect(k, 122, 1, 6, C.pole);
  acUnit(play, 170, 114); acUnit(play, 300, 106);
  // streetlight
  streetlight(play, 268, 66);
  crate(play, 360, GY - 10, 14, 10); crate(play, 376, GY - 7, 10, 7);
  // stalls
  awning(play, 480, 591, 152, C.awnGreen, C.awnCream);
  awning(play, 624, 735, 152, C.awnRed, C.awnCream);
  awning(play, 768, 895, 152, C.awnGreen, C.awnRed);
  stall(play, 480, 591, { tank: 500, steamer: false });
  stall(play, 624, 735, { steamer: true });
  stall(play, 768, 895, { fruit: true });
  // bulb on a cord under awning 2
  play.line(684, 157, 684, 166, C.cable); play.rect(683, 167, 3, 3, hex('#ffd890')); play.emit(683, 167, 3, 3, 255);
  // checkpoint crates
  crate(play, 912, GY - 16, 24, 16);
  // balcony and second sign
  play.rect(1024, 136, 72, 2, C.pole); for (let k = 1024; k < 1096; k += 5) play.rect(k, 138, 1, 7, C.pole);
  sign(play, 1170, 112, 9, 40, 23, C.magentaTube, shade(C.magenta, 0.55));
  stool(play, 1210, C.stoolRed);
  ground(play);
  puddle(play, 300, 330); puddle(play, 960, 1080); puddle(play, 1160, 1270); puddle(play, 40, 60);
  // occluders: every solid tile blocks light
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) if (tiles[ty * TW + tx] === 1) play.occlude(tx * TILE, ty * TILE, TILE, TILE);
  // tarps (hide spots) in the front layer
  tarp(front, 596, 618, 168);
  tarp(front, 740, 762, 166);
  tarp(front, 1100, 1126, 172);

  const lights = [
    { id: 'sign1', x: 36, y: 132, radius: 110, r: 1.5, g: 0.3, b: 1.05, haze: 0.9, flicker: 0.04 },
    { id: 'street', x: 256, y: 72, radius: 230, r: 1.7, g: 0.95, b: 0.42, haze: 0.5, cone: 0.62, dirX: 0.05, dirY: 1 },
    { id: 'tank', x: 512, y: 205, radius: 70, r: 0.2, g: 0.9, b: 0.85, haze: 0.5 },
    { id: 'bulb', x: 684, y: 170, radius: 92, r: 1.5, g: 1.0, b: 0.55, haze: 0.8 },
    { id: 'sign2', x: 1174, y: 132, radius: 120, r: 1.4, g: 0.28, b: 1.0, haze: 0.9, flicker: 0.12 },
    { id: 'window', x: 1040, y: 60, radius: 50, r: 0.6, g: 0.4, b: 0.2, haze: 0.2 },
  ];

  return {
    id: 'market', name: 'Gom Market',
    tw: TW, th: TH, tiles, w: RW, h: RH,
    far, mid, play, front, farP, midP,
    ambient: [0.13, 0.115, 0.18], sky: [0.02, 0.018, 0.034],
    lights,
    hides: [{ x0: 596, x1: 618 }, { x0: 740, x1: 762 }, { x0: 1100, x1: 1126 }],
    puddles: [[300, 330], [960, 1080], [1160, 1270], [40, 60]],
    start: { x: 60, y: GY },
    checkpoints: [{ x: 60, y: GY }, { x: 924, y: GY - 16 }],
    enemies: [
      { kind: 'enforcer', x: 300, y: GY, patrol: [240, 450], loot: 40 },
      { kind: 'lookout', x: 700, y: GY, patrol: [640, 900], loot: 25 },
      { kind: 'enforcer', x: 1150, y: GY, patrol: null, face: -1, turnEvery: 4.5, loot: 60 },
    ],
    pickups: [{ kind: 'boots', x: 860, y: 152 }],
    exits: [{ x0: 1366, x1: RW, y0: 0, y1: RH, to: 'alley', entry: 'bottom' }],
    splashLines: [[0, RW, GY], [24, 111, 159], [480, 591, 151], [624, 735, 151], [768, 895, 151]],
    drips: [[24, 111, 172, GY], [480, 591, 164, GY], [624, 735, 164, GY], [768, 895, 164, GY]],
  };
}
