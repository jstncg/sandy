// Jade Tile mahjong hall, back room (H1). Built to match refs/locked/backroom/backroom.png: one green-shaded lamp
// pooling light on the mahjong table, a red shrine glow, the safe in a dark corner, a lookout's flashlight by the
// door, everything else near-black. Kit drops in through a ceiling vent on the right, cracks the safe (hold E,
// unseen), sets off the alarm, and gets out the back door on the far left.
import { TILE, W, H, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix } from '../../engine/painter.js';
import { parseTiles } from '../world.js';
import { crate, farLayer, midLayer, acUnit } from './market.js';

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
const TV = { x: 546, y: 84 }, FAN = { x: 712, y: 60 };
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

// ---------- detail pass (Dec 2, round 2) ----------
// Invented Hanzi-like characters, drawn as real strokes. 7x7 for signs and scrolls, 5x5 for labels and notices.
const HZ7 = [
  ['...#...', '.#.#.#.', '#######', '..#.#..', '.#####.', '..#.#..', '.#####.'],
  ['#######', '#..#..#', '#######', '#..#..#', '#######', '...#...', '.##.##.'],
  ['.#...#.', '#######', '.#...#.', '.#####.', '.#...#.', '.#####.', '#.....#'],
  ['...#...', '#######', '...#...', '.#####.', '.#.#.#.', '.#####.', '...#...'],
  ['.#.####', '##.#..#', '.#.####', '.#..#..', '##.####', '.#..#..', '.#.#.##'],
  ['#######', '...#...', '.#####.', '...#...', '#######', '.#...#.', '#.....#'],
  ['.##.##.', '#######', '..#.#..', '#######', '..#.#..', '.#..#..', '#...##.'],
  ['...#...', '..#.#..', '.#...#.', '#######', '...#...', '.#.#.#.', '#..#..#'],
];
const HZ5 = [
  ['#####', '#.#.#', '#####', '..#..', '#####'],
  ['.#.#.', '#####', '.#.#.', '#.#.#', '.###.'],
  ['#.###', '#.#.#', '#.###', '#..#.', '#.###'],
  ['..#..', '#####', '.#.#.', '#...#', '#####'],
  ['#####', '..#..', '#.#.#', '..#..', '.#.#.'],
  ['.###.', '..#..', '#####', '.#.#.', '##.##'],
];
function glyph(L, set, i, x, y, c, emit = 0, a = 255, k = 1) {
  const g = set[((i % set.length) + set.length) % set.length];
  for (let j = 0; j < g.length; j++) for (let q = 0; q < g[j].length; q++) if (g[j][q] === '#') {
    L.rect(x + q * k, y + j * k, k, k, c, a);
    if (emit) L.emit(x + q * k, y + j * k, k, k, emit);
  }
}
// rows of tiny "print" (one-pixel strokes with gaps) for notices, ledgers and labels
function printLines(L, x, y, w, rows, c, seed, gap = 2) {
  const r = rng(seed);
  for (let j = 0; j < rows; j++) {
    let i = 0;
    const end = w - (j === rows - 1 ? r.int(2, Math.max(2, w >> 1)) : 0);
    while (i < end) { const n = r.int(1, 3); for (let q = 0; q < n && i + q < end; q++) L.px(x + i + q, y + j * gap, c); i += n + 1; }
  }
}

const D = {
  plaster: hex('#3a3340'), brick: hex('#4e3632'), brickDark: hex('#33252a'), mortar: hex('#2a2428'),
  stain: hex('#2a2422'), mold: hex('#25291f'), board: hex('#30262c'), boardDark: hex('#211a1f'),
  paper: hex('#5c5648'), paperDark: hex('#3e3a30'), ink: hex('#1e1a18'), poster: hex('#4a2226'),
  tapeY: hex('#6e6440'), plasticRed: hex('#7a2228'), plasticBlue: hex('#23406a'), bottle: hex('#24402c'),
  bottleBrown: hex('#4a2c18'), sack: hex('#57503e'), leaf: hex('#2e4a2a'), leafLight: hex('#4a6e3a'), pot: hex('#5a3226'),
  cream: hex('#8a8270'), screen: hex('#1a2a38'), lantern: hex('#8a1c20'), cash: hex('#4e6a48'),
};

function crack(L, x, y, n, seed, c) {
  const r = rng(seed);
  for (let k = 0; k < n; k++) {
    L.px(x, y, c, 200);
    if (r() < 0.18) L.px(x + 1, y, shade(B.wall, 1.18), 140); // lit lip on one side
    y += 1; x += r() < 0.3 ? (r() < 0.5 ? -1 : 1) : 0;
    if (r() < 0.06) crack(L, x, y, Math.floor(n / 3), seed + k, c);
  }
}

// plaster peeled off to show brick: whole bricks come away, so the hole has a stepped edge along the courses;
// the broken plaster lip catches light above the hole and throws a shadow line under it
function brickPatch(L, x0, y0, w, h, seed) {
  const cell = (x, y) => {
    const row = Math.floor(y / 5), off = (row % 2) * 6, col = Math.floor((x + off) / 12);
    const cx = col * 12 - off + 6, cy = row * 5 + 2;
    const dx = (cx - x0 - w / 2) / (w / 2), dy = (cy - y0 - h / 2) / (h / 2);
    return dx * dx + dy * dy + (hash2(col + seed, row) - 0.5) * 0.9 < 0.85;
  };
  for (let y = y0 - 6; y < y0 + h + 6; y++) for (let x = x0 - 12; x < x0 + w + 12; x++) {
    if (cell(x, y)) {
      const row = Math.floor(y / 5), off = (row % 2) * 6;
      const mortar = y % 5 === 4 || (x + off) % 12 === 11;
      const bk = hash2(Math.floor((x + off) / 12) + seed, row);
      let c = mortar ? D.mortar : shade(bk < 0.15 ? D.brickDark : D.brick, 0.72 + bk * 0.28 + hash2(x, y) * 0.1);
      if (!mortar && y % 5 === 0) c = shade(c, 1.12);
      if (!mortar && bk > 0.88 && hash2(x, y + 9) < 0.5) c = D.mortar; // a broken brick
      L.px(x, y, c);
    } else if (cell(x, y + 1)) L.px(x, y, shade(D.plaster, 1.3)); // lip on top
    else if (cell(x, y - 1)) L.px(x, y, shade(B.wallDark, 0.8)); // shadow under
    else if (cell(x + 1, y) || cell(x - 1, y)) L.px(x, y, shade(D.plaster, 0.75));
  }
}

function waterStain(L, x0, y0, w, h, seed) {
  // tide-marked stain spreading down from a pipe, darker at the rim
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + i, y = y0 + j;
    const t = j / h, half = (w / 2) * (0.35 + t * 0.65) * (0.85 + (hash2(x0 + seed, y >> 1) - 0.5) * 0.4);
    const d = Math.abs(i - w / 2);
    if (d > half) continue;
    const rim = d > half - 1.5 || (j === h - 1);
    L.px(x, y, rim ? hex('#2e2620') : D.stain, rim ? 110 : 50 + Math.floor((1 - t) * 30));
  }
  for (let k = 0; k < w / 3; k++) {
    const sx = x0 + Math.floor(hash2(seed, k) * w), len = Math.floor(h + hash2(k, seed) * 40);
    for (let j = 0; j < len; j++) if (hash2(sx, j + seed) < 0.8) L.px(sx, y0 + j, D.stain, 70 * (1 - j / len) + 20);
  }
}

function backWallDetail(L) {
  // wainscot: tongue-and-groove boards under the rail, a baseboard with scuffs, nail heads on the rail
  for (let y = 175; y < GY; y++) for (let x = 0; x < RW; x++) {
    const b = x % 6;
    let c = shade(D.board, 0.82 + hash2(x, y) * 0.16 + hash2(Math.floor(x / 6), 3) * 0.16);
    if (b === 0) c = D.boardDark; else if (b === 1) c = shade(c, 1.15);
    if (y > GY - 6) c = shade(D.boardDark, y === GY - 5 ? 1.6 : 0.9 + hash2(x, y) * 0.2);
    if (y > 200 && hash2(x >> 1, y >> 2) < 0.06) c = shade(c, 0.7); // kicks and scuffs
    L.px(x, y, c);
  }
  for (let x = 4; x < RW; x += 24) L.px(x, 172, shade(B.rail, 1.6));
  L.rect(0, 175, RW, 1, shade(B.rail, 0.5));
  // plaster: soft mottling, panel seams, hairline cracks, stains from the ceiling pipes, mould at the top
  const r = rng(77);
  for (let y = CEIL + 22; y < 172; y++) for (let x = 0; x < RW; x++) {
    const m = hash2(x >> 3, y >> 3) * 0.5 + hash2(x >> 1, y >> 1) * 0.5;
    if (m > 0.86) L.px(x, y, shade(B.wall, 1.12), 120);
    else if (m < 0.1) L.px(x, y, shade(B.wall, 0.8), 120);
  }
  for (let y = CEIL + 21; y < CEIL + 30; y++) for (let x = 0; x < RW; x++) if (hash2(x, y * 3) < 0.35 - (y - CEIL - 21) * 0.04) L.px(x, y, D.mold, 140);
  for (const [x, y, w, h] of [[228, 37, 30, 70], [560, 37, 26, 50], [736, 37, 34, 88], [120, 37, 22, 44], [44, 37, 18, 60]]) waterStain(L, x, y, w, h, x);
  for (const [x, y, w, h] of [[20, 50, 40, 22], [258, 136, 30, 18], [566, 128, 30, 18], [744, 96, 50, 24], [176, 56, 30, 26]]) brickPatch(L, x, y, w, h, x);
  for (let k = 0; k < 16; k++) crack(L, r.int(20, RW - 20), r.int(40, 150), r.int(8, 26), 200 + k, shade(B.wallDark, 0.8));
  // ceiling: joists, a conduit with brackets, a sagging cable bundle, sprinkler heads, an unlit tube fixture
  for (let x = 12; x < RW; x += 44) { L.rect(x, CEIL - 6, 6, 6, shade(B.beam, 1.2)); L.rect(x, CEIL - 6, 6, 1, shade(B.beam, 1.6)); L.rect(x + 5, CEIL - 6, 1, 6, shade(B.beam, 0.6)); }
  L.rect(0, CEIL + 18, RW, 1, shade(B.steelDark, 0.9)); L.rect(0, CEIL + 19, RW, 1, shade(B.steel, 0.8));
  for (let x = 20; x < RW; x += 38) { L.rect(x, CEIL + 17, 2, 4, B.steelDark); L.px(x, CEIL + 16, B.steelLight); }
  for (let x = 60; x < RW; x += 150) {
    L.rect(x, CEIL + 16, 6, 6, B.steelDark); L.rect(x + 1, CEIL + 17, 4, 4, B.steel); L.px(x + 2, CEIL + 18, B.steelLight); // junction box
  }
  L.cable(30, CEIL + 22, 260, CEIL + 22, 7, hex('#0e0e12')); L.cable(30, CEIL + 23, 260, CEIL + 22, 9, hex('#16141a'));
  L.cable(470, CEIL + 22, 700, CEIL + 21, 6, hex('#0e0e12')); L.cable(480, CEIL + 22, 690, CEIL + 22, 9, hex('#1a1418'));
  for (const x of [100, 300, 520, 700]) { L.rect(x, CEIL + 5, 1, 4, B.steelLight); L.rect(x - 1, CEIL + 9, 3, 1, B.steel); }
  for (const x of [230, 610]) {
    L.rect(x, CEIL + 6, 1, 6, B.steelDark); L.rect(x + 40, CEIL + 6, 1, 6, B.steelDark);
    L.rect(x - 2, CEIL + 12, 45, 3, B.steelDark); L.rect(x - 1, CEIL + 13, 43, 1, hex('#6a6c70')); // dead tube
  }
  // a drain pipe down the wall from the ceiling: joints, brackets, a rust bloom at the elbow
  const px = 278;
  L.rect(px, CEIL + 4, 4, GY - CEIL - 6, hex('#2a2a2e')); L.rect(px, CEIL + 4, 1, GY - CEIL - 6, hex('#45454c'));
  L.rect(px + 3, CEIL + 4, 1, GY - CEIL - 6, hex('#18181c'));
  for (let y = CEIL + 30; y < GY - 8; y += 34) { L.rect(px - 1, y, 6, 2, hex('#38383e')); L.rect(px - 2, y + 4, 8, 1, B.steelDark); L.px(px - 2, y + 3, B.steelLight); }
  for (let y = GY - 30; y < GY - 4; y++) if (hash2(px, y) < 0.5) L.px(px + 1 + (y & 1), y, hex('#5a3a2e'), 150);
  L.rect(px - 2, GY - 6, 8, 4, hex('#2a2a2e')); L.rect(px - 2, GY - 6, 8, 1, hex('#45454c'));
}

function poster(L, x, y, w, h, seed, kind) {
  const r = rng(seed);
  const base = kind === 'red' ? D.poster : kind === 'blue' ? hex('#26304a') : D.paper;
  L.noisy(x, y, w, h, base, 0.12, seed);
  if (kind === 'red') {
    // a film poster: a big sun, a figure, a title column
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (i * i + j * j <= 25) L.px(x + w / 2 + i, y + 10 + j, hex('#a8582a'));
    for (let j = 0; j < 14; j++) L.rect(x + w / 2 - 2 + (j > 4 ? -1 : 0), y + 14 + j, j > 4 ? 6 : 4, 1, hex('#160c0e'));
    for (let k = 0; k < 3; k++) glyph(L, HZ5, seed + k, x + 2, y + 4 + k * 7, hex('#d8c890'));
    printLines(L, x + 3, y + h - 6, w - 6, 2, hex('#a08860'), seed);
  } else if (kind === 'blue') {
    // a lottery / mahjong tournament bill
    L.rect(x + 2, y + 2, w - 4, 9, hex('#a83a30'));
    glyph(L, HZ7, seed, x + 3, y + 3, hex('#e0d0a0')); glyph(L, HZ7, seed + 3, x + 11, y + 3, hex('#e0d0a0'));
    for (let k = 0; k < 4; k++) L.rect(x + 3 + k * 5, y + 14, 4, 5, B.ivory), L.px(x + 4 + k * 5, y + 16, k % 2 ? B.tileRed : B.tileMark);
    printLines(L, x + 3, y + 22, w - 6, Math.floor((h - 24) / 2), hex('#8890a8'), seed);
  } else {
    // a paper notice: header glyphs, rows of print, a red chop
    glyph(L, HZ5, seed, x + 2, y + 2, D.ink); glyph(L, HZ5, seed + 1, x + 8, y + 2, D.ink);
    if (w > 16) glyph(L, HZ5, seed + 2, x + 14, y + 2, D.ink);
    printLines(L, x + 2, y + 9, w - 4, Math.floor((h - 12) / 2), shade(D.ink, 1.6), seed);
    L.rect(x + w - 6, y + h - 6, 4, 4, hex('#8a2424'));
  }
  // age: a torn corner curling down, tape strips, damp tide at the bottom
  if (r() < 0.7) { for (let k = 0; k < 4; k++) L.rect(x + w - 4 + k, y + h - 4 + k, 4 - k, 1, shade(base, 1.35)); L.rect(x + w - 4, y + h - 1, 4, 1, B.wallDark, 120); }
  for (const tx of [x - 1, x + w - 3]) L.rect(tx, y - 1, 4, 2, D.tapeY, 200);
  for (let i = 0; i < w; i++) if (hash2(x + i, seed) < 0.5) L.px(x + i, y + h - 2, shade(base, 0.7), 160);
  L.rect(x + 1, y + h, w, 1, B.wallDark, 120);
}

function hangingScroll(L, x, y, seed) {
  L.rect(x - 2, y, 18, 2, B.woodDark); L.px(x + 7, y - 3, B.steelLight); L.line(x - 1, y, x + 7, y - 3, hex('#4a3a2a')); L.line(x + 15, y, x + 7, y - 3, hex('#4a3a2a'));
  L.noisy(x, y + 2, 14, 46, hex('#6a6050'), 0.1, seed);
  L.rect(x, y + 2, 14, 2, hex('#3a5a48')); L.rect(x, y + 44, 14, 2, hex('#3a5a48'));
  glyph(L, HZ7, seed, x + 1, y + 7, D.ink, 0, 255, 2) ; // one big brushed character
  glyph(L, HZ5, seed + 2, x + 4, y + 25, D.ink); glyph(L, HZ5, seed + 4, x + 4, y + 32, D.ink);
  L.rect(x + 10, y + 39, 2, 2, hex('#9a2a24'));
  L.rect(x - 2, y + 46, 18, 2, B.woodDark); L.px(x - 3, y + 46, B.woodLight); L.px(x + 16, y + 46, B.woodLight);
}

function wallClock(L, cx, cy) {
  for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
    const d = i * i + j * j;
    if (d <= 36) L.px(cx + i, cy + j, d > 25 ? hex('#2a2224') : shade(hex('#8a8474'), 0.85 + hash2(i, j) * 0.1));
  }
  for (const [i, j] of [[0, -4], [4, 0], [0, 4], [-4, 0]]) L.px(cx + i, cy + j, D.ink);
  L.line(cx, cy, cx, cy - 3, D.ink); L.line(cx, cy, cx + 3, cy + 1, D.ink); L.px(cx - 1, cy + 2, hex('#8a2424'));
  L.rect(cx - 6, cy + 7, 13, 1, B.wallDark, 120);
}

function wallTV(L, x, y) {
  // CRT on a steel bracket, tilted down toward the tables; the picture flickers in drawDyn
  L.rect(x + 8, y - 8, 2, 8, B.steelDark); L.rect(x + 4, y - 10, 10, 2, B.steel);
  L.rect(x - 1, y - 1, 24, 19, hex('#141317')); L.noisy(x, y, 22, 17, hex('#2a282e'), 0.1, 5);
  L.rect(x, y, 22, 1, hex('#3c3a42'));
  L.rect(x + 2, y + 2, 15, 11, D.screen); L.emit(x + 2, y + 2, 15, 11, 60);
  for (let j = 0; j < 11; j += 2) L.rect(x + 2, y + 2 + j, 15, 1, shade(D.screen, 0.8));
  for (let k = 0; k < 4; k++) L.px(x + 19, y + 3 + k * 2, hex('#55535a'));
  L.px(x + 19, y + 13, hex('#ff4030')); L.aux(x + 19, y + 13, 0, 255);
  L.line(x + 20, y + 18, x + 24, y + 60, hex('#101014')); // power lead down the wall
}

function exhaustFan(L, x, y) {
  // a wall exhaust fan: square housing, a sky-lit duct behind spinning blades (drawDyn), a grille, grease runs
  L.rect(x - 3, y - 3, 30, 30, hex('#18171c'));
  L.noisy(x - 2, y - 2, 28, 28, hex('#3a3a40'), 0.12, 9);
  L.rect(x - 2, y - 2, 28, 1, hex('#55555c'));
  for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) {
    const d = (i - 11.5) ** 2 + (j - 11.5) ** 2;
    if (d <= 121) { L.px(x + i, y + j, hash2(x + i, y + j) < 0.5 ? hex('#1c2448') : hex('#151a34')); L.aux(x + i, y + j, 0, 26); }
  }
  for (let k = 0; k < 24; k += 3) L.rect(x, y + k, 24, 1, hex('#2a2a30'), 200);
  for (let k = 0; k < 18; k++) if (hash2(x, k) < 0.7) L.px(x + 3 + (k % 5) * 4, y + 26 + k, hex('#2a2418'), 120);
}

function meterBoard(L) {
  // electric meter and breaker box by the panel, a fat cable bundle up to the ceiling, a few labels
  L.rect(620, 92, 20, 30, hex('#2c2620')); L.rect(620, 92, 20, 1, hex('#4a4034'));
  for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (i * i + j * j <= 25) L.px(630 + i, 102 + j, i * i + j * j > 16 ? hex('#4a4a50') : hex('#2a3434'));
  L.rect(627, 100, 6, 2, hex('#8a8a7a')); L.px(631, 104, hex('#c04030')); // spinning disc window + reading
  L.rect(623, 112, 14, 7, hex('#6a6654')); printLines(L, 624, 113, 12, 3, D.ink, 41);
  for (let k = 0; k < 4; k++) L.line(624 + k * 3, 92, 622 + k * 2, CEIL + 20, hex('#121216'));
  // breaker box under the panel with a label strip and cables
  L.rect(598, 144, 22, 26, B.steelDark); L.rect(599, 145, 20, 24, hex('#33353a')); L.rect(599, 145, 20, 1, B.steelLight);
  for (let k = 0; k < 6; k++) { L.rect(601 + k * 3, 150, 2, 5, hex('#1a1a1e')); L.px(601 + k * 3, 151, k === 4 ? hex('#8a2424') : hex('#7a7a80')); }
  L.rect(601, 158, 16, 3, D.paper); printLines(L, 602, 159, 14, 1, D.ink, 9);
  L.rect(616, 165, 2, 2, hex('#8a7a30'));
  // a socket on the wainscot with a plug and a cable snaking to the side table
  L.rect(596, 196, 6, 8, hex('#6a6658')); L.px(598, 199, D.ink); L.px(599, 199, D.ink); L.rect(597, 201, 4, 3, hex('#1a1a1e'));
  L.cable(598, 204, 576, GY - 2, 6, hex('#101014'));
}

function plant(L, x, baseY, seed, big = false) {
  // potted plant: a pot with a rim, leaves fanning from the stem (dark, lit edges on top)
  const r = rng(seed);
  const pw = big ? 10 : 7, ph = big ? 9 : 6;
  L.rect(x - pw / 2, baseY - ph, pw, ph, D.pot); L.rect(x - pw / 2 - 1, baseY - ph, pw + 2, 2, shade(D.pot, 1.3)); L.rect(x - pw / 2 + pw - 1, baseY - ph + 2, 1, ph - 2, shade(D.pot, 0.65));
  const n = big ? 11 : 6;
  for (let k = 0; k < n; k++) {
    const a = -Math.PI / 2 + (r() - 0.5) * 2.4, len = (big ? 10 : 6) + r.int(0, big ? 8 : 4);
    let lx = x, ly = baseY - ph;
    for (let s = 0; s < len; s++) {
      lx += Math.cos(a) * 1.0; ly += Math.sin(a) * 1.0 + s * 0.06;
      const c = s > len * 0.4 && r() < 0.5 ? D.leafLight : D.leaf;
      L.px(lx, ly, c); if (s > 2 && s < len - 1) L.px(lx + (a < -Math.PI / 2 ? -1 : 1), ly, shade(D.leaf, 0.75));
    }
  }
}

function bottle(L, x, baseY, c, h = 9) {
  L.rect(x, baseY - h + 3, 3, h - 3, c); L.rect(x + 1, baseY - h, 1, 3, c); L.px(x + 1, baseY - h - 1, hex('#8a8070'));
  L.px(x, baseY - h + 4, shade(c, 1.8)); L.rect(x, baseY - 5, 3, 2, shade(D.paper, 1.1));
}

function windowDetail(L, x, y, w, h) {
  // frame, latch, sticker, rain beads on the glass, things on the sill
  const blindsTo = Math.floor(w * 0.56);
  L.rect(x - 4, y - 4, w + 8, 1, shade(B.wall, 0.6));
  for (const yy of [y - 2, y + h + 1]) L.rect(x - 2, yy, w + 4, 1, hex('#2a2630'));
  L.rect(x + blindsTo + 2, y + 30, 2, 4, B.steelLight); // latch
  // blinds: headrail, a bent slat, the cord tassel
  L.rect(x - 1, y - 1, blindsTo + 2, 3, shade(B.blind, 1.3)); L.rect(x - 1, y + 1, blindsTo + 2, 1, shade(B.blind, 0.7));
  for (let i = 30; i < 46; i++) L.px(x + i, y + 22 + Math.round(Math.sin((i - 30) / 15 * Math.PI) * 2), shade(B.blind, 1.35));
  L.rect(x + 5, y + h - 6, 3, 4, shade(B.blind, 1.1));
  // rain beads and runs on the glass (only the clear part)
  for (let k = 0; k < 70; k++) {
    const gx = x + blindsTo + 3 + Math.floor(hash2(k, 5) * (w - blindsTo - 4)), gy = y + Math.floor(hash2(5, k) * (h - 4));
    if ((gx - x - blindsTo) % 38 === 0 || gy === y + 36) continue;
    const run = hash2(k, 9) < 0.35 ? Math.floor(hash2(k, 11) * 10) + 2 : 1;
    for (let j = 0; j < run && gy + j < y + h; j++) L.set(gx, gy + j, hex('#5a6a8a'), j === 0 ? 110 : 70);
  }
  // a faded sticker in the corner of the glass
  L.rect(x + w - 12, y + h - 12, 8, 8, hex('#6a3a3a'), 160); glyph(L, HZ5, 3, x + w - 11, y + h - 11, hex('#c0a070'), 0, 160);
  // sill: a potted plant, bottles, a beckoning-cat figurine, an ashtray
  const sy = y + h + 4;
  plant(L, x + 14, sy, 5, true);
  bottle(L, x + 30, sy, D.bottle); bottle(L, x + 35, sy, D.bottleBrown, 8); bottle(L, x + 40, sy, D.bottle, 10);
  const cx = x + w - 30; // figurine
  L.rect(cx, sy - 7, 6, 7, D.cream); L.rect(cx + 1, sy - 10, 5, 4, D.cream); L.px(cx + 1, sy - 11, D.cream); L.px(cx + 5, sy - 11, D.cream);
  L.px(cx + 2, sy - 8, D.ink); L.px(cx + 4, sy - 8, D.ink); L.rect(cx + 6, sy - 11, 1, 4, D.cream); L.rect(cx + 1, sy - 5, 4, 1, hex('#9a2a24')); L.px(cx + 3, sy - 4, B.gold);
  L.rect(x + w - 16, sy - 2, 7, 2, B.steelDark); L.px(x + w - 14, sy - 3, hex('#8a8070')); L.px(x + w - 12, sy - 3, hex('#8a8070'));
  // the radiator under the window
  const ry = y + h + 14;
  L.rect(x + 54, ry, 66, 22, hex('#18171c'));
  for (let k = 0; k < 66; k += 4) { L.rect(x + 54 + k, ry + 1, 3, 20, hex('#232128')); L.px(x + 54 + k, ry + 1, hex('#34323a')); }
  L.rect(x + 52, ry + 22, 70, 1, hex('#121116')); L.rect(x + 120, ry + 16, 6, 2, B.steelDark); L.rect(x + 125, ry + 14, 2, 6, B.steelDark); L.px(x + 125, ry + 14, B.steelLight);
}

function hallDoorDetail(L) {
  // a lit sign over the hall door (jade tubes on a dim panel, one character blinks in drawDyn), a notice on the door,
  // shoes and a mop bucket on the landing, a hanging bulb cord
  L.rect(70, 74, 24, 11, hex('#0e1612')); L.rect(69, 73, 26, 1, B.steelDark);
  for (let k = 0; k < 3; k++) glyph(L, HZ7, 10 + k, 71 + k * 8, 76, hex('#6af0a8'), 230);
  for (let j = 0; j < 9; j++) for (let i = 0; i < 22; i++) if (L.auxBuf[((75 + j) * L.w + 71 + i) * 4] === 0) L.aux(71 + i, 75 + j, 0, 40);
  L.line(82, 73, 82, CEIL + 18, hex('#101014'));
  poster(L, 75, 100, 12, 14, 51, 'paper');
  L.rect(98, 131, 6, 5, hex('#3a2c26')); L.rect(98, 131, 6, 1, hex('#5a4434')); L.rect(105, 131, 6, 5, hex('#2a2a32'));
  L.rect(114, 128, 9, 8, D.plasticBlue); L.rect(113, 128, 11, 1, shade(D.plasticBlue, 1.4)); L.line(121, 128, 126, 112, hex('#6a5a40'));
  for (let k = 0; k < 4; k++) L.px(125 + (k & 1), 112 - k, hex('#7a7468'));
  L.rect(52, 124, 10, 12, D.sack); L.rect(52, 124, 10, 1, shade(D.sack, 1.3)); L.rect(55, 120, 5, 4, D.sack);
}

function underLanding(L) {
  // under the landing: a squat fridge with magnets, a stack of red stools, a broom, a gas canister
  const fx = 92;
  L.rect(fx, GY - 34, 22, 34, hex('#6a6a64')); L.noisy(fx + 1, GY - 33, 20, 33, hex('#5a5a56'), 0.08, 3);
  L.rect(fx, GY - 34, 22, 1, hex('#8a8a82')); L.rect(fx + 1, GY - 22, 20, 1, hex('#3a3a38')); L.rect(fx + 18, GY - 31, 1, 6, hex('#2a2a28')); L.rect(fx + 18, GY - 19, 1, 8, hex('#2a2a28'));
  for (const [i, j, c] of [[4, 6, '#8a2a24'], [9, 8, '#2a5a8a'], [5, 14, '#c0a040'], [12, 16, '#5a8a4a']]) L.rect(fx + i, GY - 34 + j, 2, 2, hex(c));
  poster(L, fx + 3, GY - 18, 10, 10, 61, 'paper');
  for (let k = 0; k < 4; k++) { const sx = 64; L.rect(sx, GY - 8 - k * 3, 11, 2, shade(D.plasticRed, 1.2 - k * 0.05)); L.rect(sx + 1, GY - 6 - k * 3, 9, 1, shade(D.plasticRed, 0.7)); }
  L.rect(65, GY - 4, 1, 4, D.plasticRed); L.rect(73, GY - 4, 1, 4, D.plasticRed);
  L.line(84, GY - 40, 88, GY - 6, hex('#5a4630')); for (let k = 0; k < 6; k++) L.line(86 + k - 3, GY - 6, 88 + k - 3, GY - 1, hex('#6a5a38'));
  L.rect(120, GY - 16, 9, 16, hex('#2a4a6a')); L.rect(121, GY - 19, 7, 3, hex('#2a4a6a')); L.rect(123, GY - 21, 3, 2, B.steelLight);
  L.rect(120, GY - 12, 9, 2, hex('#8a7a30'));
}

function underStair(L) {
  // in the dark under the stair: rice sacks, paint tins, folded cardboard
  for (const [x, w, h] of [[150, 16, 12], [166, 14, 10], [155, 13, 9]]) {
    const y = GY - h - (x === 155 ? 12 : 0);
    L.rect(x, y, w, h, D.sack, 200); L.rect(x, y, w, 1, shade(D.sack, 1.25), 200);
    L.rect(x + 2, y + 3, w - 4, 3, hex('#7a3a30'), 160); glyph(L, HZ5, x, x + w / 2 - 2, y + 2, hex('#2a1a14'), 0, 160);
  }
  for (const x of [184, 192]) { L.rect(x, GY - 8, 7, 8, hex('#4a4a52'), 220); L.rect(x, GY - 8, 7, 1, hex('#6a6a72'), 220); L.rect(x + 1, GY - 5, 5, 2, hex('#2a4a6a'), 220); }
  L.rect(198, GY - 22, 2, 22, hex('#5a4a38'), 220); L.rect(196, GY - 22, 12, 20, hex('#4a3e30'), 140);
}

function underLoft(L) {
  // under the loft: water dispenser, beer crates with bottle necks, stacked stools, a gas cylinder, a hand truck
  const wx = 672;
  L.rect(wx, GY - 30, 14, 30, hex('#5a5a5e')); L.rect(wx, GY - 30, 14, 1, hex('#7a7a80'));
  L.rect(wx + 3, GY - 22, 2, 3, hex('#8a2424')); L.rect(wx + 9, GY - 22, 2, 3, hex('#2a4a8a')); L.rect(wx + 2, GY - 14, 10, 1, hex('#2a2a2e'));
  for (let j = 0; j < 14; j++) { const hw = j < 3 ? 2 : 5; for (let i = -hw; i <= hw; i++) L.px(wx + 7 + i, GY - 31 - j, shade(hex('#2a5a8a'), 0.8 + (i < -hw + 2 ? 0.4 : 0)), 230); }
  L.px(wx + 5, GY - 40, hex('#7ab0e0')); L.px(wx + 5, GY - 39, hex('#7ab0e0'));
  for (const [x, y] of [[700, GY - 12], [700, GY - 24], [718, GY - 12]]) {
    L.rect(x, y, 17, 12, hex('#2a5a3a')); L.rect(x, y, 17, 1, hex('#3e7a50'));
    for (let k = 1; k < 17; k += 4) L.rect(x + k, y + 4, 2, 6, hex('#163222'));
    for (let k = 2; k < 16; k += 4) { L.rect(x + k, y - 4, 2, 4, D.bottleBrown); L.px(x + k, y - 5, hex('#8a8070')); }
    glyph(L, HZ5, x, x + 6, y + 5, hex('#e0d0a0'), 0, 200);
  }
  L.rect(737, GY - 26, 10, 26, hex('#2a3a5a')); L.rect(738, GY - 30, 8, 4, hex('#2a3a5a')); L.rect(740, GY - 33, 4, 3, B.steelLight);
  L.rect(737, GY - 20, 10, 3, hex('#c0a040')); L.rect(737, GY - 26, 10, 1, hex('#3e5070'));
}

function tableDetail(L, x0, x1, busy) {
  const top = GY - 22, mid = Math.floor((x0 + x1) / 2);
  // felt trim, carved apron, discards and money on the felt
  L.rect(x0 - 2, top + 1, x1 - x0 + 4, 1, B.feltDark);
  for (let k = x0 + 2; k < x1 - 2; k += 6) L.px(k, top + 3, B.woodLight);
  L.rect(x0, top + 5, x1 - x0, 1, shade(B.woodDark, 0.6));
  for (const lx of [x0 + 3, x1 - 6]) { L.rect(lx, GY - 4, 3, 1, B.woodLight); L.rect(lx - 1, GY - 2, 5, 2, B.woodDark); }
  L.rect(x0 + 4, GY - 9, x1 - x0 - 8, 1, shade(B.woodDark, 0.9)); // stretcher
  if (!busy) return;
  for (let k = 0; k < 8; k++) { const dx = x0 + 22 + k * 4 + (k > 3 ? 18 : 0); L.rect(dx, top - 1, 3, 1, k % 3 ? B.ivory : shade(B.ivory, 0.8)); }
  L.rect(mid - 26, top - 2, 6, 2, D.cash); L.rect(mid - 25, top - 3, 6, 1, shade(D.cash, 1.3)); // folded notes
  L.rect(mid + 28, top - 2, 2, 2, hex('#e0e0d8')); L.px(mid + 28, top - 2, hex('#8a2424')); // dice
  L.rect(mid + 31, top - 2, 2, 2, hex('#e0e0d8'));
  bottle(L, x1 - 6, top, D.bottle, 10);
  for (const tx of [x0 + 15, x1 - 20]) { L.rect(tx, top - 3, 3, 1, shade(B.ivory, 1.05)); L.px(tx + 3, top - 2, shade(B.ivory, 0.8)); }
}

function chairDetail(L, x, facing) {
  const c = B.chair;
  const bx = facing > 0 ? x : x + 8;
  for (let k = 0; k < 3; k++) L.rect(facing > 0 ? x + 1 : x + 5, GY - 25 + k * 4, 3, 1, shade(c, 0.85)); // ladder rungs
  L.rect(x + 1, GY - 12, 7, 1, hex('#3a2a40')); // a seat cushion
  L.rect(x + 1, GY - 4, 7, 1, shade(c, 0.6)); // stretcher
  L.px(bx, GY - 29, shade(c, 1.4));
}

function shelvingDetail(L) {
  // ledger spines with bands, labelled tins, a transistor radio, a cash box, a kettle
  const shelfYs = [124, 146, 168, 190];
  L.rect(296, shelfYs[0] - 8, 18, 8, hex('#3a3030')); L.rect(297, shelfYs[0] - 7, 9, 5, hex('#222024')); for (let k = 0; k < 4; k++) L.px(298 + k * 2, shelfYs[0] - 5, hex('#55535a'));
  L.rect(308, shelfYs[0] - 6, 4, 3, hex('#7a7a70')); L.line(312, shelfYs[0] - 8, 316, shelfYs[0] - 16, hex('#6a6a70'));
  for (let k = 0; k < 6; k++) {
    const sx = 318 + k * 2, c = [hex('#3a2a4a'), hex('#4a2a24'), hex('#2a3a2e'), hex('#4a3a24'), hex('#2a2a3a'), hex('#5a2226')][k];
    L.rect(sx, shelfYs[0] - 9, 2, 9, c); L.px(sx, shelfYs[0] - 7, hex('#a08850')); L.px(sx, shelfYs[0] - 3, hex('#a08850'));
  }
  for (let k = 0; k < 3; k++) { L.rect(300 + k * 8, shelfYs[2] - 7, 6, 7, hex('#4a4a50')); L.rect(300 + k * 8, shelfYs[2] - 5, 6, 3, [D.plasticRed, hex('#c0a040'), D.plasticBlue][k]); L.rect(300 + k * 8, shelfYs[2] - 7, 6, 1, hex('#6a6a72')); }
}

function contrabandDetail(L) {
  // stencilled marks on the crates, straps, a hand truck leaning on the stack
  glyph(L, HZ5, 7, 228, GY - 12, hex('#1a120c'), 0, 200); glyph(L, HZ5, 8, 234, GY - 12, hex('#1a120c'), 0, 200);
  L.rect(220, GY - 9, 26, 1, hex('#2a2018')); L.rect(232, GY - 16, 1, 16, hex('#2a2018'));
  glyph(L, HZ5, 9, 252, GY - 9, hex('#1a120c'), 0, 160);
  L.rect(229, GY - 24, 5, 3, hex('#d8d0b8'), 200); printLines(L, 229, GY - 23, 5, 1, D.ink, 3);
  L.line(272, GY - 1, 280, GY - 38, B.steelDark); L.line(276, GY - 1, 283, GY - 37, B.steelDark);
  L.rect(270, GY - 3, 10, 2, B.steel); for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) L.px(275 + i, GY - 1 + j - 1, hex('#121214'));
}

function backDoorDetail(L) {
  // a chain and padlock across the push bar, a "no entry" notice, an umbrella hooked by the frame
  const { x, w, top } = DOOR;
  for (let k = 0; k < w + 2; k += 2) { L.px(x - 1 + k, top + 27 + (k % 4 === 0 ? 0 : 1), hex('#6a6a70')); L.px(x + k, top + 28, hex('#3a3a40')); }
  L.rect(x + w / 2 - 2, top + 30, 5, 5, hex('#8a7030')); L.rect(x + w / 2 - 1, top + 28, 3, 2, hex('#6a6a70')); L.px(x + w / 2, top + 32, D.ink);
  poster(L, x + 6, top + 36, 12, 10, 71, 'paper');
  L.line(x + w + 6, top + 18, x + w + 8, GY - 2, hex('#2a2a30')); for (let j = 0; j < 22; j++) { const hw = Math.floor(j / 6); L.rect(x + w + 5 - hw + Math.round(j / 10), top + 24 + j, 3 + hw * 2, 1, hex('#3a2430')); }
  L.rect(x + w + 4, top + 16, 3, 2, hex('#2a2a30'));
}

function safeDetail(L) {
  const { x, w, top } = SAFE;
  // bolt heads, dial ticks, a maker's plate with lettering, worn paint on the edges
  for (const [i, j] of [[2, 2], [w - 3, 2], [2, 27], [w - 3, 27]]) L.px(x + i, top + j, B.steelLight);
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; L.px(x + 17 + Math.round(Math.cos(a) * 5), top + 15 + Math.round(Math.sin(a) * 5), k % 3 ? B.steelDark : hex('#a0a098')); }
  L.rect(x + 11, top + 27, 9, 3, hex('#7a6230')); for (const k of [12, 14, 16, 18]) L.px(x + k, top + 28, hex('#2a2010'));
  for (let i = 0; i < w; i++) if (hash2(x + i, top) < 0.3) L.px(x + i, top + 1, hex('#6a6c74'));
  // on the shelf above: a cash box and ledgers
  L.rect(851, 162, 10, 6, hex('#3a4a3a')); L.rect(851, 162, 10, 1, hex('#5a6a5a')); L.px(856, 164, B.gold);
}

function loftDetail(L) {
  // the loft: a rolled rug, labelled boxes, a birdcage on a hook, rope coils
  L.rect(734, 136, 24, 7, hex('#5a2a2a')); for (let k = 0; k < 24; k += 3) L.px(734 + k, 138, hex('#8a6a40')); L.rect(734, 136, 24, 1, hex('#7a3a34'));
  for (let j = 0; j < 7; j++) L.px(757, 136 + j, hex('#3a1a1a'));
  for (const [bx, by, bw, bh] of [[762, 128, 14, 16], [778, 134, 12, 10]]) {
    L.rect(bx, by, bw, bh, hex('#5a4a34')); L.rect(bx, by, bw, 1, hex('#7a6448')); L.rect(bx + bw / 2, by, 1, 4, D.tapeY);
    glyph(L, HZ5, bx, bx + 2, by + bh - 7, hex('#2a1e14'), 0, 200);
  }
  for (let j = -3; j <= 3; j++) for (let i = -4; i <= 4; i++) if (Math.abs(i * i + j * j * 2 - 12) < 4) L.px(800 + i, 140 + j, hex('#6a5a3a'));
  // birdcage hung from a ceiling hook
  L.line(684, CEIL + 20, 684, 92, hex('#2a2a2e'));
  for (let j = 0; j < 18; j++) { const hw = j < 4 ? j + 1 : 5; for (let i = -hw; i <= hw; i += 2) L.px(684 + i, 93 + j, hex('#7a6a40')); }
  L.rect(679, 111, 11, 2, hex('#5a4a2a')); L.rect(682, 104, 3, 3, hex('#c0a040'));
}

function shrineDetail(L) {
  const { x, w } = SHRINE;
  // a pair of red lanterns over the shrine with gold bands and tassels, a stacked tangerine offering, paper money
  for (const lx of [x - 6, x + w + 6]) {
    L.line(lx, 150, lx, 154, hex('#1a1214'));
    for (let j = 0; j < 12; j++) { const hw = Math.round(Math.sin((j + 0.5) / 12 * Math.PI) * 5); L.rect(lx - hw, 155 + j, hw * 2 + 1, 1, shade(D.lantern, 0.8 + (j % 3 === 0 ? 0.25 : 0))); }
    L.rect(lx - 3, 154, 7, 1, B.gold); L.rect(lx - 3, 167, 7, 1, B.gold);
    for (let j = 0; j < 5; j++) L.px(lx, 168 + j, hex('#b02028'));
    L.emit(lx - 2, 158, 5, 6, 90);
  }
}

function floorDetail(L) {
  // big worn tiles in rows that widen toward us, scuffs, butts, a dropped tile, a sodden cardboard sheet,
  // a darker wet patch under the vent leak (wetness only, no puddle: no noise)
  const rows = [[GY + 1, 3], [GY + 4, 5], [GY + 9, 8], [GY + 17, 12], [GY + 29, 20]];
  for (const [ry, rh] of rows) {
    const tw = 12 + rh * 3, off = (ry * 7) % tw;
    for (let x = 0; x < RW; x++) {
      if ((x + off) % tw === 0) for (let j = 0; j < rh; j++) L.px(x, ry + j, B.floorSeam, 200);
      L.px(x, ry, B.floorSeam, 170);
    }
  }
  const r = rng(91);
  for (let k = 0; k < 140; k++) {
    const x = r.int(4, RW - 4), y = r.int(GY + 2, RH - 2), c = r() < 0.5 ? shade(B.floor, 1.3) : shade(B.floor, 0.65);
    L.px(x, y, c); if (r() < 0.5) L.px(x + 1, y, c);
  }
  for (const [x, y] of [[396, GY + 3], [412, GY + 6], [470, GY + 2], [530, GY + 4], [598, GY + 3], [242, GY + 5]]) { L.rect(x, y, 3, 1, hex('#b0a890')); L.px(x + 3, y, hex('#7a4a2a')); }
  L.rect(488, GY + 2, 3, 2, B.ivory); L.px(489, GY + 2, B.tileMark);
  for (let j = 0; j < 4; j++) L.rect(300 + j, GY + 2 + j, 26, 1, shade(hex('#4a3a2c'), 0.9 - j * 0.08));
  for (let j = 0; j < 22; j++) for (let i = -26; i <= 26; i++) if ((i * i) / 676 + (j * j) / 484 < 1 && hash2(816 + i, GY + j) < 0.9) L.aux(816 + i, GY + 1 + j, 1, 230);
}

function cityDetail(mid) {
  // through the window: vertical neon signs, an amber shop sign and rooftop tanks on the building across
  for (const [x, y, c, n] of [[300, 50, hex('#ff5ac8'), 4], [378, 46, hex('#50e0d0'), 5], [452, 58, hex('#ffb060'), 3]]) {
    mid.rect(x - 2, y - 2, 13, n * 9 + 3, hex('#141218'));
    for (let k = 0; k < n; k++) for (const [gy, row] of HZ7[(x + k) % HZ7.length].entries()) for (let q = 0; q < 7; q++) if (row[q] === '#') mid.set(x + q, y + k * 9 + gy, c, 250);
    for (let j = y - 1; j < y + n * 9; j++) for (let i = x - 1; i < x + 9; i++) if (mid.albedo[(j * mid.w + i) * 4 + 3] !== 250) mid.set(i, j, shade(c, 0.22), 250);
    mid.rect(x + 3, y - 10, 1, 8, hex('#1a1a20'));
  }
  for (const [x, y] of [[332, 98], [420, 86], [480, 104]]) acUnit(mid, x, y);
  // laundry on a line between the signs
  mid.cable(312, 74, 376, 72, 4, hex('#16141a'));
  for (const [x, w, h, c] of [[322, 5, 8, '#4a3a5a'], [330, 6, 6, '#5a5a62'], [342, 4, 9, '#3a4a5a'], [352, 7, 5, '#6a4a3a'], [364, 5, 7, '#3a3a44']]) mid.rect(x, 76 + Math.round(Math.sin((x - 312) / 64 * Math.PI) * 4) - 1, w, h, hex(c));
}

// ---------- the room ----------
export function buildBackroom() {
  const rows = tileRows();
  const { tiles } = parseTiles(rows);
  const play = createLayer(RW, RH), front = createLayer(RW, RH);
  const midP = 0.6, farP = 0.25;
  const far = farLayer(Math.ceil(W + (RW - W) * farP) + 2, H + (RH - H) + 4);
  const mid = midLayer(Math.ceil(W + (RW - W) * midP) + 2, H + (RH - H) + 4);

  cityDetail(mid);
  backWall(play);
  backWallDetail(play);
  poster(play, 222, 66, 18, 28, 11, 'red'); poster(play, 245, 74, 22, 32, 12, 'blue'); poster(play, 252, 116, 14, 16, 13, 'paper');
  poster(play, 104, 58, 16, 24, 14, 'red'); poster(play, 150, 70, 14, 18, 15, 'paper'); poster(play, 600, 60, 14, 18, 16, 'paper');
  hangingScroll(play, 305, 56, 21);
  wallClock(play, 508, 70);
  wallTV(play, TV.x, TV.y);
  exhaustFan(play, FAN.x, FAN.y);
  windowBlinds(play, 348, 44, 172, 76);
  windowDetail(play, 348, 44, 172, 76);
  backDoor(play);
  backDoorDetail(play);
  stair(play);
  hallDoorDetail(play);
  underLanding(play);
  underStair(play);
  contraband(play, front);
  contrabandDetail(play);
  shelving(play, 290, 334, 118);
  shelvingDetail(play);
  lamp(play);
  seatedPlayer(play, 442);
  mahjongTable(play, 392, 472, true);
  tableDetail(play, 392, 472, true);
  chair(play, 378, 1); chair(play, 478, -1);
  chairDetail(play, 378, 1); chairDetail(play, 478, -1);
  chairFront(front, 425);
  sideStuff(play, front);
  tableDetail(play, 532, 584, false);
  chairDetail(play, 520, 1); chairDetail(play, 588, -1);
  meterBoard(play);
  underLoft(play);
  shrine(play);
  shrineDetail(play);
  loftAndCorner(play);
  loftDetail(play);
  ceilingVent(play);
  safe(play);
  safeDetail(play);
  floor(play);
  floorDetail(play);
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
      // small life: the exhaust fan turning, the TV picture flickering, one letter of the hall sign stuttering
      const rot = t * 2.2;
      for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) {
        const dx = i - 11.5, dy = j - 11.5, d = dx * dx + dy * dy;
        if (d > 110 || d < 3) continue;
        const a = (((Math.atan2(dy, dx) - rot) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
        if (a < 0.6) dyn.px(FAN.x + i - cam.x, FAN.y + j - cam.y, a < 0.15 ? [58, 58, 64] : [26, 26, 31]);
      }
      dyn.rect(FAN.x + 10 - cam.x, FAN.y + 10 - cam.y, 4, 4, [46, 46, 52]);
      const scene = Math.floor(t / 2.6), fl = 0.75 + 0.25 * hash2(Math.floor(t * 9), 7);
      for (let j = 0; j < 11; j++) for (let i = 0; i < 15; i++) {
        const h = hash2(i + scene * 31, j >> 1);
        let c = j < 6 ? (scene % 3 === 0 ? [70, 110, 150] : [110, 80, 120]) : (h < 0.5 ? [60, 90, 70] : [40, 60, 50]);
        if (j === 9) c = [190, 60, 50]; // a ticker along the bottom
        if (j === 9 && (i + Math.floor(t * 6)) % 4 === 0) c = [230, 220, 200];
        if (j % 2 === 1) c = [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7];
        const sx = TV.x + 2 + i - cam.x, sy = TV.y + 2 + j - cam.y;
        dyn.px(sx, sy, [c[0] * fl, c[1] * fl, c[2] * fl]); dyn.aux(sx, sy, 0, Math.floor(150 * fl));
      }
      if (hash2(Math.floor(t * 5), 3) < 0.22) {
        const g = HZ7[4];
        for (let j = 0; j < 7; j++) for (let q = 0; q < 7; q++) if (g[j][q] === '#') { dyn.px(87 + q - cam.x, 76 + j - cam.y, [16, 40, 30]); dyn.aux(87 + q - cam.x, 76 + j - cam.y, 0, 0); }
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
