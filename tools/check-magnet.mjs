// Slash magnetism (Justin, Dec 5: "if ur super close to the enemy, just allow the character to just dash slightly forward
// and hit the enemy ... they shouldn't be punished for just barely missing"). Calls enemies.js slashMagnet/stepMagnet on
// test rooms: a cut that just misses a man carries Kit up to MAGNET.RANGE px along the swing and lands inside the cut's
// live window; never past a wall, a blue arc or a ledge, never toward a man behind Kit or a guarded front.
// Usage: node tools/check-magnet.mjs
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const log = console.log; console.log = console.warn = () => {};
const { slashMagnet, stepMagnet, enemyHitBy, slashBlockedBy, MAGNET } = await import(path.join(root, 'src/game/enemies.js'));
const { slashHit } = await import(path.join(root, 'src/game/player.js'));
const { T } = await import(path.join(root, 'src/game/tuning.js'));
console.log = log;
let fails = 0, checks = 0; const MIN_CHECKS = 10;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const tw = 80, th = 40, base = new Uint8Array(tw * th); for (let x = 0; x < tw; x++) base[38 * tw + x] = base[39 * tw + x] = 1;
const room = (edit) => { const tiles = base.slice(); const r = { tw, th, w: tw * 8, h: th * 8, tiles, hazards: [] }; if (edit) edit(r); return r; };
const kit = (x, dx = 1) => ({ x, y: 304, vx: 0, vy: 0, w: 6, h: 14, grounded: true, caught: false, facing: Math.sign(dx) || 1, slash: { t: 0, dur: T.SLASH_TIME, dx, dy: 0, hit: new Set() } });
const man = (x, kind = 'thug', facing = -1) => ({ kind, x, y: 304, w: kind === 'brute' ? 12 : 8, h: kind === 'brute' ? 38 : 30, facing, dead: false });
const hf = (p) => (x, y, r) => slashHit(p, x, y, r || 0);
// the farthest a man can stand and still be cut with no help: the reach today
let reach = 0; for (let g = 0; g < 60; g++) { const p = kit(100); if (enemyHitBy(man(100 + g), hf(p))) reach = g; }
const run = (p, e, rm) => { const m = slashMagnet(p, [e], rm, hf(p)); return m; };
let p = kit(100), m = run(p, man(100 + reach + 8), room());
check(`a cut that misses by 8 px: Kit is carried forward and it lands (reach ${reach} px from Kit's centre to the man's)`, !!m && m.x - 100 >= 1 && m.x - 100 <= MAGNET.RANGE && (() => { p.x = m.x; return enemyHitBy(man(100 + reach + 8), hf(p)); })(), { reach, to: m && m.x });
p = kit(100); m = run(p, man(100 + reach + MAGNET.RANGE), room());
check(`a miss by the full range (${MAGNET.RANGE} px, ${(MAGNET.RANGE / 8).toFixed(2)} tiles) still gets help`, !!m, m);
p = kit(100); m = run(p, man(100 + reach + MAGNET.RANGE + 3), room());
check('a man farther than that: no help, the cut misses', m === null, m);
p = kit(100); m = run(p, man(100 + reach - 2), room());
check('a cut that lands anyway: Kit is not moved', m === null, m);
p = kit(100, -1); m = run(p, man(100 + reach + 6), room());
check('a man behind the swing: no help', m === null, m);
p = kit(100); m = run(p, man(100 + reach + 8), room((r) => r.hazards.push({ arc: true, x: 104, y: 288, w: 8, h: 16 })));
check('never carried into a blue arc', m === null, m);
p = kit(100); m = run(p, man(100 + reach + 8), room((r) => { for (let x = 13; x < 20; x++) r.tiles[38 * tw + x] = r.tiles[39 * tw + x] = 0; }));
check('never carried off a ledge (the floor ends 3 px ahead)', m === null, m);
p = kit(100); m = run(p, man(100 + reach + 8), room((r) => { for (let y = 30; y < 38; y++) r.tiles[y * tw + 13] = 1; }));
check('never carried into a wall', m === null, m);
p = kit(100); m = run(p, man(100 + reach + 10, 'brute', -1), room());
const back = man(100 + reach + 10, 'brute', 1); const p2 = kit(100), m2 = run(p2, back, room());
check('not toward a brute\'s guarded front; yes toward his back', m === null && !!m2 && (() => { p2.x = m2.x; return !slashBlockedBy(back, p2); })(), { front: m, back: m2 });
p = kit(100); p.magnet = run(p, man(100 + reach + MAGNET.RANGE), room()); let f = 0; const dt = 1 / 60, r0 = room();
while (p.magnet && f < 20) { stepMagnet(p, r0, dt); f++; }
check(`the carry is quick: done in ${f} frames, inside the cut's live window (${Math.round(T.SLASH_ACTIVE * 60)} frames)`, f >= 1 && f / 60 < T.SLASH_ACTIVE, { frames: f, x: p.x });
if (checks < MIN_CHECKS) { console.log(`FAIL  only ${checks} checks ran`); process.exit(1); }
console.log(fails ? `${fails} FAILED of ${checks}` : `ALL ${checks} PASSED`);
process.exit(fails ? 1 : 0);
