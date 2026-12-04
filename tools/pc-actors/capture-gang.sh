#!/usr/bin/env bash
# One pixelcore frame per gang-sheet moment (demo=gang, the scene seeks its track to tick/60 s), then the sheet.
#   S=<pixelcore skill dir> PX_PORT=<port> [PARAMS='&light=neutral'] tools/pc-actors/capture-gang.sh <out dir>
set -euo pipefail
out=${1:?out dir}; mkdir -p "$out"
for s in $(node -e "import('./tools/pc-actors/gang-sheet-samples.js').then(m=>console.log(m.GANG_SAMPLES.map(([l,t])=>l+'='+t).join(' ')))"); do
  l=${s%=*}; t=${s#*=}
  node "$S/scripts/shot.mjs" tools/pc-actors/index.html --params "demo=gang&t=$(node -e "console.log($t/60)")${PARAMS:-}" --timeout 120000 --out "$out/g_$l.png" | tail -1
done
node tools/pc-actors/gang-sheet.mjs "$out" --skill "$S"
