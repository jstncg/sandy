# Sandy: the brief

What the code and the checks can't tell you. How the game works is in the code. Where it is now is in `STATUS.md`.
`node tools/test.mjs` runs every rule that can be checked.

## The game
- Sandy is a Katana Zero-style action platformer set in Kowseo, a rainy neon night city that blends Hong Kong and
  Seoul. Kit kills in one slash and dies in one hit. Each floor is a chain of small zones that restart the same way
  every time. Four stages, the Collector (boss), then the Sewers and the secret ??? fight.
- **The fantasy: Kit can slow down time and nobody else can.** Every section needs at least one beat that you can't
  do at normal speed but can think through in slow time: two threats inside one slash cooldown, or a gap too short to
  act on. Prove a strong beat with a bot pair in `tools/e2e-solve.mjs` (it solves the beat in slow time and dies at 1x).
- It is not a stealth game, and it is not a brawler. Enemies come in pockets of 2 or 3, and one alarm stays local. Each stage
  has one big open fight, at its finale. If most openers end with 3 or more men on Kit at once, the level is wrong.
- Backs are blind: a careful approach earns the backstab. There's no crossfire (Justin, Dec 4): enemy shots only kill
  Kit, so a row of gunmen firing together is a slow-time puzzle.
- Kit uses the world as well as the blade: deflected shots and thrown items break turrets, drop signs and fling
  doors open. Nothing can lock Kit in: picture a player who spends the knife on the wrong man.
- Only the small blue electric arcs hurt Kit. No levers, electric walls, cables, puddles or red beams (Justin, Dec 4).
- Speedruns are time only: a stage clock and a global leaderboard (`worker/index.js`). There is no score.
- Justin's drawings are the stage layouts (`/mnt/project-files/small-change-maps/`). Build them at their real scale, and
  don't redesign them.

## The look
- Low-key and moody: one to three lights per screen, everything else falls off to near-black. Color shows only where
  light lands, rain haze makes light glow, and wet ground reflects a light only directly under it.
- It renders at 3x art density (1440x810 art px) over the 480x270 world. Everything gets it: backgrounds, landscape,
  characters, enemies, bosses and animations. Backgrounds and landscape come first, then the core animations, so the
  world looks beautiful and feels alive.
- Characters must stay readable in the dark. Kit always has a rim light.

## Constraints
- Browser only, WebGL2, one static bundle, keyboard and mouse. 60 fps at 1080p on an M4 MacBook Air, read from `?fps`.
- No libraries from npm or a CDN in the shipped game.

## How we work
- Builders make things, and critics judge real screenshots of the running build against Justin's drawings and
  `refs/locked/`, not the code. Measure instead of guessing, and revert any change that makes things worse.
- Automated suites are the gate (`node tools/test.mjs --all`); no fresh-tester or review passes unless Justin asks.
  Deploys run only from his Mac (`bash tools/deploy.sh`), and only when he says go. The leaderboard is never reset.
- The game is open source and public at https://sandy.ryulabs.co. Keep secrets, personal data and other people's
  copyrighted music or art out of the repo.
- When a check can catch a mistake, write the check, not a paragraph.
