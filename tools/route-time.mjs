// Route-time bot: the fastest movement-only path through every zone (entry to the exit rect), found by a shortest-time
// search over Kit's REAL controller (player.js, 60 fps): runs, tall and short jumps with mid-air turns, fast falls, walk
// offs, rolls and wall jumps, the same moves as check-reach. Enemies, gates and slashes are ignored, so this is the
// movement floor of a run, for comparing movement tunings (Dec 5: "make things as fast as possible").
// Usage: node tools/route-time.mjs [repoRoot]   (prints seconds per zone and the total)
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.argv[2] || path.join(path.dirname(new URL(import.meta.url).pathname), '..'));
const log = console.log; console.log = console.warn = () => {};
const { ROOMS } = await import(path.join(root, 'src/game/rooms/index.js'));
const { SOLID, ONEWAY } = await import(path.join(root, 'src/game/world.js'));
const { T } = await import(path.join(root, 'src/game/tuning.js'));
const { createPlayer, updatePlayer } = await import(path.join(root, 'src/game/player.js'));
console.log = log;
const TILE = 8, DT = 1 / 60, MAX_F = 170, CAP = 400000, WALK = 8 / T.RUN * 60; // frames to run 8 px
function mkInput(s) {
  let f = 0;
  return { inp: { left: () => s.dir(f) < 0, right: () => s.dir(f) > 0, down: () => !!(s.down && (s.down === 'drop' ? f <= 1 : f >= s.down)), up: () => false,
    jumpPressed: () => s.press.includes(f), jumpHeld: () => s.press.some((p) => f >= p && f < p + (s.hold ?? 30)),
    slashPressed: () => false, rollPressed: () => !!(s.roll && f <= 2) || (typeof s.down === 'number' && f === s.down),
    walkHeld: () => false, slowHeld: () => false, mouse: null }, tick: () => f++ };
}
function scripts(onWall, side) {
  const out = [], D = [-1, 0, 1];
  if (!onWall) {
    for (const d of D) for (const sw of [99, 6, 14, 22]) for (const d2 of (sw === 99 ? [d] : D.filter((x) => x !== d))) for (const hold of [30, 2])
      out.push({ press: [0], hold, dir: (f) => (f < sw ? d : d2) });
    for (const d of [-1, 1]) for (const ff of [14, 24]) out.push({ press: [0], hold: 30, dir: () => d, down: ff }); // jump, then fast fall
    for (const d of [-1, 1]) { out.push({ press: [], dir: () => d }); out.push({ press: [], dir: () => d, down: 4 }); } // walk off (and fast fall)
    out.push({ press: [0], down: 'drop', dir: () => 0 });
    for (const d of [-1, 1]) out.push({ press: [], roll: true, dir: () => d });
  } else {
    for (const d of D) for (const sw of [99, 5, 12, 20]) for (const d2 of (sw === 99 ? [d] : D.filter((x) => x !== d))) out.push({ press: [0], dir: (f) => (f < sw ? d : d2) });
    out.push({ press: [], dir: () => -side });
  }
  return out;
}
const hazardHit = (room, p) => (room.hazards || []).some((z) => !z.fence && !(z.arc && p.roll > 0) && !z.off && p.x + p.w / 2 > z.x && p.x - p.w / 2 < z.x + z.w && p.y > z.y && p.y - p.h < z.y + z.h);
function route(room, start, inBox, next) {
  const inNext = (p) => p.x >= next.x0 && p.x <= next.x1 && p.y - 7 >= next.y0 && p.y - 7 <= next.y1;
  const best = new Map(), heap = [];
  const key = (st) => (st.wall ? 'w' + st.wall + ':' + Math.round(st.x) + ',' + Math.round(st.y / 3) : Math.round(st.x / 4) + ',' + Math.round(st.y));
  const push = (st, c) => { const k = key(st); if (best.has(k) && best.get(k) <= c) return; best.set(k, c); heap.push([c, st]); let i = heap.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; };
  push({ x: start.x, y: start.y, wall: 0 }, 0);
  let goal = Infinity, sims = 0;
  while (heap.length && sims < CAP) {
    const [c, st] = pop();
    if (c >= goal) break;
    if (best.get(key(st)) < c) continue;
    if (!st.wall) for (const dx of [-8, 8]) {
      const nx = st.x + dx, tx = Math.floor(nx / TILE), ty = Math.round(st.y / TILE);
      const t = room.tiles[ty * room.tw + tx], a1 = room.tiles[(ty - 1) * room.tw + tx], a2 = room.tiles[(ty - 2) * room.tw + tx];
      if ((t === SOLID || t === ONEWAY) && a1 !== SOLID && a2 !== SOLID && inBox(nx, st.y, 64) && !hazardHit(room, { x: nx, y: st.y, w: 6, h: 14, roll: 0 })) {
        if (inNext({ x: nx, y: st.y })) goal = Math.min(goal, c + WALK);
        push({ x: nx, y: st.y, wall: 0 }, c + WALK);
      }
    }
    for (const sc of scripts(!!st.wall, st.wall)) {
      sims++;
      const p = createPlayer(st.x, st.y); p.facing = st.wall ? -st.wall : 1;
      if (st.wall) { p.grounded = false; p.wallDir = st.wall; p.wallCoyote = 0.1; p.lastWall = st.wall; p.vy = 30; p.coyote = 0; }
      const { inp, tick } = mkInput(sc), ev = [];
      let left = false, wallFrames = 0;
      for (let f = 0; f < MAX_F; f++) {
        updatePlayer(p, inp, room, DT, ev, null); tick();
        if (!inBox(p.x, p.y, 96) || hazardHit(room, p)) break;
        if (inNext(p)) { goal = Math.min(goal, c + f + 1); break; }
        if (!p.grounded) left = true;
        if (left && p.grounded) { push({ x: p.x, y: p.y, wall: 0 }, c + f + 1); break; }
        if (sc.roll && !left && f > 3 && p.roll <= 0 && p.grounded) { push({ x: p.x, y: p.y, wall: 0 }, c + f + 1); break; }
        if (!p.grounded && p.wallDir && p.vy >= 0) { if (++wallFrames === 3) push({ x: p.x, y: p.y, wall: p.wallDir }, c + f + 1); } else wallFrames = 0;
        if (!left && f > 40) break;
      }
    }
  }
  return { frames: goal, sims };
}
const dir = path.join(root, 'src/game/floors');
let total = 0; const rows = [];
for (const f of fs.readdirSync(dir).filter((f) => /^floor\d+\.js$/.test(f)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)))) {
  const { FLOOR } = await import(path.join(dir, f));
  for (const z of FLOOR.zones) {
    if (!ROOMS[z.room] || !z.next) continue;
    console.log = () => {}; const room = ROOMS[z.room](); console.log = log;
    const b = z.box, inBox = (x, y, m = 0) => x >= b.x0 - m && x <= b.x1 + m && y >= b.y0 - m && y <= b.y1 + m;
    const r = route(room, z.entry, inBox, z.next);
    rows.push([z.id, r.frames]); if (isFinite(r.frames)) total += r.frames;
    console.log(`${z.id}  ${isFinite(r.frames) ? (r.frames / 60).toFixed(2) + ' s' : 'no route'}  (${r.sims} moves simulated)`);
  }
}
console.log(`TOTAL ${(total / 60).toFixed(2)} s over ${rows.filter((r) => isFinite(r[1])).length} zones`);
