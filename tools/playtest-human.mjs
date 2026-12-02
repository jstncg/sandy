// Human-like playtests. The other suites press keys with frame-perfect timing and aim; real players don't.
// These play with reaction delays (~0.25 s), sloppy mouse aim, quick taps instead of perfect holds, and they
// MEASURE the movement numbers that docs/MOVEMENT.md promises. Usage: PW=... node tools/playtest-human.mjs [filter]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const shots = process.env.SHOTS || path.join(root, 'test-results', 'human');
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

const REACT = 15; // frames: a typical human reaction time of 0.25 s
async function session(query) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?play&test&' + query);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  const S = {
    page, errors,
    step: (n) => page.evaluate((k) => window.__step(k), n),
    g: (fn, a) => page.evaluate(fn, a),
    down: (k) => page.keyboard.down(k), up: (k) => page.keyboard.up(k),
    tap: async (k, frames = 4) => { await page.keyboard.down(k); await S.step(frames); await page.keyboard.up(k); },
    click: async (wx, wy) => { // a quick human click (about 70 ms), at a world point
      const c = await page.evaluate(() => __game.cam);
      await page.mouse.move((wx - c.x) * 2, (wy - c.y) * 2); await S.step(1);
      await page.mouse.down(); await S.step(4); await page.mouse.up();
    },
    shot: (n) => page.screenshot({ path: path.join(shots, n + '.png') }),
  };
  return S;
}
const P = () => { const p = __game.player; return { x: p.x, y: p.y, vx: p.vx, vy: p.vy, gr: p.grounded, g: !!p.grapple, dashes: p.dashes, room: __game.room.id, state: __game.state, caught: p.caught }; };
async function until(S, cond, max = 600) { for (let i = 0; i < max; i++) { await S.step(1); const p = await S.g(P); if (cond(p, i)) return { p, frames: i + 1 }; } return { p: await S.g(P), frames: max }; }

const filter = process.argv[2];
const results = [];
async function scenario(name, query, fn) {
  if (filter && !name.includes(filter)) return;
  const S = await session(query);
  let r;
  try { r = await fn(S); } catch (e) { r = { pass: false, detail: { error: String(e) } }; }
  if (S.errors.length) r = { pass: false, detail: { ...r.detail, errors: S.errors } };
  results.push({ name, ...r });
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(r.detail)}`);
  await S.page.close();
}
const clear = () => { __game.enemies.length = 0; };

// ---------- measured movement numbers (docs/MOVEMENT.md) ----------
await scenario('measure: full jump height and running jump distance', 'room=market&x=520', async (S) => {
  await S.g(clear); await S.step(10);
  const y0 = (await S.g(P)).y;
  await S.down('Space');
  let top = y0; await until(S, (p) => { top = Math.min(top, p.y); return p.vy > 0; });
  await S.up('Space'); await until(S, (p) => p.gr);
  await S.down('ArrowRight'); await until(S, (p) => p.vx >= 127, 60);
  const x0 = (await S.g(P)).x; await S.down('Space');
  const land = await until(S, (p, i) => i > 3 && p.gr);
  await S.up('Space'); await S.up('ArrowRight');
  const h = y0 - top, d = land.p.x - x0;
  return { pass: h >= 38 && h <= 48 && d >= 70 && d <= 95, detail: { jumpHeight: +h.toFixed(1), runJump: +d.toFixed(1) } };
});

await scenario('measure: dash distance, up-dash height, dash refills on landing', 'room=market&x=520', async (S) => {
  await S.g(() => { __game.enemies.length = 0; __game.player.abilities.dash = true; }); await S.step(10);
  const x0 = (await S.g(P)).x;
  await S.tap('ShiftLeft', 2);
  const r = await until(S, (p) => Math.abs(p.vx) < 1, 120);
  const dash = r.p.x - x0;
  // jump, then up-dash at the top
  const y0 = r.p.y; await S.down('Space');
  await until(S, (p) => p.vy > -20); await S.down('ArrowUp'); await S.tap('ShiftLeft', 2); await S.up('ArrowUp'); await S.up('Space');
  let top = y0; await until(S, (p) => { top = Math.min(top, p.y); return p.vy > 0; });
  const mid = await S.g(P);
  const landed = await until(S, (p) => p.gr);
  await S.step(3);
  const after = await S.g(P);
  return { pass: dash >= 40 && dash <= 70 && y0 - top >= 64 && mid.dashes === 0 && after.dashes === 1,
    detail: { dash: +dash.toFixed(1), jumpPlusUpDash: +(y0 - top).toFixed(1), dashesMidAir: mid.dashes, afterLanding: after.dashes } };
});

await scenario('human: jump pressed 0.08 s after running off a ledge still jumps (coyote time)', 'room=market&x=880&y=152', async (S) => {
  // the boots awning ledge: run off its edge, press jump 6 frames late
  await S.g(clear); await S.step(10);
  await S.down('ArrowRight');
  await until(S, (p) => !p.gr, 200);
  await S.step(4); await S.tap('Space', 8); // ~0.08 s late
  const p = await S.g(P);
  await S.up('ArrowRight');
  return { pass: p.vy < -100, detail: { vyAfterLateJump: Math.round(p.vy) } };
});

// ---------- guards: grace time and fairness ----------
await scenario('human: a guard needs a moment before "!" and a reacting player gets away', 'room=market&x=500', async (S) => {
  // Kit stands under the streetlight (x 500); enforcer 0 faces him from 70 px away
  await S.g(() => { const e = __game.enemies[0]; e.facing = 1; e.patrol = null; e.x = 430; });
  const seen = await until(S, () => false, 1).then(() => S.g(() => ({ sus: __game.enemies[0].sus, seeing: __game.enemies[0].seeing })));
  // stand still and time it
  let tQ = null, tBang = null;
  for (let i = 0; i < 240 && tBang === null; i++) {
    await S.step(1);
    const e = await S.g(() => ({ s: __game.enemies[0].state, sus: __game.enemies[0].sus }));
    if (tQ === null && e.sus > 0.15) tQ = i;
    if (e.s === 'chase') tBang = i;
  }
  // second run: react to the "?" after a human delay, run away
  const S2 = await session('room=market&x=500');
  await S2.g(() => { const e = __game.enemies[0]; e.facing = 1; e.patrol = null; e.x = 430; });
  await until(S2, () => false, 1);
  const q = await until(S2, () => false, 1);
  let saw = null;
  for (let i = 0; i < 120 && saw === null; i++) { await S2.step(1); if (await S2.g(() => __game.enemies[0].sus > 0.15)) saw = i; }
  await S2.step(REACT); await S2.down('ArrowRight'); await S2.step(150); await S2.up('ArrowRight');
  const end = await S2.g(() => ({ caught: __game.player.caught || __game.state === 'caught', st: __game.enemies[0].state }));
  await S2.page.close();
  const graceS = tBang === null ? null : +((tBang - tQ) / 60).toFixed(2);
  return { pass: tQ !== null && tQ < 30 && graceS !== null && graceS >= 0.6 && !end.caught && end.st !== 'chase',
    detail: { questionMarkAfterS: tQ === null ? null : +(tQ / 60).toFixed(2), questionToBangS: graceS, escaped: !end.caught, guardAfter: end.st } };
});

await scenario('human: dash through a guard from behind swipes the wallet, no catch', 'room=market&x=230', async (S) => {
  await S.g(() => { __game.player.abilities.dash = true; }); // enforcer 0 at 300 walks right, away from Kit
  await S.down('ArrowRight'); await S.step(REACT);
  await until(S, (p) => p.x > 0 && Math.abs(p.x - 0) > 0 && false || false, 1);
  // close in until about 30 px behind, then (after a reaction delay) tap dash
  for (let i = 0; i < 200; i++) { await S.step(1); const d = await S.g(() => __game.enemies[0].x - __game.player.x); if (d < 34) break; }
  await S.step(6); await S.tap('ShiftLeft', 3); await S.step(30); await S.up('ArrowRight');
  await S.step(30);
  const r = await S.g(() => ({ coins: __game.coins, loot: __game.enemies[0].loot, caught: __game.state === 'caught', st: __game.enemies[0].state }));
  return { pass: r.coins > 0 && r.loot === 0 && !r.caught, detail: r };
});

await scenario('human: ground dash under the low gate (tap, not hold)', 'room=market&x=1270', async (S) => {
  await S.g(() => { __game.enemies.length = 0; __game.player.abilities.dash = true; });
  await S.down('ArrowRight');
  const r1 = await until(S, (p) => Math.abs(p.vx) < 1 && p.x > 1280, 120);
  await S.step(REACT); await S.tap('ShiftLeft', 3);
  const r2 = await until(S, (p) => p.room !== 'market' || p.x > 1366, 240);
  await S.up('ArrowRight');
  return { pass: r2.p.room !== 'market' || r2.p.x > 1340, detail: { blockedAt: Math.round(r1.p.x), after: { x: Math.round(r2.p.x), room: r2.p.room } } };
});

// ---------- grapple: quick sloppy clicks ----------
const SLOP = [[24, -18], [-28, 20], [30, 30]];
for (const [ox, oy] of SLOP) {
  await scenario(`human: quick sloppy click (${ox},${oy}) px off the sign hooks it and the rope stays on`, 'room=roofs&entry=west&x=290', async (S) => {
    await S.g(() => { __game.player.abilities.grapple = true; __game.enemies.length = 0; });
    await S.down('ArrowRight');
    await until(S, (p) => p.x >= 318, 200);
    const sg = await S.g(() => __game.room.grapplePoints[0]);
    await S.click(sg.x + ox, sg.y + oy);
    const a = await S.g(P);
    await S.step(24); // 0.4 s later, no button held
    const b = await S.g(P);
    // let go once past the anchor (a human waits until they're swinging forward)
    await until(S, (p) => p.x > sg.x + 10 || !p.g, 200); await S.step(REACT / 3);
    await S.tap('Space', 3);
    const land = await until(S, (p) => p.gr && !p.g, 300);
    await S.up('ArrowRight');
    return { pass: a.g && b.g && land.p.x > 436 && Math.abs(land.p.y - 216) < 2, detail: { hooked: a.g, stillOnAfter04s: b.g, land: { x: Math.round(land.p.x), y: Math.round(land.p.y) } } };
  });
}

await scenario('human: a click with no sign in reach does nothing (no phantom rope)', 'room=market&x=300', async (S) => {
  await S.g(clear);
  await S.page.mouse.move(400, 200); await S.step(2);
  await S.page.mouse.down(); await S.step(4); await S.page.mouse.up(); await S.step(2);
  const r = await S.g(() => ({ g: !!__game.player.grapple, hasHook: __game.player.abilities.grapple }));
  return { pass: !r.g, detail: r };
});

await scenario('human: a click with nothing in reach says so (red X + message)', 'room=market&x=300', async (S) => {
  await S.g(clear); await S.step(30); // past the quiet moment after a room loads
  await S.click(420, 120);
  const r = await S.g(() => ({ miss: !!__game.miss, msg: __game.msg, g: !!__game.player.grapple }));
  return { pass: r.miss && /NO HOOK POINT/.test(r.msg) && !r.g, detail: r };
});

await scenario('human: a cracked grate stays shut until Kit jumps and dashes down into it', 'room=s1&entry=1', async (S) => {
  await S.g(() => { __game.enemies.length = 0; __game.player.abilities.dash = true; });
  await S.step(30);
  const before = await S.g(() => ({ open: __game.room.doors.map((d) => d.open), prompts: __game.prompts.map((q) => q.id) }));
  await S.down('Space'); await S.step(10); await S.down('ArrowDown'); await S.step(REACT / 3); await S.tap('ShiftLeft', 3); await S.up('ArrowDown'); await S.up('Space');
  const r = await until(S, (p) => p.room !== 's1', 240);
  return { pass: before.open.every((o) => !o) && before.prompts.includes('smash') && r.p.room === 'm3', detail: { before, after: r.p.room } };
});

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every((r) => r.pass) ? 0 : 1);
