// Room model: tile collision, actor movement, line of sight, and how lit a point is (for stealth).
import { TILE } from '../engine/core.js';

export const EMPTY = 0, SOLID = 1, ONEWAY = 2;

export function parseTiles(rows) {
  const h = rows.length, w = rows[0].length;
  const tiles = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = rows[y][x];
    tiles[y * w + x] = c === '#' ? SOLID : c === '=' ? ONEWAY : EMPTY;
  }
  return { w, h, tiles };
}

export function tileAt(room, tx, ty) {
  if (tx < 0 || tx >= room.tw) return SOLID;
  if (ty < 0) return EMPTY;
  if (ty >= room.th) return SOLID;
  return room.tiles[ty * room.tw + tx];
}
export const solidAtPx = (room, x, y) => tileAt(room, Math.floor(x / TILE), Math.floor(y / TILE)) === SOLID;

// Axis-separated AABB movement. Actor: {x, y (feet center/bottom), w, h, vx, vy, onGround, dropThrough}
export function moveX(room, a, dx) {
  if (dx === 0) return false;
  const stepDir = Math.sign(dx);
  let remaining = Math.abs(dx);
  while (remaining > 0) {
    const s = Math.min(1, remaining) * stepDir;
    const nx = a.x + s;
    const left = nx - a.w / 2, right = nx + a.w / 2 - 0.001;
    const top = a.y - a.h, bottom = a.y - 0.001;
    const edge = s > 0 ? right : left;
    let blocked = false;
    for (let ty = Math.floor(top / TILE); ty <= Math.floor(bottom / TILE); ty++) {
      if (tileAt(room, Math.floor(edge / TILE), ty) === SOLID) { blocked = true; break; }
    }
    if (blocked) return true;
    a.x = nx;
    remaining -= Math.abs(s);
  }
  return false;
}

export function moveY(room, a, dy) {
  if (dy === 0) return false;
  const stepDir = Math.sign(dy);
  let remaining = Math.abs(dy);
  while (remaining > 0) {
    const s = Math.min(1, remaining) * stepDir;
    const ny = a.y + s;
    const left = a.x - a.w / 2, right = a.x + a.w / 2 - 0.001;
    let blocked = false;
    if (s > 0) {
      const ty = Math.floor((ny - 0.001) / TILE);
      const prevTy = Math.floor((a.y - 0.001) / TILE);
      for (let tx = Math.floor(left / TILE); tx <= Math.floor(right / TILE); tx++) {
        const t = tileAt(room, tx, ty);
        if (t === SOLID) { blocked = true; break; }
        if (t === ONEWAY && ty !== prevTy && !a.dropThrough) { blocked = true; break; }
      }
    } else {
      const ty = Math.floor((ny - a.h) / TILE);
      for (let tx = Math.floor(left / TILE); tx <= Math.floor(right / TILE); tx++) {
        if (tileAt(room, tx, ty) === SOLID) { blocked = true; break; }
      }
    }
    if (blocked) { // close the sub-pixel gap to the contact (a fast fall from a fractional y stopped 0.5 px above a floor, not grounded)
      const c = s > 0 ? Math.floor((ny - 0.001) / TILE) * TILE : (Math.floor((ny - a.h) / TILE) + 1) * TILE + a.h;
      if (s > 0 ? c > a.y && c <= ny : c < a.y && c >= ny) a.y = c;
      return true;
    }
    a.y = ny;
    remaining -= Math.abs(s);
  }
  return false;
}

export function overlapsSolid(room, x, y, w, h) {
  for (let ty = Math.floor((y - h) / TILE); ty <= Math.floor((y - 0.001) / TILE); ty++)
    for (let tx = Math.floor((x - w / 2) / TILE); tx <= Math.floor((x + w / 2 - 0.001) / TILE); tx++)
      if (tileAt(room, tx, ty) === SOLID) return true;
  return false;
}

export function onGround(room, a) {
  const y = a.y + 0.5;
  for (const x of [a.x - a.w / 2 + 0.5, a.x + a.w / 2 - 0.5]) {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    const t = tileAt(room, tx, ty);
    if (t === SOLID) return true;
    if (t === ONEWAY && Math.abs(a.y - ty * TILE) < 1.01 && !a.dropThrough) return true;
  }
  return false;
}

export function lineOfSight(room, x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.ceil(d / 4);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (solidAtPx(room, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
  }
  return true;
}

// Same falloff as the shader, so what looks lit is what enemies can see.
export function lightLevel(room, lights, x, y) {
  let v = 0;
  for (const l of lights) {
    const dx = x - l.x, dy = y - l.y, d = Math.hypot(dx, dy);
    let f = Math.max(0, 1 - d / l.radius); f *= f;
    if (f <= 0) continue;
    if (l.cone !== undefined && l.cone > -0.5) {
      const c = (dx * l.dirX + dy * l.dirY) / (d || 1);
      f *= Math.min(1, Math.max(0, (c - l.cone) / 0.12));
    }
    if (f <= 0) continue;
    if (l.shadow !== false && !lineOfSight(room, x, y, l.x, l.y)) f *= 0.12;
    v += f * (0.3 * l.r + 0.5 * l.g + 0.2 * l.b);
  }
  return v;
}
