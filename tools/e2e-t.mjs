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
const VERBOSE = +process.env.VERBOSE || 0;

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
// Walk toward x past any guards on the way: a guard who isn't chasing gets dash-swiped once he is close ahead
// (the player has watched him come for seconds, so this is a planned move, not a reaction).
async function sneakPast(S, x, max = 900, autoHop = false) {
  const p0 = await S.p(); const d = x > p0.x ? 1 : -1; const key = d > 0 ? 'ArrowRight' : 'ArrowLeft';
  await S.down(key); let p = p0, stall = 0;
  for (let i = 0; i < max; i += 2) {
    await S.fast(2); p = await S.p();
    if ((d > 0 ? p.x >= x : p.x <= x) || p.room !== p0.room) break;
    stall = p.gr && Math.abs(p.vx) < 5 ? stall + 1 : 0;
    if (autoHop && stall >= 2) { await S.tap('Space', 14); stall = 0; if (VERBOSE) console.log('    hop up at', p.x, p.y); continue; }
    const close = await S.page.evaluate(([px, py, dd]) => __game.enemies.some((e) => !(e.dazed > 0) && e.state !== 'chase' && Math.abs(e.y - py) < 12 && (e.x - px) * dd > 4 && (e.x - px) * dd < 34), [p.x, p.y, d]);
    if (close && p.gr && p.dashes > 0) { await S.tap('ShiftLeft', 3); if (VERBOSE) console.log('    swipe at', p.x, p.y); }
  }
  await S.up(key); return p;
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
// Pump a rope swing like a player does: hold the way Kit is already swinging, until cond(p) or max frames.
async function pump(S, cond, max = 360) {
  let held = null, p = await S.p();
  for (let i = 0; i < max && !cond(p); i += 2) {
    const want = p.vx >= 0 ? 'ArrowRight' : 'ArrowLeft';
    if (want !== held) { if (held) await S.up(held); await S.down(want); held = want; }
    await S.fast(2); p = await S.p();
  }
  if (held) await S.up(held);
  return p;
}
async function hook(S, gx, gy, ox = 10, oy = -8) { await S.react(); await S.click(gx + ox, gy + oy); return S.p(); }

const results = [];
async function run(name, room, entry, fn) {
  if (process.argv[2] && !process.argv[2].split(',').includes(room)) return;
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
  const top = await wallClimb(S, 436, { climbBand: [560, 650], climbSide: -1, mid: 444 });
  await note(S, 'slot top');
  // get onto the tower wall near the top of the slot (under the billboard lookout's ledge)
  let p = await S.p();
  for (let k = 0; k < 4 && p.wall !== 1; k++) {
    await S.down('ArrowRight'); if (p.wall) await S.tap('Space', 6); p = await until(S, (q) => q.wall === 1 || q.gr, 60); await S.up('ArrowRight'); await S.fast(3);
  }
  await note(S, 'tower side, top of slot');
  const gs = await S.page.evaluate(() => __game.room.grapplePoints.slice().sort((a, b) => b.y - a.y).map((g) => ({ x: g.x, y: g.y })));
  // planned move: wall-jump out over the lookout and hook the low red sign near the top of the jump (~0.2 s)
  await S.down('ArrowRight'); await S.down('ArrowUp'); await S.react(); await S.up('ArrowUp'); await S.up('ArrowRight'); // grip and climb a little while lining up
  await S.down('ArrowLeft'); await S.tap('Space', 10); await S.up('ArrowLeft'); await S.fast(2);
  p = await S.p(); await S.click(gs[0].x + 12, gs[0].y + 10); await S.fast(2); p = await note(S, 'hook S3');
  if (!p.g) return { pass: false, detail: { missed: 'S3' } };
  // swing toward the jade sign; once its hook marker lights up (in range), jump off the rope and hook it
  {
    const nx = gs[1].x, ny = gs[1].y;
    p = await pump(S, (q) => Math.hypot(nx - q.x, ny - (q.y - 10)) < 140 && q.vy < 0 && q.vx > 0);
    await S.down('ArrowRight'); await S.tap('Space', 3); await S.up('ArrowRight');
    await S.fast(4); // a practised player has been watching this sign; no fresh reaction needed
    await S.click(nx - 9, ny + 7); await S.fast(2);
    p = await note(S, 'hook S2');
    if (!p.g) return { pass: false, detail: { missed: 'S2' } };
  }
  // the roof sign hides behind the tower's top corner from under the jade sign: swing right into the tower face,
  // let go (second click), wall-jump back out and spend the dash the hook gave back straight up, then hook it
  p = await pump(S, (q) => q.x >= 459 && q.vy < -110, 420); await note(S, 'swung into tower');
  // jump off the rope up the tower face, kick off the face at the top of that, then the up-dash
  await S.down('ArrowRight'); await S.tap('Space', 6); await note(S, 'let go');
  p = await until(S, (q) => q.vy > -40, 40);
  await S.up('ArrowRight'); await S.down('ArrowLeft'); await S.down('Space'); await S.fast(2); await S.up('ArrowLeft');
  p = await until(S, (q) => q.vy > -40, 40); await note(S, 'kick apex');
  await S.down('ArrowUp'); await S.tap('ShiftLeft', 3); await S.up('Space');
  p = await until(S, (q) => q.vy > -50, 30); await S.up('ArrowUp'); await note(S, 'dash apex');
  await S.click(gs[2].x + 8, gs[2].y + 9); await S.fast(2);
  p = await note(S, 'hook S1');
  if (!p.g || Math.abs((await S.page.evaluate(() => __game.player.grapple && __game.player.grapple.y)) - gs[2].y) > 2) return { pass: false, detail: { missed: 'S1', at: [p.x, p.y] } };
  // ride the roof sign over onto the roof
  await S.down('ArrowRight');
  p = await until(S, (q) => q.gr || !q.g || (q.x >= 460 && Math.abs(q.vx) < 30 && q.y > 80), 240);
  if (p.g && !p.gr) { // hanging just under the roof lip: let go with a jump and dash up over it (the hook gave the dash back)
    await S.react(); await S.tap('Space', 4); await S.down('ArrowUp'); await S.tap('ShiftLeft', 3); await S.up('ArrowUp');
    p = await until(S, (q) => q.gr, 120);
  }
  p = await note(S, 'roof');
  // along the roof and in at the stair hut door (exit 2)
  p = await until(S, (q) => q.room !== 't1', 400); await S.up('ArrowRight');
  p = await note(S, 'after exit');
  return { pass: p.room === 't2' && p.state !== 'caught', detail: { slotTopY: top.y } };
});

// t2 Tower Stairs: four floors, stairs switching sides, then the lift shaft up to the machine room.
await run('t2 tower stairs: four floors -> lift shaft -> machine room (exit 2 -> t3)', 't2', '1', async (S) => {
  await note(S, 'arrive');
  await S.react();
  // a hop up to a stair landing: jump straight up holding toward its middle, land, settle
  const hop = async (tx, label, from) => {
    if (from !== undefined) { const q = await S.p(); const k = from > q.x ? 'ArrowRight' : 'ArrowLeft'; await S.down(k); await until(S, (z) => (k === 'ArrowRight' ? z.x >= from : z.x <= from), 120); await S.up(k); }
    const p0 = await S.p(); const key = tx > p0.x ? 'ArrowRight' : 'ArrowLeft';
    await S.down('Space'); await S.fast(2); await S.down(key); let held = true, n = 0;
    await until(S, (q) => {
      n++; if (VERBOSE > 1) console.log('      ', q.x, q.y, q.vx, q.vy, q.gr);
      if (held && (key === 'ArrowRight' ? q.x >= tx : q.x <= tx)) { held = false; S.up(key); }
      return n > 4 && q.gr && q.vy >= 0;
    }, 120);
    if (held) await S.up(key); await S.up('Space'); await S.fast(RHYTHM); return note(S, label);
  };
  // F1: the west stair is right at the door (landings at feet 592, 552, 512), then up onto F2
  await walkTo(S, 40); await S.react();
  let p = await hop(64, 'landing 1'); p = await hop(136, 'landing 2'); p = await hop(110, 'landing 3'); p = await hop(196, 'F2', 144);
  if (p.y !== 488) return { pass: false, detail: { stuck: 'F1 stairs', at: [p.x, p.y] } };
  // F2: east past the guard to the east stair (landings 448, 408, 376), then up left onto F3
  await S.react(); p = await sneakPast(S, 700); await note(S, 'F2 east');
  p = await hop(708, 'e-landing 1'); p = await hop(708, 'e-landing 2'); p = await hop(690, 'e-landing 3'); p = await hop(630, 'F3', 664);
  if (p.y !== 344) return { pass: false, detail: { stuck: 'F2 east stair', at: [p.x, p.y] } };
  // F3: west past the lookout to the west stair (landings 304, 264, 224), then up onto F4
  await S.react(); p = await sneakPast(S, 60); await note(S, 'F3 west');
  p = await hop(64, 'w-landing 1'); p = await hop(136, 'w-landing 2'); p = await hop(110, 'w-landing 3'); p = await hop(196, 'F4', 144);
  if (p.y !== 200) return { pass: false, detail: { stuck: 'F3 stairs', at: [p.x, p.y] } };
  // F4: east past the guard into the lift shaft; climb its east wall (Up held, Space for climb-jumps) to the
  // opening at the top and step out east to the machine room door
  await S.react(); p = await sneakPast(S, 700); await note(S, 'F4 east');
  await S.down('ArrowRight'); await until(S, (q) => q.x >= 774, 120); await S.down('ArrowUp'); await S.tap('Space', 14);
  p = await until(S, (q) => q.wall === 1 || q.gr, 60); await S.fast(4); p = await note(S, 'shaft wall');
  for (let k = 0; k < 10 && p.y > 104 && p.room === 't2'; k++) {
    await S.tap('Space', 10); p = await until(S, (q) => q.vy >= -30 || q.y <= 104 || !q.wall, 40); await S.fast(2);
    if (VERBOSE) console.log('    climb', p.x, p.y, p.wall);
  }
  await S.up('ArrowUp');
  p = await until(S, (q) => q.room !== 't2', 400); await S.up('ArrowRight');
  p = await note(S, 'after exit');
  return { pass: p.room === 't3' && p.state !== 'caught', detail: {} };
});

// t3 Jade Hall: along the gaming floor over the mahjong tables past two enforcers, climb the safe cabinet, take
// the red envelope (sets off the alarm), drop behind the cabinet and down the floor hatch (exit 2 -> t4).
await run('t3 jade hall: tables -> cabinet climb -> envelope -> hatch (exit 2 -> t4)', 't3', '1', async (S) => {
  await note(S, 'arrive'); await S.react();
  let p = await sneakPast(S, 1028, 1800, true); await note(S, 'at cabinet'); const coins0 = p.coins;
  if (p.x < 1000) return { pass: false, detail: { stuck: 'floor', at: [p.x, p.y] } };
  // climb the cabinet's face: jump onto it, grip (Up held), climb-jumps to the top, over the lip
  await S.react();
  await S.down('ArrowRight'); await S.down('ArrowUp'); await S.tap('Space', 14);
  p = await until(S, (q) => q.wall === 1 || q.gr, 40); await S.fast(4); await note(S, 'cabinet face');
  for (let k = 0; k < 2; k++) {
    await S.tap('Space', 10); p = await until(S, (q) => q.vy >= -50, 40); await S.fast(2);
    if (VERBOSE) console.log('    climb', p.x, p.y, p.wall, p.gr);
  }
  // the grip gives out short of the top: kick off the face and dash up and right over the lip
  await S.up('ArrowRight'); await S.down('ArrowLeft'); await S.tap('Space', 3); await S.up('ArrowLeft'); await S.down('Space');
  p = await until(S, (q) => q.vy > -60, 40);
  await S.down('ArrowRight'); await S.tap('ShiftLeft', 3); await S.up('Space');
  await S.up('ArrowUp'); p = await until(S, (q) => q.gr, 60); await note(S, 'cabinet top');
  if (p.y > 96) return { pass: false, detail: { stuck: 'cabinet', at: [p.x, p.y] } };
  p = await until(S, (q) => q.x >= 1090, 120); await S.up('ArrowRight'); p = await note(S, 'envelope');
  const took = p.coins > coins0;
  await S.react();
  // the alarm: off the back of the cabinet and down the hatch
  p = await sneakPast(S, 1232, 400); await until(S, (q) => q.room !== 't3', 300);
  p = await note(S, 'after exit');
  return { pass: p.room === 't4' && took && p.state !== 'caught', detail: { envelope: took } };
});

// t4 Chute Escape: the alarm is on. Down the laundry floors back and forth: dash-jump the live wires, ground-dash
// under the fallen shutter, swipe or outrun the guards, and out the street door at the bottom (exit 2 -> the end).
await run('t4 chute escape: wires -> shutter -> slabs -> street (exit 2 -> end)', 't4', '1', async (S) => {
  // slide-jump: ground-dash at the takeoff, jump as the slide ends (the dash is back), dash again on the way down
  const dashJump = async (key, takeoff, label) => {
    await S.down(key); await until(S, (q) => (key === 'ArrowRight' ? q.x >= takeoff : q.x <= takeoff), 300);
    await S.tap('ShiftLeft', 1); await S.fast(9); await S.down('Space');
    await until(S, (q) => q.vy > 120, 60); await S.tap('ShiftLeft', 2);
    await until(S, (q) => { if (VERBOSE > 1) console.log('      dj', q.x, q.y, q.vx, q.vy, q.gr, q.state); return q.gr && q.vy >= 0; }, 120);
    await S.up('Space'); await S.up(key); return note(S, label);
  };
  const drop = async (key, x, label) => { const p = await sneakPast(S, x, 600); await until(S, (q) => q.gr, 200); return note(S, label); };
  let p = await until(S, (q) => q.gr, 120); await note(S, 'arrive'); await S.react();
  // slab 1: east past the guard, over the wires (x 320-448)
  p = await sneakPast(S, 220); p = await dashJump('ArrowRight', 262, 'over wires 1');
  if (p.x < 452 || p.y !== 336) return { pass: false, detail: { stuck: 'wires 1', at: [p.x, p.y] } };
  p = await drop('ArrowRight', 720, 'slab 2'); await S.react();
  // slab 2: west over the wires (x 400-488)
  p = await sneakPast(S, 590); p = await dashJump('ArrowLeft', 546, 'over wires 2');
  if (p.x > 396 || p.y !== 528) return { pass: false, detail: { stuck: 'wires 2', at: [p.x, p.y] } };
  p = await drop('ArrowLeft', 80, 'slab 3'); await S.react();
  // slab 3: east, ground-dash under the fallen shutter's gap (x 240-328), past the lookout
  await S.down('ArrowRight'); await until(S, (q) => q.x >= 222, 300); await S.tap('ShiftLeft', 2);
  p = await until(S, (q) => q.x >= 336, 120); await S.up('ArrowRight'); // ducked under the gap Kit keeps crawling
  p = await note(S, 'under shutter');
  if (p.x < 332) return { pass: false, detail: { stuck: 'shutter', at: [p.x, p.y] } };
  p = await drop('ArrowRight', 720, 'slab 4'); await S.react();
  // slab 4: west past the enforcer, drop to the street floor
  p = await drop('ArrowLeft', 80, 'floor'); await S.react();
  // floor: east, dash-jump the wires (x 240-344), out the street door (x 640-704)
  p = await sneakPast(S, 140); p = await dashJump('ArrowRight', 182, 'over wires 3');
  if (p.x < 348) return { pass: false, detail: { stuck: 'wires 3', at: [p.x, p.y] } };
  p = await sneakPast(S, 672, 600); await until(S, (q) => q.ended || q.room !== 't4', 300);
  p = await note(S, 'after exit');
  return { pass: p.ended && p.state !== 'caught', detail: { ended: p.ended, state: p.state } };
});

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every((r) => r.pass) ? 0 : 1);
