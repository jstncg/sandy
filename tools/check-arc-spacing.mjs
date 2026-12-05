// Arc spacing (Justin, Dec 5: "i dont want people to ever be so close to the other side of the electric wall ... they
// should be able to roll, get out of roll and then slash"). A slash cancels a roll, so slashing at a man standing just
// past a blue arc means standing up inside the arc and dying. Rule: for every enemy on the floor an arc stands on, on
// the far side from the zone's entry, Kit's whole roll (started with his front touching the arc) ends before the
// enemy's body (spawn spot and patrol beat). Roll length comes from tuning.js, so a roll change re-checks every zone.
// Usage: node tools/check-arc-spacing.mjs   (exit 1 on any enemy too close)
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const log = console.log; console.log = console.warn = () => {};
const { ROOMS } = await import(path.join(root, 'src/game/rooms/index.js'));
const { FLOORS } = await import(path.join(root, 'src/game/floors/index.js'));
const { T } = await import(path.join(root, 'src/game/tuning.js'));
console.log = log;
const ROLL = T.ROLL_TIME * (T.ROLL_SPEED + T.ROLL_END_SPEED) / 2, KIT = T.HIT_W / 2, BODY = 4; // enemy half width
let fails = 0, checked = 0, arcsSeen = 0;
for (const f of FLOORS) if (f) for (const z of f.zones) {
  if (!ROOMS[z.room]) continue;
  console.log = () => {}; const r = ROOMS[z.room](); console.log = log;
  const blocks = []; // touching arc tiles merged into one arc
  for (const h of (r.hazards || []).filter((q) => q.arc && !q.fence)) {
    const b = blocks.find((q) => h.x <= q.x1 && h.x + h.w >= q.x0 && h.y <= q.y1 && h.y + h.h >= q.y0);
    if (b) { b.x0 = Math.min(b.x0, h.x); b.x1 = Math.max(b.x1, h.x + h.w); b.y0 = Math.min(b.y0, h.y); b.y1 = Math.max(b.y1, h.y + h.h); }
    else blocks.push({ x0: h.x, x1: h.x + h.w, y0: h.y, y1: h.y + h.h });
  }
  arcsSeen += blocks.length;
  for (const b of blocks) for (const e of z.enemies || []) {
    if (e.kind === 'turret' || Math.abs(e.y - b.y1) > 2) continue; // only men standing on the floor the arc stands on
    const xs = [e.x, ...(e.patrol || [])], lo = Math.min(...xs) - BODY, hi = Math.max(...xs) + BODY;
    const fromLeft = z.entry.x < b.x0;
    if (fromLeft ? hi <= b.x0 : lo >= b.x1) continue; // on the entry side: met before the arc
    const gap = fromLeft ? lo - b.x1 : b.x0 - hi, need = Math.ceil(ROLL - (b.x1 - b.x0)); // roll from front-at-arc to back-past-roll
    checked++;
    const ok = gap >= need;
    if (!ok) fails++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${z.id} ${e.kind || 'thug'} at x ${e.x}${e.patrol ? ' beat ' + e.patrol.join('-') : ''}: ${gap} px past the arc at x ${b.x0}-${b.x1} (needs ${need})`);
  }
}
console.log(`roll ${ROLL.toFixed(1)} px; ${arcsSeen} arcs, ${checked} enemies past one`);
if (arcsSeen < 5 || checked < 5) { console.log('FAIL  too few arcs or enemies checked (vacuous)'); process.exit(1); }
console.log(fails ? `FAIL  ${fails} enemies too close past an arc` : 'PASS  every enemy past an arc leaves room for a whole roll');
process.exit(fails ? 1 : 0);
