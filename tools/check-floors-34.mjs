// Static checker for floors 3, 4 and 5 (docs/ZONES-SPEC.md section 1). No engine needed: it reads the floor data and
// the real room tiles and checks placement, the safe entry, gates and reachability.
// Usage: node tools/check-floors-34.mjs [3 4 5]
// Checks per zone:
// - entry, enemies and items stand on a floor top (y = row * 8, solid or one-way tile there, empty headroom above:
//   Kit 2 tiles, thug/gunman/parry/shotgunner 4, brute 5, items 1), inside the box; turrets touch a wall or ceiling
// - patrols stay on that floor; no non-turret enemy within 90 px of the entry
// - no gunman or shotgunner faces the entry with a clear line within his sight (230 px, 100 px up or down)
// - gate tiles are inside the room and EMPTY now; a BFS over empty tiles with 2-tile clearance (one-way and zap
//   tiles count as passable, doors as open) cannot reach `next` from the entry while the gate is closed, and can
//   once it is open
// - props sit in the box; doors are empty tiles on a floor; breaker links resolve
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const log = console.log; console.log = () => {};
const { ROOMS } = await import(path.join(root, 'src/game/rooms/index.js'));
console.log = log;

const which = process.argv.slice(2).map(Number);
const floors = which.length ? which : [3, 4, 5];
const KINDS = { thug: 4, gunman: 4, parry: 4, shotgunner: 4, brute: 5, turret: 0 };
const ITEMS = ['bottle', 'brick', 'knife'];
const PROPS = ['door', 'breaker', 'cable', 'zap', 'puddle', 'sign', 'steam'];
let errors = 0, warns = 0;
const err = (z, m) => { errors++; log(`  ERROR ${z}: ${m}`); };
const warn = (z, m) => { warns++; log(`  warn  ${z}: ${m}`); };

for (const n of floors) {
  let FLOOR;
  try { ({ FLOOR } = await import(path.join(root, `src/game/floors/floor${n}.js`))); } catch (e) { log(`floor${n}.js: cannot load (${e.message})`); errors++; continue; }
  let counted = 0, turrets = 0;
  log(`Floor ${FLOOR.id} ${FLOOR.name} (${FLOOR.sub}): ${FLOOR.zones.length} zones`);
  FLOOR.zones.forEach((z, zi) => {
    const id = z.id;
    const enemies = z.enemies || [], items = z.items || [], props = z.props || [];
    counted += enemies.filter((e) => e.kind !== 'turret').length; turrets += enemies.filter((e) => e.kind === 'turret').length;
    if (!ROOMS[z.room]) { (z.room === 'boss' ? warn : err)(id, `room "${z.room}" not registered yet; geometry not checked`); return; }
    const room = ROOMS[z.room]();
    const tw = room.tw, th = room.th;
    const base = (tx, ty) => (tx < 0 || tx >= tw || ty >= th) ? 1 : ty < 0 ? 0 : room.tiles[ty * tw + tx];
    const g = z.gate;
    const inGate = (tx, ty) => g && tx >= g.tx && tx < g.tx + g.tw && ty >= g.ty && ty < g.ty + g.th;
    const doorCells = new Set();
    for (const p of props) if (p.kind === 'door') for (let i = 0; i < (p.th || 1); i++) doorCells.add(p.tx + ',' + (p.ty + i));
    const tile = (tx, ty, gateClosed) => (gateClosed && inGate(tx, ty)) ? 1 : base(tx, ty);
    const b = z.box;
    const inBox = (x, y) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
    if (b.x0 < 0 || b.y0 < 0 || b.x1 > room.w || b.y1 > room.h || b.x1 <= b.x0 || b.y1 <= b.y0) err(id, `box ${JSON.stringify(b)} outside room ${room.w}x${room.h}`);
    if (b.x1 - b.x0 > 760 || b.y1 - b.y0 > 640) warn(id, `box ${b.x1 - b.x0}x${b.y1 - b.y0} px is well over one screen (480x270)`);
    // standing check: on a floor top with `head` empty tiles above (with the gate closed, doors closed)
    const stands = (x, y, head) => {
      if (y % 8 !== 0) return `y ${y} is not a multiple of 8`;
      const tx = Math.floor(x / 8), ty = y / 8;
      if (!base(tx, ty) && !doorCells.has(tx + ',' + ty)) return `no floor tile under (${x}, ${y})`;
      for (let k = 1; k <= head; k++) {
        if (tile(tx, ty - k, true) || doorCells.has(tx + ',' + (ty - k))) return `no headroom at (${x}, ${y}): tile row ${ty - k} blocked`;
      }
      return null;
    };
    // entry
    const en = z.entry;
    { const s = stands(en.x, en.y, 2); if (s) err(id, 'entry ' + s); if (!inBox(en.x, en.y)) err(id, 'entry outside box'); }
    // enemies
    enemies.forEach((e, i) => {
      const tag = `${e.kind}#${i}@(${e.x},${e.y})`;
      if (!(e.kind in KINDS)) { err(id, `${tag} unknown kind`); return; }
      if (!inBox(e.x, e.y)) err(id, `${tag} outside box`);
      if (e.face !== 1 && e.face !== -1) err(id, `${tag} face must be 1 or -1`);
      if (e.kind === 'turret') {
        if (!e.id) err(id, `${tag} turret needs an id`);
        const near = [[-5, 0], [5, 0], [0, -5], [0, 5]].some(([dx, dy]) => base(Math.floor((e.x + dx) / 8), Math.floor((e.y + dy) / 8)) === 1);
        if (!near) err(id, `${tag} turret mount touches no wall or ceiling`);
        return;
      }
      const s = stands(e.x, e.y, KINDS[e.kind]); if (s) err(id, `${tag} ${s}`);
      if (e.patrol) {
        const [p0, p1] = e.patrol;
        if (!(p0 <= e.x && e.x <= p1)) err(id, `${tag} patrol ${p0}..${p1} doesn't contain x`);
        for (let x = p0; x <= p1; x += 4) { const s2 = stands(x, e.y, KINDS[e.kind]); if (s2) { err(id, `${tag} patrol leaves the floor: ${s2}`); break; } }
      }
      const d = Math.hypot(e.x - en.x, e.y - en.y);
      if (d < 90) err(id, `${tag} only ${d.toFixed(0)} px from the entry (min 90)`);
      if ((e.kind === 'gunman' || e.kind === 'shotgunner') && Math.sign(en.x - e.x) === e.face && d < 230 && Math.abs(en.y - e.y) < 100) {
        // clear line from his eye to Kit's chest?
        const ax = e.x, ay = e.y - 25, bx = en.x, by = en.y - 7;
        let clear = true;
        for (let t = 0; t <= 1; t += 2 / Math.hypot(bx - ax, by - ay)) if (tile(Math.floor((ax + (bx - ax) * t) / 8), Math.floor((ay + (by - ay) * t) / 8), true) === 1) { clear = false; break; }
        if (clear) err(id, `${tag} faces the entry with a clear line at ${d.toFixed(0)} px`);
      }
    });
    if (zi === 0 || !z.boss) { /* nothing */ }
    // items
    items.forEach((it, i) => {
      if (!ITEMS.includes(it.kind)) err(id, `item #${i} unknown kind ${it.kind}`);
      const s = stands(it.x, it.y, 1); if (s) err(id, `item ${it.kind}#${i} ${s}`);
      if (!inBox(it.x, it.y)) err(id, `item ${it.kind}#${i} outside box`);
    });
    // props
    const ids = new Set([...props.filter((p) => p.id).map((p) => p.id), ...enemies.filter((e) => e.id).map((e) => e.id)]);
    props.forEach((p, i) => {
      const tag = `${p.kind}#${i}`;
      if (!PROPS.includes(p.kind)) { err(id, `${tag} unknown prop kind`); return; }
      if (p.kind === 'door') {
        for (let k = 0; k < (p.th || 1); k++) if (base(p.tx, p.ty + k)) err(id, `${tag} tile (${p.tx},${p.ty + k}) is not empty`);
        if (!base(p.tx, p.ty + (p.th || 1))) err(id, `${tag} has no floor under it`);
        if (!inBox(p.tx * 8 + 4, p.ty * 8)) err(id, `${tag} outside box`);
        if (p.face !== 1 && p.face !== -1) err(id, `${tag} face must be 1 or -1`);
      } else if (p.kind === 'breaker') {
        for (const l of p.links || []) if (!ids.has(l)) err(id, `${tag} links unknown id ${l}`);
        if (!inBox(p.x, p.y)) err(id, `${tag} outside box`);
      } else if (p.kind === 'cable') {
        if (!p.id) err(id, `${tag} needs an id`);
        if (!inBox(p.x0, p.y0) || !inBox(p.x1, p.y1)) err(id, `${tag} outside box`);
      } else if (p.kind === 'zap' || p.kind === 'puddle') {
        if (p.kind === 'zap' && !p.id) err(id, `${tag} needs an id`);
        for (let x = p.x0; x < p.x1; x += 4) { const s = stands(x, p.y, 1); if (s) { err(id, `${tag} not on a floor: ${s}`); break; } }
        if (!inBox(p.x0, p.y) || !inBox(p.x1, p.y)) err(id, `${tag} outside box`);
      } else if (!inBox(p.x, p.y)) err(id, `${tag} outside box`);
    });
    // gate
    if (g) {
      for (let ty = g.ty; ty < g.ty + g.th; ty++) for (let tx = g.tx; tx < g.tx + g.tw; tx++) {
        if (tx < 0 || ty < 0 || tx >= tw || ty >= th) { err(id, `gate tile (${tx},${ty}) outside room`); continue; }
        if (base(tx, ty) !== 0) err(id, `gate tile (${tx},${ty}) is not empty`);
      }
    } else if (enemies.some((e) => e.kind !== 'turret')) err(id, 'has enemies but no gate');
    // next rect + BFS
    const nx = z.next;
    if (!nx) { if (!z.boss) err(id, 'no next rect'); return; }
    if (nx.x0 < 0 || nx.y0 < 0 || nx.x1 > room.w || nx.y1 > room.h) err(id, `next ${JSON.stringify(nx)} outside room`);
    const bfs = (closed) => {
      const ok = (tx, ty) => tile(tx, ty, closed) !== 1 && tile(tx, ty - 1, closed) !== 1 && tx >= 0 && tx < tw && ty >= 0 && ty < th;
      const goal = (tx, ty) => tx * 8 < nx.x1 && tx * 8 + 8 > nx.x0 && (ty - 1) * 8 < nx.y1 && (ty + 1) * 8 > nx.y0;
      const sx = Math.floor(en.x / 8), sy = en.y / 8 - 1;
      if (!ok(sx, sy)) return 'start blocked';
      const seen = new Uint8Array(tw * th); const q = [[sx, sy]]; seen[sy * tw + sx] = 1;
      while (q.length) {
        const [x, y] = q.pop();
        if (goal(x, y)) return true;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= tw || Y >= th || seen[Y * tw + X] || !ok(X, Y)) continue;
          seen[Y * tw + X] = 1; q.push([X, Y]);
        }
      }
      return false;
    };
    if (g) { const r = bfs(true); if (r === true) err(id, 'gate leaks: next is reachable from the entry while the gate is closed'); }
    const r2 = bfs(false); if (r2 !== true) err(id, `next is not reachable once the gate is open (${r2})`);
    // continuity: the next zone in the same room should contain this zone's next rect
    const z2 = FLOOR.zones[zi + 1];
    if (z2 && z2.room === z.room) {
      const cx = (nx.x0 + nx.x1) / 2, cy = (nx.y0 + nx.y1) / 2, b2 = z2.box;
      if (!(cx >= b2.x0 && cx <= b2.x1 && cy >= b2.y0 && cy <= b2.y1)) warn(id, `next rect centre (${cx},${cy}) is outside ${z2.id}'s box`);
    }
  });
  log(`  enemies: ${counted} counted + ${turrets} turrets`);
}
log(errors ? `FAIL: ${errors} errors, ${warns} warnings` : `PASS (${warns} warnings)`);
process.exit(errors ? 1 : 0);
