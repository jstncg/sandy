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
