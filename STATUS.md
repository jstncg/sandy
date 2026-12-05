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
- Public at https://sandy.ryulabs.co. Deploys run only from Justin's Mac (`bash tools/deploy.sh`) on his go.
- Checks: `node tools/test.mjs` (lint, build, core suites; `--all` for every suite). Known flaky: `e2e-stages` times
  out under heavy CPU load (seen Dec 4 during the doc audit), so rerun it alone before calling it a failure.

## Dec 5, 04:30 UTC: TRAINING floor, Shift-only Sandevistan, HD by default (integrator, on main)

- NEW GAME now starts on floor 0, TRAINING (`src/game/floors/training.js`, room `docs/blockouts/m7.txt`): six
  one-screen bays, each its own zone with its lesson as keycaps at the top, gate shut until its men are down, a death
  restarting only that bay with a full meter. Bays 1-3 teach the swing, 4-6 the Sandevistan. Then straight to stage 1.
  Untimed: no leaderboard run opens and no clock shows. Level Select lists it first; pause offers SKIP TRAINING.
  Stage numbers and boards stay 1-6. Test: `tools/e2e-training.mjs`.
- Sandevistan is Shift only. Q was a silent alternate key from the Dec 3 combat redesign (a72d91f), never shown.
- QUALITY: HD (art x3) by default; only the player's own LOW POWER choice drops to art x1. The old automatic
  drop to low on slow frames is gone and an old saved 'auto-low' is ignored (e2e-settings).
- The camera rework (1tb4nk, below) merged on top.

## Dec 5, 05:00 UTC: natural camera (1tb4nk)

- Lead is earned by ground covered (0.45 px per px run, up to 98 px), with a +-22 px camera window and a 32 px turn
  threshold (Keren's "Scroll Back" talk, Celeste's Player.cs). Measured on 4-2's open floor, old -> new: turn peak camera
  speed 398 -> 261 px/s (Kit runs 180), turn camera path 1.56x -> 1.15x Kit's, fight-on-the-spot drift 106 px / 3
  reversals -> 41 px / 0, picture ahead at a run 266 -> 266, settle 0.58 -> 0.5 s. Vertical unchanged (jumps: 0 px).
- `tools/e2e-camera.mjs` used to run on 1-1, where the deflect lesson's wall held Kit at x 236 with the camera on the
  room edge: it never measured a moving camera. Now it runs on 4-2 and also gates turn speed, swing drift and hops.

## Dec 5, 06:15 UTC: the Ronin chases Kit up the catwalks (5nhqso)

- The Ronin never starts his Sandevistan (the blue flash) while Kit is in his own, and waits SANDE_CLEAR 0.6 s after
  Kit leaves it (Justin: dropping slow time and hitting it again in 0.x s was impossible). The old "held from before"
  miss case is gone with it. Gate: e2e-ronin.

- Slash magnetism (Justin: "they shouldn't be punished for just barely missing"): a cut that misses every man but would
  reach one with Kit up to MAGNET.RANGE 14 px (1.75 tiles) further along the swing carries Kit there at 300 px/s
  (3 frames, inside the 7-frame live window). Never past a wall, a hazard or a ledge, never at a guarded front, men only
  (bosses and the Ronin are untouched). Normal reach is 34 px centre to centre. Gate: tools/check-magnet.mjs.
- Roll-behind grace: after Kit crosses to a brute's or parry thug's other side, a cut from that side lands for 0.45 s
  even if he has turned round (was 0: he turned as soon as he felt Kit), and Kit counts as behind until 2 px in front of
  his centre (was 1 px behind it). Gate: tools/check-backstab.mjs.

- Justin: "if the player is in the middle platform, don't just run at the bottom. immediately jump up and slash".
  `upChase` in `src/game/ronin.js`: Kit standing on a catwalk up to UP_Y (96 px) above him, he runs in under Kit (UP_X
  90 px), jumps, and near the top cuts up at Kit (UP_TELL 0.08 s), stopping just over the catwalk so he lands on it.
  Solid wall shelves still use the side climb, with the 1.6 s anti-camp leap as the last resort.
- Measured (Kit still, invulnerable, Ronin from 5 floor spots): middle catwalk reached in 0.3 to 0.95 s, was 1.1 to 1.7 s
  (slowest from right under it). Gate: e2e-ronin "jumps up and cuts Kit down within 1 s".

## Dec 5, 05:30 UTC: movement speed pass, parry aim assist, arc spacing, Collector dash and phase 2 (5nhqso)

- (Reverted 07:10 UTC on Justin's word: the phase 3 mid-jump missile knockdown, `reelFall`, is gone again; a rocket that
  meets him mid-leap is blocked as before.)
- e2e-boss jumps the charge instead of rolling, and keeps Kit out of the phase 2 skid (the dash ignores invulnerability).

- Jump: two fixed heights. Every jump launches tall (48 px, 6 tiles); let go within 80 ms (`JUMP_HOLD`) and it snaps to
  the short hop (24 px, 3 tiles), exact whatever the timing (`launchSpeed` in tuning.js). No held apex hang any more.
- Down pressed in the air fast-falls at once, even mid-rise (Down on the ground stays the roll).
- Full run in 1 frame, turns in 2 (were 4 and 5). Fall gravity 1.6x rise, max fall 340: a full jump is 38 frames in
  the air (was 48). A running slash keeps the run (was cut to 35%), rolls end at run speed, speed above a run fades
  (`GROUND_DRAG`, `CARRY_DRAG`) instead of snapping back. moveY now closes sub-pixel gaps on contact.
- Ronin: falls and accelerates like Kit; his braking stays the old 3400 (`RONIN.BRAKE`) for fight timing.
- Parry aim assist (`ASSIST` in enemies.js): a slashed bullet flies at the man in clear sight nearest the slash within
  75 deg, its own shooter within 90 deg and preferred by 20 deg. Test: tools/check-parry-assist.mjs.
- Arc spacing (tools/check-arc-spacing.mjs): every man past a blue arc leaves room for a whole roll (75 px, started
  with Kit's front at the arc), so Kit can roll out and then slash. Moved: 1-3 floor thug, 3-2 and 3-3 shotgunners, 3-3 gunman.
- Collector dash kills whatever it touches, rolls and slow time included (before: a roll passed straight through).
  He runs bent low (`CHARGE_H` 42), so a timed tall jump clears him, from the floor or off a catwalk.
- Collector phase 2: jumps (a shot or missile at the top), drop next to Kit with a missile, more gunfire, breather
  0.2 s (was 0.28; phase 3 0.1). MISSILE_GAP unchanged. Numbers in tools/e2e-collector.mjs output.
- New tools: check-move (movement numbers), route-time (movement-only shortest route per zone).

## Dec 5, 01:30 UTC: hi-res text font, LEADERBOARD page (integrator, on main)

- Text: at art x3 every HUD/menu string draws from a 12x15-art-px font rendered from JetBrains Mono 800 (OFL,
  credited in README) by `tools/gen-font.mjs` into `src/engine/font-hi.js`, at 1x/2x/3x, same 4x5 world-px cell so no
  layout moved. The HUD layer is now an art-res texture. QUALITY LOW keeps the 3x5 font. Test: `tools/check-font.mjs`.
- LEADERBOARD (main menu item, or click the title's full-run panel): full run (stages 1-5) plus a board per stage,
  THE COLLECTOR (5) and ??? (6, the Ronin) included, each row with its record; the right panel shows the top 10 and
  your rank. Read-only over the existing per-stage `best` table: no server or schema change. Tests in e2e-scores.

## Dec 5, 00:40 UTC: going public as Sandy (wl70zb)

- README (play link, screenshots in `docs/media/`, controls), MIT LICENSE, page description and link preview
  (`dist/og.png` from `docs/media/sandevistan.png`). The Worker is renamed `sandy` and serves sandy.ryulabs.co; the D1
  leaderboard is bound by id, so it carries over. No more noindex.
- PROMPT.md and docs/LEVELS.md no longer mention levers, cables, beams, score or pixelcore.

## Dec 4, 23:00 UTC: fresh runs, gore, HUD, kill-all exits, quicker enemies, Ronin anti-camp (rfynv3)

- NEW GAME, CONTINUE, LEVEL SELECT, the ??? and QUIT TO MENU build a fresh run (`freshRun` in main.js): every tutorial
  (game.hints, game.used), kills, gore and fight state go back to a first launch. Settings, the scoreboard name and
  the leaderboard are never touched (the Worker only uses CREATE TABLE IF NOT EXISTS). `tools/e2e-resets.mjs`.
- Gore (`clearGore`): wiped on every death (earlier zones included), every new stage, every fresh run.
- No full-screen impact frame: kills, deflects and boss hits no longer set hitFlash or the screen-wide hitRay.
- The stage clock stops on the death screen and the rewind.
- Movement lesson at 1-1 (A/D MOVE, SPACE JUMP, S + A/D ROLL, S DROP THROUGH on a thin ledge), tested in e2e-lesson.
- Every section holds its exit until its men are down (2-2 is no longer `free`); "N ENEMIES LEFT" top right.
- Enemies about 18% quicker (wind-ups, aims, recoveries, cooldowns; notice 0.06); bullet speeds unchanged so deflect
  windows are the same. `tools/check-enemy-tune.mjs` has the before/after table.
- HUD: Sandevistan bar always top centre with a SHIFT keycap, no label; boss bars always at the bottom (BAR_TOP 246).
  `tools/e2e-hud.mjs` reads the HUD layer's pixels.
- Collector: phase 2 mostly missiles (measured 50/31/19 missiles/shockwave/gun; while the missile gap runs he walks),
  jumps 30% slower (LEAP 0.6, DROP 0.5, HOP 0.6 s), drop-in entrance with no walk-in (fight starts 0.1 s after Kit lands).
- Ronin: Kit standing on a high perch (y <= floor - 60) that he isn't on for 1.6 s: superTell (0.32 s crouch with
  afterimages), then superJump (0.5 s scripted arc) onto Kit's perch. Tested in e2e-ronin (camping section).
- wrangler.toml now carries the D1 database_id; the deploy line restores the local copy before pulling.

## Dec 4, 22:00 UTC: Collector fairness pass, Ronin 10% slower (rfynv3)

- Missiles: never two back to back, a gunshot in between included: `MISSILE_GAP` 1.65 s between launches (the meter
  refills 1/7 of the bar a second after 0.6 s idle, so ~15% back). One missile per salvo. An undeflected missile always
  kills: within 48 px (after 0.1 s) it turns straight at Kit, it brakes to turn when he is behind it, it launches
  straight up when Kit is under or beside the launcher, and its hit test sweeps its path (it used to sail past a
  standing Kit or hop his 8 px body). 1x deflect window (no Sandevistan), bot-measured: 150 ms mid range, 167 ms hugging.
- Phase 2 is missiles, shockwaves and gunfire only, about a third each (60 s bot fight: 17 / 21 / 21). Phase 3: more jumps (74% of attack starts),
  a shot or missile at the top of each jump, a 120 px/s walk (52 before) on top of the slide, quicker breathers.
- Crush: landing on a catwalk kills Kit standing under his boots (red landing marker during the jump); jumping off saves.
- Sprite drawn 8% bigger from his feet (`BOSS.SPRITE`), hitbox unchanged (24x58): in the dash his cap now shows above
  the catwalk where the hitbox reaches Kit's boots. Screenshots: `/mnt/project-files/sandy/collector/`.
- Ronin: speed unchanged (as fast as Kit; a 10% slowdown was tried and reverted); stun window `DAZE_T` stays 0.9 s.
  Every death restarts his fight at full health; the finale is no longer a checkpoint (it kept him one hit from done).
  Shift windows per bar 500/450/400/380/370 ms (finale 370), tells scaled the same: 420/383/338/320/317 ms.
- Perf (merged from rsjyzs, slow-mo mouse lag): cached afterimages, CSS-cursor crosshair (A/B with ?swcursor),
  dirty-band texture uploads (direct albedo/auxBuf writers must call L.mark), QUALITY HIGH/LOW + one-time auto-LOW
  (localStorage sandy-quality), fight music prefetched before its fight. Air M4 slow time at 6x CPU throttle: frames
  over 33 ms 63 -> 0, mouse-to-frame p50/p95 60/134 -> 25/28 ms. Tools: tools/e2e-perf.mjs, tools/fps-run.mjs.
- Tests: new `tools/e2e-collector.mjs` (gap, mix, walk, crush, hug, 1x deflect, sprite top); e2e-ronin ratios updated.

## Dec 4, 20:10 UTC: platforms SUPER obvious, hazards cut to the blue arcs, deflect lesson (rfynv3)

- Every standable top (solid or one-way tile with open air above) gets a 2 world px lip baked into the room art at
  load (white, then cyan, emissive), a dark seam above it, a deep shadow under each overhang and off each open side,
  and the open background is pushed back 30% (`markStandable` in `src/main.js`, from collision tiles only).
  `tools/e2e-ledges.mjs`: every zone, every top lit. Closed gates and doors keep their own art.
- Hazards: only the small blue arcs (z) hurt Kit. Gone: the big electric wall (Z) and its lever in 2-2 (Justin: "way
  too hard"; 2-2's east end is just open now), live wire strips (`^`, the 3-2 and 4-3 pits are plain dips now), the
  1-2/1-3 hanging cables and puddles, the 4-1 red beams. `tools/e2e-hazards.mjs` checks every zone. check-reach still
  fails any lever reachable only through a live wall, if one ever comes back.
- Boss arena: both side walls straight and solid (the door alcoves Kit hid in are filled; check-floors fails any open
  tile in them). The 4-1 roof's mast arcs are gone. The Sandevistan meter is 200x10 with a 2x label.
- 1-1 deflect lesson: past the first thug a gunman fires slow shots that can't kill; a mouse icon over Kit flashes
  the left button; Kit can't pass x 236 until one shot is slashed back (`lesson` on the zone, `tools/e2e-lesson.mjs`).
  Done once per session (`game.hints`), not saved across reloads.

## Dec 4, 10:00 UTC: art scale, 3x pixel density (branch `claude/project-thread-e2b34f`, not merged yet)

- The frame is 1440x810 art px over the unchanged 480x270 world (`ART=3`; `?art=1` for A/B). Hitboxes, tiles and
  timing are untouched. `&test` runs default to art 1; visual tools pass `&art=3`. `?fps` shows a frame meter.
- Art-res materials and actors: stages 1-2 by hand (`src/game/rooms/hires.js` plus per-district hi paths), sewer
  brick, stage 3 tenements, stage 4 cladding; Kit, enemies (shaded capsule limbs, per-art-px torsos, 3 art px rim),
  the Collector, ??? (Justin's frames Scale3x'd and outlined), rain, blood, slashes. Other rooms: `refineLegacy`.
- Stages 3, 4 and the sewer render brighter (`LIFT` in `src/game/rooms/index.js`; look only, enemy sight unchanged).
- Lights and the background blur run at world res and filter up (art px ran 24 lights x 28 shadow steps).
- Rule: on a layer made with ART, use the accessors (get/getAux/auxMax/remap/fill), never index albedo/auxBuf by world px.

Dec 4, 17:55 UTC: one deploy candidate = gameplay batch + level redesign (blind backs yes, crossfire no, Justin's card) +
3x art (Air M4 real GPU: max frame 33 ms, 0 over 50 ms). tools/test.mjs no longer passes suites a path (e2e-ai had
been checking nothing under the runner); retired room-mode suites e2e-k/m/s/t left out of --all.

Dec 4, 19:25 UTC (Justin, live build): camera keeps up (tools/e2e-camera.mjs: 266 px ahead at a run, was 192),
armoured turrets break to a slash, audio settings (title + pause), triggered hazards never hurt Kit (tools/e2e-hazards.mjs),
drop-through on the controls card. All suites green.

Dec 4, 20:25 UTC (Justin: usernames + a global leaderboard every time; 20:01 "just a timer for speed. theres no score"),
branch `claude/project-thread-ovikqo`: time-only speedrun leaderboard. The Worker now has a script (worker/index.js,
`/api/*`; assets still serve the rest) on a D1 database "sandy-scores" (free tier; tools/deploy.sh creates it and writes
its id into wrangler.toml the first time; tables are made on first request). Client: src/game/scores.js (sign-up box on
first launch, Esc skips; NAME item in the menu; a run opens at each stage start and the clear sends its time; boards:
FASTEST FULL RUN (best of stages 1-5 summed, most stages first) on the title and end card, the stage's FASTEST on its
results card; the only number in play is the clock, top left). Names: src/game/names.js (shared word filter). Light
guards: per-IP rate limits, unique names, one-use runs, server clock >= stage time. Test: tools/e2e-scores.mjs (runs
`wrangler dev` with a throwaway local D1). Under ?test the sign-up box stays shut unless &signup.
