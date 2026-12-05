// Every platform in every zone can be climbed with plain movement (Justin, Dec 4: "all platforms are climbable without
// the slash"). Unlike check-floors' rough jump model, this runs Kit's REAL controller (player.js updatePlayer, 60 fps)
// headless over each room: a search over standing spots and wall-slide spots, trying jumps with every held direction
// and mid-air switch, wall jumps, walking off edges, dropping through catwalks and rolls (S). Hazards kill a path
// (live arcs spare a roll). No slash, no Sandevistan.
// A "platform" = a run of tiles Kit can stand on (solid or one-way top, 2 tiles of headroom) inside the zone's box.
// Every platform must be reached from the zone's entry (gate open). Exit 1 if any platform is out of reach.
// Usage: node tools/check-reach.mjs [floor ...] [--rooms] [--nowall] [--json out.json]
// Zone flag wallHop: true = that zone is meant to be climbed with wall jumps (Justin's call), so --nowall keeps them there.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const log = console.log; console.log = console.warn = () => {};
const { ROOMS } = await import(path.join(root, 'src/game/rooms/index.js'));
const { SOLID, ONEWAY, EMPTY } = await import(path.join(root, 'src/game/world.js'));
const { createPlayer, updatePlayer } = await import(path.join(root, 'src/game/player.js'));
console.log = log;
const TILE = 8, DT = 1 / 60, MAX_F = 170, CAP = 600000;
const args = process.argv.slice(2), verbose = args.includes('--verbose');
const nums = args.filter((a) => /^\d+$/.test(a)).map(Number), wholeRoom = args.includes('--rooms');
const noWall = args.includes('--nowall'); // plain jumps only: no wall jumps (Justin, Dec 4: 'lower so its easier')
const MIN_W = 2; // a ledge narrower than 2 tiles isn't a platform (sign tops, lamp brackets)

// scripted input: dir(f) -> -1/0/1, jump pressed on listed frames, jump held while holdUntil > f, down while downAt
function mkInput(s) {
  let f = 0;
  const inp = {
    left: () => s.dir(f) < 0, right: () => s.dir(f) > 0, down: () => !!(s.down && f <= 1), up: () => false,
    jumpPressed: () => s.press.includes(f), jumpHeld: () => s.press.some((p) => f >= p && f < p + (s.hold ?? 30)),
    slashPressed: () => false, rollPressed: () => !!(s.roll && f <= 2), // frame 0 is airborne until the first ground check walkHeld: () => false, slowHeld: () => false,
    aim: () => ({ x: 1, y: 0 }), mouse: { x: 0, y: 0 },
  };
  return { inp, tick: () => f++ };
}

function scripts(onWall, side) {
  const out = [];
  const D = [-1, 0, 1];
  if (!onWall) {
    for (const d of D) for (const sw of [99, 6, 14, 22]) for (const d2 of (sw === 99 ? [d] : D.filter((x) => x !== d))) for (const hold of [30, 2]) // hold = the tall jump, a 2-frame tap = the short hop (Dec 5: two fixed heights)
      out.push({ press: [0], hold, dir: (f) => (f < sw ? d : d2) });
    for (const d of [-1, 1]) out.push({ press: [], dir: () => d }); // walk off
    out.push({ press: [0], down: true, dir: () => 0 }); // drop through a catwalk
    for (const d of [-1, 1]) out.push({ press: [], roll: true, dir: () => d }); // roll (S): the only way through live arcs
  } else {
    for (const d of D) for (const sw of [99, 5, 12, 20]) for (const d2 of (sw === 99 ? [d] : D.filter((x) => x !== d)))
      out.push({ press: [0], dir: (f) => (f < sw ? d : d2) });
    out.push({ press: [], dir: () => -side });
  }
  return out;
}

// fence hazards (Z, an electric wall) count as switched off for the platform search; the switch itself must be
// reachable with every fence still ON (checked below: Justin, Dec 4 pm, a lever behind its own wall was impossible)
let fencesOn = false;
const hazardHit = (room, p) => (room.hazards || []).some((z) => (fencesOn || !z.fence) && !(z.arc && !z.fence && p.roll > 0) && p.x + p.w / 2 > z.x && p.x - p.w / 2 < z.x + z.w && p.y > z.y && p.y - p.h < z.y + z.h);

function search(room, start, inBox, next, plainOnly = noWall) {
  let exit = false; const inNext = (p) => next && p.x >= next.x0 && p.x <= next.x1 && p.y - 7 >= next.y0 && p.y - 7 <= next.y1;
  const seenG = new Set(), seenW = new Set(), queue = [], landed = new Set();
  const gKey = (x, y) => Math.round(x / 4) + ',' + Math.round(y);
  const push = (st) => { const k = st.wall ? 'w' + st.wall + ':' + Math.round(st.x) + ',' + Math.round(st.y / 3) : gKey(st.x, st.y); const set = st.wall ? seenW : seenG; if (set.has(k)) return; set.add(k); queue.push(st); };
  push({ x: start.x, y: start.y, wall: 0 });
  let sims = 0;
  while (queue.length && sims < CAP) {
    const st = queue.shift();
    if (!st.wall) landed.add(Math.floor(st.x / TILE) + ',' + Math.round(st.y / TILE));
    // from a standing spot, also walk along the platform: try every 8 px either way (same row) as new starts
    if (!st.wall) for (const dx of [-8, 8]) {
      const nx = st.x + dx, tx = Math.floor(nx / TILE), ty = Math.round(st.y / TILE);
      const t = room.tiles[ty * room.tw + tx], a1 = room.tiles[(ty - 1) * room.tw + tx], a2 = room.tiles[(ty - 2) * room.tw + tx];
      if ((t === SOLID || t === ONEWAY) && a1 !== SOLID && a2 !== SOLID && inBox(nx, st.y, 64) && !hazardHit(room, { x: nx, y: st.y, w: 6, h: 14, roll: 0 })) push({ x: nx, y: st.y, wall: 0 });
    }
    for (const sc of scripts(!!st.wall, st.wall)) {
      sims++;
      const p = createPlayer(st.x, st.y); p.facing = st.wall ? -st.wall : 1;
      if (st.wall) { p.grounded = false; p.wallDir = st.wall; p.wallCoyote = 0.1; p.lastWall = st.wall; p.vy = 30; p.coyote = 0; }
      const { inp, tick } = mkInput(sc), ev = [];
      let left = false, wallFrames = 0;
      for (let f = 0; f < MAX_F; f++) {
        updatePlayer(p, inp, room, DT, ev, null); tick();
        if (!inBox(p.x, p.y, 96)) break;
        if (hazardHit(room, p)) break;
        if (inNext(p)) exit = true; // zapped: this path dies (live arcs spare a rolling Kit, as in main.js)
        if (!p.grounded) left = true;
        if (left && p.grounded) { push({ x: p.x, y: p.y, wall: 0 }); break; }
        if (sc.roll && !left && f > 3 && p.roll <= 0 && p.grounded) { push({ x: p.x, y: p.y, wall: 0 }); break; } // a roll ends on the ground
        if (!p.grounded && p.wallDir && p.vy >= 0) { if (++wallFrames === 3 && !plainOnly) push({ x: p.x, y: p.y, wall: p.wallDir }); } else wallFrames = 0;
        if (!left && f > 40) break; // never left the ground
      }
    }
  }
  return { landed, sims, exit };
}

const dir = path.join(root, 'src/game/floors');
let bad = 0, total = 0;
const jsonAt = args.indexOf('--json'), jsonOut = jsonAt >= 0 ? args[jsonAt + 1] : null, report = {}; // --json <file>: unreachable platforms per zone
for (const f of fs.readdirSync(dir).filter((f) => /^floor\d+\.js$/.test(f)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)))) {
  const { FLOOR } = await import(path.join(dir, f));
  if (nums.length && !nums.includes(FLOOR.id)) continue;
  for (const z of FLOOR.zones) {
    if (!ROOMS[z.room]) continue;
    console.log = console.warn = () => {}; const room = ROOMS[z.room](); console.log = log;
    const b = wholeRoom ? { x0: 0, y0: 0, x1: room.w, y1: room.h } : z.box, inBox = (x, y, m = 0) => x >= b.x0 - m && x <= b.x1 + m && y >= b.y0 - m && y <= b.y1 + m;
    const { landed, sims, exit } = search(room, z.entry, inBox, z.next, noWall && !z.wallHop); // a zone Justin built around wall hops (wallHop: true) keeps them even with --nowall
    const exitBad = z.next && !noWall && !wholeRoom && !exit; // the way out may need wall jumps (1-3's shaft), so it's checked with every move
    // platforms inside the box
    const t = (x, y) => (x < 0 || y < 0 || x >= room.tw || y >= room.th ? SOLID : room.tiles[y * room.tw + x]);
    const missing = [];
    const deadly = new Set((room.hazards || []).filter((h) => !h.arc).map((h) => Math.floor(h.x / TILE) + ',' + Math.floor(h.y / TILE)));
    let n = 0;
    for (let ty = 2; ty < room.th; ty++) {
      let x = 0;
      while (x < room.tw) {
        const ok = (tx) => (t(tx, ty) === SOLID || t(tx, ty) === ONEWAY) && t(tx, ty - 1) !== SOLID && t(tx, ty - 2) !== SOLID && inBox(tx * TILE + 4, ty * TILE) && !deadly.has(tx + ',' + (ty - 1)); // the floor of an electric pit isn't a platform
        if (!ok(x)) { x++; continue; }
        let x2 = x; while (x2 + 1 < room.tw && ok(x2 + 1)) x2++;
        if (x2 - x + 1 >= MIN_W) {
          n++;
          let hit = false; for (let k = x; k <= x2 && !hit; k++) if (landed.has(k + ',' + ty)) hit = true;
          if (!hit) missing.push({ x0: x * TILE, x1: (x2 + 1) * TILE, y: ty * TILE, kind: t(x, ty) === ONEWAY ? 'catwalk' : 'solid' });
        }
        x = x2 + 1;
      }
    }
    // every breaker (switch) must be in slash reach (28 px) of a spot Kit can stand on without passing a live fence
    const switches = (z.props || []).filter((q) => q.kind === 'breaker');
    fencesOn = true; const live = switches.length ? search(room, z.entry, inBox, z.next, noWall && !z.wallHop).landed : landed; fencesOn = false;
    const deadSwitch = switches.filter((q) => ![...live].some((k) => { const [tx, ty] = k.split(',').map(Number); return Math.hypot(tx * TILE + 4 - q.x, ty * TILE - 7 - q.y) <= 28; }));
    for (const q of deadSwitch) missing.push({ x0: q.x, x1: q.x, y: q.y, kind: 'SWITCH out of reach' });
    total += n; bad += missing.length + (exitBad ? 1 : 0); report[z.id] = { room: z.room, missing };
    console.log(`${missing.length || exitBad ? 'FAIL' : 'ok  '} ${z.id} ${z.room}: ${n - missing.length}/${n} platforms reached${z.next && !noWall && !wholeRoom ? (exit ? ', exit reached' : ', EXIT UNREACHABLE') : ''} (${sims} jumps simulated)`);
    for (const m of missing) console.log(`      unreachable ${m.kind} x ${m.x0}..${m.x1} y ${m.y}`);
  }
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report));
console.log(bad ? `${bad} UNREACHABLE of ${total} platforms` : `ALL ${total} PLATFORMS REACHABLE`);
process.exit(bad ? 1 : 0);
