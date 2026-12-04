// Sound-effect check (Dec 4): boots the game, starts audio with the music playing, fires each combat sound, measures
// its loudness against the music, and records a listen-check clip of the run.
//   node tools/sfx-check.mjs <out.webm> [--synth]
// --synth blocks sfx/*.mp3 so the old procedural sounds play (an A/B). Prints JSON: the music's RMS and, per sound,
// the peak short-term RMS (audio.meter(), 23 ms windows) and how far that peak sits above the music in dB.
// Exit 1 if the recordings don't load (without --synth), a sound is silent, or one doesn't clear the music.
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const types = { '.js': 'text/javascript', '.mp3': 'audio/mpeg', '.html': 'text/html' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res); }).listen(0);
const out = process.argv[2] || 'sfx-check.webm', synth = process.argv.includes('--synth');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await b.newPage({ viewport: { width: 960, height: 540 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message));
if (synth) await page.route('**/sfx/*.mp3', (r) => r.abort());
// Test-only tap: whatever is connected to the speakers is also sent to a MediaStream we can record.
await page.addInitScript(() => {
  const orig = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dst, ...rest) {
    const r = orig.call(this, dst, ...rest);
    if (dst instanceof AudioDestinationNode) { if (!window.__tap) window.__tap = this.context.createMediaStreamDestination(); orig.call(this, window.__tap); }
    return r;
  };
});
await page.goto(`http://localhost:${server.address().port}/?play&room=m1&test`);
await page.waitForFunction(() => window.__audio && window.__game, null, { timeout: 30000 });
const res = await page.evaluate(async (synth) => {
  const A = typeof window.__audio === 'function' ? window.__audio() : window.__audio, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  A.start(); A.setMuted(false); A.setVolume(0.8);
  for (let i = 0; i < 150 && !(A.debug().track === 'playing' && (synth || A.debug().samples === 'ready')); i++) await wait(100);
  const dbg = A.debug();
  const rec = new MediaRecorder(window.__tap.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 160000 });
  const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
  A.meter(); await wait(1500); // the analyser attaches; let the music settle
  let s = 0, n = 0; { const t0 = performance.now(); while (performance.now() - t0 < 2500) { const m = A.meter(); s += m * m; n++; await wait(20); } }
  const music = Math.sqrt(s / n);
  A.music(false); await wait(2500); let s2 = 0, n2 = 0; { const t0 = performance.now(); while (performance.now() - t0 < 2000) { const m = A.meter(); s2 += m * m; n2++; await wait(20); } }
  const ambience = +Math.sqrt(s2 / n2).toFixed(4); A.music(true); await wait(2500);
  const peak = async (ms) => { let pk = 0; const t0 = performance.now(); while (performance.now() - t0 < ms) { pk = Math.max(pk, A.meter()); await wait(5); } return pk; };
  const seq = [['step', [false]], ['step', [false]], ['step', [true]], ['jump', []], ['land', []], ['splash', []], ['dash', ['dash']],
    ['dash', ['roll']], ['coin', []], ['pickup', []], ['tvOn', []], ['tvOff', []], ['alert', []], ['lockOn', []], ['missile', []],
    ['boom', []], ['zap', []], ['clear', []], ['slash', []], ['slash', []], ['slash', []], ['gunshot', [{}]], ['gunshot', [{}]],
    ['gunshot', [{ pellets: 5 }]], ['kill', []], ['kill', []], ['kill', []], ['splat', [0.5]], ['deflect', []], ['roninTell', []],
    ['emptyMeter', []], ['caught', []], ['death', []], ['rewind', [0.6]], ['glitch', [0.3]], ['slowIn', []], ['slowOut', []]];
  const shots = [];
  for (const [name, args] of seq) { A[name](...args); const pk = await peak(750); shots.push({ name: name + (args[0] && args[0].pellets ? ' (shotgun)' : typeof args[0] === 'string' ? ' ' + args[0] : args[0] === true ? ' wet' : ''), peak: +pk.toFixed(3), overMusicDb: +(20 * Math.log10(pk / music)).toFixed(1) }); }
  A.setTimeScale(0.25); await wait(700); // Sandevistan: a slash and a kill slowed down
  for (const name of ['slash', 'kill']) { A[name](); const pk = await peak(1300); shots.push({ name: name + ' (time slow)', peak: +pk.toFixed(3), overMusicDb: +(20 * Math.log10(pk / music)).toFixed(1) }); }
  A.setTimeScale(1); await wait(900);
  rec.stop(); await new Promise((r) => { rec.onstop = r; });
  const buf = await new Blob(chunks).arrayBuffer();
  let bin = ''; const u8 = new Uint8Array(buf); for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return { dbg: { samples: dbg.samples, sampleCount: dbg.sampleCount, track: dbg.track }, music: +music.toFixed(4), ambience, shots, webm: btoa(bin) };
}, synth);
await b.close(); server.close();
fs.writeFileSync(out, Buffer.from(res.webm, 'base64'));
delete res.webm;
console.log(JSON.stringify({ synth, ...res }, null, 1));
const bad = [];
if (!synth && res.dbg.samples !== 'ready') bad.push('recordings did not load: ' + res.dbg.samples);
for (const s of res.shots) if (!(s.peak > 0.001)) bad.push(s.name + ' is silent'); else if (s.overMusicDb < 0) bad.push(s.name + ' is quieter than the music');
if (bad.length) { console.log('FAIL\n' + bad.join('\n')); process.exit(1); }
console.log('OK', out);
