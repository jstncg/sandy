// The 1-1 deflect lesson (Justin, Dec 4 pm: "can u teach users to deflect bullets"). Plays it: the street is blocked at
// the wall until a shot goes back, the gunman's shots can't kill Kit, nobody else hears them, one slash at the shot
// ends the lesson for good and kills the gunman, and the way on opens. Usage: node tools/e2e-lesson.mjs
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0; const MIN_CHECKS = 12; // vacuous-truth guard (tools/lint.mjs test-guard)
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${base}?play&test&zone=1-1`);
await page.waitForFunction(() => window.__step && window.__game && window.__game.zone);
const r = await page.evaluate(() => {
  const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  const click = (wx, wy) => { const c = document.getElementById('game'), r = c.getBoundingClientRect(), g = __game, o = { clientX: r.left + (wx - g.cam.x) / 480 * r.width, clientY: r.top + (wy - g.cam.y) / 270 * r.height, button: 0, bubbles: true }; c.dispatchEvent(new MouseEvent('mousemove', o)); c.dispatchEvent(new MouseEvent('mousedown', o)); window.dispatchEvent(new MouseEvent('mouseup', o)); };
  const g = __game, p = g.player, L = g.lesson, out = { lesson: !!L, kind: L && L.kind, wall: L && L.wall };
  if (!L) return out;
  const gun = L.e; out.gun = gun && { kind: gun.kind, x: gun.x };
  const thug = g.enemies.find((e) => e.zone === '1-1' && !e.lesson && e.x0 === 200);
  const others = g.enemies.filter((e) => e.zone === '1-1' && e !== gun && e !== thug);
  g.readyT = 0; g.revealT = 0; g.titleCard = null; __step(5);
  p.x = 150; p.y = 328; p.graceT = 0; p.idleGrace = 0;
  __step(60); out.quietWhileThugLives = L.fired === 0 && !L.on;
  thug.dead = true; thug.x = -999;
  key('KeyD', true); let maxX = 0;
  for (let f = 0; f < 300; f++) { __step(1); maxX = Math.max(maxX, p.x); }
  key('KeyD', false);
  out.maxX = Math.round(maxX * 10) / 10; out.fired = L.fired; out.hits = L.hits; out.on = L.on; out.alive = g.state === 'play' && !p.caught;
  out.othersCalm = others.every((e) => e.state !== 'fight' && e.state !== 'alert' && e.state !== 'notice'); out.otherStates = [...new Set(others.map((e) => e.state))];
  // now slash the next shot back: click at it once it is 14 px from Kit
  let f = 0, clicked = false;
  for (; f < 400 && !L.done; f++) {
    const b = g.bullets.find((q) => q.lesson && q.owner === 'enemy');
    if (b && !clicked && Math.abs(b.x - p.x) < 14) { click(gun.x, gun.y - 16); clicked = true; }
    if (clicked && !(g.bullets.some((q) => q.lesson && q.owner === 'enemy'))) clicked = false;
    __step(1);
  }
  out.done = L.done; out.deflected = L.deflected; out.frames = f; __step(90);
  out.gunDead = !!gun.dead; out.hint = !!g.hints['lesson:deflect'];
  key('KeyD', true); for (let k = 0; k < 90; k++) __step(1); key('KeyD', false);
  out.pastWall = Math.round(p.x);
  __resetZone('restart'); out.doneAfterRestart = g.lesson && g.lesson.done;
  return out;
});
check('1-1 has the deflect lesson and its gunman', r.lesson && r.kind === 'deflect' && r.gun && r.gun.kind === 'gunman', r);
check('the gunman waits while the first thug still stands', r.quietWhileThugLives, r);
check('he fires at Kit once the street is his', r.fired >= 2 && r.on, r);
check('Kit cannot walk past the wall before slashing a shot back', r.maxX <= r.wall + 0.5, r);
check('a lesson shot that hits Kit does not kill him', r.hits >= 1 && r.alive, r);
check('nobody else hears the lesson shots', r.othersCalm, r);
check('one slash at the shot ends the lesson and the returned shot drops the gunman', r.done && r.deflected === 1 && r.gunDead, r);
check('then the street is open', r.pastWall > r.wall + 20, r);
check('the lesson stays done after a restart', r.hint && r.doneAfterRestart, r);
// The movement lesson at the start of 1-1 (Justin, Dec 4: "in the beginning there's no S to roll to teach the user"):
// A/D MOVE, then SPACE JUMP, then S + A/D ROLL, each retiring once Kit has done it.
const mp = await browser.newPage({ viewport: { width: 960, height: 540 } });
mp.on('pageerror', (e) => errors.push(e.message));
await mp.goto(`${base}?play&test&zone=1-1`);
await mp.waitForFunction(() => window.__step && window.__game && window.__game.zone);
const mv = await mp.evaluate(() => {
  const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  const g = __game, p = g.player, steps = [];
  g.readyT = 0; g.titleCard = null; p.graceT = 99; p.idleGrace = 99; g.enemies.length = 0; if (g.room.hazards) g.room.hazards.length = 0; __step(5);
  const step = () => (g.moveLesson && g.moveLesson.step) || null;
  steps.push(step());
  key('KeyD', true); for (let i = 0; i < 25; i++) __step(1); key('KeyD', false); __step(10); steps.push(step());
  for (let i = 0; i < 60 && !p.grounded; i++) __step(1); const air = { x: p.x, y: p.y, grounded: p.grounded };
  key('Space', true); __step(4); key('Space', false); for (let i = 0; i < 50; i++) __step(1); steps.push(step()); steps.push(air.grounded);
  key('KeyD', true); __step(2); key('KeyS', true); __step(3); key('KeyS', false); for (let i = 0; i < 40; i++) __step(1); key('KeyD', false); __step(5); steps.push(step());
  return { steps, used: { ...g.used } };
});
check('1-1 opens by teaching A/D MOVE, then SPACE JUMP, then S + A/D ROLL', mv.steps[0] === 'move' && mv.steps[1] === 'jump' && mv.steps[2] === 'roll', mv);
check('each step retires once done: after a roll nothing is left on screen', mv.steps[4] === null, mv);
const mv2 = await mp.evaluate(() => { const g = __game; for (const k of Object.keys(g.used)) delete g.used[k]; g.moveLesson = null; g.floor.n = 2; __step(3); const a = g.moveLesson; g.floor.n = 1; return { onFloor2: !!(a && a.step) }; });
check('the movement prompts only show on floor 1', mv2.onFloor2 === false, mv2);
await mp.close();
check('no page errors', errors.length === 0, errors.slice(0, 3));
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
await browser.close(); server.close(); process.exitCode = fails ? 1 : 0;
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); process.exitCode = 1; }
