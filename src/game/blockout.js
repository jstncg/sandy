// Blockout baker: turns a docs/blockouts/<room>.txt ASCII grid into a room's gameplay data. District builders call
// bakeBlockout(text) and add the art layers (far, mid, play, front, lights) on top. One char = one 8 px tile.
// Legend: # solid  = one-way  . air  ^ hazard  z live arcs (only a roll passes)  Z switchable fence (kills even a roll; a breaker linked to 'fence' turns it off)  S grapple sign point  P start  C checkpoint  E enforcer  L lookout
// B Dash Boots  G Grip Gloves  H Kite Hook  $ coin bag  ~ puddle  0-9 exit zones  D ability door (header: doors).
import { TILE } from '../engine/core.js';
import { parseTiles } from './world.js';

const ABILITY_PICKUP = { B: 'boots', G: 'gloves', H: 'hook' };

export function bakeBlockout(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const head = {}, foot = [];
  let i = 0;
  for (; i < lines.length && lines[i].trim() !== '---'; i++) {
    const m = lines[i].match(/^#\s*(\w+)\s*:\s*(.*)$/);
    if (m) head[m[1].toLowerCase()] = m[2].trim();
  }
  i++;
  const grid = [];
  for (; i < lines.length && lines[i].trim() !== '---'; i++) if (lines[i].length) grid.push(lines[i]);
  for (i++; i < lines.length; i++) foot.push(lines[i]);
  const tw = Math.max(...grid.map((r) => r.length)), th = grid.length;
  const rows = grid.map((r) => r.padEnd(tw, '.'));
  const at = (x, y) => (y >= 0 && y < th && x >= 0 && x < tw ? rows[y][x] : '#');

  // exits header: "1=roofs:2 3=market:1"
  const exitTo = {};
  for (const part of (head.exits || '').split(/\s+/)) {
    const m = part.match(/^(\d)=([\w-]+)(?::(\w+))?(?:\[\w+\])?$/);
    if (m) exitTo[m[1]] = { to: m[2], entry: m[3] || null };
  }
  const doorAbility = {};
  for (const part of (head.doors || '').split(/[\s,]+/)) {
    const m = part.match(/^(\w)=(\w+)$/); if (m) doorAbility[m[1]] = m[2];
  }

  // collision: D doors are solid until opened; everything that isn't # = D is air for collision
  const collRows = rows.map((r) => r.replace(/[^#=D]/g, '.').replace(/D/g, '#'));
  const { tiles } = parseTiles(collRows);

  const room = {
    id: head.room, name: head.name || head.room, district: head.district || null,
    tw, th, w: tw * TILE, h: th * TILE, tiles, rows,
    entries: {}, exits: [], checkpoints: [], enemies: [], pickups: [], grapplePoints: [],
    hazards: [], doors: [], puddles: [], hides: [], splashLines: [], drips: [], notes: foot.join('\n'),
  };
  const feet = (x, y) => { // the floor under tile (x, y): the first solid or one-way tile at or below it
    let yy = y; while (yy < th && at(x, yy + 1) !== '#' && at(x, yy + 1) !== '=' && at(x, yy + 1) !== 'D') yy++;
    return (yy + 1) * TILE;
  };
  const seen = new Set();
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const c = rows[y][x], px = x * TILE + TILE / 2;
    if (c === 'P') room.start = { x: px, y: feet(x, y) };
    else if (c === 'C') room.checkpoints.push({ x: px, y: feet(x, y) });
    else if (c === 'E' || c === 'L') {
      // patrol the floor run it stands on, stopping short of edges and walls
      const fy = feet(x, y), ty = fy / TILE - 1;
      let a = x, b = x;
      while (a > 0 && at(a - 1, ty) !== '#' && (at(a - 1, ty + 1) === '#' || at(a - 1, ty + 1) === '=')) a--;
      while (b < tw - 1 && at(b + 1, ty) !== '#' && (at(b + 1, ty + 1) === '#' || at(b + 1, ty + 1) === '=')) b++;
      const span = [a * TILE + 10, (b + 1) * TILE - 10];
      room.enemies.push({ kind: c === 'E' ? 'enforcer' : 'lookout', x: px, y: fy, patrol: span[1] - span[0] > 24 ? span : null,
        face: 1, turnEvery: span[1] - span[0] > 24 ? 0 : 3.5, loot: c === 'E' ? 40 : 25 });
    } else if (ABILITY_PICKUP[c]) room.pickups.push({ kind: 'coins', x: px, y: feet(x, y), amount: 100, big: true }); // all moves start unlocked: old ability spots hold a big bag
    else if (c === '$') room.pickups.push({ kind: 'coins', x: px, y: feet(x, y), amount: 25 });
    else if (c === 'S') room.grapplePoints.push({ x: px, y: y * TILE + TILE / 2, w: 10, h: 10 });
    else if (c === '^') { /* live wire strips: gone (Justin, Dec 4 pm: no hazards but the blue electric arcs) */ }
    else if (c === 'z') room.hazards.push({ x: x * TILE, y: y * TILE, w: TILE, h: TILE, arc: true }); // live arcs (Dec 4): a roll gets through
    else if (c === 'Z') room.hazards.push({ x: x * TILE, y: y * TILE, w: TILE, h: TILE, arc: true, fence: 'fence' }); // an electric wall (Dec 4): off only when its breaker is slashed
    else if (c === '~') room.puddles.push([x * TILE, (x + 1) * TILE]);
    else if (c === 'D' && !seen.has(x + ',' + y)) {
      // one door = one connected block of D tiles
      const cells = [], stack = [[x, y]]; seen.add(x + ',' + y);
      while (stack.length) {
        const [cx, cy] = stack.pop(); cells.push([cx, cy]);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = (cx + dx) + ',' + (cy + dy);
          if (!seen.has(k) && at(cx + dx, cy + dy) === 'D') { seen.add(k); stack.push([cx + dx, cy + dy]); }
        }
      }
      room.doors.push({ cells, ability: doorAbility.D || 'dash', open: false });
    } else if (/\d/.test(c) && !seen.has(x + ',' + y)) {
      const cells = [], stack = [[x, y]]; seen.add(x + ',' + y);
      while (stack.length) {
        const [cx, cy] = stack.pop(); cells.push([cx, cy]);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = (cx + dx) + ',' + (cy + dy);
          if (!seen.has(k) && at(cx + dx, cy + dy) === c) { seen.add(k); stack.push([cx + dx, cy + dy]); }
        }
      }
      const xs = cells.map((q) => q[0]), ys = cells.map((q) => q[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs) + 1, y0 = Math.min(...ys), y1 = Math.max(...ys) + 1;
      const edge = x0 === 0 ? 'left' : x1 === tw ? 'right' : y0 === 0 ? 'top' : 'bottom';
      // exit trigger: a thin strip on the room edge
      const ex = { x0: x0 * TILE, x1: x1 * TILE, y0: y0 * TILE, y1: y1 * TILE };
      // strips are wide enough that Kit's body (6 px wide, 14 tall, stopped by the room edge) always reaches them
      if (edge === 'left') ex.x1 = ex.x0 + 8; else if (edge === 'right') ex.x0 = ex.x1 - 8;
      else if (edge === 'top') ex.y1 = ex.y0 + 24; else ex.y0 = ex.y1 - 8;
      // a hole is often a tile wider than its digits (a smashed grate): reach one tile past each side so Kit never
      // lands on a ledge inside the hole, below the camera, short of the exit
      if (edge === 'top' || edge === 'bottom') { ex.x0 = Math.max(0, ex.x0 - TILE); ex.x1 = Math.min(tw * TILE, ex.x1 + TILE); }
      const dest = exitTo[c] || { to: null, entry: null };
      if (dest.to) room.exits.push({ ...ex, to: dest.to, entry: dest.entry, digit: c, edge });
      // arriving through this digit: stand a little inside the room, on the floor
      const midX = Math.floor((x0 + x1) / 2), inset = 3;
      let ax = midX, ay = Math.max(y0, Math.min(y1 - 1, Math.floor((y0 + y1) / 2)));
      if (edge === 'left') ax = x0 + inset; else if (edge === 'right') ax = x1 - 1 - inset;
      else if (edge === 'bottom') ay = y0 - 4; else ay = y1 + 1;
      if (edge === 'bottom') {
        // coming UP a shaft: pop out on the nearest floor beside the top of the opening, never back over the hole
        const air = (xx, yy) => { const k = at(xx, yy); return k !== '#' && k !== 'D' && k !== '=' && !/\d/.test(k); };
        const solid = (xx, yy) => { const k = at(xx, yy); return k === '#' || k === '='; };
        let best = null;
        for (let yy = y0 - 1; yy > 0 && !best; yy--) {
          if ([...Array(x1 - x0).keys()].every((k) => at(x0 + k, yy) === '#')) break; // shaft closed above
          for (let k = 1; k <= 8 && !best; k++) for (const xx of [x0 - k, x1 - 1 + k]) {
            if (!best && air(xx, yy) && air(xx, yy - 1) && solid(xx, yy + 1)) best = [xx, yy];
          }
        }
        if (best) { room.entries[c] = { x: best[0] * TILE + TILE / 2, y: (best[1] + 1) * TILE, edge }; continue; }
      }
      room.entries[c] = { x: ax * TILE + TILE / 2, y: edge === 'bottom' ? ay * TILE : feet(ax, ay), edge };
    }
  }
  if (!room.start) room.start = Object.values(room.entries)[0] || { x: 40, y: room.h - 40 };
  room.checkpoints.unshift(room.start);
  // rain lands on the top surface of solid runs that are open to the sky
  for (let x = 0; x < tw; x++) for (let y = 0; y < th; y++) {
    const c = rows[y][x];
    if (c === '#' || c === '=') { if (y > 0) room.splashLines.push([x * TILE, (x + 1) * TILE, y * TILE]); break; }
  }
  return room;
}

// Ability doors. Dash doors (grates, half-shut shutters) break when Kit DASHES into them; other doors open as soon as
// Kit has the ability. Called each frame; cheap.
export function updateDoors(room, p, onOpen) {
  for (const d of room.doors || []) {
    if (d.open || !p.abilities[d.ability]) continue;
    if (d.ability === 'dash') {
      if (!(p.dashT > 0)) continue;
      const hit = d.cells.some(([x, y]) => p.x + p.w / 2 + 3 > x * TILE && p.x - p.w / 2 - 3 < (x + 1) * TILE && p.y + 3 > y * TILE && p.y - p.h - 3 < (y + 1) * TILE);
      if (!hit) continue;
    }
    d.open = true;
    for (const [x, y] of d.cells) room.tiles[y * room.tw + x] = 0;
    if (onOpen) onOpen(d);
  }
}
