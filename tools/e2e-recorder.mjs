// Recorder: Cmd+R starts recording (red dot), Cmd+R again saves a non-empty video. The key must not reach the game
// (R is rewind) or the browser (reload). F9 still works.
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.js': 'text/javascript', '.mp3': 'audio/mpeg', '.html': 'text/html' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let fails = 0, checks = 0; const MIN_CHECKS = 8; // vacuous-truth guard (tools/lint.mjs test-guard)
const check = (name, ok, info) => { checks++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(info)}`); };
const dot = (page) => page.evaluate(() => [...document.body.children].some((d) => d.style && d.style.background === 'rgb(238, 34, 34)'));

for (const key of ['Meta+R', 'F9']) {
  const page = await b.newPage({ viewport: { width: 960, height: 540 }, acceptDownloads: true });
  await page.goto(`http://localhost:${server.address().port}/?play&test&zone=1-1`);
  await page.waitForFunction(() => window.__game && window.__step, null, { timeout: 30000 });
  // a bubble listener added after the game's: if it sees the key, so did the game
  await page.evaluate(() => { window.__leak = 0; addEventListener('keydown', (e) => { if (e.code === 'KeyR' || e.code === 'F9') window.__leak++; }); });
  const url0 = page.url();
  await page.keyboard.press(key);
  check(`${key} starts recording (red dot)`, await dot(page), {});
  await page.evaluate(async () => { for (let i = 0; i < 40; i++) { window.__step(1); await new Promise((r) => setTimeout(r, 50)); } });
  const dl = page.waitForEvent('download', { timeout: 20000 });
  await page.keyboard.press(key);
  const d = await dl, file = await d.path(), size = file ? fs.statSync(file).size : 0;
  check(`${key} again saves a non-empty video`, size > 10000, { name: d.suggestedFilename(), size });
  check(`${key} stops recording (dot gone)`, !(await dot(page)), {});
  const leak = await page.evaluate(() => window.__leak);
  check(`${key} does not reach the game or reload the page`, leak === 0 && page.url() === url0, { leak });
  await page.close();
}
await b.close(); server.close();
if (checks < MIN_CHECKS) { console.log(`FAIL: only ${checks} checks ran (expected at least ${MIN_CHECKS})`); fails++; }
process.exit(fails ? 1 : 0);
