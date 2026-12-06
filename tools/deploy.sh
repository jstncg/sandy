#!/bin/bash
# The game itself goes live on every push to main: GitHub Pages serves main's root as is. This script is for the
# scoreboard API (worker/index.js): it checks Pages serves this commit, then deploys the API to its Cloudflare Worker. The first run also creates the D1 database "sandy-scores" and writes its id into
# wrangler.toml (tables are made by the Worker on first use, so there is no migration step).
set -euo pipefail
cd "$(dirname "$0")/.."
node tools/build.mjs
if ! grep -q '^database_id' wrangler.toml; then
  dbid() { npx --yes wrangler@4 d1 list --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const d=JSON.parse(s).find(x=>x.name==="sandy-scores");process.stdout.write(d?d.uuid:"")}catch(e){}})'; }
  ID=$(dbid)
  if [ -z "$ID" ]; then npx --yes wrangler@4 d1 create sandy-scores >/dev/null; ID=$(dbid); fi
  [ -n "$ID" ] || { echo "could not find or create the sandy-scores D1 database"; exit 1; }
  node -e 'const fs=require("fs");const f="wrangler.toml";fs.writeFileSync(f,fs.readFileSync(f,"utf8").replace(/database_name = "sandy-scores"\n/,m=>m+"database_id = \""+process.argv[1]+"\"\n"))' "$ID"
  echo "scoreboard database: sandy-scores ($ID)"
fi
node tools/verify-live.mjs https://jstncg.github.io/sandy/ # fails loudly if Pages doesn't serve this commit
npx --yes wrangler@4 deploy # the API, and the redirect from sandy.ryulabs.co
