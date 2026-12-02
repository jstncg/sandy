// Real-input check of the PUBLISHED single-file build (dist/index.html) inside an iframe, like the claude.ai artifact
// frame: real time loop (no ?test), trusted mouse and keyboard events from Playwright, screenshots as proof.
// Usage: PW=... node tools/real-input.mjs <outDir>
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'test-results/real'); fs.mkdirSync(out, { recursive: true });
const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/frame.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<body style="margin:0;background:#222"><iframe id=f src="/dist/index.html${req.url.includes('?') ? '?' + req.url.split('?')[1] : ''}" style="border:0;width:960px;height:540px;margin:20px"></iframe></body>`); return; }
  const p = path.join(root, decodeURIComponent(u));
  if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html' }); fs.createReadStream(p).pipe(res);
}).listen(0);
const base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, pass, detail) => { results.push({ name, pass }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`); };

async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 580 } });
  await page.goto(`${base}/frame.html${query ? '?' + query : ''}`);
  const frame = page.frames().find((f) => f.url().includes('/dist/'));
  await frame.waitForFunction(() => window.__game && window.__game.room);
  return { page, frame, g: (fn) => frame.evaluate(fn) };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. title shows controls and a cursor; click starts and focuses; Shift dashes; pink dot ready
{
  const { page, g } = await open('all');
  await page.mouse.move(520, 300); await wait(400);
  await page.screenshot({ path: path.join(out, '1-title.png') });
  await page.mouse.click(500, 280); await wait(1200);
  const s0 = await g(() => ({ state: __game.state, dash: __game.player.abilities.dash, hook: __game.player.abilities.grapple, dashes: __game.player.dashes }));
  check('click on the title starts the game, all moves unlocked', s0.state === 'play' && s0.dash && s0.hook, s0);
  await page.keyboard.down('ArrowRight'); await wait(250);
  let maxV = 0, sawDash = false;
  await page.keyboard.down('Shift');
  for (let i = 0; i < 20; i++) { const v = await g(() => ({ vx: __game.player.vx, d: __game.player.dashT })); maxV = Math.max(maxV, v.vx); sawDash = sawDash || v.d > 0; await wait(10); }
  await page.keyboard.up('Shift');
  await page.screenshot({ path: path.join(out, '2-dash-shift.png') });
  check('Shift dashes (real keyboard, inside an iframe)', sawDash && maxV > 200, { maxVx: Math.round(maxV) });
  await page.keyboard.up('ArrowRight'); await wait(600);
  await page.keyboard.down('KeyX'); let sawX = false;
  for (let i = 0; i < 15; i++) { sawX = sawX || (await g(() => __game.player.dashT > 0)); await wait(10); }
  await page.keyboard.up('KeyX');
  check('X dashes too', sawX, {});
  await page.keyboard.down('Space'); await wait(120); const j = await g(() => __game.player.vy); await page.keyboard.up('Space');
  check('Space jumps', j < -100, { vy: Math.round(j) });
  await page.close();
}
// 2. grapple with a real mouse click near a sign in the rooftops
{
  const { page, frame, g } = await open('room=roofs&x=318&y=208');
  await page.mouse.click(500, 280); await wait(800);
  await g(() => { __game.enemies.length = 0; });
  const sg = await g(() => __game.room.grapplePoints[0]);
  const cam = await g(() => __game.cam);
  const box = await (await frame.frameElement()).boundingBox();
  const sx = box.x + (sg.x - cam.x + 18) * 2, sy = box.y + (sg.y - cam.y + 14) * 2; // a sloppy click, ~20 px off
  await page.mouse.move(sx, sy); await wait(150);
  await page.screenshot({ path: path.join(out, '3-aim.png') });
  await page.mouse.down(); await wait(60); await page.mouse.up();
  await wait(350);
  const gp = await g(() => !!__game.player.grapple);
  await page.screenshot({ path: path.join(out, '4-swing.png') });
  check('a quick, sloppy real click hooks the sign and the rope stays on', gp, {});
  await page.close();
}
console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
await browser.close(); server.close();
process.exit(results.every((r) => r.pass) ? 0 : 1);
