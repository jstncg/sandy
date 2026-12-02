// Deterministic playthrough tests for the rooftops + grapple. Usage: PW=... node tools/playtest-roofs.mjs . <shotsDir>
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');

const root = path.resolve(process.argv[2]);
const shots = path.resolve(process.argv[3]);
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

async function session(query) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base + '?play&test&' + query);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  const S = {
    page, errors,
    step: (n) => page.evaluate((k) => window.__step(k), n),
    g: (fn, arg) => page.evaluate(fn, arg),
    down: (k) => page.keyboard.down(k), up: (k) => page.keyboard.up(k),
    shot: (name) => page.screenshot({ path: path.join(shots, name + '.png') }),
    // move the mouse onto a world point (internal 480x270 is drawn 2x into the 960x540 page)
    aimAt: async (wx, wy) => {
      const c = await page.evaluate(() => __game.cam);
      await page.mouse.move((wx - c.x) * 2, (wy - c.y) * 2);
    },
  };
  return S;
}
const P = () => { const p = __game.player; return { x: p.x, y: p.y, vx: p.vx, vy: p.vy, g: !!p.grapple, gr: p.grounded, ab: { ...p.abilities }, room: __game.room.id, state: __game.state, msg: __game.msg }; };

// Mouse swing: walk right to x >= fromX, press the mouse on sign idx, hold until Kit passes the anchor by `past`, let go.
async function mouseSwing(S, idx, fromX, past, shotName) {
  await S.down('ArrowRight');
  for (let i = 0; i < 300 && (await S.g(P)).x < fromX; i++) await S.step(1);
  const sg = await S.g((i) => __game.room.grapplePoints[i], idx);
  await S.aimAt(sg.x, sg.y);
  await S.step(1);
  const aim = await S.g(() => __game.player.aimTarget);
  await S.page.mouse.down();
  let attached = false, shotTaken = false;
  for (let i = 0; i < 200; i++) {
    await S.step(1);
    const p = await S.g(P);
    attached = attached || p.g;
    if (p.g && !shotTaken && p.x > sg.x - 6) { if (shotName) await S.shot(shotName); shotTaken = true; }
    if (p.g && p.x > sg.x + past) break;
  }
  await S.page.mouse.up();
  // the rope stays on until Kit lets go on purpose: Space
  await S.down('Space'); await S.step(1); await S.up('Space');
  return { attached, aimOk: !!aim && aim.x === sg.x };
}
async function untilGrounded(S, max = 240) {
  for (let i = 0; i < max; i++) { await S.step(1); const p = await S.g(P); if (p.gr && !p.g) return p; }
  return S.g(P);
}

const results = [];
async function scenario(name, query, fn) {
  const S = await session(query);
  let r;
  try { r = await fn(S); } catch (e) { r = { pass: false, detail: String(e) }; }
  if (S.errors.length) { r.pass = false; r.errors = S.errors; }
  results.push({ name, ...r });
  console.log((r.pass ? 'PASS ' : 'FAIL ') + name + ' ' + JSON.stringify(r.detail ?? '') + (r.errors ? ' errors: ' + r.errors.join(' | ') : ''));
  await S.page.close();
}

await scenario('hook pickup sets abilities.grapple', 'room=roofs&entry=west', async (S) => {
  await S.g(() => { __game.player.abilities.grapple = false; });
  const before = (await S.g(P)).ab.grapple;
  await S.down('ArrowRight');
  for (let i = 0; i < 160; i++) await S.step(1);
  await S.up('ArrowRight');
  const p = await S.g(P);
  await S.step(30);
  await S.shot('t1-hook');
  return { pass: before === false && p.ab.grapple === true && /KITE HOOK/.test(p.msg || ''), detail: { before, after: p.ab.grapple, msg: p.msg } };
});

await scenario('mouse grapple across gap A lands on the far roof', 'room=roofs&entry=west&x=250', async (S) => {
  await S.g(() => { __game.player.abilities.grapple = true; });
  const sw = await mouseSwing(S, 0, 318, 12, 't2-swing-gapA');
  await S.step(4); await S.shot('t2-fly-gapA');
  const p = await untilGrounded(S);
  await S.up('ArrowRight');
  await S.step(20); await S.shot('t2-landed-B2');
  // B2 spans x 432..744, roof surface y 216
  return { pass: sw.attached && sw.aimOk && p.x > 436 && p.x < 744 && Math.abs(p.y - 216) < 1 && p.gr, detail: { ...sw, land: { x: p.x, y: p.y } } };
});

await scenario('running jump without the hook falls into the gap and respawns', 'room=roofs&entry=west&x=250', async (S) => {
  await S.down('ArrowRight');
  for (let i = 0; i < 200 && (await S.g(P)).x < 325; i++) await S.step(1);
  await S.down('Space'); await S.step(12); await S.up('Space');
  let minX = 1e9, fell = false;
  for (let i = 0; i < 200; i++) { await S.step(1); const p = await S.g(P); if (p.y > 290) fell = true; if (fell) minX = Math.min(minX, p.x); if (fell && p.x < 100) break; }
  await S.up('ArrowRight');
  const p = await S.g(P);
  return { pass: fell && p.x < 100 && Math.abs(p.y - 208) < 1, detail: { fell, respawn: { x: p.x, y: p.y }, msg: p.msg } };
});

await scenario('keyboard grapple (F) across gap B', 'room=roofs&entry=west&x=690&y=216', async (S) => {
  await S.g(() => { __game.player.abilities.grapple = true; __game.enemies.length = 0; });
  await S.down('ArrowRight');
  for (let i = 0; i < 200 && (await S.g(P)).x < 732; i++) await S.step(1);
  await S.down('f');
  let attached = false;
  for (let i = 0; i < 200; i++) { await S.step(1); const p = await S.g(P); attached = attached || p.g; if (p.g && p.x > 812) break; }
  await S.shot('t4-key-swing');
  await S.up('f'); await S.down('Space'); await S.step(1); await S.up('Space');
  const p = await untilGrounded(S);
  await S.up('ArrowRight');
  return { pass: attached && p.x > 860 && p.x < 1128 && Math.abs(p.y - 216) < 1, detail: { attached, land: { x: p.x, y: p.y } } };
});

await scenario('jump lets go of the rope with a boost', 'room=roofs&entry=west&x=300', async (S) => {
  await S.g(() => { __game.player.abilities.grapple = true; });
  await S.down('ArrowRight');
  for (let i = 0; i < 200 && (await S.g(P)).x < 318; i++) await S.step(1);
  await S.down('k');
  for (let i = 0; i < 200; i++) { await S.step(1); const p = await S.g(P); if (p.g && p.x > 385) break; }
  const before = await S.g(P);
  await S.down('Space'); await S.step(1); await S.up('Space');
  const after = await S.g(P);
  await S.up('k');
  const p = await untilGrounded(S);
  await S.up('ArrowRight');
  return { pass: before.g && !after.g && after.vy < before.vy - 100 && p.x > 436 && Math.abs(p.y - 216) < 1, detail: { vyBefore: before.vy, vyAfter: after.vy, land: { x: p.x, y: p.y } } };
});

await scenario('grapple chain over gap D (two signs, mouse)', 'room=roofs&entry=west&x=1350&y=224', async (S) => {
  await S.g(() => { __game.player.abilities.grapple = true; });
  const a = await mouseSwing(S, 3, 1396, 10, 't6-chain-1');
  for (let i = 0; i < 60 && (await S.g(P)).x < 1500; i++) await S.step(1);
  const b = await mouseSwing(S, 4, 0, 14, 't6-chain-2');
  const p = await untilGrounded(S);
  await S.up('ArrowRight');
  await S.step(10); await S.shot('t6-landed-B5');
  return { pass: a.attached && b.attached && p.x >= 1608 && p.y <= 264, detail: { a, b, land: { x: p.x, y: p.y, room: p.room } } };
});

await scenario('vent exit changes room', 'room=roofs&entry=west&x=1650&y=216', async (S) => {
  // the back room is another builder's slice: register a stand-in so the room change itself is what is tested
  await S.g(async () => {
    const m = await import('/src/game/rooms/index.js');
    if (!m.ROOMS.backroom) m.ROOMS.backroom = () => { const r = m.ROOMS.market(); r.id = 'backroom-stub'; r.entries = { vent: { x: 60, y: 224 } }; return r; };
  });
  await S.step(10); await S.shot('t7-vent');
  await S.down('ArrowRight');
  let seen = [];
  for (let i = 0; i < 240; i++) {
    await S.step(1);
    const p = await S.g(P);
    if (seen[seen.length - 1] !== p.room + ':' + p.state) seen.push(p.room + ':' + p.state);
    if (p.room !== 'roofs') break;
  }
  await S.up('ArrowRight');
  const p = await S.g(P);
  return { pass: (p.room === 'backroom-stub' || p.room === 'backroom') && seen.some((s) => s.endsWith(':door')), detail: { seen, entry: { x: p.x, y: p.y } } };
});

await scenario('lookout beam spots Kit waiting at the edge of B2', 'room=roofs&entry=west&x=736&y=216', async (S) => {
  await S.g(() => { const e = __game.enemies[1]; e.x = 850; e.facing = -1; e.timer = 0; e.turnT = 99; e.patrol = null; });
  let states = [];
  for (let i = 0; i < 180; i++) { await S.step(1); const s = await S.g(() => __game.enemies[1].state); if (states[states.length - 1] !== s) states.push(s); }
  await S.shot('t8-lookout');
  return { pass: states.includes('suspicious') || states.includes('chase'), detail: { states } };
});

await scenario('aim marker shows when hovering a reachable sign', 'room=roofs&entry=west&x=300', async (S) => {
  await S.g(() => { __game.player.abilities.grapple = true; });
  const sg = await S.g(() => __game.room.grapplePoints[0]);
  await S.aimAt(sg.x + 2, sg.y + 4);
  await S.step(2);
  const t = await S.g(() => __game.player.aimTarget);
  await S.shot('t9-aim');
  // sloppy aim far from any sign still picks the nearest reachable one (forgiving by design)
  await S.aimAt(sg.x + 40, sg.y + 50); await S.step(2);
  const t2 = await S.g(() => __game.player.aimTarget);
  return { pass: !!t && t.x === sg.x && !!t2 && t2.x === sg.x, detail: { t, t2 } };
});

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every((r) => r.pass) ? 0 : 1);
