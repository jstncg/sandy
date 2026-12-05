// Kit's movement (Justin, Dec 5: "two options, tap jump and hold jump ... both fixed heights", fast fall on Down, "as
// fast as possible"). Runs the real controller (player.js, 60 fps) headless in flat test rooms and checks: every tap
// gives exactly the short hop and every hold exactly the tall jump; the tall jump is no lower than the old full jump
// (47.7 px), so no climb is lost; full run and a turn in 1-2 frames; a running slash and a roll keep the run; falling is
// faster than rising; Down in the air starts a fast fall at once, even mid-rise, and lands grounded; coyote time and
// the jump buffer work. Prints the numbers. Usage: node tools/check-move.mjs
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const log = console.log; console.log = console.warn = () => {};
const { T } = await import(path.join(root, 'src/game/tuning.js'));
const { createPlayer, updatePlayer } = await import(path.join(root, 'src/game/player.js'));
console.log = log;
let fails = 0, checks = 0; const MIN_CHECKS = 12;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const DT = 1 / 60;
const room = (tw, th, solid) => { const tiles = new Uint8Array(tw * th); for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) if (solid(x, y)) tiles[y * tw + x] = 1; return { tw, th, w: tw * 8, h: th * 8, tiles, start: { x: 40, y: 8 }, hazards: [] }; };
const FLAT = room(400, 30, (x, y) => y >= 28), FLOOR = 28 * 8;
const LEDGE = room(200, 40, (x, y) => (y >= 30 && x < 20) || y >= 38);
const IDLE = { left: () => false, right: () => false, up: () => false, down: () => false, jumpPressed: () => false, jumpHeld: () => false, slashPressed: () => false, rollPressed: () => false, walkHeld: () => false, slowHeld: () => false, mouse: null };
// s: dir(f), press[], held(f), slash[], roll[] (Down pressed), down(f) (Down held)
function sim(s, rm = FLAT, x = 80, y = FLOOR, frames = 240) {
  const p = createPlayer(x, y), ev = [], hist = []; let f = 0;
  const inp = { ...IDLE, left: () => s.dir && s.dir(f) < 0, right: () => s.dir && s.dir(f) > 0, down: () => !!(s.down && s.down(f)),
    jumpPressed: () => (s.press || []).includes(f), jumpHeld: () => !!(s.held && s.held(f)), slashPressed: () => (s.slash || []).includes(f), rollPressed: () => (s.roll || []).includes(f) };
  updatePlayer(p, IDLE, rm, DT, ev, null); // settle on the floor
  for (; f < frames; f++) { updatePlayer(p, inp, rm, DT, ev, null); hist.push({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, g: p.grounded }); }
  return { hist, ev };
}
function jump(hold, extra = {}) { // press Jump on frame 0, hold it `hold` frames
  const { hist } = sim({ press: [0], held: (f) => f < hold, ...extra });
  const top = Math.max(...hist.map((h) => FLOOR - h.y)), land = hist.findIndex((h, f) => f > 2 && h.g), apexF = hist.findIndex((h) => FLOOR - h.y === top);
  return { h: +top.toFixed(2), air: land, rise: apexF, fall: land - apexF };
}
const taps = [1, 2, 3, 4, 5].map((n) => jump(n).h), holds = [6, 8, 12, 20, 40, 90].map((n) => jump(n).h);
check(`every tap (Jump held 1-5 frames) is the short hop: exactly ${T.JUMP_SHORT} px`, taps.every((h) => Math.abs(h - T.JUMP_SHORT) < 0.5), { taps });
check(`every hold (6+ frames) is the tall jump: exactly ${T.JUMP_TALL} px`, holds.every((h) => Math.abs(h - T.JUMP_TALL) < 0.5), { holds });
check('the tall jump reaches at least the old full jump (47.7 px), so no climb is lost', holds[0] >= 47.7, { tall: holds[0] });
const tall = jump(60), short = jump(2);
// before Dec 5 the full jump was 48 frames in the air (hang at the apex while Jump was held, fall at rise gravity)
check('heavier fall: the tall jump comes down no slower than it went up, and is at most 40 frames in the air (was 48)', tall.fall <= tall.rise && tall.air <= 40, { tall, short });
const run = sim({ dir: () => 1 }).hist, turn = sim({ dir: (f) => (f < 30 ? 1 : -1) }).hist.slice(30);
const topF = run.findIndex((h) => h.vx >= T.RUN - 0.01) + 1, turnF = turn.findIndex((h) => h.vx <= -T.RUN + 0.01) + 1;
check('full run speed from a standstill in 1 frame, a full turn in at most 2', topF === 1 && turnF <= 2, { topF, turnF, RUN: T.RUN });
const sl = sim({ dir: () => 1, slash: [30] }).hist.slice(30, 50).map((h) => h.vx);
check('a running slash keeps the run (was cut to 35%)', Math.min(...sl) >= T.RUN - 1, { minVx: +Math.min(...sl).toFixed(1) });
const rl = sim({ dir: () => 1, roll: [30] }).hist.slice(30, 70).map((h) => h.vx);
check('a roll never drops below a run, during or after it', Math.min(...rl) >= T.RUN - 1, { minVx: +Math.min(...rl).toFixed(1) });
const ff = sim({ press: [0], held: () => true, roll: [8], down: (f) => f >= 8 }).hist;
const ffLand = ff.findIndex((h, f) => f > 8 && h.g);
check('Down pressed mid-rise starts the fast fall on that frame', ff[8].vy > 0 && ff[7].vy < 0, { before: +ff[7].vy.toFixed(0), after: +ff[8].vy.toFixed(0) });
check('a fast fall lands well before a plain fall', ffLand > 0 && ffLand < tall.air - 15, { fastFall: ffLand, plain: tall.air });
const ffApex = sim({ press: [0], held: () => true, roll: [22], down: (f) => f >= 22 }).hist, a = ffApex.findIndex((h, f) => f > 22 && h.g);
check('a fast fall from the apex lands grounded (no sub-pixel hover above the floor)', a > 0 && ffApex[a].y === FLOOR, { land: a, y: ffApex[a] && ffApex[a].y });
const off = sim({ dir: () => 1 }, LEDGE, 120, 240, 120).hist.findIndex((h) => !h.g);
const coy = (n) => sim({ dir: () => 1, press: [off + n], held: (f) => f >= off + n }, LEDGE, 120, 240, 120).ev.some((e) => e.type === 'jump');
check(`coyote time: Jump up to ${Math.floor(T.COYOTE * 60) - 1} frames after running off a ledge still jumps`, coy(1) && coy(Math.floor(T.COYOTE * 60) - 1), { frames: Math.floor(T.COYOTE * 60) - 1 });
const fallLand = sim({}, FLAT, 80, FLOOR - 40, 120).hist.findIndex((h) => h.g);
const buf = sim({ press: [fallLand - 6], held: (f) => f >= fallLand - 6 }, FLAT, 80, FLOOR - 40, 120).ev.some((e) => e.type === 'jump');
check('jump buffer: Jump pressed 6 frames before landing jumps on landing', buf, { landFrame: fallLand });
const runTall = jump(60, { dir: () => 1 }), runShort = jump(2, { dir: () => 1 });
console.log('numbers:', JSON.stringify({ short: T.JUMP_SHORT, tall: T.JUMP_TALL, holdMs: T.JUMP_HOLD * 1000, tallAirFrames: tall.air, shortAirFrames: short.air, runTallAirFrames: runTall.air, runShortAirFrames: runShort.air }));
if (checks < MIN_CHECKS) { console.log(`FAIL  only ${checks} checks ran (MIN_CHECKS ${MIN_CHECKS})`); process.exit(1); }
console.log(fails ? `${fails} FAILED of ${checks}` : `ALL ${checks} PASSED`);
process.exit(fails ? 1 : 0);
