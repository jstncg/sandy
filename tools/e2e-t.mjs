// Human-like playthrough of the Triad Tower (t1-t4). For each room: start at the arrival entry with the build's
// default moves (no ?all), play with real Playwright keyboard and mouse, wait a human reaction time (~0.25 s) before
// each decision, click signs a little off-centre, and reach the room's critical-path exit. Asserts explicit state:
// the room id after the exit (or the ending), __game.state, never caught.
// Usage: PW=/opt/node-tools/node_modules/playwright/index.js node tools/e2e-t.mjs [roomFilter]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const shots = process.env.SHOTS || path.join(root, 'test-results', 'e2e-t'); fs.mkdirSync(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const REACT = 15; // frames: a human reaction (0.25 s) before every decision
const RHYTHM = 7; // frames: the beat of a practised move (wall-jump chains), still never frame-perfect
const VERBOSE = !!process.env.VERBOSE;

async function session(room, entry) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + `?play&test&room=${room}&entry=${entry}`);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  const S = {
    page, errors, caught: 0, log: [],
    step: async (n = 1) => { for (let i = 0; i < n; i++) { await page.evaluate(() => window.__step(1)); const st = await page.evaluate(() => __game.state); if (st === 'caught') S.caught++; } },
    fast: (n) => page.evaluate((k) => { let c = 0; for (let i = 0; i < k; i++) { window.__step(1); if (__game.state === 'caught') c++; } return c; }, n).then((c) => { S.caught += c; }),
    p: () => page.evaluate(() => { const p = __game.player; return { x: Math.round(p.x), y: Math.round(p.y), vx: Math.round(p.vx), vy: Math.round(p.vy), gr: p.grounded, wall: p.wallDir, g: !!p.grapple, dashes: p.dashes, room: __game.room.id, state: __game.state, ended: !!__game.ended, coins: __game.coins }; }),
    down: (k) => page.keyboard.down(k), up: (k) => page.keyboard.up(k),
    tap: async (k, f = 4) => { await page.keyboard.down(k); await S.fast(f); await page.keyboard.up(k); },
    react: () => S.fast(REACT),
    click: async (wx, wy) => { const c = await page.evaluate(() => __game.cam); await page.mouse.move((wx - c.x) * 2, (wy - c.y) * 2); await S.fast(1); await page.mouse.down(); await S.fast(4); await page.mouse.up(); },
    shot: (n) => page.screenshot({ path: path.join(shots, n + '.png') }),
  };
  return S;
}
// Run frames until cond(p) holds (checked every 2 frames), up to max frames.
async function until(S, cond, max = 600) { for (let i = 0; i < max; i += 2) { await S.fast(2); const p = await S.p(); if (cond(p)) return p; } return S.p(); }
async function note(S, tag) { const p = await S.p(); S.log.push(`${tag}: ${p.x},${p.y}${p.gr ? ' gr' : ''}${p.wall ? ' wall' + p.wall : ''}${p.g ? ' hook' : ''} ${p.room}`); if (VERBOSE) console.log('   ', S.log[S.log.length - 1]); return p; }

// Walk toward x (holding the arrow), stop near it. A human lets go a little late.
async function walkTo(S, x, max = 600) {
  const p0 = await S.p(); const key = x > p0.x ? 'ArrowRight' : 'ArrowLeft';
  await S.down(key); const p = await until(S, (q) => (key === 'ArrowRight' ? q.x >= x : q.x <= x) || q.room !== p0.room, max); await S.up(key);
  return p;
}
// Run right/left and jump at a takeoff x, keep holding until landed.
async function runJump(S, dirKey, takeoff, opts = {}) {
  await S.down(dirKey);
  await until(S, (q) => (dirKey === 'ArrowRight' ? q.x >= takeoff : q.x <= takeoff), 400);
  await S.down('Space');
  if (opts.dashAfter) { await S.fast(opts.dashAfter); if (opts.up) await S.down('ArrowUp'); await S.tap('ShiftLeft', 3); if (opts.up) await S.up('ArrowUp'); }
  await S.fast(14); await S.up('Space');
  const p = await until(S, (q) => q.gr || q.room !== opts.room, 300);
  if (!opts.keep) await S.up(dirKey);
  return p;
}
// Wall-jump up between two facing walls until feet are above yTop. Starts standing at the bottom of the slot.
// avoid(p) says "don't touch the far wall here": then Kit climbs the near wall instead.
async function wallClimb(S, yTop, opts = {}) {
  let p = await S.p();
  for (let hop = 0; hop < 80 && p.y > yTop; hop++) {
    if (p.gr) { await S.down('ArrowRight'); await S.tap('Space', 10); await until(S, (q) => q.wall, 30); await S.up('ArrowRight'); }
    p = await S.p();
    const toward = p.wall === 1 ? 'ArrowLeft' : 'ArrowRight';
    const away = toward === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
    if (opts.climbBand && p.y < opts.climbBand[1] + 50 && p.y > opts.climbBand[0] + 14 && p.wall === opts.climbSide) {
      // the far wall is live here: grip the near wall and climb past (W held, Space for a climb-jump)
      const hold = p.wall === 1 ? 'ArrowRight' : 'ArrowLeft';
      // climb-jumps: let go of W as Space goes down (holding W through Space only climbs; see the report)
      await S.down(hold); await S.down('ArrowUp'); await S.fast(8);
      for (let k = 0; k < 4; k++) {
        await S.up('ArrowUp'); await S.down('Space'); const q = await until(S, (z) => z.vy >= 0 || !z.wall, 30); await S.up('Space'); await S.down('ArrowUp'); await S.fast(3);
        if (VERBOSE) console.log('    climb-jump', q.x, q.y, q.wall);
        if (q.y < opts.climbBand[0] + 14 || !q.wall) break;
      }
      await S.up('ArrowUp'); await S.up(hold); p = await S.p();
      continue;
    }
    if (!p.wall) { // drift to the nearer wall of the slot
      const k = p.x < opts.mid ? 'ArrowLeft' : 'ArrowRight';
      await S.down(k); p = await until(S, (q) => q.wall || q.gr, 40); await S.up(k); continue;
    }
    // on a wall: jump off it toward the other wall, hold toward it, wait for contact
    await S.down(toward); await S.tap('Space', 6); await S.up(toward);
    await S.down(toward); p = await until(S, (q) => q.wall || q.gr, 60); await S.up(toward);
    await S.fast(RHYTHM - 4);
    p = await S.p();
    if (VERBOSE) console.log('    hop', hop, p.x, p.y, p.wall);
  }
  return p;
}
async function hook(S, gx, gy, ox = 10, oy = -8) { await S.react(); await S.click(gx + ox, gy + oy); return S.p(); }

const results = [];
async function run(name, room, entry, fn) {
  if (process.argv[2] && !name.includes(process.argv[2])) return;
  const S = await session(room, entry);
  let r;
  try { r = await fn(S); } catch (e) { r = { pass: false, detail: { error: String(e && e.stack || e) } }; }
  const p = await S.p();
  if (S.errors.length) r = { pass: false, detail: { ...r.detail, errors: S.errors } };
  if (S.caught) r = { pass: false, detail: { ...r.detail, caughtFrames: S.caught } };
  await S.shot(name.replace(/\W+/g, '-'));
  results.push({ name, ...r });
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify({ ...r.detail, end: { room: p.room, state: p.state, ended: p.ended, x: p.x, y: p.y } })}`);
  if (!r.pass || VERBOSE) console.log('   ' + S.log.join('\n   '));
  await S.page.close();
}

// ---------------------------------------------------------------------------------------------------------------
// t1 Tower Face: drop from the gangway, under the billboard, wall-jump the 80-row slot (climb the truss side past
// the live tube), then hook the three signs to the tower roof and in at the stair hut.
await run('t1 tower face: gangway -> slot -> signs -> roof door (exit 2 -> t2)', 't1', '1', async (S) => {
  await note(S, 'arrive');
  await S.react();
  await walkTo(S, 170); await until(S, (q) => q.gr, 200); await note(S, 'base floor');
  await S.react();
  await walkTo(S, 444); await until(S, (q) => q.gr, 60); await note(S, 'slot bottom');
  await S.react();
  const top = await wallClimb(S, 470, { climbBand: [560, 650], climbSide: -1, mid: 444 });
  await note(S, 'slot top');
  // from the tower side of the slot top, wall-jump out and hook the low red sign at the top of the jump
  let p = await S.p();
  for (let k = 0; k < 4 && !(p.wall === 1 && p.y < 450); k++) {
    const toward = p.wall === 1 ? 'ArrowLeft' : 'ArrowRight';
    await S.down(toward); await S.tap('Space', 6); await S.up(toward); await S.down(toward); p = await until(S, (q) => q.wall || q.gr, 60); await S.up(toward); await S.fast(3);
  }
  await note(S, 'tower side, top of slot');
  const gs = await S.page.evaluate(() => __game.room.grapplePoints.slice().sort((a, b) => b.y - a.y).map((g) => ({ x: g.x, y: g.y })));
  await S.down('ArrowLeft'); await S.tap('Space', 10); await S.up('ArrowLeft');
  await S.react();
  p = await S.p(); await S.click(gs[0].x + 12, gs[0].y + 10); await S.fast(2); p = await note(S, 'hook S3');
  if (!p.g) return { pass: false, detail: { missed: 'S3' } };
  // swing: hold right, let go as Kit rises past the sign, then hook the jade sign above
  for (const [i, ox, oy] of [[1, -9, 7], [2, 8, 9]]) {
    await S.down('ArrowRight');
    p = await until(S, (q) => q.vx > 60 && q.vy < -40 && q.x > gs[i - 1].x, 240);
    await S.tap('Space', 3); await S.up('ArrowRight');
    await S.fast(8); // ~0.13 s: the next sign is already in view, the player has been looking at it
    await S.click(gs[i].x + ox, gs[i].y + oy); await S.fast(2);
    p = await note(S, 'hook S' + (3 - i));
    if (!p.g) return { pass: false, detail: { missed: 'S' + (3 - i) } };
  }
  // off the roof sign onto the roof, in at the stair hut door
  await S.down('ArrowRight'); p = await until(S, (q) => q.x > gs[2].x + 6 && q.vx > 40, 240); await S.tap('Space', 3);
  p = await until(S, (q) => q.gr || q.room !== 't1', 240); await note(S, 'landed on roof');
  p = await until(S, (q) => q.room !== 't1', 300); await S.up('ArrowRight');
  p = await note(S, 'after exit');
  return { pass: p.room === 't2' && p.state !== 'caught', detail: { slotTopY: top.y } };
});

// t2 Tower Stairs: four floors, stairs switching sides, then the lift shaft up to the machine room.
await run('t2 tower stairs: four floors -> lift shaft -> machine room (exit 2 -> t3)', 't2', '1', async (S) => {
  await note(S, 'arrive');
  await S.react();
  // F1 -> F2 by the west stair landings
  await walkTo(S, 60); await S.react();
  for (const [dir, x] of [['ArrowRight', 70], ['ArrowLeft', 110], ['ArrowRight', 150], ['ArrowLeft', 120]]) { await S.down(dir); await S.tap('Space', 14); await until(S, (q) => q.gr, 80); await S.up(dir); await S.fast(6); await note(S, 'stair'); }
  return { pass: false, detail: { todo: 'route' } };
});

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every((r) => r.pass) ? 0 : 1);
