// ??? (the Ronin), the last fight (floor 6, the sewers). Justin's Dec 4 design. Step-driven (?play&test&deadwait&secret)
// with real DOM input:
// - floor 6 is the sewers and he is there; the Collector's floor (5) goes on to it
// - every movement number is Kit's x 1.0 (read from tuning.js; Justin, Dec 4: as fast as Kit)
// - he never stands still, climbs to every perch, drops back down; in normal time Kit cannot hurt him; his lunge kills
// - his Sandevistan: missed window (off, held from before, late) = he is through Kit; a slow reaction still makes it
// - matched: he walks at Kit at a normal pace while the world crawls; Kit's cut knocks him back dazed; a second cut
//   lands a hit and he shoves Kit off (Kit's slow snaps off); a parry of his strike dazes him too; letting go of Shift
//   mid-round gets Kit cut
// - 5 rounds bring him to one hit from done; windows tighten every round (Dec 4 pm), and a miss in the finale round
//   retries from the finale
// - the finale (Dec 4 pm): the daze, then Kit's swing freezes time and the screen goes black and white except him; he
//   walks in front of Kit, round behind him, twirls, winds up slowly; PRESS SHIFT for 1.5 s (missing it kills Kit and
//   the retry starts at the cinematic); a real 5.5 s mash: about 5 clicks/s loses (retry at the cinematic), 7.5 wins;
//   both thrown apart, his line, he leaves, the game ends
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
const MIN_CHECKS = 35; // vacuous-truth guard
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
    r.facing = Math.sign(x - rx) || -1; r.grounded = r.y === fy; r.airDashes = 0; r.climbT = 0; r.matched = false; r.stallT = 0; r.super = null; r.upCut = false; r.upTop = null; r.upAim = null; r.upCD = 0;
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
// share of the screen below the HUD with strong colour (chroma > 48), read from a real screenshot
const colourFrac = async () => {
  const b64 = (await page.screenshot()).toString('base64');
  return ev(async (b64) => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 110, img.width, img.height - 110).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 48) n++;
    return +(n / (d.length / 4)).toFixed(4);
  }, b64);
};
const colourBase = await colourFrac();
await ev(async () => { const m = await import('/src/game/ronin.js'), t = await import('/src/game/tuning.js'); window.__R = m.RONIN; window.__T = t.T; });
const RON = await ev(() => ({ ...__R }));

// 0. Justin, Dec 4 (later): "i want to make ??? as fast as me": every movement stat is Kit's x 1.0 (tuning.js)
const ratio = await ev(() => {
  const R = __R, T = __T, pairs = { RUN: T.RUN, ACC: T.ACCEL, JUMP: T.JUMP, MAX_FALL: T.MAX_FALL, WJ_VX: T.WALL_JUMP_AWAY_VX, WJ_VY: T.WALL_JUMP_VY, ROLL: T.ROLL_SPEED, SLIDE: T.ROLL_SPEED, AIR_DASH: T.ROLL_SPEED, SANDE_RUN: T.RUN };
  const r = {}; for (const [k, v] of Object.entries(pairs)) r[k] = +(R[k] / v).toFixed(6);
  const apex = { kit: +(T.JUMP ** 2 / (2 * T.GRAVITY)).toFixed(2), ronin: +(R.JUMP ** 2 / (2 * R.G)).toFixed(2) };
  return { r, apex, G: +(R.G / T.GRAVITY).toFixed(6) };
});
check('every movement stat is Kit\'s x 1.0 (run, accel, jump, fall, wall kick, roll, slide, air dash); same jump height', Object.values(ratio.r).every((v) => Math.abs(v - 1) < 1e-6) && Math.abs(ratio.G - 1) < 1e-6 && Math.abs(ratio.apex.kit - ratio.apex.ronin) < 0.01, ratio);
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
// Justin, Dec 4: camping the top platform. The Ronin is held on the floor (as if his climb failed); after STALL_T he
// crouches (superTell), leaps all the way up (superJump), lands on Kit's perch and keeps hunting there.
const camp = await ev(() => [['high catwalk', 240, 160, 120], ['left wall shelf', 40, 160, 150], ['right wall shelf', 440, 160, 330]].map(([name, x, y, rx]) => {
  const { p, r } = __setup(x, y, rx, null, { invuln: 99 }); const fy = r.ar.floorY;
  let tellAt = null, jumpAt = null, landAt = null, after = [];
  for (let i = 0; i < 260; i++) {
    p.x = x; p.y = y; p.vx = 0; p.vy = 0; p.invuln = 99; p.grounded = true;
    if (r.state === 'hunt' && landAt === null) { r.x = rx; r.y = fy; r.vx = 0; r.vy = 0; r.climbT = 0; r.grounded = true; } // stuck below
    __step(1);
    if (r.state === 'superTell' && tellAt === null) tellAt = i;
    if (r.state === 'superJump' && jumpAt === null) jumpAt = i;
    if (jumpAt !== null && landAt === null && r.state === 'hunt') landAt = i;
    if (landAt !== null) { after.push(r.state); if (after.length > 40) break; }
  }
  return { name, tell: tellAt && +(tellAt / 60).toFixed(2), jump: jumpAt && +(jumpAt / 60).toFixed(2), land: landAt && +(landAt / 60).toFixed(2), at: [Math.round(r.x), Math.round(r.y)], dx: Math.round(Math.abs(r.x - x)), states: [...new Set(after)] };
}));
check('Kit camping a high perch: after ~1.6 s the Ronin crouches, then leaps all the way up', camp.every((c) => c.tell >= 1.5 && c.tell <= 1.8 && c.jump - c.tell >= 0.3 && c.jump - c.tell <= 0.36), camp);
check('he lands on Kit\'s perch beside him and keeps fighting there', camp.every((c) => c.land !== null && Math.abs(c.at[1] - 160) < 2 && c.dx <= 24 && c.states.length > 0 && !c.states.includes('superTell')), camp);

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
// Justin, Dec 5: "make him chase down the player more. so if the player is in the middle platform, don't just run at the
// bottom. immediately jump up and slash ... that way it will be harder for the players to cheese". Kit stands still on a
// catwalk; the Ronin starts on the floor (right under Kit, or 100 px off) and must cut him down by movement alone (no
// anti-camping leap, no Sandevistan) within 1 s. Before Dec 5 he ran off to climb a side catwalk: 1.1 to 1.7 s to reach
// the middle catwalk, longest from right under it.
const chase = await ev(() => {
  const out = [];
  for (const [name, x, y] of [['high middle catwalk', 240, 160], ['high middle, near its edge', 200, 160], ['low left catwalk', 96, 200], ['low right catwalk', 400, 200]]) for (const off of [0, 100]) {
    const g = __game; if (__dead()) { for (let i = 0; i < 400 && __dead(); i++) { if (g.state !== 'play' && i % 30 === 0) __click(240, 200); __step(1); } __step(60); g.readyT = 0; } // back from the last death, the fight restarted
    const rx = x + (x < 240 ? off : -off) || x, { p, r } = __setup(x, y, rx, null, { actT: 0.4 }); const seen = new Set();
    let n = -1; for (let i = 0; i < 120; i++) { p.x = x; p.y = y; p.vx = 0; p.vy = 0; p.grounded = true; __step(1); seen.add(__game.ronin.state); if (__dead()) { n = i; break; } }
    out.push({ name, from: rx, secs: n < 0 ? null : +(n / 60).toFixed(2), states: [...seen].join(',') });
  }
  if (__dead()) { for (let i = 0; i < 400 && __dead(); i++) { if (__game.state !== 'play' && i % 30 === 0) __click(240, 200); __step(1); } __step(60); __game.readyT = 0; }
  return out;
});
check('Kit standing on a catwalk above him: he jumps up and cuts Kit down within 1 s, by movement alone (no leap, no Sandevistan)', chase.every((c) => c.secs !== null && c.secs <= 1 && !/super|sande/.test(c.states)), chase);

// 5. his Sandevistan, Kit misses the window (off, held from before, or too late): Kit never sees him move and dies
const miss = await ev(() => {
  const out = {};
  for (const mode of ['off', 'late', 'slow']) {
    const { r, g } = __setup(140, null, 330, null, { sande: mode === 'early' ? 99 : 0, actT: 0 });
    if (mode === 'early') { __key('ShiftLeft', true); __step(20); r.sandeT = 0; r.actT = 0; }
    let tell = 0; for (let i = 0; i < 90 && r.state !== 'sandeTell'; i++) __step(1);
    const x0 = r.x; let deadAt = -1, matched = false;
    for (let f = 0; f < 90; f++) {
      if (mode === 'late' && f === 32) __key('ShiftLeft', true); // 0.53 s after the tell started (the first window is 0.5 s)
      if (mode === 'slow' && f === 24) __key('ShiftLeft', true); // 0.4 s: a slow reaction still makes the first window
      __step(1); if (r.state === 'sandeTell') tell++;
      if (__dead()) { deadAt = f; break; }
      if (mode === 'slow' && r.matched) { matched = true; r.state = 'hunt'; r.t = 0; r.sandeT = 99; r.actT = 99; r.matched = false; break; } // call it off so the next test starts clean
    }
    out[mode] = { tellSecs: +(tell / 60).toFixed(2), diedAfter: +(deadAt / 60).toFixed(2), jumped: Math.round(Math.abs(r.x - x0)), matched: matched || !!r.matched };
    __key('ShiftLeft', false); __step(30); if (__dead()) { __click(240, 200); for (let i = 0; i < 240 && g.state !== 'play'; i++) __step(1); }
  }
  return out;
});
check("missed window (off / pressed late): a 0.42 s tell, then he's through Kit and Kit dies when the 0.5 s window closes", ['off', 'late'].every((m) => !miss[m].matched && miss[m].tellSecs >= 0.37 && miss[m].tellSecs <= 0.47 && miss[m].diedAfter >= 0.45 && miss[m].diedAfter <= 0.56 && miss[m].jumped > 50), miss);
check('a slow reaction (Shift 0.4 s after the tell starts) still makes the first window', miss.slow.matched, miss.slow);
// Justin, Dec 5: "the ronin should never use his sandy when the user is in sandy ... the user needs to sandy then unsandy
// then sandy in the span of 0.x seconds". His tell is due, but Kit is holding his own slow time: he waits, and flashes
// blue only RONIN.SANDE_CLEAR s after Kit lets go.
const held = await ev(() => {
  const { r, g } = __setup(140, null, 330, null, { sande: 0, actT: 0, invuln: 99 });
  __key('ShiftLeft', true); let during = 0, slowOn = 0;
  for (let f = 0; f < 50; f++) { g.player.invuln = 99; __step(1); if (r.state === 'sandeTell') during++; if (g.slow.on) slowOn++; }
  __key('ShiftLeft', false); let after = -1;
  for (let f = 0; f < 120 && after < 0; f++) { g.player.invuln = 99; __step(1); if (r.state === 'sandeTell') after = f; }
  for (let i = 0; i < 90; i++) { g.player.invuln = 99; __step(1); }
  r.state = 'hunt'; r.t = 0; r.sandeT = 99; r.actT = 99; r.matched = false; g.player.invuln = 0;
  return { slowOnFrames: slowOn, tellsWhileHeld: during, tellAfterRelease: +(after / 60).toFixed(2) };
});
check(`his blue flash never starts while Kit is in slow time; it waits ${RON.SANDE_CLEAR} s after Kit leaves it`, held.slowOnFrames >= 40 && held.tellsWhileHeld === 0 && held.tellAfterRelease >= RON.SANDE_CLEAR - 0.05 && held.tellAfterRelease <= RON.SANDE_CLEAR + 0.5, held); // + the world easing back to full speed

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
  __step(20); const shoved = Math.round(Math.abs(p.x - pxHit)), slowAfter = g.slow.on, lock = g.slow.lock, alive = !__dead();
  // Kit stands idle next to him after this, so he cuts Kit down (since Dec 5 he can't flash blue in the beat after Kit's
  // slow ends, so he lunges); keep Kit safe so the next check starts alive
  __key('ShiftLeft', false); for (let i = 0; i < 40; i++) { p.invuln = 99; __step(1); } p.invuln = 0;
  return { matched, walk, k, c1, dazed, hits1, knock, c2, hits2, st2, shoved, slowAfter, lock, end: r.state, alive };
});
check('matched: he walks at Kit at a brisk pace (his run x 0.4) while the world crawls', rd.matched && rd.k <= 0.2 && rd.walk >= RON.WALK * 0.7 && rd.walk <= RON.WALK * 1.15, rd);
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
  // 20 frames, not 60: since he is as fast as Kit (SLOWER 1.0) a Kit standing idle next to him in normal time is lunged
  // within the second (his normal-time lunge kills, check 4), which isn't what this check is about
  __key('ShiftLeft', false); __step(20);
  return { c1, c2, hits: r.hits, frac: +(1 - r.hits / __R.HITS).toFixed(3), state: r.state, alive: !__dead() };
});
check('5 rounds: after the 5th hit he is one hit from done (bar at 1/6) and the fight goes on', r5.hits === 5 && Math.abs(r5.frac - 1 / 6) < 0.01 && r5.alive && r5.state !== 'parting', r5);

// 9. the finale window is tighter: his tell is 0.317 s and the window 0.37 s; Shift at 0.5 s misses (Kit dies) and the
//    retry restarts the whole fight at full health (Justin, Dec 4 evening: "it should reset his hp all the time")
const fw = await ev(() => {
  const { r } = __setup(140, null, 330, null, { sande: 0, actT: 0 });
  let tell = 0; for (let i = 0; i < 120 && r.state !== 'sandeTell'; i++) __step(1);
  let dead = -1;
  for (let f = 0; f < 60; f++) { if (f === 30) __key('ShiftLeft', true); __step(1); if (r.state === 'sandeTell') tell++; if (__dead()) { dead = f; break; } }
  const out = { tellSecs: +(tell / 60).toFixed(2), diedAt: +(dead / 60).toFixed(2), matched: !!r.matched };
  __restart(); const g = __game; out.hitsAfter = g.ronin.hits; out.checkpoint = g.ronin.checkpoint; out.state = g.state;
  return out;
});
check('finale: a tighter window (0.317 s tell, 0.37 s window); Shift at 0.5 s is too late and Kit dies', !fw.matched && fw.tellSecs >= 0.29 && fw.tellSecs <= 0.35 && fw.diedAt >= 0.34 && fw.diedAt <= 0.42, fw);
check('a death in the finale restarts the whole fight with his health full (no finale checkpoint)', fw.state === 'play' && fw.hitsAfter === 0 && !fw.checkpoint, fw);

// 10. the finale (Dec 4 pm): the round's daze, then Kit's swing freezes time and the screen goes black and white
//     except him; he walks in front of Kit, holds, walks round behind him, twirls, winds up slowly; then PRESS SHIFT
const fz = await ev(() => {
  const { p, r, g } = __setup(140, null, 330, null, { sande: 0, actT: 0 }); r.hits = 5;
  const matched = __answer(6);
  for (let i = 0; i < 40 && r.state !== 'sandeWalk'; i++) __step(1);
  const c1 = __chaseCut(); __step(3); const dazed = r.state === 'daze';
  const c2 = __chaseCut(); __step(1);
  return { matched, c1, dazed, c2, frozeOn: r.state, mono: !p.slowmo };
});
check("finale: Kit's first cut dazes him; the next swing freezes time", fz.matched && fz.c1.to === 'daze' && fz.dazed && fz.frozeOn === 'finWalk', fz);
const colourMid = await colourFrac();
await shot('ronin-finale-freeze');
const cine = await ev(() => {
  const g = __game, p = g.player, r = g.ronin, kf = r.fin.kitFace;
  const kit0 = { x: p.x, y: p.y }, w0 = g.wtime, m0 = g.slow.meter;
  let front = false, maxGhosts = 0, flips = 0, lastF = r.facing, f = 0; const seen = [];
  for (; f < 60 * 9 && r.state !== 'finQte'; f++) {
    __step(1); if (seen[seen.length - 1] !== r.state) seen.push(r.state);
    if (r.state === 'finWalk' && Math.sign(r.x - p.x) === kf && Math.abs(r.x - p.x) >= 10) front = true;
    if (r.state === 'finTwirl' && r.facing !== lastF) flips++; lastF = r.facing;
    maxGhosts = Math.max(maxGhosts, r.ghosts.length);
  }
  const behind = Math.sign(r.x - p.x) === -kf && Math.abs(r.x - p.x) <= 20;
  const kitHeld = Math.abs(p.x - kit0.x) < 0.01 && Math.abs(p.y - kit0.y) < 0.01, worldHeld = g.wtime === w0, meterHeld = g.slow.meter === m0;
  return { secsToPrompt: +(f / 60).toFixed(2), seen, front, behind, flips, maxGhosts, kitHeld, worldHeld, meterHeld };
});
check('the freeze: Kit, the world and the meter hold still, and the screen goes black and white except him', cine.kitHeld && cine.worldHeld && cine.meterHeld && colourMid <= Math.max(0.02, colourBase * 0.25), { ...cine, colourBase, colourMid });
check('he walks in front of Kit, then round behind him with his trail, twirls, and winds up slowly (about 6 s to the prompt)', cine.front && cine.behind && cine.flips >= 4 && cine.maxGhosts >= 12 && cine.seen.join() === 'finWalk,finTwirl,finRaise,finQte' && cine.secsToPrompt >= 5.6 && cine.secsToPrompt <= 6.6, cine);
await shot('ronin-finale-qte');

// 11. PRESS SHIFT lasts 1.5 s; missing it kills Kit and the retry is the whole fight again, his health full
const qt = await ev(() => {
  const g = __game, r = g.ronin; let n = 0; for (let i = 0; i < 400 && r.state === 'finQte'; i++) { __step(1); n++; }
  const out = { qteSecs: +(n / 60).toFixed(2), dead: __dead() };
  __restart(); out.state = r === g.ronin ? 'same' : g.ronin.state; out.hits = g.ronin.hits;
  let f = 0; for (; f < 120 && g.ronin.state !== 'finWalk'; f++) __step(1); out.cineAfter = +(f / 60).toFixed(2); out.frozen = g.ronin.state;
  return out;
});
check('PRESS SHIFT lasts about 1.5 s; ignoring it gets Kit cut', qt.qteSecs >= 1.4 && qt.qteSecs <= 1.6 && qt.dead, qt);
check('the retry is the whole fight again at full health, not the cinematic', qt.state !== 'finRetry' && qt.state !== 'same' && qt.hits === 0 && qt.frozen !== 'finWalk', qt);

// helper: win rounds to the finale's freeze (a retry now starts the fight over), play the cinematic to the prompt,
// press Shift, then mash at `rate` clicks a second
await ev(() => {
  window.__toFinale = () => {
    const { r } = __setup(140, null, 330, null, { sande: 0, actT: 0 }); r.hits = 5;
    __answer(6); for (let i = 0; i < 40 && r.state !== 'sandeWalk'; i++) __step(1);
    __chaseCut(); __step(3); __chaseCut(); __step(1);
    return r.state;
  };
  window.__mash = (every) => {
    if (!String(__game.ronin.state).startsWith('fin')) __toFinale();
    const g = __game, p = g.player, r = g.ronin;
    for (let i = 0; i < 60 * 9 && r.state !== 'finQte'; i++) __step(1);
    __key('ShiftLeft', false); __step(10); __key('ShiftLeft', true); __step(1);
    const locked = r.state === 'finLock', faces = Math.sign(r.x - p.x) === p.facing;
    for (let i = 0; i < 60 && r.state === 'finLock'; i++) __step(1);
    let f = 0, lo = 1, hi = 0, dipAfterPeak = false; const m0 = g.slow.meter; let meterHeld = true;
    for (; f < 60 * 7 && r.state === 'finMash'; f++) {
      if (f % every === 0) __click(r.x, r.y - 14);
      __step(1); if (r.state !== 'finMash') break;
      lo = Math.min(lo, r.mash); hi = Math.max(hi, r.mash); if (hi > 0.75 && r.mash < hi - 0.15) dipAfterPeak = true;
      if (g.slow.meter !== m0) meterHeld = false;
    }
    __key('ShiftLeft', false);
    return { locked, faces, mashSecs: +(f / 60).toFixed(2), lo: +lo.toFixed(2), hi: +hi.toFixed(2), dipAfterPeak, meterHeld, after: r.state, dead: __dead() };
  };
});
const slow = await ev(() => { const out = __mash(12); __restart(); out.retry = __game.ronin.state; out.hits = __game.ronin.hits; return out; }); // 5 clicks/s
check('the mash is hard: 5 clicks a second loses it (Kit is cut) and the retry is the whole fight at full health', slow.locked && slow.dead && slow.mashSecs < 5.5 && slow.retry !== 'finRetry' && slow.hits === 0, slow);
const ms = await ev(() => __mash(8)); // 7.5 clicks/s
check('Shift locks the blades: Kit turns into his cut', ms.locked && ms.faces, ms);
check('7.5 clicks a second holds him for the full 5.5 s; the bar swings back and forth; the meter holds still', ms.after === 'parting' && !ms.dead && ms.mashSecs >= 5.4 && ms.mashSecs <= 5.6 && ms.dipAfterPeak && ms.hi - ms.lo >= 0.3 && ms.meterHeld, ms);
const end = await ev(() => {
  const g = __game, r = g.ronin;
  let line = null, gone = -1; for (let i = 0; i < 60 * 8; i++) { __step(1); if (r.line && !line) line = r.line.s; if (r.gone) { gone = i; break; } }
  for (let i = 0; i < 180 && g.state !== 'end'; i++) __step(1);
  return { line, gone, end: g.state, hits: r.hits };
});
check('then both are thrown apart, he says his line, leaves, and the game ends', end.line === 'WE CAN CONTINUE THIS ANOTHER TIME..' && end.gone > 0 && end.end === 'end', end);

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
