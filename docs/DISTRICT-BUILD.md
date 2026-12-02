# District builder brief (Dec 2, 2026, movement-first world)

You build the art and life of ONE district of Kowseo. Four builders run at the same time in separate threads, one per
district. Integrator: the "Build a rainy neon stealth Metroidvania" thread, which merges your branch.

## What Justin wants (his words, paraphrased)
A movement-first parkour Metroidvania with really fun movement and a VERY VAST, GRAND world with rich landscapes.
Gold standard: xikhar's browser Metroidvania (tall rooms, layered fog, stacked walkways, crane rigs, swings, area
title cards). He loved the current moody low-key look and the dense pixel detail of the market detail pass: keep
that look, at least that detail, everywhere. Nothing copies any existing game's characters, levels or art.

## Read first (in order)
1. `docs/WORLD.md` (your district's section and the builder notes), `docs/MOVEMENT.md`, `docs/look-research.md`.
2. Your rooms: `docs/blockouts/<id>.txt` and `/mnt/project-files/another-game/world/<district>.png`.
3. `src/game/blockout.js` (bakeBlockout: the gameplay data), `src/game/rooms/dress.js` (default dressing, what you
   replace), `src/game/rooms/kowseo.js` (how rooms are built), and the art helpers exported by
   `src/game/rooms/market.js` (signs, awnings, shutters, AC units, windows, fire escapes, laundry, water tanks,
   streetlights, stalls...). `roofs.js`, `alley.js`, `backroom.js` have more painters you can import.
4. Reference shots of the approved look: `/mnt/project-files/another-game/shots/detail/*-board.png` (right side =
   approved) and `refs/locked/`.

## Your files (only these)
| District | Rooms | File | Branch |
|---|---|---|---|
| Gom Market | m1 m2 m3 | `src/game/rooms/district-m.js` | `district/m` |
| The Stacks | s1 s2 s3 s4 | `src/game/rooms/district-s.js` | `district/s` |
| Skyline | k1 k2 k3 | `src/game/rooms/district-k.js` | `district/k` |
| Triad Tower | t1 t2 t3 t4 | `src/game/rooms/district-t.js` | `district/t` |

`dress(room, id)` receives the baked room (tiles, entries, exits, pickups, enemies, hazards, doors, grapple points)
and must return it with `far, mid, play, front, farP, midP, ambient, sky, lights` and optional `hooks` (see
`docs/BUILDERS.md` for the layer contract). You may call `dressRoom(...)` first and paint on top, or do it all
yourself. Also allowed: new test files under `tools/` named `*-<district letter>.*`. Do not edit `main.js`,
`player.js`, `enemies.js`, `renderer.js`, `blockout.js`, `dress.js`, another district's file, or any blockout. If
the engine truly blocks you, make the smallest change, keep it in a separate commit, and say so in your report.

## The art bar
- Every solid run reads as a real thing: building faces with windows and AC units, rooftops with tanks and
  antennas, concrete with stains, shutters, fire-escape grating for one-way platforms, scaffolds and cables. No
  flat brick fill over big areas. Surfaces Kit can stand on have a lit, wet lip so the route reads at a glance.
- Tall rooms are the point: give each a strong vertical composition (a canyon, a tower face, a sign forest), deep
  parallax (far towers, mid buildings, fog bands that get paler with depth), and a few landmark set pieces.
- Lighting: 1 to 3 key lights per screen (neon signs at every S grapple point, a streetlight, a window, a fish tank),
  everything else falls to near-black. Light marks the route. Hazards (`^`, live wires) must read as dangerous.
- Ability doors (`D`) and gated routes must be visible and readable before you can open them.
- Cheap life in `hooks.drawDyn`: steam, drips, flicker, fans, laundry sway. Keep the frame cheap.

## Prove it (required)
1. `node tools/blockout-check.mjs` still passes (you don't edit blockouts, so it should).
2. Screenshots of every room at 3+ spots via `node tools/shot.mjs` (use `?play&test&all&room=<id>&x=..&y=..`),
   compared side by side with the approved market board. Make a before/after board per room
   (`/mnt/project-files/another-game/shots/district-<letter>/<id>-board.png`).
3. A human-like playthrough test `tools/e2e-<letter>.mjs` that, for each of your rooms, starts at the arrival entry
   with the abilities from the blockout `arrive` header (not `?all`), uses real Playwright keyboard/mouse with
   ~0.25 s reaction delays, and reaches every exit on the critical path. Assert explicit state (room id after the
   exit, `__game.state`, not caught). Run `PW=/opt/node-tools/node_modules/playwright/index.js`.
4. `node tools/build.mjs` builds without errors; frame time sanity: `__perf` in the headless run should not spike.

## Process and timing
- Plan for 10 minutes, then build. Check your own progress every 10 minutes; if a room stalls, simplify it.
- Target: all rooms dressed and tested in about 2.5 hours. Push early and often to your branch.
- Final report (short): rooms done, board paths, e2e results, any engine change, known gaps.
