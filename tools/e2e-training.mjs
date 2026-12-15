// Training: a basic tutorial for the swing and the Sandevistan in fixed rooms that are easy to repeat, and Shift as
// the only Sandevistan key.
// NEW GAME starts on floor 0 (src/game/floors/training.js): six one-screen bays, each with its lesson on screen, its
// gate shut until its men are down, a death restarting only that bay. Then stage 1. Training opens no leaderboard run.
// Usage: node tools/e2e-training.mjs [outDir]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/training'); fs.mkdirSync(out, { recursive: true });
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0; const MIN_CHECKS = 16;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail ?? '')}`); };
const errors = [];
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
page.on('pageerror', (e) => errors.push(String(e)));
await page.addInitScript(() => {
  window.__press = (code) => { window.dispatchEvent(new KeyboardEvent('keydown', { code })); __step(1); window.dispatchEvent(new KeyboardEvent('keyup', { code })); __step(1); };
  window.__pick = (id, n, page) => { const c = document.getElementById('game'), r = c.getBoundingClientRect(); c.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + 2, clientY: r.top + 2, bubbles: true })); __step(1); const g = __game; g.state = 'title'; g.paused = false; g.menu = { page: page || 'main', sel: 0 }; g.menu.sel = __menuItems().findIndex((i) => i.id === id && (n === undefined || i.n === n)); if (g.menu.sel < 0) return false; __press('Enter'); __step(3); return true; };
  window.__bay = () => { __render(); const g = __game, zs = g.zone; return { floor: g.floor && g.floor.n, zone: zs && zs.id, idx: zs && zs.idx, cleared: !!(zs && zs.cleared), state: g.state, teach: g.teach, camX: Math.round(g.cam.x), box: zs && zs.def.box, kitX: Math.round(g.player.x), meter: +g.slow.meter.toFixed(2), alive: g.enemies.filter((e) => !e.dead && e.zone === (zs && zs.id)).length, gateShut: !!(zs && zs.gateSaved), run: window.__scores.S.run }; };
  // clear the bay (men down), then walk Kit into the next bay's trigger
  window.__clearBay = () => { const g = __game, zs = g.zone; for (const e of g.enemies) if (e.zone === zs.id) e.dead = true; __step(3); const nx = zs.def.next; g.player.x = (nx.x0 + nx.x1) / 2; g.player.y = 240; g.player.vx = 0; __step(4); };
});
await page.goto(base + 'index.html?test&saves&scoresmock');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('sandy-player', JSON.stringify({ name: 'KITFAN', token: 'x'.repeat(48) })); });
await page.goto(base + 'index.html?test&saves&scoresmock');
await page.waitForFunction(() => window.__game && window.__step && window.__scores);
await page.evaluate(() => __step(5));

// 1. NEW GAME starts training, untimed
let b = await page.evaluate(() => { __pick('new'); __step(40); return __bay(); });
check('NEW GAME starts in training, bay 1 of 6, with no leaderboard run opened', b.floor === 0 && b.zone === '0-1' && b.state === 'play' && !b.run, b);
check('bay 1 teaches the swing: CLICK, slash toward the cursor', /^1\/6 CLICK SLASH/.test(b.teach || ''), b.teach);
check('the camera holds on the bay (one screen) and its gate is shut while its man lives', b.camX >= b.box.x0 && b.camX + 480 <= b.box.x1 + 1 && b.gateShut && b.alive === 1, b);
await page.screenshot({ path: path.join(out, 'bay1.png') });

// 2. a real slash (mouse) kills the man in bay 1
const kill = await page.evaluate(() => {
  const g = __game, p = g.player, e = g.enemies.find((q) => q.zone === '0-1' && !q.dead);
  p.x = e.x - 16; p.y = e.y; p.vx = 0; p.graceT = 1; __step(1); p.slashCD = 0;
  const c = document.getElementById('game'), r = c.getBoundingClientRect(), o = { clientX: r.left + (e.x + 10 - g.cam.x) / 480 * r.width, clientY: r.top + (e.y - 8 - g.cam.y) / 270 * r.height, button: 0, bubbles: true };
  c.dispatchEvent(new MouseEvent('mousemove', o)); c.dispatchEvent(new MouseEvent('mousedown', o)); window.dispatchEvent(new MouseEvent('mouseup', o));
  __step(20); return { dead: e.dead, bay: __bay() };
});
check('a real slash kills him, the bay clears and its lesson line goes', kill.dead && kill.bay.cleared && !kill.bay.gateShut && kill.bay.teach === null, kill);

// 3. walk through every bay: each has its own lesson; the camera moves to it
const seen = [];
for (let i = 0; i < 5; i++) {
  const s = await page.evaluate(() => { __clearBay(); __step(120); return __bay(); }); // the camera eases over
  seen.push(s);
  if (i === 2) await page.screenshot({ path: path.join(out, 'bay4-sandevistan.png') });
}
check('the bays come in order 2..6', seen.map((s) => s.zone).join() === '0-2,0-3,0-4,0-5,0-6', seen.map((s) => s.zone));
check('each bay has its own lesson line', seen[0].teach.includes('CLICK') && /BULLET BACK/.test(seen[1].teach) && /HOLD SHIFT SLOW TIME/.test(seen[2].teach) && /HOLD SHIFT .*THREE/.test(seen[3].teach) && /SHIFT \+ CLICK/.test(seen[4].teach), seen.map((s) => s.teach));
check('the camera moves to each bay and holds there (within 8 px while it eases)', seen.every((s) => s.camX >= s.box.x0 - 8 && s.camX + 480 <= s.box.x1 + 1), seen.map((s) => [s.camX, s.box.x0]));
check('every bay starts with a full Sandevistan meter', seen.every((s) => s.meter === 1), seen.map((s) => s.meter));

// 4. a death restarts only that bay, Kit at its start, meter full
const death = await page.evaluate(() => {
  const g = __game; g.slow.meter = 0.1; g.player.x += 120; __step(2);
  __killKit({ type: 'caught', by: { kind: 'thug', x: g.player.x + 10, y: g.player.y } });
  let n = 0; while (g.state !== 'play' && n < 400) { __step(1); n++; }
  __step(5); return __bay();
});
check('a death restarts the same bay: Kit back at its start, men back, meter full', death.zone === '0-6' && death.kitX < death.box.x0 + 60 && death.alive === 2 && death.meter === 1 && death.state === 'play', death);

// 5. out of the last bay: stage 1, timed, with a leaderboard run
const st1 = await page.evaluate(() => { __clearBay(); __step(40); return __bay(); });
check('clearing the last bay goes straight to stage 1 (no results card), and stage 1 opens a leaderboard run', st1.floor === 1 && st1.zone === '1-1' && st1.state === 'play' && st1.run && st1.run.stage === 1, st1);

// 6. Level Select, pause, Continue
const menu = await page.evaluate(() => { const g = __game; g.state = 'title'; g.menu = { page: 'levels', sel: 0 }; return __menuItems().slice(0, 2).map((i) => i.s + ':' + i.n); });
check('Level Select lists TRAINING first, then stage 1', menu.join() === 'TRAINING:0,GOM MARKET:1', menu);
const skip = await page.evaluate(() => {
  __pick('floor', 0, 'levels'); __step(20); const before = __bay();
  const g = __game; g.paused = true; __step(1); g.pauseSel = 2; __press('Enter'); __step(5); return { before, after: __bay() };
});
check('in training the pause menu offers SKIP TRAINING, which goes to stage 1', skip.before.floor === 0 && skip.after.floor === 1 && skip.after.state === 'play', skip);
const cont = await page.evaluate(() => {
  __pick('floor', 0, 'levels'); __step(20);
  const g = __game; g.paused = true; g.pauseSel = 3; __press('Enter'); __step(3); // quit to menu
  const it = __menuItems(); const c = it.find((i) => i.id === 'continue');
  __pick('continue'); __step(20); return { off: !!c.off, bay: __bay() };
});
check('quitting mid-training leaves CONTINUE on, and it resumes training', !cont.off && cont.bay.floor === 0, cont);

// 7. Shift is the Sandevistan key; Q no longer is
const keys = await page.evaluate(() => {
  const g = __game; g.slow.meter = 1; g.slow.lock = false;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' })); __step(4); const q = g.slow.on; window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ' })); __step(4);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' })); __step(4); const sh = g.slow.on; window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft' })); __step(4);
  return { q, sh };
});
check('holding Q does nothing; holding Shift runs the Sandevistan', keys.q === false && keys.sh === true, keys);
// 8. no replays in training. Stages keep
// theirs (e2e-stages runs every stage with &replays and counts one per section). Same walk as e2e-stages.
await page.goto(base + 'dist/index.html?play&test&replays&zone=0-1'); await page.waitForFunction(() => window.__game && window.__step && __game.zone);
const rp = await page.evaluate(() => {
  const g = __game, seen = []; let replays = 0, tape = false;
  for (let k = 0; k < 12 && g.state === 'play' && g.floor.n === 0; k++) {
    const z = g.zone; seen.push(z.id);
    __step(25);
    if (k === 1) { __killKit({ type: 'caught', by: { kind: 'thug', x: g.player.x + 10, y: g.player.y } }); let n = 0; while (g.state !== 'play' && n < 400) { tape = tape || !!g.tape; __step(1); n++; } __step(25); }
    for (const e of g.enemies) if (e.zone === z.id) e.dead = true;
    __step(3);
    const nx = z.def.next, p = g.player; p.x = (nx.x0 + nx.x1) / 2; p.y = nx.y1 - 2; p.vx = 0; p.vy = 0;
    for (let i = 0; i < 90 && g.zone === z && g.state === 'play' && !g.sceneReplay; i++) __step(1);
    if (g.state === 'replay' || g.sceneReplay || g.replay) replays++;
    for (let i = 0; i < 90 && g.state === 'door'; i++) __step(1);
  }
  return { seen, replays, tape, kept: (g.floor.n === 0 && g.floor.replays.length) || 0, floor: g.floor.n, zone: g.zone && g.zone.id, state: g.state };
});
check('with replays on, no training bay plays a replay, and the walk ends in stage 1', rp.replays === 0 && rp.seen.join() === '0-1,0-2,0-3,0-4,0-5,0-6' && rp.floor === 1 && rp.state === 'play', rp);
check('a death in training plays no backward replay of the try', rp.tape === false, rp);
check('no page errors', errors.length === 0, errors.slice(0, 5));
await browser.close(); server.close();
if (checks < MIN_CHECKS) { fails++; console.log(`FAIL  only ${checks} checks ran (< ${MIN_CHECKS})`); }
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
process.exit(fails ? 1 : 0);
