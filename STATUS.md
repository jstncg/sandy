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

- Merged boss2 (Collector pace pass, aimed rocket finale, thanks card, ??? at SLOWER 1.0) over ??? Round 2.
- Arcs: a roll that would end inside 'z' arcs carries on through (player.js inArc). Before, a roll begun 40+ px out
  died (the 1-1 spawn is 41 px out): 25 of 28 strips failed in tools/e2e-arcs.mjs; after, 0 of 28 x 32 distances.
  Key glyphs drawn 2x. Second cold play: rolls 19 of 20 through (was about 2 of 7).
- Test fixes after boss2: e2e-solve 5-1 clears boss shots fired during the invulnerable wait (he chains now);
  e2e-ronin round-5 check waits 20 frames, not 60 (an idle Kit next to an equal-speed ??? gets lunged).
- Open from cold play 2 (handed to the level-redesign thread jo5q7i): 1-1's car park climb has no readable route
  (check-reach finds it, a fresh player didn't); the fight after the second crate killed 7 of 12 times; a death
  replays the whole 2-3 screen street; the arcs read as scenery before the S glyph is noticed.

## Dec 4, 08:45 UTC: art scale, 3x pixel density (Justin's 07:56 ask; branch claude/project-thread-e2b34f)

- Engine renders 1440x810 art px over the unchanged 480x270 world (`ART=3` in core.js; `?art=1` for A/B). Hitboxes,
  tiles and timing are untouched. Step-driven tests (`&test`) default to art 1 (art 3 ran them ~9x slower); visual
  tools (snap, shots-*, light-meter, zone-smoke, lever-shots, world-smoke) pass `&art=3`. `?norefine` turns the refine
  pass off; `?fps` shows a frame meter (mean, p95, worst, frames over 18 ms).
- Hand-made art-res materials (src/game/rooms/hires.js and per-district hi paths): stage 1 brick/tile/plaster/
  concrete/asphalt/shutters, windows, neon tubes, pipes, AC grilles, truck, canopies; stage 2 concrete pours, mosaic and
  wall tiles, cinder blocks, timber; sewer brick; stage 3 tenement faces. Every other room paints at 3x natively, then
  `refineLegacy` (Scale3x on flat blocks, bevels, 2 art px grain).
- Actors and life: Kit rasterised at art res; rain in 4 depths with splashes; slash crescent and spark beads; glossy
  rimmed blood; falling bodies rotate at art res; enemies Scale3x with a 1 art px ink contour (contrast vs m4-m6 and
  the red awnings). Background shader: windows switch on and off, TV flicker, beacons, drifting cloud banks.
- Fixed on the way: one-way lips and several bakes indexed buffers by world px (dark boss catwalk lips, 2-1 crash).
  Rule: on a scale-layer, only use accessors (get/getAux/auxMax/remap/fill), never `albedo[...]` by world px.
- Before/after per stage: /mnt/project-files/sandy/pixel/. Honest gap: stages 3-4 are dark, so finer surfaces barely
  show at full frame; enemies are upscaled, not redrawn. Real-GPU frame time not measured yet.

## Dec 4, 08:05 UTC: enemy AI, fights, feel (integrator, Justin's 06:00-06:52 notes)

- Enemy AI (enemies.js, new nav.js): a nav graph per zone (floor runs; hop, drop and corridor links; shut doors count as
  open floor and get pounded). Alerted men plan routes every 0.35 s; gunmen go to the nearest reachable spot with a clear
  shot. A footing guard refuses any step into a hazard or past a ledge; drops are only planned ones with a 0.22 s pause.
  Alerts need line of sight (witnesses(): forward view, clear line; 40 px behind); bodies are spotted later; gunshots
  carry 220 px with a clear line, 90 through walls. Melee: the nearest man each side presses, the rest hold 52-84 px,
  partners' wind-ups sync within 0.1 s. Def field `group` notices together. Every tell 20% shorter.
  `tools/e2e-ai.mjs`: all 14 zones, 0 self-kills, 0 ledge falls (204 planned drops), 37/39 gunmen reach a shot.
- A deflected bullet breaks a wall gun. Replays start at 1x. Hit pause always on (0.06 kill/parry, 0.08 boss hit,
  0.14 section clear, halved in the Sandevistan). SANDEVISTAN label back over one continuous bar.
- Audio: music +5.4 dB, rain -2.8 dB (`tools/mix-check.mjs`); Collector = Turbo Killer, fight tracks gain-matched to
  the theme (`tools/e2e-music.mjs`, within 0.2 dB). Death Racer .m4a from Downloads is corrupt (ffmpeg can't decode).
- Merged: stage 1 teaching (0jeucz: roll shop + Sandevistan pincer + key glyphs), pits (stage 3 gaps kill, the engine's
  invisible floor under the room; `tools/e2e-pits.mjs` 30/30), the 2-2 lever, the camera (smoothDamp springs, dead zone,
  floor snapping; jerk p95 down 10-100x on stages 1-3, stage 4 wall climb worse on acceleration), ??? Round 2 (j6xkw8).

## Dec 4, 05:35 UTC: polish pass and cold play (integrator)

- Measured: `tools/difficulty.mjs` stage threat 32 / 59 / 71.5 / 86.5 (RAMP OK); `tools/light-meter.mjs` every section
  mean 20+ (old rooms 15-20). allLights() priority fix (room lights culled to view, hook lights before guide fill).
- Cold play (tools/coldplay-driver.mjs, agent with no code access, ~20 min each): FAIL twice, never past 1-1.
  Run 1: 3 men converged within 1.2 s; first kill woke all 15 (aggroAll was zone-wide). Fixed: lone opener thug,
  aggroAll radius 360 px within the zone. Run 2: died ~8 times to one thug in melee ("keeps just out of reach, no
  readable tell at normal speed"), Kit (yellow) hard to pick out vs a pale enemy, no whiff feedback on a missed
  slash, green death rewind read as a replay. Not yet verified with a human: the tester has seconds of tool lag.

## Dec 4, 03:30 UTC: shared fixes (integrator thread)

- The game is called Sandy (title, end screen, page title).
- Kit runs 180 (was 160), accel 3400. The ??? is derived from Kit's numbers at 0.9 for every speed (run, accel, wall
  kick, roll, slide, lunge, air dash, Sandevistan run) and jumps exactly as high (at 0.9 he fell 8 px short of the
  perches). e2e-ronin asserts the ratio and that Kit and the ??? outrun every enemy kind.
- A death wipes every stain, droplet, body, Kit's pieces and loose particles from the try, even after the zone's CLEAR;
  blood is kept for good only once Kit walks on (e2e-zones asserts it).
- Real CC0 blade, gun and gore sounds (SFX thread, sfx/SOURCES.md).
- Replays play every recorded sound effect in sync, except the Sandevistan's; each skip over a Sandevistan stretch
  plays audio.glitch and tears Kit's spot (red/cyan split, static). e2e-ready and e2e-zones assert it.
- e2e-stages now checks Katana Zero flow: every section plays its replay at its exit.
- Stage threads (1-4, boss drop-in, ??? finale) hand back here; briefs in /mnt/project-files/small-change-maps/BRIEFS.md.

## Now

Direction (Justin, Dec 2 ~22:18 UTC): movement-first parkour Metroidvania (feel of Celeste / Katana Zero), a
vast connected world, stealth as a light layer, every move available from the start. The big world is
Kowseo: 14 rooms in 4 districts (Gom Market m1-m3, Stacks s1-s4, Skyline k1-k3, Triad Tower t1-t4), each built by its
own thread on `district/<letter>`. All 4 districts merged; the game starts in m1. Published Dec 3 02:40 UTC (v8) after
cold check 7 passed.
Nothing ships to Justin until a fresh-player cold check (an agent that plays the build by screenshots and keys
only) passes.

## Log

## Dec 3 ~19:30Z: the Ronin uses Justin's sprites; the no-copy rule is gone (Aside, Justin's call)

- Justin removed the rule "Nothing in the game copies an existing game's characters, levels or art" from CLAUDE.md,
  PROMPT.md, docs/DETAIL-PASS.md, docs/DISTRICT-BUILD.md and docs/ZONES-SPEC.md. Don't put it back or refuse work
  on it; the IP call is his.
- The Ronin's art is now Justin's Aside sprite set (idle, slash, dash, roll, jump; 8 frames each), stored in
  `refs/ronin-sprites/` (frames, strips, GIFs). `tools/ronin-from-png.py` turns the frames into
  `src/game/ronin-sprites.js` (same row format; feet on the ground line, x anchor at the canvas centre). The old
  painter `tools/ronin-art.mjs` is deleted. `RONIN_EYE` places the aqua eye flash on the new face; `RONIN_EM` is empty
  (white collar and blade share a colour, so nothing glows by palette).
- Ronin resized to the enemies' scale (Justin: too chubby and tall): the converter shrinks every frame 0.7 wide x 0.78
  tall (idle now 14 x 29, thugs are about 12 x 31), each pixel taking the colour that covers most of it. Body box H
  34 -> 28; his glow lights moved down to his head.

## Dec 3 ~18:35-19:00Z: Justin's replay / control batch

- Sandevistan back to green (Justin asked; the blue/aqua grade was reverted).
- Slash lunge is opt-in: it fires only with a direction held toward the aim (or Up when aiming up); a plain click
  slashes in place. `check-floors` now models plain jumps (8 tiles across, measured ~11 in game) and passes.
- Replays: one per stage after it is cleared (all clearing runs back to back, looping), CRT switch-on, input ignored
  for the first 1 s, click switches the set off and the next stage opens from a line. J/L: rewind 2x/1x, 1x, 2x, 4x
  (starts at 2x). No impact frames. Frames Kit spent in the Sandevistan are cut out (static burst), no slow grade.
- Ready beat: every scene/stage start plants Kit for 0.5 s and ignores keys held across the start until re-pressed
  (off in step tests unless `&ready`; `tools/e2e-ready.mjs`).
- Level Select opens every stage and the Ronin from the start.
- Ronin art: more detail (shading, folds, woven hat, wrapped hilt), Justin's exact palette, our own silhouette.

## Dec 3 ~18:00-18:40Z: secret Ronin fight, main menu, blue/aqua time slow

- Secret boss "The Ronin" (`src/game/ronin.js`, `tools/e2e-ronin.mjs` 9/9): Kit's moves (dash, roll, wall kick), his
  own time slow with a 0.14 s tell, nonstop attacks, one cut per opening, a cut during Kit's slow throws Kit back and
  snaps the slow off, 5 cuts -> his line -> he runs off -> end card. Reached from the end card ("FIGHT THE SECRET
  BOSS") or Level Select after the ending.
- Art is our own (`tools/ronin-art.mjs`: kasa hat, long coat), in Justin's palette (black, white collar and belt,
  maroon scabbard, gold trim). His Aside sheets were not used: they matched Zero's look and the brief was "Zero 1:1",
  which CLAUDE.md rules out. Colors are fine; the silhouette stays ours.
- Main menu (`tools/e2e-menu.mjs` 11/11): Continue / New Game / Level Select (beaten stages + the next) / Settings
  (master, music, SFX, shake, hit-pause, fullscreen) / Controls. Esc backs out; Esc on the title no longer opens pause.
  The menu's backdrop floor no longer counts as a save.
- Time slow regraded from green to night blue -> aqua, aqua chromatic fringe, aqua/blue/violet afterimages, aqua meter.
- Lesson: after adding a protection (idleGrace) rerun every suite that sets Kit up by hand; e2e-boss's __setup needed
  `p.idleGrace = 0`.


- 2026-12-02 19:40-19:46 UTC: references made in Aside (GPT Image 2.6 Flare) on Justin's Mac: 4 anchor candidates
  (about 10 s for all 4 in parallel), then 15 more from the locked anchor (3 each for Kit, enforcer, market, rooftops,
  back room; about 15 s). Picked and locked by Claude; reasons in `refs/LOCKED.md`. Flare only outputs 1024x1024, so
  wide shots were asked for with black bars and cropped.
- 2026-12-02 19:48-20:01 UTC: Justin: too bright, match eddietree's mood. Aside read both posts and replies
  (`docs/look-research.md`). New anchor: 6 candidates in about 10 s; then 15 more from it in about 15 s. Bright set
  archived to `refs/archive/bright/`. PROMPT.md now states the low-key lighting rules.
- 2026-12-02 20:05-20:20 UTC: first playable. Headless screenshots vs `refs/locked/market` and `KOWSEO`: first frame was
  near-black with a hard cone and too many lit windows; fixes: ambient up, exposure 1.8, light falloff with a long
  tail, softer and weaker light on back walls, haze falloff f^3, 3 lit windows, streaky reflections. Bug found:
  `L.aux` method shadowed the aux buffer (renamed `auxBuf`). Published as a single-file bundle (`tools/build.mjs`).
- 2026-12-02 20:20 UTC: Justin: "it looks good"; asked that every mechanic really works and is intuitive. Added
  `?test` mode with `__step(n)` and 7 deterministic playthroughs (pickpocket from behind, not from the front,
  spotted to caught to respawn, sneak past in shadow, puddle noise, tarp hiding, boots to slide to exit). All pass.
  Added a loot glint on robbable guards and one-time teaching lines.
- 2026-12-02 20:25-21:15 UTC: fan-out workflow (7 agents: 4 builders, 3 critics; only 2 ran at once on the 4-core
  container). Critics found: neon glow never painted (`L.aux[idx]` on a function; fixed in market too), missed
  alley checkpoint, washed-out fish tank, too-dark rooftops (mean luminance 0.04 vs ref 0.095), unfair rooftop
  lookout, safe/alarm softlock risks. Merged alley, roofs (grapple in player.js), backroom (safe, alarm, ending),
  sound. All playthroughs pass on the merged head; full slice republished 21:35 UTC; draft PR #1.
- Open: lookouts lack rim light in dark spots; alley climb is lenient; table enforcer in the back room is static;
  frame times on a real GPU unmeasured.
- 2026-12-02 ~21:45-22:30 UTC: UX pass from Justin's questions (how to grapple, mouse or keys, double jump, losing
  guards). Context prompts with keycaps (steal, wall jump, grapple, release, slide, hidden), hot crosshair on signs,
  chase losing meter plus LOST YOU popup, H pause with a controls card, frame meter (backquote). 13 market
  playthroughs incl. prompt and lose-them checks. Published.
- 2026-12-02 ~22:30-00:30 UTC: detail pass (Justin: much more detailed pixel art, keep lighting). Market and alley
  here via workflow; roofs and back room in two parallel threads (separate containers). Indoor rain fixed (uRain).
  All suites pass on merged head 84eb2db; dist 379 KB. Slow: boards were sent late, after Justin asked. Lesson:
  send each room's board the moment it is ready.
- 2026-12-02 22:48-00:10 UTC: Skyline district (k1 Tank Roofs, k2 Sign Forest, k3 Crane Yard) art on `district/k`,
  only `src/game/rooms/district-k.js` plus `tools/e2e-k.mjs` and `tools/shots-k.mjs`. Boards:
  `/mnt/project-files/another-game/shots/district-k/k1..k3-board.png`. Real-key e2e 4/4 (k1 to k2, k2 to k3, k3 to
  t1 and s4, never caught, no `?all`). Found the side-exit strip bug (3 px strip vs edge-clamped Kit) and the
  climb-jump-with-Up bug; both fixed upstream in ae0be3f. Non-hook neon is flush on walls; main exits have lit
  doorways. Slow: the e2e route took the most time (stamina, rope pumping); helpers in e2e-k.mjs (climbUp with
  climb-jumps, swingTo that pumps with the swing) are reusable by other districts.
- 2026-12-02 22:20-00:10 UTC: parkour rework. All moves unlocked, 8-way dash with hit-pause, climb with stamina,
  toggle hook (click/F, Space lets go), one cyan hook-ring language with a red X and message on a miss, an edge
  chevron toward the next exit. Cold check 1 found: hook dropped right after grabbing (grounded auto-release), rings
  lost on neon, a red screen tint that never faded (flash only decayed while caught), an unlit lookout, an unfair roof
  landing. Fixed. Cold check 2 FAILED: stuck at the market's end gate because the "dash under" hint retired after any 3
  dashes and the guide arrow hid once the exit was on screen. Fixed, then merged Gom Market, Stacks and Skyline,
  start moved to m1, added ledge mantle, stamina bar, Kit rim light, one prompt at a time, falls keep loot. Builder
  reports also fixed: 3 px exit strips Kit could never enter (now 8 px), climb-jump cancelled while Up held.
  `tools/world-smoke.mjs` now plays every exit; top/bottom misses are WARN (the district e2e files play those routes).
- 2026-12-03 00:10-02:40 UTC: all 4 districts merged. Cold checks 3-6 failed, each on one blocker: a Stacks soft-lock
  (ledge inside a smashed hole), no hook points in the first two districts, an 18-tile pool with a tight landing slot,
  the s1 canyon climb, the m3 exit shaft. Fixes: exit strips widened and count the whole body, hook lesson + rings in
  every early room, pool cut to 13 tiles (release window measured at frames 4-61), ring ladders up s1 and m3, rope climb
  (hold Up/Down), chain hooks reach for the next ring up, exits beside an arrival wait for a fresh key press, loot never
  taken back, progress saved per room. Cold check 7 PASSED (4 rooms, hooks held every time). Route suites 38/38.
  Open from check 7: Stacks balconies read thin, a swipe-dash can carry Kit off the guard ledge, the smash prompt in s1
  lingers without a visible target.


## Dec 3, 9:45 PM to 12:00 AM Toronto: Katana Zero-style redesign
- Justin: copy Katana Zero's controls 1:1 (W jump, click slash-lunge, Shift time slow, right click throw, S roll, Ctrl
  walk), Sandevistan green time slow with afterimages and slowed music, far more enemies, easier platforming, rain down.
  Teen Kit chosen. Look: darker like before, blue slash, strong hit effects, soft gaussian bloom + depth blur (2D, not
  a 3D rebuild). Detailed refs in refs/candidates/detail-dec3/ (GPT Image via Aside on the Air).
- Built by 3 parallel builders (player.js, renderer+audio, enemies.js) against scratchpad SPEC, then 4 district art
  builders; integrator wired main.js + core.js input. Grapple removed; hook points are lunge-refill lanterns.
- Tests: tools/e2e-combat.mjs (15 checks, all pass). Old e2e-m/s/k/t route tests assume the grapple: stale.
- Cold-play gate: check 8 FAIL (spawn deaths, brute, wide zap pit), check 9 FAIL (2 rooms; slow unreadable, zap
  deaths, off-screen gunners), check 10 PASS (3 rooms beyond start, 13 KOs).
- Open: Stacks/Gutter Run loop with respawning thugs, "SLASH IT OPEN" grate unclear, slow-time overlay still heavy.
- Published Artifact v9.

## Dec 3 ~04:30-04:50Z: deploy + Justin's "almost perfect" pass
- Deployed 34d4d84 to small-change.justin04cheng.workers.dev (version 144eff90) on his "deploy approved".
- His feedback: enemies deadlier (notice fast, turn instantly, one hit), green mode too neon on Kit, show the whole map,
  4-5 floors each testing one mechanic, more enemies per floor, more lights, a ~10-hit boss (AoE, mines, wall jump +
  slow time, deflect). Then: study Katana Zero (and Celeste) thoroughly first; a separate thread does the study (~05:45Z).
- Done (5f66eee + lunge commit): enemies notice 0.12 s, see 230 front / 110 behind, turn mid wind-up, thug windup
  0.24, gunman aim 0.42 / cool 0.85 / bullet 300, brute windup 0.42. Time slow: bloom x0.4, calmer green ramp, Kit
  keeps colours via dyn aux G keep-hue mask, ghosts dimmer. Guide lamps over ledge ends + exits, lit floor trim.
  Air slashes after the lunge shrink 0.55x per swing; an upward swing lifts a little.
- Maps: tools/world-map.mjs -> /mnt/project-files/another-game/world-dec3/map-today.png and map-plan.png.
- Sourced KZ facts (via Aside on the Air): /mnt/project-files/another-game/research/kz-facts-aside-dec3.md.
- ON HOLD until the study lands: floor restructure (proposal: m1+m2 / s1+s2 / k1+k3 / t1+t2+t3 / boss) and the boss.

## Dec 3 ~05:00-06:00Z: Katana Zero-study rebuild (5 floors of restart zones, boss, blood, replay)
- Spec `docs/ZONES-SPEC.md`; 5 parallel builders on worktree branches against it (engine, floors 1-2, floors 3-5,
  enemies+props, boss), merged here by the lead. Floors: 1 GOM MARKET 7 zones, 2 7 zones, 3, 4 (dark + alarm-wave
  zones), 5 = breather + the Collector (9 hits, 3 phases, gun-throw finisher). 32 zones total.
- Enemies: thug / gunman / brute (shield) / shotgunner (pellets not deflectable) / turret / parry. Props: door,
  breaker, cable, zap, puddle, sign, steam. Cut kills split bodies at the waist and bleed.
- Blood (`src/game/blood.js`): drops stick to walls/floors/ceilings/back wall, pools under bodies, per-room stains;
  a failed try's blood goes on restart, a cleared zone's stays.
- Game feel: coyote + jump buffer (already 0.16 s), hit-stop on kills (settings toggle), impact frames on kill,
  deflect, parry, boss hit; death to control 267 ms; every e2e has a vacuous-truth guard (MIN_CHECKS).
- Floor replay (rec 28): the clearing try of each zone is recorded; R on the results card plays the floor as CCTV
  footage; every kill / boss hit freezes ~0.5 s on an impact frame (world to black, Kit and victim lit, a white cut
  across the screen, speed lines, blood hanging, "CUT 03"). Replay blood is a throwaway layer (blood.ghost).
- Tests: combat 15, zones 21, props 22, boss 20, zone-smoke 32/32 zones.
- Open: Kit's stagger hangs him midair (p.freeze); zap kills Kit while old hazards bounce; gates in open-sky rooms are
  tall columns; 2-7 "lines snap" set piece not built; replay shows props in their final state.

## Dec 3 ~05:45-06:30Z: overnight polish loops (Justin asleep; stop at 40% usage)
- Cold check 1 FAILED on readability (38 min, ~180k tokens). Fixed: death-cause marker (red X, killer ring, label,
  1.8 s), per-zone teaching prompts, 1-3 thugs face away from the shaft, gate drawn as an energy wall, no stale CLEAR,
  enemies keep hue in slow time, live floors kill on a floor. Focused recheck (6 min, ~127k tokens): PASS on death
  cause, gate, CLEAR, slow-time readability.
- Loop 1: score/combo/rank (100 x combo, +50 air, +150 environment; resets to zone start on death; S-C on the card),
  slow-motion last kill of a zone, loot HUD hidden on floors.
- The single-file build had been broken since 1f018a6 (zones.js `import * as` / `export { }`); fixed in build.mjs and
  zone-smoke now builds and boots dist/ every run.
- Loop 2: parry/block knockback is a bounce with gravity (no midair freeze).
- Loop 3: neon signs (light + slash-to-drop kill) in dark zones 2-6, 3-3, 3-6, 4-3, 4-4.
- Deploy: the Pro's auto-mode safety check refuses `bash tools/deploy.sh` even with Justin's card tap. Live is still
  34d4d84. Justin runs: `cd /private/tmp/claude-501/another-game && git pull && bash tools/deploy.sh`.
- Loop 4 (~06:30-07:40Z): fun-check fixes (2-4 turret holds 1.2 s, 3-2 brute faces away, 4-1 arrival, boss tips,
  "RETURNED" on deflects), then `tools/e2e-solve.mjs`: step-exact bots that play each zone's lesson with human
  timing (14 checks: 2-1, 2-2, 2-4, 3-1, 3-2 + frontal-block control, 3-4, 3-6 x2 windows, 4-2 x2 windows, 4-3,
  5-1). They found 3 real bugs the cold players couldn't (agents run at ~10 fps under SwiftShader):
  1. brutes saw 110 px behind them, so "get behind him" (3-2) was impossible on foot. Brutes now sense 24 px behind.
  2. thrown items arced from frame one, so a bottle aimed at the 3-1 thug fell into the tank. Throws now fly straight
     for 0.5 s (~170 px), then drop.
  3. a slash at a shop door with a brute right behind it hit the brute first (enemies before props), bounced off his
     guard, and the door never opened (4-3's lesson). Props now resolve first; a door that bursts spends the slash.
  zone-smoke now also fails a zone if idle Kit dies within 2 s of spawning (all 32 pass). The old free-roam hint no
  longer covers zone prompts on floors.
- Loop 5 (~07:40-08:10Z): fun check of floor 3 in step mode (8 min, ~138k tokens, reached 3-5, 4 deaths). Worst find:
  the 3-5 live cable was a 1 px grey line that read as rain and vanished in slow time (3 deaths). Live cables are
  now a 3 px yellow-orange core that hums, throws sparks and a warm light, and keeps its colour in slow time. The
  3-4 breaker glows brighter and has a bobbing red chevron. A thrown item that hits a wall shatters visibly
  ("SMASH", shards, ring). The SHIFT prompt no longer shows while time is already slowed. All suites pass.
  Not done: the 3-4 camera doesn't follow Kit up off the pillar; 3-2 brute felt like a non-event to the tester.
- Loop 6 (~08:10-08:45Z): floor 3 follow-ups (BACKSTAB +100 popup when a brute or parry thug is cut from behind, the
  lesson said out loud; 3-4 camera headroom). Fun check of floor 4 (7 min, ~149k tokens, 4-1 to 4-4, 2 deaths).
  Fixed: Kit could fall from 4-3 back to 4-2's floor and walk around off screen (camera now follows Kit whenever he
  leaves the zone box; bot check added, 15 checks); brute and parry hits now say BLOCKED / PARRIED plus what works;
  the last enemy of a zone gets a bobbing marker, or an edge arrow when he is off screen or under the HUD.
  Not done: slow-time readability of overlapping enemies/bodies; 4-8 prompt sits over the enemies' floor.
- Loop 7 (~08:45-09:20Z): fun check of 4-5 and the boss (7 min, ~130k tokens; 4-5 3 deaths, boss 2 deaths, 1 hit).
  Fixed: a roll now passes through the Collector so "cut his back" is reachable (bot check, 16 checks); his charge
  wind-up draws racing chevrons along the floor toward where he'll run; the locked aim line (the shot is next) is
  thicker and holds 0.2 s instead of 0.12. Not changed: the 3-frame white impact flash (only looks long in step
  mode); boss restart keeps the phase checkpoint (by design). Open: enemy silhouettes in a mob (4-5), 4-6 to 4-8
  never fun-checked.
- Loop 8 (~09:20-09:55Z): fun check of 4-6 to 4-8 (6.5 min, ~143k tokens; 4-6 cleared, 4-7 3 deaths, 4-8 1).
  Worst find: once a brute was fighting, nothing could beat him without a thrown item (he turned instantly, and his
  guard never dropped), and 4-7/4-8 have no item near him. Brutes now drop their guard in the 0.42 s after a swing
  and take 0.3 s to swing round when Kit gets behind them; the block tip says "roll through his swing, then cut".
  Bot: roll through a fighting brute's swing 0.05 s or 0.25 s before it and cut him (18 checks). The basic SLASH and
  SLOW TIME key boxes are floor 1-2 only now (they sat on Kit in later fights).
  Open: 4-6 can be walked past (exit before the fight); a white diagonal line in 4-8 and a noise column in 4-7 read
  as hazards.
- Loop 9 (~09:55-10:30Z): fun check of the opening, 1-1 to 2-2 (7 min, ~147k tokens, 0 deaths; "beautiful, moody
  neon rain alley"). Worst find: in 1-3 the two thugs are on a roof the camera never shows and the gate felt like a
  wall. Now pressing on a shut gate says "N LEFT. FIND THEM" and puts an edge arrow on every enemy off screen for
  2.5 s. The meter is labelled SLOW (it read as a TIME countdown). Open: 1-6's last thug on the roof slab was not
  reachable for the tester (route via the awnings needs a check); the GOM MARKET title is dark on dark; floor 1
  gunmen rarely shoot.
  1-6 follow-up: a bot confirmed the roof is reachable only by the awning stairs on the left (344 -> 304 -> 272 ->
  roof); hopping right from the gallery bonks the slab. 1-6 now prompts "HOP UP THE AWNINGS TO THE ROOF".
- Loop 10 (~10:30-11:00Z): the floor title fades by opacity over a dark band (was dark on dark); slow time keeps
  actors' own colours with a 1 px ink outline (3 of 5 fun checks called a mob "green blobs"). Stopped at 34% weekly
  usage with the main fun-check findings fixed; all suites pass (solve 18, combat 15, zones 23, props 22, boss 20,
  smoke 32/32 + bundle).
- Loop 11 (~11:00-11:40Z, past 35% on the coordinator's relay of Justin's "just stop at 40%"): fresh 32-zone contact
  sheets (the 4-8 / 5-0 cyan wave is the jade dragon neon, intended); a tall magenta sign lights 2-4's dark right
  half. Fun check of floor 2 (8 min, ~152k tokens, 0 deaths). Fixed: breathers 2-5 and 4-6 say where to go (the
  tester got lost in 2-5); the camera leads vertically while climbing or falling (Kit was near the top edge, shot by
  an unseen gunman); the title band is lighter. Noted, not changed: floor 2 never threatened the tester (slow meter
  5 s, refills in 6 s; slow-time lunges beat everything) - a difficulty call for Justin.
- Loop 12 (~11:40-12:20Z): re-check of 3-5 to 4-1 (9 min, ~150k tokens). Confirmed: the brute rework plays well
  (roll his swing, BACKSTAB, 4x combo in 3-7 was the tester's best moment). Fixed: falling into 3-7's electric pit
  bounced Kit for 100+ frames with no way out; on floors a third zap within 4 s now ends the try (bot check, 19);
  a pick-up press with nothing in reach says NOTHING TO PICK UP, and the PICK UP prompt shows whenever an item is in
  reach; live cables glow brighter; the floor title fades as soon as Kit moves.

## Loop 13 (Dec 3, after the 4-7/4-8 re-check)
- 4-8 alarm: the reinforcements behind the vault door hunt at once (`e.hunt`, never lose Kit), pound on the shutter
  (it jumps, thuds, dust) and burst it open toward Kit after 4 s. The alarm line now says SLASH THE DOOR INTO THEM.
  New e2e-solve check (20 checks).
- Kit is drawn after particles and gore, with a 1 px ink outline wherever he overlaps an enemy, blood or a prop; the
  aux channels under him are cleared so an enemy's glow can't tint him. Verified in the dyn layer, not only by eye.
- The death marker fades within 0.9 s of the new try (it sat on a live enemy). e2e-zones check updated.
- Slow meter: DRAIN 5 -> 3.5 s, REFILL 6 -> 7 s (two fresh players called it a crutch). Design call, easy to revert
  in `SLOW` at the top of src/main.js. All slow-time bots still pass.
- All suites green: solve 20, combat 15, zones 23, props 22, boss 20, smoke 32, check-floors 0 errors.

## Loop 14 (Dec 3, boss fun check after the rework)
- Fresh player (step mode, 37 shots on the boss): deflect loop reads great ("clear and feels great"), charge arrows and
  the swing arc read. Problems: door gunmen looked like pale ghosts in the door glare and shot him in the back; "cut his
  back" never worked because the charge stun ended before he could run 200 px; 1.5 s idle gaps.
- Fixes: STUN 1.0 -> 1.9 s with a BACK OPEN popup and ring; GAP [0.9,0.7,0.6] -> [0.7,0.55,0.5]; the door gunmen step
  26 px inside out of the glare, come in hunting, and the screen flashes red with GUNMEN AT BOTH DOORS.
- New e2e-solve bot: roll his charge when he is 62 px away, run him down and cut his back in the stun (21 checks).
- All suites green.
- Phase 2 mines: the first mine to land gets a popup "MINE: SLASH IT BACK AT HIM" with a ring (the tester never knew
  what a mine looked like). The floor coin sacks in the cash cage lost their gold glint and got a tied neck, so they
  read as sacks, not mines.

## Loop 15 (Dec 3, boss re-check)
- Fresh player reached phase 2: the charge loop now works end to end ("rolling through his charge, chasing him down
  while BACK OPEN flashed... felt great"), and the deflect read at once. 2 deaths, 2 hits, not beaten in 38 shots.
- Fixed: the red-lit coin sacks on the floor read as the charge chevrons, so they are gone.
- Loop 16: a death now gives the Collector back ONE hit, never past the phase start (was: the whole phase). The door
  wave is not re-sent if he stays at 2+ hits. New e2e-solve check (22). Design call, revert in resetBossPhase.
- Left open: the pink hit particles briefly cover the boss after a back hit.

## Loop 17 (Dec 3, floor 4 re-check after loop 13)
- Fresh player cleared 4-5, 4-7, 4-8 with 0 deaths (step mode helps). Confirmed: slow meter now feels limited ("a
  real limited resource", ran it empty in 4-7); the alarm door slash was the best moment (2 kills, +150, 6x combo).
- Fixed: a yellow chevron over Kit whenever an enemy or the boss overlaps him (still lost in brutes and red glow);
  fight hints are cleared on CLEAR; the 4-8 prompt now says ALARM! MORE WAIT BEHIND THE FAR DOOR (there's no vault art).
- Left open (room art, bigger): 4-7 tables are solid but read as background; 4-8 balcony looks reachable but isn't.

## Loop 18 (Dec 3)
- Root cause of "tables read as background, enemies stand inside them" in 4-7: the mahjong table art was drawn 8 px
  above the real solid top (art 224, tiles 232). Art moved to 232, felt lip glows faintly, lit left edge and dark right
  edge. Screenshot: /mnt/project-files/another-game/world-dec3/4-7-tables-fixed.png. All suites green.
- One-level-up idea (not built): a check-floors pass that compares each room's drawn ledge lines with the solid tile
  tops would catch this whole class (art and physics out of step).
- 4-8 balcony left as is: it is a one-way ledge 96 px up, meant to be handled by deflects or the lantern; the tester
  read it as reachable. Needs a design call (add a step, or make it read as out of reach).

## Loop 19 (Dec 3, floor 2 re-check)
- Fresh player: 0 deaths through 2-1..2-6; best moment a jump-slash through two stacked enemies (3X, AIR +50).
- 2-5 exit: the tester jumped from the clothesline and never left. Measured afterwards: a jump under the gap does
  reach the old rect (apex y 0.3), so the exit was reachable but tight (only an apex inside the 64 px gap counted).
  Root cause not proven; likely the tester jumped from beside the gap. The rect now reaches down to y 26 and 16 px past
  the gap, so any hop into or beside it counts. New e2e-solve bot (23 checks).
- A breather (no gate) has no fail state, so a long fall lost whole zones silently. Now landing 48 px below a
  breather's box puts Kit back at its entry with BACK UP. TRY THAT AGAIN.
- Slow time: Kit gets a full 1 px ink outline while the green grade is up (he was "nearly invisible").
- Left open: 2-6 after clear and the right half of 2-7 are too dark to find the climb (needs rim light on climbable
  edges); 2-2 background shutters read as platforms.
- Correction: check-floors already has a jump-model reach test for every next rect, and 2-5 passed it, which fits
  the measurement above.

## Loop 21 (Dec 3, floor 1 from the title)
- Fresh player from the title: controls taught on screen, first two minutes clear, 1-1..1-5 with 0 deaths (felt easy);
  stuck on the 1-6 route; prompts cluttered fights. Best moment: 1-3 drop-kill AIR +50 then a mid-fall cut, 2X.
- Every one-way ledge top in every room now has a faint lit lip (brightened 1 px line, low emissive), so standable
  surfaces read apart from wall art. Before/after: /mnt/project-files/another-game/world-dec3/1-6-ledge-lips-before-after.png
- The SHIFT slow-time prompt retires after 8 kills and never shows with an enemy within 40 px.
- Left open: 1-1..1-5 may be too easy for a first floor (design call); a "white glowing enemy" next to Kit that ignored
  slashes in 1-6/1-7 is unexplained (likely a dying body's flash); the tester climbed the 1-3 gate beam (possible exploit).

## Dec 3: Sandevistan audio and trails (Justin's ask)
- Slow time keeps EVERY afterimage: snapshots stop ageing while time is slow (one per 11 px moved, up to 260), coloured
  by place in the line, and the whole trail fades 0.5 s after time speeds up. Screenshot:
  /mnt/project-files/another-game/world-dec3/sandevistan-trail.png
- Audio: every one-shot now goes through an sfx bus and slows with time (pitch and length scale by k^0.7 when it
  fires); a 3.4 s reverb swells in (wet 0 -> 0.85) on music, ambience and sfx while time is slow, then rings out.
- Real music: drop a file at `music/track.mp3` and it replaces the synth loop (looped, through the same tape pitch
  drop, lowpass and reverb). The build copies it to dist/music/. Missing file: the synth loop plays. Tested in
  Chromium with a test tone (state 'playing', reverb wet 0.85 in slow time) and without (state 'missing').
- Track wired in (Dec 3, 16:20Z): Justin's mp3 ("Blade X into The Void (Best Part + Perfect)", 1:31, 64 kbps) is at
  music/track.mp3 and ships as dist/music/track.mp3. Measured output RMS: 0.17 at first (drowned the sfx), now 0.097
  with TRACK_VOL 0.55 vs 0.063 for the synth loop. It is someone else's song: fine for his build, swap before any wide share.

## Dec 3 (afternoon): Justin's voice batch (enemies, deaths, sounds, boss, menus)
- Enemies: gunman aim 0.22 s + 0.1 s lock with a white glint at the muzzle; shotgunner 0.3 s; turret 0.4 s; thugs run
  150 with a 0.2 s wind-up; sight 320 px ahead, 190 behind, notice 0.07 s; one enemy hit or killed aggroes the rest
  ("!" pips). Brute: no front opening at all (no guard drop after a swing, a thrown item staggers but his front still
  blocks): slide under him and cut his back.
- Kit has 1 HP; zap water, cables, pits and hazards kill. Enemies that touch a hazard die and count as kills.
- Death: a gory death by cause (cut in two, smashed, zapped, fall), then LEFT CLICK TO RESTART in the middle; the tape
  rewinds to the start of the zone. No red box, no death text. A death in the boss fight restarts the whole fight.
- Scene replays play at 2x when a zone is cleared.
- No hints and no numbers anywhere: score, combo, $, damage, floor numbers, Collector tips all gone.
- Sounds: sharp shing slash, slice + gore gush on a kill (no ding), louder gunshots, heavy metal clang on a deflect, an
  impact hit on room clear, sfx bus at 1.35.
- Sandevistan: fixed bar, top centre (under the boss bar in the fight); kills, lanterns and boss phases no longer
  refill it; it recharges only after Shift is let go; walking into the next zone keeps what's left.
- The Collector: phase 1 charge into the wall, dazed, cut his back x3 (deflected bullets bounce off). Phases 2-3:
  homing missiles, one at a time, 520 px/s (bullets 330-500); a slash sends one back and it homes into him. One hit per
  opening ever: a missile hit ends the salvo and the rest fizzle. Phase 3 adds catwalk leaps and drop slams, 0.4 s
  breathers. The 9th hit blows him apart (no finisher). Coins, greed and phase 2-3 door waves removed.
- End card: THANKS FOR PLAYING, RETURN TO MENU / SECRET BOSS: SOON. Pause (H/Esc): RESUME, RESTART STAGE (floor start),
  QUIT TO MENU, with controls and settings beside it.
- Secret boss: Justin asked for a near 1:1 copy of Zero (Katana Zero). Declined (CLAUDE.md: nothing copies an existing
  game's characters or art). Building an original rival with his mechanics next (his moves, his own time slow with a
  tiny tell, 5 slashes, bounce apart, "we can continue this another time..", runs off, game ends).
- Bugs found on the way: two edits put code after a `//` comment on the same line (a pickup brace and the HUD draw
  calls), which broke the module; caught by `node --check` on a copy. Lesson: never append a comment mid-line before
  more code; run `node --check` on every edited module before a test run.

## Dec 3 (~19:15-20:30Z): the Ronin rebuild and the sewers (Justin's voice message, 2:09 PM Toronto)
- Kit's slash lunge is gone entirely: a slash never moves Kit (e2e-combat checks it). Levels already pass check-floors
  on plain jumps.
- New floor 6, THE SEWERS (src/game/rooms/sewer.js, floors/floor6.js): after the Collector, Kit drops into a dark
  vaulted sewer (sodium cage lamps, a cold beam down the manhole, a green-lit channel, catwalks at 40 px steps, a solid
  shelf on each wall). Level Select lists it as a normal stage; the old SECRET BOSS entry is gone.
- The Ronin (src/game/ronin.js, rewritten): never parks. He keeps a shifting gap, routes up to Kit's perch step by step
  (arena.perches), wall-kicks, drops through catwalks, and attacks with the slash lunge Kit lost: plain lunges, hop
  into an air cut, vault over Kit and cut back down, roll through Kit, hop back. He reads Kit's swings: every third one
  he rolls through Kit, the rest he blocks. Kit can't hurt him in normal time.
- His Sandevistan: 0.24 s tell (eyes and a ring, in his own time), then the world runs at 0.1x. If Kit's Sandevistan is
  off, Kit crawls too and gets cut down. If it's on, both run in real time; Kit parries the strike (slash at the glint)
  or rolls through it, which opens him for exactly one cut (0.5 s); the cut throws them apart and snaps Kit's slow off.
  5 cuts: they part, his line, he leaves up the manhole, the game ends. A death restarts the fight.
- Art stays our own design (kasa hat, long coat, Justin's palette); the ponytail / open kimono from his sheets is Zero's
  look and is declined per CLAUDE.md.
- Tests: tools/e2e-ronin.mjs rewritten (16 checks); e2e-combat lunge checks now assert no lunge; e2e-menu expects
  floors 1-6 and no secret entry; e2e-solve roll-then-cut bots cut out of the roll or step in (no lunge).
- Bug found: Kit's Sandevistan slowed the Ronin's tell 5x (the tell ran on world time). The tell now runs on his time.
- Justin's follow-ups (2:38-2:43 PM): timing much tighter. Kit's Sandevistan must go ON within the window after the
  tell starts (0.45 s for the first, then 0.38, 0.33, 0.30, 0.30: never below reaction time plus input lag; holding it from before doesn't count). Miss it and
  Kit never sees him move: he blinks through Kit (afterimage line) and Kit dies at ~0.3 s. His Sandevistans come on a
  fixed pattern of 4-6.5 s gaps, not a countable beat. Wind-ups tighter (lunge 0.14 s, Sandevistan strike 0.13 s).
  New moves: air dashes (up to 2 chained, then a cut), a leap into dashes, a slide under Kit into a pop-up cut, and a
  real parry of Kit's swing (Kit staggers 0.15 s, he counter-cuts after 0.2 s). Kit's meter refills in 5.5 s in this
  fight (7 elsewhere): a duel costs about a third of the bar.
- Opening after a dodge is 0.75 s (Kit has to turn and run back); after a parry 0.5 s (he's right there).
- CRASH FIX (Justin, 2:53 PM: "the level just crashes when the level ends"): since dd5a5e5 every stage end threw
  `Cannot read properties of null (reading 'def')`. nextZone() on the last zone starts the stage replay, which sets
  game.zone = null, and the very next line read game.zone.def. No test saw it because ?test runs turn stage replays
  off. New gate: tools/e2e-stages.mjs clears all 5 stages on the BUILT bundle with replays on and checks the next
  stage (and the sewers after 5) starts. Lesson: any flow that ?test switches off needs one test that switches it on.
