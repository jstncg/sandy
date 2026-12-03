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
    // Grip Gloves climb, the way a player does it: jump at the wall, hold up, and climb-jump in a rhythm (let go of
    // up, jump, hold up again) until the feet clear the top; a ledge on the way refills the grip and starts again
    async climbTo(topY, dir, max = 900) {
      const k = dir > 0 ? 'ArrowRight' : 'ArrowLeft';
      await S.down(k); await S.down('Space'); await S.step(14); await S.up('Space');
      let s, t = 0;
      for (let i = 0; i < max; i++) {
        await S.step(1); s = await S.st(); t++;
        if (s.state !== 'play') break;
        if (s.y < topY) { await S.up('ArrowUp'); if (s.gr) break; continue; }
        if (s.gr && t > 6) { await S.up('ArrowUp'); await S.wait(8); await S.down('Space'); await S.step(14); await S.up('Space'); t = 0; continue; }
        if (s.wall === dir) {
          await S.down('ArrowUp');
          if (t >= 18) { await S.up('ArrowUp'); await S.down('Space'); await S.step(13); await S.up('Space'); t = 0; }
        }
      }
      await S.up('ArrowUp'); await S.up(k);
      S.log.push(['climbTo', topY, s.x, s.y]); return s;
    },
    // hook the neon sign ahead (F), swing toward dir, let go with a jump after `after` frames, ride it to a landing
    async hook(dir, after) {
      const k = dir > 0 ? 'ArrowRight' : 'ArrowLeft';
      const y0 = (await S.st()).y;
      await S.tap('KeyF', 2); const hooked = (await S.st()).hook;
      await S.down(k); await S.step(after - 2); await S.up(k);
      await S.tap('Space', 3);
      const s = await S.until((q, i) => i > 2 && q.gr && q.vy >= 0, 240);
      S.log.push(['hook', dir, hooked, y0, s.x, s.y]); return { ...s, hooked };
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
  await S.runTo(516); await S.wait(6);
  s = await S.hook(-1, 30); // hook the magenta sign over the gap, swing over to the laundry line under exit 3
  const line = s.y, hooked1 = s.hooked;
  await S.wait();
  await S.runTo(352); await S.wait(8);
  s = await S.jump(0, { upDashAt: 12, until: (q, i) => q.room !== 's1' || (i > 4 && q.gr && q.vy >= 0) });
  s = await arrive(S, 's2');
  await S.shot('s1-3-into-s2');
  return { pass: s.room === 's2' && s.state === 'play' && !s.caught && step === 432 && roof === 64 && line === 48 && hooked1,
    detail: { room: s.room, state: s.state, step, roof, line, hooked: hooked1 } };
});

// ---------------------------------------------------------------- s2 Laundry Canyon: bottom -> laundry lines -> chimney -> balcony -> head wall -> s4
await scenario('s2 laundry lines, chimney, drying balcony, head wall climb, up to the Crown', 's2', '1', async (S) => {
  let s = await S.st(); const start = s;
  await S.shot('s2-0-arrive');
  await S.runTo(312); await S.wait(8);
  s = await S.jump(0); const l1 = s.y;                    // line row 127
  await S.wait(); await S.runTo(330); await S.wait(6);
  s = await S.jump(1, { upDashAt: 14 }); const l2 = s.y; // line row 122 (5 up: jump + up-dash)
  await S.wait(); await S.runTo(406); await S.wait(6);
  s = await S.jump(-1, { upDashAt: 16 }); const l3 = s.y; // line row 115 (7 up: jump + up-dash)
  await S.wait(); await S.runTo(294); await S.wait(6);
  s = await S.jump(-1, { upDashAt: 14 }); const l4 = s.y; // line row 110
  await S.wait(); await S.runTo(176); await S.wait(6);
  s = await S.hook(-1, 42); const l5 = s.y, hooked2 = s.hooked; // hook the sign by the chimney, swing up to line row 103
  await S.wait(); await S.runTo(56); await S.wait(6);
  await S.shot('s2-1-chimney-foot');
  s = await S.wallChain(552, 1, -1); const balcony = s.y;  // chimney up to the drying balcony
  await S.shot('s2-2-balcony');
  await S.wait();
  // the lookout walks the balcony: dash through him (a swipe) instead of waiting
  await S.down('ArrowRight'); await S.until((q) => { return false; }, 1);
  const lk = await S.page.evaluate(() => __game.enemies.filter((e) => e.kind === 'lookout').map((e) => Math.round(e.x)));
  await S.until((q) => q.x > (lk[0] || 300) - 40, 300); await S.tap('ShiftLeft', 2);
  await S.until((q) => q.x > 392, 300); await S.up('ArrowRight'); await S.wait();
  s = await S.st(); const afterBalcony = s;
  // head wall: four steps, climbed in one go with climb-jumps
  s = await S.climbTo(30, 1); const top = s.y;
  await S.shot('s2-3-head');
  await S.wait(); await S.runTo(540); await S.wait(6);
  s = await S.jump(0, { until: (q, i) => q.room !== 's2' || (i > 4 && q.gr && q.vy >= 0) });
  s = await arrive(S, 's4');
  await S.shot('s2-4-into-s4');
  return { pass: s.room === 's4' && s.state === 'play' && !s.caught && l5 === 824 && hooked2, detail: { hooked: hooked2, start: [start.x, start.y], lines: [l1, l2, l3, l4, l5], balcony, after: [afterBalcony.x, afterBalcony.y, afterBalcony.state], top, room: s.room, state: s.state } };
});

// ---------------------------------------------------------------- s2 side door: the drying balcony's west door into Boiler Court
await scenario('s2 balcony side door into Boiler Court', 's2', '2', async (S) => {
  await S.runTo(80); await S.wait();
  await S.down('ArrowLeft'); let s = await S.until((q) => q.room !== 's2', 400); await S.up('ArrowLeft');
  s = await arrive(S, 's3');
  return { pass: s.room === 's3' && s.state === 'play' && !s.caught, detail: { room: s.room, state: s.state } };
});

// ---------------------------------------------------------------- s3 Boiler Court: past the lookout, boiler-top hops over the scalding floor, and back out
await scenario('s3 boiler-top hops over the scalding floor and back out', 's3', '1', async (S) => {
  let s = await S.st(); const start = s;
  await S.shot('s3-0-arrive');
  // the lookout walks the shelf: dash through him on the way west
  const lk = await S.page.evaluate(() => __game.enemies.filter((e) => e.kind === 'lookout').map((e) => Math.round(e.x)));
  await S.down('ArrowLeft'); await S.until((q) => q.x < (lk[0] || 1080) + 40, 300); await S.tap('ShiftLeft', 2);
  await S.until((q) => q.x < 1044, 300); await S.up('ArrowLeft');
  s = await S.jump(-1); const b116 = s.y;               // shelf -> boiler 116 (down 1)
  await S.wait(); await S.runTo(934); await S.wait(6);
  s = await S.jump(-1, { dashAt: 18 }); const b100 = s.y; // boiler 116 -> 100 (up 4: jump + dash)
  await S.shot('s3-1-boilers');
  await S.wait(); await S.runTo(844); await S.wait(6);
  s = await S.jump(1); const back116 = s.y;              // back down to 116
  await S.wait(); await S.runTo(972); await S.wait(6);
  s = await S.jump(1, { dashAt: 16 }); const shelf = s.y; // up onto the entry shelf
  await S.wait();
  await S.down('ArrowRight'); s = await S.until((q) => q.room !== 's3', 400); await S.up('ArrowRight');
  s = await arrive(S, 's2');
  return { pass: s.room === 's2' && s.state === 'play' && !s.caught && b116 === 416 && b100 === 384 && back116 === 416 && shelf === 408,
    detail: { start: [start.x, start.y], b116, b100, back116, shelf, room: s.room, state: s.state } };
});

// ---------------------------------------------------------------- s3 deeper west: down to boiler 84, up to 66, then the hook over the fire to 50
await scenario('s3 west across the boilers, hook over the fire to boiler 50', 's3', '1', async (S) => {
  let s;
  const lk = await S.page.evaluate(() => __game.enemies.filter((e) => e.kind === 'lookout').map((e) => Math.round(e.x)));
  await S.down('ArrowLeft'); await S.until((q) => q.x < (lk[0] || 1080) + 40, 300); await S.tap('ShiftLeft', 2);
  await S.until((q) => q.x < 1044, 300); await S.up('ArrowLeft');
  s = await S.jump(-1); const b116 = s.y;
  await S.wait(); await S.runTo(934); await S.wait(6);
  s = await S.jump(-1, { dashAt: 18 }); const b100 = s.y;
  await S.wait(); await S.runTo(806); await S.wait(6);
  s = await S.jump(-1); const b84 = s.y;                    // down to boiler 84
  await S.wait(); await S.runTo(678); await S.wait(6);
  s = await S.jump(-1, { dashAt: 21 }); const b66 = s.y;    // up to boiler 66 (jump + late dash, under the steam pipe)
  await S.wait(); await S.runTo(540); await S.wait(6);
  await S.shot('s3-2-hook');
  s = await S.hook(-1, 22); const b50 = s.y;                // hook the sign over the fire, let go over boiler 50
  await S.shot('s3-3-boiler-50');
  return { pass: s.state === 'play' && !s.caught && b116 === 416 && b100 === 384 && b84 === 432 && b66 === 400 && b50 === 368 && s.hooked,
    detail: { b116, b100, b84, b66, b50, hooked: s.hooked, x: s.x, state: s.state } };
});

// ---------------------------------------------------------------- s4 Stacks Crown: up from the canyon, under the water tank, west to the Skyline
await scenario('s4 past the enforcer, under the water tank, west to the Skyline', 's4', '1', async (S) => {
  let s = await S.st(); const start = s;
  await S.shot('s4-0-arrive');
  const en = await S.page.evaluate(() => __game.enemies.filter((e) => e.kind === 'enforcer').map((e) => Math.round(e.x)));
  await S.down('ArrowLeft'); await S.until((q) => q.x < (en[0] || 400) + 40, 400); await S.tap('ShiftLeft', 2);
  s = await S.until((q) => q.room !== 's4' || q.x < 260, 400);
  await S.shot('s4-1-under-tank');
  s = await S.until((q) => q.room !== 's4', 400); await S.up('ArrowLeft');
  s = await arrive(S, 'k1');
  return { pass: s.room === 'k1' && s.state === 'play' && !s.caught, detail: { start: [start.x, start.y], room: s.room, state: s.state } };
});

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every((r) => r.pass) ? 0 : 1);
