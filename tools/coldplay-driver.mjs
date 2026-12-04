// Cold-play driver (playbook browser-game step 9): one hidden browser on the BUILT game, driven over HTTP so a tester
// with no code access plays from screenshots and real keys only. Real-time play, so pause with Escape while thinking.
//   node tools/coldplay-driver.mjs <port> <shotdir> [query]    (query default: '' = the title screen)
//   POST /act  {"steps":[{"key":"KeyD","ms":400}, {"keys":["KeyD","Space"],"ms":200}, {"click":[x,y],"button":0},
//               {"move":[x,y]}, {"wait":300}]}  -> {"shot":"<png path>"}   (x,y in the 480x270 game picture)
//   GET  /shot -> {"shot":"<png path>"}
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const [port, shotdir, q = ''] = process.argv.slice(2); fs.mkdirSync(shotdir, { recursive: true });
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.mp3': 'audio/mpeg', '.png': 'image/png', '.json': 'application/json' };
const files = http.createServer((req, res) => { const p = path.join(root, 'dist', decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await b.newPage({ viewport: { width: 960, height: 540 } });
await page.goto(`http://localhost:${files.address().port}/index.html${q ? '?' + q : ''}`);
await page.waitForTimeout(1500);
let n = 0;
const shot = async () => { const f = path.join(shotdir, `s${String(++n).padStart(4, '0')}.png`); await page.screenshot({ path: f }); return f; };
const box = async () => page.locator('canvas').first().boundingBox();
const toPage = async (x, y) => { const r = await box(); return [r.x + x / 480 * r.width, r.y + y / 270 * r.height]; };
http.createServer(async (req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); await new Promise((r) => req.on('end', r));
  try {
    if (req.method === 'POST' && req.url === '/act') {
      for (const s of JSON.parse(body || '{}').steps || []) {
        if (s.move) { const [x, y] = await toPage(...s.move); await page.mouse.move(x, y); }
        if (s.click) { const [x, y] = await toPage(...s.click); await page.mouse.move(x, y); await page.mouse.down({ button: s.button === 2 ? 'right' : 'left' }); await page.waitForTimeout(40); await page.mouse.up({ button: s.button === 2 ? 'right' : 'left' }); }
        const keys = s.keys || (s.key ? [s.key] : []);
        for (const k of keys) await page.keyboard.down(k);
        if (keys.length || s.wait) await page.waitForTimeout(s.ms ?? s.wait ?? 80);
        for (const k of keys.reverse()) await page.keyboard.up(k);
      }
    }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ shot: await shot() }));
  } catch (e) { res.writeHead(500); res.end(String(e)); }
}).listen(+port, () => console.log('coldplay driver on', port));
