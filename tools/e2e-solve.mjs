// Solvability bots: scripted, step-exact runs of the zones that fresh players found unfair, proving the intended answer
// works with human timing (no frame-perfect input). Cheaper and more reliable than a cold player at 10 fps.
// Usage: PW=... node tools/e2e-solve.mjs <outDir>
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/solve'); fs.mkdirSync(out, { recursive: true });
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0; const MIN_CHECKS = 50; // every stage's bots (Dec 4 merge: 50)
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const HELPERS = () => {
  window.__key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  window.__aim = (wx, wy) => { const c = document.getElementById('game'), r = c.getBoundingClientRect(), g = __game; c.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + (wx - g.cam.x) / 480 * r.width, clientY: r.top + (wy - g.cam.y) / 270 * r.height, bubbles: true })); };
  window.__click = (wx, wy) => { __aim(wx, wy); const c = document.getElementById('game'), r = c.getBoundingClientRect(), g = __game, o = { clientX: r.left + (wx - g.cam.x) / 480 * r.width, clientY: r.top + (wy - g.cam.y) / 270 * r.height, button: 0, bubbles: true }; c.dispatchEvent(new MouseEvent('mousedown', o)); window.dispatchEvent(new MouseEvent('mouseup', o)); };
};
async function open(zone) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}?play&test&zone=${zone}`);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.zone);
  await page.evaluate(HELPERS);
  return { page, errors, ev: (fn, a) => page.evaluate(fn, a) };
}
// Dec 4 pm: stage 2 rebuilt (s5-s7, 150 tiles wide, gunmen back). Its bots below: the back door, a shot slashed back
// into the gunman on the cutting gantry (the shot-deflection bot), a corridor run, the live arcs, the switch and the
// electric wall, the laser on the slab's end, and the running jump onto the skybridge. Floor 3's bots (3-x) and 2-5
// are off: those zones were replaced by Justin's layouts. Each stage rebuild adds bots for its own new zones.
const clearBut = (keep) => { for (const q of __game.enemies) if (!keep.includes(q) && q.kind !== 'turret') { q.dead = true; q.x = -999; } };
{ // 2-1: walk up to the back door from the alley and slash it open into the man standing behind it
  const { page, ev } = await open('2-1');
  const r = await ev(() => {
    const g = __game, p = g.player, t = g.enemies.filter((e) => e.zone === '2-1').sort((a, b) => a.x - b.x)[0]; let f = 0;
    __key('KeyD', true); while (f++ < 300 && p.x < 116 && !p.caught) __step(1); __key('KeyD', false);
    __click(p.x + 30, p.y - 12); __step(40);
    return { frames: f, px: Math.round(p.x), manX: t.x, dead: t.dead, alive: !p.caught, deaths: g.floor.deaths };
  });
  check('2-1: slashing the back door open kills the man right behind it', r.dead && r.alive && r.deaths === 0, r);
  await page.close();
}
{ // 2-1: the shot-deflection bot. Kit stands in the workshop where the gunman on the cutting gantry sees him; time slows
  // as his first shot closes in and a slash toward him sends it back into him
  const { page, ev } = await open('2-1');
  const r = await ev((a) => {
    const g = __game, p = g.player, gun = g.enemies.find((e) => e.kind === 'gunman' && e.y === 224); let f = 0, deflected = false;
    eval(a)([gun]); p.x = 724; p.y = 256; p.facing = 1; __step(2);
    for (; f < 600 && !p.caught && !gun.dead; f++) {
      const b = g.bullets.find((q) => q.owner === 'enemy');
      if (b && !deflected && Math.hypot(b.x - p.x, b.y - (p.y - 8)) < 40) { __key('ShiftLeft', true); __step(1); __click(gun.x, gun.y - 14); deflected = true; for (let k = 0; k < 60 && !gun.dead; k++) __step(1); __key('ShiftLeft', false); }
      __step(1);
    }
    return { secs: +(f / 60).toFixed(2), deflected, shooterDead: gun.dead, alive: !p.caught, deaths: g.floor.deaths };
  }, clearBut.toString());
  check('2-1: slow time and slash toward the gantry gunman as his shot arrives: it goes back and kills him', r.deflected && r.shooterDead && r.alive, r);
  await page.close();
}
{ // 2-1: corridors. A ground-floor man in pocket c (linked to e upstairs) who is fighting Kit up there ducks into the
  // corridor and comes out on Kit's storey
  const { page, ev } = await open('2-1');
  const r = await ev((a) => {
    const g = __game, p = g.player, e = g.enemies.find((q) => q.zone === '2-1' && q.y === 256 && q.x > 1100 && q.x < 1140); // T(1120), by the corridor
    eval(a)([e]); p.x = 760; p.y = 128; __step(2); p.invuln = 99;
    e.state = 'fight'; e.act = 'chase'; e.hunt = true; let f = 0, went = false;
    for (; f < 420 && !(e.y < 140 && e.y > 100); f++) { if (e.inCorr) went = true; __step(1); }
    return { secs: +(f / 60).toFixed(2), went, y: Math.round(e.y), x: Math.round(e.x) };
  }, clearBut.toString());
  check('2-1: an alerted ground-floor man takes a corridor up to Kit\'s storey within 7 s', r.went && r.y === 128, r);
  await page.close();
}
{ // 2-1: pockets keep an alarm local (Dec 4 slow-time pass): the hunting man in pocket b (ground floor, linked to
  // nothing) stays on his floor instead of coming up to Kit
  const { page, ev } = await open('2-1');
  const r = await ev((a) => {
    const g = __game, p = g.player, e = g.enemies.find((q) => q.zone === '2-1' && q.pocket === 'b');
    eval(a)([e]); p.x = 760; p.y = 128; __step(2); p.invuln = 99;
    e.state = 'fight'; e.act = 'chase'; e.hunt = true; let f = 0, minY = e.y;
    for (; f < 420; f++) { minY = Math.min(minY, e.y); __step(1); }
    return { pocket: e.pocket, y0: 256, minY: Math.round(minY), x: Math.round(e.x), inCorr: !!e.inCorr };
  }, clearBut.toString());
  check('2-1: a hunting man whose pocket links nowhere stays on his own floor for 7 s', r.pocket === 'b' && r.minY > 200, r);
  await page.close();
}
{ // 2-1: the gate. With every man in 2-1 down, the east door on the upper floor opens and Kit walks out into 2-2
  const { page, ev } = await open('2-1');
  const r = await ev(() => {
    const g = __game, p = g.player;
    const last = g.enemies.filter((q) => q.zone === '2-1').sort((a, b) => a.x - b.x)[0]; // keep the westmost man alive, far from Kit
    for (const q of g.enemies) if (q.zone === '2-1' && q !== last) { q.dead = true; q.x = -999; }
    p.x = 1100; p.y = 128; __step(2); __key('KeyD', true); let f = 0; while (f++ < 90 && g.zone.id === '2-1') __step(1); const shut = g.zone.id === '2-1';
    for (const q of g.enemies) if (q.zone === '2-1') { q.dead = true; q.x = -999; }
    f = 0; while (f++ < 240 && g.zone.id === '2-1' && !p.caught) __step(1); __key('KeyD', false);
    return { shut, zone: g.zone.id, alive: !p.caught, frames: f };
  });
  check('2-1: the east gate holds while men stand, then opens and leads into 2-2 once they are down', r.shut && r.zone === '2-2' && r.alive, r);
  await page.close();
}
{ // 2-2: the live arcs under the deck: a roll gets through, walking in kills
  for (const roll of [true, false]) {
    const { page, ev } = await open('2-2');
    const r = await ev(([a, roll]) => {
      const g = __game, p = g.player; eval(a)([]); p.x = 296; p.y = 288; __step(2);
      __key('KeyD', true); if (roll) { __step(4); __key('KeyS', true); __step(1); __key('KeyS', false); }
      let f = 0; while (f++ < 60 && !p.caught && p.x < 340) __step(1); __key('KeyD', false); __step(10);
      return { roll, x: Math.round(p.x), caught: !!p.caught, deaths: g.floor.deaths };
    }, [clearBut.toString(), roll]);
    if (roll) check('2-2: a roll carries Kit through the live arcs under the deck', !r.caught && r.deaths === 0 && r.x >= 330, r);
    else check('2-2 control: walking into the live arcs kills Kit', r.caught || r.deaths > 0, r);
    await page.close();
  }
}
{ // 2-2 (S6, Dec 4 pm): Justin removed the big electric wall and its lever ("way too hard"). With the men down, Kit walks
  // straight out east along the plant floor into 2-3
  const { page, ev } = await open('2-2');
  const r = await ev((a) => {
    const g = __game, p = g.player;
    eval(a)([]); p.x = 990; p.y = 288; p.graceT = 0; p.idleGrace = 0; __step(2);
    const walls = g.room.hazards.filter((z) => z.fence).length, levers = g.props.list.filter((q) => q.kind === 'breaker').length;
    __key('KeyD', true); let f = 0; while (f++ < 300 && g.zone && g.zone.id === '2-2' && !p.caught) __step(1); __key('KeyD', false);
    return { walls, levers, zone: g.zone && g.zone.id, alive: !p.caught, deaths: g.floor.deaths, frames: f };
  }, clearBut.toString());
  check('2-2 (S6): no electric wall and no lever; the east floor leads straight out to 2-3', r.walls === 0 && r.levers === 0 && r.zone === '2-3' && r.deaths === 0, r);
  await page.close();
}
// 2-3 (S8, Dec 4 slow-time pass): the wall laser at the west end and the ceiling laser over the middle both cover the
// middle floor; the ceiling one fires 0.15 s later, so their shots land about 0.1 s apart. Slash cooldown is 0.32 s of
// real time: at normal speed Kit can send back one shot and the other kills him; in slow time he sends both home.
for (const slow of [true, false]) {
  const { page, ev } = await open('2-3');
  const r = await ev((slow) => {
    const g = __game, p = g.player, L = g.enemies.filter((e) => e.zone === '2-3' && e.kind === 'turret');
    for (const q of g.enemies) if (!L.includes(q)) { q.dead = true; q.x = -999; }
    p.x = 540; p.y = 224; p.vx = 0; p.vy = 0; p.graceT = 0; p.idleGrace = 0; __step(2);
    const done = new Set(); let f = 0;
    for (; f < 300 && !p.caught && !L.every((q) => q.dead); f++) {
      p.x = 540; p.vx = 0;
      const b = g.bullets.filter((q) => q.owner === 'enemy' && !done.has(q) && Math.hypot(q.x - p.x, q.y - (p.y - 8)) < 34)[0];
      if (b) { if (slow) __key('ShiftLeft', true); if (p.slashCD <= 0 && !p.slash) { __click(b.from.x, b.from.y); done.add(b); } }
      __step(1);
    }
    __key('ShiftLeft', false);
    return { sent: done.size, dead: L.filter((q) => q.dead).length, alive: !p.caught, deaths: g.floor.deaths, frames: f };
  }, slow);
  if (slow) check('2-3 (S8): in slow time Kit sends both lasers\' shots home and lives', r.dead === 2 && r.alive && r.deaths === 0, r);
  else check('2-3 (S8) control: at normal speed the second laser\'s shot lands inside the slash cooldown and kills Kit', !r.alive || r.deaths > 0, r);
  await page.close();
}
// 4-2 (S15, the vault): three gunmen in a row notice Kit together at the top of the stairwell. Their shots pass through
// each other, so three bullets arrive inside one slash cooldown: slow time sends all three home; normal speed dies.
for (const slow of [true, false]) {
  const { page, ev } = await open('4-2');
  const r = await ev((slow) => {
    const g = __game, p = g.player, V = g.enemies.filter((e) => e.zone === '4-2' && e.group === 'vault');
    for (const q of g.enemies) if (!V.includes(q)) { q.dead = true; q.x = -999; }
    p.x = 1176; p.y = 352; p.vx = 0; p.vy = 0; p.graceT = 0; p.idleGrace = 0; __step(2);
    const done = new Set(); let f = 0;
    for (; f < 360 && !p.caught && !V.every((q) => q.dead); f++) {
      p.x = 1176; p.vx = 0;
      const b = g.bullets.filter((q) => q.owner === 'enemy' && !done.has(q) && Math.hypot(q.x - p.x, q.y - (p.y - 8)) < 34).sort((a, c) => Math.abs(a.x - p.x) - Math.abs(c.x - p.x))[0];
      if (b) { if (slow) __key('ShiftLeft', true); if (p.slashCD <= 0 && !p.slash) { __click(b.from.x, b.from.y - 16); done.add(b); } }
      __step(1);
    }
    __key('ShiftLeft', false);
    return { n: V.length, sent: done.size, dead: V.filter((q) => q.dead).length, alive: !p.caught, deaths: g.floor.deaths, frames: f };
  }, slow);
  if (slow) check('4-2 (S15): in slow time Kit sends all three vault gunmen\'s shots home and lives', r.n === 3 && r.dead === 3 && r.alive && r.deaths === 0, r);
  else check('4-2 (S15) control: at normal speed the vault\'s shots land inside one slash cooldown and kill Kit', !r.alive || r.deaths > 0, r);
  await page.close();
}
{ // 2-3: the finale's honest gap: a running jump from the west balcony lands on the skybridge (7 tiles across, 4 up)
  const { page, ev } = await open('2-3');
  const r = await ev((a) => {
    const g = __game, p = g.player; eval(a)([]); for (const e of g.enemies) if (e.kind === 'turret') { e.dead = true; e.x = -999; }
    p.x = 150; p.y = 96; __step(2); __key('KeyD', true); let f = 0;
    while (f++ < 120 && p.x < 222) __step(1);
    __key('KeyW', true); for (let k = 0; k < 60 && !(p.grounded && p.y <= 64 && k > 5); k++) __step(1); __key('KeyW', false); __key('KeyD', false); __step(5);
    return { x: Math.round(p.x), y: Math.round(p.y), grounded: p.grounded, alive: !p.caught };
  }, clearBut.toString());
  check('2-3: a running jump off the west balcony lands on the skybridge', r.y === 64 && r.x > 288 && r.grounded && r.alive, r);
  await page.close();
}
if (false) { // 3-2: walk straight at the brute's back and slash him
  const { page, ev } = await open('3-2');
  const r = await ev(() => {
    const g = __game, p = g.player, b = g.enemies.find((e) => e.kind === 'brute');
    __key('KeyA', true); let f = 0;
    while (f++ < 240 && p.x > b.x + 28 && !p.caught) __step(1);
    __key('KeyA', false); __click(b.x, b.y - 14); __step(20);
    return { frames: f, dead: b.dead, tag: b.styleTag || null, alive: !p.caught && g.state === 'play', deaths: g.floor.deaths };
  });
  check('3-2: walking up to the brute from behind and slashing kills him (scored as a BACKSTAB), Kit alive', r.dead && r.tag === 'BACKSTAB' && r.alive && r.deaths === 0, r);
  await page.close();
}
if (false) { // 3-2 control: the same slash from his front bounces off the guard (the block is still the lesson)
  const { page, ev } = await open('3-2');
  const r = await ev(() => {
    const g = __game, p = g.player, b = g.enemies.find((e) => e.kind === 'brute');
    b.facing = 1; b.turnT = 99; p.x = b.x + 26; __step(1); __click(b.x, b.y - 14); __step(20);
    return { dead: b.dead, staggered: p.staggerT > 0 || p.x > b.x + 30 };
  });
  check('3-2 control: a frontal slash on the brute is blocked', !r.dead, r);
  await page.close();
}
if (false) { // 3-1: pick up the bottle, walk toward the tank, throw it at the thug on top
  const { page, ev } = await open('3-1');
  const r = await ev(() => {
    const g = __game, p = g.player, t = g.enemies.find((e) => e.kind === 'thug'); let f = 0;
    const press = (k) => { __key(k, true); __step(1); __key(k, false); };
    __key('KeyA', true); __step(3); __key('KeyA', false); press('KeyK'); const held = p.held;
    __key('KeyA', true); while (f++ < 300 && p.x > t.x + 220 && !p.caught) __step(1); __key('KeyA', false);
    __aim(t.x, t.y - 20); press('KeyK'); __step(60);
    return { held, dead: t.dead, alive: !p.caught, deaths: g.floor.deaths, dist: Math.round(p.x - t.x) };
  });
  check('3-1: one bottle thrown from the roof (aimed at him, no arc to judge) knocks out the thug on the tank', r.held === 'bottle' && r.dead && r.alive, r);
  await page.close();
}
if (false) { // 3-4: the lure. Kit just stands on the pillar where they can see him; thugs charging him run into the live wire
  const { page, ev } = await open('3-4');
  const r = await ev(() => {
    const g = __game, p = g.player, zid = g.zone.id; __step(240);
    return { fried: g.enemies.filter((e) => e.zone === zid && e.dead).length, alive: !p.caught, deaths: g.floor.deaths };
  });
  check('3-4: standing on the pillar lures at least 2 thugs into the live wire, Kit alive', r.fried >= 2 && r.alive, r);
  await page.close();
}
if (false) { // 3-6: (thugs already down) walk at the shotgunner, roll through the spread late or early in his pump, cut him
  for (const lead of [0.05, 0.3]) {
    const { page, ev } = await open('3-6');
    const r = await ev((lead) => {
      const g = __game, p = g.player, e = g.enemies.find((q) => q.kind === 'shotgunner'); let f = 0, rolled = -1, slashed = -1;
      for (const q of g.enemies) if (q.kind === 'thug') { q.dead = true; q.x = -999; }
      p.x = e.x - 130; __step(2); __key('KeyD', true);
      for (; f < 600 && !p.caught && !e.dead; f++) {
        if (rolled < 0 && Math.abs(e.x - p.x) < 90) __key('KeyD', false);
        if (rolled < 0 && e.act === 'aim' && e.actT < lead) { __key('KeyD', true); __key('KeyS', true); __step(1); __key('KeyS', false); __key('KeyD', false); rolled = f; continue; }
        if (rolled >= 0 && (!(p.roll > 0) || Math.sign(e.x - p.x) !== p.rollDir)) { // no slash lunge (Dec 3): once past him, cut out of the roll or step back in
          const d = e.x - p.x, tk = d < 0 ? 'KeyA' : 'KeyD', ok = d < 0 ? 'KeyD' : 'KeyA'; __key(ok, false); __key(tk, Math.abs(d) > 20);
          if (Math.abs(d) < 28 && !p.slash && p.slashCD <= 0 && (e.kind !== 'parry' || e.act === 'recover')) { if (slashed < 0) slashed = f; __click(e.x, e.y - 12); }
        }
        if (rolled >= 0 && f > rolled + 70) break;
        __step(1);
      }
      __key('KeyD', false); __key('KeyA', false);
      return { lead, dead: e.dead, alive: !p.caught };
    }, lead);
    check(`3-6: roll through the shotgun spread (${lead} s before the blast) and cut the shotgunner`, r.dead && r.alive, r);
    await page.close();
  }
}
// Stage 4 (Justin's Dec 4 layout: 4-1 Annex Climb, 4-2 Counting House, 4-3 Pagoda Roofs). Each bot clears the other
// men so it tests the one answer it names.
const ISOLATE = (keep) => { for (const q of __game.enemies) if (!keep.includes(q)) { q.dead = true; q.x = -999; } };
{ // 4-1: the parry thug at the foot of the light-well: stop short, roll through his swing, cut him in recovery
  for (const lead of [0.05, 0.2]) {
    const { page, ev } = await open('4-1');
    const r = await ev(([lead, iso]) => {
      const ISOLATE = eval(iso);
      const g = __game, p = g.player, e = g.enemies.find((q) => q.kind === 'parry'); let f = 0, rolled = -1;
      ISOLATE([e]); p.x = e.x + 90; p.y = e.y; __step(2);
      __key('KeyA', true);
      for (; f < 600 && !p.caught && !e.dead; f++) {
        if (rolled < 0 && Math.abs(e.x - p.x) < 34) __key('KeyA', false);
        if (rolled < 0 && e.act === 'windup' && e.actT < lead) { __key('KeyA', true); __key('KeyS', true); __step(1); __key('KeyS', false); __key('KeyA', false); rolled = f; continue; }
        if (rolled >= 0 && (!(p.roll > 0) || Math.sign(e.x - p.x) !== p.rollDir)) {
          const d = e.x - p.x, tk = d < 0 ? 'KeyA' : 'KeyD', ok = d < 0 ? 'KeyD' : 'KeyA'; __key(ok, false); __key(tk, Math.abs(d) > 20);
          if (Math.abs(d) < 32 && !p.slash && p.slashCD <= 0 && e.act === 'recover') __click(e.x, e.y - 12); // SLASH_RANGE is 30 plus his half width
        }
        if (rolled >= 0 && f > rolled + 70) break;
        __step(1);
      }
      __key('KeyA', false); __key('KeyD', false);
      return { lead, rolled, dead: e.dead, alive: !p.caught, deaths: g.floor.deaths };
    }, [lead, ISOLATE.toString()]);
    check(`4-1: roll through the parry thug's swing (${lead} s before it) and cut him in recovery`, r.dead && r.alive && r.deaths === 0, r);
    await page.close();
  }
}
{ // 4-1: walk up to the arcade shutter from the street and slash it open into the brute standing behind it
  const { page, ev } = await open('4-1');
  const r = await ev((iso) => {
    const ISOLATE = eval(iso);
    const g = __game, p = g.player, b = g.enemies.find((q) => q.kind === 'brute' && q.y > 400); let f = 0;
    ISOLATE([b]); __step(2);
    __key('KeyA', true); while (f++ < 400 && p.x > 812 && !p.caught) __step(1); __key('KeyA', false);
    let w = 0; while (w++ < 600 && !(b.x > 752 && b.facing > 0)) __step(1); // S13: he patrols; slash when he's walking up to it
    __click(p.x - 30, p.y - 12); __step(40);
    return { frames: f, px: Math.round(p.x), dead: b.dead, alive: !p.caught, deaths: g.floor.deaths };
  }, ISOLATE.toString());
  check('4-1 (S13): slashing the arcade shutter open as the patrolling brute walks up to it knocks him out', r.dead && r.alive, r);
  await page.close();
}
{ // 4-3: the live arcs off the dead sign mast on the den roof: a roll gets through, walking into them kills
  for (const roll of [true, false]) {
    const { page, ev } = await open('4-3');
    const r = await ev(([roll, iso]) => {
      const ISOLATE = eval(iso);
      const g = __game, p = g.player, arcs = g.room.hazards.filter((z) => z.arc), ax = Math.min(...arcs.map((z) => z.x)), ax1 = Math.max(...arcs.map((z) => z.x + z.w));
      ISOLATE([]); __step(40); let f = 0, rolled = -1;
      __key('KeyD', true);
      for (; f < 400 && !p.caught && p.x < ax1 + 30; f++) {
        if (roll && rolled < 0 && p.x > ax - 40) { __key('KeyS', true); __step(1); __key('KeyS', false); rolled = f; continue; }
        __step(1);
      }
      __key('KeyD', false); __step(10);
      return { roll, rolled, arcs: [ax, ax1], px: Math.round(p.x), alive: !p.caught && g.state === 'play', deaths: g.floor.deaths };
    }, [roll, ISOLATE.toString()]);
    if (roll) check('4-3: a roll carries Kit through the live arcs on the den roof, alive', r.alive && r.px > r.arcs[1], r);
    else check('4-3 control: walking into the live arcs kills Kit', !r.alive || r.deaths > 0, r);
    await page.close();
  }
}
// Shared stage 4 bots, run on every section so each one's answers are proven (Dec 4).
async function arcsBot(zone, start, dir, roll) { // walk at a curtain of live arcs and roll through it (or don't)
  const { page, ev } = await open(zone);
  const r = await ev(([start, dir, roll, iso]) => {
    const ISOLATE = eval(iso);
    const g = __game, p = g.player, arcs = g.room.hazards.filter((z) => z.arc && Math.abs(z.x - start[0]) < 160);
    const ax = Math.min(...arcs.map((z) => z.x)), ax1 = Math.max(...arcs.map((z) => z.x + z.w));
    ISOLATE([]); p.x = start[0]; p.y = start[1]; __step(30); let f = 0, rolled = -1;
    const k = dir > 0 ? 'KeyD' : 'KeyA', near = (x) => (dir > 0 ? x > ax - 40 : x < ax1 + 40), past = (x) => (dir > 0 ? x > ax1 + 20 : x < ax - 20);
    __key(k, true);
    for (; f < 400 && !p.caught && !past(p.x); f++) { if (roll && rolled < 0 && near(p.x)) { __key('KeyS', true); __step(1); __key('KeyS', false); rolled = f; continue; } __step(1); }
    __key(k, false); __step(10);
    return { arcs: [ax, ax1], px: Math.round(p.x), passed: past(p.x), alive: !p.caught && g.state === 'play', deaths: g.floor.deaths };
  }, [start, dir, roll, ISOLATE.toString()]);
  await page.close(); return r;
}
async function shutterBot(zone, pick, stopX, dir) { // walk up to a shutter and slash it open into the man behind it
  const { page, ev } = await open(zone);
  const r = await ev(([pick, stopX, dir, iso]) => {
    const ISOLATE = eval(iso);
    const g = __game, p = g.player, b = g.enemies.find((q) => q.kind === pick[0] && Math.abs(q.x - pick[1]) < 4 && Math.abs(q.y - pick[2]) < 4);
    ISOLATE([b]); p.x = stopX - dir * 80; p.y = pick[2]; __step(20); let f = 0;
    const k = dir > 0 ? 'KeyD' : 'KeyA'; __key(k, true);
    while (f++ < 300 && (dir > 0 ? p.x < stopX : p.x > stopX) && !p.caught) __step(1);
    __key(k, false); __click(p.x + dir * 30, p.y - 12); __step(40);
    return { px: Math.round(p.x), dead: !!(b && b.dead), alive: !p.caught, deaths: g.floor.deaths };
  }, [pick, stopX, dir, ISOLATE.toString()]);
  await page.close(); return r;
}
async function rollCutBot(zone, kind, pickX, from, lead) { // stop short of a parry thug or angry brute, roll his swing, cut him
  const { page, ev } = await open(zone);
  const r = await ev(([kind, pickX, from, lead, iso]) => {
    const ISOLATE = eval(iso);
    const g = __game, p = g.player, e = g.enemies.find((q) => q.kind === kind && Math.abs(q.x - pickX) < 4); let f = 0, rolled = -1;
    ISOLATE([e]); p.x = e.x + from * 90; p.y = e.y; __step(2);
    if (kind === 'brute') { e.state = 'fight'; e.act = 'chase'; }
    const toward = from > 0 ? 'KeyA' : 'KeyD';
    __key(toward, true);
    for (; f < 600 && !p.caught && !e.dead; f++) {
      if (rolled < 0 && Math.abs(e.x - p.x) < 34) __key(toward, false);
      if (rolled < 0 && e.act === 'windup' && e.actT < lead) { __key(toward, true); __key('KeyS', true); __step(1); __key('KeyS', false); __key(toward, false); rolled = f; continue; }
      if (rolled >= 0 && (!(p.roll > 0) || Math.sign(e.x - p.x) !== p.rollDir)) {
        const d = e.x - p.x, tk = d < 0 ? 'KeyA' : 'KeyD', ok = d < 0 ? 'KeyD' : 'KeyA'; __key(ok, false); __key(tk, Math.abs(d) > 20);
        if (Math.abs(d) < 32 && !p.slash && p.slashCD <= 0 && (e.kind !== 'parry' || e.act === 'recover')) __click(e.x, e.y - 12);
      }
      if (rolled >= 0 && f > rolled + 70) break;
      __step(1);
    }
    __key('KeyA', false); __key('KeyD', false);
    return { lead, rolled, dead: e.dead, alive: !p.caught, deaths: g.floor.deaths };
  }, [kind, pickX, from, lead, ISOLATE.toString()]);
  await page.close(); return r;
}
{
  // 4-1: the mast's live arcs on the annex roof are gone (Justin, Dec 4 pm): Kit just walks on past the mast
  const o41 = await open('4-1');
  let r = await o41.ev((iso) => {
    const g = __game, p = g.player; eval(iso)([]); p.x = 330; p.y = 144; __step(30);
    const arcs = g.room.hazards.length; __key('KeyA', true); let f = 0; while (f++ < 300 && !p.caught && p.x > 60) __step(1); __key('KeyA', false); __step(10);
    return { arcs, x: Math.round(p.x), alive: !p.caught && g.state === 'play', deaths: g.floor.deaths, frames: f };
  }, ISOLATE.toString());
  await o41.page.close();
  check('4-1: no arcs on the annex roof; walking (no roll) Kit crosses it to the service door alive', r.arcs === 0 && r.x <= 60 && r.alive && r.deaths === 0, r);
  r = await arcsBot('4-2', [460, 224], 1, true);
  check('4-2: a roll carries Kit through the live arcs in the counting hall', r.passed && r.alive, r);
  r = await arcsBot('4-2', [460, 224], 1, false);
  check('4-2 control: walking into the hall\'s arcs kills Kit', !r.alive || r.deaths > 0, r);
  r = await shutterBot('4-2', ['brute', 672, 480], 612, 1);
  check('4-2: slashing the basement shutter open knocks out the brute behind it', r.dead && r.alive, r);
  for (const lead of [0.05, 0.2]) {
    r = await rollCutBot('4-2', 'parry', 1000, 1, lead);
    check(`4-2: roll through the basement parry thug's swing (${lead} s before it) and cut him`, r.dead && r.alive && r.deaths === 0, r);
  }
  for (const lead of [0.05, 0.2]) {
    r = await rollCutBot('4-3', 'parry', 280, 1, lead);
    check(`4-3: roll through the den's parry thug's swing (${lead} s before it) and cut him`, r.dead && r.alive && r.deaths === 0, r);
  }
}
{ // 4-3: a fall into the live pit in the alley ends the try
  const { page, ev } = await open('4-3');
  const r = await ev((iso) => {
    const ISOLATE = eval(iso); const g = __game, p = g.player, pit = g.room.hazards.filter((z) => !z.arc);
    ISOLATE([]); p.x = (Math.min(...pit.map((z) => z.x)) + Math.max(...pit.map((z) => z.x + z.w))) / 2; p.y = 300; p.vy = 0; let f = 0;
    while (f++ < 240 && g.floor.deaths === 0) __step(1);
    return { secs: +(f / 60).toFixed(2), deaths: g.floor.deaths, pitTiles: pit.length };
  }, ISOLATE.toString());
  check('4-3: a fall into the live pit in the alley ends the try within 4 s', r.deaths === 1 && r.secs <= 4, r);
  await page.close();
}
if (false) { // 2-5: from the clothesline a plain jump up into the roof gap hands over to 2-6 (fun check: never left the zone)
  const { page, ev } = await open('2-5');
  const r = await ev(() => {
    const g = __game, p = g.player; __step(5); p.x = 352; p.y = 48; p.vy = 0; __step(30);
    const stood = Math.round(p.y), still = g.zone.id; __key('KeyW', true); let f = 0; while (f++ < 50 && g.zone.id === '2-5') __step(1); __key('KeyW', false);
    return { stood, still, zone: g.zone.id, frames: f };
  });
  check('2-5: one jump from the clothesline leaves through the roof gap', r.still === '2-5' && r.zone === '2-6' && r.stood === 48, r);
  await page.close();
}
if (false) { // 3-7: falling into the electric pit below the walkway ends the try (restart on the jib) instead of bouncing forever
  const { page, ev } = await open('3-7');
  const r = await ev(() => {
    const g = __game, p = g.player; p.x = 840; p.y = 480; p.vy = 0; let f = 0;
    for (; f < 400 && g.floor.deaths === 0; f++) __step(1);
    return { secs: +(f / 60).toFixed(2), deaths: g.floor.deaths };
  });
  check('3-7: a fall into the electric pit ends the try within 4 s', r.deaths === 1 && r.secs <= 4, r);
  await page.close();
}
{ // 5-1: roll through his charge, chase him to the wall and cut his back while he is stunned (fun check: he turned first)
  const { page, ev } = await open('5-1');
  const r = await ev(() => {
    const g = __game, p = g.player, B = g.boss; let f = 0;
    while (f++ < 400 && B.state === 'enter') __step(1); // the drop-in entrance (Dec 4)
    p.x = 76; // Kit lands mid-floor now; this answer baits the charge from near the left wall (the old entry point)
    while (f++ < 1500 && B.state !== 'chargeTell') { p.invuln = 1; __step(1); }
    // he chains now (boss2, Dec 4): a gun volley fired while the bot stood invulnerable can still be in the air when the
    // charge tell starts. This answer is about the charge, so clear what he fired before it.
    g.bullets.length = 0; for (const k of ['missiles', 'mines', 'waves']) if (Array.isArray(B[k])) B[k].length = 0;
    p.invuln = 0; const hits0 = B.hits, dir = B.dir; const dbg = []; const D = (t) => dbg.push([t, Math.round(p.x), Math.round(B.x), B.state, p.roll > 0]);
    D('tell');
    let g2 = 0; while (g2++ < 60 && B.state !== 'charge') __step(1);
    while (g2++ < 120 && B.state === 'charge' && Math.abs(B.x - p.x) > 62) __step(1); // he closes in; roll when he is close
    D('roll'); __key(dir > 0 ? 'KeyA' : 'KeyD', true); __key('KeyS', true); __step(1); __key('KeyS', false);
    while (g2++ < 160 && B.state === 'charge') __step(1);
    __key(dir > 0 ? 'KeyA' : 'KeyD', false); D('stun');
    const k = dir > 0 ? 'KeyD' : 'KeyA'; __key(k, true); let h = 0;
    while (h++ < 200 && !p.caught && Math.abs(B.x - p.x) > 26 && B.state === 'stun') __step(1);
    __key(k, false); const st = B.state; __click(B.x, B.y - 30); __step(12);
    return { dbg, waited: f, stateAtReach: st, gap: Math.round(Math.abs(B.x - p.x)), hit: B.hits !== hits0, alive: !p.caught };
  });
  check('5-1: roll his charge, run him down and cut his back during the stun', r.hit && r.alive && r.stateAtReach === 'stun', r);
  await page.close();
}
{ // 5-1: a death restarts the whole fight (Justin, Dec 3)
  const { page, ev } = await open('5-1');
  const r = await ev(() => {
    const g = __game, p = g.player, B = g.boss; __step(30); while (B.state === 'enter') __step(1); B.hits = 4; B.phase = 1; B.waveSent = true; p.graceT = 0; p.invuln = 0;
    let f = 0; while (f++ < 900 && g.floor.deaths === 0) __step(1);
    __step(80); return { deaths: g.floor.deaths, hits: g.boss.hits, phase: g.boss.phase, fresh: g.boss !== B };
  });
  check('5-1: after a death the whole fight restarts (phase 1, 0 hits)', r.deaths === 1 && r.hits === 0 && r.phase === 0 && r.fresh, r);
  await page.close();
}
{ // 5-1: a roll into the Collector passes through him and leaves Kit at his back
  const { page, ev } = await open('5-1');
  const r = await ev(() => {
    const g = __game, p = g.player, B = g.boss; __step(30); while (B.state === 'enter') __step(1);
    const side0 = Math.sign(p.x - B.x), key = side0 < 0 ? 'KeyD' : 'KeyA';
    p.x = B.x + side0 * 30; __step(1);
    __key(key, true); __key('KeyS', true); __step(1); __key('KeyS', false); __step(30); __key(key, false); __step(2);
    return { side0, side1: Math.sign(p.x - B.x), alive: !p.caught, state: B.state };
  });
  check('5-1: rolling into the Collector comes out behind him', r.side1 === -r.side0 && r.alive, r);
  await page.close();
}
{ // 5-1: the boss's first volley: a shot slashed back at him bounces off (Justin, Dec 3: deflects never hurt him)
  const { page, ev } = await open('5-1');
  const r = await ev(() => {
    const g = __game, p = g.player, B = g.boss; let f = 0, deflected = false;
    for (; f < 600 && !p.caught && !deflected; f++) {
      const b = g.bullets.find((q) => q.owner === 'enemy');
      if (b && Math.hypot(b.x - p.x, b.y - (p.y - 8)) < 40) { __key('ShiftLeft', true); __step(1); __click(b.x, b.y); __step(1); __key('ShiftLeft', false); deflected = g.bullets.some((q) => q.owner === 'player'); }
      __step(1);
    }
    for (let i = 0; i < 60 && !p.caught; i++) __step(1);
    return { secs: +(f / 60).toFixed(2), deflected, hits: B.hits };
  });
  check('5-1: a volley shot slashed back at him bounces off (no hit)', r.deflected && r.hits === 0, r);
  await page.close();
}
// Stage 1 (Justin's Gom Market, wide rebuild Dec 4). Bots for its lessons: roll under the gate's live arcs, kill
// everything (the wall laser holds the gate too), wall-hop up the light well out of the finale.
// Rolls through live arcs: [zone, start x, floor y, roll at x (null = walk in, the control), x to reach past the arcs]
for (const [zone, x0, y0, rollAt, past, what] of [
  ['1-1', 28, 328, 48, 112, 'out of the start shop under its arced shutter (the roll beat)'], ['1-1', 28, 328, 36, 112, 'a tile early out of the start shop'], ['1-1', 28, 328, null, 112, 'the start shop\'s arced shutter'],
  ['1-1', 670, 328, 714, 760, 'at the last moment before the gate\'s live arcs'], ['1-1', 670, 328, 684, 760, 'four tiles early (human slack)'], ['1-1', 670, 328, null, 760, 'the gate\'s live arcs'],
  ['1-3', 330, 352, 378, 424, 'at the last moment before cage 1\'s arcs'], ['1-3', 330, 352, 356, 424, 'three tiles early into cage 1\'s arcs'], ['1-3', 330, 352, null, 424, 'transformer cage 1\'s arcs'],
]) {
  const { page, ev } = await open(zone);
  const r = await ev(([x0, y0, rollAt, past]) => {
    const g = __game, p = g.player;
    for (const q of g.enemies) { q.dead = true; q.x = -999; }
    p.x = x0; p.y = y0; __step(2); __key('KeyD', true); let f = 0, rolledAt = -1;
    for (; f < 150 && !p.caught && p.x < past + 20; f++) {
      if (rollAt !== null && rolledAt < 0 && p.x >= rollAt) { __key('KeyS', true); __step(1); __key('KeyS', false); rolledAt = Math.round(p.x); continue; }
      __step(1);
    }
    __key('KeyD', false);
    return { rolledAt, x: Math.round(p.x), alive: !p.caught, deaths: g.floor.deaths };
  }, [x0, y0, rollAt, past]);
  if (rollAt !== null) check(`${zone}: holding D and rolling (S) ${what} carries Kit through alive`, r.alive && r.deaths === 0 && r.x >= past, r);
  else check(`${zone} control: walking into ${what} without a roll kills Kit`, !r.alive || r.deaths > 0, r);
  await page.close();
}
// 1-1 Sandevistan beat: Kit comes off the box truck's east end between the noodle bar pair (one group: they notice
// together and wind up together). In slow time (Shift held) Kit cuts both; the control, without it, doesn't survive.
for (const slow of [true, false]) {
  const { page, ev } = await open('1-1');
  const r = await ev((slow) => {
    const g = __game, p = g.player, pair = g.enemies.filter((q) => q.zone === '1-1' && q.y === 328 && q.x > 580 && q.x < 700);
    for (const q of g.enemies) if (!pair.includes(q)) { q.dead = true; q.x = -999; }
    p.x = 540; p.y = 296; __step(2); p.graceT = 0; p.idleGrace = 0; __key('KeyD', true); let f = 0, landed = -1, slowSeen = false;
    for (; f < 600 && !p.caught && !pair.every((q) => q.dead); f++) {
      if (slow && !p.grounded && !g.slow.on) __key('ShiftLeft', true); // Dec 4 late (enemies ~18% quicker): slow time goes on as Kit leaves the truck
      if (landed < 0 && p.grounded && p.y > 320) { landed = f; __key('KeyD', false); if (slow) __key('ShiftLeft', true); }
      if (landed >= 0) {
        const live = pair.filter((q) => !q.dead).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
        const d = live.x - p.x; __key('KeyA', d < -18); __key('KeyD', d > 18);
        if (Math.abs(d) < 30 && !p.slash && p.slashCD <= 0) __click(live.x, live.y - 12);
      }
      if (g.slow.on) slowSeen = true;
      __step(1);
    }
    for (const k of ['KeyA', 'KeyD', 'ShiftLeft']) __key(k, false);
    return { n: pair.length, groups: pair.map((q) => q.group || (q.def && q.def.group) || null), landedAt: landed, frames: f, slowSeen, dead: pair.filter((q) => q.dead).length, alive: !p.caught, deaths: g.floor.deaths };
  }, slow);
  if (slow) check('1-1: off the truck into the pincer, slow time (Shift) cuts both men and Kit lives', r.n === 2 && r.slowSeen && r.dead === 2 && r.alive && r.deaths === 0, r);
  else check('1-1 control: the same drop without slow time, the pair\'s joint swing kills Kit', !r.alive || r.deaths > 0, r);
  await page.close();
}
for (const [zone, kx, ky] of [['1-2', 662, 272], ['1-3', 884, 352]]) {
  // Armored wall lasers (Dec 4 slow-time pass, S2/S4). Justin, Dec 4 pm: a slash breaks them too, not only a deflect
  const { page, ev } = await open(zone);
  const r = await ev(([kx, ky]) => {
    const g = __game, p = g.player, zid = g.zone.id; let t = g.enemies.find((q) => q.zone === zid && q.kind === 'turret');
    for (const q of g.enemies) if (q !== t) { q.dead = true; q.x = -999; }
    p.x = kx; p.y = ky; p.invuln = 99; __step(2); __key('KeyW', true); __step(1); let f = 0;
    for (; f < 40 && p.vy < 0; f++) __step(1);
    __click(t.x, t.y); __step(1); __key('KeyW', false); __step(30);
    const slashed = t.dead;
    // then, on a fresh try, its own shot sent back breaks it too
    __resetZone('restart'); g.state = 'play'; g.readyT = 0; g.respawnFreeze = 0; t = g.enemies.find((q) => q.zone === zid && q.kind === 'turret');
    for (const q of g.enemies) if (q !== t) { q.dead = true; q.x = -999; }
    p.x = kx; p.y = ky; p.vx = p.vy = 0; p.invuln = 0; p.graceT = 0; p.idleGrace = 0; __step(2);
    let sent = false; for (f = 0; f < 400 && !t.dead && !p.caught; f++) {
      p.x = kx; p.vx = 0;
      const b = g.bullets.find((q) => q.owner === 'enemy' && Math.hypot(q.x - p.x, q.y - (p.y - 8)) < 34);
      if (b && !sent && p.slashCD <= 0) { __key('ShiftLeft', true); __step(1); __click(t.x, t.y); sent = true; }
      __step(1);
    }
    __key('ShiftLeft', false); __step(10);
    return { slashed, sent, dead: t.dead, tag: t.styleTag || null, alive: !p.caught, cleared: !!g.zone.cleared };
  }, [kx, ky]);
  check(`${zone}: a jump-slash breaks the armored wall laser, and so does its own shot sent back (which opens the gate)`, r.slashed && r.sent && r.dead && r.alive && r.cleared, r);
  await page.close();
}
{ // 1-2: every thug down is not enough while the wall laser stands (mustKill); cutting it opens the gate
  const { page, ev } = await open('1-2');
  const r = await ev(() => {
    const g = __game, zid = g.zone.id;
    for (const q of g.enemies) if (q.zone === zid && q.kind !== 'turret') { q.dead = true; q.x = -999; }
    __step(5); const heldByLaser = !g.zone.cleared;
    for (const q of g.enemies) if (q.zone === zid && q.kind === 'turret') q.dead = true;
    __step(5);
    return { heldByLaser, clearedAfter: !!g.zone.cleared, thugs: g.enemies.filter((q) => q.zone === zid && q.kind === 'thug').length };
  });
  check('1-2: with all 7 thugs down the gate stays shut until the wall laser is cut too', r.heldByLaser && r.clearedAfter && r.thugs === 7, r);
  await page.close();
}
{ // 1-3: zone cleared, walk under the hanging wall into the light well and wall-hop up and out: the stage ends
  const { page, ev } = await open('1-3');
  const r = await ev(() => {
    const g = __game, p = g.player;
    for (const q of g.enemies) { q.dead = true; q.x = -999; }
    __step(3); const cleared = !!g.zone.cleared;
    p.x = 870; p.y = 352; __step(2);
    __key('KeyD', true); let f = 0, hops = 0, wasWall = false, topY = 999;
    for (; f < 1500 && !p.caught && g.state === 'play' && g.zone && g.zone.id === '1-3'; f++) {
      const wall = !p.grounded && !!p.wallDir;
      if ((wall && !wasWall) || (p.grounded && p.x > 976)) { __key('KeyW', true); __step(1); __key('KeyW', false); hops++; wasWall = wall; continue; }
      wasWall = wall; topY = Math.min(topY, p.y); __step(1);
    }
    __key('KeyD', false);
    return { cleared, hops, secs: +(f / 60).toFixed(1), state: g.state, topY: Math.round(topY), alive: !p.caught, deaths: g.floor.deaths };
  });
  check('1-3: under the hanging wall and up the light well on wall hops (D held, W on each wall touch) clears stage 1', r.cleared && r.state === 'results' && r.alive && r.deaths === 0, r);
  await page.close();
}
// ---- Stage 3 (Skyline, Justin's rebuilt k4-k6, Dec 4) ----
{ // 3-1: down on the street the brute has his back turned: walk up behind him and cut him (a BACKSTAB), Kit alive
  const { page, ev } = await open('3-1');
  const r = await ev(() => {
    const g = __game, p = g.player, b = g.enemies.find((e) => e.kind === 'brute' && e.zone === g.zone.id && e.y === 320); // the street brute
    for (const e of g.enemies) if (e !== b) { e.dead = true; e.x = -999; }
    p.x = 1000; p.y = 320; p.vx = 0; p.vy = 0; __step(2);
    __key('KeyD', true); let f = 0;
    while (f++ < 240 && p.x < b.x - 26 && !p.caught) __step(1);
    __key('KeyD', false); __click(b.x, b.y - 16); __step(20);
    return { frames: f, dead: b.dead, tag: b.styleTag || null, alive: !p.caught && g.state === 'play', deaths: g.floor.deaths };
  });
  check('3-1: walking up behind the street brute and slashing kills him (BACKSTAB), Kit alive', r.dead && r.tag === 'BACKSTAB' && r.alive && r.deaths === 0, r);
  await page.close();
}
{ // 3-1: the gap after the start is a fall to death: walking off the start roof ends the try
  const { page, ev } = await open('3-1');
  const r = await ev(() => {
    const g = __game, p = g.player; __step(5); p.x = 118; p.y = 144; p.vx = 0; p.graceT = 0; p.invuln = 0; let f = 0;
    __key('KeyD', true); __step(6); __key('KeyD', false);
    for (; f < 400 && g.floor.deaths === 0; f++) __step(1);
    return { secs: +(f / 60).toFixed(2), deaths: g.floor.deaths };
  });
  check('3-1: walking off the start roof into the gap is death within 4 s', r.deaths === 1 && r.secs <= 4, r);
  await page.close();
}
{ // 3-2: the pits in Justin's drawing 2 lost their live wire strips (Dec 4 pm: only the blue arcs hurt). A drop into the
  // first one is safe now, and Kit jumps straight back out (no soft lock)
  const { page, ev } = await open('3-2');
  const r = await ev(() => {
    const g = __game, p = g.player; __step(5);
    for (const q of g.enemies) { q.dead = true; q.x = -999; }
    p.x = 400; p.y = 300; p.vx = 0; p.vy = 0; p.graceT = 0; p.invuln = 0; __step(60);
    const bottom = Math.round(p.y), alive1 = !p.caught && g.floor.deaths === 0;
    __key('KeyD', true); __key('Space', true); __step(18); __key('Space', false); let f = 0; while (f++ < 90 && p.x < 440) __step(1); __key('KeyD', false); __step(20);
    return { bottom, alive1, out: Math.round(p.x), y: Math.round(p.y), deaths: g.floor.deaths };
  });
  check('3-2: a drop into the first pit no longer kills, and Kit jumps back out', r.alive1 && r.bottom > 330 && r.out >= 440 && r.y <= 320 && r.deaths === 0, r);
  await page.close();
}
{ // 3-2: the step to the elevated line (the sign bracket) and the line are a plain jump each from the high deck
  const { page, ev } = await open('3-2');
  const r = await ev(() => {
    const g = __game, p = g.player; for (const e of g.enemies) { e.dead = true; e.x = -999; } __step(2);
    p.x = 300; p.y = 224; p.vx = 0; p.vy = 0; __step(10);
    const onDeck = Math.round(p.y);
    const jump = (dir, frames) => { __key(dir, true); __key('KeyW', true); for (let f = 0; f < frames; f++) __step(1); __key('KeyW', false); __key(dir, false); for (let f = 0; f < 30 && !p.grounded; f++) __step(1); };
    __key('KeyD', true); while (p.x < 336) __step(1); __key('KeyD', false); jump('KeyD', 22); const onStep = Math.round(p.y);
    __key('KeyD', true); while (p.x < 400 && p.grounded) __step(1); __key('KeyD', false); jump('KeyD', 26);
    return { onDeck, onStep, onLine: Math.round(p.y), x: Math.round(p.x), alive: !p.caught };
  });
  check('3-2: high deck -> sign bracket -> elevated line, one held jump each', r.onDeck === 224 && r.onStep === 192 && r.onLine === 160 && r.alive, r);
  await page.close();
}
for (const lead of [0.05, 0.3]) { // 3-3: on the skybridge the shotgunner faces Kit: roll through his spread (early or late in the pump) and cut him
  const { page, ev } = await open('3-3');
  const r = await ev((lead) => {
    const g = __game, p = g.player, e = g.enemies.find((q) => q.kind === 'shotgunner' && q.y === 208 && q.x < 200); let f = 0, rolled = -1;
    for (const q of g.enemies) if (q !== e) { q.dead = true; q.x = -999; }
    p.x = e.x + 140; p.y = 208; p.vx = 0; p.vy = 0; __step(2); __key('KeyA', true);
    for (; f < 600 && !p.caught && !e.dead; f++) {
      if (rolled < 0 && Math.abs(e.x - p.x) < 90) __key('KeyA', false);
      if (rolled < 0 && e.act === 'aim' && e.actT < lead) { __key('KeyA', true); __key('KeyS', true); __step(1); __key('KeyS', false); __key('KeyA', false); rolled = f; continue; }
      if (rolled >= 0 && (!(p.roll > 0) || Math.sign(e.x - p.x) !== p.rollDir)) {
        const d = e.x - p.x, tk = d < 0 ? 'KeyA' : 'KeyD', ok = d < 0 ? 'KeyD' : 'KeyA'; __key(ok, false); __key(tk, Math.abs(d) > 20);
        if (Math.abs(d) < 28 && !p.slash && p.slashCD <= 0) __click(e.x, e.y - 12);
      }
      if (rolled >= 0 && f > rolled + 70) break;
      __step(1);
    }
    __key('KeyA', false); __key('KeyD', false);
    return { lead, rolled, dead: e.dead, alive: !p.caught };
  }, lead);
  check(`3-3: roll through the skybridge shotgunner's spread (${lead} s before the blast) and cut him`, r.dead && r.alive, r);
  await page.close();
}
{ // 3-3: both wall lasers (mustKill) can be cut from a spot Kit can stand on: the skybridge's end and the sign box's end
  const { page, ev } = await open('3-3');
  const r = await ev(() => {
    const g = __game, p = g.player, out = {};
    for (const [id, x, y] of [['laser-3-3a', 410, 208], ['laser-3-3b', 626, 240]]) {
      const t = g.enemies.find((e) => e.id === id);
      p.x = x; p.y = y; p.vx = 0; p.vy = 0; p.graceT = 2; p.invuln = 2; p.slashCD = 0; p.slash = null; __step(3);
      __click(t.x, t.y); __step(16); out[id] = { dead: t.dead, standing: p.grounded && Math.round(p.y) === y };
    }
    return out;
  });
  check('3-3: both wall lasers die to a slash from a floor next to them', Object.values(r).every((q) => q.dead && q.standing), r);
  await page.close();
}
{ // 3-1: the gunman on the water tank: walk in until he aims, slow time as his shot closes in, slash toward him: it goes back into him
  const { page, ev } = await open('3-1');
  const r = await ev(() => {
    const g = __game, p = g.player, zid = g.zone.id, gm = g.enemies.find((e) => e.kind === 'gunman' && e.zone === zid); let f = 0;
    for (const e of g.enemies) if (e !== gm) { e.dead = true; e.x = -999; }
    p.x = 456; p.y = 192; p.vx = 0; p.vy = 0; __step(2); __key('KeyA', true); // from the far end of roof 1, toward his face
    for (; f < 600 && !p.caught && !gm.dead; f++) {
      if (gm.state !== 'patrol' || p.x < 420) __key('KeyA', false); // stop at the far end of the tank's shadow, in his sight
      const b = g.bullets.find((q) => q.owner === 'enemy');
      if (b && Math.hypot(b.x - p.x, b.y - (p.y - 8)) < 40) { __key('ShiftLeft', true); __step(1); __click(gm.x, gm.y - 14); for (let k = 0; k < 60 && !gm.dead; k++) __step(1); __key('ShiftLeft', false); break; }
      __step(1);
    }
    __key('KeyA', false);
    return { secs: +(f / 60).toFixed(2), dead: gm.dead, alive: !p.caught, deaths: g.floor.deaths };
  });
  check('3-1: slow time and slash the tank gunman\'s shot back into him, Kit alive', r.dead && r.alive, r);
  await page.close();
}
{ // 3-3: the drops between the stacks are falls to death (every gap in Justin's drawing 3)
  const { page, ev } = await open('3-3');
  const r = await ev(() => {
    const g = __game, p = g.player; __step(5); p.x = 480; p.y = 300; p.vx = 0; p.vy = 0; p.graceT = 0; p.invuln = 0; let f = 0;
    for (; f < 400 && g.floor.deaths === 0; f++) __step(1);
    return { secs: +(f / 60).toFixed(2), deaths: g.floor.deaths };
  });
  check('3-3: falling into the drop between the stacks is death within 4 s', r.deaths === 1 && r.secs <= 4, r);
  await page.close();
}
for (const roll of [false, true]) { // 3-1: the live arcs under the billboard (round 2, Justin): walking into them is death, a roll gets through
  const { page, ev } = await open('3-1');
  const r = await ev((roll) => {
    const g = __game, p = g.player; for (const e of g.enemies) { e.dead = true; e.x = -999; } __step(2);
    const arc = g.room.hazards.filter((z) => z.arc && z.y + z.h === 216).reduce((a, z) => Math.min(a, z.x), 1e9);
    p.x = arc - 40; p.y = 216; p.vx = 0; p.vy = 0; p.graceT = 0; p.invuln = 0; __step(2); __key('KeyD', true); let f = 0, rolled = false;
    for (; f < 240 && g.floor.deaths === 0 && p.x < arc + 40; f++) {
      if (roll && !rolled && p.x > arc - 22) { __key('KeyS', true); __step(1); __key('KeyS', false); rolled = true; continue; }
      __step(1);
    }
    __key('KeyD', false); for (let k = 0; k < 30 && g.floor.deaths === 0; k++) __step(1);
    return { roll, arc, x: Math.round(p.x), deaths: g.floor.deaths, past: p.x >= arc + 16 };
  }, roll);
  check(roll ? '3-1: rolling through the live arcs under the billboard gets Kit through alive' : '3-1: walking into the live arcs under the billboard is death',
    roll ? r.deaths === 0 && r.past : r.deaths === 1, r);
  await page.close();
}
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  vacuous run: ${checks} checks < ${MIN_CHECKS}`); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
await browser.close(); server.close(); process.exit(fails ? 1 : 0);
