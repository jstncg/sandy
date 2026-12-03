// Boss checks (the Collector, docs/ZONES-SPEC.md section 5): phases after 3 hits each, frontal slashes blocked, a
// deflected bullet hurts him in phase 1, the stomp shockwave kills a grounded Kit but not one on a wall, the phase
// checkpoint restores, the thrown gun ends the fight, no page errors. Step-driven (?test&room=boss), real DOM input.
// Also saves 2 screenshots per phase (readability in the dark). Usage: PW=... node tools/e2e-boss.mjs [outDir]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/boss'); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0;
let checks = 0; // vacuous-truth guard: a run that checks less than MIN_CHECKS things is a failure, not a green
const MIN_CHECKS = 20;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };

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
  // Kit standing on the floor at x, the boss parked (no attack starts) at bx facing face
  window.__setup = (x, bx, face) => {
    const g = __game, p = g.player, b = g.boss;
    p.x = x; p.y = b.ar.floorY; p.vx = 0; p.vy = 0; p.graceT = 0; p.invuln = 0; p.slashCD = 0;
    b.x = bx; b.facing = face; b.state = 'idle'; b.t = 0; b.gapT = 999; b.aim = null; b.laser = null; b.mines = []; b.waves = [];
    g.bullets.length = 0; g.slow.meter = 1; g.respawnFreeze = 0;
    __step(2); return { p, b, g };
  };
  window.__waitState = (pred, max = 240) => { for (let i = 0; i < max; i++) { if (pred()) return i; __step(1); } return -1; };
  // a real deflect: an enemy shot flies at Kit; Kit slashes toward the boss's chest
  window.__deflectHit = () => {
    const { p, b, g } = __setup(150, 300, -1);
    const h0 = b.hits;
    g.bullets.push({ x: p.x + 34, y: p.y - 8, px: p.x + 34, py: p.y - 8, vx: -240, vy: 0, owner: 'enemy', t: 0, kind: 'bullet', boss: true });
    __step(2); __click(0, b.x, b.y - 32);
    const n = __waitState(() => b.hits > h0, 90);
    const caught = g.state === 'caught';
    __waitState(() => b.state !== 'hurt', 80);
    return { hit: b.hits > h0, hits: b.hits, frames: n, caught };
  };
  // a mine sent back into him (phase 2)
  window.__mineHit = () => {
    const { p, b, g } = __setup(150, 300, -1);
    const h0 = b.hits;
    b.mines.push({ x: p.x + 14, y: b.ar.floorY - 2, vx: 0, vy: 0, state: 'armed', t: 0, seed: 1 });
    __step(1); __click(0, b.x, b.y - 30);
    const n = __waitState(() => b.hits > h0, 90);
    const caught = g.state === 'caught';
    __waitState(() => b.state !== 'hurt', 80);
    return { hit: b.hits > h0, hits: b.hits, frames: n, caught };
  };
};

async function open() {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?play&test&room=boss');
  await page.waitForFunction(() => window.__step && window.__game && window.__game.boss);
  await page.evaluate(HELPERS);
  await page.evaluate(() => __step(5));
  return { page, errors, ev: (fn, a) => page.evaluate(fn, a) };
}
const shot = (page, name) => page.screenshot({ path: path.join(out, name + '.png') });

const { page, errors, ev } = await open();

// ---- phase 1
{
  const r = await ev(() => { const { b } = __setup(180, 320, -1); return { phase: b.phase, hits: b.hits, state: b.state, room: __game.room.id, enemies: __game.enemies.length }; });
  check('the arena loads with the boss in phase 1, no stray enemies', r.room === 'boss' && r.phase === 0 && r.hits === 0 && r.enemies === 0, r);
  // shot: the volley's red aim line
  await ev(() => { const { b } = __setup(140, 330, -1); b.state = 'volley'; b.shot = 0; b.aimT = 0.4; b.aimDir = null; __step(12); });
  await shot(page, 'p1-volley-aim');
  const blk = await ev(() => {
    const { p, b, g } = __setup(300, 330, -1);
    const h0 = b.hits; __click(0, b.x, b.y - 30);
    let blocked = false; for (let i = 0; i < 12; i++) { __step(1); }
    blocked = b.hits === h0;
    return { blocked, hits: b.hits, kitVx: Math.round(p.vx), kitX: Math.round(p.x), state: g.state, sparks: b.sparks.length };
  });
  check('a frontal slash is blocked (no hit, Kit shoved back, Kit alive)', blk.blocked && blk.state === 'play' && blk.kitX < 300, blk);
  const d1 = await ev(() => __deflectHit());
  check('a deflected bullet damages him in phase 1', d1.hit && !d1.caught, d1);
  // charge: tell, dash into the wall, stun; a slash from behind is a hit
  const ch = await ev(() => {
    const { p, b, g } = __setup(200, 300, -1);
    p.x = 120; b.state = 'idle'; b.gapT = 999; b.ai = 1; b.gapT = 0; // next attack in the list is the charge
    const tellOk = __waitState(() => b.state === 'chargeTell', 10) >= 0;
    // Kit rolls through the charge (invulnerable)
    __waitState(() => b.state === 'charge', 60); __waitState(() => Math.abs(b.x - p.x) < 40, 60); __key('KeyS', true); __step(1); __key('KeyS', false);
    const stun = __waitState(() => b.state === 'stun', 120);
    const alive = g.state === 'play';
    const wallX = Math.round(b.x), face = b.facing;
    p.x = b.x - face * 26; p.y = b.ar.floorY; p.vx = 0; p.slashCD = 0; __step(1);
    const h0 = b.hits; __click(0, b.x, b.y - 30);
    __waitState(() => b.hits > h0, 20);
    return { tellOk, stun: stun >= 0, alive, wallX, hit: b.hits > h0, hits: b.hits };
  });
  check('the charge stuns him on the wall; a slash from behind is a hit', ch.tellOk && ch.stun && ch.alive && ch.hit, ch);
  const wave = await ev(() => { const g = __game; return { gunmen: g.enemies.filter((e) => e.bossWave && e.kind === 'gunman').length }; });
  check('after hit 2 one door wave of 2 gunmen comes in', wave.gunmen === 2, wave);
  await shot(page, 'p1-door-wave');
  await ev(() => { __game.enemies.length = 0; __waitState(() => __game.boss.state !== 'hurt', 80); });
  const d3 = await ev(() => __deflectHit());
  const ph = await ev(() => { const b = __game.boss; const s = b.state; __waitState(() => b.phase === 1, 200); return { stateAfterHit3: s, phase: b.phase, hits: b.hits }; });
  check('3 hits end phase 1 (shift, then phase 2)', d3.hit && ph.stateAfterHit3 === 'shift' && ph.phase === 1 && ph.hits === 3, { d3, ph });
}

// ---- phase 2
{
  const m1 = await ev(() => __mineHit());
  check('a mine slashed back into him is a hit in phase 2', m1.hit && !m1.caught && m1.hits === 4, m1);
  await ev(() => { const { p, b } = __setup(120, 300, -1); b.ai = 2; b.gapT = 0; __waitState(() => b.state === 'mines', 60); __step(30); });
  await shot(page, 'p2-mines');
  const st = await ev(() => {
    const { p, b, g } = __setup(150, 300, -1);
    b.state = 'stompTell'; b.t = 0; b.facing = -1;
    __step(25);
    const tell = b.state;
    const d0 = g.deaths || 0;
    let n = __waitState(() => g.state === 'caught', 120);
    return { tell, died: n >= 0, waves: b.waves.length };
  });
  await shot(page, 'p2-stomp-death');
  check('the stomp (0.5 s raised foot) sends a shockwave that kills a grounded Kit', st.tell === 'stompTell' && st.died, st);
  const cp = await ev(() => {
    const g = __game, b = g.boss;
    __waitState(() => g.state === 'play', 120); __step(2);
    return { phase: b.phase, hits: b.hits, state: b.state, mines: b.mines.length, x: Math.round(b.x) };
  });
  check('the phase checkpoint restores: phase 2 from its start (3 hits), no mines', cp.phase === 1 && cp.hits === 3 && cp.state === 'idle' && cp.mines === 0, cp);
  const wall = await ev(() => {
    const { p, b, g } = __setup(150, 300, -1);
    p.x = b.ar.x0 + 3; p.y = 150; p.vy = 0; __step(2);
    const onWall = p.wallDir;
    b.state = 'stompTell'; b.t = 0;
    __waitState(() => b.waves.length > 0, 60);
    __waitState(() => !b.waves.some((w) => w.dir < 0), 200);
    return { onWall, alive: g.state === 'play', y: Math.round(p.y) };
  });
  check('the shockwave passes under Kit on a wall', wall.onWall === -1 && wall.alive, wall);
  await shot(page, 'p2-wall-dodge');
  const rec = await ev(() => {
    const { p, b, g } = __setup(150, 300, -1);
    b.state = 'recover'; b.t = 0; b.facing = -1; p.x = b.x + 24; __step(1);
    const h0 = b.hits; __click(0, b.x, b.y - 30);
    __waitState(() => b.hits > h0, 20);
    const hit = b.hits > h0;
    __waitState(() => b.state !== 'hurt', 80);
    return { hit, hits: b.hits };
  });
  check('after the stomp his back is open: a slash from behind is a hit', rec.hit && rec.hits === 4, rec); // 3 after the checkpoint restore, +1
  const m2 = await ev(() => __mineHit());
  const m3 = await ev(() => __mineHit());
  const ph = await ev(() => { const b = __game.boss; __waitState(() => b.phase === 2, 200); return { phase: b.phase, hits: b.hits }; });
  check('3 hits end phase 2', m2.hit && m3.hit && ph.phase === 2 && ph.hits === 6, { m2, m3, ph });
}

// ---- phase 3
{
  const dfl = await ev(() => __deflectHit());
  check('in phase 3 a deflected bullet bounces off the armour', !dfl.hit, dfl);
  const lz = await ev(() => {
    const { p, b, g } = __setup(120, 240, -1);
    b.ai = 0; b.gapT = 0;
    const walk = __waitState(() => b.state === 'sweepTell', 120);
    p.x = 120; p.y = b.ar.ledgeY; p.vy = 0; p.x = (b.ar.ledges[0][0] + b.ar.ledges[0][1]) / 2;
    __waitState(() => b.state === 'sweep', 80); __step(40);
    return { walk: walk >= 0, alive: g.state === 'play', state: b.state, laserY: b.laser && Math.round(b.laser.y), kitY: Math.round(p.y) };
  });
  await shot(page, 'p3-laser-sweep');
  check('the laser sweep spares Kit on a catwalk', lz.walk && lz.alive && lz.state === 'sweep', lz);
  const lz2 = await ev(() => {
    const g = __game, b = g.boss, p = g.player;
    p.x = 120; p.y = b.ar.floorY; p.vy = 0;
    const n = __waitState(() => g.state === 'caught', 160);
    __waitState(() => g.state === 'play', 120); __step(2);
    return { died: n >= 0, hits: b.hits, phase: b.phase };
  });
  check('the laser kills a grounded Kit; phase 3 restarts at 6 hits', lz2.died && lz2.hits === 6 && lz2.phase === 2, lz2);
  const fr = await ev(() => {
    const { p, b, g } = __setup(100, 240, -1);
    b.state = 'hold'; b.t = 0; __step(1);
    const h0 = b.hits;
    p.x = b.x - 40; p.y = b.ar.floorY; __click(0, b.x - 10, b.y - 30); __step(14);
    return { frontBlocked: b.hits === h0, alive: g.state === 'play' };
  });
  check('in phase 3 a slash at his body (not the box) is blocked', fr.frontBlocked && fr.alive, fr);
  const box = await ev(() => {
    const res = [];
    for (let k = 0; k < 3; k++) {
      const { p, b, g } = __setup(100, 240, -1);
      b.state = 'hold'; b.t = 0; b.facing = -1;
      const bx = b.x + 11; p.x = bx; p.y = b.y - 70; p.vy = 0; p.vx = 0; p.dashes = 1; __step(1);
      const h0 = b.hits; __click(0, bx, b.y - 40);
      __waitState(() => b.hits > h0, 20);
      res.push(b.hits > h0);
      __waitState(() => b.state !== 'hurt', 80);
    }
    return { res, hits: __game.boss.hits, state: __game.boss.state, items: __game.items.map((i) => i.kind), alive: __game.state === 'play' };
  });
  check('a downward slash onto the coin box (hold window) is a hit, 3 times', box.res.every(Boolean) && box.hits === 9, box);
  check('after the 9th hit he goes down and drops his gun', box.state === 'downed' && box.items.includes('gun'), box);
  await shot(page, 'p3-downed-gun');
  const fin = await ev(() => {
    const g = __game, b = g.boss, p = g.player;
    const gun = g.items.find((i) => i.kind === 'gun');
    if (!gun) return { held: null, dead: false, state: b.state };
    p.x = gun.x; p.y = gun.y; p.vx = 0; __step(1);
    __click(2, b.x, b.y - 30); __step(2);
    const held = p.held;
    __click(2, b.x, b.y - 30);
    const n = __waitState(() => b.state === 'dead', 60);
    return { held, dead: n >= 0, state: b.state };
  });
  check('Kit picks up the gun and throws it back: the fight ends', fin.held === 'gun' && fin.dead, fin);
  await ev(() => __step(20));
  await shot(page, 'p3-finished');
}
// the hold's box glow, for the eye
await ev(() => { location.hash = ''; });
{
  const { page: pg, errors: er2, ev: ev2 } = await open();
  await ev2(() => { const { b } = __setup(100, 240, -1); b.phase = 2; b.hits = 6; b.state = 'hold'; b.t = 0.3; __step(1); });
  await shot(pg, 'p3-hold-box');
  check('no page errors', !errors.length && !er2.length, [...errors, ...er2].slice(0, 3));
  await pg.close();
}
await browser.close(); server.close();
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  vacuous run: only ${checks} of ${MIN_CHECKS} checks ran`); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
