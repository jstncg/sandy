// After a push to main: prove GitHub Pages serves it (a deploy once never went live and nobody noticed for an hour).
// Pages serves main's root as is, so "live" = the latest Pages build is this commit and finished, and the live page is
// this repo's index.html. Needs the gh CLI signed in. Usage: node tools/verify-live.mjs [url] [--tries N] [--wait ms]
// (PAGES_BUILD_JSON stands in for the gh call in tools/check-verify-live.mjs.)
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? +args[i + 1] : d; };
const url = args.find((a) => /^https?:/.test(a)) || 'https://jstncg.github.io/sandy/';
const tries = opt('--tries', 40), wait = opt('--wait', 10000);
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root }).toString().trim();
const want = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const build = () => {
  try { return JSON.parse(process.env.PAGES_BUILD_JSON || execFileSync('gh', ['api', 'repos/jstncg/sandy/pages/builds/latest'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString()); }
  catch (e) { return { status: 'unreadable', commit: null }; }
};
console.log(`shipping ${sha.slice(0, 7)}`);
let got = '';
for (let i = 0; i < tries; i++) {
  const b = build();
  let page = null;
  try { const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'v=' + Date.now(), { headers: { 'cache-control': 'no-cache' } }); page = r.ok ? await r.text() : null; } catch (e) { page = null; }
  got = `Pages build ${String(b.commit || '').slice(0, 7) || 'none'} ${b.status}, page ${page === want ? 'matches' : page ? 'differs' : 'unreachable'}`;
  if (b.commit === sha && b.status === 'built' && page === want) { console.log(`LIVE  ${url} serves ${sha.slice(0, 7)}`); process.exit(0); }
  if (b.commit === sha && b.status === 'errored') break;
  if (i < tries - 1) await new Promise((r) => setTimeout(r, wait));
}
console.log(`\n!!! NOT LIVE !!!  ${url}: ${got}, expected ${sha.slice(0, 7)} built. The push did not reach the site.\n`);
process.exit(1);
