# Design notes

How Sandy is meant to play and look, for anyone changing levels or art. How it works is in the code, and
`node tools/test.mjs` checks most of what's below.

## The game

Kit can slow down time and nobody else can. That's the whole idea, so every section should have at least one moment
you can't handle at normal speed but can think your way through in slow time: two threats inside one slash cooldown
(0.32 s), or a gap too short to react to (0.08 s at full speed is 0.4 s slowed down). The strong ones are proven with a
pair of bots in `tools/e2e-solve.mjs`: the bot gets through in slow time and dies at normal speed.

It isn't a stealth game and it isn't a brawler.

- **Small groups.** Men stand in groups of 2 or 3 (`pockets` on the zone, `pocket` on the man). A man only goes after
  Kit inside his own group or one it links to, so one alarm stays local. Each stage has one big open fight, at the end.
  If most fights start with three or more men on Kit at once, the level is wrong.
- **Blind backs.** A man notices Kit 40 px behind him, or 24 px if Kit is walking (Ctrl). Slash range is 30, so a
  careful approach gets the backstab.
- **No friendly fire.** Enemy bullets pass through other enemies. A row of gunmen firing together is a slow-time
  puzzle, not a free kill. (Friendly fire was tried: gunmen shot each other dead at normal speed and the levels fell
  apart.)
- **The world fights too.** A bullet sent back or a thrown item does what a slash does: breaks a turret, drops a sign,
  throws a door open. Every turret breaks to a slash or a deflected bullet.
- **One hazard.** Only the small blue electric arcs hurt Kit. No levers, electric walls, cables, puddles or laser
  beams. Leave a whole roll (75 px) between an arc and the nearest enemy, so rolling through an arc never lands Kit
  in someone's face (`tools/check-arc-spacing.mjs`).
- **Nothing locks you in.** Every exit opens once that section's men are down. Ask what happens if the player
  kills the wrong man first.
- **Time only.** Runs are timed and go on a global leaderboard (`worker/index.js`). There's no score. Training
  isn't timed.

Each stage started as a hand drawing, and the blockouts in `docs/blockouts/` follow them at real scale.

## Measuring levels

- `node tools/crowd-meter.mjs` reports, per section, how many fights start with three or more men on Kit and how many
  men can be reached from behind without being seen.
- `node tools/e2e-ai.mjs` checks that no enemy kills himself, none falls off a ledge, and gunmen find a clear shot.

## The look

- Low-key and moody: one to three lights per screen and everything else falls off to near black. Color only shows
  where light lands, rain haze makes lights glow, and wet ground reflects a light only right under it.
- The world is 480x270 and draws at 3x (1440x810) in HD. LOW POWER in the settings draws at 1x.
- Characters have to stay readable in the dark, so Kit always has a rim light.
- The rooms were painted to match the concept art in `refs/locked/` and `refs/main-ref/`. Compare screenshots of the
  running game against those, not the code.

## Limits

- Browser only: WebGL2, one static HTML file, keyboard and mouse.
- No libraries in the shipped game. Dev tools are fine as long as nothing from them ships.
- 60 fps at 1080p on an M4 MacBook Air. Add `?fps` to the URL for a frame meter.
