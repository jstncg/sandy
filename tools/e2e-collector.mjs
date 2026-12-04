// The Collector's Dec 4 pm rules (Justin): never two missiles back to back, a gunshot in between included (MISSILE_GAP,
// set so the Sandevistan wins back ~15%); phase 2 leads with the gun; phase 3 jumps a lot, fires mid-jump, walks fast;
// landing on a catwalk crushes Kit if he stands under the boots (a red marker shows where), and a jump away saves him.
// Usage: node tools/e2e-collector.mjs
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0; const MIN_CHECKS = 14; // vacuous-truth guard (tools/lint.mjs test-guard)
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const { BOSS, spriteTop } = await import(root + '/src/game/boss.js');
// his drawn head reaches the top of his hitbox in every pose that moves him, the dash included (Justin, Dec 4 evening:
// the top of his head killed Kit on the catwalk above while the drawn head sat under the slab)
{
  const b0 = { phase: 0, state: 'idle', t: 0.1, clock: 0, vx: 0, anim: 0, facing: 1, gunOut: false, aimDir: null, gunT: 0, mineT: 0, h: BOSS.H, w: BOSS.W, x: 100, y: 200 };
  const tops = Object.fromEntries(['idle', 'charge', 'leap', 'drop', 'volley'].flatMap((st) => [0, 2].map((ph) => [st + ph, spriteTop({ ...b0, state: st, phase: ph })])));
  check(`his drawn top (x${BOSS.SPRITE}) is at or above the hitbox top (${-BOSS.H}) in every moving pose, the dash included`, Object.values(tops).every((t) => t <= -BOSS.H), tops);
}
const errors = [];
async function open() {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } }); page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?play&test&zone=5-1');
  await page.waitForFunction(() => window.__step && window.__game && window.__game.boss);
  await page.evaluate(() => { const g = __game, b = g.boss, p = g.player; for (let i = 0; i < 900 && b.state === 'enter'; i++) { p.invuln = 99; __tick(1); } });
  return page;
}
// a long fight with Kit untouchable on the floor, walking back and forth: every missile launch and boss gunshot logged
const fight = ([phase, secs]) => {
  const g = __game, b = g.boss, p = g.player; b.phase = phase; b.hits = phase * 3; b.ai = 0; b.state = 'idle'; b.gapT = 0.2; b.launches = []; b.lastMissile = -99;
  const shots = [], starts = {}; let prev = b.state, x0 = b.x, walkMax = 0, seen = new Set(g.bullets);
  const k = (c, d) => window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: c }));
  for (let f = 0; f < secs * 60; f++) {
    p.invuln = 99; p.caught = false; if (g.state !== 'play') g.state = 'play';
    const dir = Math.floor(f / 90) % 2 ? 'KeyA' : 'KeyD'; k('KeyA', dir === 'KeyA'); k('KeyD', dir === 'KeyD');
    const bx = b.x, by = b.y, was = b.state; __tick(1);
    if (was === 'idle' && b.state === 'idle' && !b.onLedge && b.y === by && by === b.ar.floorY) walkMax = Math.max(walkMax, Math.abs(b.x - bx) * 60);
    for (const q of g.bullets) if (q.boss && !seen.has(q)) { seen.add(q); shots.push(+b.clock.toFixed(3)); }
    if (b.state !== prev) { const s = b.state.replace(/Tell$/, ''); if (b.state.endsWith('Tell') || ['volley', 'leap', 'drop'].includes(b.state) && !prev.endsWith('Tell')) starts[s] = (starts[s] || 0) + 1; prev = b.state; }
  }
  k('KeyA', false); k('KeyD', false);
  const L = b.launches, gaps = L.slice(1).map((t, i) => +(t - L[i]).toFixed(3));
  const between = L.slice(1).map((t, i) => shots.filter((s) => s > L[i] && s < t).length);
  return { launches: L.length, minGap: gaps.length ? Math.min(...gaps) : null, gunBetween: between.filter((n) => n > 0).length, shots: shots.length, starts, walkMax: Math.round(walkMax), phase: b.phase };
};
{
  const page = await open();
  const p2 = await page.evaluate(fight, [1, 60]), p3 = await page.evaluate(fight, [2, 60]);
  const mix = (r) => { const tot = Object.values(r.starts).reduce((a, b) => a + b, 0) || 1; return Object.fromEntries(Object.entries(r.starts).map(([k, v]) => [k, Math.round(v / tot * 100) + '%'])); };
  console.log('phase 2 mix', JSON.stringify(mix(p2)), 'shots', p2.shots, 'missiles', p2.launches, '| phase 3 mix', JSON.stringify(mix(p3)), 'shots', p3.shots, 'missiles', p3.launches);
  check(`phase 2: missiles never closer than ${BOSS.MISSILE_GAP} s apart`, p2.launches >= 3 && p2.minGap >= BOSS.MISSILE_GAP - 0.02, p2);
  check(`phase 3: missiles never closer than ${BOSS.MISSILE_GAP} s apart`, p3.launches >= 3 && p3.minGap >= BOSS.MISSILE_GAP - 0.02, p3);
  check('the gap holds across gunfire: missile, gun, missile still waits the full gap', p2.gunBetween + p3.gunBetween >= 2, { p2: p2.gunBetween, p3: p3.gunBetween });
  // phase 2 (Justin, Dec 4 evening): missiles, the shockwave and gunfire, about a third each (missile launches, stomps, volleys)
  const trio = { missiles: p2.launches, shockwave: p2.starts.stomp || 0, gun: p2.starts.volley || 0 }, tot = trio.missiles + trio.shockwave + trio.gun;
  const share = Object.fromEntries(Object.entries(trio).map(([k, v]) => [k, Math.round(v / tot * 100)]));
  console.log('phase 2 trio', JSON.stringify(trio), JSON.stringify(share));
  check('phase 2 is mainly missiles: missiles 40-60%, shockwaves 20-40%, gunfire 10-30% of those attacks, nothing else over 10% of all its attacks', share.missiles >= 40 && share.missiles <= 60 && share.shockwave >= 20 && share.shockwave <= 40 && share.gun >= 10 && share.gun <= 30 && Object.entries(p2.starts).every(([k, v]) => ['volley', 'stomp', 'missiles'].includes(k) || v * 10 <= Object.values(p2.starts).reduce((a, b) => a + b, 0)), { trio, share, starts: p2.starts });
  check('phase 3 jumps a lot: jumps are at least a third of its attacks', ((p3.starts.leap || 0) + (p3.starts.drop || 0)) * 3 >= Object.values(p3.starts).reduce((a, b) => a + b, 0), p3.starts);
  check(`phase 3 walks fast (${BOSS.P3_WALK} px/s, phase 1-2 ${BOSS.WALK})`, p3.walkMax >= BOSS.P3_WALK - 5 && p2.walkMax <= BOSS.WALK + 5, { p2: p2.walkMax, p3: p3.walkMax });
  await page.close();
}
// the crush: phase 3, Kit standing on a catwalk, the Collector leaps at it
const crush = (dodge) => {
  const g = __game, b = g.boss, p = g.player, L = b.ar.ledges[1], ly = b.ar.ledgeY;
  b.phase = 2; b.hits = 6; b.x = 120; b.y = b.ar.floorY; b.onLedge = null; b.state = 'idle'; b.chain = 'leap'; b.gapT = 0; b.missiles = []; b.salvo = 0; b.salvoT = 0; b.lastMissile = b.clock; g.bullets.length = 0;
  p.x = (L[0] + L[1]) / 2; p.y = ly; p.vx = p.vy = 0; p.invuln = 0; p.graceT = 0; p.idleGrace = 0; p.caught = false; g.state = 'play'; g.respawnFreeze = 0;
  const k = (c, d) => window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: c }));
  __step(2); const target = b.jump && Math.round(b.jump.x1), state0 = b.state; let jumped = false, f = 0;
  for (; f < 120 && g.state === 'play' && !(b.state === 'idle' && b.onLedge); f++) {
    if (dodge && !jumped && b.state === 'leap') { k('KeyA', true); k('Space', true); jumped = true; }
    __tick(1); for (let i = g.bullets.length - 1; i >= 0; i--) if (g.bullets[i].boss) g.bullets.splice(i, 1); b.missiles.length = 0; // only the landing can kill here (phase 3 also shoots mid-jump)
  }
  k('KeyA', false); k('Space', false); __step(5);
  return { state0, target, kitX: Math.round(p.x), dead: g.state !== 'play' || !!p.caught, by: g.kitDeath && g.kitDeath.by, landed: b.onLedge && b.onLedge[0], crushes: b.crushes || 0 };
};
{
  const page = await open();
  const stand = await page.evaluate(crush, false);
  check('phase 3: standing on the catwalk he leaps at, Kit gets crushed when he lands', stand.state0 === 'leapTell' && stand.dead && stand.crushes === 1, stand);
  await page.close();
  const page2 = await open();
  const dodge = await page2.evaluate(crush, true);
  check('jumping off as he comes down saves Kit', !dodge.dead && dodge.crushes === 0 && dodge.landed != null, dodge);
  await page2.screenshot({ path: '/dev/null' }).catch(() => {});
  await page2.close();
}
// Missiles (Justin, Dec 4 evening): one that isn't sent back always kills, even when Kit hugs the Collector, and every one
// can be sent back at normal speed with no Sandevistan (tight timing; the slow-mo only makes it easier). A bot fires a
// missile at Kit from mid range and from right against the Collector, then tries a slash on every frame at 1x.
const MISSILE_BOT = () => {
  window.__click = (wx, wy) => {
    const c = document.getElementById('game'), r = c.getBoundingClientRect(), g = __game;
    const o = { clientX: r.left + (wx - g.cam.x) / 480 * r.width, clientY: r.top + (wy - g.cam.y) / 270 * r.height, button: 0, bubbles: true };
    c.dispatchEvent(new MouseEvent('mousemove', o)); c.dispatchEvent(new MouseEvent('mousedown', o)); window.dispatchEvent(new MouseEvent('mouseup', o));
  };
  // -> 'deflect' | 'dead' | 'fizzle' (blew up somewhere else) | 'alive' (still flying after 4 s), and the frame
  window.__missile = (kx, bx, press) => {
    const g = __game, b = g.boss, p = g.player, fy = b.ar.floorY;
    p.x = kx; p.y = fy; p.vx = p.vy = 0; p.invuln = 0; p.slashCD = 0; p.slash = null; p.graceT = 0; p.idleGrace = 0; p.caught = false; p.roll = 0;
    g.state = 'play'; g.respawnFreeze = 0; g.bullets.length = 0; g.slow.on = false; g.slow.meter = 1;
    b.x = bx; b.y = fy; b.facing = Math.sign(kx - bx) || -1; b.phase = 1; b.hits = 3; b.lastMissile = -99; b.missiles = []; b.salvo = 0; b.salvoT = 0;
    b.gapT = 999; b.chain = null; b.jump = null; b.onLedge = null; b.mines = []; b.waves = []; b.aim = null; b.laser = null; b.state = 'missilesTell'; b.t = 0;
    for (let i = 0; i < 90 && !b.missiles.length; i++) __tick(1);
    const m = b.missiles[0]; if (!m) return { out: 'none' };
    let f = 0, out = 'alive';
    for (; f < 240; f++) {
      if (f === press) __click(m.x, m.y); // a player slashes at the missile
      __tick(1);
      if (m.state === 'back') { out = 'deflect'; break; }
      if (g.state !== 'play' || p.caught) { out = 'dead'; break; }
      if (m.state === 'boom') { out = 'fizzle'; break; }
    }
    b.missiles = []; b.salvo = 0; b.salvoT = 0; b.state = 'idle'; b.gapT = 999; p.caught = false; g.state = 'play';
    return { out, f };
  };
  window.__sweep = (kx, bx) => {
    const base = __missile(kx, bx, -1), ok = [];
    for (let k = 0; k <= base.f; k++) if (__missile(kx, bx, k).out === 'deflect') ok.push(k);
    return { base, ok, ms: Math.round(ok.length * 1000 / 60) };
  };
};
{
  const page = await open(); await page.evaluate(MISSILE_BOT);
  const mid = await page.evaluate(() => __sweep(140, 330)), hugL = await page.evaluate(() => __sweep(312, 330)), hugR = await page.evaluate(() => __sweep(348, 330));
  console.log('1x deflect windows (ms): mid', mid.ms, 'hug left', hugL.ms, 'hug right', hugR.ms);
  check('a missile not sent back kills Kit from mid range', mid.base.out === 'dead', mid.base);
  check('a missile not sent back kills Kit even when he hugs the Collector (both sides)', hugL.base.out === 'dead' && hugR.base.out === 'dead', { left: hugL.base, right: hugR.base });
  check('a missile can be sent back at 1x with no Sandevistan from mid range: at least 100 ms of frames work', mid.ms >= 100, mid);
  check('and when Kit hugs him: at least 100 ms of frames work on each side', hugL.ms >= 100 && hugR.ms >= 100, { left: hugL, right: hugR });
  await page.close();
}
check('no page errors', errors.length === 0, errors.slice(0, 3));
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
await browser.close(); server.close(); process.exitCode = fails ? 1 : 0;
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); process.exitCode = 1; }
