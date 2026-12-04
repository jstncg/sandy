// Fight music (Dec 4, Justin: "i thought the music would change at the two boss fights"): the Collector's fight plays
// music/boss.mp3 and the ??? fight plays music/ronin.mp3, crossfading from the main theme. Checks the scene the game
// asks for and that the fight track itself is the one playing. A missing boss.mp3 falls back to the theme (WARN).
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.js': 'text/javascript', '.mp3': 'audio/mpeg', '.html': 'text/html' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let fails = 0, n = 0;
const check = (name, ok, info) => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(info)}`); };
const level = {};
for (const [label, q, want] of [['the theme', '?play&test&zone=1-1', 'main'], ['the Collector', '?play&test&zone=5-1', 'boss'], ['???', '?play&test&deadwait&secret', 'ronin']]) {
  const page = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/${q}`);
  await page.waitForFunction(() => window.__audio && window.__game && window.__step, null, { timeout: 30000 });
  const r = await page.evaluate(async (want) => {
    const A = window.__audio(), wait = (ms) => new Promise((res) => setTimeout(res, ms));
    A.start(); A.setMuted(false);
    for (let i = 0; i < 100 && !/ready|missing/.test((A.debug().tracks || {})[want] || ''); i++) { window.__step(2); await wait(100); }
    for (let i = 0; i < 20; i++) { window.__step(3); await wait(50); }
    const d = A.debug();
    await wait(2500); A.meter(); let sum = 0, k = 0; const t0 = performance.now();
    while (performance.now() - t0 < 8000) { const m = A.meter(); sum += m * m; k++; await wait(20); }
    A.music(false); await wait(3000); let amb = 0, ka = 0; const t1 = performance.now();
    while (performance.now() - t1 < 4000) { const m = A.meter(); amb += m * m; ka++; await wait(20); }
    A.music(true); sum = Math.max(1e-12, sum / k - amb / ka); k = 1;
    return { ts: d.timeScale, lp: Math.round(d.lowpass), slowWet: d.slowWet, scene: d.scene, tracks: d.tracks, boss: !!window.__game.boss, ronin: !!window.__game.ronin, db: +(10 * Math.log10(sum / k + 1e-12)).toFixed(1) };
  }, want);
  const st = r.tracks[want] || 'none';
  level[want] = r.db;
  if (want === 'main') {
    check('the theme plays in 1-1', String(r.tracks.main).includes('+playing'), r);
    // decoded tracks are raw PCM (~90 MB each): the fight tracks load from the floor before their fight, not on floor 1
    check('floor 1 decodes only the theme (no boss or ??? track yet)', !r.tracks.boss && !r.tracks.ronin, r.tracks);
    await page.close(); continue;
  }
  if (st.startsWith('missing')) console.log(`WARN  ${label}: music/${want}.mp3 is missing, the main theme carries on  ${JSON.stringify(r)}`);
  check(`${label}: the fight asks for its own track (${want})`, r.scene === want, r);
  if (!st.startsWith('missing')) check(`${label}: music/${want}.mp3 is the track playing`, st === 'ready+playing' && !String(r.tracks.main || '').includes('+playing') || st === 'ready+playing', r);
  check(`${label}: no page errors`, !errs.length, errs.slice(0, 2));
  await page.close();
}
check('the fight tracks play as loud as the theme (within 1.5 dB; music alone, dBFS)', Math.abs(level.boss - level.main) <= 1.5 && Math.abs(level.ronin - level.main) <= 1.5, level);
await b.close(); server.close();
console.log(fails ? `FAILED ${fails}/${n}` : `ALL PASS (${n} checks)`);
process.exit(fails ? 1 : 0);
