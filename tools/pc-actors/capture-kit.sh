#!/usr/bin/env bash
# One pixelcore frame per kit-sheet sample (the harness seeks its scripted track to tick/60 s), then the sheet.
#   S=<pixelcore skill dir> PX_PORT=<port> tools/pc-actors/capture-kit.sh <out dir>
set -euo pipefail
out=${1:?out dir}; mkdir -p "$out"
for s in idle=40 run=115 slash=151 slash-up=173 rise=200 fall=226 dash-wind=236 lunge=242 roll=275 run-back=320 wall=360 slow-trail=455; do
  l=${s%=*}; t=${s#*=}
  node "$S/scripts/shot.mjs" tools/pc-actors/index.html --params "demo=kit&t=$(node -e "console.log($t/60)")${PARAMS:-}" --timeout 120000 --out "$out/pc_$l.png" | tail -1
done
node tools/pc-actors/kit-sheet.mjs "$out" --skill "$S"
