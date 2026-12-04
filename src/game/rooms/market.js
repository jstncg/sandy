// Gom Market (M1 + M2). Built to match refs/main-ref/KOWSEO.png and refs/locked/market/market.png:
// shuttered shop fronts, rusty awnings, one magenta sign, one sodium streetlight cone, a bulb-lit stall with a
// fish tank, everything else falling off to near-black.
// Detail pass (Dec 2, round 2): same lights, tiles and positions; every surface now carries small readable things
// (brick courses, tiled facades, stained concrete, windows with interiors, AC units with fans, pipes, meters,
// posters, painted shop boards, clutter you can name), rooflines that open onto two parallax layers of towers,
// and a little cheap life in hooks.drawDyn (an AC fan, steam, drips, a TV, fish, a dying sign letter).
import { TILE, W, H, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix, bayer } from '../../engine/painter.js';
import { parseTiles } from '../world.js';
import { brickAt, tileAt, plasterAt, slatAt } from './hires.js';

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

// Shared: alley.js and roofs.js use it. Kept as it was.
export function acUnit(L, x, y) {
  L.rect(x, y, 14, 10, C.ac); L.rect(x, y, 14, 1, shade(C.ac, 1.3)); L.rect(x, y + 9, 14, 1, shade(C.ac, 0.6));
  for (let k = 0; k < 4; k++) { L.px(x + 4 + k, y + 3, shade(C.ac, 0.5)); L.px(x + 3, y + 4 + k, shade(C.ac, 0.5)); L.px(x + 8, y + 4 + k, shade(C.ac, 0.5)); L.px(x + 4 + k, y + 8, shade(C.ac, 0.5)); }
  L.rect(x + 10, y + 3, 3, 5, shade(C.ac, 0.7));
}

// Detail palette (market only). Values stay in the same low-key range as C.
const D = {
  mortar: hex('#3d3a42'), brickA: hex('#3c2d31'), brickB: hex('#33292f'), brickC: hex('#2b2630'), brickD: hex('#40343a'),
  plaster: hex('#3e3c44'), plasterB: hex('#35343c'), tileA: hex('#4a464c'), tileB: hex('#3c3a42'), grout: hex('#29272e'),
  stain: hex('#141218'), frame: hex('#1a181e'), sill: hex('#56535c'), glass: hex('#151820'), glassHi: hex('#2e3646'),
  curtainA: hex('#43303a'), curtainB: hex('#2c3440'), curtainC: hex('#3e3a2e'), warmDeep: hex('#8a4e26'),
  metal: hex('#5c5e66'), metalDark: hex('#303238'), paper: hex('#9c9282'), paperDim: hex('#6c6558'),
  posterRed: hex('#7a3434'), posterBlue: hex('#34506e'), posterYel: hex('#867840'), posterGreen: hex('#3c5a44'),
  bag: hex('#121216'), bagHi: hex('#3c3c4a'), crateBlue: hex('#244c72'), crateRed: hex('#6e2a2c'), crateGreen: hex('#2c5a40'),
  leaf: hex('#26402a'), leafHi: hex('#46683a'), pot: hex('#5e3c2c'), styro: hex('#7c7c84'), copper: hex('#6a4a34'),
  rope: hex('#5a5040'), card: hex('#5a4430'), cardHi: hex('#74604a'), boardRed: hex('#4a2226'), boardBlue: hex('#1e2c42'),
  boardGreen: hex('#1e3a30'), boardCream: hex('#a89a80'), ink: hex('#d8ccb0'), deadTube: hex('#6a4a62'),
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

// Hangul-ish neon glyph strokes inside a box. (Shared: roofs.js uses it. Kept as it was.)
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
    if (L.getAux(x + i, y + j, 0) === 0) { L.px(x + i, y + j, glow, 255); L.aux(x + i, y + j, 0, 70); }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Lettering. Hangul is built from real jamo strokes (consonant + vowel + optional final), so a sign reads as words;
// painted boards use invented Hanzi-like characters (7x7, not real words).

function strokes(P) {
  const Hl = (x0, x1, y) => { for (let x = x0; x <= x1; x++) P(x, y); };
  const Vl = (x, y0, y1) => { for (let y = y0; y <= y1; y++) P(x, y); };
  const Dg = (x0, y0, x1, y1) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let k = 0; k <= n; k++) P(Math.round(x0 + (x1 - x0) * k / n), Math.round(y0 + (y1 - y0) * k / n));
  };
  const O = (x, y, w, h) => {
    const cx = x + (w - 1) / 2, cy = y + (h - 1) / 2, rx = (w - 1) / 2, ry = (h - 1) / 2, seen = new Set();
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2, px = Math.round(cx + Math.cos(a) * rx), py = Math.round(cy + Math.sin(a) * ry);
      const key = px * 4096 + py;
      if (!seen.has(key)) { seen.add(key); P(px, py); }
    }
  };
  return { Hl, Vl, Dg, O };
}

function jamo(G, k, x, y, w, h) {
  const r = x + w - 1, b = y + h - 1, my = y + ((h - 1) >> 1), mx = x + ((w - 1) >> 1);
  switch (k) {
    case 0: G.Hl(x, r, y); G.Vl(r, y, b); break;                                     // ㄱ
    case 1: G.Vl(x, y, b); G.Hl(x, r, b); break;                                     // ㄴ
    case 2: G.Hl(x, r, y); G.Vl(x, y, b); G.Hl(x, r, b); break;                      // ㄷ
    case 3: G.Hl(x, r, y); G.Vl(r, y, my); G.Hl(x, r, my); G.Vl(x, my, b); G.Hl(x, r, b); break; // ㄹ
    case 4: G.Hl(x, r, y); G.Hl(x, r, b); G.Vl(x, y, b); G.Vl(r, y, b); break;       // ㅁ
    case 5: G.Vl(x, y, b); G.Vl(r, y, b); G.Hl(x, r, my); G.Hl(x, r, b); break;      // ㅂ
    case 6: G.Dg(mx, y, x, b); G.Dg(mx + 1, my, r, b); break;                        // ㅅ
    case 7: G.O(x, y, w, h); break;                                                  // ㅇ
    case 8: G.Hl(x, r, y); G.Dg(mx, y + 1, x, b); G.Dg(mx + 1, my + 1, r, b); break; // ㅈ
    default: G.Hl(mx - 1, mx + 1, y); G.Hl(x, r, y + 2); G.O(x + 1, y + 3, Math.max(3, w - 2), Math.max(3, h - 3)); // ㅎ
  }
}

// One Hangul syllable block in (x, y, w, h). P(x, y) plots a pixel.
export function hangulSyllable(P, x, y, w, h, seed) {
  const G = strokes(P), r = rng(seed * 2654435761 + 7);
  const r_ = x + w - 1, b = y + h - 1, mx = x + ((w - 1) >> 1);
  const vert = r() < 0.6, fin = h >= 10 && r() < 0.45;
  const big = h >= 7 ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] : [0, 1, 2, 4, 6, 7];
  const small = [0, 1, 2, 4, 7];
  const ck = r.pick(big);
  if (vert) {
    const v = r.int(0, 2); // ㅏ ㅓ ㅣ
    const top = fin ? Math.round(h * 0.58) : h;
    const vx = v === 0 ? r_ - 2 : r_;
    G.Vl(vx, y, y + top - 1);
    const ty = y + ((top - 1) >> 1);
    if (v === 0) G.Hl(vx + 1, vx + 2, ty);
    if (v === 1) G.Hl(vx - 2, vx - 1, ty);
    const cw = Math.max(3, (v === 1 ? vx - 3 : vx - 1) - x);
    jamo(G, ck, x, y + (fin ? 0 : 1), cw, Math.max(3, fin ? top - 1 : h - 2));
    if (fin) jamo(G, r.pick(small), x + 1, y + top + 1, w - 2, Math.max(3, h - top - 1));
  } else {
    const v = r.int(0, 2); // ㅗ ㅜ ㅡ
    const ch = Math.max(3, Math.round(h * (fin ? 0.36 : 0.48)));
    jamo(G, ck, x + 1, y, w - 2, ch);
    const ly = y + ch + (v === 0 ? 2 : 1);
    G.Hl(x, r_, ly);
    if (v === 0) G.Vl(mx, ly - 1, ly - 1);
    if (v === 1) G.Vl(mx, ly + 1, ly + 2);
    const fy = ly + (v === 1 ? 4 : 2);
    if (fin && b - fy + 1 >= 3) jamo(G, r.pick(small), x + 1, fy, w - 2, b - fy + 1);
  }
}

const HANZI = [
  ['...#...', '#######', '...#...', '..###..', '.#.#.#.', '#..#..#', '...#...'],
  ['#.#####', '#.#...#', '#.#####', '#......', '#.#####', '#...#..', '#.#####'],
  ['.#####.', '.#...#.', '.#####.', '.#...#.', '.#####.', '...#...', '#######'],
  ['#..#..#', '.#.#.#.', '#######', '...#...', '.#####.', '.#...#.', '.#####.'],
  ['.#..#..', '#######', '.#..#..', '.####.#', '.#..#.#', '.####.#', '.#..###'],
  ['#...#..', '.#.####', '...#..#', '##.####', '.#.#..#', '.#.####', '#..#..#'],
  ['..#....', '#######', '...#...', '.#####.', '...#...', '..#.#..', '##...##'],
  ['###.###', '#.#.#.#', '###.###', '.......', '#######', '..#.#..', '.##.##.'],
  ['...#...', '..#.#..', '.#...#.', '#.###.#', '...#...', '.#####.', '...#...'],
  ['#.....#', '.#####.', '.#.#.#.', '.#####.', '.#.#.#.', '.#####.', '#.....#'],
];
export function hanzi(P, x, y, k) {
  const g = HANZI[((k % HANZI.length) + HANZI.length) % HANZI.length];
  for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) if (g[j][i] === '#') P(x + i, y + j);
}

// Tiny pseudo-text: rows of short dashes (menus, notices, price boards). Readable as writing, not as letters.
export function scribble(L, x, y, w, rows, c, seed, a = 255, gap = 2) {
  const r = rng(seed * 31 + 5);
  for (let j = 0; j < rows; j++) {
    let i = 0;
    const end = w - r.int(0, Math.floor(w / 3));
    while (i < end) {
      const len = r.int(1, 3);
      for (let k = 0; k < len && i + k < end; k++) L.px(x + i + k, y + j * gap, c, a);
      i += len + 1;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Signs

// Vertical neon blade sign with real Hangul strokes, a dim panel, frame, two wall brackets and a feed cable.
// Returns the tube pixels of each syllable so hooks can make one letter die and come back.
export function sign(L, x, y, w, h, seed, tube, glow) {
  const cells = [];
  // frame: dark metal box with a lit top edge, rivets
  L.rect(x - 2, y - 2, w + 4, h + 4, hex('#1a1820'));
  L.rect(x - 2, y - 2, w + 4, 1, hex('#3a3640'));
  L.rect(x - 2, y + h + 1, w + 4, 1, hex('#0c0b10'));
  for (const [dx, dy] of [[-2, -2], [w + 1, -2], [-2, h + 1], [w + 1, h + 1]]) L.px(x + dx, y + dy, hex('#56505c'));
  // wall brackets (the wall is to the right for the start sign, to the left otherwise: draw both short arms)
  const by0 = y + 3, by1 = y + h - 4;
  for (const by of [by0, by1]) { L.rect(x + w + 2, by, 4, 1, C.pole); L.rect(x - 6, by, 4, 1, C.pole); L.px(x + w + 5, by + 1, C.pole); L.px(x - 6, by + 1, C.pole); }
  // hanging rod from above
  L.line(x + Math.floor(w / 2), y - 7, x + Math.floor(w / 2), y - 3, C.pole);
  // feed cable from the bottom down the wall
  L.line(x + w - 2, y + h + 2, x + w + 1, y + h + 8, C.cable);
  L.line(x + w + 1, y + h + 8, x + w + 1, y + h + 30, C.cable);
  // glyphs
  const cw = w - 4, chH = Math.min(cw + 2, 11), step = chH + 3;
  const n = Math.max(1, Math.floor((h - 2) / step));
  const oy = y + Math.floor((h - (n * step - 3)) / 2);
  for (let c = 0; c < n; c++) {
    const px = [];
    hangulSyllable((qx, qy) => { L.px(qx, qy, tube); L.aux(qx, qy, 0, 255); px.push([qx, qy]); }, x + 2, oy + c * step, cw, chH, seed * 13 + c);
    cells.push(px);
    if (L.s > 1) neonTube(L, px, tube);
  }
  // dim glow panel behind the tube, a little brighter near the tube
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (L.getAux(x + i, y + j, 0) === 0) {
      const edge = i === 0 || j === 0 || i === w - 1 || j === h - 1;
      L.px(x + i, y + j, edge ? shade(glow, 1.25) : shade(glow, 0.85 + 0.15 * bayer(x + i, y + j)), 255);
      L.aux(x + i, y + j, 0, edge ? 120 : 64);
    }
  }
  return cells;
}

// Art res: a neon stroke is a glass tube, not a block. Each tube px gets a darker glass body and a 1 art px white-hot
// core that joins the centres of neighbouring tube px (straight and diagonal), so letters read as bent tubes.
export function neonTube(L, pts, tube) {
  const s = L.s, set = new Set(pts.map(([x, y]) => x + ',' + y)), body = shade(tube, 0.62), core = mix(tube, [255, 255, 255], 0.65);
  for (const [x, y] of pts) L.frect(x, y, 1, 1, body);
  const c0 = Math.floor(s / 2);
  for (const [x, y] of pts) {
    const X = x * s + c0, Y = y * s + c0;
    L.hp(X, Y, core);
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      if (!set.has((x + dx) + ',' + (y + dy))) continue;
      if (dx && dy && (set.has((x + dx) + ',' + y) || set.has(x + ',' + (y + dy)))) continue; // a corner already joins
      for (let k = 1; k < s; k++) L.hp(X + dx * k, Y + dy * k, core);
    }
  }
}

// Painted shop board (unlit or with a dim fluorescent strip): frame, bolts, invented characters, a phone line.
export function hanziBoard(L, x, y, w, h, seed, bg, fg, lit = false) {
  const r = rng(seed * 97 + 1);
  L.rect(x - 1, y - 1, w + 2, h + 2, D.frame);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const fade = 0.82 + hash2(x + i * 3, y + j) * 0.12 + (j < 2 ? 0.1 : 0) - (j > h - 3 ? 0.08 : 0);
    L.px(x + i, y + j, shade(bg, fade));
  }
  // characters
  const n = Math.max(1, Math.min(r.int(2, 4), Math.floor((w - 4) / 9)));
  const cw = 9 * n - 2, cx = x + Math.floor((w - cw) / 2), cy = y + Math.max(1, Math.floor((h - 7) / 2) - (h >= 13 ? 1 : 0));
  for (let k = 0; k < n; k++) hanzi((px, py) => { L.px(px, py, fg); if (lit) L.aux(px, py, 0, 60); }, cx + k * 9, cy, r.int(0, 99));
  if (h >= 13) scribble(L, x + 3, y + h - 3, w - 6, 1, shade(fg, 0.6), seed, 200);
  for (const [bx, by] of [[x, y], [x + w - 1, y], [x, y + h - 1], [x + w - 1, y + h - 1]]) L.px(bx, by, shade(D.metal, 1.1));
  // rust bleeding from the bolts
  for (let k = 0; k < 2; k++) { const sx = x + (k ? w - 1 : 0); for (let j = 1; j < 8; j++) L.px(sx, y + h + j, C.rust, 120 - j * 14); }
  if (lit) {
    // a short fluorescent tube in a housing, with end caps: reads as a lamp, not a ledge
    const tw = Math.min(28, w - 8), tx = x + Math.floor((w - tw) / 2);
    L.rect(tx - 2, y - 5, tw + 4, 3, D.metalDark); L.rect(tx - 2, y - 2, 1, 2, D.metalDark); L.rect(tx + tw + 1, y - 2, 1, 2, D.metalDark);
    for (let i = 0; i < tw; i++) { L.px(tx + i, y - 3, hex('#b8d8d0')); L.aux(tx + i, y - 3, 0, i % 9 === 4 ? 40 : 110); }
    L.px(tx - 1, y - 3, D.metal); L.px(tx + tw, y - 3, D.metal);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Walls

function grime(x, y, s = 23) {
  // smooth low-frequency noise (bilinear on a 16 px grid) for big stains
  const gx = x / 16, gy = y / 16, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  const a = hash2(x0 + s, y0), b = hash2(x0 + 1 + s, y0), c = hash2(x0 + s, y0 + 1), d = hash2(x0 + 1 + s, y0 + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

export function wallBrick(L, x0, x1, y0, y1, seed) {
  if (L.s > 1) { L.fill(x0, y0, x1, y1, (u, v) => brickAt(u, v, seed, D)); return; }
  for (let y = y0; y < y1; y++) {
    const row = Math.floor(y / 4), off = (row % 2) * 4;
    for (let x = x0; x < x1; x++) {
      const g = 0.82 + grime(x, y, seed) * 0.26;
      const bid = hash2(Math.floor((x + off) / 8) + seed * 17, row);
      let c;
      if (y % 4 === 3 || (x + off) % 8 === 7) c = shade(D.mortar, g * (0.88 + hash2(x, y) * 0.18));
      else {
        const base = bid < 0.3 ? D.brickA : bid < 0.62 ? D.brickB : bid < 0.9 ? D.brickC : D.brickD;
        c = shade(base, g * (0.9 + hash2(x, y) * 0.14));
        if (y % 4 === 0) c = shade(c, 1.1);
        if (bid > 0.975) c = shade(D.stain, 1.3 + ((x + off) % 8 === 0 ? 0.6 : 0)); // missing brick
        else if (bid > 0.955 && (x + y) % 3 === 0) c = shade(c, 0.6); // cracked
      }
      L.px(x, y, c);
    }
  }
}

export function wallPlaster(L, x0, x1, y0, y1, seed) {
  const r = rng(seed);
  if (L.s > 1) L.fill(x0, y0, x1, y1, (u, v) => plasterAt(u, v, seed, D));
  else for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const g = 0.78 + grime(x, y, seed) * 0.32;
    const base = grime(x * 2, y, seed + 9) > 0.62 ? D.plasterB : D.plaster;
    L.px(x, y, shade(base, g * (0.92 + hash2(x, y) * 0.12)));
  }
  // spalled patches showing brick underneath
  for (let k = 0; k < Math.floor((x1 - x0) / 60); k++) {
    const px = r.int(x0 + 4, x1 - 22), py = r.int(y0 + 10, Math.max(y0 + 11, y1 - 40)), pw = r.int(8, 18), ph = r.int(5, 9);
    if (L.s > 1) { // ragged edge per art px, brick inside, the plaster's broken lip lit along the top
      L.fill(px, py, px + pw, py + ph, (u, v) => {
        const i = u - px, j = v - py, rag = hash2(Math.floor(u * L.s), Math.floor(v * L.s / 2)) * 1.4;
        if (i < rag || i > pw - rag || j < rag * 0.7 || j > ph - rag * 0.7) return null;
        return shade(brickAt(u, v, seed + 3, D), 0.72);
      });
      L.frect(px + 1, py - 1 / L.s, pw - 3, 1 / L.s, shade(D.plaster, 1.35));
      continue;
    }
    for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) {
      if ((i < 2 && j > ph - 3) || (i > pw - 3 && j < 2)) continue;
      const brick = (py + j) % 4 === 3 || (px + i + (Math.floor((py + j) / 4) % 2) * 4) % 8 === 7;
      L.px(px + i, py + j, shade(brick ? D.mortar : D.brickB, 0.75));
    }
    L.rect(px, py - 1, pw - 2, 1, shade(D.plaster, 1.2));
  }
  // hairline cracks (1 art px on an art-scale layer)
  for (let k = 0; k < Math.floor((x1 - x0) / 50); k++) {
    let cx = r.int(x0 + 2, x1 - 2), cy = r.int(y0 + 4, y1 - 20);
    if (L.s > 1) { const n = r.int(6, 16) * L.s; for (let s = 0; s < n; s++) { L.fpx(cx, cy, D.stain, 190); cy += 1 / L.s; if (r() < 0.3) cx += (r() < 0.5 ? -1 : 1) / L.s; } continue; }
    for (let s = 0; s < r.int(6, 16); s++) { L.px(cx, cy, D.stain, 150); cy++; if (r() < 0.4) cx += r() < 0.5 ? -1 : 1; }
  }
}

export function wallTile(L, x0, x1, y0, y1, seed) {
  if (L.s > 1) { L.fill(x0, y0, x1, y1, (u, v) => tileAt(u, v, seed, D)); return; }
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const g = 0.8 + grime(x, y, seed) * 0.28;
    const tid = hash2(Math.floor(x / 4) + seed * 5, Math.floor(y / 3));
    let c;
    if (x % 4 === 3 || y % 3 === 2) c = shade(mix(D.grout, D.tileB, 0.45), g);
    else {
      c = shade(tid < 0.5 ? D.tileA : D.tileB, g * (0.9 + tid * 0.12));
      if (y % 3 === 0) c = shade(c, 1.06);
      if (tid > 0.985) c = shade(D.stain, 1.5); // missing tile
    }
    L.px(x, y, c);
  }
}

// Vertical water streak (under a sill, an AC unit, a pipe bracket).
export function streak(L, x, y, len, a = 110, c = D.stain) {
  if (L.s > 1) { // a 1-2 art px run of water that wanders a little and fades out
    const X = Math.floor(x * L.s) + Math.floor(hash2(x, y) * L.s), n = len * L.s;
    for (let j = 0; j < n; j++) {
      const t = j / n, wob = Math.round(Math.sin(j * 0.21 + x) * 0.6);
      L.hp(X + wob, y * L.s + j, c, a * (1 - t) * (0.7 + 0.3 * hash2(x, y + j)) * 1.3);
      if (t < 0.4) L.hp(X + wob + 1, y * L.s + j, c, a * 0.5 * (1 - t));
    }
    return;
  }
  for (let j = 0; j < len; j++) {
    const t = j / len;
    L.px(x, y + j, c, a * (1 - t) * (0.6 + 0.4 * hash2(x, y + j)));
    if (j < len * 0.5 && hash2(x + 1, y + j) < 0.5) L.px(x + 1, y + j, c, a * 0.4 * (1 - t));
  }
}

export function window_(L, x, y, lit, seed) {
  const r = rng(seed * 7 + 3);
  // recess + frame (12x14 like before)
  L.rect(x - 1, y - 1, 12, 14, D.frame);
  L.rect(x - 1, y - 2, 12, 1, shade(C.concrete, 0.85)); // lintel
  const kind = lit ? 'lit' : r.pick(['curtain', 'curtain', 'blinds', 'grille', 'boxes', 'plain', 'plain', 'laundry']);
  const cross = r() < 0.5;
  const curtain = r.pick([D.curtainA, D.curtainB, D.curtainC]);
  if (L.s > 1) {
    // art res: a 1 art px mullion with a lit edge, the reveal's shadow on the glass's top and left, thin diagonal sky
    // reflections, curtains in soft folds, blinds as 1 px slats
    const p = 1 / L.s, lp = r.pick([D.curtainA, D.posterBlue, D.paperDim]);
    L.fill(x, y, x + 10, y + 12, (u, v) => {
      const i = u - x, j = v - y;
      const mull = Math.abs(i - 5.5) < p * 0.6 || (cross && Math.abs(j - 5.5) < p * 0.6);
      if (mull) return kind === 'lit' ? shade(D.frame, 1.6) : shade(D.frame, 1.4);
      if (Math.abs(i - 5.5 - p) < p * 0.6) return kind === 'lit' ? shade(C.windowLit, 0.45) : shade(D.glassHi, 0.7); // the mullion's lit side
      const reveal = (j < 2 * p ? 0.55 : j < 3 * p ? 0.8 : 1) * (i < p ? 0.65 : 1);
      if (kind === 'lit') {
        const t = j / 12, fold = 0.85 + 0.15 * Math.sin(u * L.s * 1.3);
        let c = mix(C.windowLit, D.warmDeep, t * 0.55 + hash2(Math.floor(u * L.s / 2), Math.floor(v * L.s / 2)) * 0.08);
        if (i < 2.2 + (j > 7 ? 0.8 : 0)) c = shade(mix(D.warmDeep, curtain, 0.4), fold);
        return shade(c, reveal);
      }
      let c = shade(D.glass, (0.92 + (1 - j / 12) * 0.18) * (0.95 + hash2(Math.floor(u * L.s / 2), Math.floor(v * L.s / 2)) * 0.1));
      const d = (i + j * 0.9 + (seed % 7)) % 9;
      if (d < 2 * p) c = mix(c, D.glassHi, 0.85); else if (d < 1) c = mix(c, D.glassHi, 0.35); // reflection streaks
      if (kind === 'curtain' && (i < 3 || i > 7)) c = shade(curtain, (0.82 + 0.18 * Math.sin(u * L.s * 1.1)) * (0.9 + 0.1 * (j / 11)));
      if (kind === 'blinds') c = (Math.floor(v * L.s) % 2) ? shade(D.glassHi, 0.85 + (j > 7 && j < 8 && i > 3 ? -0.3 : 0)) : shade(D.glass, 0.7);
      if (kind === 'boxes' && j > 6 && (i < 4 || (i > 6 && j > 8))) c = shade(D.card, (0.75 + (Math.abs(j - 7) < p || Math.abs(j - 9) < p ? 0.3 : 0)) * (i % 4 < p ? 0.7 : 1));
      if (kind === 'laundry' && j > 1 && j < 8 && ((i % 4) < 3)) c = shade(lp, 0.7 * (0.85 + 0.15 * Math.sin(u * L.s)));
      return shade(c, reveal);
    });
    if (kind === 'lit') for (let j = 0; j < 12; j++) for (let i = 0; i < 10; i++) if (i !== 5) L.aux(x + i, y + j, 0, i < 2 ? 34 : 70);
  } else for (let j = 0; j < 12; j++) for (let i = 0; i < 10; i++) {
    const fr = i === 5 || (cross && j === 5);
    let c;
    if (kind === 'lit') {
      const t = j / 11;
      c = mix(C.windowLit, D.warmDeep, t * 0.55 + hash2(x + i, y + j) * 0.12);
      const curt = i < 2 + (j > 7 ? 1 : 0); // curtain gathered on the left
      if (curt) c = shade(mix(D.warmDeep, curtain, 0.4), i % 2 ? 0.8 : 1);
      L.px(x + i, y + j, fr ? D.frame : c);
      if (!fr) L.aux(x + i, y + j, 0, curt ? 34 : 70);
      continue;
    }
    if (fr) { L.px(x + i, y + j, D.frame); continue; }
    c = shade(D.glass, 0.9 + hash2(x + i, y + j) * 0.25);
    if ((i + j + seed) % 13 === 0 || (i + j + seed) % 13 === 1) c = mix(c, D.glassHi, 0.6); // reflection streak
    if (kind === 'curtain' && (i < 3 || i > 6)) c = shade(curtain, (i % 2 ? 0.78 : 1) * (0.9 + 0.1 * (j / 11)));
    if (kind === 'blinds') c = j % 2 ? shade(D.glassHi, 0.8 + (j === 7 && i > 3 ? -0.3 : 0)) : shade(D.glass, 0.8);
    if (kind === 'boxes' && j > 6 && (i < 4 || (i > 5 && j > 8))) c = shade(D.card, 0.7 + (j === 7 || j === 9 ? 0.2 : 0));
    if (kind === 'laundry' && j > 1 && j < 8 && (i % 4 !== 3)) c = shade(r.pick([D.curtainA, D.posterBlue, D.paperDim]), 0.7);
    L.px(x + i, y + j, c);
  }
  if (kind === 'grille' && L.s > 1) {
    // art res: round bars (lit left edge, shaded right, a shadow on the glass behind), welded rails, a planter with
    // soil and leaves that hang over its lip
    const p = 1 / L.s;
    for (const gx of [0, 3, 6, 9]) {
      L.frect(x + gx + 2 * p, y - 1 + p, p, 13, shade(D.frame, 0.6), 150); // the bar's shadow on the glass
      L.frect(x + gx, y - 1, p, 13, shade(D.metal, 1.05)); L.frect(x + gx + p, y - 1, p, 13, shade(D.metalDark, 0.8));
    }
    for (const gy of [2, 8]) { L.frect(x - 1, y + gy, 12, p, shade(D.metal, 1.15)); L.frect(x - 1, y + gy + p, 12, p, shade(D.metalDark, 0.7)); }
    L.frect(x - 1, y - 1, 12, p, shade(D.metal, 1.2)); L.frect(x - 1, y - 1 + p, 12, p, shade(D.metal, 0.75));
    L.fill(x, y + 10, x + 10, y + 12, (u, v) => { const j = v - y - 10; return shade(D.pot, j < p ? 1.45 : j > 2 - p ? 0.6 : 0.9 + hash2(Math.floor(u * L.s), 3) * 0.15); });
    L.frect(x + p, y + 10 + p, 10 - 2 * p, p, hex('#2a1e16'));
    for (let k = 0; k < 9; k++) {
      const lx = x + 0.6 + k * 1.1, a = -1.9 + hash2(seed + k, 3) * 1.6, len = 1.6 + hash2(k, seed) * 2.6;
      for (let t = 0; t < len; t += p) {
        const px = lx + Math.cos(a) * t + (t > len * 0.6 ? Math.sign(Math.cos(a)) * (t - len * 0.6) * 0.6 : 0), py = y + 10 + Math.sin(a) * t + (t > len * 0.6 ? (t - len * 0.6) * 0.9 : 0);
        L.fpx(px, py, t > len - 2 * p ? D.leafHi : k % 2 ? D.leaf : shade(D.leaf, 1.25));
      }
    }
  } else if (kind === 'grille') {
    // protruding security bars, with a little planter box
    for (const gx of [0, 3, 6, 9]) L.rect(x + gx, y - 1, 1, 13, D.metalDark);
    for (const gy of [2, 8]) L.rect(x - 1, y + gy, 12, 1, D.metalDark);
    L.rect(x - 1, y - 1, 12, 1, shade(D.metal, 0.8));
    L.rect(x, y + 10, 10, 2, D.pot);
    for (let i = 0; i < 10; i += 2) { L.px(x + i, y + 9, D.leaf); L.px(x + i + 1, y + 8 - (i % 4 === 0 ? 1 : 0), D.leafHi); }
  }
  if (lit) {
    // a silhouette inside: a lamp, a shelf, or someone's shoulders
    const s = r.int(0, 2);
    if (s === 0) { L.rect(x + 6, y + 6, 3, 2, shade(D.warmDeep, 0.5)); L.rect(x + 7, y + 8, 1, 4, shade(D.warmDeep, 0.4)); L.rect(x + 6, y + 4, 3, 2, hex('#ffe0a0')); L.emit(x + 6, y + 4, 3, 2, 140); }
    else if (s === 1) { for (const sy of [3, 8]) { L.rect(x + 2, y + sy, 8, 1, shade(D.warmDeep, 0.45)); for (let i = 2; i < 10; i += 2) L.px(x + i + (sy & 1), y + sy - 1, shade(D.warmDeep, 0.5)); } }
    else { L.rect(x + 6, y + 4, 2, 2, shade(D.warmDeep, 0.35)); L.rect(x + 5, y + 6, 4, 6, shade(D.warmDeep, 0.35)); L.emit(x + 5, y + 4, 4, 8, 10); }
  }
  // sill with drip stains
  L.rect(x - 2, y + 12, 14, 1, D.sill);
  L.rect(x - 2, y + 13, 14, 1, shade(D.sill, 0.55));
  if (L.s > 1) { L.frect(x - 2, y + 12, 14, 1 / L.s, shade(D.sill, 1.5)); L.frect(x - 2, y + 13 - 1 / L.s, 14, 1 / L.s, shade(D.sill, 0.75)); }
  for (let k = 0; k < 3; k++) streak(L, x - 1 + r.int(0, 11), y + 14, r.int(5, 16), 90);
}

// Fire escape / balcony platform: lit floor edge (Kit stands on it), grating, brackets, railing, ladder.
export function fireEscape(L, x0, x1, y, opts = {}) {
  const r = rng(x0);
  // brackets to the wall below the floor
  for (let k = x0 + 4; k < x1; k += 18) { L.line(k, y + 2, k + 6, y + 10, C.pole); L.rect(k + 6, y + 10, 2, 2, shade(C.pole, 0.8)); }
  // floor: lit lip, grating underside
  L.rect(x0, y, x1 - x0, 1, shade(D.metal, 1.35));
  L.rect(x0, y + 1, x1 - x0, 1, D.metalDark);
  for (let k = x0; k < x1; k++) if (k % 2 === 0) L.px(k, y + 2, shade(D.metalDark, 0.8));
  L.wet(x0, y, x1 - x0, 1, 80);
  // railing above the floor: top rail, thin balusters (see-through), a middle rail
  const top = y - 10;
  L.rect(x0, top, x1 - x0, 1, shade(C.pole, 1.5));
  L.rect(x0, top + 5, x1 - x0, 1, shade(C.pole, 1.1));
  for (let k = x0; k < x1; k += 3) L.rect(k, top + 1, 1, 9, C.pole);
  L.rect(x0, top, 1, 10, shade(C.pole, 1.4)); L.rect(x1 - 1, top, 1, 10, shade(C.pole, 1.4));
  // ladder up the wall
  if (opts.ladder) {
    const lx = opts.ladder;
    L.rect(lx, y - 40, 1, 40, C.pole); L.rect(lx + 5, y - 40, 1, 40, C.pole);
    for (let j = y - 38; j < y; j += 4) L.rect(lx, j, 6, 1, shade(C.pole, 1.2));
  }
  // things on the landing: pots, a bucket, a folded chair
  if (opts.pots) for (const px of opts.pots) plant(L, px, y, r.int(1, 99), 0.8);
  if (opts.laundry) laundry(L, x0 + 2, x1 - 2, top - 6, r.int(1, 99));
}

// Clothes line with varied garments.
export function laundry(L, x0, x1, y, seed) {
  const r = rng(seed * 3 + 11);
  L.cable(x0, y, x1, y, 2, hex('#3a3a40'));
  let x = x0 + 2;
  while (x < x1 - 6) {
    const kind = r.int(0, 3), col = r.pick([hex('#6a5a64'), hex('#3c4c66'), hex('#7a7468'), hex('#5a3236'), hex('#40524a')]);
    const sag = Math.round(Math.sin(((x - x0) / Math.max(1, x1 - x0)) * Math.PI) * 2) + 1;
    const gy = y + sag;
    if (kind === 0) { // shirt
      L.rect(x, gy, 7, 2, col); L.rect(x + 1, gy + 2, 5, 6, col); L.px(x + 3, gy, shade(col, 0.6));
      L.rect(x + 1, gy + 2, 1, 6, shade(col, 0.8)); x += 9;
    } else if (kind === 1) { // trousers
      L.rect(x, gy, 5, 2, col); L.rect(x, gy + 2, 2, 8, col); L.rect(x + 3, gy + 2, 2, 8, shade(col, 0.85)); x += 7;
    } else if (kind === 2) { // towel
      L.rect(x, gy, 6, 7, col); for (let j = 0; j < 7; j += 2) L.px(x + 5, gy + j, shade(col, 1.25)); L.rect(x, gy + 6, 6, 1, shade(col, 0.7)); x += 8;
    } else { // socks
      L.rect(x, gy, 2, 4, col); L.rect(x + 1, gy + 3, 2, 1, col); L.rect(x + 4, gy, 2, 4, shade(col, 0.9)); x += 7;
    }
    L.px(x - 2, gy - 1, hex('#8a8a90')); // peg
  }
}

// Big AC condenser with a round fan grille, side vents, bracket, copper line into the wall and a water stain.
// fan: false leaves the grille empty for an animated fan drawn in hooks.drawDyn.
export function acBox(L, x, y, seed = 1, fan = true) {
  const r = rng(seed * 13 + 1);
  const base = shade(C.ac, 0.85 + r() * 0.2);
  L.noisy(x, y, 16, 11, base, 0.12, seed);
  L.rect(x, y, 16, 1, shade(base, 1.22)); L.rect(x, y + 10, 16, 1, shade(base, 0.55)); L.rect(x + 15, y, 1, 11, shade(base, 0.7));
  // grille
  const cx = x + 6, cy = y + 5;
  if (L.s > 1) { // art res: a round shroud with a lit lower lip, concentric guard rings, the fan's dark well
    L.fill(cx - 4.6, cy - 4.6, cx + 5.6, cy + 5.6, (u, v) => {
      const dx = u - (cx + 0.5), dy = v - (cy + 0.5), d = Math.hypot(dx, dy);
      if (d > 5) return null;
      if (d > 4.1) return shade(base, dy > 0 ? 1.25 : 0.6);
      if (Math.abs(d - 2.6) < 0.18 || Math.abs(d - 1.3) < 0.18 || Math.abs(dx) < 0.17 || Math.abs(dy) < 0.17) return shade(base, 0.95);
      return shade(D.metalDark, 0.45 + (dy < 0 ? 0 : 0.12));
    });
  } else for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
    const d = Math.sqrt(i * i + j * j);
    if (d <= 3.6) L.px(cx + i, cy + j, shade(D.metalDark, 0.55));
    else if (d <= 4.6) L.px(cx + i, cy + j, shade(base, 0.7 + (j < 0 ? 0.2 : 0)));
  }
  if (L.s === 1) for (const [i, j] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) L.px(cx + i, cy + j, shade(base, 0.8)); // guard wires
  if (fan && L.s > 1) for (let k = 0; k < 4; k++) { const an = k * Math.PI / 2 + 0.5; L.fline(cx + 0.2, cy + 0.2, cx + 0.2 + Math.cos(an) * 3.2, cy + 0.2 + Math.sin(an) * 3.2, shade(base, 0.7), 255, 2); }
  else if (fan) for (const [i, j] of [[1, -1], [2, -2], [-1, 1], [-2, 2], [1, 1], [-1, -1], [2, 1], [-2, -1]]) L.px(cx + i, cy + j, shade(base, 0.65));
  L.px(cx, cy, shade(base, 1.1));
  // vents
  for (let j = y + 2; j < y + 9; j += 2) L.rect(x + 12, j, 3, 1, shade(base, 0.55));
  L.px(x + 12, y + 9, hex('#a8a8b0')); // badge
  if (r() < 0.6) for (let k = 0; k < 4; k++) L.px(x + r.int(1, 14), y + r.int(1, 9), C.rust, 160);
  // bracket + feet
  L.rect(x - 1, y + 11, 18, 1, C.pole); L.line(x + 1, y + 11, x + 1, y + 14, C.pole); L.line(x + 14, y + 11, x + 14, y + 14, C.pole);
  // copper line into the wall, taped
  L.rect(x + 16, y + 6, 2, 1, D.copper); L.rect(x + 17, y + 6, 1, 8, D.copper); L.px(x + 17, y + 9, hex('#8a8a80'));
  // drip stain
  streak(L, x + 3, y + 12, r.int(14, 26), 120); streak(L, x + 10, y + 12, r.int(8, 16), 80);
  return { fx: cx, fy: cy, dripX: x + 3, dripY: y + 12 };
}

// Drain pipe: shaded tube, collars, brackets, a shoe at the bottom and rust runs.
export function drainPipe(L, x, y0, y1, col = hex('#4a4e50')) {
  if (L.s > 1) {
    // a round pipe at art res: shade across the 3 px like a cylinder, a hard specular line on the lit side, joint
    // collars every 28 px with their own bevel, brackets, rust blooms that run down from the joints
    L.fill(x, y0, x + 3, y1, (u, v) => {
      const t = (u - x) / 3, yy = v - y0;
      let k = 0.5 + Math.sin(Math.PI * t) * 0.65 + (Math.abs(t - 0.72) < 0.06 ? 0.55 : 0);
      if (yy % 28 < 2) k *= (yy % 28) < 1 / L.s ? 1.5 : 1.15;
      let c = shade(col, k * (0.94 + hash2(Math.floor(u * L.s), Math.floor(v * L.s / 3)) * 0.08));
      const rr = (yy % 28) - 2;
      if (rr > 0 && rr < 14 && hash2(Math.floor(u * L.s), Math.floor(yy / 28) + x) < 0.5 - rr * 0.03) c = mix(c, C.rust, 0.55);
      return c;
    });
    for (let y = y0; y < y1; y++) if ((y - y0) % 28 === 0) { L.frect(x - 1, y, 5, 2, shade(col, 1.15)); L.frect(x - 1, y, 5, 1 / L.s, shade(col, 1.6)); L.frect(x - 1, y + 2 - 1 / L.s, 5, 1 / L.s, shade(col, 0.5)); }
    for (let y = y0; y < y1; y++) if ((y - y0) % 40 === 12) { L.px(x - 1, y, D.frame); L.px(x + 3, y, D.frame); L.px(x - 2, y, C.pole); L.px(x + 4, y, C.pole); }
    L.rect(x, y1 - 2, 5, 2, col); L.rect(x + 3, y1 - 3, 2, 1, shade(col, 1.2)); // shoe
    streak(L, x + 3, y0 + 30, 40, 70, C.rust);
    return { x: x + 4, y: y1 - 1 };
  }
  for (let y = y0; y < y1; y++) {
    L.px(x, y, shade(col, 0.6)); L.px(x + 1, y, col); L.px(x + 2, y, shade(col, 1.3));
    if ((y - y0) % 28 === 0) { L.rect(x - 1, y, 5, 2, shade(col, 1.15)); L.px(x - 1, y + 1, shade(col, 0.6)); }
    if ((y - y0) % 40 === 12) { L.px(x - 1, y, D.frame); L.px(x + 3, y, D.frame); L.px(x - 2, y, C.pole); L.px(x + 4, y, C.pole); }
    if (hash2(x, y) < 0.08) L.px(x + 1, y, C.rust, 180);
  }
  L.rect(x, y1 - 2, 5, 2, col); L.rect(x + 3, y1 - 3, 2, 1, shade(col, 1.2)); // shoe
  streak(L, x + 3, y0 + 30, 40, 70, C.rust);
  return { x: x + 4, y: y1 - 1 };
}

// Electric meters: grey boxes with dials and windows, a conduit up the wall.
export function meterBox(L, x, y, n = 2) {
  for (let k = 0; k < n; k++) {
    const bx = x + k * 8;
    L.rect(bx, y, 7, 10, shade(D.metal, 0.75)); L.rect(bx, y, 7, 1, shade(D.metal, 1.1)); L.rect(bx, y + 9, 7, 1, shade(D.metal, 0.45));
    L.rect(bx + 1, y + 2, 5, 4, shade(D.glass, 1.4)); L.px(bx + 3, y + 3, hex('#c8c8c0')); L.px(bx + 2, y + 4, hex('#8a8a80'));
    L.rect(bx + 2, y + 7, 3, 1, D.frame); L.px(bx + 5, y + 7, hex('#a03030'));
    L.line(bx + 3, y - 1, bx + 3, y - 18 - k * 3, C.cable);
  }
  L.rect(x - 1, y - 30, 2, 30, shade(C.pole, 1.2)); // conduit
  for (let j = y - 28; j < y; j += 9) L.rect(x - 2, j, 4, 1, D.metalDark);
}

// Paper poster or notice, faded, with a peeling corner and tape.
export function poster(L, x, y, w, h, seed) {
  const r = rng(seed * 5 + 2);
  const col = r.pick([D.posterRed, D.posterBlue, D.posterYel, D.posterGreen, D.paper, D.paper]);
  const torn = r() < 0.3 ? r.int(Math.floor(h / 2), h - 2) : h;
  for (let j = 0; j < torn; j++) for (let i = 0; i < w; i++) {
    if (j === torn - 1 && torn < h && hash2(x + i, y) < 0.5) continue; // ragged tear
    L.px(x + i, y + j, shade(col, 0.6 + hash2(x + i, y + j) * 0.15 + (j < h * 0.3 ? 0.05 : 0)));
  }
  if (col !== D.paper) { L.rect(x + 1, y + 1, w - 2, Math.max(2, Math.floor(h / 4)), shade(D.paper, 0.6)); hanzi((px, py) => { if (py < y + torn) L.px(px, py, shade(col, 0.5)); }, x + Math.floor((w - 7) / 2), y + Math.floor(h / 4) + 2, r.int(0, 99)); }
  scribble(L, x + 1, y + h - 5, w - 2, 2, shade(col === D.paper ? D.frame : D.paper, 0.6), seed, 200);
  // peeling top-right corner: folded flap and the wall showing under it
  L.px(x + w - 1, y, D.stain); L.px(x + w - 2, y, D.stain); L.px(x + w - 1, y + 1, D.stain);
  L.px(x + w - 2, y + 1, shade(D.paper, 0.85)); L.px(x + w - 3, y + 2, shade(D.paper, 0.7));
  L.px(x, y, shade(D.paper, 0.9), 200); // tape
}

// ---------------------------------------------------------------------------------------------------------------
// Props. They are marked with a whisper of wetness (aux G = 4) so the lighting treats them as objects in the street
// (full light) rather than as back wall (half light). Props stay low and dark so nothing reads as a platform.

function propped(L) {
  const mark = (x, y) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= L.w || y >= L.h) return; L.auxMax(x, y, 1, 4); };
  const Q = Object.create(L);
  Q.px = (x, y, c, a = 255) => { L.px(x, y, c, a); if (a > 128) mark(x, y); };
  Q.rect = (x, y, w, h, c, a = 255) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) Q.px(x + i, y + j, c, a); };
  Q.noisy = (x, y, w, h, c, amt = 0.12, seed = 0) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) Q.px(x + i, y + j, shade(c, 1 + (hash2(x + i + seed * 131, y + j) - 0.5) * amt * 2)); };
  Q.line = (x0, y0, x1, y1, c, a = 255) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let k = 0; k <= n; k++) Q.px(Math.round(x0 + (x1 - x0) * k / n), Math.round(y0 + (y1 - y0) * k / n), c, a);
  };
  return Q;
}

export function stool(L, x, c) {
  const Q = propped(L);
  // plastic stool: rounded seat with a lit lip, flared legs with a cut-out
  Q.rect(x, GY - 8, 7, 1, shade(c, 1.35)); Q.rect(x, GY - 7, 7, 1, c); Q.rect(x + 1, GY - 6, 5, 1, shade(c, 0.75));
  for (let j = 0; j < 6; j++) {
    const sp = Math.floor(j / 3);
    Q.px(x + 1 - sp, GY - 6 + j, c); Q.px(x + 5 + sp, GY - 6 + j, shade(c, 0.8));
  }
  Q.rect(x + 1, GY - 3, 5, 1, shade(c, 0.7));
}

export function crate(L, x, y, w, h) {
  L.noisy(x, y, w, h, C.crate, 0.2, x);
  L.rect(x, y, w, 1, shade(C.crate, 1.3)); L.rect(x, y + h - 1, w, 1, shade(C.crate, 0.6));
  for (let k = 3; k < w; k += 4) L.rect(x + k, y + 1, 1, h - 2, shade(C.crate, 0.75));
}

// Wooden crate with slats, corner posts, nails and a stencil label (market only; crate() above is shared).
export function slatCrate(L, x, y, w, h, seed, litTop = false) {
  const Q = propped(L);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const gapRow = (j % 5 === 4);
    Q.px(x + i, y + j, gapRow ? shade(C.crate, 0.4) : shade(C.crate, 0.85 + hash2(x + i, y + j) * 0.25 + (j % 5 === 0 ? 0.12 : 0)));
  }
  Q.rect(x, y, 2, h, shade(C.crate, 0.7)); Q.rect(x + w - 2, y, 2, h, shade(C.crate, 0.65));
  Q.rect(x, y, w, 1, shade(C.crate, litTop ? 1.6 : 1.15));
  for (let j = 2; j < h; j += 5) { Q.px(x + 1, y + j, hex('#8a8a80')); Q.px(x + w - 2, y + j, hex('#8a8a80')); }
  if (w >= 14) hanzi((px, py) => Q.px(px, py, shade(D.ink, 0.45)), x + Math.floor(w / 2) - 3, y + Math.floor(h / 2) - 3, seed);
}

export function plasticCrate(L, x, y, w, h, col) {
  const Q = propped(L);
  Q.rect(x, y, w, h, col);
  Q.rect(x, y, w, 1, shade(col, 1.35)); Q.rect(x, y + h - 1, w, 1, shade(col, 0.6));
  for (let j = y + 2; j < y + h - 2; j += 3) for (let i = x + 1; i < x + w - 1; i += 3) Q.rect(i, j, 2, 2, shade(col, 0.35));
  Q.rect(x + Math.floor(w / 2) - 2, y + 1, 4, 1, shade(col, 0.3)); // handle slot
}

export function binBag(L, x, w, h, seed) {
  const Q = propped(L), r = rng(seed);
  for (let i = 0; i < w; i++) {
    const t = (i - (w - 1) / 2) / (w / 2), hh = Math.round(h * Math.sqrt(Math.max(0, 1 - t * t)) * (0.85 + 0.15 * hash2(i, seed)));
    for (let j = 0; j < hh; j++) {
      let c = shade(D.bag, 0.9 + hash2(x + i, j) * 0.3);
      if (j === hh - 1 && t < 0.2) c = D.bagHi;                   // sheen on the top-left
      if ((i + j * 2 + seed) % 9 === 0 && j > 1) c = shade(D.bagHi, 0.6); // plastic creases
      Q.px(x + i, GY - 1 - j, c);
    }
  }
  const kx = x + Math.floor(w / 2) - 1 + r.int(-1, 1);
  Q.px(kx, GY - h - 1, D.bagHi); Q.px(kx + 2, GY - h - 1, D.bagHi); Q.px(kx + 1, GY - h, D.bag); // tied ears
}

export function bucket(L, x, col, h = 7) {
  const Q = propped(L);
  for (let j = 0; j < h; j++) { const inset = j > h * 0.6 ? 1 : 0; Q.rect(x + inset, GY - h + j, 7 - inset * 2, 1, shade(col, 0.8 + (j === 0 ? 0.5 : 0) + hash2(x, j) * 0.1)); }
  Q.px(x + 1, GY - h + 1, shade(col, 1.15));
  Q.line(x, GY - h, x + 3, GY - h - 3, hex('#5a5a60'), 200); Q.line(x + 3, GY - h - 3, x + 6, GY - h, hex('#5a5a60'), 200);
}

export function gasCan(L, x, col = hex('#4a5a6e')) {
  const Q = propped(L);
  for (let j = 0; j < 12; j++) {
    const w = j < 2 ? 4 : 6, ox = j < 2 ? 1 : 0;
    for (let i = 0; i < w; i++) Q.px(x + ox + i, GY - 12 + j, shade(col, (i === 1 ? 1.35 : i === w - 1 ? 0.6 : 1) * (j === 2 ? 1.2 : 1)));
  }
  Q.rect(x + 2, GY - 14, 2, 2, hex('#6a6a70')); Q.px(x + 4, GY - 14, hex('#6a6a70'));
  Q.rect(x, GY - 7, 6, 2, shade(D.paper, 0.7)); // label band
}

export function plant(L, x, baseY, seed, scale = 1) {
  const Q = propped(L), r = rng(seed * 17 + 3);
  const pw = Math.round(6 * scale) + 1, ph = Math.round(5 * scale) + 1;
  for (let j = 0; j < ph; j++) Q.rect(x + (j > ph - 3 ? 1 : 0), baseY - ph + j, pw - (j > ph - 3 ? 2 : 0), 1, shade(D.pot, j === 0 ? 1.35 : 0.85 + hash2(x, j) * 0.2));
  const cx = x + Math.floor(pw / 2), top = baseY - ph;
  const leaves = Math.round(7 * scale) + 3;
  for (let k = 0; k < leaves; k++) {
    const a = -Math.PI / 2 + (r() - 0.5) * 2.6, len = (3 + r() * 6) * scale;
    for (let s = 0; s < len; s++) {
      const px = Math.round(cx + Math.cos(a) * s + (s > len * 0.6 ? Math.sign(Math.cos(a)) : 0)), py = Math.round(top + Math.sin(a) * s + (s > len * 0.6 ? 1 : 0));
      Q.px(px, py, s > len - 2 ? D.leafHi : (k % 2 ? D.leaf : shade(D.leaf, 1.25)));
    }
  }
}

export function styroBox(L, x, y, w, h, seed) {
  const Q = propped(L);
  Q.rect(x, y, w, h, shade(D.styro, 0.8)); Q.rect(x, y, w, 2, D.styro); Q.rect(x, y + 2, w, 1, shade(D.styro, 0.55));
  scribble(Q, x + 2, y + 4, w - 4, 1, hex('#3a4a8a'), seed, 255);
}

export function cardboard(L, x, y, w, h, seed) {
  const Q = propped(L);
  Q.noisy(x, y, w, h, D.card, 0.15, seed);
  Q.rect(x, y, w, 1, D.cardHi); Q.rect(x + Math.floor(w / 2), y, 1, h, shade(D.card, 0.7)); Q.rect(x + 1, y + 2, w - 2, 1, shade(D.cardHi, 0.85));
  if (h > 6) Q.rect(x + 2, y + h - 4, 3, 2, shade(D.paper, 0.6));
}

export function wheelieBin(L, x, col = hex('#24403a')) {
  const Q = propped(L);
  Q.rect(x, GY - 17, 13, 2, shade(col, 1.3)); Q.rect(x - 1, GY - 17, 1, 1, shade(col, 1.2));
  for (let j = 0; j < 13; j++) Q.rect(x + (j > 8 ? 1 : 0), GY - 15 + j, 13 - (j > 8 ? 1 : 0), 1, shade(col, 0.85 + hash2(x, j) * 0.15));
  for (let j = GY - 13; j < GY - 3; j += 3) Q.rect(x + 2, j, 9, 1, shade(col, 0.65));
  Q.rect(x + 11, GY - 3, 3, 3, D.frame); Q.px(x + 12, GY - 2, hex('#5a5a60'));
  Q.rect(x + 13, GY - 16, 1, 3, shade(col, 0.6));
}

export function scooter(L, x, col = hex('#5a3a44')) {
  const Q = propped(L);
  const wheel = (cx) => { for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const d = i * i + j * j; if (d <= 10) Q.px(cx + i, GY - 4 + j, d <= 2 ? hex('#4a4a50') : D.frame); } };
  wheel(x + 4); wheel(x + 21);
  // body: rear cowling, floor, front shield, seat
  for (let i = 0; i < 12; i++) { const hh = 7 - Math.abs(i - 5) * 0.5; Q.rect(x + i, GY - 6 - hh, 1, hh, shade(col, 0.9 + (i < 3 ? 0.2 : 0))); }
  Q.rect(x + 1, GY - 14, 9, 2, hex('#1e1e24')); Q.rect(x + 1, GY - 14, 9, 1, hex('#3a3a44')); // seat
  Q.rect(x + 11, GY - 7, 7, 2, shade(col, 0.7));
  Q.rect(x + 17, GY - 16, 3, 10, col); Q.rect(x + 18, GY - 16, 1, 10, shade(col, 1.3));
  Q.line(x + 18, GY - 16, x + 16, GY - 19, D.metalDark); Q.rect(x + 14, GY - 19, 7, 1, D.metalDark); Q.px(x + 13, GY - 21, D.metal); Q.px(x + 13, GY - 20, D.metalDark);
  Q.rect(x + 19, GY - 13, 2, 1, hex('#5a4a3a')); // dead headlight
  Q.rect(x - 1, GY - 10, 2, 2, hex('#5a1a1a')); // tail light
}

export function bicycle(L, x, col = hex('#2e3e52')) {
  const Q = propped(L);
  const wheel = (cx) => {
    for (let k = 0; k < 28; k++) { const a = (k / 28) * Math.PI * 2; Q.px(Math.round(cx + Math.cos(a) * 5), Math.round(GY - 6 + Math.sin(a) * 5), D.frame); }
    Q.line(cx - 3, GY - 9, cx + 3, GY - 3, shade(D.metal, 0.6), 150); Q.line(cx - 3, GY - 3, cx + 3, GY - 9, shade(D.metal, 0.6), 150);
  };
  wheel(x + 5); wheel(x + 21);
  Q.line(x + 5, GY - 6, x + 11, GY - 6, col); Q.line(x + 11, GY - 6, x + 9, GY - 13, col); Q.line(x + 9, GY - 13, x + 18, GY - 13, col);
  Q.line(x + 11, GY - 6, x + 18, GY - 13, col); Q.line(x + 18, GY - 13, x + 21, GY - 6, col); Q.line(x + 5, GY - 6, x + 9, GY - 13, col);
  Q.rect(x + 7, GY - 15, 4, 1, hex('#1e1e24')); Q.line(x + 18, GY - 13, x + 18, GY - 16, col); Q.rect(x + 16, GY - 17, 5, 1, D.metalDark);
  Q.rect(x + 18, GY - 15, 5, 3, shade(D.metalDark, 0.9)); // basket
}

export function bottleCrate(L, x, y) {
  plasticCrate(L, x, y, 14, 7, hex('#2a4a34'));
  const Q = propped(L);
  for (let i = 1; i < 14; i += 3) { Q.rect(x + i, y - 4, 2, 4, hex('#1e3a26')); Q.px(x + i, y - 5, hex('#4a7a50')); Q.px(x + i, y - 4, hex('#6a9a70')); }
}

// ---------------------------------------------------------------------------------------------------------------
// Shop fronts

export function shutterFront(L, x, w, top, seed) {
  const r = rng(seed);
  // roller housing with bolts, guide rails at the sides
  L.rect(x - 1, top - 5, w + 2, 5, shade(C.shutter, 0.7));
  L.rect(x - 1, top - 5, w + 2, 1, shade(C.shutter, 1.1));
  L.rect(x - 1, top - 1, w + 2, 1, D.frame);
  for (let k = x + 3; k < x + w - 2; k += 12) L.px(k, top - 3, shade(D.metal, 1.2));
  // slats: highlight, body, shadow, with dents and per-slat wear
  if (L.s > 1) L.fill(x, top, x + w, GY, (u, v) => slatAt(u, v, top, seed, C));
  else for (let y = top; y < GY; y++) {
    const ph = (y - top) % 3;
    const slat = Math.floor((y - top) / 3);
    const wear = 0.88 + hash2(slat, seed) * 0.14;
    for (let i = 0; i < w; i++) {
      const n = hash2(x + i, y + seed) * 0.12;
      const dent = hash2(Math.floor((x + i) / 6), slat + seed * 3) > 0.94 ? 0.82 : 1;
      const base = ph === 0 ? shade(C.shutter, 1.18) : ph === 2 ? C.shutterDark : C.shutter;
      L.px(x + i, y, shade(base, (0.85 + n) * wear * dent));
    }
  }
  // perforated vent band
  const vy = top + Math.floor((GY - top) * 0.35);
  for (let i = x + 3; i < x + w - 3; i += 3) L.px(i, vy, D.frame);
  // rails
  L.rect(x - 1, top, 2, GY - top, shade(C.shutterDark, 0.85)); L.rect(x + w - 1, top, 2, GY - top, shade(C.shutterDark, 0.85));
  L.rect(x, top, 1, GY - top, shade(C.shutter, 1.2));
  // bottom bar with handles and a padlock
  L.rect(x, GY - 4, w, 3, shade(C.shutter, 0.75)); L.rect(x, GY - 4, w, 1, shade(C.shutter, 1.3));
  for (const hx of [x + Math.floor(w * 0.25), x + Math.floor(w * 0.75)]) { L.rect(hx, GY - 6, 3, 1, D.metalDark); L.px(hx, GY - 5, D.metalDark); L.px(hx + 2, GY - 5, D.metalDark); }
  const lx = x + Math.floor(w / 2);
  L.rect(lx, GY - 4, 3, 3, hex('#7a6a3a')); L.px(lx + 1, GY - 5, hex('#5a5a60')); L.px(lx + 1, GY - 3, D.frame);
  // grime + rust streaks
  for (let k = 0; k < w / 6; k++) {
    const sx = x + r.int(0, w - 1), sy = top + r.int(0, 10), len = r.int(6, GY - top - sy + top);
    for (let j = 0; j < len; j += 1) if (r() < 0.8) L.px(sx, sy + j, C.rust, 90 * (1 - j / (len + 1)) + 20);
  }
  // splash dirt at the bottom
  for (let i = 0; i < w; i++) for (let j = 0; j < 6; j++) if (hash2(x + i, j + seed) < 0.5 - j * 0.07) L.px(x + i, GY - 7 - j, D.stain, 70);
  // stickers and flyers
  for (let k = 0; k < Math.floor(w / 25); k++) {
    const fx = x + r.int(3, w - 9), fy = top + r.int(8, Math.max(9, GY - top - 20));
    const fw = r.int(3, 6), fh = r.int(4, 7);
    L.rect(fx, fy, fw, fh, shade(r.pick([D.paper, D.posterYel, D.paper, hex('#a04040')]), 0.6));
    L.px(fx, fy, shade(D.paper, 0.85)); scribble(L, fx + 1, fy + 2, fw - 2, Math.floor(fh / 3), D.frame, k + seed, 160);
  }
  // graffiti tags: looping strokes
  if (r() < 0.75) {
    const gx = x + r.int(4, Math.max(5, w - 26)), gy = GY - r.int(16, 26), gc = r.pick([hex('#6a4a7a'), hex('#4a6a7a'), hex('#7a4a4a')]);
    for (let k = 0; k < 22; k++) {
      const px = gx + k, py = gy + Math.round(Math.sin(k * 0.8 + seed) * 3 + Math.sin(k * 2.1) * 1);
      L.px(px, py, gc, 170); if (k % 5 === 2) L.line(px, py, px + 1, py - 4, gc, 150);
    }
    L.line(gx, gy + 5, gx + 20, gy + 4, gc, 120);
  }
}

export function awning(L, x0, x1, y, colA, colB) {
  // front view of a sloped canopy: vertical stripes with fold shading, lit lip on top, stitched scalloped valance,
  // worn patches, a torn corner, struts back to the wall, drips
  const AH = 9;
  for (let x = x0; x <= x1; x++) {
    const u5 = (x - x0) % 5;
    const stripe = Math.floor((x - x0) / 5) % 2 === 0;
    const c = stripe ? colA : colB;
    const fold = u5 === 0 ? 0.8 : u5 === 4 ? 0.9 : 1;
    const worn = grime(x * 2, y, x0) > 0.7 ? 1.12 : 1;
    for (let j = 0; j < AH; j++) {
      let k = (0.75 + j * 0.035 + hash2(x, y + j) * 0.1) * fold * worn;
      if (j % 3 === 1 && hash2(x, j) < 0.3) k *= 0.9; // corrugated sag lines
      L.px(x, y + j, shade(c, k));
    }
    // seam line above the valance
    L.px(x, y + AH - 1, shade(c, (x % 2) ? 0.55 : 0.85));
    // valance: scallops 5 px wide, 3 px deep
    const depth = u5 === 0 ? 0 : u5 === 2 ? 3 : 2;
    for (let j = 0; j < depth; j++) L.px(x, y + AH + j, shade(c, j === depth - 1 ? 0.48 : 0.62));
    if (hash2(x, 77) < 0.07) L.px(x, y + AH + 3 + Math.floor(hash2(x, 78) * 3), hex('#7a8aa0'), 140);
    L.wet(x, y, 1, 1, 90);
  }
  // torn corner on the right end
  for (let j = 0; j < 4; j++) L.px(x1 - 2 + (j % 2), y + AH + j, shade(colB, 0.5));
  L.rect(x0 - 1, y - 1, x1 - x0 + 3, 1, shade(colB, 1.25)); // wet lip catches light
  L.rect(x0 - 1, y - 2, x1 - x0 + 3, 1, shade(C.pole, 1.4), 160); // frame bar
  L.rect(x0, y + AH + 3, 1, GY - y - AH - 3, C.pole);
  L.rect(x1, y + AH + 3, 1, GY - y - AH - 3, C.pole);
  // diagonal struts back to the wall, under the canopy
  for (let s = x0 + 12; s < x1 - 6; s += 28) L.line(s, y + AH + 1, s + 6, y + AH + 8, shade(C.pole, 0.9));
}

export function ground(L) {
  for (let y = GY; y < RH; y++) for (let x = 0; x < RW; x++) {
    const n = hash2(x, y);
    let c;
    if (y === GY) c = shade(C.curb, 1.25);                                   // curb top edge (Kit's walk line)
    else if (y < GY + 3) c = shade(C.curb, (x % 24 === 0 ? 0.55 : 0.85 + n * 0.15) * (y === GY + 2 ? 0.8 : 1)); // curb blocks
    else if (y === GY + 3) c = shade(C.asphalt, 0.55);                       // gutter
    else {
      const g = 0.85 + grime(x, y * 3, 41) * 0.2;
      c = shade(C.asphalt, g * (0.85 + n * 0.3));
      if (hash2(x >> 1, y >> 1) > 0.985) c = shade(C.curb, 0.7);             // grit, cigarette butts
    }
    L.px(x, y, c);
  }
  // asphalt patches and cracks
  const r = rng(91);
  for (let k = 0; k < 26; k++) {
    let cx = r.int(0, RW), cy = r.int(GY + 5, RH - 2);
    for (let s = 0; s < r.int(6, 20); s++) { L.px(cx, cy, shade(C.asphalt, 0.5)); cx += r() < 0.7 ? 1 : 0; cy += r() < 0.3 ? (r() < 0.5 ? 1 : -1) : 0; }
  }
  for (let k = 0; k < 6; k++) { const px = r.int(0, RW - 40); L.rect(px, GY + r.int(10, 30), r.int(14, 40), r.int(3, 7), shade(C.asphalt, 1.15)); }
  // faded lane dashes
  for (let x = 6; x < RW; x += 40) for (let i = 0; i < 18; i++) if (hash2(x + i, 3) > 0.3) L.px(x + i, GY + 34, hex('#5a5640'), 150);
  // storm drains at the curb and manholes
  for (const dx of [140, 450, 1010, 1300]) { L.rect(dx, GY + 3, 14, 3, D.frame); for (let i = 1; i < 14; i += 2) L.px(dx + i, GY + 4, shade(D.metal, 0.7)); }
  for (const mx of [196, 610, 1140]) {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 22; i++) {
      const e = ((i - 10.5) / 11) ** 2 + ((j - 1.5) / 2) ** 2;
      if (e <= 1) L.px(mx + i, GY + 10 + j, e > 0.6 ? shade(D.metal, 0.45) : (i + j) % 3 ? shade(D.metal, 0.35) : shade(D.metal, 0.55));
    }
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
  // utility pole carrying the lamp: crossarm, insulators, transformer, junction box, flyers, hazard stripes
  const ptop = top - 34;
  for (let y = ptop; y < GY; y++) { L.px(x, y, shade(C.pole, 1.25)); L.px(x + 1, y, shade(C.pole, 0.8)); }
  L.rect(x - 1, GY - 10, 4, 10, shade(C.pole, 1.2));
  for (let y = ptop; y < GY; y += 14) L.px(x + 1, y, D.frame); // climbing bolts
  L.rect(x - 9, ptop + 4, 20, 2, shade(C.pole, 1.15));             // crossarm
  for (const ix of [x - 8, x - 3, x + 4, x + 9]) { L.rect(ix, ptop + 1, 1, 3, hex('#6a6a64')); L.px(ix, ptop, hex('#8a8a80')); }
  L.rect(x + 2, ptop + 10, 6, 10, hex('#3a3c40')); L.rect(x + 2, ptop + 10, 6, 1, hex('#56585e')); L.rect(x + 3, ptop + 20, 4, 1, D.frame); // transformer can
  // arm + cobra-head lamp (same light position as before)
  for (let k = 0; k < 12; k++) L.px(x - k, top + Math.floor(k / 4), C.pole);
  L.rect(x - 16, top + 1, 8, 1, hex('#4a4a4a'));
  L.rect(x - 15, top + 2, 6, 2, hex('#3a3a3a'));
  L.rect(x - 14, top + 4, 4, 1, C.amber); L.aux(x - 14, top + 4, 0, 255); L.aux(x - 13, top + 4, 0, 255); L.aux(x - 12, top + 4, 0, 255); L.aux(x - 11, top + 4, 0, 255);
  // junction box and flyers
  L.rect(x + 2, GY - 76, 5, 9, hex('#4a4c50')); L.rect(x + 2, GY - 76, 5, 1, hex('#64666c')); L.px(x + 4, GY - 72, hex('#8a3a30'));
  L.line(x + 4, GY - 67, x + 4, GY - 40, C.cable);
  L.rect(x - 1, GY - 58, 4, 7, shade(D.paper, 0.7)); scribble(L, x - 1, GY - 56, 4, 2, D.frame, 3, 200);
  L.rect(x - 1, GY - 48, 4, 5, shade(D.posterRed, 0.9)); L.px(x, GY - 46, shade(D.paper, 0.8));
  L.rect(x - 1, GY - 98, 4, 6, shade(D.posterYel, 0.8)); L.rect(x - 1, GY - 96, 4, 1, shade(D.frame, 1));
  // hazard stripes on pole base
  for (let y = GY - 30; y < GY - 12; y++) if (Math.floor(y / 3) % 2) L.rect(x, y, 2, 1, C.stripe);
  return { topX: x, topY: ptop + 4 };
}

export function stall(L, x0, x1, opts) {
  const Q = propped(L), r = rng(x0);
  // table: top with a lit edge, front apron, legs, a cloth draped over the front
  Q.rect(x0 + 2, GY - 12, x1 - x0 - 3, 1, shade(C.table, 1.5));
  Q.rect(x0 + 2, GY - 11, x1 - x0 - 3, 2, C.table);
  Q.rect(x0 + 3, GY - 9, 1, 9, C.table); Q.rect(x1 - 3, GY - 9, 1, 9, C.table);
  Q.rect(Math.floor((x0 + x1) / 2), GY - 9, 1, 9, shade(C.table, 0.8));
  if (opts.cloth) {
    const [cx0, cx1] = opts.cloth;
    for (let x = cx0; x <= cx1; x++) { const hh = 7 + Math.round(Math.sin((x - cx0) * 0.9) * 1.5); for (let j = 0; j < hh; j++) Q.px(x, GY - 10 + j, shade((x + (j >> 1)) % 4 < 2 ? hex('#3a5470') : hex('#5a6a7a'), 0.95 - j * 0.03)); }
  }
  // under the table: boxes, a bucket, a gas canister
  styroBox(L, x0 + 6, GY - 7, 12, 7, x0);
  if (r() < 0.8) bucket(L, x0 + 22, r.pick([D.crateBlue, D.crateRed]));
  if (opts.steamer) {
    // gas canister + hose to the burner, a stock pot with a lid, bamboo steamers, stacked bowls, ladle
    gasCan(L, x1 - 14, hex('#5a6a7e')); Q.line(x1 - 11, GY - 14, x0 + 20, GY - 12, C.cable);
    for (let k = 0; k < 3; k++) {
      const sx = x0 + 8 + k * 9;
      for (let j = 0; j < 6; j++) Q.rect(sx, GY - 18 + j, 7, 1, shade(C.wood, j % 2 ? 0.8 : 1.1));
      Q.rect(sx, GY - 19, 7, 1, shade(C.wood, 1.4)); Q.rect(sx + 1, GY - 20, 5, 1, shade(C.wood, 1.25)); Q.px(sx + 3, GY - 21, shade(C.wood, 1.5));
      if (k === 1) { Q.rect(sx, GY - 26, 7, 6, shade(C.wood, 1.05)); Q.rect(sx, GY - 27, 7, 1, shade(C.wood, 1.4)); Q.rect(sx + 1, GY - 28, 5, 1, shade(C.wood, 1.25)); }
    }
    const px = x0 + 40;
    Q.rect(px, GY - 21, 13, 9, hex('#6a6a70')); Q.rect(px, GY - 21, 13, 1, hex('#9a9aa0')); Q.rect(px + 12, GY - 20, 1, 8, hex('#3a3a40'));
    Q.rect(px + 1, GY - 23, 11, 2, hex('#7a7a80')); Q.rect(px + 5, GY - 24, 3, 1, hex('#2a2a30')); Q.px(px - 1, GY - 19, hex('#4a4a50')); Q.px(px + 13, GY - 19, hex('#4a4a50'));
    for (let k = 0; k < 4; k++) { Q.rect(x0 + 58 + k, GY - 14 - k * 2, 8 - k * 2 + 1, 2, k % 2 ? hex('#a0a0a0') : hex('#c0bcb0')); Q.px(x0 + 58 + k, GY - 13 - k * 2, hex('#3a5a8a')); }
    for (let k = 0; k < 3; k++) { Q.rect(x0 + 72 + k * 6, GY - 15, 5, 3, hex('#b0aca0')); Q.rect(x0 + 72 + k * 6, GY - 15, 5, 1, hex('#d0ccc0')); Q.px(x0 + 74 + k * 6, GY - 16, hex('#c0503a')); }
  }
  if (opts.fruit) {
    // crates of fruit, a scale, price cards on sticks
    for (let c = 0; c < 4; c++) {
      const cx = x0 + 8 + c * 22, col = [hex('#b0502a'), hex('#6a8a2a'), hex('#c08a2a'), hex('#8a2a3a')][c];
      Q.rect(cx, GY - 16, 18, 4, shade(C.crate, 0.9)); Q.rect(cx, GY - 16, 18, 1, shade(C.crate, 1.3));
      for (let k = 0; k < 16; k++) { const fx = cx + 1 + (k % 8) * 2, fy = GY - 18 - Math.floor(k / 8) * 2 + (k % 8 === 0 || k % 8 === 7 ? 1 : 0); Q.px(fx, fy, col); Q.px(fx + 1, fy, shade(col, 0.7)); if (k % 3 === 0) Q.px(fx, fy - 1, shade(col, 1.4)); }
      Q.line(cx + 15, GY - 16, cx + 15, GY - 23, shade(C.wood, 1.2)); Q.rect(cx + 12, GY - 27, 7, 5, D.paper); scribble(Q, cx + 13, GY - 26, 5, 2, hex('#a02020'), c + 3, 255);
    }
    Q.rect(x1 - 20, GY - 17, 9, 5, hex('#8a8a8a')); Q.rect(x1 - 19, GY - 16, 3, 2, hex('#c8d0c0')); Q.rect(x1 - 22, GY - 19, 13, 2, hex('#a0a0a0'));
  }
  if (opts.tank) {
    const tx = opts.tank, ty = GY - 26;
    // stand, frame, lid with a lit strip
    Q.rect(tx - 2, ty - 2, 28, 18, hex('#24282e')); Q.rect(tx - 2, ty - 2, 28, 1, hex('#4a5058'));
    L.rect(tx - 1, ty - 4, 26, 2, hex('#30343a')); for (let i = 1; i < 25; i++) { L.px(tx + i - 1, ty - 3, hex('#c8fff4')); L.aux(tx + i - 1, ty - 3, 0, 160); }
    for (let j = 0; j < 14; j++) for (let i = 0; i < 24; i++) {
      let c = mix(C.glass, C.teal, 0.25 + 0.2 * Math.sin((i + j) * 0.4) - j * 0.012);
      let e = 150 + Math.floor(hash2(tx + i, ty + j) * 60);
      if (j > 11) { c = mix(hex('#5a5040'), hex('#8a7a60'), hash2(tx + i, ty + j)); e = 60; }            // gravel
      if (i === 0 || i === 23) { c = shade(c, 1.25); }                                                  // glass edges
      L.px(tx + i, ty + j, c); L.aux(tx + i, ty + j, 0, e);
    }
    // weeds, a rock, a bubbler
    for (const [wx, wh] of [[3, 8], [5, 6], [19, 9], [21, 5], [12, 4]]) for (let j = 0; j < wh; j++) { L.px(tx + wx + (j % 3 === 1 ? 1 : 0), ty + 11 - j, hex('#2a8a5a')); L.aux(tx + wx + (j % 3 === 1 ? 1 : 0), ty + 11 - j, 0, 110); }
    L.rect(tx + 14, ty + 9, 4, 3, hex('#4a4a50')); L.aux(tx + 14, ty + 9, 0, 40);
    L.rect(tx + 9, ty - 1, 1, 13, hex('#6a8a8a')); L.aux(tx + 9, ty - 1, 0, 100);
    for (const [fx, fy] of [[16, 6]]) { L.rect(tx + fx, ty + fy, 3, 2, C.fish); L.aux(tx + fx, ty + fy, 0, 200); }
    // price board on the frame, hoses down to the floor
    Q.rect(tx + 26, ty + 2, 10, 8, D.paper); hanzi((px, py) => Q.px(px, py, hex('#a02020')), tx + 27, ty + 2, 3); Q.rect(tx + 27, ty + 9, 8, 1, hex('#202020'));
    Q.line(tx + 24, ty + 14, tx + 30, GY - 1, hex('#2a3a3a'));
  }
}

export function tarp(F, x0, x1, top) {
  // hanging striped tarp in the FRONT layer: Kit can hide behind it. Folds, rope ties, a ragged hem, a brick weight.
  for (let x = x0; x <= x1; x++) {
    const sag = Math.round(Math.sin(((x - x0) / (x1 - x0)) * Math.PI) * 2);
    const hem = GY - (hash2(x, 5) < 0.3 ? 2 : 0);
    const stripe = Math.floor((x - x0) / 4) % 2;
    for (let y = top + sag; y < hem; y++) {
      const fold = Math.floor((x - x0 + Math.floor((y - top) / 18)) / 3) % 2;
      const col = stripe ? C.tarp : mix(C.tarp, hex('#6a6c74'), 0.55);
      let k = (fold ? 0.82 : 1) * (0.9 + hash2(x, y) * 0.12);
      if ((x - x0) % 3 === 0) k *= 0.88;
      if (y < top + sag + 2) k *= 1.2;
      F.px(x, y, shade(col, k));
    }
    if (hash2(x, 9) < 0.15) F.px(x, top + sag + 4 + Math.floor(hash2(x, 10) * 30), shade(C.tarp, 0.6)); // grime spots
  }
  // rope ties at the top corners and grommets
  for (const rx of [x0, x1]) { F.line(rx, top - 6, rx, top + 1, D.rope); F.px(rx, top + 2, hex('#8a8a80')); }
  for (let x = x0 + 4; x < x1 - 2; x += 6) F.px(x, top + 1 + Math.round(Math.sin(((x - x0) / (x1 - x0)) * Math.PI) * 2), hex('#6a6a6a'));
  // brick holding down the hem
  F.rect(x0 + 2, GY - 3, 6, 3, shade(D.brickA, 1.3)); F.rect(x0 + 2, GY - 3, 6, 1, shade(D.brickD, 1.5));
}

export function cables(L) {
  const r = rng(31);
  for (let k = 0; k < 14; k++) {
    const x0 = r.int(0, RW - 200), x1 = x0 + r.int(80, 220);
    L.cable(x0, r.int(40, 120), x1, r.int(40, 120), r.int(6, 18), C.cable);
  }
  // cable bundles: two or three wires running together, with ties
  for (let k = 0; k < 6; k++) {
    const x0 = r.int(0, RW - 160), x1 = x0 + r.int(60, 160), y0 = r.int(20, 70), y1 = r.int(20, 70), sag = r.int(8, 16);
    for (let w = 0; w < 3; w++) L.cable(x0, y0 + w, x1, y1 + w, sag + w, w === 1 ? shade(C.cable, 1.6) : C.cable);
    const mx = Math.floor((x0 + x1) / 2);
    L.rect(mx, Math.floor((y0 + y1) / 2) + sag, 2, 4, D.metalDark);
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

// Rooftop water tank on a stand, with bands and a ladder.
export function waterTank(L, x, baseY, w = 16, h = 12, col = hex('#4a4a52')) {
  L.rect(x + 1, baseY - 5, 1, 5, C.pole); L.rect(x + w - 2, baseY - 5, 1, 5, C.pole); L.line(x + 1, baseY - 1, x + w - 2, baseY - 5, C.pole);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = i === 0 ? 1.3 : i === w - 1 ? 0.6 : 0.85 + hash2(x + i, j) * 0.15;
    L.px(x + i, baseY - 5 - h + j, shade(col, k * ((j === 3 || j === h - 3) ? 0.7 : 1)));
  }
  L.rect(x + 1, baseY - 6 - h, w - 2, 1, shade(col, 1.25)); L.rect(x + 3, baseY - 7 - h, w - 6, 1, shade(col, 1.1));
  for (let j = baseY - 5 - h; j < baseY; j += 2) L.rect(x + w, j, 2, 1, C.pole);
  L.rect(x + w + 1, baseY - 5 - h, 1, h + 5, C.pole);
  streak(L, x + 4, baseY - 5, 10, 80, C.rust);
}

// Mid parallax for the market (seen only where rooflines drop): towers with window grids, rooftop tanks, antennas,
// a distant vertical neon sign. Emissive pixels marked with alpha 250.
export function marketMid(w, h) {
  const L = createLayer(w, h), r = rng(57);
  let x = -10;
  while (x < w) {
    const bw = r.int(26, 70), top = r.int(4, 62);
    const c = shade(hex('#2c2838'), 0.75 + r() * 0.35);
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) {
      let k = 0.9 + hash2(x + i, y) * 0.1;
      if (i < 1) k = 1.35; else if (i > bw - 3) k = 0.75;
      if ((y - top) % 12 === 0) k *= 1.12; // floor slabs
      L.px(x + i, y, shade(c, k));
    }
    for (let wy = top + 4; wy < h - 10; wy += 6) for (let wx = x + 3; wx < x + bw - 4; wx += 5) {
      const v = hash2(wx * 3 + 1, wy * 7);
      if (v < 0.07) { const wc = v < 0.01 ? hex('#a8c8e8') : hex('#e8a860'); L.set(wx, wy, wc, 250); L.set(wx + 1, wy, shade(wc, 0.8), 250); L.set(wx, wy + 1, shade(wc, 0.7), 250); L.set(wx + 1, wy + 1, shade(wc, 0.6), 250); }
      else { L.rect(wx, wy, 2, 2, shade(c, 0.55)); if (v > 0.93) L.rect(wx + 2, wy + 2, 1, 1, shade(c, 1.2)); }
    }
    if (r() < 0.55) waterTank(L, x + r.int(4, Math.max(5, bw - 22)), top, r.int(10, 16), r.int(7, 10), shade(c, 1.15));
    if (r() < 0.4) { const ax = x + r.int(4, bw - 4); L.rect(ax, top - 18, 1, 18, shade(c, 1.2)); for (let j = top - 16; j < top; j += 5) L.rect(ax - 2, j, 5, 1, shade(c, 1.2)); L.set(ax, top - 19, hex('#ff3040'), 250); }
    if (r() < 0.3) { const dx = x + r.int(4, bw - 10); for (let i = 0; i < 6; i++) L.px(dx + i, top - 3 + Math.abs(i - 2.5) * 0.6, shade(c, 1.3)); L.px(dx + 3, top - 1, shade(c, 1.1)); }
    if (r() < 0.22 && bw > 40) {
      // vertical neon on a far tower
      const sx = x + bw - 8, sy = top + r.int(8, 20), tc = r.pick([hex('#ff4fc8'), hex('#3fe0d0'), hex('#ff6040')]);
      L.rect(sx - 1, sy - 1, 7, 34, hex('#141218'));
      for (let c2 = 0; c2 < 4; c2++) hangulSyllable((px, py) => L.set(px, py, shade(tc, 0.8), 250), sx, sy + c2 * 8, 5, 6, sx + c2);
    }
    x += bw + r.int(1, 8);
  }
  return L;
}

export function marketFar(w, h) {
  const L = createLayer(w, h), r = rng(77);
  // sky glow from the city below: emissive gradient, darkest at the top, ordered dither between steps
  const s0 = hex('#100c1a'), s1 = hex('#503a66'), s2 = hex('#784a70');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = Math.min(1, y / 66), q = t * 6, lo = Math.floor(q), tt = (lo + (q - lo > bayer(x, y) ? 1 : 0)) / 6;
    L.set(x, y, tt < 0.7 ? mix(s0, s1, tt / 0.7) : mix(s1, s2, (tt - 0.7) / 0.3), 250);
  }
  let x = 0;
  while (x < w) {
    const bw = r.int(16, 40), top = r.int(14, 60);
    const c = shade(hex('#141220'), 0.8 + r() * 0.4);
    for (let y = top; y < h; y++) for (let i = 0; i < bw; i++) L.set(x + i, y, shade(c, i === 0 ? 1.4 : 1), 255);
    for (let wy = top + 4; wy < h - 10; wy += 5) for (let wx = x + 2; wx < x + bw - 2; wx += 4)
      if (hash2(wx, wy * 5 + 3) < 0.06) L.set(wx, wy, hex('#e0a868'), 250);
    if (r() < 0.35) { L.rect(x + (bw >> 1), top - 12, 1, 12, c); L.set(x + (bw >> 1), top - 13, hex('#ff3040'), 250); }
    x += bw + r.int(2, 14);
  }
  return L;
}

// ---------------------------------------------------------------------------------------------------------------
// The street

// Buildings along the street, left to right. roof < 0: runs off the top of the screen. Otherwise the roofline drops
// there and the parallax layers show behind it.
const BUILDINGS = [
  { x0: 0, x1: 114, kind: 'brick', roof: -1 },
  { x0: 114, x1: 228, kind: 'tile', roof: -1 },
  { x0: 228, x1: 344, kind: 'plaster', roof: -1 },
  { x0: 344, x1: 470, kind: 'brick', roof: 58 },
  { x0: 470, x1: 600, kind: 'plaster', roof: -1 },
  { x0: 600, x1: 742, kind: 'brick', roof: -1 },
  { x0: 742, x1: 904, kind: 'tile', roof: 46 },
  { x0: 904, x1: 1100, kind: 'plaster', roof: -1 },
  { x0: 1100, x1: 1262, kind: 'brick', roof: -1 },
  { x0: 1262, x1: 1328, kind: 'tile', roof: 64 },
  { x0: 1328, x1: 1440, kind: 'plaster', roof: -1 },
];
const FLOORS = [16, 50, 84, 118];
// Warm windows: one or two per screen (nearest window to each point). 'tv' is the flickering one.
const LIT_AT = [[80, 50], [330, 16], [560, 84], [1034, 50], [1286, 84]];
const TV_AT = [196, 84];
// Places where no window goes (signs, the streetlight head, fire escapes' ladders).
const NO_WINDOW = [[20, 100, 56, 160], [236, 100, 290, 140], [1150, 96, 1196, 160], [1320, 0, 1384, 224]];

export function facade(L) {
  const out = {}, wins = [];
  for (const b of BUILDINGS) {
    const y0 = b.roof < 0 ? 0 : b.roof;
    if (b.kind === 'brick') wallBrick(L, b.x0, b.x1, y0, GY, b.x0 + 1);
    else if (b.kind === 'tile') wallTile(L, b.x0, b.x1, y0, GY, b.x0 + 1);
    else wallPlaster(L, b.x0, b.x1, y0, GY, b.x0 + 1);
    // building seam: a dark gap and a lit edge
    L.rect(b.x0, y0, 1, GY - y0, D.stain); L.rect(b.x0 + 1, y0, 1, GY - y0, shade(D.plaster, 1.15));
    // floor bands (concrete slabs) with drip stains
    for (const fy of [46, 80, 114, 148]) {
      if (fy < y0 + 6) continue;
      L.rect(b.x0 + 1, fy, b.x1 - b.x0 - 1, 1, shade(C.concrete, 1.15));
      L.rect(b.x0 + 1, fy + 1, b.x1 - b.x0 - 1, 2, shade(C.concrete, 0.8));
      L.rect(b.x0 + 1, fy + 3, b.x1 - b.x0 - 1, 1, shade(D.stain, 1.2), 160);
      for (let x = b.x0 + 4; x < b.x1; x += 7 + Math.floor(hash2(x, fy) * 9)) streak(L, x, fy + 4, 4 + Math.floor(hash2(x, fy + 1) * 12), 70);
    }
    // roofline: parapet with coping, railing, tank, antenna, dish
    if (b.roof >= 0) {
      const ry = b.roof;
      L.rect(b.x0, ry, b.x1 - b.x0, 4, shade(C.concrete, 0.9)); L.rect(b.x0, ry, b.x1 - b.x0, 1, shade(C.concrete, 1.3));
      for (let x = b.x0; x < b.x1; x += 4) L.px(x, ry + 3, D.stain);
      for (let x = b.x0 + 2; x < b.x1 - 2; x += 5) L.rect(x, ry - 5, 1, 5, C.pole);
      L.rect(b.x0 + 2, ry - 6, b.x1 - b.x0 - 4, 1, shade(C.pole, 1.3));
      waterTank(L, b.x0 + 12, ry, 18, 13);
      const ax = b.x1 - 24;
      L.rect(ax, ry - 34, 1, 34, shade(C.pole, 1.2)); for (let j = ry - 32; j < ry - 8; j += 6) L.rect(ax - 3 + (j % 12 === 0 ? 1 : 0), j, 7 - (j % 12 === 0 ? 2 : 0), 1, shade(C.pole, 1.2));
      L.line(ax, ry - 34, ax - 14, ry - 1, hex('#202024')); L.line(ax, ry - 34, ax + 12, ry - 1, hex('#202024'));
      out.beacons = out.beacons || []; out.beacons.push([ax, ry - 35]);
      // satellite dish
      const dx = b.x0 + Math.floor((b.x1 - b.x0) / 2);
      for (let k = 0; k < 7; k++) L.px(dx + k, ry - 4 - Math.round(Math.abs(k - 3) * 0.7), hex('#6a6a70'));
      L.rect(dx + 3, ry - 3, 1, 3, C.pole); L.px(dx + 1, ry - 6, hex('#4a4a50'));
      // a little rooftop shed and a plastic chair silhouette
      L.rect(b.x0 + 40, ry - 11, 14, 11, shade(C.concrete, 0.7)); L.rect(b.x0 + 39, ry - 12, 16, 1, shade(D.metal, 0.8)); L.rect(b.x0 + 44, ry - 8, 4, 8, D.frame);
    }
    // windows
    let wi = 0;
    for (const fy of FLOORS) {
      if (fy < y0 + 10) continue;
      const step = b.kind === 'tile' ? 24 : 30;
      for (let wx = b.x0 + 12; wx < b.x1 - 16; wx += step) {
        wi++;
        if (NO_WINDOW.some(([a, c, bb, d]) => wx + 11 > a && wx - 1 < bb && fy + 13 > c && fy - 1 < d)) continue;
        wins.push({ x: wx, y: fy, seed: b.x0 * 7 + wi });
      }
    }
    // a downpipe at the building's right edge
    drainPipe(L, b.x1 - 5, y0 + (b.roof < 0 ? 0 : 2), GY);
  }
  // pick warm windows and the TV window
  const nearest = ([px, py]) => wins.reduce((best, w) => (Math.hypot(w.x - px, w.y - py) < Math.hypot(best.x - px, best.y - py) ? w : best), wins[0]);
  for (const p of LIT_AT) nearest(p).lit = true;
  const tv = nearest(TV_AT); tv.tv = true;
  for (const w of wins) {
    window_(L, w.x, w.y, !!w.lit, w.seed);
    if (w.tv) {
      // dark room: a sofa back and someone's head in front of the (animated) screen
      L.rect(w.x, w.y, 10, 12, shade(D.glass, 0.7)); L.rect(w.x + 5, w.y, 1, 12, D.frame);
      L.rect(w.x + 1, w.y + 8, 8, 4, hex('#1e1a20')); L.rect(w.x + 3, w.y + 6, 2, 2, hex('#141216'));
      out.tv = { x: w.x, y: w.y };
    }
    if (!w.lit && !w.tv && hash2(w.x, w.y) < 0.2) { const h = hash2(w.y, w.x); acBox(L, w.x + (h < 0.5 ? 12 : -18), w.y + (h < 0.3 ? 15 : 2), w.seed, true); }
  }
  return out;
}

export function buildMarket() {
  const rows = tileRows();
  const { tiles } = parseTiles(rows);
  const play = createLayer(RW, RH), front = createLayer(RW, RH);
  const midP = 0.6, farP = 0.25;
  const far = marketFar(Math.ceil(W + (RW - W) * farP) + 2, H + 4);
  const mid = marketMid(Math.ceil(W + (RW - W) * midP) + 2, H + 4);
  const anim = { acs: [], drips: [], steam: [], beacons: [] };

  const fx = facade(play);
  anim.tv = fx.tv; anim.beacons = fx.beacons || [];
  cables(play);

  // ---- screen 1: the start. Kid under the awning by the magenta sign (KOWSEO) ----
  // west wall: building side with a conduit and a breaker box
  play.rect(0, 0, 16, GY, shade(D.plaster, 0.7)); wallPlaster(play, 2, 16, 0, GY, 5);
  play.rect(15, 0, 1, GY, D.stain);
  drainPipe(play, 6, 0, GY, hex('#3e4446'));
  shutterFront(play, 16, 70, 170, 1);
  shutterFront(play, 120, 40, 176, 2);
  shutterFront(play, 236, 90, 168, 3);
  shutterFront(play, 470, 60, 172, 4);
  shutterFront(play, 930, 120, 166, 5);
  shutterFront(play, 1180, 70, 170, 6);
  shutterFront(play, 1328, 52, 40, 7); // the gated building (solid tiles); bottom gap is open
  play.rect(1328, GY - 8, 32, 8, hex('#050508')); // dark gap under the shutter
  for (let x = 1328; x < 1360; x += 4) { play.px(x, GY - 9, C.stripe); play.px(x + 1, GY - 9, C.stripe); } // hazard edge on the gate bar
  // pillar between the start shop and the next: posters, meters, a doorway
  for (let y = 130; y < GY; y++) for (let x = 87; x < 119; x++) play.px(x, y, shade(D.plaster, 0.85 + hash2(x, y) * 0.12 - (y > GY - 14 ? 0.15 : 0)));
  poster(play, 90, 178, 9, 13, 3); poster(play, 101, 182, 7, 9, 4); poster(play, 92, 194, 6, 8, 8);
  meterBox(play, 104, 192, 2);
  // the start awning, the stools, the sign
  awning(play, 24, 111, 160, C.awnRed, C.awnCream);
  hanziBoard(play, 62, 140, 42, 14, 21, D.boardBlue, D.ink);
  anim.acs.push(acBox(play, 6 + 54, 116, 4, false));
  stool(play, 52, C.stoolRed); stool(play, 70, C.stoolBlue);
  const sign1 = sign(play, 30, 110, 13, 44, 11, C.magentaTube, shade(C.magenta, 0.55));
  anim.flick = { px: sign1[sign1.length - 1], c: D.deadTube };
  // clutter around the start shop, kept clear of Kit's spot between the stools
  bucket(play, 18, D.crateBlue); plant(play, 27, GY, 5, 1);
  plasticCrate(play, 80, GY - 8, 12, 8, D.crateRed); plasticCrate(play, 81, GY - 15, 10, 7, shade(D.crateRed, 0.9));
  gasCan(play, 94); binBag(play, 101, 12, 9, 2); binBag(play, 110, 9, 7, 6);
  anim.drips.push(drainPipe(play, 113, 128, GY - 2));

  // tiled building: small shop, fire escape with laundry, a door, a bike
  hanziBoard(play, 124, 158, 32, 12, 33, D.boardRed, D.ink);
  fireEscape(play, 152, 208, 128, { ladder: 196, pots: [158, 170], laundry: true });
  anim.acs.push(acBox(play, 170, 112, 9, false));
  play.rect(176, 186, 20, 38, D.frame); play.rect(178, 188, 16, 36, hex('#2c3038')); play.rect(178, 188, 16, 1, hex('#44484e')); // steel door
  for (let j = 192; j < 222; j += 6) play.rect(179, j, 14, 1, hex('#24282e'));
  play.px(191, 206, hex('#8a8a80')); play.rect(182, 180, 8, 4, shade(D.paper, 0.6)); scribble(play, 183, 181, 6, 2, D.frame, 4, 200);
  play.rect(174, 180, 2, 3, hex('#3a3a30')); play.px(174, 181, hex('#ffd890')); play.emit(174, 181, 1, 1, 200); // doorbell light
  bicycle(play, 200);
  poster(play, 162, 176, 8, 11, 12);

  // streetlight block: utility pole, painted board, fire escape, crates and bags at the curb
  hanziBoard(play, 240, 148, 80, 13, 44, D.boardGreen, D.ink);
  fireEscape(play, 280, 336, 120, { laundry: true, pots: [324] });
  anim.acs.push(acBox(play, 298, 104, 17, true));
  const pole = streetlight(play, 268, 66);
  play.cable(pole.topX - 8, pole.topY - 3, 110, 60, 14, C.cable);
  play.cable(pole.topX + 9, pole.topY - 3, 470, 48, 16, C.cable);
  play.cable(pole.topX - 3, pole.topY - 3, 200, 30, 10, shade(C.cable, 1.5));
  slatCrate(play, 360, GY - 10, 14, 10, 7); slatCrate(play, 376, GY - 7, 10, 7, 8);
  cardboard(play, 352, GY - 6, 8, 6, 1);
  binBag(play, 392, 13, 10, 11); binBag(play, 403, 11, 8, 12); binBag(play, 398, 9, 6, 13);
  wheelieBin(play, 414);
  scooter(play, 436);
  poster(play, 350, 160, 10, 14, 21); poster(play, 362, 164, 8, 10, 22); poster(play, 440, 168, 9, 12, 23);
  meterBox(play, 450, 176, 2);

  // ---- screen 3: the stalls ----
  awning(play, 480, 591, 152, C.awnGreen, C.awnCream);
  awning(play, 624, 735, 152, C.awnRed, C.awnCream);
  awning(play, 768, 895, 152, C.awnGreen, C.awnRed);
  // shop interiors behind the stalls: shelves of tins and jars, hanging ladles, a menu board, nets
  for (const [sx0, sx1] of [[536, 588], [604, 622], [626, 734], [770, 894]]) {
    play.rect(sx0, 164, sx1 - sx0, GY - 176, shade(D.frame, 1.2));
    for (let sy = 172; sy < GY - 14; sy += 10) {
      play.rect(sx0, sy, sx1 - sx0, 1, shade(C.wood, 0.9));
      for (let i = sx0 + 1; i < sx1 - 2; i += 3) if (hash2(i, sy) < 0.7) { const hh = 2 + Math.floor(hash2(i, sy + 1) * 4); play.rect(i, sy - hh, 2, hh, shade([D.posterRed, D.posterBlue, D.paperDim, D.posterYel, D.styro][Math.floor(hash2(i, sy + 2) * 5)], 0.6)); }
    }
  }
  for (let k = 0; k < 7; k++) { const lx = 640 + k * 5; play.line(lx, 164, lx, 170 + (k % 3), hex('#5a5a60')); play.rect(lx - 1, 171 + (k % 3), 3, 2, hex('#6a6a70')); }
  hanziBoard(play, 690, 168, 34, 20, 55, hex('#1e2420'), hex('#c8c0a8'));
  scribble(play, 693, 179, 28, 3, hex('#a8a090'), 9, 220, 2);
  for (let k = 0; k < 3; k++) play.cable(540 + k * 14, 166, 552 + k * 14, 166, 6, hex('#4a5a5a'));
  stall(play, 480, 591, { tank: 500, steamer: false });
  stall(play, 624, 735, { steamer: true, cloth: [676, 690] });
  stall(play, 768, 895, { fruit: true });
  anim.steam.push({ x: 640, y: GY - 28, w: 22, h: 36 }, { x: 664, y: GY - 25, w: 10, h: 26 });
  anim.fish = { x: 500, y: GY - 26 };
  // basins of shellfish on the fish stall table
  for (const bx of [536, 556]) { const Q = propped(play); Q.rect(bx, GY - 16, 16, 4, D.crateBlue); Q.rect(bx, GY - 16, 16, 1, shade(D.crateBlue, 1.4)); for (let i = 1; i < 15; i += 2) Q.px(bx + i, GY - 15, i % 4 ? hex('#3a3436') : hex('#6a5a50')); }
  styroBox(play, 572, GY - 20, 14, 8, 2);
  // bulb on a cord under awning 2
  play.line(684, 157, 684, 166, C.cable); play.rect(683, 167, 3, 3, hex('#ffd890')); play.emit(683, 167, 3, 3, 255);
  play.rect(682, 166, 5, 1, hex('#4a4a40'));
  // between the stalls
  bottleCrate(play, 598, GY - 7); plant(play, 744, GY, 14, 1.1);
  plasticCrate(play, 904, GY - 9, 8, 9, D.crateBlue);
  // checkpoint crates (solid): lit top edge, slats, stencil
  slatCrate(play, 912, GY - 16, 24, 8, 3, true); slatCrate(play, 912, GY - 8, 24, 8, 5);
  play.rect(912, GY - 16, 24, 1, shade(C.crate, 1.7));

  // ---- screen 4: towards the gate ----
  hanziBoard(play, 942, 146, 96, 14, 66, D.boardRed, hex('#e0c890'), true);
  // balcony with railing, plants, laundry
  fireEscape(play, 1024, 1096, 136, { pots: [1030, 1046, 1082], laundry: true });
  play.rect(1024, 138, 72, 2, C.pole); for (let k = 1024; k < 1096; k += 5) play.rect(k, 140, 1, 5, C.pole);
  anim.acs.push(acBox(play, 1060, 100, 27, false));
  meterBox(play, 1132, 174, 3);
  poster(play, 1128, 196, 9, 12, 31); poster(play, 1140, 200, 7, 9, 32);
  const sign2 = sign(play, 1170, 112, 9, 40, 23, C.magentaTube, shade(C.magenta, 0.55));
  void sign2;
  hanziBoard(play, 1184, 154, 62, 12, 77, D.boardBlue, D.ink);
  stool(play, 1210, C.stoolRed); stool(play, 1222, C.stoolBlue);
  wheelieBin(play, 1256, hex('#3a2e2a')); binBag(play, 1270, 12, 9, 21); binBag(play, 1281, 10, 7, 22);
  plant(play, 1294, GY, 31, 1.2); gasCan(play, 1306, hex('#6a4a3a')); gasCan(play, 1313);
  plasticCrate(play, 1366, GY - 8, 12, 8, D.crateGreen); cardboard(play, 1380, GY - 10, 14, 10, 5); binBag(play, 1396, 12, 8, 23);
  // warning plates on the gate
  play.rect(1336, 120, 14, 10, hex('#8a7a30')); play.rect(1337, 121, 12, 8, hex('#2a2a26')); hanzi((px, py) => play.px(px, py, hex('#8a7a30')), 1340, 122, 6);
  ground(play);
  puddle(play, 300, 330); puddle(play, 960, 1080); puddle(play, 1160, 1270); puddle(play, 40, 60);
  // occluders: every solid tile blocks light
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) if (tiles[ty * TW + tx] === 1) play.occlude(tx * TILE, ty * TILE, TILE, TILE);
  // tarps (hide spots) in the front layer
  tarp(front, 596, 618, 168);
  tarp(front, 740, 762, 166);
  tarp(front, 1100, 1126, 172);
  // a few foreground cables high up, in front of everything (never near a gameplay surface)
  front.cable(330, 2, 560, 6, 14, hex('#0c0c10')); front.cable(330, 3, 560, 7, 14, hex('#0c0c10'));
  front.cable(980, 0, 1250, 10, 18, hex('#0c0c10'));
  front.rect(442, 17, 3, 5, hex('#1a1a20'));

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
    hooks: { drawDyn: (api, dyn, cam) => marketLife(api, dyn, cam, anim) },
  };
}

// Small, cheap life drawn into the dynamic layer each frame, never over an actor.
function marketLife(api, dyn, cam, A) {
  const t = api.game.time, cx = Math.round(cam.x), cy = Math.round(cam.y);
  const vis = (x, m = 40) => x > cx - m && x < cx + W + m;
  const put = (x, y, c, a = 255, e = -1) => {
    const sx = Math.round(x) - cx, sy = Math.round(y) - cy;
    if (sx < 0 || sy < 0 || sx >= W || sy >= H || dyn.getA(sx, sy) > 0) return;
    dyn.set(sx, sy, c, a); if (e >= 0) dyn.aux(sx, sy, 0, e);
  };
  // AC fans turning (three blades)
  for (const ac of A.acs) {
    if (!vis(ac.fx)) continue;
    const a0 = t * 5 + ac.fx;
    for (let b = 0; b < 3; b++) {
      const a = a0 + (b * Math.PI * 2) / 3;
      for (let rr = 1; rr <= 3; rr++) put(ac.fx + Math.cos(a + rr * 0.25) * rr, ac.fy + Math.sin(a + rr * 0.25) * rr, [92, 94, 102], 255, 0);
    }
    put(ac.fx, ac.fy, [120, 120, 128], 255, 0);
    // a drop forming under the drip tray
    const ph = (t * 0.7 + ac.fx * 0.13) % 1;
    if (ph > 0.55) put(ac.dripX, ac.dripY + (ph - 0.55) * (ph - 0.55) * 300, [150, 160, 180], 110);
  }
  // drain pipe outlets dribbling
  for (const d of A.drips) {
    if (!vis(d.x)) continue;
    for (let k = 0; k < 3; k++) { const ph = (t * 1.6 + k / 3) % 1; put(d.x + 1 + ph * 2, d.y - 1 + ph * ph * 3, [140, 150, 170], 100); }
  }
  // steam rising from the steamers into the bulb
  for (const s of A.steam) {
    if (!vis(s.x)) continue;
    for (let i = 0; i < 26; i++) {
      const ph = (t * 0.22 + i / 26) % 1;
      const x = s.x + ((i * 7) % s.w) + Math.sin(ph * 6 + i + t * 0.8) * (1 + ph * 4), y = s.y - ph * s.h;
      const a = (1 - ph) * Math.min(1, ph * 5) * 95;
      put(x, y, [190, 186, 182], a); if (ph > 0.25) put(x + 1, y, [190, 186, 182], a * 0.6);
    }
  }
  // fish swimming in the tank
  if (A.fish && vis(A.fish.x)) {
    for (let k = 0; k < 3; k++) {
      const u = Math.sin(t * (0.35 + k * 0.11) + k * 2.1), dir = Math.cos(t * (0.35 + k * 0.11) + k * 2.1) >= 0 ? 1 : -1;
      const fx = A.fish.x + 3 + (u * 0.5 + 0.5) * 16, fy = A.fish.y + 2 + k * 3 + Math.sin(t * 1.3 + k) * 0.8;
      const col = k === 2 ? [220, 210, 190] : [224, 128, 58];
      put(fx, fy, col, 255, 200); put(fx + 1, fy, col, 255, 200); put(fx, fy + 1, col, 255, 170);
      put(fx - dir, fy, shade(col, 0.7), 255, 150); put(fx + 1, fy - 1 + (k & 1), [20, 20, 20], 255, 0);
    }
    const bph = (t * 0.9) % 1; put(A.fish.x + 9, A.fish.y + 11 - bph * 11, [200, 255, 240], 140, 180);
  }
  // the TV in the dark window
  if (A.tv && vis(A.tv.x)) {
    const k = 0.55 + 0.45 * hash2(Math.floor(t * 7), 3);
    const c = [80 + 60 * k, 110 + 60 * k, 200 + 40 * k];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) put(A.tv.x + 6 + i, A.tv.y + 3 + j, c, 255, Math.floor(170 * k));
    for (let j = 0; j < 12; j++) for (let i = 0; i < 10; i++) if (i !== 5 && (i < 6 || j < 3 || j > 5)) put(A.tv.x + i, A.tv.y + j, [60, 80, 140], 40 * k, Math.floor(60 * k));
  }
  // a dying letter on the start sign: off for a beat now and then
  if (A.flick && vis(36)) {
    const n = hash2(Math.floor(t * 4), 17);
    if (n < 0.13 || (n < 0.2 && Math.floor(t * 30) % 2)) for (const [x, y] of A.flick.px) put(x, y, A.flick.c, 255, 20);
  }
  // red aviation beacons on the rooftop antennas
  for (const [bx, by] of A.beacons) if (vis(bx) && (t * 0.8 + bx * 0.01) % 1 < 0.35) put(bx, by, [255, 60, 60], 255, 255);
}
