// Floors of small restart zones (Katana Zero rooms). Pure helpers: main.js owns the game state and calls these.
// Contract: docs/ZONES-SPEC.md section 2. Floor data: src/game/floors/floor<N>.js (section 1).
import { TILE, W, H, clamp } from '../engine/core.js';
import { SOLID } from './world.js';
import { FLOORS, TRAINING } from './floors/index.js';
import * as EN from './enemies.js';

export { FLOORS, TRAINING };
export const TEAL = [90, 230, 220]; // reserved for gates, exits and "go here" (study rec 24)

export function getFloor(n) { if (n === 0) return TRAINING; return FLOORS.find((f) => f && f.id === n) || FLOORS[n - 1] || null; }
export function zoneIndex(floor, id) { const i = floor.zones.findIndex((z) => z.id === id); return i < 0 ? 0 : i; }

// Turrets (and anything enemies.js says) don't count for clear-all.
export function countsForClear(e) {
  if (typeof EN.countsForClear === 'function') return !!EN.countsForClear(e);
  return e.kind !== 'turret';
}
// 'parry' | 'block' | null: a frontal slash bounces off a parry thug or a brute's shield (spec section 4).
export function slashBlockedBy(e, p) { return typeof EN.slashBlockedBy === 'function' ? EN.slashBlockedBy(e, p) : null; }

export const counted = (enemies, zoneId) => enemies.filter((e) => e.zone === zoneId && countsForClear(e));
export const aliveCount = (enemies, zoneId) => counted(enemies, zoneId).filter((e) => !e.dead).length;

// Gate: a tile rect written as SOLID into room.tiles while closed. closeGate returns the saved tiles; openGate
// restores them (a gate drawn over solid tiles stays solid, everything else goes back to what it was, normally EMPTY).
export function gateCells(g) {
  const out = [];
  for (let ty = g.ty; ty < g.ty + (g.th || 1); ty++) for (let tx = g.tx; tx < g.tx + (g.tw || 1); tx++) out.push([tx, ty]);
  return out;
}
export function closeGate(room, g) {
  const saved = [];
  for (const [tx, ty] of gateCells(g)) {
    if (tx < 0 || ty < 0 || tx >= room.tw || ty >= room.th) continue;
    const i = ty * room.tw + tx;
    saved.push([i, room.tiles[i]]);
    room.tiles[i] = SOLID;
  }
  return saved;
}
export function openGate(room, saved) { for (const [i, v] of saved || []) room.tiles[i] = v; }
export function gateRect(g) { return { x0: g.tx * TILE, y0: g.ty * TILE, x1: (g.tx + (g.tw || 1)) * TILE, y1: (g.ty + (g.th || 1)) * TILE }; }

// Kit's feet (x, y) inside a px rect, with a little slack on y so a rect that ends at the floor still triggers.
export function inRect(p, r) { return p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 - 1 && p.y - (p.h || 14) <= r.y1 + 1; }

// Camera target clamped inside the zone box (centred when the box is smaller than a screen), then inside the room.
export function clampCam(cx, cy, box, room) {
  let x = cx, y = cy;
  if (box) {
    x = box.x1 - box.x0 <= W ? (box.x0 + box.x1) / 2 - W / 2 : clamp(x, box.x0, box.x1 - W);
    y = box.y1 - box.y0 <= H ? (box.y0 + box.y1) / 2 - H / 2 : clamp(y, box.y0, box.y1 - H);
  }
  return { x: clamp(x, 0, Math.max(0, room.w - W)), y: clamp(y, 0, Math.max(0, room.h - H)) };
}

export function fmtTime(s) {
  const m = Math.floor(s / 60), r = s - m * 60;
  return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1);
}
