// Skyline (district k) human-like playthrough: for each room, start at the arrival entry with the moves a real
// player has (all of them, no ?all), press real Playwright keys with ~0.25 s reactions between decisions, and reach
// every exit on the critical path. Asserts the room id after the exit, the game state, and that Kit was never caught.
// Usage: PW=/opt/node-tools/node_modules/playwright/index.js node tools/e2e-k.mjs [filter]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const shots = process.env.SHOTS || path.join(root, 'test-results', 'e2e-k');
fs.mkdirSync(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const TRACE = !!process.env.TRACE;

const REACT = 15; // frames at 60 fps: a typical human reaction time of 0.25 s
const P = () => {
  const p = __game.player;
  return { x: Math.round(p.x), y: Math.round(p.y), vx: Math.round(p.vx), vy: Math.round(p.vy), gr: p.grounded, wall: p.wallDir, g: !!p.grapple, st: +p.stamina.toFixed(2),
    room: __game.room.id, state: __game.state, caught: !!p.caught, coins: __game.coins, perf: (window.__perf && window.__perf.frameTimes || []).length };
};
async function session(query) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?play&test&' + query);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  let caughtEver = false;
  const held = new Set();
  const S = {
    page, errors, held,
    get caughtEver() { return caughtEver; },
    async step(n = 1) {
      for (let i = 0; i < n; i++) {
        const c = await page.evaluate(() => { window.__step(1); return __game.state === 'caught' || __game.player.caught; });
        if (c) caughtEver = true;
      }
    },
    p: () => page.evaluate(P),
    down: async (...ks) => { for (const k of ks) if (!held.has(k)) { held.add(k); await page.keyboard.down(k); } },
    up: async (...ks) => { for (const k of ks) if (held.has(k)) { held.delete(k); await page.keyboard.up(k); } },
    release: async () => { for (const k of [...held]) await S.up(k); },
    tap: async (k, frames = 3) => { await page.keyboard.down(k); await S.step(frames); await page.keyboard.up(k); },
    react: () => S.step(REACT),
    // step until cond(p) holds; returns the state (or null after max frames)
    async until(cond, max = 300, label = '') {
      for (let i = 0; i < max; i++) {
        await S.step(1);
        const p = await S.p();
        if (TRACE && (i % 10 === 0 || process.env.TRACE === '2')) console.log('   ', label, JSON.stringify(p));
        if (cond(p)) return p;
        if (p.room !== S.room0) return p; // left the room: let the caller check where
      }
      const p = await S.p();
      throw new Error(`timeout: ${label} at ${JSON.stringify(p)}`);
    },
    // a human click on a world point (about 70 ms)
    click: async (wx, wy) => {
      const c = await page.evaluate(() => __game.cam);
      await page.mouse.move((wx - c.x) * 2, (wy - c.y) * 2); await S.step(2);
      await page.mouse.down(); await S.step(4); await page.mouse.up();
    },
    shot: (n) => page.screenshot({ path: path.join(shots, n + '.png') }),
  };
  S.room0 = (await S.p()).room;
  return S;
}
// Jump: Space held for `frames` (a full jump is ~18 frames), optional dash part-way through.
async function jump(S, frames = 18, dashAt = -1, dashKeys = []) {
  await S.down('Space');
  for (let i = 0; i < frames; i++) {
    if (i === dashAt) { await S.down(...dashKeys); await S.tap('ShiftLeft', 2); }
    await S.step(1);
  }
  await S.up('Space');
}
// Climb a wall in direction dir (-1 left, 1 right) until Kit stands on top (grounded above `topY`).
async function climbOver(S, dir, topY, label) {
  const side = dir < 0 ? 'ArrowLeft' : 'ArrowRight';
  await S.down(side);
  await jump(S, 16);
  return climbUp(S, dir, topY, label);
}
async function climbUp(S, dir, topY, label, lip = 30) {
  const side = dir < 0 ? 'ArrowLeft' : 'ArrowRight';
  await S.down(side, 'ArrowUp');
  // climb; on a tall wall, climb-jump to save grip. At the lip the ledge mantle pops Kit on top, and a player lets
  // go of the stick so the pop doesn't carry Kit off the far side of a narrow top (the mast).
  for (let i = 0; i < 12; i++) {
    const p = await S.until((q) => (q.gr && q.y <= topY + 1) || (q.wall === 0 && q.y <= topY + 2) || (q.wall === dir && q.vy === -48 && q.y - topY > 40 && q.st > 0.4), 240, label);
    if (p.gr && p.y <= topY + 1) { await S.up('ArrowUp'); return p; }
    if (p.wall === 0 && p.y <= topY + 2) { // the ledge mantle popped Kit up: let go of the stick, like a player, and land
      await S.release();
      return S.until((q) => q.gr, 60, label + ' (mantle landing)');
    }
    if (p.room !== S.room0) return p;
    await S.up('ArrowUp'); await S.tap('Space', 16); await S.down('ArrowUp');
    await S.step(4);
  }
  throw new Error('climb never got over the lip: ' + label);
}

const filter = process.argv[2];
const results = [];
async function scenario(name, query, fn) {
  if (filter && !name.includes(filter)) return;
  const S = await session(query);
  let r;
  const t0 = Date.now();
  try { r = await fn(S); } catch (e) { r = { pass: false, detail: { error: String(e.message || e) } }; await S.shot(name.replace(/\W+/g, '-') + '-fail'); }
  if (S.errors.length) r = { pass: false, detail: { ...r.detail, errors: S.errors } };
  if (S.caughtEver) r = { pass: false, detail: { ...r.detail, caught: true } };
  r.detail.sec = Math.round((Date.now() - t0) / 1000);
  results.push({ name, ...r });
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(r.detail)}`);
  await S.page.close();
}
const arrived = (p, room) => p.room === room && p.state === 'play' && !p.caught;

// ---------------- k1 Tank Roofs: east entry -> west over the roofs -> up the chimney -> k2 ----------------
await scenario('k1: east roof to the chimney exit (to k2)', 'room=k1&entry=1', async (S) => {
  let p = await S.p();
  const start = p;
  await S.react();
  // 1. run west, jump the 10-wide gap up onto the tank roof with a dash
  await S.down('ArrowLeft');
  await S.until((q) => q.x < 1532, 200, 'run to the arrival roof edge');
  await jump(S, 18, 12, ['ArrowLeft', 'ArrowUp']);
  await S.up('ArrowUp');
  p = await S.until((q) => q.gr, 120, 'land on the tank roof');
  if (p.y !== 376) throw new Error('missed the tank roof: ' + JSON.stringify(p));
  await S.react();
  // 2. up the tank's leg and onto the tank (the coin up there)
  await S.until((q) => q.x < 1410, 60, 'run to the tank');
  p = await climbOver(S, -1, 288, 'climb onto the tank');
  await S.react();
  // 3. run off the tank west, dash across the 14-wide drop onto the enforcer's roof
  await S.until((q) => q.x < 1350, 60, 'run to the tank edge');
  await jump(S, 18, 14, ['ArrowLeft']);
  p = await S.until((q) => q.gr, 160, 'land on the enforcer roof');
  if (p.y !== 416) throw new Error('missed the enforcer roof: ' + JSON.stringify(p));
  // 4. up the two 11-row steps of the big tenement
  await S.until((q) => q.x < 1048, 120, 'run to the step');
  p = await climbOver(S, -1, 328, 'climb the first step');
  await S.react();
  p = await climbOver(S, -1, 240, 'climb the tenement');
  await S.react();
  // 5. run across the lookout's roof, jump + dash to the antenna mast, climb it
  await S.down('ArrowLeft');
  await S.until((q) => q.x < 842, 160, 'run to the west edge');
  // (with the ledge mantle Kit may pop straight onto the mast top mid-jump: stop there like a player would)
  await S.down('Space');
  for (let i = 0; i < 40; i++) {
    if (i === 10) await S.tap('ShiftLeft', 2);
    await S.step(1); p = await S.p();
    if (i >= 18) await S.up('Space');
    if ((p.gr && p.y <= 161) || p.wall === -1) break;
  }
  await S.up('Space');
  if (p.gr && p.y <= 161) { await S.release(); }
  else p = await climbUp(S, -1, 160, 'grab and climb the mast');
  if (!(p.gr && p.y <= 161)) throw new Error('not on the mast top: ' + JSON.stringify(p));
  await S.react();
  // 6. leap west off the mast onto the billboard roof, drop to the passage floor
  await S.down('ArrowLeft');
  await S.until((q) => q.x < 726, 40, 'mast top edge');
  await jump(S, 18, 10, ['ArrowLeft']);
  p = await S.until((q) => q.gr, 160, 'land on the billboard roof');
  await S.react();
  await S.until((q) => q.gr && q.y === 320, 200, 'drop into the passage');
  await S.react();
  // 7. the passage guard: dash through him to swipe his wallet (he's dazed, Kit runs on)
  p = await S.until((q) => q.x < 140, 260, 'run through the passage');
  // 8. up the chimney: wall-jump between the tenement and the arcade block, then up and out
  await S.react();
  for (let hop = 0; hop < 30; hop++) {
    p = await S.p();
    if (p.room !== 'k1') break;
    if (p.gr && p.y <= 49) { // on top of the arcade block: jump and up-dash into the exit
      await S.release(); await S.down('ArrowLeft'); await S.step(4);
      await jump(S, 18, 12, ['ArrowUp']); await S.release();
      await S.until((q) => q.room !== 'k1' || q.gr, 120, 'up into the exit');
      continue;
    }
    // jump toward the wall Kit is not touching
    const toRight = p.wall === -1 || (p.wall === 0 && p.x < 116);
    await S.release();
    await S.down(toRight ? 'ArrowRight' : 'ArrowLeft');
    if (p.wall || p.gr) await jump(S, 14);
    await S.until((q) => q.room !== 'k1' || q.wall !== 0 || q.gr, 80, 'hop ' + hop);
    await S.step(5); // a human-rhythm pause on the wall
  }
  await S.release();
  p = await S.until((q) => q.room !== 'k1', 120, 'leave k1');
  await S.step(30);
  p = await S.p();
  return { pass: arrived(p, 'k2'), detail: { from: [start.x, start.y], room: p.room, state: p.state, coins: p.coins } };
});


// Swing helper: on a rope, pump toward dir; let go (Space) once Kit is past the anchor and rising, then react and
// click the next sign in the air (or nothing, to fly to a ledge).
async function swingTo(S, anchor, dir, next, label, releaseDx = 24) {
  // pump like a player: hold the way Kit is already swinging, switch at each end, until the swing is big enough
  await S.release();
  let p = await S.p();
  for (let i = 0; i < 400; i++) {
    const want = Math.abs(p.vx) < 5 ? dir : Math.sign(p.vx);
    const key = want > 0 ? 'ArrowRight' : 'ArrowLeft';
    if (!S.held.has(key)) { await S.release(); await S.down(key); }
    await S.step(1);
    p = await S.p();
    if (TRACE && i % 10 === 0) console.log('   ', label, 'swing', JSON.stringify(p));
    if (!p.g) break;
    if ((p.x - anchor.x) * dir > releaseDx && p.vy < 0 && p.vx * dir > 120) break;
  }
  if (p.g === true && !((p.x - anchor.x) * dir > releaseDx)) throw new Error('swing never built up: ' + label + ' ' + JSON.stringify(p));
  await S.release(); await S.down(dir > 0 ? 'ArrowRight' : 'ArrowLeft');
  await S.tap('Space', 4);
  if (!next) return S.p();
  await S.step(8);
  await S.click(next.x, next.y);
  return S.until((q) => q.g, 40, label + ' hook ' + next.x);
}
const S_ = (tx, ty) => ({ x: tx * 8 + 4, y: ty * 8 + 4 });

// ---------------- k2 Sign Forest: up from the Tank Roofs hole -> stump -> the sign line east -> exit 2 (k3) --------
await scenario('k2: from the hole up the sign line to the high east exit (to k3)', 'room=k2&entry=1', async (S) => {
  let p = await S.p();
  const start = p;
  await S.react();
  // 1. walk west to the edge of the live wires, jump + dash across them onto the last stump's face, climb it
  await S.down('ArrowLeft');
  await S.until((q) => q.x < 1214, 300, 'walk to the wires');
  await jump(S, 18, 6, ['ArrowLeft', 'ArrowUp']);
  p = await climbUp(S, -1, 624, 'climb the east stump');
  await S.release(); await S.react();
  // 2. jump and hook the sign above-left, swing east along the line, let go onto the high ledge
  await S.down('ArrowLeft'); await S.step(2); await S.up('ArrowLeft');
  await jump(S, 12);
  await S.click(S_(132, 58).x, S_(132, 58).y);
  p = await S.until((q) => q.g, 30, 'hook 132,58');
  p = await swingTo(S, S_(132, 58), 1, S_(150, 50), 'from 132,58');
  p = await swingTo(S, S_(150, 50), 1, S_(168, 44), 'from 150,50');
  p = await swingTo(S, S_(168, 44), 1, null, 'from 168,44', 30);
  await S.release(); await S.down('ArrowRight');
  p = await S.until((q) => q.room !== 'k2' || (q.gr && q.y === 440), 200, 'land on the ledge');
  p = await S.until((q) => q.room !== 'k2', 200, 'walk into the exit');
  await S.release();
  await S.step(30);
  p = await S.p();
  return { pass: arrived(p, 'k3'), detail: { from: [start.x, start.y], room: p.room, state: p.state, coins: p.coins } };
});

// ---------------- k3 Crane Yard: west roof -> crane A -> jib A -> jib B -> exits ----------------
async function k3ToJibB(S) {
  await S.react();
  // 1. run off the arrival roof, jump + dash across the yard to crane tower A, climb it onto jib A
  await S.down('ArrowRight');
  await S.until((q) => q.x > 112, 200, 'run to the roof edge');
  await jump(S, 18, 10, ['ArrowRight']);
  await S.until((q) => q.wall === 1, 120, 'grab crane tower A');
  await climbUp(S, 1, 160, 'climb tower A');
  await S.react();
  // 2. run out along jib A, leap the gap down onto jib B
  await S.release(); await S.down('ArrowRight');
  await S.until((q) => q.x > 792, 300, 'run along jib A');
  await jump(S, 12);
  const p = await S.until((q) => q.gr, 160, 'land on jib B');
  if (p.y !== 240) throw new Error('missed jib B: ' + JSON.stringify(p));
  return p;
}

async function k3PastEnforcer(S) {
  let p;
  // 3. along jib B past the enforcer: dash through him (a non-chasing guard is dazed), on to the jib's east end
  await S.release(); await S.down('ArrowRight');
  for (let i = 0; i < 600; i++) {
    await S.step(1); p = await S.p();
    if (p.x > 1590 || p.room !== 'k3') break;
    const e = await S.page.evaluate(() => { const k = __game.player; const e = __game.enemies.find((q) => !q.dazed && Math.abs(q.y - k.y) < 20 && q.x > k.x); return e ? Math.round(e.x - k.x) : null; });
    if (e !== null && e < 46 && e > 20) { await S.tap('ShiftLeft', 2); await S.step(10); }
  }
  return p;
}

await scenario('k3: crane yard to the gangway and the Triad exit (to t1)', 'room=k3&entry=1', async (S) => {
  const start = await S.p();
  let p = await k3ToJibB(S);
  await S.react();
  p = await k3PastEnforcer(S);
  // 4. off the end: jump, hook the lamp at 205,40 in the fall, swing east and let go onto the gangway step
  await jump(S, 10);
  await S.click(S_(205, 40).x, S_(205, 40).y);
  p = await S.until((q) => q.g, 40, 'hook 205,40');
  p = await swingTo(S, S_(205, 40), 1, null, 'from 205,40', 40);
  await S.release(); await S.down('ArrowRight');
  p = await S.until((q) => q.gr || q.wall === 1, 200, 'land on the gangway or grab it');
  // 5. up the gangway's tall step and out east to the Triad Tower
  if (p.y > 256) p = await climbUp(S, 1, 256, 'climb the gangway');
  await S.release(); await S.down('ArrowRight');
  p = await S.until((q) => q.room !== 'k3', 300, 'walk into the Triad exit');
  await S.release(); await S.step(30);
  p = await S.p();
  return { pass: arrived(p, 't1'), detail: { from: [start.x, start.y], room: p.room, state: p.state, coins: p.coins } };
});

await scenario('k3: crane yard down the Stacks hole (to s4)', 'room=k3&entry=1', async (S) => {
  const start = await S.p();
  let p = await k3ToJibB(S);
  await S.react();
  // walk off the east end of jib B: it hangs right over the hole in the Stacks roof
  p = await k3PastEnforcer(S);
  await S.down('ArrowRight'); await S.step(6); await S.release();
  // land on the Stacks roof, walk to the hole, drop through the grate
  p = await S.until((q) => q.gr || q.room !== 'k3', 300, 'land on the Stacks roof');
  if (p.room !== 'k3') { await S.step(30); p = await S.p(); return { pass: arrived(p, 's4'), detail: { from: [start.x, start.y], room: p.room, state: p.state } }; }
  const hx = 204 * 8;
  await S.down(p.x < hx ? 'ArrowRight' : 'ArrowLeft');
  await S.until((q) => Math.abs(q.x - hx) < 16 || q.room !== 'k3', 200, 'walk to the hole');
  await S.release();
  p = await S.until((q) => q.gr || q.room !== 'k3', 120, 'settle on the grate');
  if (p.room === 'k3') { await S.down('ArrowDown'); await S.tap('Space', 3); await S.up('ArrowDown'); }
  p = await S.until((q) => q.room !== 'k3', 120, 'drop into the Stacks');
  await S.step(30);
  p = await S.p();
  return { pass: arrived(p, 's4'), detail: { from: [start.x, start.y], room: p.room, state: p.state, coins: p.coins } };
});

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every((r) => r.pass) ? 0 : 1);
