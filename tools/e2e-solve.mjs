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
let fails = 0, checks = 0; const MIN_CHECKS = 20;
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
// Dec 4: Justin's redrawn stage 2 has no gunmen or turret in 2-1/2-2/2-4 yet, so the three shot-deflection bots below
// are skipped until a rebuilt stage brings shooters back (point them at that zone then). Floor 3's bots (3-x) and 2-5
// are off too: those zones were replaced by Justin's layouts. Each stage rebuild adds bots for its own new zones.
if (false) { // 2-1 and 2-2: stand at the start, slow time as the first shot closes in, slash toward the shooter: it goes back into him
  for (const zone of ['2-1', '2-2']) {
    const { page, ev } = await open(zone);
    const r = await ev(() => {
      const g = __game, p = g.player, zid = g.zone.id; let f = 0, shooter = null;
      __key('KeyD', true);
      for (; f < 600 && !p.caught; f++) {
        if (g.enemies.some((e) => e.zone === zid && e.state !== 'patrol')) __key('KeyD', false);
        const b = g.bullets.find((q) => q.owner === 'enemy');
        if (b && !shooter) shooter = g.enemies.filter((e) => e.zone === zid && !e.dead).sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0];
        if (b && Math.hypot(b.x - p.x, b.y - (p.y - 8)) < 40) { __key('ShiftLeft', true); __step(1); __click(shooter.x, shooter.y - 14); for (let k = 0; k < 60 && !shooter.dead; k++) __step(1); __key('ShiftLeft', false); break; } // (the rest of the room now wakes up: alive is read the moment he drops)
        __step(1);
      }
      return { secs: +(f / 60).toFixed(2), shooterDead: !!(shooter && shooter.dead), alive: !p.caught, deaths: g.floor.deaths };
    });
    check(`${zone}: walk in until seen, slow time, slash toward the shooter as his shot arrives, and it kills him`, r.shooterDead && r.alive, r);
    await page.close();
  }
}
if (false) { // 2-4: stand still, watch the turret's laser, slow time when its shot is ~40 px away, slash it back
  const { page, ev } = await open('2-4');
  const r = await ev(() => {
    const g = __game, p = g.player; let seenAim = -1, f = 0, deflected = false;
    for (; f < 400 && !p.caught && g.state === 'play'; f++) {
      const t = g.enemies.find((e) => e.kind === 'turret');
      if (seenAim < 0 && t && t.aim) seenAim = f;
      const b = g.bullets.find((q) => q.owner === 'enemy');
      if (b && Math.hypot(b.x - p.x, b.y - (p.y - 8)) < 40 && !g.slow.on) { __key('ShiftLeft', true); __step(1); __click(b.x, b.y); }
      if (g.bullets.some((q) => q.owner === 'player')) { deflected = true; break; }
      __step(1);
    }
    __key('ShiftLeft', false); __step(1);
    return { seenAimAt: +(seenAim / 60).toFixed(2), deflected, alive: !p.caught && g.state === 'play', deaths: g.floor.deaths };
  });
  check('2-4: the turret waits about 1 s after a (re)start before it aims (faster guns, Justin Dec 3)', r.seenAimAt >= 0.9, r);
  check('2-4: slow time + a slash when the shot is 40 px away sends it back, Kit alive', r.deflected && r.alive && r.deaths === 0, r);
  await page.screenshot({ path: path.join(out, '2-4-deflect.png') }); await page.close();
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
    __click(p.x - 30, p.y - 12); __step(40);
    return { frames: f, px: Math.round(p.x), dead: b.dead, alive: !p.caught, deaths: g.floor.deaths };
  }, ISOLATE.toString());
  check('4-1: slashing the arcade shutter open knocks out the brute behind it', r.dead && r.alive, r);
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
  let r = await arcsBot('4-1', [330, 144], -1, true);
  check('4-1: a roll carries Kit under the dead sign mast\'s live arcs on the annex roof', r.passed && r.alive, r);
  r = await arcsBot('4-1', [330, 144], -1, false);
  check('4-1 control: walking into the mast\'s arcs kills Kit', !r.alive || r.deaths > 0, r);
  r = await arcsBot('4-2', [460, 224], 1, true);
  check('4-2: a roll carries Kit through the live arcs in the counting hall', r.passed && r.alive, r);
  r = await arcsBot('4-2', [460, 224], 1, false);
  check('4-2 control: walking into the hall\'s arcs kills Kit', !r.alive || r.deaths > 0, r);
  r = await shutterBot('4-2', ['brute', 672, 480], 612, 1);
  check('4-2: slashing the basement shutter open knocks out the brute behind it', r.dead && r.alive, r);
  r = await shutterBot('4-2', ['thug', 648, 352], 708, -1);
  check('4-2: slashing the storey-1 shutter open knocks out the man behind it', r.dead && r.alive, r);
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
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  vacuous run: ${checks} checks < ${MIN_CHECKS}`); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
await browser.close(); server.close(); process.exit(fails ? 1 : 0);
