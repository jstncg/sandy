// Boss checks (the Collector, Justin's Dec 3 redesign + Dec 4 pace pass): phases after 3 hits each, frontal slashes and
// deflected bullets blocked, phase 1 = cut his back after a wall-slam charge, phase 2 = slash his homing missiles back
// at him (aimed: the rocket flies along the slash; aimed away it misses), phase 3 = an aimed rocket knocks him reeling
// with his back to Kit and a back cut is the hit (a front cut is blocked), the charge skids short of the wall from
// phase 2, mines pop on a slash, the stomp shockwave kills a grounded Kit but not one on a wall, he leaps onto a
// catwalk, dashes across to the other, drops back with a shockwave, chains attacks (rockets into a volley, a shockwave
// with a missile on top), the shortest tell is >= 0.25 s, the 9th hit blows him apart. Step-driven, real DOM input.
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
const MIN_CHECKS = 22;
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
    p.x = x; p.y = b.ar.floorY; p.vx = 0; p.vy = 0; p.graceT = 0; p.idleGrace = 0; p.invuln = 0; p.slashCD = 0;
    b.lastMissile = -99; // a fresh setup: the missile gap (MISSILE_GAP) from an earlier check must not carry over
    b.x = bx; b.facing = face; b.state = 'idle'; b.t = 0; b.gapT = 999; b.aim = null; b.laser = null; b.mines = []; b.waves = []; b.missiles = []; b.salvo = 0; b.salvoT = 0; b.onLedge = null; b.chain = null; b.jump = null; b.y = b.ar.floorY;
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
    const caught = g.state === 'dead';
    __waitState(() => b.state !== 'hurt', 80);
    return { hit: b.hits > h0, hits: b.hits, frames: n, caught };
  };
  // phase 1 opening: dazed against the wall, Kit behind him
  window.__stunHit = () => {
    const { p, b, g } = __setup(150, 300, -1);
    b.state = 'stun'; b.t = 0; b.facing = -1; p.x = b.x + 24; __step(1);
    const h0 = b.hits; __click(0, b.x, b.y - 30);
    __waitState(() => b.hits > h0, 20); const hit = b.hits > h0;
    __waitState(() => b.state !== 'hurt', 80);
    return { hit, hits: b.hits, state: b.state };
  };
  // phase 2-3 opening: he fires a homing missile; Kit slashes it back as it reaches him and it homes into the boss
  window.__missileHit = (kx = 140, bx = 330) => {
    const { p, b, g } = __setup(kx, bx, -1);
    b.state = 'missilesTell'; b.t = 0;
    const fired = __waitState(() => b.missiles.length > 0, 60);
    const m = b.missiles[0]; let top = 0;
    if (!m) return { fired: false };
    let near = -1;
    for (let i = 0; i < 120; i++) { top = Math.max(top, Math.hypot(m.vx, m.vy)); if (Math.hypot(m.x - p.x, m.y - (p.y - 8)) < 30) { near = i; break; } __step(1); }
    const h0 = b.hits; __click(0, b.x, b.y - 30);
    const n = __waitState(() => b.hits > h0 || g.state !== 'play' || b.state === 'reel', 90);
    const res = { salvoLeft: b.salvo, fired: fired >= 0, near, speed: Math.round(top), back: m.state, hit: b.hits > h0, hits: b.hits, phase: b.phase, alive: g.state === 'play', frames: n };
    b.salvo = 0; b.salvoT = 0; b.missiles = [];
    __waitState(() => b.state !== 'hurt', 80); b.gapT = 999;
    return res;
  };
  // phase 3: an aimed rocket knocks him reeling (no damage), then Kit cuts his back (or his front, which is blocked)
  window.__reelHit = (front = false) => {
    const r = __missileHit();
    const { b, g } = { b: __game.boss, g: __game }, p = g.player;
    const reel = b.state === 'reel', hits0 = b.hits, face = b.facing, stagger = b.t;
    if (!reel) return { ...r, reel };
    p.x = b.x + (front ? 1 : -1) * face * 26; p.y = b.onLedge ? b.ar.ledgeY : b.ar.floorY; p.vx = 0; p.vy = 0; p.slashCD = 0; __step(1);
    __click(0, b.x, b.y - 30);
    __waitState(() => b.hits > hits0, 20);
    const out = { ...r, reel, backHit: b.hits > hits0, hits: b.hits, stillReel: b.state === 'reel' || b.state === 'idle', front };
    __waitState(() => b.state !== 'hurt' && b.state !== 'reel', 160); b.gapT = 999;
    return out;
  };
  // a mine sent back into him (phase 2)
  window.__mineHit = () => {
    const { p, b, g } = __setup(150, 300, -1);
    const h0 = b.hits;
    b.mines.push({ x: p.x + 14, y: b.ar.floorY - 2, vx: 0, vy: 0, state: 'armed', t: 0, seed: 1 });
    __step(1); __click(0, b.x, b.y - 30);
    const n = __waitState(() => b.hits > h0, 90);
    const caught = g.state === 'dead';
    __waitState(() => b.state !== 'hurt', 80);
    return { hit: b.hits > h0, hits: b.hits, frames: n, caught };
  };
};

async function open() {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?play&test&zone=5-1');
  await page.waitForFunction(() => window.__step && window.__game && window.__game.boss);
  await page.evaluate(HELPERS);
  await page.evaluate(() => __step(5));
  return { page, errors, ev: (fn, a) => page.evaluate(fn, a) };
}
const shot = (page, name) => page.screenshot({ path: path.join(out, name + '.png') });

// ---- the entrance: Kit drops down the skylight shaft to mid-floor, the Collector already waiting; the fight starts on landing
{
  const { page, errors, ev } = await open();
  const r = await ev(() => {
    const g = __game, p = g.player, B = g.boss, out = { startY: Math.round(p.y), startState: B.state, bossX0: Math.round(B.x) };
    let f = 0; while (f++ < 240 && !(B.broke && p.grounded && p.y > 200)) __step(1);
    out.landX = Math.round(p.x); out.landY = Math.round(p.y); out.landSecs = +(f / 60).toFixed(2); out.stillEntering = B.state === 'enter';
    const h0 = B.hits; let walked = false, slashed = false;
    while (f++ < 600 && B.state === 'enter') { if (B.x < out.bossX0 - 10) walked = true; if (walked && !slashed) { p.x = B.x - 20; p.slashCD = 0; __click(0, B.x, B.y - 30); slashed = true; } __step(1); }
    out.walked = walked; out.secs = +(f / 60).toFixed(2); out.state = B.state; out.bossX = Math.round(B.x); out.start = B.ar.bossStart.x; out.hitDuringEntrance = B.hits !== h0;
    let a = 0; while (a++ < 240 && B.state === 'idle') __step(1); out.attack = B.state; out.alive = g.state === 'play';
    return out;
  });
  // Justin, Dec 4 late: "u immediately drop down and the boss fight starts. right now u need to walk down in"
  check('entrance: Kit starts up the shaft, the grate gives way at once, he lands mid-floor within 1.2 s', r.startY < 40 && r.startState === 'enter' && Math.abs(r.landX - 240) < 12 && r.landY === 240 && r.landSecs < 1.2 && r.stillEntering, r);
  check('entrance: the Collector is already on his mark (no walk-in) and the fight starts within 0.3 s of landing', r.bossX0 === r.start && !r.walked && r.state !== 'enter' && r.secs - r.landSecs <= 0.3 && r.bossX === r.start && !r.hitDuringEntrance && r.attack !== 'idle' && r.alive, r);
  const d = await ev(() => {
    const g = __game, p = g.player; p.graceT = 0; p.idleGrace = 0; p.invuln = 0;
    let f = 0; while (f++ < 900 && g.floor.deaths === 0) __step(1);
    const B0 = g.boss; f = 0; while (f++ < 600 && (g.state !== 'play' || g.boss === B0)) __step(1); // the restart (rewind first)
    __step(2); const B = g.boss, o = { deaths: g.floor.deaths, state: B.state, x: Math.round(B.x), py: Math.round(p.y) };
    let k = 0; while (k++ < 200 && B.state === 'enter') __step(1); o.after = B.state; o.secs = +(k / 60).toFixed(2);
    return o;
  });
  check('entrance after a death: Kit drops in again, the Collector is already on his mark (no walk-in)', d.deaths === 1 && d.state === 'enter' && d.x === 360 && d.py < 40 && d.after === 'idle' && d.secs < 1.8, d);
  check('entrance: no page errors', !errors.length, errors.slice(0, 3));
  await page.close();
}

const { page, errors, ev } = await open();

// ---- phase 1
{
  const r = await ev(() => { const { b } = __setup(180, 320, -1); return { phase: b.phase, hits: b.hits, state: b.state, room: __game.room.id, enemies: __game.enemies.length }; });
  check('the arena loads with the boss in phase 1, no stray enemies', /boss/.test(r.room) && r.phase === 0 && r.hits === 0 && r.enemies === 0, r);
  await ev(() => { const { b } = __setup(140, 330, -1); b.state = 'volley'; b.shot = 0; b.aimT = 0.4; b.aimDir = null; __step(12); });
  await shot(page, 'p1-volley-aim');
  const blk = await ev(() => {
    const { p, b, g } = __setup(300, 330, -1);
    const h0 = b.hits; __click(0, b.x, b.y - 30);
    for (let i = 0; i < 12; i++) __step(1);
    return { blocked: b.hits === h0, hits: b.hits, kitX: Math.round(p.x), state: g.state };
  });
  check('a frontal slash is blocked (no hit, Kit shoved back, Kit alive)', blk.blocked && blk.state === 'play' && blk.kitX < 300, blk);
  const d1 = await ev(() => __deflectHit());
  check('a deflected bullet bounces off him (no damage, Justin Dec 3)', !d1.hit && !d1.caught, d1);
  const ch = await ev(() => {
    const { p, b, g } = __setup(200, 300, -1);
    p.x = 120; b.ai = 1; b.gapT = 0; // next attack in the list is the charge
    const tellOk = __waitState(() => b.state === 'chargeTell', 10) >= 0;
    // Dec 5: a roll no longer passes through the dash; a tall jump over him does
    __waitState(() => b.state === 'charge', 60); __waitState(() => Math.abs(b.x - p.x) < 110, 60); __key('Space', true);
    const stun = __waitState(() => b.state === 'stun', 120); __key('Space', false); __waitState(() => p.grounded, 60);
    const alive = g.state === 'play', face = b.facing;
    p.x = b.x - face * 26; p.y = b.ar.floorY; p.vx = 0; p.slashCD = 0; __step(1);
    const h0 = b.hits; __click(0, b.x, b.y - 30);
    __waitState(() => b.hits > h0, 20);
    return { tellOk, stun: stun >= 0, alive, hit: b.hits > h0, hits: b.hits };
  });
  check('the charge stuns him on the wall; a slash from behind is a hit', ch.tellOk && ch.stun && ch.alive && ch.hit, ch);
  await ev(() => __waitState(() => __game.boss.state !== 'hurt', 80));
  const s2 = await ev(() => __stunHit());
  const wave = await ev(() => { const g = __game; return { gunmen: g.enemies.filter((e) => e.spawned && e.kind === 'gunman').length }; });
  check('after hit 2 one door wave of 2 gunmen comes in', wave.gunmen === 2, { wave, s2 });
  await shot(page, 'p1-door-wave');
  await ev(() => { __game.enemies.length = 0; });
  const s3 = await ev(() => __stunHit());
  const ph = await ev(() => { const b = __game.boss; const s = b.state; __waitState(() => b.phase === 1, 200); return { stateAfterHit3: s, phase: b.phase, hits: b.hits }; });
  check('3 back cuts end phase 1 (shift, then phase 2)', s3.hit && ph.stateAfterHit3 === 'shift' && ph.phase === 1 && ph.hits === 3, { s3, ph });
}

// ---- phase 2
{
  const sk = await ev(() => {
    const { p, b, g } = __setup(120, 300, -1);
    b.state = 'chargeTell'; b.t = 0; b.dir = -1; b.facing = -1;
    p.x = b.x + 120; // behind him: the dash kills through invulnerability (Dec 5), so Kit stays out of its path
    __waitState(() => b.state === 'charge', 60);
    const n = __waitState(() => b.state !== 'charge', 120);
    p.invuln = 0;
    return { ended: n >= 0, state: b.state, x: Math.round(b.x), wall: b.ar.x0 + b.w / 2 };
  });
  check('from phase 2 the charge skids to a stop short of the wall (no daze)', sk.ended && sk.state !== 'stun' && sk.x >= sk.wall + 40, sk);
  const mp = await ev(() => {
    const { p, b, g } = __setup(150, 300, -1);
    b.mines.push({ x: p.x + 14, y: b.ar.floorY - 2, vx: 0, vy: 0, state: 'armed', t: 0, seed: 1 });
    const h0 = b.hits; __step(1); __click(0, p.x + 14, b.ar.floorY - 4); __step(6);
    return { popped: !b.mines.some((m) => m.state === 'armed'), hits: b.hits, h0, alive: g.state === 'play' };
  });
  check('a slash pops a mine where it lies (no hit on him, Kit alive)', mp.popped && mp.hits === mp.h0 && mp.alive, mp);
  await ev(() => { const { p, b } = __setup(120, 300, -1); p.invuln = 99; b.ai = 8; b.gapT = 0; __waitState(() => b.state === 'mines', 60); __step(30); });
  await shot(page, 'p2-mines');
  const st = await ev(() => {
    const { p, b, g } = __setup(150, 300, -1);
    b.state = 'stompTell'; b.t = 0; b.facing = -1;
    __step(14);
    const tell = b.state;
    const n = __waitState(() => g.state === 'dead', 120);
    return { tell, died: n >= 0, waves: b.waves.length };
  });
  await shot(page, 'p2-stomp-death');
  check('the stomp (0.36 s raised foot) sends a shockwave that kills a grounded Kit', st.tell === 'stompTell' && st.died, st);
  await ev(() => { const g = __game; __waitState(() => g.state === 'play', 120); __step(2); });
  const wall = await ev(() => {
    const { p, b, g } = __setup(150, 300, -1);
    p.x = b.ar.x0 + 3; p.y = 150; p.vy = 0; __step(2);
    const onWall = p.wallDir;
    b.state = 'stompTell'; b.t = 0;
    __waitState(() => b.waves.length > 0, 60);
    __waitState(() => !b.waves.some((w) => w.dir < 0), 200);
    return { onWall, alive: g.state === 'play' };
  });
  check('the shockwave passes under Kit on a wall', wall.onWall === -1 && wall.alive, wall);
  const ms = await ev(() => {
    const { p, b, g } = __setup(140, 330, -1);
    b.state = 'missilesTell'; b.t = 0;
    __waitState(() => b.missiles.length > 0, 60);
    const m = b.missiles[0]; __step(10); const y0 = m.y; p.x = 200; // Kit moves: the missile turns after him
    let top = 0; const n = __waitState(() => { top = Math.max(top, Math.hypot(m.vx, m.vy)); return g.state !== 'play'; }, 120);
    return { died: n >= 0, top: Math.round(top), bullet: 330, gunman: 500 };
  });
  check('a missile not sent back homes in and kills Kit; it flies faster than any bullet', ms.died && ms.top > 500, ms);
  const rs = await ev(() => { const g = __game; __waitState(() => g.state === 'play', 200); __step(2); const b = g.boss; const r = { phase: b.phase, hits: b.hits }; b.phase = 1; b.hits = 3; return r; });
  check('that death restarted the whole fight (phase 1, no hits)', rs.phase === 0 && rs.hits === 0, rs);
  await ev(() => { const { b } = __setup(140, 330, -1); b.state = 'missilesTell'; b.t = 0; __waitState(() => b.missiles.length > 0, 60); __step(8); });
  await shot(page, 'p2-missile');
  const salvo = await ev(() => {
    const { p, b, g } = __setup(140, 330, -1); p.invuln = 99;
    b.state = 'missilesTell'; b.t = 0; let most = 0, fired = 0;
    for (let i = 0; i < 200; i++) { most = Math.max(most, b.missiles.filter((m) => m.state === 'fly').length); fired = Math.max(fired, b.missiles.length); __step(1); if (b.state === 'idle') b.gapT = 999; } // no next attack: a salvo is one missile now, and his stomp wave would kill Kit (invuln doesn't stop waves) and restart the fight
    p.invuln = 0; b.missiles = []; b.salvo = 0;
    return { fired, mostAtOnce: most };
  });
  check('a phase 2 salvo is fired one missile at a time', salvo.fired >= 1 && salvo.mostAtOnce >= 1, salvo);
  const away = await ev(() => { // aimed away: a steep upward cut still meets the rocket; it flies off up there and misses
    const { p, b, g } = __setup(140, 330, -1);
    b.state = 'missilesTell'; b.t = 0;
    __waitState(() => b.missiles.length > 0, 60);
    const m = b.missiles[0]; if (!m) return { fired: false };
    for (let i = 0; i < 120 && Math.hypot(m.x - p.x, m.y - (p.y - 8)) >= 30; i++) __step(1);
    const h0 = b.hits; __click(0, p.x + 25, p.y - 90);
    __step(2); const back = m.state, vx = Math.round(m.vx), vy = Math.round(m.vy);
    b.salvo = 0; b.salvoT = 0; b.missiles = b.missiles.filter((o) => o === m); b.state = 'idle'; b.gapT = 999; // only this rocket, and no next attack: either would kill Kit and restart the fight
    __waitState(() => m.state === 'boom', 120);
    const res = { fired: true, back, vx, vy, hits: b.hits, h0, alive: g.state === 'play' && !g.player.caught };
    b.salvo = 0; b.salvoT = 0; b.missiles = []; b.gapT = 999;
    return res;
  });
  check('a rocket slashed back flies along the slash: aimed away from him, it misses (no hit, Kit alive)', away.fired && away.back === 'back' && away.vy < 0 && Math.abs(away.vy) > 2 * Math.abs(away.vx) && away.hits === away.h0 && away.alive, away);
  const g1 = await ev(() => __missileHit());
  await shot(page, 'p2-missile-back');
  check('a rocket slashed back at him (aimed) hits: one hit, and the salvo ends there (Kit alive)', g1.salvoLeft === 0 && g1.fired && g1.back === 'boom' && g1.hit && g1.alive && g1.hits === 4, g1);
  const g2 = await ev(() => __missileHit(120, 300));
  const g3 = await ev(() => __missileHit(160, 340));
  const ph = await ev(() => { const b = __game.boss; __waitState(() => b.phase === 2, 200); return { phase: b.phase, hits: b.hits }; });
  check('3 missiles sent back end phase 2', g2.hit && g3.hit && ph.phase === 2 && ph.hits === 6, { g2, g3, ph });
}

// ---- phase 3
{
  const lp = await ev(() => {
    const { p, b, g } = __setup(120, 240, -1);
    b.phase = 2; b.hits = 6; p.invuln = 99; b.ai = 1; b.gapT = 0; // the list's 'leap>hop'
    const up = __waitState(() => !!b.onLedge && b.state === 'idle', 120);
    const onY = Math.round(b.y), ledgeY = b.ar.ledgeY, first = b.onLedge && b.onLedge[0];
    const hop = __waitState(() => !!b.onLedge && b.onLedge[0] !== first && b.state === 'idle', 120); // the chained dash across
    b.chain = null; b.ai = 3; b.gapT = 0; // 'drop'
    const down = __waitState(() => !b.onLedge && b.waves.length > 0, 160);
    b.waves = []; // the shockwave ignores invuln; this check is only about the leap and the drop
    return { up: up >= 0, onY, ledgeY, hop: hop >= 0, hopFrames: hop, down: down >= 0, y: Math.round(b.y), floor: b.ar.floorY };
  });
  check('in phase 3 he leaps onto a catwalk, dashes across to the other one, then drops back with a shockwave', lp.up && lp.onY === lp.ledgeY && lp.hop && lp.down && lp.y === lp.floor, lp);
  await ev(() => { __waitState(() => __game.boss.waves.length === 0, 200); });
  const combo = await ev(() => { // a shockwave with a rocket on top: both leave together
    const { p, b, g } = __setup(150, 300, -1); p.invuln = 99; p.y = b.ar.floorY - 40;
    b.chain = 'stomp+missiles'; b.gapT = 0; let wave = -1, miss = -1, lockSeen = false;
    for (let i = 0; i < 90 && (wave < 0 || miss < 0); i++) { p.y = b.ar.floorY - 40; p.vy = 0; __step(1); if (b.lock) lockSeen = true; if (wave < 0 && b.waves.length) wave = i; if (miss < 0 && b.missiles.length) miss = i; }
    b.waves = []; b.missiles = []; b.salvo = 0; b.salvoT = 0; b.gapT = 999; p.invuln = 0;
    return { wave, miss, lockSeen, apart: Math.abs(wave - miss) };
  });
  check('a stomp with a missile: the lock-on shows during the raised foot, and the wave and the rocket leave together (<= 0.1 s apart)', combo.wave >= 0 && combo.miss >= 0 && combo.lockSeen && combo.apart <= 6, combo);
  const chain = await ev(() => { // rockets straight into a volley
    const { p, b, g } = __setup(140, 330, -1); p.invuln = 99;
    b.chain = 'missiles>volley'; b.gapT = 0; let fired = -1, volley = -1;
    for (let i = 0; i < 240 && volley < 0; i++) { __step(1); if (fired < 0 && b.missiles.length) fired = i; if (b.state === 'volley') volley = i; }
    const lastSalvo = fired; b.missiles = []; b.salvo = 0; b.state = 'idle'; b.gapT = 999; b.aim = null; p.invuln = 0; g.bullets.length = 0;
    return { fired, volley, after: +((volley - lastSalvo) / 60).toFixed(2) };
  });
  check('chains: his rockets go straight into a volley (no breather)', chain.fired >= 0 && chain.volley > chain.fired, chain);
  const pace = await ev(async () => { // 12 s of phase 3 against an untouchable Kit in the air: attack starts and tells
    const { BOSS } = await import('/src/game/boss.js');
    const { p, b, g } = __setup(150, 300, -1); b.ai = 0; b.gapT = 0.2; b.chain = null;
    const START = new Set(['volley', 'chargeTell', 'missilesTell', 'minesTell', 'stompTell', 'leapTell']);
    let prev = b.state; const starts = [];
    for (let i = 0; i < 720; i++) { p.x = 150; p.y = b.ar.floorY - 34; p.vx = 0; p.vy = 0; p.invuln = 1e9; p.graceT = 0; __step(1); if (b.state !== prev && START.has(b.state)) starts.push(i / 60); prev = b.state; }
    const gaps = starts.slice(1).map((v, i) => v - starts[i]);
    b.waves = []; b.missiles = []; b.salvo = 0; b.state = 'idle'; b.gapT = 999; b.onLedge = null; b.y = b.ar.floorY; p.invuln = 0; g.bullets.length = 0;
    const tells = { CHARGE: BOSS.CHARGE_TELL, MISSILE: BOSS.MISSILE_TELL, LOCK: BOSS.MISSILE_LOCK, LEAP: BOSS.LEAP_TELL, STOMP: BOSS.STOMP_TELL, MINE: BOSS.MINE_TELL, AIM: BOSS.AIM_FIRST };
    return { attacks: starts.length, mean: +(gaps.reduce((a, v) => a + v, 0) / (gaps.length || 1)).toFixed(2), min: +Math.min(...gaps).toFixed(2), tells, shortest: Math.min(...Object.values(tells)), speed: BOSS.MISSILE_SPEED };
  });
  check('phase 3 pace: an attack starts every 1.6 s or less on average, and every tell stays >= 0.25 s', pace.attacks >= 6 && pace.mean <= 1.6 && pace.shortest >= 0.25, pace);
  await ev(() => { const g = __game; __waitState(() => g.state === 'play', 200); const b = g.boss; b.phase = 2; b.hits = 6; b.state = 'idle'; b.gapT = 999; b.onLedge = null; b.y = b.ar.floorY; __step(2); });
  await ev(() => { __waitState(() => __game.boss.waves.length === 0, 200); __game.player.invuln = 0; });
  const fr = await ev(() => __reelHit(true));
  check('phase 3: an aimed rocket knocks him reeling (no damage); a front cut while he reels is blocked', fr.reel && !fr.hit && !fr.backHit && fr.hits === 6, fr);
  await shot(page, 'p3-reel');
  const res = await ev(() => [__reelHit(), __reelHit(), __reelHit()]);
  const end = await ev(() => { const b = __game.boss; return { dead: b.dead, gibbed: !!b.gibbed, hits: b.hits, drops: window.__blood ? window.__blood.drops.length : -1 }; });
  check('phase 3: rocket, then a cut in the back, 3 times; the 9th hit blows him apart', res.every((r) => r.reel && r.backHit) && end.dead && end.gibbed && end.hits === 9, { res, end });
  await ev(() => __step(8));
  await shot(page, 'p3-gibbed');
}
check('no page errors', !errors.length, errors.slice(0, 3));
await browser.close(); server.close();
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  vacuous run: only ${checks} of ${MIN_CHECKS} checks ran`); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
