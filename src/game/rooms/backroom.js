// Jade Tile mahjong hall, back room (H1). Built to match refs/locked/backroom/backroom.png: one green-shaded lamp
// pooling light on the mahjong table, a red shrine glow, the safe in a dark corner, a lookout's flashlight by the
// door, everything else near-black. Kit drops in through a ceiling vent on the right, cracks the safe (hold E,
// unseen), sets off the alarm, and gets out the back door on the far left.
import { TILE, W, H, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix } from '../../engine/painter.js';
import { parseTiles } from '../world.js';
import { crate, farLayer, midLayer } from './market.js';

const TW = 110, TH = 34, GROUND = 28;
const RW = TW * TILE, RH = TH * TILE, GY = GROUND * TILE; // floor surface y = 224
const CEIL = 16; // ceiling underside

const B = {
  wall: hex('#342e3a'), wallDark: hex('#1b1920'), panel: hex('#2e252c'), rail: hex('#3a2e30'),
  ceil: hex('#141218'), beam: hex('#1d1a20'), pipe: hex('#2c2a30'), floor: hex('#1e1c23'), floorSeam: hex('#141218'),
  wood: hex('#3c2a24'), woodDark: hex('#251a17'), woodLight: hex('#5a4030'),
  felt: hex('#1f5c3e'), feltDark: hex('#16402c'), ivory: hex('#d8cfb4'), tileMark: hex('#2e6a48'), tileRed: hex('#a03030'),
  chair: hex('#5a2226'), shadeGreen: hex('#1f4d38'), shadeLight: hex('#3c7a58'), bulb: hex('#ffe6a0'),
  shrine: hex('#3e1618'), shrineLight: hex('#6a2226'), paper: hex('#7a1e22'), gold: hex('#b08a3a'), candle: hex('#ff5a3a'),
  steel: hex('#3e4048'), steelLight: hex('#5a5c66'), steelDark: hex('#25262c'), door: hex('#33353c'),
  glass: hex('#141c26'), blind: hex('#3a3540'), coat: hex('#24202a'), red: hex('#c0242c'), redDark: hex('#4a1416'),
  tape: hex('#8a7a50'), parcel: hex('#5a5240'), led: hex('#50ff90'),
};

// Layout (px). Everything the hooks and the tests need lives here.
const SAFE = { x: 832, w: 32, top: GY - 32 }; // solid tiles 104-107, rows 24-27: Kit can climb it
const SAFE_ZONE = [812, 830];
const DOOR = { x: 20, w: 24, top: GY - 56 };
const LAMP = { x: 432, y: 112 };
const SHRINE = { x: 750, w: 44 };
const CRACK_TIME = 1.4, HUNT_TIME = 4, ENVELOPE = 200, ALARM_SEARCH = 6;
const BACK_DOOR_EXIT = { x0: 16, x1: 30, y0: GY - 24, y1: GY + 4, to: 'end' };

export function tileRows() {
  const g = [];
  for (let y = 0; y < TH; y++) g.push(new Array(TW).fill('.'));
  const rect = (ch, x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = ch; };
  rect('#', 0, GROUND, TW - 1, TH - 1);       // floor
  rect('#', 0, 0, TW - 1, 1);                 // ceiling
  rect('#', 0, 0, 1, GROUND - 1);             // west wall (back door is painted on it)
  rect('#', TW - 2, 0, TW - 1, GROUND - 1);   // east wall
  // stair up (left), rising toward the landing by the hall door
  rect('=', 23, 25, 25, 25);
  rect('=', 20, 22, 22, 22);
  rect('=', 17, 19, 19, 19);
  rect('#', 6, 17, 16, 17);                   // landing (solid boards: the lookout can't see Kit through them)
  // right corner: crate step, shelf, loft under the vent
  rect('#', 104, 24, 107, 27);                // the safe, in the corner (too tall for enforcers to hop)
  rect('=', 105, 21, 107, 21);                // wall shelf over the safe
  // loft under the vent: real floorboards (solid, so nobody sees Kit through them from below), with an open hatch
  // over the safe (one-way) so she can climb up from the shelf
  rect('#', 83, 18, 103, 18);
  rect('=', 104, 18, 107, 18);
  return g.map((r) => r.join(''));
}

// ---------- painters ----------
function backWall(L) {
  for (let y = CEIL; y < GY; y++) for (let x = 0; x < RW; x++) {
    const n = hash2(x, y);
    let c;
    if (y >= 172) {
      c = shade(B.panel, 0.8 + n * 0.22);
      if (x % 32 === 0) c = shade(B.panel, 0.55);
      if (y === 172 || y === 173) c = shade(B.rail, 1.1 + n * 0.1);
      if (y === 174) c = shade(B.panel, 0.5);
    } else {
      c = shade(B.wall, 0.8 + n * 0.22);
      if (x % 48 === 0 || x % 48 === 1) c = shade(B.wall, 0.62);
    }
    L.px(x, y, c);
  }
  // water stains and grime streaks running down from the ceiling
  const r = rng(41);
  for (let k = 0; k < 70; k++) {
    const sx = r.int(0, RW - 1), len = r.int(10, 120);
    for (let j = 0; j < len; j++) if (r() < 0.85) L.px(sx, CEIL + 8 + j, B.wallDark, 70 + Math.floor((1 - j / len) * 70));
  }
  // ceiling slab and beam with pipes
  for (let y = 0; y < CEIL; y++) for (let x = 0; x < RW; x++) L.px(x, y, shade(B.ceil, 0.85 + hash2(x, y) * 0.2));
  L.rect(0, CEIL, RW, 5, B.beam); L.rect(0, CEIL + 5, RW, 1, shade(B.beam, 0.6));
  L.rect(0, CEIL + 9, RW, 2, B.pipe); L.rect(0, CEIL + 9, RW, 1, shade(B.pipe, 1.3));
  L.rect(0, CEIL + 14, RW, 1, shade(B.pipe, 0.8));
  for (let x = 30; x < RW; x += 64) { L.rect(x, CEIL + 8, 2, 4, shade(B.pipe, 0.6)); L.rect(x + 20, CEIL + 13, 2, 3, shade(B.pipe, 0.6)); }
}

function floor(L) {
  for (let y = GY; y < RH; y++) for (let x = 0; x < RW; x++) {
    const n = hash2(x, y);
    let c = shade(B.floor, 0.85 + n * 0.25);
    if ((x + (Math.floor((y - GY) / 6) % 2) * 8) % 16 === 0) c = B.floorSeam;
    if (y === GY) c = shade(B.floor, 1.35);
    L.px(x, y, c);
  }
  L.wet(0, GY, RW, RH - GY, 130, GY);
}

function backDoor(L) {
  const { x, w, top } = DOOR;
  L.rect(x - 3, top - 3, w + 6, GY - top + 3, B.wallDark);
  L.noisy(x, top, w, GY - top, B.door, 0.18, 3);
  L.rect(x, top, w, 1, shade(B.door, 1.4));
  L.rect(x + w - 1, top, 1, GY - top, shade(B.door, 0.6));
  // wired glass slot
  L.rect(x + 6, top + 6, 12, 8, B.glass);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 12; i++) if (hash2(x + i, j) < 0.2) { L.px(x + 6 + i, top + 6 + j, hex('#22305a')); L.aux(x + 6 + i, top + 6 + j, 0, 34); } // night outside
  for (let k = 0; k < 12; k += 3) L.px(x + 6 + k, top + 9, shade(B.door, 0.8));
  // push bar + kick plate
  L.rect(x + 2, top + 28, w - 4, 2, B.steelLight); L.rect(x + 2, top + 30, 1, 2, B.steel); L.rect(x + w - 3, top + 30, 1, 2, B.steel);
  L.rect(x + 1, GY - 8, w - 2, 7, shade(B.steel, 0.8));
  // red tape across it (the hall keeps this door chained)
  L.rect(x - 2, top + 20, w + 4, 2, B.redDark);
  L.rect(x + w - 4, top + 18, 3, 6, B.steelLight);
  L.occlude(x - 3, top - 3, w + 6, GY - top + 3);
  // a tired green exit box over the door (the only way out, so it has to read in the dark)
  const sx = x + 2, sy = top - 14;
  L.rect(sx - 1, sy - 1, 22, 10, B.steelDark);
  L.rect(sx, sy, 20, 8, hex('#0c2a18'));
  const glyph = ['.##..#...#.###.###', '.#....#.#...#...#.', '.##....#....#...#.', '.#....#.#...#...#.', '.##..#...#.###..#.'];
  for (let j = 0; j < glyph.length; j++) for (let i = 0; i < glyph[j].length; i++) if (glyph[j][i] === '#') {
    L.px(sx + 1 + i, sy + 1 + j, hex('#5ae08a')); L.aux(sx + 1 + i, sy + 1 + j, 0, 200);
  }
  L.rect(sx + 9, sy + 8, 2, 6, B.steelDark); // conduit up to it
}

function stair(L) {
  // stringer from the floor up to the landing
  L.line(212, GY - 1, 136, 140, B.woodDark); L.line(213, GY - 1, 137, 140, B.woodDark); L.line(214, GY - 1, 138, 140, B.woodDark);
  for (const [x0, y] of [[184, 200], [160, 176], [136, 152]]) {
    L.rect(x0, y, 24, 3, B.woodLight); L.rect(x0, y + 3, 24, 1, B.woodDark);
    L.rect(x0 + 22, y + 4, 2, 20, shade(B.wood, 0.7)); // riser
    for (let k = 0; k < 24; k += 6) L.px(x0 + k, y, shade(B.woodLight, 1.2));
  }
  // handrail + posts
  L.line(206, 184, 134, 112, B.wood);
  for (const [x, y] of [[204, 200], [180, 176], [156, 152]]) L.rect(x, y - 16, 1, 16, B.wood);
  // landing slab, beam, posts and railing
  L.rect(48, 136, 88, 3, B.woodLight); L.rect(48, 139, 88, 3, B.woodDark);
  L.rect(132, 142, 3, GY - 142, shade(B.wood, 0.8));
  L.rect(48, 112, 88, 1, B.wood);
  for (let x = 52; x < 136; x += 12) L.rect(x, 113, 1, 23, shade(B.wood, 0.8));
  L.occlude(48, 136, 88, 6);
  // dark space under the stair
  for (let y = 142; y < GY; y++) for (let x = 136; x < 212; x++) if ((x - 136) < (GY - y) * 0.86) L.px(x, y, B.wallDark, 120);
  // hall door upstairs with warm light leaking under it
  L.rect(68, 92, 26, 44, B.woodDark);
  L.noisy(70, 94, 22, 42, B.wood, 0.2, 5);
  L.rect(70, 94, 22, 1, shade(B.wood, 1.3));
  L.rect(73, 98, 7, 14, shade(B.wood, 0.75)); L.rect(82, 98, 7, 14, shade(B.wood, 0.75));
  L.rect(73, 116, 7, 14, shade(B.wood, 0.75)); L.rect(82, 116, 7, 14, shade(B.wood, 0.75));
  L.rect(88, 114, 2, 2, B.gold);
  for (let x = 70; x < 92; x++) { L.px(x, 135, hex('#ffc070')); L.aux(x, 135, 0, 220); }
  // small jade plaque over the door
  L.rect(74, 84, 14, 5, B.feltDark); L.rect(75, 85, 12, 3, B.felt);
  for (const k of [0, 4, 8]) L.px(77 + k, 86, B.gold);
}

function contraband(L, F) {
  crate(L, 220, GY - 16, 26, 16);
  crate(L, 248, GY - 12, 22, 12);
  crate(L, 224, GY - 28, 18, 12);
  // taped parcels on the crates
  for (const [x, y] of [[250, GY - 18], [258, GY - 18], [226, GY - 34], [234, GY - 34]]) {
    L.rect(x, y, 7, 6, B.parcel); L.rect(x, y + 2, 7, 1, B.tape); L.rect(x + 3, y, 1, 6, B.tape);
  }
  // front crate stack Kit hides behind
  crate(F, 238, GY - 30, 26, 18); crate(F, 236, GY - 12, 30, 12);
  F.rect(242, GY - 34, 8, 4, B.parcel); F.rect(242, GY - 33, 8, 1, B.tape);
}

function shelving(L, x0, x1, top) {
  L.rect(x0, top, 2, GY - top, B.steelDark); L.rect(x1 - 2, top, 2, GY - top, B.steelDark);
  const r = rng(x0);
  for (let y = top + 6; y < GY - 4; y += 22) {
    L.rect(x0, y, x1 - x0, 2, B.steel); L.rect(x0, y, x1 - x0, 1, B.steelLight);
    let x = x0 + 3;
    while (x < x1 - 8) {
      const bw = r.int(5, 11), bh = r.int(5, 14);
      const kind = r();
      if (kind < 0.55) { crate(L, x, y - bh, bw, bh); }
      else if (kind < 0.8) { for (let k = 0; k < bw; k += 3) { L.rect(x + k, y - 7, 2, 7, hex('#2a3a34')); L.px(x + k, y - 8, hex('#2a3a34')); L.px(x + k, y - 6, hex('#5a7a6a')); } }
      else { L.rect(x, y - 6, bw, 6, B.parcel); L.rect(x, y - 4, bw, 1, B.tape); }
      x += bw + r.int(1, 4);
    }
  }
}

function windowBlinds(L, x, y, w, h) {
  L.rect(x - 4, y - 4, w + 8, h + 8, B.wallDark);
  L.rect(x - 3, y - 3, w + 6, 1, shade(B.wall, 1.2));
  const blindsTo = Math.floor(w * 0.56);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const X = x + i, Y = y + j;
    const mull = i === blindsTo || i === blindsTo + 1 || (i > blindsTo && (i - blindsTo) % 38 === 0) || j === 36;
    if (mull) { L.px(X, Y, shade(B.wallDark, 0.9)); continue; }
    if (i < blindsTo && (j % 4 !== 3 || j < 6)) {
      L.px(X, Y, shade(B.blind, (j % 4 === 0 ? 1.15 : 0.9) * (0.85 + hash2(X, Y) * 0.2)));
    } else {
      L.set(X, Y, B.glass, 38 + Math.floor(hash2(X, Y) * 12)); // glass: the city shows through
    }
  }
  // blinds cord + bottom rail
  L.rect(x + 6, y, 1, h - 4, shade(B.blind, 0.7));
  L.rect(x, y + h - 3, blindsTo, 2, shade(B.blind, 1.2));
  // sill
  L.rect(x - 6, y + h + 4, w + 12, 2, shade(B.wall, 1.15)); L.rect(x - 6, y + h + 6, w + 12, 1, B.wallDark);
}

function lamp(L) {
  const { x, y } = LAMP;
  L.line(x, CEIL + 6, x, y - 12, hex('#0e0e12'));
  L.rect(x - 2, y - 13, 5, 2, B.steelDark);
  for (let j = 0; j < 10; j++) {
    const half = 4 + Math.round(j * 1.2);
    for (let i = -half; i <= half; i++) L.px(x + i, y - 11 + j, shade(i < -half + 2 ? B.shadeLight : B.shadeGreen, 0.85 + (j === 0 ? 0.3 : 0) + hash2(x + i, j) * 0.15));
  }
  L.rect(x - 16, y - 1, 33, 1, shade(B.shadeLight, 1.25)); // rim
  for (let i = -9; i <= 9; i++) { L.px(x + i, y, B.bulb); L.aux(x + i, y, 0, 255); }
  L.rect(x - 2, y - 2, 5, 2, B.bulb); L.emit(x - 2, y - 2, 5, 2, 255);
}

function chair(L, x, facing) {
  const c = B.chair;
  L.rect(x, GY - 11, 9, 2, shade(c, 1.3)); L.rect(x, GY - 9, 9, 1, shade(c, 0.7));
  L.rect(x, GY - 8, 1, 8, c); L.rect(x + 8, GY - 8, 1, 8, c);
  const bx = facing > 0 ? x : x + 8;
  L.rect(bx, GY - 28, 1, 18, shade(c, 1.1));
  L.rect(facing > 0 ? x : x + 6, GY - 27, 3, 1, c); L.rect(facing > 0 ? x : x + 6, GY - 21, 3, 1, c);
}
function chairFront(F, x) {
  // chair seen from behind, in the foreground
  const c = shade(B.chair, 0.9);
  F.rect(x, GY - 30, 1, 30, c); F.rect(x + 13, GY - 30, 1, 30, c);
  F.rect(x, GY - 30, 14, 2, shade(c, 1.25)); F.rect(x, GY - 22, 14, 1, c); F.rect(x, GY - 13, 14, 2, shade(c, 1.1));
  F.rect(x + 3, GY - 8, 1, 8, shade(c, 0.7)); F.rect(x + 10, GY - 8, 1, 8, shade(c, 0.7));
}

function mahjongTable(L, x0, x1, chips) {
  const top = GY - 22;
  L.rect(x0 + 3, top + 4, 3, GY - top - 4, B.woodDark); L.rect(x1 - 6, top + 4, 3, GY - top - 4, B.woodDark);
  L.rect((x0 + x1) / 2 - 1, top + 4, 3, GY - top - 4, shade(B.woodDark, 0.8));
  L.rect(x0, top + 2, x1 - x0, 3, B.wood); L.rect(x0, top + 4, x1 - x0, 1, B.woodDark);
  L.rect(x0 - 2, top, x1 - x0 + 4, 2, B.felt); L.rect(x0 - 2, top, x1 - x0 + 4, 1, shade(B.felt, 1.3));
  // a wall of tiles standing on the felt, faces toward us
  const mid = Math.floor((x0 + x1) / 2);
  for (let k = mid - 18; k < mid + 18; k += 4) {
    L.rect(k, top - 4, 3, 4, B.ivory); L.px(k + 1, top - 3, (k / 4) % 3 === 0 ? B.tileRed : B.tileMark);
    L.rect(k, top - 1, 3, 1, shade(B.ivory, 0.7));
  }
  if (chips) {
    for (const [cx, n] of [[x0 + 6, 3], [x1 - 12, 4]]) for (let k = 0; k < n; k++) { L.rect(cx, top - 2 - k * 2, 6, 2, k % 2 ? B.ivory : shade(B.gold, 0.9)); }
    L.rect(x0 + 15, top - 3, 3, 3, shade(B.ivory, 0.8)); L.rect(x1 - 20, top - 3, 3, 3, shade(B.ivory, 0.8)); // teacups
    L.rect(mid + 22, top - 1, 5, 1, B.steelDark); L.px(mid + 24, top - 2, hex('#ff7020')); L.aux(mid + 24, top - 2, 0, 200); // ashtray
  }
}

// A player at the far side of the table, facing us: scenery, not a guard (he only watches his tiles).
function seatedPlayer(L, x) {
  const top = GY - 22;
  const suit = hex('#1e1e26'), suitL = hex('#2c2c36'), skin = hex('#9a6a52'), hair = hex('#0e0e12');
  for (let y = top - 14; y < top; y++) for (let i = -7; i <= 7; i++) {
    if (y < top - 11 && Math.abs(i) > 5) continue;
    L.px(x + i, y, i < -3 ? suit : suitL);
  }
  for (let y = top - 14; y < top - 9; y++) L.px(x, y, hex('#8a7a84'));
  for (let y = top - 22; y < top - 14; y++) for (let i = -3; i <= 3; i++) L.px(x + i, y, y < top - 20 ? hair : skin);
  for (let i = -3; i <= 3; i++) L.px(x + i, top - 19, hex('#08080a'));
  L.px(x - 4, top - 20, hair); L.px(x + 4, top - 20, hair);
  L.px(x - 6, top - 1, skin); L.px(x - 5, top - 1, skin); L.px(x + 5, top - 1, skin); L.px(x + 6, top - 1, skin);
  L.px(x + 2, top - 16, hex('#8a7a84')); L.px(x + 3, top - 16, hex('#ff7020')); L.aux(x + 3, top - 16, 0, 255);
}

function shrine(L) {
  const { x, w } = SHRINE;
  // altar cabinet
  L.noisy(x, GY - 32, w, 32, B.shrine, 0.15, 9);
  L.rect(x - 2, GY - 34, w + 4, 2, B.shrineLight); L.rect(x, GY - 32, w, 1, shade(B.shrine, 0.6));
  L.rect(x + 4, GY - 26, w - 8, 20, shade(B.shrine, 0.75)); L.rect(x + w / 2, GY - 26, 1, 20, shade(B.shrine, 0.5));
  L.px(x + w / 2 - 2, GY - 16, B.gold); L.px(x + w / 2 + 2, GY - 16, B.gold);
  // shrine house on the wall
  const hx = x + 8, hy = GY - 68;
  L.rect(hx - 4, hy - 4, 36, 4, B.shrineLight); L.rect(hx - 6, hy - 2, 2, 2, B.shrineLight); L.rect(hx + 32, hy - 2, 2, 2, B.shrineLight);
  L.noisy(hx, hy, 28, 34, B.shrine, 0.15, 10);
  L.rect(hx + 4, hy + 4, 20, 26, hex('#160808'));
  // figure in the niche
  for (let j = 0; j < 7; j++) for (let i = -3; i <= 3; i++) if (i * i + (j - 3) * (j - 3) <= 10) L.px(hx + 14 + i, hy + 8 + j, shade(B.gold, 0.6));
  L.rect(hx + 9, hy + 15, 11, 13, shade(B.gold, 0.5)); L.rect(hx + 11, hy + 17, 7, 3, shade(B.gold, 0.7));
  L.rect(hx + 7, hy + 28, 15, 2, shade(B.gold, 0.6));
  // couplet strips with glyphs
  for (const sx of [x - 1, x + w - 4]) {
    L.rect(sx, hy - 2, 5, 36, B.paper);
    for (let k = 0; k < 5; k++) { L.px(sx + 2, hy + 2 + k * 6, B.gold); L.px(sx + 1, hy + 3 + k * 6, B.gold); L.px(sx + 3, hy + 4 + k * 6, B.gold); }
  }
  // candles on the cabinet, incense pot, oranges
  for (const cx of [x + 6, x + w - 8]) {
    L.rect(cx, GY - 41, 2, 7, hex('#b02028'));
    L.px(cx, GY - 42, B.candle); L.px(cx + 1, GY - 42, B.candle); L.px(cx, GY - 43, hex('#ffd070'));
    L.aux(cx, GY - 42, 0, 255); L.aux(cx + 1, GY - 42, 0, 255); L.aux(cx, GY - 43, 0, 255);
  }
  L.rect(x + 18, GY - 39, 9, 5, shade(B.gold, 0.55)); L.rect(x + 17, GY - 39, 11, 1, shade(B.gold, 0.8));
  for (const [ix, h] of [[20, 9], [22, 11], [24, 8]]) {
    L.line(x + ix, GY - 40, x + ix + (ix - 22) / 2, GY - 40 - h, hex('#6a4a2a'));
    const tx = x + ix + Math.round((ix - 22) / 2), ty = GY - 40 - h;
    L.px(tx, ty, hex('#ff6030')); L.aux(tx, ty, 0, 255);
  }
  for (const ox of [x + 30, x + 33, x + 31]) L.rect(ox, GY - 37 - (ox === x + 31 ? 2 : 0), 2, 2, hex('#c0601a'));
  // red lamp glow inside the house (emissive rim)
  for (let i = 0; i < 20; i++) { L.aux(hx + 4 + i, hy + 4, 0, 120); }
}

function loftAndCorner(L) {
  // loft slab under the vent and its post
  const x0 = 664, x1 = RW - 16;
  L.rect(x0, 144, x1 - x0, 3, B.woodLight); L.rect(x0, 147, x1 - x0, 3, B.woodDark);
  for (let x = x0; x < x1; x += 16) L.px(x, 145, B.woodDark);
  L.rect(x0, 150, 3, GY - 150, shade(B.wood, 0.8));
  L.occlude(x0, 144, x1 - x0, 6);
  // goods on the loft
  crate(L, 690, 128, 22, 16); crate(L, 714, 132, 16, 12); crate(L, 846, 126, 14, 18);
  for (const [px, py] of [[694, 122], [702, 122]]) { L.rect(px, py, 7, 6, B.parcel); L.rect(px, py + 2, 7, 1, B.tape); }
  // wall shelf over the safe (one-way tiles 105-107, row 21)
  L.rect(840, 168, 24, 2, B.steelLight); L.rect(840, 170, 24, 1, B.steelDark);
  L.line(842, 171, 848, 177, B.steelDark);
  for (let k = 0; k < 3; k++) { L.rect(845 + k * 6, 161, 3, 7, hex('#2a3a34')); L.px(846 + k * 6, 160, hex('#2a3a34')); L.px(845 + k * 6, 163, hex('#5a7a6a')); }
}

function ceilingVent(L) {
  const x = 800, w = 32;
  L.rect(x - 2, 0, w + 4, CEIL + 2, hex('#0a0a0e'));
  for (let i = 0; i < w; i++) for (let j = 2; j < CEIL; j++) {
    const slat = j % 3 === 0;
    if (!slat && hash2(x + i, j) < 0.5) { L.px(x + i, j, hex('#26306a')); L.aux(x + i, j, 0, 30); } // night sky through the duct
  }
  // grille hanging open on one hinge
  for (let k = 0; k < 18; k++) { L.px(x + w + 1, CEIL + k, B.steelLight); if (k % 3 === 0) L.rect(x + w - 3, CEIL + k, 4, 1, B.steel); }
  L.rect(x - 2, CEIL, w + 4, 1, B.steel);
}

function safe(L) {
  const { x, w, top } = SAFE;
  const h = GY - top;
  L.noisy(x, top, w, h - 2, B.steel, 0.12, 11);
  L.rect(x, top, w, 1, B.steelLight); L.rect(x, top, 1, h - 2, shade(B.steelLight, 0.9));
  L.rect(x + w - 1, top, 1, h - 2, B.steelDark); L.rect(x, GY - 3, w, 1, B.steelDark);
  // door panel
  L.rect(x + 3, top + 3, w - 7, h - 9, shade(B.steel, 1.08)); L.rect(x + 3, top + 3, w - 7, 1, shade(B.steelLight, 1.1));
  L.rect(x + w - 4, top + 3, 1, h - 9, B.steelDark);
  // dial
  const dx = x + 17, dy = top + 15;
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
    const d = i * i + j * j;
    if (d <= 16) L.px(dx + i, dy + j, d > 9 ? B.steelDark : shade(B.steelLight, 1.1 - d * 0.03));
  }
  L.px(dx, dy - 3, hex('#d0d0c8')); L.px(dx, dy, B.steelDark);
  // handle, hinges, plate, feet
  L.rect(x + 7, top + 13, 2, 7, B.steelLight); L.rect(x + 6, top + 19, 4, 1, B.steelLight);
  L.rect(x + w - 6, top + 6, 2, 4, B.steelDark); L.rect(x + w - 6, top + h - 14, 2, 4, B.steelDark);
  L.rect(x + 11, top + 27, 9, 3, shade(B.gold, 0.6));
  L.rect(x + 1, GY - 2, 4, 2, B.steelDark); L.rect(x + w - 5, GY - 2, 4, 2, B.steelDark);
}

function sideStuff(L, F) {
  // side table, dim, at the edge of the lamp pool
  mahjongTable(L, 532, 584, false);
  L.rect(548, GY - 25, 6, 3, shade(B.ivory, 0.6)); L.rect(554, GY - 24, 2, 1, shade(B.ivory, 0.6)); // teapot
  for (let k = 0; k < 5; k++) L.rect(562 + k * 2, GY - 23, 2, 1, B.ivory);
  chair(L, 520, 1); chair(L, 588, -1);
  // electrical panel + conduit + alarm bells
  L.rect(607, CEIL + 6, 2, 110, B.pipe);
  L.rect(600, 116, 18, 24, B.steelDark); L.rect(601, 117, 16, 22, B.steel); L.rect(601, 117, 16, 1, B.steelLight);
  L.px(613, 120, B.led); L.aux(613, 120, 0, 255);
  for (const bx of [604, 152]) {
    L.rect(bx - 4, CEIL + 4, 9, 2, B.steelDark);
    for (let j = 0; j < 4; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j * 2 <= 12) L.px(bx + i, CEIL + 6 + j, B.redDark);
  }
  // wall calendar with a red page
  L.rect(492, 132, 12, 16, shade(B.ivory, 0.45)); L.rect(492, 132, 12, 4, shade(B.red, 0.55));
  // coat rack (hide spot) in the foreground
  F.rect(650, GY - 58, 2, 58, B.woodDark); F.rect(644, GY - 2, 14, 2, B.woodDark);
  F.rect(646, GY - 58, 10, 1, B.woodDark);
  for (let y = GY - 56; y < GY - 10; y++) {
    const half = 4 + Math.floor((y - (GY - 56)) / 7);
    for (let i = -half; i <= half; i++) F.px(651 + i, y, shade(B.coat, (i < -half + 2 ? 0.75 : 1) * (0.9 + hash2(651 + i, y) * 0.15)));
  }
  F.rect(646, GY - 62, 11, 3, B.coat); F.rect(648, GY - 65, 7, 3, B.coat); // hat
}

// ---------- the room ----------
export function buildBackroom() {
  const rows = tileRows();
  const { tiles } = parseTiles(rows);
  const play = createLayer(RW, RH), front = createLayer(RW, RH);
  const midP = 0.6, farP = 0.25;
  const far = farLayer(Math.ceil(W + (RW - W) * farP) + 2, H + (RH - H) + 4);
  const mid = midLayer(Math.ceil(W + (RW - W) * midP) + 2, H + (RH - H) + 4);

  backWall(play);
  windowBlinds(play, 348, 44, 172, 76);
  backDoor(play);
  stair(play);
  contraband(play, front);
  shelving(play, 290, 334, 118);
  lamp(play);
  seatedPlayer(play, 442);
  mahjongTable(play, 392, 472, true);
  chair(play, 378, 1); chair(play, 478, -1);
  chairFront(front, 425);
  sideStuff(play, front);
  shrine(play);
  loftAndCorner(play);
  ceilingVent(play);
  safe(play);
  floor(play);
  // walls are thick and dark
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) {
    if (tiles[ty * TW + tx] !== 1) continue;
    const x = tx * TILE, y = ty * TILE;
    if (ty < GROUND && ty > 1 && (tx < 2 || tx >= TW - 2)) play.noisy(x, y, TILE, TILE, B.wallDark, 0.15, 7);
    if (x >= SAFE.x && y >= SAFE.top) continue; // the safe is a prop: light falls on it
    play.occlude(x, y, TILE, TILE);
  }

  const checkpoints = [{ x: 802, y: GY }]; // the shrine, next to the safe
  const room = {
    id: 'backroom', name: 'Jade Tile, back room', indoor: true,
    tw: TW, th: TH, tiles, w: RW, h: RH,
    far, mid, play, front, farP, midP,
    ambient: [0.17, 0.152, 0.22], sky: [0.02, 0.018, 0.034],
    lights: [
      { id: 'lamp', x: LAMP.x, y: LAMP.y + 1, radius: 175, r: 1.6, g: 1.62, b: 0.8, haze: 0.62, cone: 0.58, dirX: 0, dirY: 1 },
      { id: 'window', x: 470, y: 70, radius: 120, r: 0.22, g: 0.22, b: 0.5, haze: 0.15, shadow: false }, // city glow through the glass
      { id: 'lampShade', x: LAMP.x, y: LAMP.y - 4, radius: 34, r: 0.35, g: 0.6, b: 0.4, haze: 0.3, shadow: false },
      { id: 'shrine', x: SHRINE.x + 22, y: GY - 46, radius: 112, r: 0.85, g: 0.16, b: 0.26, haze: 0.6, flicker: 0.05 },
      { id: 'hallDoor', x: 81, y: 134, radius: 135, r: 0.8, g: 0.5, b: 0.25, haze: 0.3, cone: 0.1, dirX: 0.6, dirY: 0.8 },
      { id: 'exitSign', x: DOOR.x + 12, y: DOOR.top - 8, radius: 40, r: 0.05, g: 0.24, b: 0.13, haze: 0.45, shadow: false },
      { id: 'vent', x: 816, y: 18, radius: 56, r: 0.08, g: 0.1, b: 0.28, haze: 0.5, cone: 0.3, dirX: 0, dirY: 1 },
    ],
    hides: [{ x0: 236, x1: 266 }, { x0: 641, x1: 661 }],
    puddles: [],
    start: { x: 816, y: 32 },
    entries: { vent: { x: 816, y: 32 } },
    checkpoints,
    enemies: [
      { kind: 'enforcer', x: 404, y: GY, patrol: null, face: 1, turnEvery: 3.2, loot: 50, umbrella: false },
      { kind: 'enforcer', x: 520, y: GY, patrol: [488, 790], face: 1, loot: 40, umbrella: false },
      { kind: 'lookout', x: 70, y: GY, patrol: [56, 196], face: 1, loot: 30 },
    ],
    pickups: [],
    exits: [],
    splashLines: [[352, 516, 117]], // rain on the outside ledge, seen through the glass
    drips: [[806, 826, CEIL, 144]], // the vent leaks
  };
  room.hooks = makeHooks(room, checkpoints[0]);
  return room;
}

// ---------- the safe, the alarm, the ending ----------
function makeHooks(room, safeCp) {
  const S = { progress: 0, taken: false, alarm: false, alarmT: 0, lost: false, pendingReset: false, lockT: 0, endT: 0, seenAtSafe: false };
  const inZone = (p) => p.x >= SAFE_ZONE[0] && p.x <= SAFE_ZONE[1] && p.y > GY - 6 && p.grounded;

  function reset() {
    S.progress = 0; S.taken = false; S.alarm = false; S.alarmT = 0; S.lost = false;
    room.exits = [];
  }

  function crack(api) {
    const g = api.game, p = api.player;
    api.setCheckpoint(safeCp); // if Kit is caught now, the envelope goes back and so does the $200
    S.taken = true; S.alarm = true; S.alarmT = 0; S.lost = false; S.progress = 0;
    g.coins += ENVELOPE;
    g.popups.push({ x: SAFE.x + SAFE.w / 2, y: SAFE.top - 8, s: '+$' + ENVELOPE, t: 1.8 });
    api.audio.coin();
    api.audio.alert();
    for (const e of g.enemies) {
      e.state = 'chase'; e.sus = 1; e.lostT = 0; e.timer = 0; e.lastSeen = { x: p.x, y: p.y }; e.alarmSearch = false;
    }
    room.exits = [BACK_DOOR_EXIT];
    api.say('ALARM! GET UP HIGH', 3);
  }

  return {
    state: S, safeZone: SAFE_ZONE, door: BACK_DOOR_EXIT,
    init(api) { api.say('THE JADE TILE. THE SAFE IS IN HERE.', 3); },
    update(api, dt, events) {
      const g = api.game, p = api.player;
      if (g.ended) {
        // Kit is out the door: keep her out of reach and the room quiet behind the card
        S.endT += dt;
        p.caught = true; p.x = -40; p.vx = 0;
        for (let i = events.length - 1; i >= 0; i--) if (events[i].type === 'caught') events.splice(i, 1);
        g.msgT = 0;
        if (S.endT > 0.8 && (api.input.pressed.has('KeyR') || api.input.held.has('KeyR'))) location.assign(location.pathname);
        return;
      }
      // caught: the next play frame after the respawn puts the envelope back and resets the alarm
      if (S.pendingReset && !p.caught) { S.pendingReset = false; reset(); }
      if (events.some((e) => e.type === 'caught')) S.pendingReset = true;

      if (S.alarm) {
        S.alarmT += dt;
        // the alarm tells everyone where Kit is for a few seconds; after that they have to see her
        if (S.alarmT < HUNT_TIME) for (const e of g.enemies) if (e.state === 'chase') { e.lastSeen = { x: p.x, y: p.y }; e.lostT = 0; }
        // once they lose her they comb the safe corner for a while before going home: that is the window to run
        for (const e of g.enemies) if (e.state === 'search' && !e.alarmSearch) { e.alarmSearch = true; e.timer = ALARM_SEARCH; }
        if (!S.lost && S.alarmT > HUNT_TIME && !g.enemies.some((e) => e.state === 'chase')) {
          S.lost = true; api.say('THEY LOST YOU. OUT THE BACK DOOR!', 3);
        }
      }

      // the safe
      const seen = g.enemies.some((e) => e.seeing || e.state === 'chase');
      S.seenAtSafe = false;
      if (!S.taken && inZone(p)) {
        if (api.input.interact()) {
          if (seen) { S.progress = 0; S.seenAtSafe = true; }
          else { S.progress += dt; if (S.progress >= CRACK_TIME) crack(api); }
        } else S.progress = Math.max(0, S.progress - dt * 1.5);
      } else S.progress = Math.max(0, S.progress - dt * 3);

      // the back door is chained until the safe is open
      S.lockT -= dt;
      if (!S.taken && p.x <= BACK_DOOR_EXIT.x1 + 2 && p.y > GY - 24 && S.lockT <= 0) { api.say('LOCKED', 1.2); S.lockT = 1.6; }
    },
    lights(api) {
      if (!S.alarm || api.game.ended) return [];
      const t = api.game.time;
      const k = 0.15 + 0.85 * Math.max(0, Math.sin(t * 7));
      return [
        { x: 604, y: CEIL + 8, radius: 330, r: 2.4 * k, g: 0.12 * k, b: 0.16 * k, haze: 0.8, flash: true, shadow: false },
        { x: 152, y: CEIL + 8, radius: 260, r: 2.1 * k, g: 0.1 * k, b: 0.14 * k, haze: 0.7, flash: true, shadow: false },
      ];
    },
    drawDyn(api, dyn, cam) {
      const t = api.game.time;
      for (const e of api.game.enemies) indoorEnforcer(dyn, e, cam, api.player);
      // smoke: incense from the shrine and cigarettes at the table, drifting up into the lamp
      const plume = (x0, y0, n, hgt, seed, a0) => {
        for (let i = 0; i < n; i++) {
          const ph = (t * 0.12 + i / n + seed * 0.37) % 1;
          const x = x0 + Math.sin(ph * 7 + seed + t * 0.6) * (2 + ph * 9), y = y0 - ph * hgt;
          const a = Math.floor((1 - ph) * a0 * Math.min(1, ph * 6));
          dyn.px(x - cam.x, y - cam.y, [150, 150, 160], a);
          if (ph > 0.3) dyn.px(x - cam.x + 1, y - cam.y, [150, 150, 160], a * 0.6);
        }
      };
      plume(SHRINE.x + 22, GY - 52, 22, 70, 1, 70);
      plume(445, GY - 40, 14, 50, 3, 55); // the seated player's cigarette
      for (const e of api.game.enemies) if (e.kind === 'enforcer' && e.state !== 'chase') plume(e.x + e.facing * 5, e.y - 36, 14, 46, e.x0 * 0.01, 55);
      // haze drifting in the lamp cone
      for (let i = 0; i < 40; i++) {
        const ph = (t * 0.03 + i * 0.618) % 1;
        const x = LAMP.x - 60 + ((i * 37) % 120) + Math.sin(t * 0.4 + i) * 6, y = LAMP.y + 8 + ph * 70;
        dyn.px(x - cam.x, y - cam.y, [140, 150, 140], 22);
      }
      // the safe: door swung open after it is cracked
      if (S.taken) {
        const sx = SAFE.x - cam.x, sy = SAFE.top - cam.y;
        dyn.rect(sx + 3, sy + 3, SAFE.w - 7, GY - SAFE.top - 9, [10, 9, 12]);
        dyn.rect(sx - 6, sy + 2, 4, GY - SAFE.top - 6, B.steelLight);
        dyn.rect(sx - 6, sy + 2, 1, GY - SAFE.top - 6, B.steelDark);
      }
      // alarm bells glow while ringing
      if (S.alarm && !api.game.ended) {
        const on = Math.sin(t * 7) > 0.2;
        for (const bx of [604, 152]) for (let j = 0; j < 4; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j * 2 <= 12) {
          dyn.px(bx + i - cam.x, CEIL + 6 + j - cam.y, on ? [255, 60, 60] : [90, 20, 24]);
          if (on) dyn.aux(bx + i - cam.x, CEIL + 6 + j - cam.y, 0, 255);
        }
      }
    },
    drawHud(api, hud) {
      const g = api.game, p = api.player, { drawText, textWidth } = api;
      if (g.ended) { endingCard(api, hud, S.endT); return; }
      const cam = g.cam;
      if (!S.taken && inZone(p)) {
        const sx = Math.round(p.x - cam.x), sy = Math.round(p.y - 28 - cam.y);
        const s = S.seenAtSafe ? 'NOT WHILE SEEN' : 'HOLD E';
        drawText(hud, s, sx - Math.floor(textWidth(s) / 2), sy, S.seenAtSafe ? [255, 90, 90] : [235, 230, 225]);
        const w = Math.round(Math.min(1, S.progress / CRACK_TIME) * 21);
        for (let i = 0; i < 21; i++) hud.px(sx - 10 + i, sy + 7, i < w ? [255, 210, 90] : [60, 60, 70]);
        for (let i = 0; i < 21; i++) hud.px(sx - 10 + i, sy + 8, i < w ? [170, 130, 50] : [40, 40, 48]);
      }
      if (S.alarm && Math.floor(g.time * 3) % 2 === 0) {
        const s = 'ALARM';
        drawText(hud, s, Math.floor((W - textWidth(s)) / 2), 8, [255, 70, 80]);
      }
      if (S.alarm && S.lost) {
        // which way out: an arrow on the left edge
        const s = '< BACK DOOR';
        if (DOOR.x - cam.x < 0) drawText(hud, s, 8, 128, [255, 120, 120], 200);
      }
    },
  };
}

// Enforcers carry umbrellas out in the rain (enemies.js). Indoors they put them down: wipe the canopy and pole from
// the dynamic layer after they are drawn and paint a hanging arm instead. Kit's pixels are left alone.
const EC = { suit: hex('#1e1e26'), suitLight: hex('#2c2c36'), skin: hex('#9a6a52') };
function indoorEnforcer(dyn, e, cam, p) {
  if (e.kind !== 'enforcer' || e.state === 'chase') return;
  const sx = Math.round(e.x - cam.x), sy = Math.round(e.y - cam.y), f = e.facing;
  const kx = Math.round(p.x - cam.x), ky = Math.round(p.y - cam.y);
  const clear = (x, y) => {
    if (Math.abs(x - kx) <= 8 && y >= ky - 20 && y <= ky + 1) return;
    dyn.set(x, y, [0, 0, 0], 0); dyn.aux(x, y, 0, 0);
  };
  for (let dy = -56; dy <= -41; dy++) for (let dx = -17; dx <= 13; dx++) clear(sx + dx * f, sy + dy);
  for (let dy = -40; dy <= -33; dy++) clear(sx - 4 * f, sy + dy);
  for (let dy = -32; dy <= -24; dy++) dyn.px(sx - 4 * f, sy + dy, -4 * f < -3 ? EC.suit : EC.suitLight);
  for (let dy = -30; dy <= -19; dy++) dyn.px(sx - 6 * f, sy + dy, shade(EC.suit, 0.8));
  dyn.px(sx - 6 * f, sy - 18, EC.skin);
}

function bigText(api, L, s, x, y, k, c, a = 255) {
  const tmp = createLayer(api.textWidth(s) + 1, 6);
  api.drawText(tmp, s, 0, 0, c);
  for (let j = 0; j < 6; j++) for (let i = 0; i < tmp.w; i++) if (tmp.albedo[(j * tmp.w + i) * 4 + 3]) L.rect(x + i * k, y + j * k, k, k, c, a);
}

function endingCard(api, hud, t) {
  const { drawText, textWidth } = api;
  const a = Math.min(255, Math.floor(t * 420));
  // dark card over the room, with a red envelope
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = 0.5 + 0.5 * Math.min(1, Math.hypot(x - W / 2, (y - H / 2) * 1.6) / 260);
    hud.px(x, y, mix([16, 12, 20], [5, 4, 8], v), a);
  }
  if (t < 0.25) return;
  const ta = Math.min(255, Math.floor((t - 0.25) * 500));
  const center = (s, y, c, al = ta) => drawText(hud, s, Math.floor((W - textWidth(s)) / 2), y, c, al);
  const title = 'SMALL CHANGE';
  bigText(api, hud, title, Math.floor((W - textWidth(title) * 3) / 2), 58, 3, [255, 150, 225], ta);
  center('KIT GOT AWAY.', 92, [200, 195, 210]);
  // red envelope with a gold seal
  const ex = W / 2 - 9, ey = 110;
  hud.rect(ex, ey, 18, 24, [190, 30, 40], ta); hud.rect(ex, ey, 18, 2, [230, 70, 70], ta);
  hud.rect(ex + 1, ey + 22, 17, 2, [120, 16, 24], ta);
  for (let j = 0; j < 5; j++) for (let i = -2; i <= 2; i++) if (i * i + (j - 2) * (j - 2) <= 5) hud.px(ex + 9 + i, ey + 9 + j, [230, 180, 70], ta);
  const loot = 'LOOT: $' + api.game.coins;
  bigText(api, hud, loot, Math.floor((W - textWidth(loot) * 2) / 2), 146, 2, [255, 210, 90], ta);
  center('THANKS FOR PLAYING', 178, [235, 230, 225]);
  if (t > 1.2 && Math.floor(t * 1.6) % 2 === 0) center('PRESS R TO PLAY AGAIN', 212, [140, 135, 150], 255);
}
