// After a deploy: prove the live page serves the build just made (daily review, Dec 5: on Dec 4 a deploy line never
// went live and Justin found it himself an hour later). Reads the stamp from dist/index.html (tools/build.mjs writes
// <meta name="sandy-build">), fetches the live page with a cache-buster until it shows the same stamp, and exits 1
// loudly if it never does. Usage: node tools/verify-live.mjs [url] [--tries N] [--wait ms]
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? +args[i + 1] : d; };
const url = args.find((a) => /^https?:/.test(a)) || 'https://sandy.ryulabs.co/';
const tries = opt('--tries', 12), wait = opt('--wait', 5000);
const read = (html) => (html.match(/<meta name="sandy-build" content="([^"]+)">/) || [])[1] || null;
const want = read(fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8'));
if (!want) { console.log('FAIL  dist/index.html has no build stamp: run node tools/build.mjs'); process.exit(1); }
console.log(`shipping build ${want}`);
let got = null;
for (let i = 0; i < tries; i++) {
  try { const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'v=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }); got = read(await r.text()); } catch (e) { got = 'unreachable: ' + e.message; }
  if (got === want) { console.log(`LIVE  ${url} serves ${got}`); process.exit(0); }
  if (i < tries - 1) await new Promise((r) => setTimeout(r, wait));
}
console.log(`\n!!! NOT LIVE !!!  ${url} serves ${got || 'no stamp'}, expected ${want}. The deploy did not reach the site.\n`);
process.exit(1);
