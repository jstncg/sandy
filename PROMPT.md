# Master prompt: Small Change (working title)

This mirrors the structure of xikhar's Emberwick prompt section for section: objective, platform and constraints,
research, reference and design, engine, building phase. The parts that differ are marked **[ours]**: the game itself,
and references made by hand in GPT Image instead of through fal MCP. Paste everything below the line into Claude Code
from this repo's root.

---

Build a high quality, complete, pixel-style stealth Metroidvania that runs in the browser. Scope is a vertical slice:
a few minutes of play, a few areas, a few abilities, finished and polished rather than big.

**Platform and constraints.** It runs in the browser. Graphics are drawn with WebGL2. The gameplay engine is built on
WebGL2 too, with no external runtime libraries: you write all the code that makes and runs the game. Dev-only tools
(a local server, a bundler, Playwright for screenshots and tests) are fine as long as nothing from them ships. Input
is keyboard and mouse. Target 60 fps at 1080p in Chrome and Safari on an M4 MacBook Air. The build is a static folder
that deploys to Cloudflare Pages.

**[ours] The game.** Read this before research so the research is aimed.
- Setting: Kowseo, an invented night city that blends Hong Kong and Seoul. Places are invented but inspired by real
  ones: wet markets and dai pai dong stalls, pojangmacha tents, stacked tower blocks, rolling shutters, tangled
  cables, AC units dripping, rooftop water tanks, hanging laundry, signs in Chinese characters and Hangul (invented
  words, never real brands). It is always night and always raining. The look is the point, and it is low-key and moody, not
  bright: each screen has only one to three light sources (a neon sign, a streetlight, a fish tank, a flashlight),
  everything outside their reach falls off to near-black, the world is desaturated grey-violet or grey-teal with color
  only where light lands, rain haze makes light glow and fade, and wet ground reflects a light only directly under it.
  See `docs/look-research.md`.
- Player: Kit, a tiny cartoony kid thief in an oversized raincoat who pickpockets members of the Triad. No big motive
  is needed; small and cheeky is the tone.
- Core verb: stealth and evasion. Kit cannot fight. Kit sneaks, hides, steals and runs.
- Stealth rules: enforcers see in a cone. Being in a pool of neon light makes Kit visible from farther away; shadow,
  awnings, stalls and laundry hide Kit. Running through puddles splashes and makes noise; sneaking is quiet. Enforcers
  have a short suspicion build-up before they commit.
- Stealing: reach an enforcer from behind unseen and hold the interact key to lift their wallet or coins. Loot counts
  on the HUD.
- Getting caught: a spotted enforcer gives chase. If an enforcer touches Kit, Kit is caught: restart from the last
  checkpoint and lose the loot taken since then. Breaking line of sight long enough ends the chase.
- Abilities that gate the map: wall jump, a grapple hook that latches onto neon signs, and a slide under half-closed
  shutters. Start with none of them.
- Scope cap: about 4 areas and 10 to 14 rooms, 3 abilities, 2 enemy types (an enforcer, plus one variant such as a
  lookout with a flashlight), and one finale: a heist on the Triad's back room and an escape chase. No bosses, no
  combat.
- Controls: A/D move, Space jump, Shift sneak, S or Ctrl slide, E steal and interact, mouse aim with left click to
  fire the grapple.
- Done means a new player can go from the first screen to the ending in roughly 3 to 6 minutes, everything matches
  the locked references, and the frame-rate target holds.

**First part: Research.** It is a Metroidvania with stealth, so research both: how these games look, their core
mechanics, camera movement, world and gating design (how abilities open doors), and how 2D stealth reads clearly
(vision cones, light and shadow, noise, suspicion, chase and reset). Study existing games for reference, but build
nothing that copies any existing game's characters, levels or art. Research the WebGL2 techniques the engine needs,
listed in ENGINE below, with extra depth on rain, wet-surface reflections, neon bloom and light in haze. Write findings
to `docs/research/`.

**Second part: Reference and design.** `refs/main-ref/` holds the style anchor, which is the source of truth for the
look. **[ours]** You cannot generate images yourself. Justin makes every reference in GPT Image. When you need a
reference, write the exact GPT Image prompt for it in `REQUESTS.md` (subject, why you need it, which locked images to
attach as inputs, size, how many candidates), and keep working on other things until it arrives in
`refs/candidates/<subject>/`. Batch requests so he can make them in one sitting.

The first job of this part is to explore reference ideas and settle a concrete plan of what to build and how it
should look, with one consistent theme across the whole game. Before asking for images, design the theme, story,
characters, enemies, locations and the whole world in writing: every area and room, and which ability opens which
door (`docs/world.md`). Then get references for the areas, the lighting moods, the enemies, gameplay pieces (neon
grapple points, shutters, puddles, hiding spots) and the beautiful set pieces. Get player and enemy designs.

For motion, ask for pose strips (for example an 8-frame run cycle, sneak, wall cling and jump, grapple swing, slide,
caught) generated from the locked character sheet. If a real video reference would help, say so in `REQUESTS.md`;
Justin may make one with an image-to-video tool. Study the frames and code each animation procedurally into the
character rig. Do the same for enemies and world objects.

To make the references correctly: ask for several candidates per subject, select the ones that fit the world, and lock
them by moving them to `refs/locked/<subject>/` with a line in `refs/LOCKED.md` saying why. Every later request
attaches the style anchor plus the relevant locked references as inputs, so the style holds. Justin can veto a lock.

**ENGINE.** A lean browser engine on WebGL2, lightweight and extendable. It renders the game as stylized pixels like
the style anchor, at a low internal resolution scaled up by whole numbers. Nothing is a fixed sprite: every character,
prop and room is drawn by code as pixel elements. Build tools that make this easier and flexible, for example tools
that rebuild an asset or room to match its reference image exactly and give it physics, motion, animation, color and
light. Build a high quality, fast lighting and shadow system so the reference lighting is rendered (rasterized and
computed every frame), not painted in. The rain look needs, at minimum: layered rain streaks at several depths
(lit only inside light cones), splashes on surfaces, wet surfaces with a fresnel sheen that reflect a light only
directly under it, puddles with ripples, neon bloom and flicker, haze and light shafts that light scatters through,
caustics for fish tanks, drips and steam. Render at the internal resolution, upscale 2x, and use dithered shading in
gradients and fog. Light is the stealth mechanic too: what the light reaches is what enforcers can see, so the
lighting system and the vision rules share one light map. Keep characters readable in the dark with a thin rim light
from the nearest source. The same goes for physics, animation (cloth for the raincoat and
laundry, ropes for the grapple line and cables) and whatever else a game like this needs. Sound is procedural Web
Audio: rain bed, neon hum, footsteps and splashes, coin pickups, the alert sting and a chase loop.

**Building phase.**

Fan out subagents and ultracode. Split the work among subagents, each owning its own files. Use builder agents to
make things and specialist critic agents to verify exactness strictly against the locked references, across style,
design, motion, stealth readability, game feel and performance. Critics judge from real screenshots and captured
frames of the running build at the same framing as the reference, and from measured frame times, not from reading
code.

Build tools to handle things, and upgrade or fix a tool when it is not doing its job. Include a playtest tool that
drives the game's own player code through each room to prove it can be finished with the abilities available there.

Run multiple rounds of build then review. After each round, diagnose what needs fixing and fix it in the next round
along with everything the critics raised. Revert any change that makes things worse. Keep a global status file,
`STATUS.md`, plus whatever other logs you need, so the full history of what each agent changed and why is tracked.
After every compaction or long round, read and update the tracking files to keep context.

Go back to the research phase if builders are stuck on bad references or guides, or if information is missing to
make progress.
