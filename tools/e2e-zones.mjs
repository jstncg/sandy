// Zone checks (docs/ZONES-SPEC.md section 2): floor/zone start, identical zone restart, gates, next rects, rewind
// time, meter rules, the fairness rule, floor results, settings. Reads explicit state (window.__game.floor / .zone).
// Step-driven (?test), real DOM key and mouse events. Usage: PW=... node tools/e2e-zones.mjs <outDir>
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/zones'); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0;
let checks = 0; // vacuous-truth guard: a run that checks less than MIN_CHECKS things is a failure, not a green
const MIN_CHECKS = 21;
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
  window.__tap = (code) => { __key(code, true); __step(1); __key(code, false); __step(1); };
  window.__zoneEnemies = () => __game.enemies.filter((e) => e.zone === __game.zone.id);
  window.__gateTiles = () => { const g = __game.zone.def.gate, r = __game.room, v = []; for (let ty = g.ty; ty < g.ty + g.th; ty++) for (let tx = g.tx; tx < g.tx + g.tw; tx++) v.push(r.tiles[ty * r.tw + tx]); return v; };
  // stand Kit just left of an enemy (grace keeps it from noticing) and slash it
  window.__slashKill = (e) => { const p = __game.player; p.x = e.x - 14; p.y = e.y; p.vx = 0; p.vy = 0; p.graceT = 1; __step(1); p.slashCD = 0; p.slash = null; __click(0, e.x + 10, e.y - 8); __step(14); return e.dead; };
};
async function open(q) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?play&test&testfloors' + (q ? '&' + q : ''));
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room && window.__game.zone);
  await page.evaluate(HELPERS);
  return { page, errors, ev: (fn, a) => page.evaluate(fn, a) };
}

{ // 1. default start, restart, gate, meter, next rect
  const { page, errors, ev } = await open();
  const r0 = await ev(() => {
    __step(2); const g = __game, p = g.player, z = g.zone.def;
    return { floor: g.floor.n, zone: g.zone.id, room: g.roomId, at: [p.x, p.y], entry: [z.entry.x, z.entry.y], n: __zoneEnemies().length, gate: __gateTiles(), grace: +p.graceT.toFixed(2) };
  });
  check('?play starts floor 1 zone 1-1 with Kit at the entry and its enemies', r0.floor === 1 && r0.zone === '1-1' && r0.at[0] === r0.entry[0] && r0.at[1] === r0.entry[1] && r0.n === 2, r0);
  check('gate tiles are SOLID while the zone has enemies', r0.gate.length > 0 && r0.gate.every((t) => t === 1), r0.gate.slice(0, 4));
  check('safe entry: graceT about 1 s', r0.grace > 0.9 && r0.grace <= 1, r0.grace);
  await page.screenshot({ path: path.join(out, '1-gate-closed.png') });

  // death -> rewind -> control, then everything is back where the defs say
  const r1 = await ev(() => {
    const g = __game, p = g.player, z = g.zone.def;
    __step(70); // grace over
    const [a] = __zoneEnemies(); a.x += 30; // move things so a reset must put them back
    p.x = a.x - 20; p.y = a.y; let steps = 0;
    for (let i = 0; i < 300 && g.state !== 'dead'; i++) __step(1);
    const died = g.state === 'dead', gore = !!g.kitDeath && g.kitDeath.cause, noMark = !g.deathMark;
    __step(29); // the body comes apart; the centred prompt is up by now
    const prompt = g.state === 'dead' && g.deadT > 0.45;
    while (g.state !== 'play' && steps < 200) { __step(1); steps++; }
    const es = __zoneEnemies();
    return {
      died, steps, ms: Math.round(steps * 1000 / 60), caught: p.caught, at: [p.x, p.y], entry: [z.entry.x, z.entry.y],
      enemies: es.map((e) => [e.x, e.y, e.dead]), defs: z.enemies.map((d) => [d.x, d.y]), deaths: g.floor.deaths, bullets: g.bullets.length,
      meter: g.slow.meter, grace: +p.graceT.toFixed(2), gore, noMark, prompt,
    };
  });
  await page.screenshot({ path: path.join(out, '1b-death-cause.png') });
  check('a thug cuts Kit in two (slice gore), no death label or marker, then the centred restart prompt', r1.gore === 'slice' && r1.noMark && r1.prompt, r1);
  check('a thug kills Kit and the zone rewinds', r1.died && r1.deaths === 1, r1);
  check('restart (auto in test mode) rewinds the tape to control within 1.5 s', r1.died && r1.ms < 1500 && !r1.caught, { ms: r1.ms });
  check('restart puts Kit at the entry and respawns the zone enemies at their def positions', r1.at[0] === r1.entry[0] && r1.at[1] === r1.entry[1]
    && r1.enemies.length === r1.defs.length && r1.enemies.every((e, i) => e[0] === r1.defs[i][0] && e[1] === r1.defs[i][1] && !e[2]) && r1.bullets === 0 && r1.meter === 1 && r1.grace > 0.9, r1);
  // Justin, Dec 4: a death resets the section so it looks like nobody has died yet, even after the zone's CLEAR
  const rg = await ev(() => {
    const g = __game, B = __blood; __step(70);
    const base = B.stains.size;
    for (const e of __zoneEnemies()) __slashKill(e);
    for (let i = 0; i < 60; i++) __step(1); // the blood lands, the bodies settle
    const after = { stains: B.stains.size, dead: __zoneEnemies().filter((e) => e.dead).length, cleared: g.zone.cleared };
    for (const q of g.particles) q.fromTry = true;
    __killKit({ type: 'caught', by: { kind: 'thug', x: g.player.x + 10, y: g.player.y } });
    let n = 0; while (g.state !== 'play' && n < 400) { __step(1); n++; }
    const es = __zoneEnemies();
    return { base, after, stains: B.stains.size, drops: B.drops.length, pending: B.attempt.size, dead: es.filter((e) => e.dead || e.ko).length, n: es.length, kitDeath: !!g.kitDeath, particles: g.particles.filter((q) => q.fromTry).length, mark: !!g.deathMark, state: g.state };
  });
  check('a death wipes every stain (earlier zones too), droplet, body and Kit’s pieces, even after CLEAR', rg.after.stains > rg.base && rg.after.dead >= 1 && rg.stains === 0 && rg.drops === 0 && rg.pending === 0 && rg.dead === 0 && !rg.kitDeath && rg.particles === 0 && !rg.mark && rg.state === 'play', rg);

  // meter: +0.2 per kill, 0.05 per activation, engages the frame Shift goes down
  const r2 = await ev(() => {
    const g = __game, sl = g.slow, [a, b] = __zoneEnemies();
    sl.meter = 0.3; sl.idle = 0;
    const killed = __slashKill(a);
    const afterKill = sl.meter;
    sl.meter = 0.5; sl.idle = 0; __key('ShiftLeft', true); __step(1);
    const afterAct = sl.meter, on = sl.on, k = sl.k;
    __key('ShiftLeft', false); __step(2);
    const gateBefore = __gateTiles();
    const killedB = __slashKill(b); __step(2);
    return { killed, afterKill: +afterKill.toFixed(3), afterAct: +afterAct.toFixed(4), on, k: +k.toFixed(2), gateBefore, killedB, gateAfter: __gateTiles(), cleared: g.zone.cleared, pop: g.clearPop > 0 };
  });
  check('a kill gives the Sandevistan nothing back (Justin, Dec 3)', r2.killed && r2.afterKill >= 0.29 && r2.afterKill <= 0.31, r2);
  check('slow engages the frame Shift goes down and costs 0.05', r2.on && r2.k <= 0.21 && r2.afterAct > 0.5 - 0.05 - 0.005 && r2.afterAct < 0.5 - 0.05 + 0.0001, r2);
  check('gate SOLID before clear, EMPTY after, with the CLEAR pop', r2.gateBefore.every((t) => t === 1) && r2.killedB && r2.gateAfter.every((t) => t === 0) && r2.cleared && r2.pop, r2);
  await page.evaluate(() => { const p = __game.player; p.x = 470; p.y = 328; __step(20); });
  await page.screenshot({ path: path.join(out, '2-gate-open.png') });

  const r3 = await ev(() => {
    const g = __game, p = g.player; const n = g.zone.def.next;
    p.x = (n.x0 + n.x1) / 2; p.y = n.y1; __step(2);
    return { zone: g.zone.id, room: g.roomId, state: g.state, bodies: g.enemies.filter((e) => e.zone === '1-1' && e.dead).length, gate: __gateTiles() };
  });
  check('the next rect advances to zone 1-2 in the same room (no fade), bodies stay', r3.zone === '1-2' && r3.room === 'm1' && r3.state === 'play' && r3.bodies === 2 && r3.gate.every((t) => t === 1), r3);

  // fairness: a gunman's bullets in flight vanish when he dies; a thrown item's don't matter
  const r4 = await ev(() => {
    const g = __game, gun = __zoneEnemies().find((e) => e.kind === 'gunman');
    g.bullets.push({ x: 600, y: 300, vx: -1, vy: 0, owner: 'enemy', from: gun, t: 0, kind: 'bullet', px: 600, py: 300 });
    const before = g.bullets.length; const killed = __slashKill(gun);
    return { before, killed, after: g.bullets.filter((b) => b.from === gun).length };
  });
  check('a dead gunman\'s bullets vanish (fairness)', r4.before === 1 && r4.killed && r4.after === 0, r4);

  // settings on the pause screen
  const r5 = await ev(() => {
    const g = __game, s0 = { ...g.settings };
    __tap('Escape'); const paused = g.paused; __tap('Digit1'); __tap('Digit2');
    let saved = null; try { saved = JSON.parse(localStorage.getItem('small-change-settings')); } catch (e) { saved = 'err'; }
    __tap('Digit1'); __tap('Digit2'); __tap('Escape');
    return { paused, s0, saved, back: { ...g.settings }, unpaused: !g.paused };
  });
  check('pause: 1 toggles shake, saved to localStorage; hit pause is always on (2 does nothing, Dec 4)', r5.paused && r5.saved && r5.saved.shake === !r5.s0.shake && r5.saved.hitpause === r5.s0.hitpause && r5.back.shake === r5.s0.shake && r5.unpaused, r5);
  check('no page errors (floor 1)', !errors.length, errors.slice(0, 3));
  await page.close();
}
{ // 2. ?zone= start, floor end -> results -> next floor in another room
  const { page, errors, ev } = await open('floor=1&zone=1-3');
  const r = await ev(() => {
    const g = __game; __step(2);
    const start = { floor: g.floor.n, zone: g.zone.id };
    for (const e of __zoneEnemies()) __slashKill(e);
    __step(2); const cleared = g.zone.cleared;
    const n = g.zone.def.next, p = g.player; p.x = (n.x0 + n.x1) / 2; p.y = n.y1; __step(2);
    const res = g.state, results = g.results && { ...g.results };
    return { start, cleared, res, results };
  });
  await page.screenshot({ path: path.join(out, '2a-results.png') });
  // replay (rec 28): R on the results card plays the clearing try back; no impact frames (Justin, Dec 3)
  const rp = await ev(() => {
    const g = __game, before = { room: g.roomId, x: g.player.x, n: g.enemies.length };
    __tap('KeyR'); const st = g.state, frames = g.replay ? g.replay.segs.reduce((a, s) => a + s.frames.length, 0) : 0;
    let i = 0, held = false, maxFlash = 0; while (g.replay && !(g.replay.cuts >= 1) && i++ < 4000) { __step(1); held = held || g.replay.hold > 0; maxFlash = Math.max(maxFlash, g.hitFlash); }
    const fi0 = g.replay && g.replay.fi; __step(12); const moved = g.replay ? g.replay.fi !== fi0 || g.replay.si > 0 : true;
    held = held || (g.replay && g.replay.hold > 0);
    const heard = g.replay && g.replay.heard ? [...new Set(g.replay.heard)] : [];
    return { st, frames, cuts: g.replay && g.replay.cuts, held, flash: +maxFlash.toFixed(2), moved, before, heard };
  });
  await page.screenshot({ path: path.join(out, '2b-replay-kill.png') });
  const rp2 = await ev((before) => {
    const g = __game; while (g.replay && g.replay.t < 1.05) __step(1); // the first beat ignores input
    __tap('KeyX'); __step(2); const closing = g.state === 'replay' && g.replay.offT != null; __step(40);
    return { closing, st: g.state, back: g.roomId === before.room && g.player.x === before.x && g.enemies.length === before.n, ghost: !!__blood.ghost };
  }, rp.before);
  check('R on the results card plays the replay straight through a kill (no impact frame, no freeze)', rp.st === 'replay' && rp.frames > 10 && rp.cuts >= 1 && rp.flash < 0.5 && !rp.held && rp.moved, rp);
  check('the replay plays the real try\'s recorded sounds (the slash and the kill)', rp.heard.includes('slash') && rp.heard.includes('kill'), rp.heard);
  check('a key after the first beat switches the replay off (TV close) and goes back to the untouched results card', rp2.closing && rp2.st === 'results' && rp2.back && !rp2.ghost, rp2);
  const rp3 = await ev(() => { // an early key (still slashing from the fight) does not skip it
    const g = __game; __tap('KeyR'); __step(3); __tap('KeyX'); g.player && __step(10); const st = g.state, loops0 = g.replay && g.replay.loops;
    while (g.replay && g.replay.t < 1.05) __step(1); __tap('KeyX'); __step(50);
    return { early: st, after: g.state, revealed: g.revealT === 0 };
  });
  check('an early key does not skip the replay; it waits for the first beat', rp3.early === 'replay' && rp3.after === 'results', rp3);
  const rp4 = await ev(() => { // J / L: 1x 2x 4x and rewind, never a skip
    const g = __game; __tap('KeyR'); __step(40); const R = g.replay, sp0 = R.sp;
    const T = R.segs.reduce((a, sg) => a + sg.frames.length, 0), pos = () => R.loops * T + R.segs.slice(0, R.si).reduce((a, sg) => a + sg.frames.length, 0) + R.fi;
    __tap('KeyL'); __tap('KeyL'); const fast = R.sp; const p1 = pos(); __step(10); const adv4 = pos() - p1;
    __tap('KeyJ'); __tap('KeyJ'); __tap('KeyJ'); __tap('KeyJ'); __step(1); const p2 = pos(); __step(4); const back = pos() - p2;
    const still = g.state === 'replay';
    while (g.replay && g.replay.t < 1.05) __step(1); __tap('KeyX'); __step(50);
    return { sp0, fast, adv4, back, still, after: g.state };
  });
  check('replays start at 1x (Justin, Dec 4); J / L change the speed (4x forward, rewind) without skipping it', rp4.sp0 === 2 && rp4.fast === 4 && rp4.adv4 >= 30 && rp4.back < 0 && rp4.still && rp4.after === 'results', rp4);
  const r2 = await ev(() => {
    const g = __game;
    __tap('Space'); __step(2);
    return { state: g.state, floor: g.floor.n, zone: g.zone.id, room: g.roomId, at: [g.player.x, g.player.y], card: g.titleCard && g.titleCard.s };
  });
  r.after = r2;
  check('?floor=1&zone=1-3 starts at zone 1-3', r.start.floor === 1 && r.start.zone === '1-3', r.start);
  check('two quick kills chain a 2X combo (100 + 200, +100 for each man who never saw Kit), the card shows score, best combo and a rank', r.results && [300, 400, 500].includes(r.results.score) && r.results.combo === 2 && ['S', 'A', 'B', 'C'].includes(r.results.rank), r.results);
  check('last zone cleared -> floor results card with time and deaths', r.cleared && r.res === 'results' && r.results && r.results.time > 0 && r.results.deaths === 0, r.results);
  check('SPACE on the results card starts floor 2 in its own room with a title card', r.after.state === 'play' && r.after.floor === 2 && r.after.zone === '2-1' && r.after.room === 'm2' && !!r.after.card, r.after);
  await page.screenshot({ path: path.join(out, '3-floor2.png') });
  check('no page errors (floor end)', !errors.length, errors.slice(0, 3));
  await page.close();
}
{ // 3. free roam with ?room= has no zones
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?play&test&room=m1');
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  const r = await page.evaluate(() => { __step(5); return { floor: __game.floor, zone: __game.zone, enemies: __game.enemies.length }; });
  check('?room= keeps the old free roam (no floor, no zone, room enemies spawn)', r.floor === null && r.zone === null && r.enemies > 0, r);
  check('no page errors (free roam)', !errors.length, errors.slice(0, 3));
  await page.close();
}
await browser.close(); server.close();
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  vacuous run: only ${checks} of ${MIN_CHECKS} checks ran`); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
