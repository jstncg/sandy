// Camera smoothness meter (Justin, Dec 4: "the camera work also feels a little weird? like not smooth enough. i feel
// really dizzy playing it"). For each stage's first zone, a scripted fast run with real key events (run right, jumps,
// a roll, a Sandevistan, a turn back and forth) records the camera every frame at 60 fps and reports:
//   acc  mean / p95 |camera acceleration| in px/s^2 (second difference of position)
//   jerk mean / p95 |camera jerk| in px/s^3 (third difference)
//   vjump  plain jumps (same floor, under 50 frames in the air, no restart near) during which the camera moved
//          vertically more than 2 px, out of `jumps`
//   rev   direction reversals of camera velocity (x and y, ignoring speeds under 3 px/s): jitter
//   hopMoves  of 5 jumps on the spot before the run, how many moved the camera vertically more than 2 px (hopMaxPx: most)
// Frames where the camera jumps more than 40 px, or the game isn't in play (a death's rewind tape, a replay), are left
// out and counted as `snaps` (Kit can still die in a pit or an arc on the way).
// Usage: node tools/cam-meter.mjs [--clip <dir> <label>] [--json out.json]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = process.env.CM_ROOT ? path.resolve(process.env.CM_ROOT) : path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'); // CM_ROOT: measure another checkout (before/after)
const args = process.argv.slice(2);
const clipAt = args.indexOf('--clip'), clipDir = clipAt >= 0 ? args[clipAt + 1] : null, clipLabel = clipAt >= 0 ? args[clipAt + 2] : 'run';
const jsonAt = args.indexOf('--json'), jsonOut = jsonAt >= 0 ? args[jsonAt + 1] : null;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mp3': 'audio/mpeg', '.png': 'image/png' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// The script: [frame, 'down'|'up', code], 10 s. On top of it Kit jumps by himself whenever a wall stops him (held 12
// frames, so he climbs steps and gets over walls), so the run covers ground in every stage.
const SCRIPT = [
  [0, 'down', 'ArrowRight'],
  [30, 'down', 'Space'], [38, 'up', 'Space'],
  [75, 'down', 'Space'], [95, 'up', 'Space'],
  [110, 'down', 'KeyS'], [113, 'up', 'KeyS'],
  [140, 'down', 'ShiftLeft'], [200, 'up', 'ShiftLeft'],
  [150, 'down', 'Space'], [160, 'up', 'Space'],
  [215, 'up', 'ArrowRight'], [215, 'down', 'ArrowLeft'],
  [240, 'down', 'Space'], [248, 'up', 'Space'],
  [262, 'up', 'ArrowLeft'], [262, 'down', 'ArrowRight'],
  [285, 'up', 'ArrowRight'], [285, 'down', 'ArrowLeft'], [300, 'up', 'ArrowLeft'], [300, 'down', 'ArrowRight'],
  [320, 'down', 'Space'], [330, 'up', 'Space'],
  [400, 'down', 'Space'], [410, 'up', 'Space'],
  [430, 'down', 'KeyS'], [433, 'up', 'KeyS'],
  [470, 'up', 'ArrowRight'], [470, 'down', 'ArrowLeft'], [520, 'up', 'ArrowLeft'], [520, 'down', 'ArrowRight'],
  [560, 'down', 'Space'], [575, 'up', 'Space'],
  [599, 'up', 'ArrowRight'],
];
const N = 600;

function stats(cam, air, kit) {
  const dt = 1 / 60, snaps = new Set();
  for (let i = 1; i < cam.length; i++) if (Math.hypot(cam[i].x - cam[i - 1].x, cam[i].y - cam[i - 1].y) > 40 || kit[i].st !== 'play' || kit[i - 1].st !== 'play') snaps.add(i);
  const ok = (i, k) => { for (let j = i - k + 1; j <= i; j++) if (snaps.has(j)) return false; return true; };
  const acc = [], jerk = [];
  for (let i = 2; i < cam.length; i++) if (ok(i, 2)) acc.push(Math.hypot(cam[i].x - 2 * cam[i - 1].x + cam[i - 2].x, cam[i].y - 2 * cam[i - 1].y + cam[i - 2].y) / (dt * dt));
  for (let i = 3; i < cam.length; i++) if (ok(i, 3)) jerk.push(Math.hypot(cam[i].x - 3 * cam[i - 1].x + 3 * cam[i - 2].x - cam[i - 3].x, cam[i].y - 3 * cam[i - 1].y + 3 * cam[i - 2].y - cam[i - 3].y) / (dt * dt * dt));
  let rev = 0;
  for (const k of ['x', 'y']) {
    let last = 0;
    for (let i = 1; i < cam.length; i++) {
      if (!ok(i, 1)) { last = 0; continue; }
      const v = (cam[i][k] - cam[i - 1][k]) / dt;
      if (Math.abs(v) < 3) continue;
      const s = Math.sign(v); if (last && s !== last) rev++; last = s;
    }
  }
  // jumps that land on the floor they left: how far did the camera move vertically while Kit was in the air?
  let vjump = 0, jumps = 0;
  for (const a of air) { // plain jumps only: back on the same floor within 50 frames, all of it in play
    if (Math.abs(a.y1 - a.y0) > 3 || a.i1 - a.i0 > 50) continue;
    let skip = false; for (let i = Math.max(1, a.i0 - 10); i <= a.i1; i++) if (snaps.has(i)) skip = true; if (skip) continue; jumps++; let lo = Infinity, hi = -Infinity; for (let i = a.i0; i <= a.i1 && i < cam.length; i++) { lo = Math.min(lo, cam[i].y); hi = Math.max(hi, cam[i].y); } if (hi - lo > 2) { vjump++; if (process.env.CM_VJ) console.log('vjump', a.i0, a.i1, a.y0, a.y1, cam.slice(Math.max(0, a.i0 - 3), a.i1 + 1).map((c) => c.y.toFixed(1)).join(' ')); } }
  const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1), p95 = (a) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length * 0.95)] || 0; };
  return { accMean: Math.round(mean(acc)), accP95: Math.round(p95(acc)), jerkMean: Math.round(mean(jerk)), jerkP95: Math.round(p95(jerk)), vjump, jumps, rev, snaps: snaps.size };
}

const out = {};
for (const n of (process.env.CM_STAGES || '1,2,3,4').split(',').map(Number)) {
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html?play&test&zone=${n}-1`);
  await page.waitForFunction(() => window.__game && window.__step && __game.zone);
  const shots = clipDir && n === 3 ? path.join(clipDir, `frames-${clipLabel}`) : null;
  if (shots) { fs.rmSync(shots, { recursive: true, force: true }); fs.mkdirSync(shots, { recursive: true }); }
  // first, five jumps on the spot: a camera with platform snapping shouldn't move vertically for any of them
  const hop = await page.evaluate(() => {
    const g = __game, out = [];
    for (let i = 0; i < 40; i++) __step(1); // settle
    for (let j = 0; j < 5; j++) {
      const y0 = g.player.y; let lo = Infinity, hi = -Infinity;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
      for (let i = 0; i < 55; i++) { if (i === 10) window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })); g.player.invuln = 99; __step(1); lo = Math.min(lo, g.cam.y); hi = Math.max(hi, g.cam.y); }
      out.push({ same: Math.abs(g.player.y - y0) < 3 && g.player.grounded, move: hi - lo });
    }
    return out;
  });
  const cam = [], air = [], kit = [];
  let cur = null;
  for (let f = 0; f < N; f++) {
    const r = await page.evaluate(([f, ev]) => {
      const g = __game;
      for (const [code, kind] of ev) window.dispatchEvent(new KeyboardEvent(kind === 'down' ? 'keydown' : 'keyup', { code, key: code }));
      if (g.player) { g.player.invuln = 99; g.player.graceT = 99; }
      for (const e of g.enemies) if (!e.dead) e.state = 'patrol';
      const p0 = g.player, st = window.__cm || (window.__cm = { stuck: 0, hold: 0 });
      if (st.hold > 0 && --st.hold === 0) window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyZ' }));
      st.stuck = p0 && Math.abs(p0.vx) < 20 ? st.stuck + 1 : 0;
      if (st.stuck >= 3 && !st.hold) { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ' })); st.hold = 12; st.stuck = 0; }
      __step(1);
      const p = g.player;
      return { x: g.cam.x, y: g.cam.y, grounded: !!(p && p.grounded), py: p ? p.y : 0, px: p ? p.x : 0, shake: g.shake, st: g.state, zone: g.zone && g.zone.id };
    }, [f, SCRIPT.filter((s) => s[0] === f).map((s) => [s[2], s[1]])]);
    cam.push({ x: r.x, y: r.y }); kit.push(r);
    if (!r.grounded && !cur) cur = { i0: f, y0: r.py };
    if (r.grounded && cur) { cur.i1 = f; cur.y1 = r.py; air.push(cur); cur = null; }
    if (shots && f % 2 === 0) await page.screenshot({ path: path.join(shots, String(f / 2).padStart(4, '0') + '.png') });
  }
  let travel = 0; for (let i = 1; i < cam.length; i++) { const d = Math.hypot(cam[i].x - cam[i - 1].x, cam[i].y - cam[i - 1].y); if (d <= 40) travel += d; }
  const sj = hop.filter((h) => h.same);
  out[n] = { ...stats(cam, air, kit), hopMoves: sj.filter((h) => h.move > 2).length + '/' + sj.length, hopMaxPx: +Math.max(0, ...sj.map((h) => h.move)).toFixed(1), travel: Math.round(travel), kitSpan: Math.round(Math.max(...kit.map((k) => k.px)) - Math.min(...kit.map((k) => k.px))), zones: [...new Set(kit.map((k) => k.zone))].join(' '), errors: errors.length };
  if (process.env.CM_ACC) for (let i = 2; i < cam.length; i++) { const a2 = Math.hypot(cam[i].x - 2 * cam[i - 1].x + cam[i - 2].x, cam[i].y - 2 * cam[i - 1].y + cam[i - 2].y) * 3600; if (a2 > 2000 && kit[i].st === 'play') console.log('acc', i, Math.round(a2), cam[i].x.toFixed(1), cam[i].y.toFixed(1), Math.round(kit[i].px), Math.round(kit[i].py), kit[i].grounded); }
  if (process.env.CM_DEBUG) for (let i = 1; i < cam.length; i++) if (kit[i].st !== 'play' && kit[i - 1].st === 'play') console.log('left play', i, JSON.stringify(kit[i - 1]), JSON.stringify(kit[i]));
  console.log(`stage ${n}`, JSON.stringify(out[n]));
  if (shots) {
    const mp4 = path.join(clipDir, `camera-${clipLabel}.mp4`);
    try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', path.join(shots, '%04d.png'), '-vf', 'scale=960:540:flags=neighbor', '-pix_fmt', 'yuv420p', mp4]); console.log('clip', mp4); } catch (e) { console.log('ffmpeg failed', e.message); }
    fs.rmSync(shots, { recursive: true, force: true });
  }
  await page.close();
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 1));
await browser.close(); server.close();
