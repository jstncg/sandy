// The Stacks, played like a person: real Playwright keyboard (and mouse for the hook), ~0.25 s reaction delays
// between moves, and the critical path through every room from its arrival entry, with no ?all in the URL.
// Asserts explicit state: the room id after each exit, __game.state, not caught. Usage: PW=... node tools/e2e-s.mjs [s1|s2a|...]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const shots = process.env.SHOTS || path.join(root, 'test-results', 'e2e-s'); fs.mkdirSync(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const REACT = 15; // frames, ~0.25 s
const ST = () => { const g = __game, p = g.player; return { x: Math.round(p.x), y: Math.round(p.y), vx: Math.round(p.vx), vy: Math.round(p.vy), gr: p.grounded, wall: p.wallDir, hook: !!p.grapple, room: g.room.id, state: g.state, caught: !!p.caught, coins: g.coins, dashes: p.dashes }; };

async function session(room, entry) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}?play&test&room=${room}&entry=${entry}`);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  await page.click('canvas');
  const S = {
    page, errors, log: [],
    step: (n = 1) => page.evaluate((k) => window.__step(k), n),
    st: () => page.evaluate(ST),
    down: (k) => page.keyboard.down(k), up: (k) => page.keyboard.up(k),
    async tap(k, f = 3) { await page.keyboard.down(k); await S.step(f); await page.keyboard.up(k); },
    async wait(f = REACT) { await S.step(f); },
    async until(cond, max = 600) { let s; for (let i = 0; i < max; i++) { await S.step(1); s = await S.st(); if (cond(s, i) || s.state !== 'play') return s; } return s; },
    // hold a direction until Kit is past x (or stopped), then let go and take a beat
    async runTo(x, max = 400) {
      const s0 = await S.st(); const k = x > s0.x ? 'ArrowRight' : 'ArrowLeft';
      await S.down(k); const s = await S.until((q) => (k === 'ArrowRight' ? q.x >= x : q.x <= x), max); await S.up(k);
      S.log.push(['runTo', x, s.x, s.y]); return s;
    },
    // running or standing jump in a direction, full hold; returns once Kit lands (or grabs a wall)
    async jump(dir, { hold = 24, upDashAt = null, dashAt = null, until: stop } = {}) {
      const k = dir > 0 ? 'ArrowRight' : dir < 0 ? 'ArrowLeft' : null;
      if (k) await S.down(k);
      await S.down('Space');
      let s, i = 0, minY = 1e9, y0 = (await S.st()).y;
      for (; i < 240; i++) {
        await S.step(1); s = await S.st(); minY = Math.min(minY, s.y);
        if (i === hold) await S.up('Space');
        if (upDashAt !== null && i === upDashAt) { await S.down('ArrowUp'); await S.tap('ShiftLeft', 2); await S.up('ArrowUp'); }
        if (dashAt !== null && i === dashAt) await S.tap('ShiftLeft', 2);
        if (stop ? stop(s, i) : (i > 4 && s.gr && s.vy >= 0)) break;
        if (s.state !== 'play') break;
      }
      await S.up('Space'); if (k) await S.up(k);
      S.log.push(['jump', dir, y0, minY, s.x, s.y, s.room, i]); return s;
    },
    // wall-jump up a shaft between two walls until feet are above topY; a player taps jump a few frames after
    // touching each wall (they read the rhythm), then steers to `exitDir` at the top
    async wallChain(topY, exitDir, startDir = 1, max = 900) {
      let s = await S.st(), lastWall = 0, touchT = -1;
      for (let i = 0; i < max; i++) {
        if (i) { await S.step(1); s = await S.st(); }
        if (s.state !== 'play') break;
        if (s.y < topY) break;
        if (s.wall && s.wall !== lastWall) { touchT = i; lastWall = s.wall; }
        if (s.wall && touchT >= 0 && i - touchT === 3) {
          await S.up(s.wall > 0 ? 'ArrowRight' : 'ArrowLeft');
          await S.down(s.wall > 0 ? 'ArrowLeft' : 'ArrowRight');
          await S.down('Space'); await S.step(10); await S.up('Space'); touchT = -1;
        }
        if (s.gr && (i > 20 || i === 0)) { lastWall = 0; await S.down(startDir > 0 ? 'ArrowRight' : 'ArrowLeft'); await S.down('Space'); await S.step(10); await S.up('Space'); }
      }
      await S.up('ArrowLeft'); await S.up('ArrowRight');
      const k = exitDir > 0 ? 'ArrowRight' : 'ArrowLeft';
      await S.down(k); s = await S.until((q) => q.gr, 120); await S.up(k);
      S.log.push(['wallChain', topY, s.x, s.y]); return s;
    },
    shot: (n) => page.screenshot({ path: path.join(shots, n + '.png') }),
  };
  await S.wait(30);
  return S;
}

const results = [];
const filter = process.argv[2];
async function scenario(name, room, entry, fn) {
  if (filter && !name.startsWith(filter)) return;
  const S = await session(room, entry);
  let r;
  try { r = await fn(S); } catch (e) { r = { pass: false, detail: { error: String(e).slice(0, 300) } }; }
  if (S.errors.length) r = { pass: false, detail: { ...r.detail, errors: S.errors } };
  if (!r.pass) r.detail = { ...r.detail, log: S.log.slice(-8) };
  results.push({ name, ...r });
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(r.detail)}`);
  await S.page.close();
}
// wait for the door fade and the next room
async function arrive(S, to) { let s; for (let i = 0; i < 120; i++) { await S.step(1); s = await S.st(); if (s.room === to && s.state === 'play') break; } return s; }

// ---------------------------------------------------------------- s1 Stacks Foot: street -> canyon -> laundry line -> up into s2
await scenario('s1 street, canyon wall-jumps, laundry line, up to Laundry Canyon', 's1', '1', async (S) => {
  await S.shot('s1-0-arrive');
  // the enforcer patrols the street: wait for him to turn away, then dash through him (a swipe) on the way east
  await S.runTo(330);
  await S.down('ArrowRight'); await S.until((q) => q.x > 372, 200); await S.tap('ShiftLeft', 2); await S.until((q) => q.x > 540, 200); await S.up('ArrowRight');
  await S.wait();
  let s;
  await S.runTo(588); await S.wait();
  s = await S.jump(0); // onto the row-59 step
  await S.wait(8);
  s = await S.jump(0); // row-54 step
  const step = s.y;
  await S.wait(8);
  await S.shot('s1-1-canyon-foot');
  // into the canyon: jump toward the east wall and chain up to the roofs, then land on tower A (west)
  s = await S.wallChain(60, -1, 1);
  await S.shot('s1-2-roof');
  const roof = s.y;
  await S.wait();
  await S.runTo(512); await S.wait(6);
  s = await S.jump(-1, { hold: 20 }); // over to the laundry line under exit 3
  const line = s.y;
  await S.wait();
  await S.runTo(352); await S.wait(8);
  s = await S.jump(0, { upDashAt: 12, until: (q, i) => q.room !== 's1' || (i > 4 && q.gr && q.vy >= 0) });
  s = await arrive(S, 's2');
  await S.shot('s1-3-into-s2');
  return { pass: s.room === 's2' && s.state === 'play' && !s.caught && step === 432 && roof === 64 && line === 48,
    detail: { room: s.room, state: s.state, step, roof, line } };
});

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every((r) => r.pass) ? 0 : 1);
