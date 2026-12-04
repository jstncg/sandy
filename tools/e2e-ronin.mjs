// ??? (the Ronin), the last fight (floor 6, the sewers). Justin's Dec 4 design. Step-driven (?play&test&deadwait&secret)
// with real DOM input:
// - floor 6 is the sewers and he is there; the Collector's floor (5) goes on to it
// - every movement number is Kit's x 1.0 (read from tuning.js; Justin, Dec 4: as fast as Kit)
// - he never stands still, climbs to every perch, drops back down; in normal time Kit cannot hurt him; his lunge kills
// - his Sandevistan: missed window (off, held from before, late) = he is through Kit; a slow reaction still makes it
// - matched: he walks at Kit at a normal pace while the world crawls; Kit's cut knocks him back dazed; a second cut
//   lands a hit and he shoves Kit off (Kit's slow snaps off); a parry of his strike dazes him too; letting go of Shift
//   mid-round gets Kit cut
// - 5 rounds bring him to one hit from done; the finale's window is tighter, and a miss there retries from the finale
// - the finale: Kit's swing freezes time (Kit, the world and the meter hold still), he walks behind Kit with his
//   trail, PRESS SHIFT waits over 4 s, missing it kills Kit; Shift locks the blades; 5 s of scripted mashing that a
//   non-masher can't lose; both thrown apart, his line, he leaves, the game ends
// Usage: PW=... node tools/e2e-ronin.mjs [outDir]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/ronin'); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0;
const MIN_CHECKS = 28; // vacuous-truth guard
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };

const HELPERS = () => {
  window.__key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  window.__aim = (wx, wy) => {
    const c = document.getElementById('game'), r = c.getBoundingClientRect(), g = __game;
    const cx = r.left + (wx - g.cam.x) / 480 * r.width, cy = r.top + (wy - g.cam.y) / 270 * r.height;
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: cx, clientY: cy, bubbles: true }));
    return { cx, cy };
  };
  window.__click = (wx, wy) => {
    const { cx, cy } = __aim(wx, wy), c = document.getElementById('game');
    c.dispatchEvent(new MouseEvent('mousedown', { clientX: cx, clientY: cy, button: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: cx, clientY: cy, button: 0, bubbles: true }));
  };
  window.__release = () => { for (const k of ['KeyA', 'KeyD', 'KeyS', 'ShiftLeft', 'KeyW']) __key(k, false); };
  // Kit at (x, y), the Ronin at (rx, ry) hunting; no Sandevistan unless asked (sande = seconds until it)
  window.__setup = (x, y, rx, ry, o = {}) => {
    const g = __game, p = g.player, r = g.ronin, fy = r.ar.floorY;
    __release();
    p.x = x; p.y = y ?? fy; p.vx = 0; p.vy = 0; p.graceT = 0; p.idleGrace = 0; p.invuln = o.invuln || 0; p.slashCD = 0; p.slash = null; p.roll = 0; p.rollCD = 0; p.facing = Math.sign(rx - x) || 1;
    r.x = rx; r.y = ry ?? fy; r.vx = 0; r.vy = 0; r.state = 'hunt'; r.t = 0; r.actT = o.actT ?? 0.4; r.sandeT = o.sande ?? 99; r.ghosts = []; r.opened = false; r.dropT = 0;
    r.facing = Math.sign(x - rx) || -1; r.grounded = r.y === fy; r.airDashes = 0; r.climbT = 0; r.matched = false;
    g.slow.on = false; g.slow.lock = false; g.slow.forced = false; g.slow.meter = 1; g.slow.k = 1; g.respawnFreeze = 0; g.hitstop = 0;
    __step(1); return { p, r, g };
  };
  window.__dead = () => __game.state === 'dead' || __game.player.caught;
};

const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base + '?play&test&deadwait&secret');
await page.waitForFunction(() => window.__step && window.__game && window.__game.ronin);
await page.evaluate(HELPERS);
await page.evaluate(() => __step(5));
const ev = (fn, a) => page.evaluate(fn, a);
const shot = (name) => page.screenshot({ path: path.join(out, name + '.png') });

const r0 = await ev(() => { const g = __game; return { floor: g.floor.n, name: g.floor.def.name, room: g.room.id, boss: !!g.boss, ronin: g.ronin.state, hits: g.ronin.hits }; });
check('floor 6 is the sewers, with the Ronin and no Collector', r0.floor === 6 && r0.room === 'sewer' && /SEWER/.test(r0.name) && !r0.boss && r0.hits === 0, r0);
await shot('ronin-sewer');
await ev(async () => { const m = await import('/src/game/ronin.js'), t = await import('/src/game/tuning.js'); window.__R = m.RONIN; window.__T = t.T; });
const RON = await ev(() => ({ ...__R }));

// 0. Justin, Dec 4 (later): "i want to make ??? as fast as me": every movement stat is Kit's x 1.0 (tuning.js)
const ratio = await ev(() => {
  const R = __R, T = __T, pairs = { RUN: T.RUN, ACC: T.ACCEL, WALK: T.WALK, JUMP: T.JUMP, MAX_FALL: T.MAX_FALL, WJ_VX: T.WALL_JUMP_AWAY_VX, WJ_VY: T.WALL_JUMP_VY, ROLL: T.ROLL_SPEED, SLIDE: T.ROLL_SPEED, AIR_DASH: T.ROLL_SPEED, SANDE_RUN: T.RUN };
  const r = {}; for (const [k, v] of Object.entries(pairs)) r[k] = +(R[k] / v).toFixed(6);
  const apex = { kit: +(T.JUMP ** 2 / (2 * T.GRAVITY)).toFixed(2), ronin: +(R.JUMP ** 2 / (2 * R.G)).toFixed(2) };
  return { r, apex, G: +(R.G / T.GRAVITY).toFixed(6) };
});
check('every movement stat is Kit\'s x 1.0 (run, accel, walk, jump, fall, wall kick, roll, slide, air dash); same jump height', Object.values(ratio.r).every((v) => Math.abs(v - 1) < 1e-6) && Math.abs(ratio.G - 1) < 1e-6 && Math.abs(ratio.apex.kit - ratio.apex.ronin) < 0.01, ratio);
const meas = await ev(() => {
  const { p, r } = __setup(60, null, 420, null, { invuln: 99, actT: 99 });
  __key('KeyD', true); __step(30); const k0 = p.x; __step(12); const kit = (p.x - k0) / 0.2; __key('KeyD', false);
  __setup(40, null, 440, null, { invuln: 99, actT: 99 }); __step(30); const r0 = r.x; __step(12); const ron = Math.abs(r.x - r0) / 0.2;
  return { kit: Math.round(kit), ronin: Math.round(ron), ratio: +(ron / kit).toFixed(3) };
});
check('in game his top run speed equals Kit\'s (as fast as Kit)', Math.abs(meas.ratio - 1) <= 0.02, meas);

// 1. never still
const mv = await ev(() => {
  const { p, r } = __setup(240, null, 420, null, { invuln: 99 });
  const seen = {}; let parked = 0, hunting = 0, air = 0, lunges = 0, prev = '';
  for (let i = 0; i < 360; i++) {
    p.invuln = 99; p.x = 240 + Math.round(Math.sin(i / 50) * 120); p.vx = 0; // Kit drifts across the floor
    __step(1);
    seen[r.state] = (seen[r.state] || 0) + 1;
    if (r.state === 'hunt') { hunting++; if (r.grounded && Math.abs(r.vx) < 15) parked++; }
    if (!r.grounded) air++;
    if (r.state === 'lunge' && prev !== 'lunge') lunges++;
    prev = r.state;
  }
  return { parkedFrac: +(parked / Math.max(1, hunting)).toFixed(2), airFrac: +(air / 360).toFixed(2), lunges, states: Object.keys(seen) };
});
check('he never stands still: parked < 12% of hunting frames, 3+ lunges and air dashes in 6 s, airborne a lot', mv.parkedFrac < 0.12 && mv.lunges >= 3 && mv.airFrac > 0.2 && mv.states.includes('airDash'), mv);

// 2. climbs to every perch, and drops back down
const perches = [['low left catwalk', 96, 200], ['high catwalk', 240, 160], ['left wall shelf', 40, 160], ['right wall shelf', 440, 160], ['low right catwalk', 400, 200]];
const climb = await ev((perches) => perches.map(([name, x, y]) => {
  const { p, r } = __setup(x, y, x < 240 ? 400 : 80, null, { invuln: 99 });
  let kicks = 0, frames = -1, lastWall = 0;
  for (let i = 0; i < 240; i++) {
    p.x = x; p.y = y; p.vx = 0; p.vy = 0; p.invuln = 99; __step(1);
    if (r.wall && !r.grounded && lastWall === 0) kicks++; lastWall = r.wall;
    if (r.grounded && Math.abs(r.y - y) < 2 && Math.abs(r.x - x) < 90) { frames = i; break; }
  }
  return { name, secs: frames < 0 ? null : +(frames / 60).toFixed(2), wallTouches: kicks, at: [Math.round(r.x), Math.round(r.y)] };
}), perches);
check('he gets up to Kit on every perch within 4 s (catwalks and wall shelves)', climb.every((c) => c.secs !== null), climb);
const down = await ev(() => {
  const { p, r } = __setup(240, null, 240, 160, { invuln: 99 }); r.grounded = true; let secs = null;
  for (let i = 0; i < 180; i++) { p.invuln = 99; p.x = 120; p.vx = 0; __step(1); if (r.grounded && Math.abs(r.y - r.ar.floorY) < 2) { secs = +(i / 60).toFixed(2); break; } }
  return { secs };
});
check('he drops through a catwalk to get back down to Kit', down.secs !== null && down.secs < 2, down);

// 3. normal time: Kit cannot hurt him
const nt = await ev(() => {
  const { p, r } = __setup(200, null, 230, null, { invuln: 99, actT: 99 });
  const st = {}; let swings = 0;
  for (let k = 0; k < 16; k++) {
    const side = k % 2 ? 1 : -1; p.x = r.x + side * 16; p.y = r.y; p.vx = 0; p.vy = 0; p.slashCD = 0; p.slash = null; p.invuln = 99;
    if (k % 4 === 3) r.facing = -side; // from behind
    r.actT = 99; if (r.state === 'hunt' || r.state === 'intro') {}
    __click(r.x, r.y - 14); swings++;
    for (let i = 0; i < 6; i++) { __step(1); st[r.state] = (st[r.state] || 0) + 1; }
    for (let i = 0; i < 24; i++) { r.actT = 99; __step(1); }
  }
  return { swings, hits: r.hits, block: st.block || 0, roll: st.roll || 0, parry: st.counter || 0 };
});
check('in normal time every cut is blocked, parried or rolled through (front and back): 0 hits from 16 swings', nt.hits === 0 && nt.block > 0 && nt.roll > 0 && nt.parry > 0, nt);
await ev(() => { const { p, r } = __setup(220, null, 236, null, { invuln: 99, actT: 99 }); __click(r.x, r.y - 14); __step(3); });
await shot('ronin-block');

// 4. his lunge kills
const kill = await ev(() => {
  const { r, g } = __setup(240, null, 330, null, { actT: 0 });
  let n = -1; for (let i = 0; i < 240; i++) { __step(1); if (__dead()) { n = i; break; } }
  return { died: n >= 0, secs: +(n / 60).toFixed(2), cause: g.kitDeath && g.kitDeath.cause, rstate: r.state };
});
check('his slash lunge kills Kit (a slice death)', kill.died && (!kill.cause || kill.cause === 'slice'), kill);
const rs = await ev(() => { const g = __game; g.ronin.hits = 2; __step(30); __click(240, 200); for (let i = 0; i < 240 && g.state !== 'play'; i++) __step(1); __step(2); return { state: g.state, hits: g.ronin.hits, rstate: g.ronin.state }; });
check('a death restarts the whole fight (no hits on him)', rs.state === 'play' && rs.hits === 0, rs);

// 5. his Sandevistan, Kit misses the window (off, held from before, or too late): Kit never sees him move and dies
const miss = await ev(() => {
  const out = {};
  for (const mode of ['off', 'early', 'late', 'slow']) {
    const { r, g } = __setup(140, null, 330, null, { sande: mode === 'early' ? 99 : 0, actT: 0 });
    if (mode === 'early') { __key('ShiftLeft', true); __step(20); r.sandeT = 0; r.actT = 0; }
    let tell = 0; for (let i = 0; i < 90 && r.state !== 'sandeTell'; i++) __step(1);
    const x0 = r.x; let deadAt = -1, matched = false;
    for (let f = 0; f < 90; f++) {
      if (mode === 'late' && f === 53) __key('ShiftLeft', true); // 0.88 s after the tell started (the first window is 0.8 s)
      if (mode === 'slow' && f === 40) __key('ShiftLeft', true); // 0.67 s: a slow reaction still makes the first window
      __step(1); if (r.state === 'sandeTell') tell++;
      if (__dead()) { deadAt = f; break; }
      if (mode === 'slow' && r.matched) { matched = true; r.state = 'hunt'; r.t = 0; r.sandeT = 99; r.actT = 99; r.matched = false; break; } // call it off so the next test starts clean
    }
    out[mode] = { tellSecs: +(tell / 60).toFixed(2), diedAfter: +(deadAt / 60).toFixed(2), jumped: Math.round(Math.abs(r.x - x0)), matched: matched || !!r.matched };
    __key('ShiftLeft', false); __step(30); if (__dead()) { __click(240, 200); for (let i = 0; i < 240 && g.state !== 'play'; i++) __step(1); }
  }
  return out;
});
check("missed window (off / held from before / pressed late): a 0.5 s tell, then he's through Kit and Kit dies when the 0.8 s window closes", ['off', 'early', 'late'].every((m) => !miss[m].matched && miss[m].tellSecs >= 0.45 && miss[m].tellSecs <= 0.55 && miss[m].diedAfter >= 0.75 && miss[m].diedAfter <= 0.85 && miss[m].jumped > 50), miss);
check('a slow reaction (Shift 0.67 s after the tell starts) still makes the first window', miss.slow.matched, miss.slow);

// helpers for a matched round: wait for his tell, answer it, then run in and cut
await ev(() => {
  window.__answer = (delay = 9) => { // Shift this many frames after the tell starts -> matched?
    const r = __game.ronin; for (let i = 0; i < 400 && r.state !== 'sandeTell'; i++) __step(1);
    __step(delay); __key('ShiftLeft', true); __step(1); return r.matched;
  };
  window.__chaseCut = (maxF = 150) => { // run at him and cut once in reach -> { from, to } states around the cut
    const p = __game.player, r = __game.ronin, st0 = r.state;
    for (let i = 0; i < maxF; i++) {
      const d = r.x - p.x;
      __key(d > 0 ? 'KeyD' : 'KeyA', Math.abs(d) > 14); __key(d > 0 ? 'KeyA' : 'KeyD', false);
      if (Math.abs(d) < 22 && Math.abs(p.y - r.y) < 18 && p.slashCD <= 0 && !p.slash) {
        const before = r.state; __click(r.x, r.y - 14); __step(2); __key('KeyA', false); __key('KeyD', false);
        return { from: before, to: r.state, f: i };
      }
      __step(1); if (__dead()) break;
    }
    __key('KeyA', false); __key('KeyD', false); return { from: st0, to: r.state, f: -1 };
  };
  window.__restart = () => { const g = __game; if (!__dead()) return; __release(); for (let i = 0; i < 400 && (g.state !== 'play' || g.player.caught); i++) { if (i % 10 === 9 && g.state === 'dead') __click(240, 200); __step(1); } __step(2); };
});

// 6. matched: he walks at Kit in the slow; the first cut dazes him (knocked back), the next lands and he shoves Kit off
const rd = await ev(() => {
  const { p, r, g } = __setup(120, null, 340, null, { sande: 0, actT: 0 });
  const matched = __answer(9);
  for (let i = 0; i < 40 && r.state !== 'sandeWalk'; i++) __step(1);
  __step(12); const rx0 = r.x; __step(30); const walk = Math.round(Math.abs(r.x - rx0) / 0.5), k = +g.slow.k.toFixed(2);
  const h0 = r.hits;
  const c1 = __chaseCut(); const rxCut = r.x, dazed = r.state === 'daze', hits1 = r.hits - h0;
  __step(10); const knock = Math.round(Math.abs(r.x - rxCut));
  const c2 = __chaseCut(); const pxHit = p.x, hits2 = r.hits - h0, st2 = r.state;
  __step(20); const shoved = Math.round(Math.abs(p.x - pxHit)), slowAfter = g.slow.on, lock = g.slow.lock;
  __key('ShiftLeft', false); __step(40);
  return { matched, walk, k, c1, dazed, hits1, knock, c2, hits2, st2, shoved, slowAfter, lock, end: r.state, alive: !__dead() };
});
check('matched: he walks at Kit at a normal pace (about Kit walk speed) while the world crawls', rd.matched && rd.k <= 0.2 && rd.walk >= RON.WALK * 0.7 && rd.walk <= RON.WALK * 1.15, rd);
check("Kit's first cut in the slow knocks him back dazed, and does no damage", rd.c1.to === 'daze' && rd.dazed && rd.hits1 === 0 && rd.knock >= 15, rd);
check("the cut while he's dazed lands a hit, he shoves Kit straight off, and Kit's slow snaps off", rd.hits2 === 1 && rd.st2 === 'shove' && rd.shoved >= 20 && !rd.slowAfter && rd.lock && rd.alive, rd);
await shot('ronin-shove');

// 7. a parry of his strike dazes him too; letting go of Shift mid-round gets Kit cut
const pr = await ev(() => {
  const { p, r, g } = __setup(200, null, 300, null, { sande: 0, actT: 0 });
  __answer(9); let dazed = false;
  for (let i = 0; i < 260; i++) {
    if (r.state === 'sandeWind' && !p.slash) __click(r.x, r.y - 14); // parry at the glint
    __step(1); if (r.state === 'daze') { dazed = true; break; } if (__dead()) break;
  }
  const out = { dazed, alive: !__dead(), hits: r.hits };
  __key('ShiftLeft', false); __step(90);
  return out;
});
check('a parry of his strike in the slow dazes him (Kit lives)', pr.dazed && pr.alive, pr);
const lg = await ev(() => {
  const { r } = __setup(140, null, 330, null, { sande: 0, actT: 0 });
  __answer(9); for (let i = 0; i < 40 && r.state !== 'sandeWalk'; i++) __step(1);
  __step(6); __key('ShiftLeft', false); let dead = -1;
  for (let i = 0; i < 90; i++) { __step(1); if (__dead()) { dead = i; break; } }
  const out = { diedAfter: +(dead / 60).toFixed(2) }; __restart(); return out;
});
check("letting go of Shift mid-round: he's through Kit within half a second", lg.diedAfter >= 0 && lg.diedAfter <= 0.5, lg);

// 8. the 5th round brings him to one hit from done; the bar never shows ticks (one plain bar)
const r5 = await ev(() => {
  const { r, g } = __setup(120, null, 340, null, { sande: 0, actT: 0 }); r.hits = 4;
  __answer(9); for (let i = 0; i < 40 && r.state !== 'sandeWalk'; i++) __step(1);
  const c1 = __chaseCut(); __step(6); const c2 = __chaseCut();
  __key('ShiftLeft', false); __step(60);
  return { c1, c2, hits: r.hits, frac: +(1 - r.hits / __R.HITS).toFixed(3), state: r.state, alive: !__dead() };
});
check('5 rounds: after the 5th hit he is one hit from done (bar at 1/6) and the fight goes on', r5.hits === 5 && Math.abs(r5.frac - 1 / 6) < 0.01 && r5.alive && r5.state !== 'parting', r5);

// 9. the finale window is tighter: his tell is 0.36 s and the window 0.42 s; Shift at 0.5 s misses (Kit dies) and the
//    retry starts at the finale, not from the first round
const fw = await ev(() => {
  const { r } = __setup(140, null, 330, null, { sande: 0, actT: 0 });
  let tell = 0; for (let i = 0; i < 120 && r.state !== 'sandeTell'; i++) __step(1);
  let dead = -1;
  for (let f = 0; f < 60; f++) { if (f === 30) __key('ShiftLeft', true); __step(1); if (r.state === 'sandeTell') tell++; if (__dead()) { dead = f; break; } }
  const out = { tellSecs: +(tell / 60).toFixed(2), diedAt: +(dead / 60).toFixed(2), matched: !!r.matched };
  __restart(); const g = __game; out.hitsAfter = g.ronin.hits; out.checkpoint = g.ronin.checkpoint; out.state = g.state;
  return out;
});
check('finale: a tighter window (0.36 s tell); Shift at 0.5 s is too late and Kit dies', !fw.matched && fw.tellSecs >= 0.33 && fw.tellSecs <= 0.4 && fw.diedAt >= 0.4 && fw.diedAt <= 0.48, fw);
check('a death in the finale retries from the finale (he stays one hit from done)', fw.state === 'play' && fw.hitsAfter === 5 && fw.checkpoint, fw);

// 10. the finale: Kit's swing freezes time; he walks behind Kit with his trail; PRESS SHIFT waits; missing it kills Kit
const fz = await ev(() => {
  const { p, r, g } = __setup(140, null, 330, null, { sande: 0, actT: 0 }); r.hits = 5;
  const matched = __answer(6);
  for (let i = 0; i < 40 && r.state !== 'sandeWalk'; i++) __step(1);
  const c = __chaseCut(); const frozeOn = r.state;
  const kit0 = { x: p.x, y: p.y }, w0 = g.wtime, m0 = g.slow.meter, rx0 = r.x, kf = p.facing;
  let maxGhosts = 0; for (let i = 0; i < 60; i++) { __step(1); maxGhosts = Math.max(maxGhosts, r.ghosts.length); }
  const mid = { state: r.state };
  for (let i = 0; i < 90 && r.state === 'finWalk'; i++) { __step(1); maxGhosts = Math.max(maxGhosts, r.ghosts.length); }
  const behind = Math.sign(r.x - p.x) === -kf && Math.abs(r.x - p.x) <= 20, passed = Math.sign(rx0 - p.x) !== Math.sign(r.x - p.x);
  for (let i = 0; i < 40 && r.state !== 'finQte'; i++) __step(1);
  const kitHeld = Math.abs(p.x - kit0.x) < 0.01 && Math.abs(p.y - kit0.y) < 0.01, worldHeld = g.wtime === w0, meterHeld = g.slow.meter === m0;
  return { matched, c, frozeOn, mid, behind, passed, maxGhosts, kitHeld, worldHeld, meterHeld, qte: r.state };
});
check("finale: Kit's swing on him freezes time (Kit, the world and the Sandevistan meter hold still)", fz.matched && fz.frozeOn === 'finWalk' && fz.kitHeld && fz.worldHeld && fz.meterHeld, fz);
check('he walks round behind Kit with a trail of afterimages, blade up, then PRESS SHIFT', fz.behind && fz.passed && fz.maxGhosts >= 12 && fz.qte === 'finQte', fz);
await shot('ronin-finale-qte');
const qt = await ev(() => {
  const r = __game.ronin; let n = 0; for (let i = 0; i < 400 && r.state === 'finQte'; i++) { __step(1); n++; }
  const out = { qteSecs: +(n / 60).toFixed(2), dead: __dead() }; __restart(); out.hitsAfter = __game.ronin.hits; return out;
});
check('PRESS SHIFT is long and forgiving (over 4 s); ignoring it gets Kit cut, and the retry starts at the finale', qt.qteSecs >= 4 && qt.dead && qt.hitsAfter === 5, qt);

// 11. Shift locks the blades; the mash is scripted back and forth and can't be lost; then they part, his line, the end
const ms = await ev(() => {
  const { p, r, g } = __setup(140, null, 330, null, { sande: 0, actT: 0 });
  __answer(6); for (let i = 0; i < 40 && r.state !== 'sandeWalk'; i++) __step(1);
  __chaseCut(); for (let i = 0; i < 200 && r.state !== 'finQte'; i++) __step(1);
  __key('ShiftLeft', false); __step(20); __key('ShiftLeft', true); __step(1);
  const locked = r.state === 'finLock', faces = Math.sign(r.x - p.x) === p.facing;
  for (let i = 0; i < 60 && r.state === 'finLock'; i++) __step(1);
  const bar = []; let f = 0, meterHeld = true; const m0 = g.slow.meter;
  for (; f < 600 && r.state === 'finMash'; f++) {
    if (f < 165 && f % 6 === 0) __click(r.x, r.y - 14); // mashes hard (10/s) for 2.75 s, then gives up entirely
    __step(1); if (r.state === 'finMash' || f % 10 === 0) bar.push(+r.mash.toFixed(2)); if (g.slow.meter !== m0) meterHeld = false;
  }
  const early = bar.slice(0, 160), late = bar.slice(170);
  const out = { locked, faces, mashSecs: +(f / 60).toFixed(2), earlyMax: Math.max(...early), earlyMin: Math.min(...early.slice(20)), lateMin: Math.min(...late), meterHeld, after: r.state };
  __key('ShiftLeft', false);
  let line = null, gone = -1; for (let i = 0; i < 60 * 8; i++) { __step(1); if (r.line && !line) line = r.line.s; if (r.gone) { gone = i; break; } }
  for (let i = 0; i < 180 && g.state !== 'end'; i++) __step(1);
  return { ...out, line, gone, end: g.state, hits: r.hits };
});
check('Shift locks the blades: Kit turns into his cut', ms.locked && ms.faces, ms);
check('the mash runs about 5 s, scripted back and forth (winning, then much harder), meter holding still', ms.mashSecs >= 4.9 && ms.mashSecs <= 5.1 && ms.earlyMax >= 0.7 && ms.earlyMin <= 0.35 && ms.meterHeld, ms);
check("a player who stops mashing can't lose it: the bar never empties and they still throw him off", ms.lateMin >= 0.05 && ms.after === 'parting', ms);
check('then both are thrown apart, he says his line, leaves, and the game ends', ms.line === 'WE CAN CONTINUE THIS ANOTHER TIME..' && ms.gone > 0 && ms.end === 'end', ms);

// 12. beating the Collector ends on THANKS FOR PLAYING with two choices (Justin, Dec 4): EXIT TO MAIN MENU or FIGHT ???;
// FIGHT ??? (arrow down, Enter) leads into the sewers to face him
const fl = await ev(() => {
  const g = __game; if (!window.__goOn) return { hook: false };
  __goOn(5); __step(60); const end = g.state;
  const tap = (c) => { __key(c, true); __step(1); __key(c, false); __step(1); };
  tap('ArrowDown'); const sel = g.endSel; tap('Enter'); __step(3);
  return { hook: true, end, sel, state: g.state, floor: g.floor && g.floor.n, room: g.room && g.room.id, ronin: !!g.ronin, hits: g.ronin && g.ronin.hits };
});
check('beating the Collector shows the thanks card with FIGHT ???, which leads into the sewers to face him', fl.hook && fl.end === 'end' && fl.sel === 1 && fl.state === 'play' && fl.floor === 6 && fl.room === 'sewer' && fl.ronin && fl.hits === 0, fl);
const ex = await ev(() => { const g = __game; __goOn(5); __step(60); const end = g.state; __key('Enter', true); __step(1); __key('Enter', false); __step(3); return { end, sel: g.endSel, state: g.state }; });
check('the first choice on the thanks card, EXIT TO MAIN MENU, goes back to the title', ex.end === 'end' && ex.state === 'title', ex);
check('no page errors', !errors.length, errors.slice(0, 3));
// movement ratios (Justin, Dec 4): Kit is faster than every enemy, and the ??? is exactly as fast as Kit in every stat
{
  const { T } = await import(path.join(root, 'src/game/tuning.js'));
  const { RONIN, SLOWER } = await import(path.join(root, 'src/game/ronin.js'));
  const pairs = { RUN: T.RUN, ACC: T.ACCEL, WJ_VX: T.WALL_JUMP_AWAY_VX, ROLL: T.ROLL_SPEED, SLIDE: T.ROLL_SPEED, AIR_DASH: T.ROLL_SPEED, SANDE_RUN: T.RUN }; // travel speeds; the lunge and Sandevistan strike are attacks
  const off = Object.entries(pairs).filter(([k, v]) => Math.abs(RONIN[k] - 1.0 * v) > 1e-9).map(([k, v]) => ({ k, ronin: RONIN[k], kit: v }));
  check('??? moves exactly as fast as Kit in every speed stat, and jumps exactly as high', SLOWER === 1 && off.length === 0 && Math.abs(RONIN.JUMP ** 2 / RONIN.G - T.JUMP ** 2 / T.GRAVITY) < 1e-6, { SLOWER, off, heights: [RONIN.JUMP ** 2 / (2 * RONIN.G), T.JUMP ** 2 / (2 * T.GRAVITY)] });
  const src = fs.readFileSync(path.join(root, 'src/game/enemies.js'), 'utf8');
  const runs = [...src.matchAll(/(\w+): \{[^}]*\brun: (\d+)/g)].map((m) => ({ kind: m[1], run: +m[2] }));
  check('Kit and ??? (now his equal) outrun every enemy kind', runs.length >= 5 && runs.every((e) => e.run < RONIN.RUN && RONIN.RUN <= T.RUN), { kit: T.RUN, ronin: RONIN.RUN, fastest: runs.sort((a, b) => b.run - a.run)[0] });
}
await browser.close(); server.close();
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  vacuous run: only ${checks} of ${MIN_CHECKS} checks ran`); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
