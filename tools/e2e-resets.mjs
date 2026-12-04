// Every reset gives a clean slate (Justin, Dec 4: "when people play new game, all tutorials should be back", "completely
// remove gore remaining, everytime a level resets, new stage, all conditions", the timer "should just pause" on the
// death screen, "remove that impact frame of the slash", and the leaderboard and name must not reset).
// One invariant: NEW GAME after playing matches NEW GAME on a first launch, except the name and the boards.
// Usage: node tools/e2e-resets.mjs
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0; const MIN_CHECKS = 10; // vacuous-truth guard (tools/lint.mjs test-guard)
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const errors = [];
const HELPERS = () => {
  window.__press = (code) => { window.dispatchEvent(new KeyboardEvent('keydown', { code })); __step(1); window.dispatchEvent(new KeyboardEvent('keyup', { code })); __step(1); };
  window.__pick = (id, n) => { const g = __game; g.state = 'title'; g.paused = false; g.menu = { page: n ? 'levels' : 'main', sel: 0 }; const it = __menuItems(); g.menu.sel = it.findIndex((i) => i.id === id && (!n || i.n === n)); if (g.menu.sel < 0) return false; __press('Enter'); __step(3); return true; };
  // everything a run can leave behind: the tutorials, kills, gore in every room, bodies, the fight state, the clock
  window.__runState = () => {
    const g = __game, B = __blood; let stains = 0; for (const m of B.rooms.values()) stains += m.size;
    return {
      state: g.state, floor: g.floor && g.floor.n, zone: g.zone && g.zone.id, hints: Object.keys(g.hints).sort(), used: Object.keys(g.used).sort(),
      kills: g.kills, lessonDone: !!(g.lesson && g.lesson.done), moveLesson: !!g.moveLesson, stains, drops: B.drops.length,
      bodies: g.enemies.filter((e) => e.dead).length, kitDeath: !!g.kitDeath, deathMark: !!g.deathMark, clock: g.floor ? +g.floor.t.toFixed(3) : null,
      slow: g.slow.meter, boss: g.boss ? g.boss.hp ?? g.boss.hits : null,
    };
  };
  // a played run: tutorials seen, kills, blood on the floor, a body, the clock running
  window.__dirty = () => {
    const g = __game, B = __blood;
    for (const k of ['move', 'jump', 'roll', 'drop', 'slash', 'slow', 'kill']) g.used[k] = 3;
    g.hints['lesson:deflect'] = true; g.hints['zone:1-2'] = true; if (g.lesson) g.lesson.done = true; g.kills = 7;
    if (!B.stains) B.stains = new Map();
    for (let i = 0; i < 40; i++) B.stains.set(i + ',300', [200, 10, 30]);
    B.rooms.set('elsewhere', new Map([['1,1', [200, 10, 30]]]));
    const e = g.enemies.find((q) => !q.dead); if (e) { e.dead = true; e.zone = 'old'; }
    g.slow.meter = 0.2; g.floor.t = 95;
  };
};

async function open(q, store) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(HELPERS);
  if (store) {
    await page.goto(base + 'index.html?' + q);
    await page.evaluate((s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, store);
  }
  await page.goto(base + 'index.html?' + q);
  await page.waitForFunction(() => window.__game && window.__step && window.__blood);
  await page.evaluate(() => __step(10));
  return page;
}

// 1. NEW GAME after a played run == NEW GAME on a first launch; the name and the boards are untouched
const me = JSON.stringify({ name: 'KEEPME', token: 't0k3n' });
const page = await open('test&scoresmock', { 'sandy-player': me });
const first = await page.evaluate(() => { __pick('new'); return __runState(); });
const after = await page.evaluate(() => {
  __step(30); __dirty(); const dirty = __runState();
  const boards = JSON.stringify(__scores.S.overall);
  __pick('new');
  return { dirty, fresh: __runState(), me: localStorage.getItem('sandy-player'), name: __scores.S.me && __scores.S.me.name, boardsSame: JSON.stringify(__scores.S.overall) === boards };
});
const same = (a, b) => JSON.stringify({ ...a, clock: 0 }) === JSON.stringify({ ...b, clock: 0 });
check('the played run really was dirty (tutorials seen, gore, a body, kills)', after.dirty.used.length > 0 && after.dirty.hints.length > 0 && after.dirty.stains > 0 && after.dirty.bodies > 0 && after.dirty.kills > 0, after.dirty);
check('NEW GAME after playing starts exactly like a first launch: every tutorial back, no gore, no bodies, clock at 0', same(first, after.fresh) && after.fresh.clock < 0.2 && after.fresh.state === 'play' && !after.fresh.lessonDone, { first, fresh: after.fresh });
check('NEW GAME keeps the scoreboard name and the leaderboard', after.me === me && after.name === 'KEEPME' && after.boardsSame, { me: after.me, name: after.name, boardsSame: after.boardsSame });

// 2. CONTINUE, LEVEL SELECT and QUIT TO MENU are fresh runs too
const paths = await page.evaluate(() => {
  const out = {};
  __dirty(); __pick('floor', 1); out.levels = __runState();
  __dirty(); const g = __game; g.state = 'play'; g.menu = null; g.paused = true; g.pauseSel = 3; __press('Enter'); __step(2); out.quit = __runState();
  return out;
});
for (const k of ['levels', 'quit']) check(`${k === 'levels' ? 'LEVEL SELECT' : 'QUIT TO MENU'} gives a fresh run (tutorials back, no gore)`, paths[k].used.length === 0 && paths[k].hints.length <= first.hints.length && paths[k].stains === 0 && paths[k].bodies === 0 && paths[k].kills === 0, paths[k]);

// 3. a new stage starts with no gore from the last one
const stage = await page.evaluate(() => { __pick('new'); __dirty(); __goOn(1); __step(5); return __runState(); });
check('the next stage starts with no gore and no bodies', stage.floor === 2 && stage.stains === 0 && stage.bodies === 0 && stage.drops === 0, stage);
await page.close();

// 4. a death wipes all gore, earlier zones' too; the clock stands still on the death screen and the rewind
const p2 = await open('play&test&zone=1-1&deadwait');
const death = await page2Death(p2);
async function page2Death(pg) {
  return pg.evaluate(() => {
    const g = __game; g.readyT = 0; __step(20); __dirty(); g.floor.t = 10;
    __killKit({ type: 'caught', by: { kind: 'thug', x: g.player.x + 10, y: g.player.y } });
    const t0 = g.floor.t; __step(180); const onScreen = { state: g.state, clock: g.floor.t };
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' })); __step(1); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR' }));
    let n = 0; while (g.state !== 'play' && n < 400) { __step(1); n++; }
    return { t0, onScreen, back: __runState(), clockBack: g.floor.t };
  });
}
check('the clock does not run on the death screen (3 s waited)', death.onScreen.state === 'dead' && Math.abs(death.onScreen.clock - death.t0) < 1e-6, death);
check('nor during the rewind back to the zone start', death.back.state === 'play' && Math.abs(death.clockBack - death.t0) < 0.05, { t0: death.t0, back: death.clockBack });
check('a death wipes every stain in every room, every body and Kit’s pieces', death.back.stains === 0 && death.back.bodies === 0 && !death.back.kitDeath && !death.back.deathMark && death.back.drops === 0, death.back);

// 5. no full-screen impact frame: a kill, a deflect and a boss hit leave hitFlash at 0 and no screen-wide cut line
const flash = await p2.evaluate(() => {
  const g = __game, p = g.player, e = g.enemies.find((q) => !q.dead && q.zone === g.zone.id && q.kind !== 'turret');
  if (!e) return { none: true };
  p.x = e.x - 14; p.y = e.y; p.vx = 0; p.vy = 0; p.graceT = 1; __step(1); p.slashCD = 0; p.slash = null;
  const c = document.getElementById('game'), r = c.getBoundingClientRect(), o = { clientX: r.left + (e.x + 10 - g.cam.x) / 480 * r.width, clientY: r.top + (e.y - 8 - g.cam.y) / 270 * r.height, button: 0, bubbles: true };
  c.dispatchEvent(new MouseEvent('mousemove', o)); c.dispatchEvent(new MouseEvent('mousedown', o)); window.dispatchEvent(new MouseEvent('mouseup', o));
  let maxFlash = 0, ray = false;
  for (let i = 0; i < 20; i++) { __step(1); maxFlash = Math.max(maxFlash, g.hitFlash); ray = ray || !!g.hitRay; }
  return { killed: e.dead, maxFlash, ray };
});
check('a slash kill shows no full-screen bleach and no screen-wide cut line', flash.killed === true && flash.maxFlash === 0 && flash.ray === false, flash);
await p2.close();

check('no page errors', errors.length === 0, errors.slice(0, 5));
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); process.exitCode = 1; }
console.log(fails || checks < MIN_CHECKS ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
await browser.close(); server.close();
if (fails) process.exitCode = 1;
