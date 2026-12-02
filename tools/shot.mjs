// Dev tool: load the local build in headless Chromium, run a scripted input sequence, save screenshots.
// Usage: node tools/shot.mjs <outDir> [query] [steps-json]
// steps: [{wait:ms}|{down:"ArrowRight"}|{up:"ArrowRight"}|{shot:"name"}|{eval:"js"}]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'shots');
const query = process.argv[3] || '?play';
const steps = JSON.parse(process.argv[4] || '[{"wait":1500},{"shot":"start"}]');
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(`http://localhost:${port}/${query}`);

for (const s of steps) {
  if (s.click) await page.click('canvas');
  if (s.mouse) await page.mouse.move(s.mouse[0], s.mouse[1]);
  if (s.wait) await page.waitForTimeout(s.wait);
  if (s.down) await page.keyboard.down(s.down);
  if (s.up) await page.keyboard.up(s.up);
  if (s.press) await page.keyboard.press(s.press);
  if (s.eval) logs.push('[eval] ' + JSON.stringify(await page.evaluate(s.eval)));
  if (s.shot) await page.screenshot({ path: path.join(out, s.shot + '.png') });
}
console.log(logs.join('\n'));
await browser.close(); server.close();
