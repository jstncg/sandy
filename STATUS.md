# Status

Where the game is now. Read it before work; after work, update "Now" and add at most a few dated lines under it.
The full history is in git (`git log`, and this file's own history: `git log -p STATUS.md`).

## Now (Dec 4, 09:15 UTC)

- The game is **Sandy**: Katana Zero-style combat platformer in Kowseo (rainy neon Hong Kong + Seoul). Kit kills in
  one slash and dies in one hit; each floor is a chain of small restart zones (`src/game/floors/`,
  `src/game/zones.js`). Floors: 1 Gom Market, 2 The Stacks, 3 Skyline, 4 Triad Tower, 5 the Collector (boss),
  6 the Sewers (the secret ??? / Ronin fight). Sandevistan time slow, replays, hit pause, blood.
- Integrator: thread "Build a rainy neon stealth Metroidvania", branch `claude/project-thread-rfynv3`. Other threads
  hand back branches for it to merge. Latest batch (08:40 UTC): boss2, ??? Round 2, smooth camera, enemy AI nav,
  pits kill, arc rolls.
- Ship gate: nothing ships to Justin until a fresh-player cold check (`tools/coldplay-driver.mjs`, an agent with no
  code access) passes. Deploys run only from Justin's Mac (`bash tools/deploy.sh`) on his go.
- Checks: `node tools/test.mjs` (lint, build, core suites; `--all` for every suite). Known flaky: `e2e-stages` times
  out under heavy CPU load (seen Dec 4 during the doc audit), so rerun it alone before calling it a failure.

## Dec 4, 19:45 UTC: native pixelcore bodies for Kit and the gang (branch `claude/project-thread-ltuq1c`)

- Kit and the thug, gunman, brute, shotgunner and parry are pixelcore `createFigure` bodies in `src/game/pcbody/`,
  drawn by the bridge under `?px=1&pcbody=1` (`drawActorsPx`). They read the game objects and the legacy pose code
  (`kitPoseFor`, `enemyPose`), never write. Turret, Collector and ??? stay legacy.
- Checks: `node tools/check-pcbody.mjs` (no writes, deterministic, every kind drawn, Kit size and colours). Numbers
  and the rule-by-rule table: `tools/pc-actors/REPORT.md`. Harness: `tools/pc-actors/` (480x270; the cloud's
  software WebGL can't finish bigger pixelcore frames; real-GPU checks go through the wiring branch's px-render request tool on the Pro).
- Room palettes must include `actorKeyRamps()` + `actorLitRamps(lamps)` or the snap recolours the actors.

## Dec 4, 10:00 UTC: art scale, 3x pixel density (branch `claude/project-thread-e2b34f`, not merged yet)

- The frame is 1440x810 art px over the unchanged 480x270 world (`ART=3`; `?art=1` for A/B). Hitboxes, tiles and
  timing are untouched. `&test` runs default to art 1; visual tools pass `&art=3`. `?fps` shows a frame meter.
- Art-res materials and actors: stages 1-2 by hand (`src/game/rooms/hires.js` plus per-district hi paths), sewer
  brick, stage 3 tenements, stage 4 cladding; Kit, enemies (shaded capsule limbs, per-art-px torsos, 3 art px rim),
  the Collector, ??? (Justin's frames Scale3x'd and outlined), rain, blood, slashes. Other rooms: `refineLegacy`.
- Stages 3, 4 and the sewer render brighter (`LIFT` in `src/game/rooms/index.js`; look only, enemy sight unchanged).
- Lights and the background blur run at world res and filter up (art px ran 24 lights x 28 shadow steps).
- Rule: on a layer made with ART, use the accessors (get/getAux/auxMax/remap/fill), never index albedo/auxBuf by world px.
