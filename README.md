# Sandy

**Can you survive the night?**

Sandy is a fast 2D action platformer set in Kowseo, a rain-soaked neon city that's half Hong Kong, half Seoul. You
play Kit: one slash kills anything, one hit kills you. Hold Shift to slow time, read the room, then clear it.

### ▶ Play it free in your browser: **[sandy.ryulabs.co](https://sandy.ryulabs.co)**

Keyboard and mouse, in a desktop browser.

![Sandy title screen](docs/media/title.png)
![Kit slowing time in The Stacks](docs/media/sandevistan.png)

## What's in it

- Four stages (Gom Market, The Stacks, Skyline, Triad Tower), a boss fight with the Collector, and a secret.
- A short training floor up front that teaches the blade and slow time. Skip it from the pause menu if you've played
  before.
- One-hit kills both ways. Deflect bullets with your blade, roll under shots, wall jump, throw what you pick up.
- Slow time (Shift) turns every room into a puzzle you solve in a few seconds.
- A global speedrun leaderboard. Pick a name (no password) and your fastest stage times and full run go up for
  everyone to see.

## Controls

| Key | Action |
| --- | --- |
| A / D or arrows | Move |
| W or Space | Tap for a short hop, hold for a tall jump (wall jump on a wall) |
| Click | Slash toward the cursor (a slashed bullet flies back at whoever you point roughly toward) |
| Hold Shift | Slow time |
| Right click | Pick up or throw an item |
| S | Roll (dodges, goes under low gaps); in the air, fast fall |
| S or S + Space on a thin ledge | Drop down |
| Ctrl | Walk |
| M | Mute |
| H or Esc | Pause |

## How it's made

No engine and no libraries. Everything is plain JavaScript and WebGL2: the city, lighting and rain are drawn in
code, and the whole game builds into a single HTML file. The leaderboard is a small Cloudflare Worker with a D1
database. Every stage started as a hand drawing.

## Run it yourself

You need Node.

```bash
node tools/build.mjs        # builds dist/index.html
npx serve dist              # or any static server, then open the printed address
node tools/test.mjs         # lint, build and the core test suites (--all for every suite)
```

The leaderboard API lives in `worker/index.js`. Without it the game still plays; the boards just show OFFLINE.

## Credits and license

Made by [Ryu Labs](https://ryulabs.co). The code is MIT licensed ([LICENSE](LICENSE)). The music in `music/` is not
covered by that license and may not be reused. Sound effects are CC0 recordings from Freesound, each one listed in
[sfx/SOURCES.md](sfx/SOURCES.md).
The text font (`src/engine/font-hi.js`) is bitmaps rendered from JetBrains Mono, Copyright 2020 The JetBrains Mono
Project Authors, used under the [SIL Open Font License 1.1](https://openfontlicense.org).
