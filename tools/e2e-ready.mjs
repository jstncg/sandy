// Ready gate + replay checks (Justin, Dec 3): a scene starts with Kit planted for a beat and a key held across the start
// does nothing until it is pressed again; replays cut out every frame Kit spent in the Sandevistan (the camera can't see
// it) with a static burst, and never show the slow-time grade. Step-driven (?play&test&zone=1-1). Usage: node tools/e2e-ready.mjs
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(p).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0, checks = 0;
const check = (name, pass, detail) => { checks++; if (pass !== true) { fails++; pass = false; } console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };
const page = await browser.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(base + 'index.html?play&test&deadwait&ready&zone=1-1');
await page.waitForFunction(() => window.__game && window.__step);
await page.evaluate(() => { __game.enemies.length = 0; __step(60); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' })); __step(2); });
// D is held (as if running into the next scene) when the scene restarts
const gate = await page.evaluate(() => {
  const g = __game, p = g.player, k = (c, d) => window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: c }));
  __resetZone('restart'); const x0 = g.player.x; __step(60);
  const heldMove = Math.round(Math.abs(g.player.x - x0));
  k('KeyD', false); __step(2); const x1 = g.player.x; k('KeyD', true); __step(12); k('KeyD', false); // 12 frames: 1-1 starts in the noodle shop, its arcs are ~44 px east
  return { heldMove, pressMove: Math.round(g.player.x - x1), readyT: +g.readyT.toFixed(2) };
});
check('a key held across the scene start does nothing until it is pressed again', gate.heldMove <= 1 && gate.pressMove >= 15, gate);
const frz = await page.evaluate(() => {
  const g = __game, p = g.player, k = (c, d) => window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: c }));
  __resetZone('restart'); const x0 = g.player.x; __step(2); k('KeyD', true); __step(12); const early = Math.round(Math.abs(g.player.x - x0)); let later = 0; for (let i = 0; i < 40; i++) { __step(1); later = Math.max(later, Math.round(Math.abs(g.player.x - x0))); } k('KeyD', false); // max: in 1-1 Kit starts in the noodle shop and walking on hits its arcs (stage 1 roll beat)
  return { early, later, x0, ready: g.readyT, keys: g.readyKeys ? [...g.readyKeys] : null, state: g.state, caught: p.caught };
});
check('Kit stays planted for the ready beat, then moves', frz.early <= 1 && frz.later >= 15, frz);
// replay: a fake recording, Kit walks right 1 px a frame; frames 30-59 are in the Sandevistan
const rp = await page.evaluate(() => {
  const g = __game, p0 = JSON.parse(JSON.stringify({ x: g.player.x, y: g.player.y, w: g.player.w, h: g.player.h, facing: 1, ghosts: [] }));
  const frames = [];
  for (let i = 0; i < 90; i++) frames.push({ p: { ...g.player, ghosts: [], x: p0.x + i, slowmo: i >= 30 && i < 60 }, en: [], b: [], cam: { ...g.cam }, boss: null, wt: i / 60, sv: i >= 30 && i < 60 ? 1 : 0, ev: null });
  frames[10].sx = [['slash', []]]; frames[40].sx = [['gunshot', [{}]]]; frames[70].sx = [['kill', []]]; // the try's sounds (frame 40 is in the slow)
  const seg = { zone: g.zone.id, room: g.room, props: g.props, guides: g.guides, lanterns: g.lanterns, still: [], frames, ev: [] };
  const A = __audio(), g0 = A.glitch; let glitches = 0; A.glitch = (...a) => { glitches++; return g0 && g0.apply(A, a); };
  __startReplay([seg]);
  const R = g.replay; R.sp = 2; // 1x
  const seen = [], vis = [];
  for (let i = 0; i < 120 && g.replay; i++) { __step(1); if (g.replay) { seen.push(Math.round(g.player.x - p0.x)); vis.push(g.slow.vis); } }
  const heard = (g.replay && g.replay.heard || []).slice(0, 6); A.glitch = g0;
  return { shownSlow: seen.filter((d) => d >= 30 && d < 60).length, jump: seen.some((d, i) => i && seen[i - 1] < 30 && d >= 60), cutN: g.replay && g.replay.cutN, maxVis: Math.max(...vis), heard, glitches };
});
check('replays cut out the Sandevistan frames (Kit jumps across them), with a static burst and no slow grade', rp.shownSlow === 0 && rp.jump && rp.cutN >= 1 && rp.maxVis === 0, rp);
check('the replay plays the try\'s sounds in order, none from inside the Sandevistan, and a glitch on each skip', rp.heard.slice(0, 2).join() === 'slash,kill' && !rp.heard.includes('gunshot') && rp.glitches === rp.cutN && rp.glitches >= 1, { heard: rp.heard, glitches: rp.glitches });
check('no page errors', errors.length === 0, errors.slice(0, 3));
console.log(fails ? `${fails} FAILED` : `ALL PASS (${checks} checks)`);
await browser.close(); server.close(); process.exitCode = fails ? 1 : 0;
