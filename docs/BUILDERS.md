# Builder brief (fan-out round 1, Dec 2)

Read `PROMPT.md` (Lighting, Building phase), `docs/world.md`, `refs/LOCKED.md`, then `src/game/rooms/market.js`, the
reference room. The market is done and tuned against `refs/locked/market/market.png` and `refs/main-ref/KOWSEO.png`.

## A room is one file
`src/game/rooms/<id>.js` exports `build<Id>()` returning the same shape as `buildMarket()`:

- `tw, th, tiles, w, h`: tile grid from `parseTiles(rows)` (`#` solid, `=` one-way platform, `.` empty), TILE = 8 px.
- `far, mid, play, front`: painter layers (`createLayer`). `play` and `front` are room-sized. Far and mid scroll at
  `farP`/`midP`: size them `W + (w - W) * P + 2` by `H + (h - H) * P + 4`. Mark emissive far/mid pixels with
  `L.set(x, y, c, 250)`. On `play`/`front`: `L.emit` (glow), `L.wet(x, y, w, h, v, surfaceY)` (mirror reflections
  below a surface line), `L.occlude` (blocks light; every solid tile must occlude).
- `ambient`, `sky`: keep low-key (market uses `[0.13, 0.115, 0.18]`). One or two real light sources per screen, the
  rest falls to near-black. Lights: `{x, y, radius, r, g, b, haze, cone?, dirX?, dirY?, flicker?, shadow?}`.
- `hides` (x ranges where Kit is hidden), `puddles`, `start`, `entries` (`{name: {x, y}}`, also used as respawn),
  `checkpoints`, `enemies` (`{kind: 'enforcer'|'lookout', x, y, patrol: [x0, x1] | null, face, turnEvery, loot}`),
  `pickups` (`{kind: 'boots'|'gloves'|'hook', x, y}`), `exits` (`{x0, x1, y0, y1, to, entry}`; `to: 'end'` is the
  ending), `splashLines` (`[x0, x1, y]` surfaces open to rain), `drips` (`[x0, x1, y, yEnd]`).
- Optional `hooks`: `init(api)`, `update(api, dt, events)`, `lights(api)`, `drawDyn(api, dyn, cam)`, `drawHud(api, hud)`.
  `api` has `game, player, room, input, audio, say(msg, secs), setCheckpoint(cp), splash(x, y, n), goTo(room, entry),
  drawText, textWidth, W, H`. Room-specific logic (the safe, the alarm) lives in hooks, not in `main.js`.
- Register it in `src/game/rooms/index.js`. Reuse painters exported from `market.js` (`C`, `sign`, `awning`,
  `shutterFront`, `acUnit`, `window_`, `crate`, `tarp`, `puddle`, `neonGlyphs`, `farLayer`, `midLayer` ...).

Room chain: `market` -> exit `alley`/`bottom` -> `alley` -> `roofs` -> `backroom` -> `end`.

## Files you own
Only your own room file and its line in `rooms/index.js`, plus what your brief names. Don't edit `main.js`,
`renderer.js` or another room. If you truly need an engine change, make the smallest one and say so in your report.

## Test like the critics will
- `export PW=/opt/node-tools/node_modules/playwright/index.js`
- `node tools/shot.mjs <outDir> '?play&room=<id>&entry=<name>&x=..&y=..' '<steps json>'` loads the build headless
  (software GL, so frame times there are not real). Steps: `{wait}`, `{down}`, `{up}`, `{press}`, `{click}`,
  `{eval}` (JS; `window.__game` is the live state), `{shot}`.
- Assert explicit state (`__game.state`, `__game.player.x/y/abilities`, enemy states, `__game.msg`), not "it drew".
- Compare your screenshot side by side with the locked ref for your area. Match its mood: value range, where the
  light sits, how much falls to black, palette. Look at your screenshots; don't judge from code.
- `node tools/build.mjs` must still produce `dist/index.html` without errors.

## Deliver
Commit on a branch named `slice/<id>` (`git checkout -b slice/<id>`; commits end with the two trailer lines from the
session). Return: branch, files changed, what you tested (with state asserted), screenshot paths, known gaps.
