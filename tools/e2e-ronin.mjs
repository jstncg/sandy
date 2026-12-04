// The Ronin, the last fight (floor 6, the sewers; Justin's Dec 3 rebuild). Checks, step-driven (?play&test&deadwait&secret)
// with real DOM input:
// - floor 6 is the sewers and he is there; the Collector's floor (5) goes on to it
// - he never stands still: over 6 s of hunting he is almost never parked, and he lunges, jumps and rolls
// - he gets up to Kit on every perch (catwalks, wall shelves) and drops back down to him
// - in normal time Kit cannot hurt him: frontal or from behind, every cut is blocked or rolled through
// - his slash lunge kills Kit; a death restarts the fight
// - his Sandevistan: with Kit's off, Kit crawls at 0.1x and is cut down; with Kit's on, both move in real time
// - a parry or a roll through his Sandevistan strike opens him for one cut, and only one; that cut snaps Kit's slow off
// - the 5th cut: they part, his line, he leaves up the manhole, the game ends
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
const MIN_CHECKS = 16; // vacuous-truth guard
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
    const { p, r, g } = __setup(140, null, 330, null, { sande: mode === 'early' ? 99 : 0, actT: 0 });
    if (mode === 'early') { __key('ShiftLeft', true); __step(20); r.sandeT = 0; r.actT = 0; }
    let tell = 0; for (let i = 0; i < 90 && r.state !== 'sandeTell'; i++) __step(1);
    const x0 = r.x; let deadAt = -1, f = 0;
    for (; f < 90; f++) {
      if (mode === 'late' && f === 53) __key('ShiftLeft', true); // 0.88 s after the tell started (the first window is 0.8 s)
      if (mode === 'slow' && f === 40) __key('ShiftLeft', true); // 0.67 s: a slow reaction still makes the first window (Dec 4: forgiving)
      __step(1); if (r.state === 'sandeTell') tell++;
      if (__dead()) { deadAt = f; break; }
      if (mode === 'slow' && r.matched) { r.state = 'hunt'; r.t = 0; r.sandeT = 99; r.actT = 99; break; } // matched: call off his strike so the next test starts clean
    }
    out[mode] = { tellSecs: +(tell / 60).toFixed(2), diedAfter: +(deadAt / 60).toFixed(2), jumped: Math.round(Math.abs(r.x - x0)), matched: !!r.matched };
    __key('ShiftLeft', false); __step(30); __click(240, 200); for (let i = 0; i < 240 && g.state !== 'play'; i++) __step(1);
  }
  return out;
});
check("missed window (off / held from before / pressed late): a 0.5 s tell, then he's through Kit and Kit dies when the 0.8 s window closes", ['off', 'early', 'late'].every((m) => !miss[m].matched && miss[m].tellSecs >= 0.45 && miss[m].tellSecs <= 0.55 && miss[m].diedAfter >= 0.75 && miss[m].diedAfter <= 0.85 && miss[m].jumped > 50), miss);
check('a slow reaction (Shift 0.67 s after the tell starts) still makes the first window', miss.slow.matched, miss.slow);

// 6. the duel: Kit's on too, both in real time; a parry opens him for one cut, and the cut snaps Kit's slow off
const duel = await ev(() => {
  const { p, r, g } = __setup(140, null, 330, null, { sande: 0, actT: 0 });
  for (let i = 0; i < 60 && r.state !== 'sandeTell'; i++) __step(1);
  __key('ShiftLeft', true); // Kit answers with his own
  for (let i = 0; i < 40 && r.state !== 'sandeRun'; i++) __step(1);
  __step(3); const rx0 = r.x; __key('KeyD', true); __step(4); const x0 = p.x; __step(10); const run = Math.abs(p.x - x0), rrun = Math.abs(r.x - rx0); __key('KeyD', false);
  const k = +g.slow.k.toFixed(2), slowOn = g.slow.on;
  let parried = false, opened = null;
  for (let i = 0; i < 160; i++) {
    if (r.state === 'sandeWind' && r.t >= 0.1 && !p.slash) __click(r.x, r.y - 14); // parry at the glint
    __step(1);
    if (r.state === 'open') { opened = { parried: Math.sign(r.vx) === -Math.sign(p.x - r.x) }; parried = true; break; }
    if (__dead()) break;
  }
  const alive = !__dead();
  // the opening: close in and cut once, then try again
  let hit1 = 0, hit2 = 0, h0 = r.hits, inOpenSecs = 0;
  for (let i = 0; i < 60 && r.state === 'open' && r.hits === h0; i++) {
    const d = r.x - p.x; __key(d > 0 ? 'KeyD' : 'KeyA', Math.abs(d) > 18); __key(d > 0 ? 'KeyA' : 'KeyD', false);
    if (Math.abs(d) < 26 && p.slashCD <= 0 && !p.slash) __click(r.x, r.y - 14);
    __step(1); inOpenSecs = +(r.t).toFixed(2);
  }
  hit1 = r.hits - h0; for (const k of ['KeyA', 'KeyD']) __key(k, false);
  const slowAfter = g.slow.on, lock = g.slow.lock;
  p.slashCD = 0; p.slash = null; p.x = r.x - Math.sign(r.x - p.x) * 14; __click(r.x, r.y - 14); __step(8); hit2 = r.hits - h0 - hit1;
  __key('ShiftLeft', false); __step(2);
  return { run, rrun: Math.round(rrun), k, slowOn, parried, alive, hit1, hit2, openT: inOpenSecs, slowAfter, lock };
});
check("with Kit's Sandevistan on, both move in real time while the world crawls", duel.slowOn && duel.k <= 0.2 && duel.run >= 128 / 6 * 0.8 && duel.rrun > 30, duel);
check('a parry of his Sandevistan strike opens him, Kit lives', duel.parried && duel.alive, duel);
check("the opening takes exactly one cut, and that cut snaps Kit's slow off", duel.hit1 === 1 && duel.hit2 === 0 && !duel.slowAfter && duel.lock, duel);
await shot('ronin-duel');

// 7. a roll through the strike opens him too
const rl = await ev(() => {
  const { p, r, g } = __setup(140, null, 330, null, { sande: 0, actT: 0 });
  for (let i = 0; i < 60 && r.state !== 'sandeTell'; i++) __step(1);
  __key('ShiftLeft', true);
  let rolled = false;
  for (let i = 0; i < 160; i++) {
    if (r.state === 'sandeWind' && r.t >= 0.1 && !rolled) { p.facing = Math.sign(r.x - p.x); __key(p.facing > 0 ? 'KeyD' : 'KeyA', true); __key('KeyS', true); rolled = true; }
    __step(1); if (rolled) { __key('KeyS', false); }
    if (r.state === 'open' || __dead()) break;
  }
  for (const k of ['KeyA', 'KeyD', 'KeyS']) __key(k, false); // Shift stays held
  const st = r.state, alive = !__dead(), h0 = r.hits;
  for (let i = 0; i < 60 && r.state === 'open' && r.hits === h0; i++) {
    const d = r.x - p.x; __key(d > 0 ? 'KeyD' : 'KeyA', Math.abs(d) > 18); __key(d > 0 ? 'KeyA' : 'KeyD', false);
    if (Math.abs(d) < 26 && p.slashCD <= 0 && !p.slash) __click(r.x, r.y - 14);
    __step(1);
  }
  __release(); __step(2);
  return { rolled, st, alive, hit: r.hits - h0, slow: g.slow.on };
});
check('a roll through his Sandevistan strike also opens him for a cut', rl.rolled && rl.st === 'open' && rl.alive && rl.hit === 1, rl);

// 8. the Collector's floor goes on to the sewers
const fl = await ev(() => { const g = __game; if (!window.__goOn) return { hook: false }; __goOn(5); __step(3); return { hook: true, floor: g.floor.n, room: g.room.id, ronin: !!g.ronin, hits: g.ronin && g.ronin.hits }; });
check('beating the Collector (floor 5) leads into the sewers to face him', fl.hook && fl.floor === 6 && fl.room === 'sewer' && fl.ronin && fl.hits === 0, fl);

// 9. the 5th cut ends it
const fin = await ev(() => {
  const g = __game; __step(80); const { p, r } = __setup(300, null, 318, null, { invuln: 99, actT: 99 }); r.hits = 4;
  r.state = 'open'; r.t = 0; r.opened = false; r.facing = 1; __click(r.x, r.y - 14);
  for (let i = 0; i < 8 && r.state === 'open'; i++) __step(1);
  const parting = r.state; let line = null, left = -1;
  for (let i = 0; i < 60 * 8; i++) { p.invuln = 99; __step(1); if (r.line && !line) line = r.line.s; if (r.gone) { left = i; break; } }
  for (let i = 0; i < 180 && g.state !== 'end'; i++) __step(1);
  return { hits: r.hits, parting, line, left, gone: r.gone, state: g.state };
});
check('the 5th cut: they part, he says his line, leaves up the manhole, and the game ends', fin.hits === 5 && fin.parting === 'parting' && fin.line === 'WE CAN CONTINUE THIS ANOTHER TIME..' && fin.gone && fin.state === 'end', fin);
check('no page errors', !errors.length, errors.slice(0, 3));
// movement ratios (Justin, Dec 4): Kit is faster than every enemy, and the ??? is exactly 10% slower than Kit in every stat
{
  const { T } = await import(path.join(root, 'src/game/tuning.js'));
  const { RONIN, SLOWER } = await import(path.join(root, 'src/game/ronin.js'));
  const pairs = { RUN: T.RUN, ACC: T.ACCEL, WJ_VX: T.WALL_JUMP_AWAY_VX, ROLL: T.ROLL_SPEED, SLIDE: T.ROLL_SPEED, LUNGE: T.ROLL_SPEED, AIR_DASH: T.ROLL_SPEED, SANDE_LUNGE: T.ROLL_SPEED, SANDE_RUN: T.RUN };
  const off = Object.entries(pairs).filter(([k, v]) => Math.abs(RONIN[k] - 0.9 * v) > 1e-9).map(([k, v]) => ({ k, ronin: RONIN[k], kit: v }));
  check('??? moves at exactly 90% of Kit in every speed stat, and jumps exactly as high', SLOWER === 0.9 && off.length === 0 && RONIN.JUMP === T.JUMP && RONIN.WJ_VY === T.WALL_JUMP_VY && RONIN.G === T.GRAVITY, { SLOWER, off });
  const src = fs.readFileSync(path.join(root, 'src/game/enemies.js'), 'utf8');
  const runs = [...src.matchAll(/(\w+): \{[^}]*\brun: (\d+)/g)].map((m) => ({ kind: m[1], run: +m[2] }));
  check('Kit outruns every enemy kind, and ??? outruns them too', runs.length >= 5 && runs.every((e) => e.run < RONIN.RUN && RONIN.RUN < T.RUN), { kit: T.RUN, ronin: RONIN.RUN, fastest: runs.sort((a, b) => b.run - a.run)[0] });
}
await browser.close(); server.close();
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  vacuous run: only ${checks} of ${MIN_CHECKS} checks ran`); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
