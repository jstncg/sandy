// Difficulty curve per section (Dec 4: "enemies ramp up... report numbers"). Threat = sum of per-kind weights:
// thug 1, turret 1.5, gunman 2, shotgunner 2.5, brute 3, parry 3. Also the longest stretch along x (tiles) with no enemy
// and no hazard: one screen (60 tiles) or more of nothing is a dead stretch. Exits 1 when a stage's threat does not rise
// over the stage before it, or when a section has a dead stretch. Usage: node tools/difficulty.mjs
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const log = console.log; console.log = console.warn = () => {};
const { ROOMS } = await import(path.join(root, 'src/game/rooms/index.js'));
console.log = log;
const W = { thug: 1, turret: 1.5, gunman: 2, shotgunner: 2.5, brute: 3, parry: 3 };
let bad = 0, prev = 0;
log('zone  room   size      enemies threat  dead-stretch  kinds');
for (const n of [1, 2, 3, 4]) {
  const { FLOOR } = await import(path.join(root, 'src/game/floors/floor' + n + '.js'));
  let stage = 0;
  for (const z of FLOOR.zones) {
    console.log = () => {}; const r = ROOMS[z.room](); console.log = log;
    const es = z.enemies || [], kinds = {}; let t = 0;
    for (const e of es) { const k = e.kind || 'thug'; kinds[k] = (kinds[k] || 0) + 1; t += W[k] ?? 1; }
    const xs = [z.entry.x, ...es.map((e) => e.x), ...(r.hazards || []).map((h) => h.x), z.next ? z.next.x0 : r.w].map((x) => Math.floor(x / 8)).sort((a, b) => a - b);
    let gap = 0; for (let i = 1; i < xs.length; i++) gap = Math.max(gap, xs[i] - xs[i - 1]);
    if (gap >= 60) bad++;
    stage += t;
    log(`${z.id.padEnd(5)} ${z.room.padEnd(6)} ${(r.tw + 'x' + r.th).padEnd(9)} ${String(es.length).padStart(7)} ${t.toFixed(1).padStart(6)} ${String(gap).padStart(8)}${gap >= 60 ? ' DEAD' : '     '}  ${JSON.stringify(kinds)}`);
  }
  const rise = stage > prev; if (!rise) bad++;
  log(`stage ${n} threat ${stage.toFixed(1)}${rise ? '' : '  NOT ABOVE STAGE ' + (n - 1)}`); prev = stage;
}
log(bad ? `${bad} PROBLEMS` : 'RAMP OK');
process.exit(bad ? 1 : 0);
