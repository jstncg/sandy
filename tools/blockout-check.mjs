#!/usr/bin/env node
// Checks every ASCII room blockout in docs/blockouts/: format, exits, links between rooms, and a coarse
// reachability search per room (can a player with the declared abilities reach every exit and pickup?).
// No dependencies. Usage: node tools/blockout-check.mjs [roomId ...]   (exit code 1 on any failure)
//
// Movement model (from docs/MOVEMENT.md, in tiles; deliberately a little conservative):
//   body 1 wide x 2 tall. Jump = 5 rising steps (each up 1, side 0..1), then falling steps (side 0..1 for the
//   first 5, then side 1 every other step) -> 5 up, 10 across on the flat. Tap jumps: a rise can be cut any step.
//   Wall jump: 3 forced steps away + 1 more rising step + 1 apex step; cannot re-grab a wall on the side just left
//   until grounded or on the other side -> chains between walls about 3..8 apart, no single-wall climbing.
//   Dash (Dash Boots): once per air time. Refills on ground and hook only (a wall does NOT refill it here: with a
//   wall refill, up-dash + re-grab climbs any wall, which would break every climb gate). 7 sideways, 4 up, 7 down, 4x4 diag up,
//   5x5 diag down. A ground dash runs through 1-tile-high gaps. Jump out of any on-ground cell of a ground dash.
//   Climb (Grip Gloves): up a wall 9 tiles per grab, mantle onto the top, climb-jump (5 up) off the wall.
//   Grapple (Kite Hook): to any S within 20 tiles (head to sign) in clear line of sight; hang 2-3 tiles below,
//   swing up to 4 tiles either side, let go with a full jump. Refills the dash.
// Calibration (flat test rooms, Dec 2): no abilities clears a 5-high ledge (not 6) and a 9-wide gap (not 10);
// dash: 13 high (jump, wall jump off the ledge face, up-dash) and a 17-wide gap; dash + climb: 19 high.
// Header lines: # room, # size WxH, # exits 1=<room>:<entry>[gate] ... (or 1=end), # doors D=<ability>|none,
// # arrive <exit digit or P> <abilities>. Gated exits must be reachable with all abilities and are reported as a
// "gate leak" warning when reachable without the gate. DUMP=<room>[:<exit>] prints the coverage map.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = process.env.BLOCKOUT_DIR || path.join(ROOT, 'docs', 'blockouts');
const LEGEND = new Set('#=.^SPCELBGH$~D0123456789'.split(''));
const AB = { dash: 1, climb: 2, grapple: 4, hook: 4 };
const ABNAME = (m) => ['dash', 'climb', 'grapple'].filter((n, i) => m & (1 << i)).join('+') || 'none';
const PICK = { B: 1, G: 2, H: 4 };

function parseAbilities(s) {
  let m = 0;
  for (const t of (s || '').split(/[,+ ]+/).filter(Boolean)) {
    if (t === 'none') continue;
    if (!(t in AB)) throw new Error(`unknown ability "${t}"`);
    m |= AB[t];
  }
  return m;
}

function parseFile(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/\r/g, '');
  const lines = text.split('\n');
  const errors = [];
  const sep = lines.findIndex((l) => l.trim() === '---');
  if (sep < 0) return { errors: ['no "---" line after the header'] };
  const header = {};
  for (const l of lines.slice(0, sep)) {
    const m = l.match(/^#\s*([a-z]+)\s*:\s*(.*)$/);
    if (m) header[m[1]] = m[2].trim();
  }
  let end = lines.indexOf('---', sep + 1);
  if (end < 0) end = lines.length;
  const grid = lines.slice(sep + 1, end).filter((l, i, a) => !(l === '' && i === a.length - 1));
  for (const k of ['room', 'size', 'exits', 'doors', 'arrive']) if (!header[k]) errors.push(`header "# ${k}:" missing`);
  const room = { id: header.room, header, grid, errors, file };
  if (errors.length) return room;
  const [w, h] = header.size.split('x').map(Number);
  room.w = w; room.h = h;
  if (grid.length !== h) errors.push(`grid has ${grid.length} rows, header says ${h}`);
  grid.forEach((row, y) => {
    if (row.length !== w) errors.push(`row ${y} has ${row.length} chars, header says ${w}`);
    for (let x = 0; x < row.length; x++) if (!LEGEND.has(row[x])) errors.push(`bad char "${row[x]}" at ${x},${y}`);
  });
  // exits: "1=room:2 2=room:1[climb] 3=end"
  room.exits = {};
  for (const tok of header.exits.split(/\s+/).filter(Boolean)) {
    const m = tok.match(/^(\d)=([a-z0-9_]+)(?::(\d))?(?:\[([a-z+,]+)\])?$/);
    if (!m) { errors.push(`bad exit token "${tok}"`); continue; }
    try { room.exits[m[1]] = { to: m[2], entry: m[3], gate: parseAbilities(m[4]) }; } catch (e) { errors.push(e.message); }
  }
  room.doorAbility = 0;
  if (header.doors !== 'none') {
    const m = header.doors.match(/^D=([a-z]+)$/);
    if (!m) errors.push(`bad doors line "${header.doors}"`);
    else try { room.doorAbility = parseAbilities(m[1]); } catch (e) { errors.push(e.message); }
  }
  const am = header.arrive.match(/^(\w)\s+(.+)$/);
  if (!am) errors.push(`bad arrive line "${header.arrive}" (want "<exit digit or P> <abilities>")`);
  else { room.arriveAt = am[1]; try { room.arriveAb = parseAbilities(am[2]); } catch (e) { errors.push(e.message); } }
  if (errors.length) return room;
  // digit zones
  room.zones = {};
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = grid[y][x];
    if (c >= '0' && c <= '9') {
      (room.zones[c] ||= []).push([x, y]);
      if (!(x === 0 || y === 0 || x === w - 1 || y === h - 1)) errors.push(`exit ${c} cell ${x},${y} is not on the room edge`);
    }
    if (c === 'D' && !room.doorAbility) errors.push(`door D at ${x},${y} but "# doors: none"`);
  }
  for (const d of Object.keys(room.exits)) if (!room.zones[d]) errors.push(`exit ${d} listed in header but not in grid`);
  for (const d of Object.keys(room.zones)) if (!room.exits[d]) errors.push(`exit ${d} in grid but not in header`);
  for (const [d, cells] of Object.entries(room.zones)) {
    const edges = new Set(cells.map(([x, y]) => (x === 0 ? 'L' : x === w - 1 ? 'R' : y === 0 ? 'T' : 'B')));
    if (edges.size !== 1) errors.push(`exit ${d} spans more than one edge`);
    room.zones[d].edge = [...edges][0];
  }
  return room;
}

// ---------- reachability ----------
// modes: 0 ground | air: 1 + ((phase*2 + d)*3 + wj)  phases 0..16 | wall: 103 + (side*10 + stam)*2 + d | 143 hang
const NPH = 17, R0 = 0, WJ0 = 5, F0 = 10, FD0 = 15, FD1 = 16;
const AIR = (ph, d, wj) => 1 + (ph * 2 + d) * 3 + wj;
const WALL = (side, st, d) => 103 + ((side > 0 ? 1 : 0) * 10 + st) * 2 + d;
const HANG = 143, NM = 144;

function search(room, abil, starts) {
  const { w, h, grid } = room;
  const N = w * h;
  const kind = new Uint8Array(N); // 0 empty, 1 solid, 2 oneway, 3 hazard
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = grid[y][x];
    kind[y * w + x] = c === '#' ? 1 : c === 'D' ? ((abil & room.doorAbility) ? 0 : 1) : c === '=' ? 2 : c === '^' ? 3 : 0;
  }
  const K = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 1 : kind[y * w + x]);
  const solid = (x, y) => K(x, y) === 1;
  const free = (x, y) => { const k = K(x, y); return k === 0 || k === 2; };
  const clear = (x, y) => free(x, y) && free(x, y - 1);
  const low = (x, y) => free(x, y) && !free(x, y - 1) && K(x, y - 1) !== 3;
  const support = (x, y) => { const k = K(x, y + 1); return k === 1 || k === 2; };
  const contact = (x, y, s) => solid(x + s, y) || solid(x + s, y - 1);
  const hasDash = abil & 1, hasClimb = abil & 2, hasHook = abil & 4;

  const signs = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (grid[y][x] === 'S') {
    let hy = -1;
    for (const dy of [3, 2, 4, 1]) if (clear(x, y + dy)) { hy = y + dy; break; }
    if (hy >= 0) signs.push([x, y, hy]);
  }
  const los = (x0, y0, x1, y1) => {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, x = x0, y = y0;
    for (;;) {
      if (x === x1 && y === y1) return true;
      if (!(x === x0 && y === y0) && solid(x, y)) return false;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  };

  const seen = new Uint8Array(N * NM);
  const cover = new Uint8Array(N);
  const q = new Int32Array(N * NM);
  let qh = 0, qt = 0;
  const push = (x, y, m) => {
    if (x < 0 || y < 1 || x >= w || y >= h) return;
    const i = (y * w + x) * NM + m;
    if (seen[i]) return;
    seen[i] = 1; q[qt++] = i;
    cover[y * w + x] = 1; cover[(y - 1) * w + x] = 1;
  };
  const diagOk = (x, y, nx, ny) => clear(nx, ny) && (nx === x || ny === y || clear(nx, y) || clear(x, ny));

  const dash = (x, y, fromGround, wjIn = 0) => {
    if (!hasDash) return;
    const dirs = [[1, 0, 7], [-1, 0, 7], [0, -1, 4], [0, 1, 7], [1, -1, 4], [-1, -1, 4], [1, 1, 5], [-1, 1, 5]];
    for (const [dx, dy, n] of dirs) {
      let cx = x, cy = y, lastClear = null, steps = 0;
      const horizGround = fromGround && dy === 0;
      while (steps < n + (horizGround ? 3 : 0)) {
        const nx = cx + dx, ny = cy + dy;
        const ok = horizGround ? (clear(nx, ny) || low(nx, ny)) : (dx && dy ? diagOk(cx, cy, nx, ny) : clear(nx, ny));
        if (!ok) break;
        cx = nx; cy = ny; steps++;
        cover[cy * w + cx] = 1;
        if (clear(cx, cy)) {
          if (steps <= n) lastClear = [cx, cy];
          cover[(cy - 1) * w + cx] = 1;
          if (horizGround && support(cx, cy) && steps <= n) push(cx, cy, AIR(R0, 0, 0)); // dash-jump
        } else if (steps >= n) continue; // still in a low gap: carry up to 3 more
        if (steps >= n && clear(cx, cy)) { lastClear = [cx, cy]; break; }
      }
      if (lastClear) push(lastClear[0], lastClear[1], AIR(F0, 0, wjIn));
    }
  };
  const grapple = (x, y) => {
    if (!hasHook) return;
    for (let i = 0; i < signs.length; i++) {
      const [sx, sy] = signs[i];
      const ddx = sx - x, ddy = sy - (y - 1);
      if (ddx * ddx + ddy * ddy > 400) continue;
      if (!los(x, y - 1, sx, sy)) continue;
      const j = (signs[i][2] * w + sx) * NM + HANG;
      if (!seen[j]) { seen[j] = 1; q[qt++] = j; cover[signs[i][2] * w + sx] = 1; cover[(signs[i][2] - 1) * w + sx] = 1; }
    }
  };

  for (const [x, y, m] of starts) push(x, y, m);
  while (qh < qt) {
    const i = q[qh++];
    const m = i % NM, c = (i - m) / NM, x = c % w, y = (c - x) / w;
    if (m === 0) { // ground
      for (const s of [-1, 1]) {
        if (clear(x + s, y)) push(x + s, y, support(x + s, y) ? 0 : AIR(F0, 1, 0));
        if (hasClimb && contact(x, y, s)) push(x, y, WALL(s, 9, 1));
      }
      push(x, y, AIR(R0, 1, 0));
      if (K(x, y + 1) === 2 && clear(x, y + 1)) push(x, y + 1, AIR(F0, 1, 0));
      dash(x, y, true); grapple(x, y);
    } else if (m < 103) {
      const a = m - 1, wj = a % 3, d = ((a - wj) / 3) % 2, ph = ((a - wj) / 3 - d) / 2;
      const rising = ph < F0;
      if (!rising && support(x, y)) { push(x, y, 0); continue; }
      for (const s of [-1, 1]) {
        if (contact(x, y, s) && !(wj === 1 && s < 0) && !(wj === 2 && s > 0) && free(x, y) && free(x, y - 1)) push(x, y, WALL(s, hasClimb ? 9 : 0, d));
      }
      if (d) dash(x, y, false, wj);
      grapple(x, y);
      const away = wj === 1 ? 1 : wj === 2 ? -1 : 0;
      if (ph < 5) { // jump rise
        let moved = false;
        for (const dx of [-1, 0, 1]) if (diagOk(x, y, x + dx, y - 1)) { push(x + dx, y - 1, AIR(ph === 4 ? F0 : ph + 1, d, wj)); moved = true; }
        push(x, y, AIR(F0, d, wj));
        if (!moved) continue;
      } else if (ph < F0) { // wall jump
        const k = ph - WJ0, nextPh = k === 4 ? F0 : ph + 1;
        if (k <= 2) {
          if (diagOk(x, y, x + away, y - 1)) push(x + away, y - 1, AIR(nextPh, d, wj));
          else if (clear(x, y - 1)) push(x, y - 1, AIR(nextPh, d, wj));
          else push(x, y, AIR(F0, d, wj));
        } else if (k === 3) {
          for (const dx of [0, away]) if (diagOk(x, y, x + dx, y - 1)) push(x + dx, y - 1, AIR(nextPh, d, wj));
          push(x, y, AIR(F0, d, wj));
        } else {
          for (const dx of [0, away]) if (clear(x + dx, y)) push(x + dx, y, AIR(F0, d, wj));
        }
      } else { // falling
        const dxs = ph === FD1 ? [0] : [-1, 0, 1];
        const next = ph < F0 + 4 ? ph + 1 : ph === F0 + 4 ? FD0 : ph === FD0 ? FD1 : FD0;
        for (const dx of dxs) if (diagOk(x, y, x + dx, y + 1)) push(x + dx, y + 1, AIR(next, d, wj));
      }
    } else if (m < HANG) { // wall
      const b = (m - 103) >> 1, wd = (m - 103) & 1, side = b >= 10 ? 1 : -1, st = b % 10;
      if (!contact(x, y, side)) { push(x, y, AIR(F0, wd, 0)); continue; }
      if (support(x, y)) push(x, y, 0);
      push(x, y, AIR(WJ0, wd, side < 0 ? 1 : 2));
      if (clear(x, y + 1)) push(x, y + 1, contact(x, y + 1, side) ? WALL(side, st, wd) : AIR(F0, wd, 0));
      if (hasClimb) {
        if (st > 0 && clear(x, y - 1) && contact(x, y - 1, side)) push(x, y - 1, WALL(side, st - 1, wd));
        if (solid(x + side, y) && clear(x + side, y - 1)) push(x + side, y - 1, 0); // mantle
        if (solid(x + side, y + 1) && !solid(x + side, y) && clear(x + side, y)) push(x + side, y, 0);
        push(x, y, AIR(R0, wd, side < 0 ? 1 : 2)); // climb-jump straight up
      }
      if (wd) dash(x, y, false, side < 0 ? 1 : 2);
      grapple(x, y);
    } else { // hang below a sign
      if (support(x, y)) push(x, y, 0);
      for (const dir of [-1, 1]) for (let o = 0; o <= 4; o++) {
        const nx = x + dir * o;
        if (!clear(nx, y)) break;
        push(nx, y, AIR(R0, 1, 0)); push(nx, y, AIR(F0, 1, 0));
      }
      dash(x, y, false); grapple(x, y);
    }
  }
  return cover;
}

function spawnFor(room, digit) {
  const { w, h, grid } = room;
  if (digit === 'P') {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (grid[y][x] === 'P') return [[x, y, AIR(F0, 1, 0)]];
    return null;
  }
  const cells = room.zones[digit];
  if (!cells) return null;
  const edge = cells.edge;
  if (edge === 'L' || edge === 'R') {
    const x = edge === 'L' ? 1 : w - 2;
    const y = Math.max(...cells.map((c) => c[1]));
    return [[x, y, AIR(F0, 1, 0)], [edge === 'L' ? 0 : w - 1, y, AIR(F0, 1, 0)]];
  }
  const xs = cells.map((c) => c[0]).sort((a, b) => a - b);
  const out = [];
  for (const x of xs) out.push(edge === 'T' ? [x, 2, AIR(F0, 1, 0)] : [x, h - 1, AIR(R0, 1, 0)]);
  return out;
}

function targets(room) {
  const t = [];
  for (const [d, cells] of Object.entries(room.zones)) t.push({ name: `exit ${d}`, digit: d, cells, gate: room.exits[d].gate });
  for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) {
    const c = room.grid[y][x];
    if ('BGH$C'.includes(c)) t.push({ name: `${c}@${x},${y}`, ch: c, cells: [[x, y]], gate: 0 });
  }
  return t;
}
const hit = (cover, room, tg) => tg.cells.some(([x, y]) => cover[y * room.w + x]);

function runWithPickups(room, abil, starts) {
  let cover = search(room, abil, starts);
  for (let guard = 0; guard < 4; guard++) {
    let gained = 0, from = null;
    for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) {
      const c = room.grid[y][x];
      if (PICK[c] && !(abil & PICK[c]) && cover[y * room.w + x]) { gained |= PICK[c]; from = [x, y]; }
    }
    if (!gained) break;
    abil |= gained;
    const more = search(room, abil, [[from[0], from[1], AIR(F0, 1, 0)], ...starts]);
    for (let i = 0; i < cover.length; i++) cover[i] |= more[i];
  }
  return { cover, abil };
}

function dump(r, cover) {
  for (let y = 0; y < r.h; y++) {
    let s = '';
    for (let x = 0; x < r.w; x++) { const c = r.grid[y][x]; s += cover[y * r.w + x] && c === '.' ? '+' : c; }
    console.log(String(y).padStart(3) + ' ' + s);
  }
}

// ---------- main ----------
const only = process.argv.slice(2);
const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.txt')).sort();
const rooms = {};
let fail = false;
for (const f of files) {
  const r = parseFile(path.join(DIR, f));
  rooms[r.id || f] = r;
}
for (const r of Object.values(rooms)) {
  if (only.length && !only.includes(r.id)) continue;
  const errs = [...r.errors], warns = [];
  if (!errs.length) {
    for (const [d, ex] of Object.entries(r.exits)) {
      if (ex.to === 'end') continue;
      const o = rooms[ex.to];
      if (!o) { errs.push(`exit ${d} goes to unknown room "${ex.to}"`); continue; }
      if (!o.exits || !o.exits[ex.entry]) { errs.push(`exit ${d} -> ${ex.to}:${ex.entry}, which has no exit ${ex.entry}`); continue; }
      const back = o.exits[ex.entry];
      if (back.to !== r.id || back.entry !== d) warns.push(`exit ${d} -> ${ex.to}:${ex.entry}, but that exit leads to ${back.to}:${back.entry}`);
    }
  }
  const lines = [];
  if (!errs.length) {
    const tg = targets(r);
    const t0 = Date.now();
    // 1) first arrival with the declared abilities
    const st = spawnFor(r, r.arriveAt);
    if (!st) errs.push(`arrive point ${r.arriveAt} not found`);
    else {
      const { cover, abil } = runWithPickups(r, r.arriveAb, st);
      if (process.env.DUMP === r.id) dump(r, cover);
      const miss = tg.filter((t) => !(t.gate & ~abil) && t.ch !== '$' && !hit(cover, r, t)).map((t) => t.name);
      if (miss.length) errs.push(`arrive ${r.arriveAt} with ${ABNAME(r.arriveAb)}: cannot reach ${miss.join(', ')}`);
      const leak = tg.filter((t) => (t.gate & ~abil) && hit(cover, r, t)).map((t) => t.name);
      if (leak.length) warns.push(`gate leak: ${leak.join(', ')} reachable with only ${ABNAME(abil)}`);
      const coins = tg.filter((t) => t.ch === '$');
      const got = coins.filter((t) => hit(cover, r, t)).length;
      lines.push(`arrive ${r.arriveAt} [${ABNAME(r.arriveAb)}${abil !== r.arriveAb ? ' -> ' + ABNAME(abil) : ''}]: ` +
        `${tg.filter((t) => !t.ch || t.ch !== '$').filter((t) => hit(cover, r, t)).length}/${tg.filter((t) => t.ch !== '$').length} targets, coins ${got}/${coins.length}`);
    }
    // 2) every exit as an entry, all abilities: everything must be reachable (loops and backtracking)
    for (const d of Object.keys(r.zones)) {
      if (r.exits[d].to === 'end') continue;
      const { cover } = runWithPickups(r, 7, spawnFor(r, d));
      if (process.env.DUMP === r.id + ':' + d) dump(r, cover);
      const miss = tg.filter((t) => !hit(cover, r, t)).map((t) => t.name);
      if (miss.length) errs.push(`from exit ${d} with all abilities: cannot reach ${miss.join(', ')}`);
    }
    lines.push(`${Date.now() - t0} ms`);
  }
  if (errs.length) fail = true;
  console.log(`${errs.length ? 'FAIL' : 'PASS'}  ${r.id}  ${r.w}x${r.h}  ${lines.join('  ')}`);
  for (const e of errs.slice(0, 12)) console.log(`      error: ${e}`);
  for (const e of warns) console.log(`      warn:  ${e}`);
}
process.exit(fail ? 1 : 0);
