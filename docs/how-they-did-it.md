# How xikhar built Emberwick, and what we copy

Sources, read Dec 2, 2026:
- The prompt gist (one file, `metroidvania-prompt.md`, about 4 KB): https://gist.github.com/xikhar/4ebdb9a8e5d01f2ada942dedaefcf525
- The "How it's made" video narration (full transcript in jstncg/ryu, `brain/sources/2026-12-02-fal-metroidvania-workflow.md`, PR #89)
- The shipped demo, https://github.com/xikhar/emberwick-demo, one `index.html` (11.4 MB) holding every source module
  as base64 in an import map. I decoded the module list and read a few files to see the architecture. Nothing from it
  is copied here.

Marks: [S] read directly from the source, [E] the author's claim, not checked, [Syn] my read.

## 1. The prompt: six parts, about one page

| Part | What it tells the agent | Why it matters [Syn] |
| --- | --- | --- |
| Objective | One line: a high quality, complete pixel Metroidvania in the browser. | Sets the quality bar and the genre in one breath. |
| Platform and constraints | WebGL only, no external libraries, write all the code. | Forces a custom engine, which is what makes the look distinct. |
| Research | Study the genre (looks, mechanics, camera, world design), existing games, and the WebGL techniques the engine needs. | The agent designs from knowledge it gathered, not from its defaults. |
| Reference and design | One image is the source of truth. Design the whole world in writing first, then make several references per subject, keep the ones that fit, lock them, and feed locked ones back in as inputs. Use video models for motion and code the motion procedurally. | The narration calls this the second most important phase: output is only as good as the references. |
| Engine | Lean WebGL engine, everything rendered as pixel elements (no fixed sprites), real lighting and shadows instead of painted light, tools that rebuild assets to match references. | Turns references into code with real light and physics. |
| Building phase | Fan out subagents and "ultracode". Builders make, specialist critics check strictly against references (style, design, motion, performance). Rounds of build then review, revert what makes things worse, a global status markdown file, reread it after compaction, go back to research when stuck. | The loop is what gets quality without a human reviewing every step. |

It names no image models and has no per-image prompts [S]. The agent wrote those itself while it ran, and they were
never published.

"Ultracode" is a keyword in Claude Code that turns on multi-agent workflows (many subagents run by a script). It's the
expensive part [Syn].

## 2. What happened when it ran (from the narration) [E]

1. **World in writing first.** 7 regions, 46 rooms, and which ability opens which door.
2. **References.** One input image (`PIXELGAME.jpg`, made in Nano Banana 2.1). Regions generated first from it, several
   candidates each, the good ones locked. Player, creatures and rooms next, generated from the locked images. 88 files
   locked in the end, and everything afterwards was checked against them.
3. **Motion.** Locked stills went to an image-to-video model (Wan 3.0 on fal) which returned clips like `run.mp4`. The
   clips never ship: the agent studied them frame by frame and rebuilt each motion as a code rig with the same timing.
4. **Art as code.** No sprites. The agent looks at a reference and writes a function that draws it from simple shapes,
   one rectangle of pixels at a time, every frame.
5. **Rooms.** Concept picture, then a blockout in text characters (hashes and dots). Code bakes each room into layers
   for color, depth, surface and glow, and the engine lights those layers every frame.
6. **Rounds.** Builders work in parallel, each on its own files. Critics check style, motion, performance and play.
   Findings feed the next round. Everything is logged in shared files.
7. **A playtest tool** plays each room with the game's own player code to prove it can be finished.
8. **Sound.** 299 files made with ElevenLabs on fal, music included.

## 3. What actually shipped (measured from the demo's code) [S]

- 168 JavaScript modules, about 2.9 MB of source, zero image files. One HTML file runs the whole game.
- The demo is a slice of the plan: 2 regions (Mosswake, Rootway) and 15 rooms, not 7 and 46. 6 enemy types, 2 bosses.
- Render pipeline as separate passes: g-buffer, sun, global illumination (two files, about 70 KB), light shafts, bloom,
  composite, effects, color grading (LUT), UI, present. That's the "light is calculated, not painted" claim, and it's
  real.
- Physics: tilemap collision, a mover, and a verlet solver for ropes, vines and the cloak. Animation: springs, IK,
  chains and a gait module. The player rig alone is about 120 KB (pose, sculpt, cloak, effects).
- Game feel lives in one tuning file of about 100 constants: coyote time, input buffering, corner correction, wall
  slide, wall-jump lock, dash freeze frames. That file is a big part of why it feels good.
- Each room is an 80 x 45 grid of characters built by small helpers (fill a rectangle, fill under, add a ragged
  fringe), with props in a separate file per room. That's the blockout the video shows.

## 4. Honest read [Syn]

- "In a day" is unverified, and the demo is about a third of the written plan. A slice is the realistic target for us
  too, which is why our prompt caps scope at about 4 areas and 10 to 14 rooms.
- About 3 MB of hand-rolled engine code means a lot of agent time and tokens. Token cost was not published.
- The author works at fal, so the fal emphasis is partly promotion. The method doesn't depend on fal.
- What really carries the result: (1) a world designed in writing before any art, (2) locked references fed back as
  inputs so style can't drift, (3) critics that compare real screenshots against references, round after round,
  (4) a real lighting pipeline, (5) a tuning file for game feel.

## 5. What we copy and what changes

Copied 1:1: the six-part prompt structure, world-in-writing first, the lock loop, art and motion as code with no
sprites, layered rooms lit every frame, builder and critic rounds, `STATUS.md`, the playtest tool, going back to
research when stuck.

Changed:
- **References by hand.** Justin makes them in GPT Image. The agent can't call it, so it writes exact prompts into
  `REQUESTS.md` and works on other things meanwhile. This is the main slowdown versus the original.
- **Motion from pose strips** made in GPT Image instead of video clips, with a video tool only when a strip isn't
  enough.
- **Sound** is procedural Web Audio for the slice instead of 299 generated files.
- **Stealth instead of combat,** so critics also score stealth readability (can you tell where you're seen?).
