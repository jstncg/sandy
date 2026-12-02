# Status

The global tracking file from `PROMPT.md`. Every agent reads it before work and adds to it after: round number, what
changed, who changed it, why, what the critics found, what was reverted.

## Now

Full slice playable (market, alley, roofs, back room, ending). UX pass published. Detail pass (denser pixel art in
all 4 rooms, same lighting) published 22:15 UTC after Justin approved the before/after boards
(`/mnt/project-files/another-game/shots/detail/*-board.png`).

## Log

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
