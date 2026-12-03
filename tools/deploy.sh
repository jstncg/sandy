#!/bin/bash
# Build the single-file game and deploy it as static assets to a Cloudflare Worker (unlisted, noindex).
set -euo pipefail
cd "$(dirname "$0")/.."
node tools/build.mjs
printf '/*\n  X-Robots-Tag: noindex, nofollow\n' > dist/_headers
printf 'User-agent: *\nDisallow: /\n' > dist/robots.txt
npx --yes wrangler@4 deploy
