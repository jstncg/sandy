# Detail pass (Dec 2, round 2)

Justin: "I think the current lighting and aesthetic of the game look great, but make it much, much more detailed in
terms of the pixel art", especially backgrounds and props, using the original posts as the detail bar.

## Keep
- The lighting, palette, mood, value range, the 480x270 internal resolution, every gameplay tile, every light
  position and enemy/pickup/exit position. Gameplay tests must still pass unchanged (see below).
- Art is drawn by code into painter layers. No image files in the game. Nothing copies an existing game.

## The detail bar
- `/mnt/project-files/another-game/refs/detail/eddietree-frames.jpg` (if it isn't in your container, the repo's
  `refs/locked/*/*.png` carry the same density): every surface carries several small, readable things.
- Locked refs for your room in `refs/locked/` (market, mood-teal for the alley, rooftops, backroom).
- Look at your before screenshot next to them and list what is missing. Typical gaps: flat walls, empty floors,
  props as single rectangles, signs without lettering, windows without interiors.

## What "detailed" means here (at 480x270, every pixel counts)
- Surfaces: brick courses with mortar and broken bricks, stained concrete with water streaks under sills and AC
  units, peeling posters and paper notices on walls, tile grids, corrugated metal with rust runs, wet sheen lines.
- Clutter with silhouettes you can name: potted plants with leaves, plastic stools, crates with slats and labels,
  gas canisters, buckets, bikes or scooters, bin bags, cardboard, bottles, electric meters and breaker boxes, conduit
  pipes with brackets, drain pipes with joints, AC units with fan grilles and drip trays, cable bundles, satellite
  dishes, water tanks with ladders, antenna masts, laundry with varied garments.
- Signs: invented Hanzi/Hangul-like characters drawn as real strokes (not noise), lit tubes with a dim panel, frames,
  brackets, cables down to the wall. Shop fronts with roll-shutter detail, price boards, menus.
- Windows: interiors at night (curtains, a lamp, shelves, a silhouette), mostly dark, a few warm.
- Depth: add at least one more background layer if the room has visible sky (towers with window grids, distant signs,
  rooftop water tanks), plus haze between layers. Foreground silhouettes (a pipe, a cable, a sign edge) in the front
  layer, sparingly, never covering gameplay.
- Small life, cheap: blinking sign letters, a slowly spinning AC fan, steam puffs, a dripping pipe, a TV flicker in
  one window. Use room `hooks.drawDyn` / `hooks.lights` for anything animated; keep it light on CPU.
- Keep every gameplay surface readable: platforms and walls Kit can use keep a clear lit edge; clutter stays off the
  paths and never looks like a platform it isn't.

## Rules for shared code
- You own your room file only (`src/game/rooms/<id>.js`). `market.js` exports helpers other rooms import: keep every
  existing export and its signature; you may add new exports. Don't edit `main.js`, `renderer.js`, `player.js`,
  `enemies.js` or another room.
- Commit on your own branch; trailers per the session. Don't push to `claude/project-thread-rfynv3`.

## Prove it
1. Before and after screenshots at the same framings (entry, middle, set piece, exit):
   `export PW=/opt/node-tools/node_modules/playwright/index.js` then
   `node tools/shot.mjs <dir> '?play&test&room=<id>&entry=<entry>' '[{"eval":"(__game.player.x=..,__game.player.y=..,__step(120))"},{"shot":"name"}]'`
2. A before/after board: one PNG with before on the left and after on the right per framing (PIL is available).
3. Tests still pass: `node tools/playtest.mjs` (market), `node tools/playtest-roofs.mjs . <dir>`,
   `node tools/playtest-backroom.mjs . <dir>`, `ROOT=$PWD node tools/e2e/run.mjs '?play&room=alley&entry=bottom' tools/e2e/alley.js <dir>`.
4. Report: branch, what you added, the board path, test results, anything you couldn't do.
