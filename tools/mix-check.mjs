// Mix check (Dec 4, Justin: "make the music louder and the rain a little quieter"): boots the game in a room, starts
// the audio at the default volume, and measures the output (audio.meter(): RMS after the limiter, 23 ms windows):
//   total = music + ambience, rain = ambience alone (music off), music = sqrt(total^2 - rain^2) (power difference;
//   the two are uncorrelated), and the loudest window seen. Prints JSON in dBFS.
//   node tools/mix-check.mjs [room=m1]
// Exit 1 if the music doesn't play, or the loudest window reaches 0 dBFS (clipping).
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.js': 'text/javascript', '.mp3': 'audio/mpeg', '.html': 'text/html' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const roomId = process.argv[2] || 'm1';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await b.newPage({ viewport: { width: 960, height: 540 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
await page.goto(`http://localhost:${server.address().port}/?play&room=${roomId}&test`);
await page.waitForFunction(() => window.__audio && window.__game, null, { timeout: 30000 });
const r = await page.evaluate(async () => {
  const A = typeof window.__audio === 'function' ? window.__audio() : window.__audio, wait = (ms) => new Promise((res) => setTimeout(res, ms));
  A.start(); A.setMuted(false); A.setVolume(0.8);
  for (let i = 0; i < 150 && !(A.debug().track === 'playing' && A.debug().samples === 'ready'); i++) await wait(100);
  A.meter(); await wait(4000); // rain fades in over ~1.2 s time constants
  const rms = async (ms) => { let s = 0, n = 0, pk = 0; const t0 = performance.now(); while (performance.now() - t0 < ms) { const m = A.meter(); s += m * m; n++; pk = Math.max(pk, m); await wait(20); } return { rms: Math.sqrt(s / n), pk }; };
  const total = await rms(6000);
  A.music(false); await wait(3000);
  const rain = await rms(5000);
  A.music(true); await wait(2000);
  return { track: A.debug().track, total, rain };
});
await b.close(); server.close();
const db = (v) => +(20 * Math.log10(Math.max(v, 1e-9))).toFixed(1);
const music = Math.sqrt(Math.max(0, r.total.rms ** 2 - r.rain.rms ** 2));
const out = { room: roomId, track: r.track, totalDb: db(r.total.rms), musicDb: db(music), rainDb: db(r.rain.rms), musicOverRainDb: +(db(music) - db(r.rain.rms)).toFixed(1), loudestWindowDb: db(Math.max(r.total.pk, r.rain.pk)) };
console.log(JSON.stringify(out));
if (r.track !== 'playing' || out.loudestWindowDb >= 0) { console.log('FAIL'); process.exit(1); }
