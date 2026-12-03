// Gom Market human-like playthroughs (m1, m2, m3). Real Playwright keyboard input, ~0.25 s reaction delays between
// decisions, all moves available from the start (no ?all: Justin's Dec 2 choice), each run starting at the room's
// arrival entry. Every scenario asserts explicit state: the room id after the exit, __game.state, never caught.
// Usage: PW=/opt/node-tools/node_modules/playwright/index.js node tools/e2e-m.mjs [filter]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const shots = process.env.SHOTS || path.join(root, 'test-results', 'e2e-m');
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

const REACT = 15; // frames: 0.25 s
const P = () => { const g = __game, p = g.player; return { x: Math.round(p.x), y: Math.round(p.y), vx: p.vx, vy: p.vy, gr: p.grounded, room: g.room.id, state: g.state, caught: !!p.caught, deaths: g.deaths || 0, coins: g.coins, wall: p.wallDir || 0 }; };

async function session(query) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?play&test&' + query);
  await page.waitForFunction(() => window.__step && window.__game && window.__game.room);
  let caughtEver = false, frames = 0;
  const S = {
    page, errors,
    step: async (n = 1) => { frames += n; const c = await page.evaluate((k) => { let caught = false; for (let i = 0; i < k; i++) { window.__step(1); if (__game.state === 'caught') caught = true; } return caught; }, n); if (c) caughtEver = true; },
    p: () => page.evaluate(P),
    down: (k) => page.keyboard.down(k), up: (k) => page.keyboard.up(k),
    tap: async (k, f = 4) => { await page.keyboard.down(k); await S.step(f); await page.keyboard.up(k); },
    // hold a key until a condition on the player holds (checked every 2 frames), max frames
    trace: [],
    until: async (cond, max = 900) => { for (let i = 0; i < max; i += 2) { await S.step(2); const p = await S.p(); if (i % 20 === 0) S.trace.push(`${frames}:${p.x},${p.y}${p.gr ? 'g' : ''}${p.state !== 'play' ? p.state : ''}d${p.deaths}`); if (cond(p)) { S.trace.push(`ok@${frames}:${p.x},${p.y}`); return p; } } S.trace.push('TIMEOUT'); return S.p(); },
    react: () => S.step(REACT),
    jump: async (hold = 18) => { await S.down('Space'); await S.step(hold); await S.up('Space'); },
    dash: async (dirs) => { for (const d of dirs) await S.down(d); await S.step(1); await S.tap('ShiftLeft', 3); await S.step(8); for (const d of dirs) await S.up(d); },
    shot: (n) => page.screenshot({ path: path.join(shots, n + '.png') }),
    get caughtEver() { return caughtEver; }, get frames() { return frames; },
  };
  return S;
}

const results = [];
const filter = process.argv[2];
async function scenario(name, query, fn) {
  if (filter && !name.includes(filter)) return;
  const S = await session(query);
  let r;
  try { r = await fn(S); } catch (e) { r = { pass: false, detail: { error: String(e).slice(0, 300) } }; }
  const end = await S.p().catch(() => ({}));
  if (S.errors.length) r = { pass: false, detail: { ...r.detail, errors: S.errors } };
  if (S.caughtEver) r = { pass: false, detail: { ...r.detail, caught: true } };
  r.detail = { ...r.detail, end, secs: +(S.frames / 60).toFixed(1) };
  results.push({ name, ...r });
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(r.detail)}`);
  if (!r.pass && process.env.TRACE) console.log('  trace: ' + (process.env.TRACE === 'head' ? S.trace.slice(0, 70) : S.trace.slice(-60)).join(' '));
  await S.shot(name.replace(/[^a-z0-9]+/gi, '-'));
  await S.page.close();
}
// Approach a guard on the street and dash through him (the swipe), the way the game teaches it.
async function swipePast(S, ex, dir = 1) {
  const key = dir > 0 ? 'ArrowRight' : 'ArrowLeft';
  await S.down(key);
  await S.until((p) => dir > 0 ? p.x > ex - 70 : p.x < ex + 70, 600);
  const gx = await S.page.evaluate((x0) => { const e = __game.enemies.reduce((a, b) => Math.abs(b.x - x0) < Math.abs(a.x - x0) ? b : a); return e.x; }, ex);
  await S.until((p) => Math.abs(p.x - gx) < 46 || (dir > 0 ? p.x > gx : p.x < gx), 300);
  await S.tap('ShiftLeft', 3); await S.step(10);
}
// Wall-jump up a shaft like a player: drift into the wall, a beat of slide, jump (kicks off), switch direction.
async function wallClimb(S, dir, done, hops = 24, exitDir = 0, watch = null) {
  await S.down(dir > 0 ? 'ArrowRight' : 'ArrowLeft'); await S.down('Space'); await S.step(12); await S.up('Space');
  await S.up(dir > 0 ? 'ArrowRight' : 'ArrowLeft');
  for (let k = 0; k < hops; k++) {
    const key = dir > 0 ? 'ArrowRight' : 'ArrowLeft';
    await S.down(key);
    await S.until((p) => p.wall === dir || done(p) || p.gr, 60);
    if (watch) await watch();
    await S.step(3);
    await S.down('Space'); await S.step(10); await S.up('Space');
    await S.up(key);
    const q = await S.p(); S.trace.push(`wj${k}:${q.x},${q.y}${q.gr ? 'g' : ''}`);
    const want = exitDir === 'auto' ? -dir : exitDir;
    if (done(q) && (!want || -dir === want)) {
      if (want) { // carry the last kick over the edge and land on the roof
        const k2 = want > 0 ? 'ArrowRight' : 'ArrowLeft';
        await S.down(k2); await S.until((p) => p.gr, 90); await S.up(k2);
      }
      return true;
    }
    dir = -dir;
  }
  return false;
}
// Hook a ring like a player: walk to the lip, press F (aims at the ring Kit faces), hold the way across to pump the
// swing, and let go with Space once past the far edge; keep running until Kit lands.
async function hookAcross(S, lipX, landX) { // lipX: where the floor ends
  await S.down('ArrowRight'); await S.until((p) => p.x >= lipX - 14); await S.up('ArrowRight'); // stop a step short: Kit slides a few px
  await S.react();
  await S.tap('KeyF', 2);
  await S.down('ArrowRight');
  await S.until((p) => p.x >= landX - 40 && p.vx > 0, 240);
  await S.tap('Space', 3);
  await S.until((p) => p.gr, 200);
  await S.up('ArrowRight');
  await S.react();
}
const inRoom = (id) => (p) => p.room === id && p.state === 'play';

// ---------- m1 Gom Market Gate ----------
await scenario('m1: start -> chimney wall jump -> swipe -> pit (plain jump) -> hook gap -> swipe -> m2', 'room=m1', async (S) => {
  await S.react();
  // the first wall jump: a 3-wide chimney between the tenement pier and the tall crate stack
  const prompt = { seen: false };
  const watch = async () => { if (!prompt.seen) prompt.seen = await S.page.evaluate(() => __game.prompts.some((q) => q.id === 'walljump')); };
  await S.down('ArrowRight'); await S.until((p) => p.x >= 186);
  await S.jump(); // into the crate face
  await S.until((p) => p.wall === 1, 40); await watch(); await S.step(3);
  await S.up('ArrowRight'); await S.down('Space'); await S.step(10); await S.up('Space'); // kick 1, off the crates
  await S.down('ArrowLeft'); await S.until((p) => p.wall === -1, 40); await watch(); await S.step(3);
  await S.up('ArrowLeft'); await S.down('Space'); await S.step(10); await S.up('Space'); // kick 2, off the pier
  await S.down('ArrowRight'); await S.until((p) => p.x > 240 && p.gr, 120); // over the stack and down the far side
  const onCrate = await S.p(); // past the stack
  await swipePast(S, 336);
  // the broken paving: a plain running jump (no dash)
  await S.down('ArrowRight');
  await S.until((p) => p.x >= 494 && p.gr);
  await S.jump();
  await S.until((p) => p.gr && p.x > 560);
  const afterPit = await S.p();
  // the collapsed street: hook the ring and swing over
  await hookAcross(S, 664, 790);
  const afterHook = await S.p();
  await swipePast(S, 1040);
  await S.down('ArrowRight');
  await S.until((q) => q.room !== 'm1', 900);
  await S.up('ArrowRight');
  await S.react();
  const q = await S.p();
  return { pass: q.room === 'm2' && q.state === 'play' && q.deaths === 0 && onCrate.x > 240 && prompt.seen && afterHook.x > 768,
    detail: { room: q.room, deaths: q.deaths, coins: q.coins, overX: onCrate.x, wallPrompt: prompt.seen, pitDeaths: afterPit.deaths, hookX: afterHook.x } };
});

await scenario('m1: hook lesson from its checkpoint (ring in reach, swing, land past the gap)', 'room=m1&x=596', async (S) => {
  await S.react();
  const ring = await S.page.evaluate(() => ({ n: __game.room.grapplePoints.length, prompt: __game.prompts.some((q) => q.id === 'grapple') }));
  await hookAcross(S, 664, 790);
  const q = await S.p();
  return { pass: ring.n >= 1 && ring.prompt && q.x > 768 && q.gr && q.deaths === 0, detail: { ...ring, x: q.x } };
});

await scenario('m1: light well wall-jump chain up to the arcade roofs', 'room=m1&x=820', async (S) => {
  await S.react();
  await S.down('ArrowRight'); await S.until((p) => p.x >= 852); await S.up('ArrowRight');
  await S.jump(); await S.until((p) => p.gr); await S.react(); // onto the step
  // wall-jump between x 848 and 888
  let top = 999;
  await wallClimb(S, 1, (p) => { top = Math.min(top, p.y); return p.y <= 112; }, 24, 'auto');
  const q = await S.until((p) => p.gr, 120);
  return { pass: q.y <= 96 && q.state === 'play', detail: { top, y: q.y } };
});

await scenario('m1: smash the drain grate (jump, dash down) -> m3', 'room=m1&x=1140', async (S) => {
  await S.react();
  await S.down('ArrowRight'); await S.until((p) => p.x >= 1208); await S.up('ArrowRight');
  await S.react();
  await S.down('Space'); await S.step(12); await S.up('Space');
  await S.dash(['ArrowDown']);
  const p = await S.until((q) => q.room !== 'm1', 400);
  await S.react();
  const q = await S.p();
  return { pass: q.room === 'm3' && q.state === 'play', detail: { room: q.room } };
});

// ---------- m2 Night Stalls ----------
await scenario('m2: entry 1 -> over the stall awnings, swipe, hook over the sunken street, swipe, ground-dash under the shutter -> s1', 'room=m2&entry=1', async (S) => {
  await S.react();
  // up onto the first awning and run the awning tops over the lookout
  await S.down('ArrowRight'); await S.until((p) => p.x >= 52); await S.jump(20);
  await S.until((p) => p.gr);
  await S.until((p) => p.x >= 162); await S.jump(14);
  await S.until((p) => p.gr);
  await S.until((p) => p.x >= 306); await S.jump(14);
  await S.until((p) => p.gr);
  await S.until((p) => p.x >= 470 || (p.gr && p.y >= 380));
  await S.until((p) => p.gr && p.y >= 380, 300);
  await swipePast(S, 680);
  await S.up('ArrowRight');
  await hookAcross(S, 1264, 1380); // the sunken street (1264-1360): swing from the ring
  const hooked = await S.p();
  await swipePast(S, 1476);
  await S.down('ArrowRight');
  await S.until((p) => p.x >= 1512);
  await S.tap('ShiftLeft', 3); // ground dash: duck under the half-closed shutter
  const p = await S.until((q) => q.room !== 'm2', 400);
  await S.up('ArrowRight');
  await S.react();
  const q = await S.p();
  return { pass: q.room === 's1' && q.state === 'play' && q.deaths === 0 && hooked.x > 1360, detail: { room: q.room, deaths: q.deaths, hookX: hooked.x } };
});

await scenario('m2: fish-shop shaft wall-jumps to the treasure on the roof', 'room=m2&x=1030', async (S) => {
  await S.react();
  const c0 = (await S.p()).coins;
  await S.down('ArrowRight'); await S.until((p) => p.x >= 1060); await S.up('ArrowRight');
  // shelves 264/304/344: hop up them, then wall-jump between x 1048 and 1096
  for (let k = 0; k < 3; k++) { await S.jump(24); await S.until((p) => p.gr && p.vy >= 0, 120); await S.react(); }
  await wallClimb(S, 1, (p) => p.y <= 124, 24, 1);
  await S.down('ArrowRight'); await S.step(20);
  const q = await S.until((p) => p.gr && p.x > 1140, 200); await S.up('ArrowRight');
  return { pass: q.y <= 112 && q.coins > c0, detail: { y: q.y, coins: q.coins - c0 } };
});

// ---------- m3 Gutter Run ----------
await scenario('m3: entry 1 -> under 3 culverts, trench 1 (jump+dash), lookout, trench 2 (hook) -> exit shaft -> s1', 'room=m3&entry=1', async (S) => {
  await S.react();
  await S.until((p) => p.gr, 200);
  await S.down('ArrowRight');
  await S.until((p) => p.x >= 214); await S.tap('ShiftLeft', 3); // culvert 1 (x 240-280)
  await S.until((p) => p.x >= 290);
  await S.until((p) => p.x >= 384); await S.down('Space'); await S.step(10); await S.up('Space'); await S.step(6); await S.tap('ShiftLeft', 3); // trench 1 (400-488): jump + dash
  await S.until((p) => p.gr && p.x > 488);
  await swipePast(S, 800);
  await S.down('ArrowRight');
  await S.until((p) => p.x >= 934); await S.tap('ShiftLeft', 3); // culvert 2 (960-1008)
  await S.until((p) => p.x >= 1020);
  await S.up('ArrowRight');
  await hookAcross(S, 1120, 1240); // trench 2 (1120-1224): swing from the ring
  await S.down('ArrowRight');
  await S.until((p) => p.x >= 1350); await S.tap('ShiftLeft', 3); // culvert 3 (1376-1416)
  await S.until((p) => p.x >= 1430);
  await S.until((p) => p.x >= 1880, 600); await S.up('ArrowRight');
  await S.react();
  // exit shaft (x 1856-1904): wall-jump chain up to the top
  // m3's job ends when Kit tops out into s1. What s1 does next is s1's: a Kit still moving west from his last kick
  // pops out of s1's floor hole at x 12, beside s1's exit 1, and slides straight on into m2 (reported to the integrator).
  let arrived = null;
  await wallClimb(S, 1, (p) => { if (p.room !== 'm3' && !arrived) arrived = p; return p.room !== 'm3' || p.deaths > 0; }, 30);
  await S.react();
  const q = await S.p();
  return { pass: !!arrived && arrived.room === 's1' && q.deaths === 0, detail: { arrived: arrived && arrived.room, arriveX: arrived && arrived.x, thenRoom: q.room, deaths: q.deaths } };
});

const fails = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - fails}/${results.length} passed`);
await browser.close(); server.close();
process.exit(fails ? 1 : 0);
