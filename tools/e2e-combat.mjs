// Combat checks (Katana Zero controls): slash kills, no slash lunge, time slow meter, deflect, throw, roll, bullets kill.
// Step-driven (?test), real DOM key and mouse events. Usage: PW=... node tools/e2e-combat.mjs <outDir>
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/combat'); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0;
let checks = 0; // vacuous-truth guard: a run that checks less than MIN_CHECKS things is a failure, not a green
const MIN_CHECKS = 15;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };

// helpers installed in the page: key(code, down), mouse(button, wx, wy) aims at a WORLD point and presses
const HELPERS = () => {
  window.__key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  window.__aim = (wx, wy) => {
    const c = document.getElementById('game'), r = c.getBoundingClientRect(), g = __game;
    const cx = r.left + (wx - g.cam.x) / 480 * r.width, cy = r.top + (wy - g.cam.y) / 270 * r.height;
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: cx, clientY: cy, bubbles: true }));
    return { cx, cy };
  };
  window.__click = (button, wx, wy) => {
    const { cx, cy } = __aim(wx, wy), c = document.getElementById('game');
    c.dispatchEvent(new MouseEvent('mousedown', { clientX: cx, clientY: cy, button, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: cx, clientY: cy, button, bubbles: true }));
  };
  // a flat test arena: stand Kit on the floor at the m1 start, clear the enemies
  window.__arena = () => { const g = __game; g.enemies.length = 0; g.bullets.length = 0; g.items.length = 0; __step(30); return g.player; };
};
async function open(q = 'room=m1') {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?play&test&' + q);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  await page.evaluate(HELPERS);
  return { page, errors, ev: (fn, a) => page.evaluate(fn, a) };
}

{ // 1. slash kills a thug in reach; kill count, coins, lunge refill
  const { page, errors, ev } = await open();
  const r = await ev(async () => {
    const { createEnemy } = await import('/src/game/enemies.js');
    const p = __arena(); const e = createEnemy({ kind: 'thug', x: p.x + 18, y: p.y, face: -1 }); __game.enemies.push(e);
    __click(0, p.x + 40, p.y - 7); __step(12);
    return { dead: !!e.dead, kills: __game.kills, coins: __game.coins, state: __game.state };
  });
  check('click slashes toward the cursor and kills a thug in one hit', r.dead && r.kills === 1 && r.state === 'play', r);
  await page.screenshot({ path: path.join(out, '1-slash-kill.png') });
  // a thug left alone kills Kit
  const r2 = await ev(async () => {
    const { createEnemy } = await import('/src/game/enemies.js');
    const p = __game.player; const e = createEnemy({ kind: 'thug', x: p.x + 40, y: p.y, face: -1 }); __game.enemies.push(e);
    let died = false; for (let i = 0; i < 240 && !died; i++) { __step(1); died = __game.state === 'caught'; }
    return { died, deaths: __game.deaths || 0 };
  });
  check('a thug Kit ignores kills Kit (one hit)', r2.died, r2);
  check('no page errors', !errors.length, errors.slice(0, 3));
  await page.close();
}
{ // 2. no slash lunge (Justin, Dec 3), but every air slash nudges Kit very slightly along the aim (Justin, Dec 4).
  // The nudge must never replace a jump: a few px of extra height at most, even with every swing spammed.
  const { page, ev } = await open();
  const r = await ev(() => {
    const peak = (swings, sideways) => { // jump, then swing up (or sideways) on the way up; highest point and top side speed
      const p = __arena(); __step(20); const y0 = p.y; __key('Space', true); __step(14); __key('Space', false);
      let minY = p.y, maxVx = 0;
      let n = 0, last = -99; for (let i = 0; i < 90; i++) { if (n < swings && (n ? i - last >= 20 : p.vy > -30)) { n++; last = i; __click(0, sideways ? p.x + 200 : p.x, sideways ? p.y - 7 : p.y - 200); } __step(1); minY = Math.min(minY, p.y); maxVx = Math.max(maxVx, Math.abs(p.vx)); if (p.grounded) break; }
      return { h: y0 - minY, maxVx };
    };
    const plain = peak(0), one = peak(1), spam = peak(3), side = peak(1, true);
    return { plain: +plain.h.toFixed(1), one: +one.h.toFixed(1), spam: +spam.h.toFixed(1), sideVx: Math.round(side.maxVx) };
  });
  check('an air slash up lifts Kit a little (0.5 to 6 px over a plain jump)', r.one - r.plain >= 0.5 && r.one - r.plain <= 6, r);
  check('spamming air slashes never adds more than 8 px (it can not replace a jump)', r.spam - r.plain <= 8, r);
  check('a sideways air slash nudges Kit along the aim (side speed 40 to 200)', r.sideVx >= 40 && r.sideVx <= 200, r);
  const r3 = await ev(() => { // a plain click on the ground slashes in place
    const p = __arena(); __step(20); p.vx = 0; const x0 = p.x; __click(0, p.x + 80, p.y - 8); __step(15);
    return { moved: Math.round(Math.abs(p.x - x0)) };
  });
  check('a plain click on the ground slashes in place', r3.moved <= 8, r3);
  const r4 = await ev(() => { // holding toward the aim: no faster than a run
    const p = __arena(); __step(20); p.vx = 0; const x0 = p.x; __key('KeyD', true); __click(0, p.x + 80, p.y - 8); let maxVx = 0; for (let i = 0; i < 8; i++) { __step(1); maxVx = Math.max(maxVx, Math.abs(p.vx)); } __key('KeyD', false);
    return { moved: Math.round(Math.abs(p.x - x0)), maxVx: Math.round(maxVx) };
  });
  check('a ground slash never moves Kit faster than a run (180)', r4.maxVx <= 182, r4);
  await page.close();
}
{ // 3. time slow: Shift slows the world, drains the meter, snaps back when empty
  const { page, ev } = await open();
  const r = await ev(() => {
    __arena(); const g = __game;
    __key('ShiftLeft', true); __step(20);
    const on = { on: g.slow.on, k: +g.slow.k.toFixed(2), meter: +g.slow.meter.toFixed(2), vis: +g.slow.vis.toFixed(2) };
    return on;
  });
  check('holding Shift slows time (world speed about 0.2, meter draining)', r.on && r.k < 0.3 && r.meter < 1, r);
  await page.screenshot({ path: path.join(out, '3-time-slow.png') });
  const r2 = await ev(() => { const g = __game; let empty = -1; for (let i = 0; i < 420 && empty < 0; i++) { __step(1); if (!g.slow.on) empty = i; } __step(10); return { on: g.slow.on, emptyAfterSteps: empty, lock: g.slow.lock, k: +g.slow.k.toFixed(2) }; });
  check('the meter runs out and time snaps back to full speed while Shift is still held', !r2.on && r2.emptyAfterSteps > 120 && r2.lock && r2.k > 0.9, r2);
  const r3 = await ev(() => { const g = __game; __key('ShiftLeft', false); __step(60 * 5); return { meter: +g.slow.meter.toFixed(2) }; });
  check('the meter refills after letting go', r3.meter > 0.5, r3);
  const r4 = await ev(async () => { // a kill gives nothing back (Justin, Dec 3: a fixed bar that only recharges after release)
    const { createEnemy } = await import('/src/game/enemies.js');
    const g = __game, p = g.player; g.slow.meter = 0.5; __key('ShiftLeft', true); __step(2);
    const before = g.slow.meter; const e = createEnemy({ kind: 'thug', x: p.x + 18, y: p.y, face: -1 }); g.enemies.push(e);
    p.slashCD = 0; __click(0, p.x + 40, p.y - 7); __step(8); const after = g.slow.meter; __key('ShiftLeft', false);
    return { dead: !!e.dead, before: +before.toFixed(3), after: +after.toFixed(3) };
  });
  check('a kill does not refill the Sandevistan', r4.dead && r4.after <= r4.before, r4);
  await page.close();
}
{ // 4. bullets: one kills Kit; a slash sends it back and kills the shooter
  const { page, ev } = await open();
  const r = await ev(async () => {
    const { createEnemy } = await import('/src/game/enemies.js');
    const p = __arena(); const g = __game;
    const shooter = createEnemy({ kind: 'gunman', x: p.x + 120, y: p.y, face: -1 }); shooter.dead = false;
    g.enemies.push(shooter); shooter.update = null;
    g.bullets.push({ x: p.x + 40, y: p.y - 8, vx: -240, vy: 0, owner: 'enemy', t: 0 });
    __step(4); __click(0, p.x + 40, p.y - 8);
    let back = false; for (let i = 0; i < 20; i++) { __step(1); back = back || g.bullets.some((b) => b.owner === 'player'); }
    let shooterDead = false; for (let i = 0; i < 60 && !shooterDead; i++) { __step(1); shooterDead = !!shooter.dead; }
    return { back, shooterDead, state: g.state };
  });
  check('slashing a bullet deflects it', r.back && r.state === 'play', r);
  check('the deflected bullet kills the shooter', r.shooterDead, r);
  const r2 = await ev(() => {
    const p = __arena(); const g = __game; g.state = 'play'; p.caught = false;
    g.bullets.push({ x: p.x + 50, y: p.y - 8, vx: -240, vy: 0, owner: 'enemy', t: 0 });
    let died = false; for (let i = 0; i < 40 && !died; i++) { __step(1); died = g.state === 'caught'; }
    return { died };
  });
  check('an enemy bullet kills Kit', r2.died, r2);
  await page.close();
}
{ // 5. throw: right click picks up, right click throws toward the cursor, the throw kills
  const { page, ev } = await open();
  const r = await ev(async () => {
    const { createEnemy } = await import('/src/game/enemies.js');
    const p = __arena(); const g = __game;
    g.items.push({ kind: 'bottle', x: p.x + 2, y: p.y });
    __click(2, p.x + 80, p.y - 8); __step(2);
    const held = p.held;
    const e = createEnemy({ kind: 'thug', x: p.x + 70, y: p.y, face: 1 }); g.enemies.push(e);
    __click(2, p.x + 70, p.y - 14); __step(2);
    const flying = g.bullets.some((b) => b.kind === 'throw');
    let dead = false; for (let i = 0; i < 40 && !dead; i++) { __step(1); dead = !!e.dead; }
    return { held, flying, dead, after: p.held };
  });
  check('right click picks up an item', r.held === 'bottle', r);
  check('right click throws it and it knocks a thug out', r.flying && r.dead && !r.after, r);
  await page.close();
}
{ // 6. roll: S rolls with invulnerability; Ctrl walks slower
  const { page, ev } = await open();
  const r = await ev(() => {
    const p = __arena();
    __key('ArrowRight', true); __step(20); const run = Math.abs(p.vx);
    __key('ControlLeft', true); __step(20); const walk = Math.abs(p.vx); __key('ControlLeft', false);
    __key('KeyS', true); __step(3); const roll = { rolling: p.roll > 0, invuln: p.invuln > 0, h: p.h }; __key('KeyS', false); __key('ArrowRight', false);
    return { run: Math.round(run), walk: Math.round(walk), ...roll };
  });
  check('S rolls (invulnerable, low)', r.rolling && r.invuln && r.h < 14, r);
  check('Ctrl walks', r.walk < r.run * 0.6, r);
  await page.close();
}
{ // 7. every room has far more enemies and some items now
  const { page, ev } = await open();
  const ids = fs.readdirSync(path.join(root, 'docs/blockouts')).map((f) => f.replace('.txt', '')).filter((id) => /^(m[1-3]|s[1-4]|k[1-3]|t[1-4])$/.test(id)).sort(); // the free-roam world; Justin's stage rooms (m4+, s5+, k4+, t5+) are hand-placed only
  const counts = await ev(async (ids) => {
    const { ROOMS } = await import('/src/game/rooms/index.js'); const E = await import('/src/game/enemies.js');
    const o = {}; for (const id of ids) { const r = ROOMS[id](); o[id] = [r.enemies.length, E.populate(r, 1).length, E.populateItems(r, 2).length]; } return o;
  }, ids);
  const total = Object.values(counts).reduce((a, c) => a + c[0] + c[1], 0), base = Object.values(counts).reduce((a, c) => a + c[0], 0);
  check('far more enemies across the world (base, extra, items per room)', total >= base * 2.5 && Object.values(counts).every((c) => c[0] + c[1] >= 1), { base, total, counts });
  await page.close();
}
await browser.close(); server.close();
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  vacuous run: only ${checks} of ${MIN_CHECKS} checks ran`); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
