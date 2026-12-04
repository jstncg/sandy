// Pits: every place Kit can fall off a floor run, and where he ends up. (Justin, Dec 4: "there are holes in between
// buildings. falling in is supposed to kill you. you arent supposed to fall into those holes and be able to stand on
// stuff.") The room's bottom edge is solid to the engine (world.js tileAt), so a hole open to the bottom row was a
// floor at room.h: Kit landed on nothing and stood there. main.js now kills Kit once his feet reach the room's bottom
// edge; this tool lists every drop off every run edge in every zone box and classifies the landing:
//   PIT     open to the room bottom: a fall to death
//   HAZARD  lands in a hazard (spikes or live arcs): death
//   FLOOR   lands on a real tile floor (a street, a lower roof): fine if it is part of the route
//   SUMP    lands on a floor in the bottom 2 rows of the room, more than 10 rows down: a pit with a floor in it (bug)
// Usage: node tools/check-pits.mjs [--json]. Exit 1 on any SUMP.
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const log = console.log; console.log = () => {};
const { ROOMS } = await import(path.join(root, 'src/game/rooms/index.js'));
const { SOLID, ONEWAY } = await import(path.join(root, 'src/game/world.js'));
const floors = [];
for (const n of [1, 2, 3, 4, 5, 6]) { try { floors.push((await import(path.join(root, `src/game/floors/floor${n}.js`))).FLOOR); } catch { /* no such floor */ } }
console.log = log;
const TILE = 8, json = process.argv.includes('--json');
const out = []; let bad = 0;
const roomCache = {};
for (const F of floors) for (const z of F.zones) {
  const mk = ROOMS[z.room]; if (!mk) continue;
  const room = roomCache[z.room] || (roomCache[z.room] = mk());
  const t = (x, y) => (x < 0 || x >= room.tw ? SOLID : y >= room.th ? -1 : y < 0 ? 0 : room.tiles[y * room.tw + x]);
  const floorT = (v) => v === SOLID || v === ONEWAY;
  const box = z.box || { x0: 0, y0: 0, x1: room.w, y1: room.h };
  const bx0 = Math.floor(box.x0 / TILE), bx1 = Math.ceil(box.x1 / TILE) - 1, by0 = Math.floor(box.y0 / TILE), by1 = Math.ceil(box.y1 / TILE) - 1;
  const hz = (x, y) => (room.hazards || []).some((h) => x * TILE + 4 >= h.x && x * TILE + 4 <= h.x + h.w && y * TILE + 4 >= h.y && y * TILE + 4 <= h.y + h.h);
  const stand = (x, y) => floorT(t(x, y)) && t(x, y - 1) !== SOLID && t(x, y - 2) !== SOLID && !hz(x, y - 1);
  const seen = new Set();
  for (let y = Math.max(1, by0); y <= Math.min(room.th - 1, by1 + 1); y++) for (let x = bx0; x <= bx1; x++) {
    if (!stand(x, y)) continue;
    for (const d of [-1, 1]) {
      const cx = x + d;
      if (cx < bx0 || cx > bx1 || floorT(t(cx, y)) || t(cx, y - 1) === SOLID || t(cx, y - 2) === SOLID) continue;
      let yy = y, kind = null, land = null;
      for (; yy < room.th; yy++) {
        if (hz(cx, yy)) { kind = 'HAZARD'; break; }
        if (floorT(t(cx, yy))) { land = yy; break; }
      }
      if (!kind) {
        if (land == null) kind = 'PIT';
        else if (land - y > 10 && land >= room.th - 2) kind = 'SUMP';
        else kind = 'FLOOR';
      }
      const key = z.id + ':' + cx + ':' + kind + ':' + land;
      if (seen.has(key)) continue;
      seen.add(key);
      // the hole's span on the row Kit falls past (one row below his feet): its middle is where a fall clears the walls
      const open = (c) => c >= 0 && c < room.tw && !floorT(t(c, y)) && t(c, y + 1) !== SOLID;
      let a = cx, b = cx;
      while (open(a - 1)) a--;
      while (open(b + 1)) b++;
      out.push({ zone: z.id, room: z.room, col: cx, fromRow: y, kind, landRow: land, drop: (land ?? room.th) - y, x: cx * TILE + 4, y: y * TILE, span: [a, b], mid: ((a + b + 1) / 2) * TILE });
      if (kind === 'SUMP') bad++;
    }
  }
}
if (json) console.log(JSON.stringify(out));
else {
  const by = {};
  for (const o of out) (by[o.zone] = by[o.zone] || []).push(o);
  for (const [zid, list] of Object.entries(by)) {
    const c = (k) => list.filter((o) => o.kind === k);
    console.log(`${zid} (${list[0].room}): PIT ${c('PIT').length}, HAZARD ${c('HAZARD').length}, SUMP ${c('SUMP').length}, deep FLOOR (>10 rows) ${c('FLOOR').filter((o) => o.drop > 10).length}`);
    for (const o of list.filter((o) => o.kind === 'SUMP' || (o.kind === 'FLOOR' && o.drop > 10) || o.kind === 'PIT')) console.log(`   ${o.kind.padEnd(6)} col ${o.col} from row ${o.fromRow} -> ${o.landRow ?? 'bottom'} (${o.drop} rows)`);
  }
  console.log(bad ? `FAIL: ${bad} pit(s) with a floor in them` : 'OK: no pit has a floor in it');
}
process.exit(bad ? 1 : 0);
