// Static check of every floor file in src/game/floors (docs/ZONES-SPEC.md section 1). Run before you hand back.
// Usage: node tools/check-floors.mjs [N ...]        check floor<N>.js (default: every floor file present)
//        node tools/check-floors.mjs --gaps <room>  list full-height empty columns and wall-to-wall empty rows
//                                                   (gate candidates that can't be climbed around)
// For each zone it asserts: entry / enemies / items stand on a floor top with 2 tiles of headroom and sit inside the
// box; no non-turret enemy within 90 px of the entry; no gunman or shotgunner faces the entry with a clear line (except a lesson gunman, whose shots can't kill);
// gate tiles inside the room and EMPTY; door prop tiles EMPTY; with the gate solid a flood fill (Kit = 1x2 tiles,
// flying, so it over-reaches on purpose) from the entry can't touch `next`, and with the gate open it can; and a
// rough jump model (5-6 tiles up, 8 across on plain jumps, no slash lunge, walls climbable) reaches every enemy and item
// with the gate closed and `next` with it open. Exit code 1 on any error. Warnings don't fail.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const log = console.log; console.log = () => {};
const { ROOMS } = await import(path.join(root, 'src/game/rooms/index.js'));
const { SOLID, ONEWAY, EMPTY } = await import(path.join(root, 'src/game/world.js'));
console.log = log;

const TILE = 8;
const args = process.argv.slice(2);

if (args[0] === '--gaps') {
  const room = ROOMS[args[1]]?.();
  if (!room) { console.error('unknown room'); process.exit(1); }
  const t = (x, y) => room.tiles[y * room.tw + x];
  const runs = (cells) => { const out = []; let s = -1; cells.forEach((v, i) => { if (v && s < 0) s = i; if (!v && s >= 0) { out.push([s, i - 1]); s = -1; } }); if (s >= 0) out.push([s, cells.length - 1]); return out; };
  // columns: empty from the first row under a solid ceiling down to the floor below
  console.log(`${args[1]}: columns empty from ceiling (row 1) down to a floor:`);
  const col = (x) => { let y = 1; while (y < room.th && t(x, y) === EMPTY) y++; return y < room.th && t(x, y) === SOLID && y > 2 ? y - 1 : 0; };
  for (let x = 1; x < room.tw - 1; x++) {
    const d = col(x); if (!d) continue;
    let x2 = x; while (x2 + 1 < room.tw - 1 && col(x2 + 1) === d) x2++;
    console.log(`  tx ${x}..${x2} (x ${x * TILE}..${(x2 + 1) * TILE}): rows 1..${d}  -> gate { tx: ${x}, ty: 1, tw: 1, th: ${d} }`);
    x = x2;
  }
  console.log(`${args[1]}: rows with an empty run bounded by solid on both ends (horizontal gate candidates, >= 3 wide):`);
  for (let y = 1; y < room.th - 1; y++) {
    const row = []; for (let x = 0; x < room.tw; x++) row.push(t(x, y) === EMPTY ? 1 : 0);
    for (const [a, b] of runs(row)) if (b - a >= 2 && a > 0 && b < room.tw - 1 && t(a - 1, y) === SOLID && t(b + 1, y) === SOLID) console.log(`  ty ${y} (y ${y * TILE}): tx ${a}..${b}`);
  }
  process.exit(0);
}

const dir = path.join(root, 'src/game/floors');
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^floor\d+\.js$/.test(f)) : [];
const nums = args.filter((a) => !a.startsWith('--')), wanted = nums.length ? new Set(nums.map(Number)) : null;
let errors = 0, warnings = 0;

for (const f of files.sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)))) {
  const { FLOOR } = await import(path.join(dir, f));
  if (wanted && !wanted.has(FLOOR.id)) continue;
  let total = 0;
  console.log(`\n${f}: floor ${FLOOR.id} ${FLOOR.name} / ${FLOOR.sub}  (${FLOOR.zones.length} zones)`);
  if (FLOOR.name !== FLOOR.name.toUpperCase() || FLOOR.sub !== FLOOR.sub.toUpperCase()) err(null, 'name and sub must be UPPERCASE');
  FLOOR.zones.forEach((z, i) => {
    const errs = [], warns = [];
    const E = (m) => errs.push(m), W = (m) => warns.push(m);
    if (!ROOMS[z.room]) { console.log(`  ${z.id} SKIP: room '${z.room}' not registered yet`); return; }
    const warn = console.warn; console.log = console.warn = () => {}; const room = ROOMS[z.room](); console.log = log; console.warn = warn;
    if (room.arena) { // the boss arena's side walls are straight and solid floor to ceiling: no alcove to hide in (Justin, Dec 4 pm)
      const a = room.arena, holes = [];
      for (let y = 0; y < a.floorY / TILE; y++) for (let x = 0; x < room.tw; x++) if ((x < a.x0 / TILE || x >= a.x1 / TILE) && room.tiles[y * room.tw + x] !== SOLID) holes.push(x + ',' + y);
      if (holes.length) E(`boss arena side walls have ${holes.length} open tiles (${holes.slice(0, 4).join(' ')}): Kit can hide in them`);
    }
    const counted = (z.enemies || []).filter((e) => e.kind !== 'turret').length;
    total += counted;
    checkZone(z, room, E, W, FLOOR.zones[i + 1]);
    const tag = errs.length ? 'FAIL' : 'ok  ';
    console.log(`  ${z.id} ${tag} ${z.room} enemies ${counted}${(z.enemies || []).length > counted ? ' +' + ((z.enemies || []).length - counted) + ' turret' : ''}${z.gate ? '' : ' (no gate)'}`);
    for (const m of errs) console.log(`      ERROR ${m}`);
    for (const m of warns) console.log(`      warn  ${m}`);
    errors += errs.length; warnings += warns.length;
  });
  console.log(`  counted enemies: ${total}`);
}
console.log(`\n${errors} errors, ${warnings} warnings`);
process.exit(errors ? 1 : 0);

function err(_, m) { console.log('  ERROR ' + m); errors++; }

function checkZone(z, room, E, W, nextZone) {
  const { tw, th } = room;
  const hazard = new Set();
  for (const h of room.hazards || []) if (!h.arc) hazard.add(Math.floor((h.x + 1) / TILE) + ',' + Math.floor((h.y + 1) / TILE)); // live arcs (z): a roll passes, so they're open ground here
  const base = (tx, ty) => (tx < 0 || tx >= tw ? SOLID : ty < 0 ? EMPTY : ty >= th ? SOLID : room.tiles[ty * tw + tx]);
  const g = z.gate;
  const inGate = (tx, ty) => g && tx >= g.tx && tx < g.tx + g.tw && ty >= g.ty && ty < g.ty + g.th;
  const box = z.box;
  const inBox = (x, y) => box && x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;

  // ---- shape of the data
  if (!z.id || !z.room || !box || !z.entry) E('zone needs id, room, box, entry');
  if (!box) return;
  if (z.prompt && z.prompt.length >= 40) E(`prompt is ${z.prompt.length} chars (keep it under 40)`);
  if (box.x0 < 0 || box.y0 < 0 || box.x1 > room.w || box.y1 > room.h) E(`box ${JSON.stringify(box)} leaves the room (${room.w}x${room.h})`);
  if (box.x1 - box.x0 > 720 || box.y1 - box.y0 > 420) W(`box is ${box.x1 - box.x0}x${box.y1 - box.y0} px (more than 1.5 screens)`);
  if ((z.enemies || []).some((e) => e.kind !== 'turret') && !g && !z.free) E('zone has enemies but no gate'); // free: a switch holds the exit instead (2-2)
  if (!z.next && !z.boss && !z.ronin) E('zone has no next rect'); // a boss zone ends on the boss's death, the sewers on the Ronin leaving

  // ---- standing spots
  const standOn = (what, x, y) => {
    if (y % TILE !== 0) return E(`${what} y ${y} is not on a tile top (multiple of 8)`);
    const tx = Math.floor(x / TILE), ty = y / TILE;
    const below = base(tx, ty);
    if (below !== SOLID && below !== ONEWAY) E(`${what} (${x}, ${y}) has no floor under it (tile ${tx},${ty} is air)`);
    if (base(tx, ty - 1) === SOLID || base(tx, ty - 2) === SOLID || inGate(tx, ty - 1) || inGate(tx, ty - 2)) E(`${what} (${x}, ${y}) has no 2-tile headroom`);
    if (hazard.has(tx + ',' + ty) || hazard.has(tx + ',' + (ty - 1))) E(`${what} (${x}, ${y}) stands on a hazard`);
    if (!inBox(x, y)) E(`${what} (${x}, ${y}) is outside the box`);
  };
  standOn('entry', z.entry.x, z.entry.y);
  for (const [k, e] of (z.enemies || []).entries()) {
    const what = `enemy ${k} ${e.kind}`;
    if (!['thug', 'gunman', 'brute', 'shotgunner', 'turret', 'parry'].includes(e.kind)) E(`${what}: unknown kind`);
    if (e.face !== 1 && e.face !== -1) E(`${what}: face must be 1 or -1`);
    if (e.kind === 'turret') {
      const tx = Math.floor(e.x / TILE), ty = Math.floor(e.y / TILE);
      const near = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => base(tx + dx, ty + dy) === SOLID);
      if (!near) E(`${what} (${e.x}, ${e.y}) has no wall or ceiling to mount on`);
      if (!e.id) W(`${what} has no id (a breaker can't switch it off)`);
      if (!inBox(e.x, e.y)) E(`${what} is outside the box`);
      continue;
    }
    standOn(what, e.x, e.y);
    if (e.patrol) {
      const [a, b] = e.patrol;
      if (!(a <= e.x && e.x <= b)) W(`${what}: x ${e.x} outside its patrol [${a}, ${b}]`);
      for (let x = a; x <= b; x += 4) {
        const tx = Math.floor(x / TILE), ty = e.y / TILE;
        if (base(tx, ty) === EMPTY || base(tx, ty - 1) === SOLID || inGate(tx, ty - 1)) { E(`${what}: patrol [${a}, ${b}] leaves its floor or hits a wall at x ${x}`); break; }
      }
    }
    const d = Math.hypot(e.x - z.entry.x, e.y - z.entry.y);
    if (d < 90) E(`${what} is ${d.toFixed(0)} px from the entry (min 90)`);
    if ((e.kind === 'gunman' || e.kind === 'shotgunner') && !e.lesson && Math.sign(z.entry.x - e.x) === e.face && los(e.x, e.y - 10, z.entry.x, z.entry.y - 10) && d < 360)
      E(`${what} faces the entry with a clear line (${d.toFixed(0)} px): it would aim at the door`);
  }
  for (const [k, it] of (z.items || []).entries()) {
    if (!['bottle', 'brick', 'knife'].includes(it.kind)) E(`item ${k}: unknown kind ${it.kind}`);
    standOn(`item ${k} ${it.kind}`, it.x, it.y);
  }

  // ---- gate
  if (g) {
    if (g.tx < 0 || g.ty < 0 || g.tx + g.tw > tw || g.ty + g.th > th) E(`gate ${JSON.stringify(g)} leaves the room`);
    for (let y = g.ty; y < g.ty + g.th; y++) for (let x = g.tx; x < g.tx + g.tw; x++)
      if (base(x, y) !== EMPTY) { E(`gate tile (${x}, ${y}) is not EMPTY (it would bury geometry)`); y = 1e9; break; }
    const gx0 = g.tx * TILE, gy0 = g.ty * TILE, gx1 = gx0 + g.tw * TILE, gy1 = gy0 + g.th * TILE;
    if (box && (gx1 < box.x0 || gx0 > box.x1 || gy1 < box.y0 || gy0 > box.y1)) W('gate is outside the box (the player will not see it open)');
  }
  for (const p of z.props || []) {
    if (p.kind === 'door') for (let y = p.ty; y < p.ty + p.th; y++) if (base(p.tx, y) !== EMPTY) E(`door prop tile (${p.tx}, ${y}) is not EMPTY`);
    if (p.kind === 'breaker' || p.kind === 'sign' || p.kind === 'steam') if (!inBox(p.x, p.y)) W(`${p.kind} prop at (${p.x}, ${p.y}) is outside the box`);
  }

  // ---- flood fills
  const pass = (tx, ty, gateShut) => {
    const t = base(tx, ty);
    if (t === SOLID) return false;
    if (gateShut && inGate(tx, ty)) return false;
    if (hazard.has(tx + ',' + ty)) return false;
    return true;
  };
  const free = (tx, r, shut) => pass(tx, r, shut) && pass(tx, r - 1, shut); // Kit = 1 tile wide, 2 tall; r = feet row
  const R0 = -4; // allow leaving through an open top edge
  const idx = (tx, r) => (r - R0) * tw + tx;
  const H = th - R0;
  const ex = Math.floor(z.entry.x / TILE), er = z.entry.y / TILE - 1;
  const bodyHits = (tx, r, rect) => tx * TILE < rect.x1 && tx * TILE + TILE > rect.x0 && (r - 1) * TILE < rect.y1 && r * TILE + TILE > rect.y0;

  function fly(shut, rect) {
    const seen = new Uint8Array(tw * H);
    const q = [[ex, er]]; seen[idx(ex, er)] = 1;
    while (q.length) {
      const [x, r] = q.pop();
      if (bodyHits(x, r, rect)) return true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nr = r + dy;
        if (nx < 0 || nx >= tw || nr < R0 + 1 || nr >= th) continue;
        if (seen[idx(nx, nr)] || !free(nx, nr, shut)) continue;
        seen[idx(nx, nr)] = 1; q.push([nx, nr]);
      }
    }
    return false;
  }
  // rough platformer reach: up to UP tiles of rise and SIDE half-tiles of drift per airtime; falling refunds drift;
  // standing on a floor or touching a wall resets both (walls can be scaled by repeated wall jumps).
  // Justin, Dec 3: the slash lunge is opt-in, so every route must work on plain jumps. A running jump covers ~10 tiles on
  // the flat (JUMP 290, GRAVITY 860, RUN 128); the model allows 8 for margin. SIDE=<half-tiles> overrides it.
  const UP = 6, SIDE = +process.env.SIDE || 16;
  function jump(shut, rects) {
    const NU = UP + 2, NS = SIDE + 1; // up 0..UP, UP+1 = falling
    const seen = new Uint8Array(tw * H * NU * NS);
    const key = (x, r, u, s) => ((idx(x, r) * NU) + u) * NS + s;
    const hit = new Array(rects.length).fill(false);
    let left = rects.length;
    const q = [[ex, er, 0, 0]]; seen[key(ex, er, 0, 0)] = 1;
    const solidish = (tx, ty) => base(tx, ty) === SOLID || (shut && inGate(tx, ty));
    while (q.length && left) {
      const [x, r, u0, s0] = q.pop();
      rects.forEach((rc, k) => { if (!hit[k] && bodyHits(x, r, rc)) { hit[k] = true; left--; } });
      const below = base(x, r + 1);
      const grounded = (below === SOLID || below === ONEWAY || (shut && inGate(x, r + 1))) && !hazard.has(x + ',' + (r + 1));
      const walled = solidish(x - 1, r) || solidish(x + 1, r) || solidish(x - 1, r - 1) || solidish(x + 1, r - 1);
      const u = grounded || walled ? 0 : u0, s = grounded || walled ? 0 : s0;
      const push = (nx, nr, nu, ns) => {
        if (nx < 0 || nx >= tw || nr < R0 + 1 || nr >= th || !free(nx, nr, shut)) return;
        const k = key(nx, nr, nu, ns); if (seen[k]) return; seen[k] = 1; q.push([nx, nr, nu, ns]);
      };
      const airborne = !grounded;
      for (const dx of [-1, 1]) {
        if (!airborne) push(x + dx, r, 0, 0);
        else if (s + 2 <= SIDE) push(x + dx, r, u, s + 2);
      }
      if (u <= UP - 1) push(x, r - 1, u + 1, s);
      push(x, r + 1, UP + 1, Math.max(0, s - 1));
    }
    return hit;
  }

  if (z.next) {
    if (g) {
      if (fly(true, z.next)) E('with the gate closed the entry can still reach `next` (the gate does not seal the way on)');
      if (!fly(false, z.next)) E('`next` is unreachable even with the gate open');
    } else if (!fly(false, z.next)) E('`next` is unreachable');
    const [okNext] = jump(false, [z.next]);
    if (!okNext) W('jump model can\'t reach `next` with the gate open (check the route by hand)');
    if (nextZone && nextZone.room === z.room && nextZone.entry) {
      const n = z.next, p = nextZone.entry;
      const dx = Math.max(n.x0 - p.x, 0, p.x - n.x1), dy = Math.max(n.y0 - p.y, 0, p.y - n.y1);
      if (Math.hypot(dx, dy) > 48) W(`next zone ${nextZone.id} entry (${p.x}, ${p.y}) is ${Math.hypot(dx, dy).toFixed(0)} px from this zone's next rect (a visible jump on hand-over)`);
    }
  }
  const targets = [...(z.enemies || []).filter((e) => e.kind !== 'turret'), ...(z.items || [])];
  if (targets.length) {
    const rects = targets.map((t) => ({ x0: t.x - 8, x1: t.x + 8, y0: t.y - 16, y1: t.y }));
    const hit = jump(true, rects);
    hit.forEach((h, k) => { if (!h) E(`${targets[k].kind} at (${targets[k].x}, ${targets[k].y}) is unreachable with the gate closed (jump model)`); });
  }

  function los(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 4);
    for (let i = 1; i < n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      if (base(Math.floor(x / TILE), Math.floor(y / TILE)) === SOLID) return false;
    }
    return true;
  }
}
