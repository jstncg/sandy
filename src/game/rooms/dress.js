// Default dressing for blockout rooms: turns bakeBlockout() data into a lit, rainy, readable room using the market's
// painters. District builders call dressRoom(room, theme) and then add their own set pieces on top (or replace parts).
// Rules kept from the look: 1-3 key lights per screen, everything else falls to near-black, surfaces read by a lit lip.
import { TILE, W, H, ART, rng, hash2 } from '../../engine/core.js';
import { createLayer, hex, shade, mix } from '../../engine/painter.js';
import { C, sign, farLayer, midLayer, window_, acUnit, drainPipe, laundry } from './market.js';

export const THEMES = {
  market: { wall: hex('#2f2a33'), wallDark: hex('#1d1a22'), lip: hex('#5a5662'), back: hex('#16141c'), ambient: [0.13, 0.115, 0.18], sky: [0.02, 0.018, 0.034], backWall: false },
  // Justin's hand-drawn Gom Market sections (m4-m6, Dec 4): lighter concrete with a bright lip so every wall and ledge reads
  gom: { wall: hex('#4c4656'), wallDark: hex('#2c2834'), lip: hex('#9a94a8'), back: hex('#16141c'), ambient: [0.16, 0.14, 0.21], sky: [0.02, 0.018, 0.034], backWall: false, minDepth: 0.72 },
  // Justin's hand-drawn stage 2 building (s5-s7, Dec 4): an interior, lighter walls with a bright lip, a lit back wall
  block: { wall: hex('#474a58'), wallDark: hex('#2a2c36'), lip: hex('#a4a8bc'), back: hex('#22232e'), ambient: [0.16, 0.15, 0.21], sky: [0.02, 0.018, 0.034], backWall: true, indoor: true, minDepth: 0.72 },
  // Justin's hand-drawn stage 3 roofs (k4-k6, Dec 4): outdoors, lighter concrete with a bright lip
  rooftop: { wall: hex('#4a4452'), wallDark: hex('#2b2731'), lip: hex('#a29ab2'), back: hex('#120f16'), ambient: [0.16, 0.14, 0.21], sky: [0.02, 0.018, 0.034], backWall: false, minDepth: 0.72 },
  stacks: { wall: hex('#2c2e36'), wallDark: hex('#191a20'), lip: hex('#55586a'), back: hex('#14151b'), ambient: [0.12, 0.12, 0.17], sky: [0.016, 0.016, 0.03], backWall: true },
  skyline: { wall: hex('#2a2630'), wallDark: hex('#18151d'), lip: hex('#5c5466'), back: hex('#120f16'), ambient: [0.14, 0.125, 0.19], sky: [0.016, 0.014, 0.028], backWall: false },
  tower: { wall: hex('#2e2826'), wallDark: hex('#1a1614'), lip: hex('#6a5a4e'), back: hex('#141010'), ambient: [0.11, 0.1, 0.12], sky: [0.01, 0.01, 0.014], backWall: true, indoor: true },
};
const NEON = [
  { tube: C.magentaTube, glow: shade(C.magenta, 0.5), light: [1.5, 0.3, 1.05] },
  { tube: hex('#8ff4e8'), glow: shade(C.teal, 0.45), light: [0.22, 1.15, 1.02] },
  { tube: hex('#ffd890'), glow: shade(C.amber, 0.45), light: [1.5, 0.9, 0.35] },
];
const DOOR_COL = { dash: [255, 90, 200], climb: [90, 230, 210], grapple: [255, 200, 90] };

export function dressRoom(room, themeName = 'market', opts = {}) {
  const th = THEMES[themeName] || THEMES.market;
  const { tw, th: TH, w, h, tiles } = room;
  const T = (x, y) => (x < 0 || y < 0 || x >= tw || y >= TH) ? 1 : tiles[y * tw + x];
  const r = rng(opts.seed || 7);
  const play = createLayer(w, h, ART), front = createLayer(w, h, ART);
  const farP = opts.farP ?? 0.25, midP = opts.midP ?? 0.55;
  const far = farLayer(Math.ceil(W + (w - W) * farP) + 2, Math.ceil(H + (h - H) * farP) + 4);
  const mid = midLayer(Math.ceil(W + (w - W) * midP) + 2, Math.ceil(H + (h - H) * midP) + 4);

  // back wall behind open air (canyons and interiors): dim plaster with a few windows, so tall rooms aren't void
  if (th.backWall) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const n = hash2(x >> 2, y >> 2) * 0.12 + hash2(x, y) * 0.05;
      play.px(x, y, shade(th.back, 0.9 + n));
    }
    for (let y = 24; y < h - 40; y += 56) for (let x = 20; x < w - 30; x += 64) {
      if (T((x + 6) >> 3, (y + 6) >> 3) || r() < 0.35) continue;
      window_(play, x + r.int(-6, 6), y, r() < 0.12, r.int(1, 999));
      if (r() < 0.25) acUnit(play, x + 14, y + 16);
    }
    for (let x = 40; x < w; x += r.int(90, 160)) drainPipe(play, x, 0, h);
  }

  // solids: brick or concrete with a lit wet lip on every walkable top, darker deeper in
  for (let y = 0; y < TH; y++) for (let x = 0; x < tw; x++) {
    const t = T(x, y);
    if (t === 1) {
      const depth = Math.min(4, [1, 2, 3, 4].findIndex((k) => !T(x, y - k) || !T(x, y + k) || !T(x - k, y) || !T(x + k, y)) + 1 || 5);
      for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
        const px = x * TILE + i, py = y * TILE + j;
        const mortar = (py % 4 === 3) || ((px + (py >> 2) % 2 * 4) % 8 === 7);
        const base = mortar ? th.wallDark : shade(th.wall, 0.85 + hash2(px >> 3, py >> 2) * 0.25);
        play.px(px, py, shade(base, Math.max(th.minDepth || 0, 1.05 - depth * 0.16)));
      }
      if (!T(x, y - 1)) { // walkable top
        play.rect(x * TILE, y * TILE, TILE, 1, th.lip);
        play.rect(x * TILE, y * TILE + 1, TILE, 1, shade(th.lip, 0.7));
        play.wet(x * TILE, y * TILE, TILE, 2, 90);
      }
      if (!T(x - 1, y)) play.rect(x * TILE, y * TILE, 1, TILE, shade(th.lip, 0.6));
      if (!T(x + 1, y)) play.rect(x * TILE + TILE - 1, y * TILE, 1, TILE, shade(th.lip, 0.5));
      play.occlude(x * TILE, y * TILE, TILE, TILE);
    } else if (t === 2) { // one-way: fire-escape grating with a lit lip
      const px = x * TILE, py = y * TILE;
      play.rect(px, py, TILE, 1, shade(th.lip, 1.2));
      play.rect(px, py + 1, TILE, 1, hex('#2a2a30'));
      for (let i = 0; i < TILE; i += 2) play.px(px + i, py + 2, hex('#1c1c22'));
      if (x % 3 === 0) play.line(px + 2, py + 3, px + 6, py + 8, C.pole);
      play.wet(px, py, TILE, 1, 70);
    }
  }

  // neon signs at grapple points: a small vertical sign, its tube and a real light
  const lights = (opts.lights || []).slice();
  room.grapplePoints.forEach((g, i) => {
    const n = NEON[(i + (opts.seed || 0)) % 2];
    const sw = 10, sh = 22;
    sign(play, Math.round(g.x - sw / 2), Math.round(g.y - sh / 2), sw, sh, 40 + i * 7, n.tube, n.glow);
    g.w = sw; g.h = sh;
    lights.push({ id: 'sign' + i, x: g.x, y: g.y, radius: 100, r: n.light[0], g: n.light[1], b: n.light[2], haze: 0.9, flicker: i % 3 === 0 ? 0.05 : 0 });
  });
  // a lamp at each checkpoint (warm, low): the safe spots read as lit pockets
  room.checkpoints.forEach((cp, i) => {
    if (i === 0) return;
    play.rect(cp.x - 1, cp.y - 30, 2, 30, C.pole); play.rect(cp.x - 4, cp.y - 32, 8, 2, shade(C.pole, 1.3));
    play.set(cp.x - 2, cp.y - 30, hex('#ffd0a0')); play.set(cp.x + 1, cp.y - 30, hex('#ffd0a0')); play.emit(cp.x - 2, cp.y - 30, 4, 1, 255);
    lights.push({ id: 'cp' + i, x: cp.x, y: cp.y - 28, radius: 70, r: 1.4, g: 0.9, b: 0.5, haze: 0.5, cone: 0.5, dirX: 0, dirY: 1 });
  });
  // laundry and cables across wide air gaps high up (front layer, never on a jump line)
  for (let k = 0; k < Math.floor(w / 300); k++) {
    const x0 = r.int(0, w - 120), y = r.int(8, Math.max(9, Math.floor(h * 0.25)));
    front.cable(x0, y, x0 + r.int(80, 160), y + r.int(-6, 6), r.int(6, 14), hex('#0c0c10'));
  }

  const anim = { t: 0 };
  Object.assign(room, {
    far, mid, play, front, farP, midP,
    ambient: th.ambient, sky: th.sky, indoor: !!th.indoor, lights,
    hooks: {
      ...(room.hooks || {}),
      drawDyn(api, dyn, cam) {
        const t = api.game.time, cx = Math.round(cam.x), cy = Math.round(cam.y);
        // live wires on hazards: a dark cable with crawling sparks
        for (const z of room.hazards) {
          const sx = z.x - cx, sy = z.y - cy;
          if (sx < -8 || sx > W || sy < -8 || sy > H) continue;
          if (z.off) continue; // its breaker is off: the wall is dead
          if (z.arc) { // live arcs: jagged blue-white bolts flickering top to bottom of the tile (Dec 4: roll through)
            for (let k = 0; k < 2; k++) {
              const fr = Math.floor(t * 24) + k * 7; let ax = sx + 1 + Math.floor(hash2(z.x + k, fr) * (z.w - 2));
              for (let j = 0; j < z.h; j++) {
                ax += hash2(z.x + j, fr + j) < 0.33 ? -1 : hash2(z.x + j, fr + j) > 0.66 ? 1 : 0;
                const c = hash2(ax, fr + j * 3) > 0.7 ? [255, 255, 255] : [120, 200, 255];
                dyn.px(ax, sy + j, c); dyn.aux(ax, sy + j, 0, 255);
              }
            }
            continue;
          }
          for (let i = 0; i < z.w; i++) {
            const wy = sy + 2 + Math.round(Math.sin((z.x + i) * 0.7) * 1);
            dyn.px(sx + i, wy, [24, 22, 30]);
            if (hash2(z.x + i, Math.floor(t * 20)) > 0.86) { dyn.px(sx + i, wy - 1, [255, 240, 140]); dyn.aux(sx + i, wy - 1, 0, 255); }
          }
        }
        // ability shutters: closed until Kit has the ability, marked with that ability's color
        for (const d of room.doors || []) {
          if (d.open) continue;
          const col = DOOR_COL[d.ability] || [200, 200, 200];
          for (const [x, y] of d.cells) {
            const sx = x * TILE - cx, sy = y * TILE - cy;
            if (sx < -8 || sx > W || sy < -8 || sy > H) continue;
            for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) dyn.px(sx + i, sy + j, j % 3 === 0 ? [40, 42, 50] : [70, 72, 82]);
            if ((x + y) % 2 === 0) { dyn.px(sx + 3, sy + 3, col); dyn.px(sx + 4, sy + 4, col); dyn.aux(sx + 3, sy + 3, 0, 200); dyn.aux(sx + 4, sy + 4, 0, 200); }
          }
        }
        if (opts.drawDyn) opts.drawDyn(api, dyn, cam);
      },
    },
  });
  return room;
}
