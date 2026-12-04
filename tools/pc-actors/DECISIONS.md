# Decisions: native pixelcore bodies for Kit and the street gang

The frame spec for the actor work (Dec 4). The game's own frame and stages belong to the engine wiring thread
(`src/px/bridge.js`); this page covers only what the bodies decide.

- **Deliverable:** Kit and every regular enemy kind as `createFigure` bodies in `src/game/pcbody/`, drawn by the bridge
  under `?px=1&pcbody=1` (one call, `drawActorsPx(r, game, dt)`). Gameplay objects are read, never written. Justin's
  hand-drawn ??? boss frames are not touched. Proof: this harness, `bands-kit.mjs`, `bands-gang.mjs`, `kit-sheet.mjs`.
- **Frame:** in game 1440×810 art px over the 480×270 world (ART 3). The harness is 480×270 art px (160×90 world):
  the cloud's software WebGL never finishes a 720×405 pixelcore frame, and 480×270 takes about 16 s a shot. Art px
  per world px is 3 in both, so a body is the same size in px.
- **Input:** the legacy rigs are the authority for design and motion: Kit's `poseFor` / `sweep` (player.js) and the
  gang's `computePose` / `RIG` / `paletteFor` (enemies.js), shared read-only. The bodies replace how they are drawn,
  never how they move or what they look like, so the two renderers can't drift.
- **Sizes:** the current sprite heights × 3, as the wiring thread asked: Kit 73-76 art px standing (measured), a thug
  about 90, a brute about 114. Detail band §1 48-100 px for Kit and the thugs, ≥ 100 for the brute.
- **Forms:** capsules and ellipses with normals from the figure kit (lit from the upper left in rest space); the
  coat as one polygon mass with 1 px creases; metal finish on the guard and blade.
- **Materials (Kit):** 7 materials + 2 accents (§1: 2-8 materials): coat (yellow, 6 steps), leather (lining, belt,
  pouch, grip; 5), cloth (shirt, trousers, hair; 5), steel (buckle, toggles, guard, blade, eye white; 6), left boot red
  (5), right boot blue (5), skin (5); accents coin (3) and the blade edge (3, a real light while it glows).
- **Light:** the stage's lamps do the work (a weak cool key from above on 1-1). The edge glow is a `spark` light,
  rate-limited by `createLightFollower`. Bodies have occ 0 (they never shadow the lamps for each other); their
  shadow is `contactShadow`. Outline: INK only where the figure separates from what is behind it (the figure kit).
- **Motion:** the legacy pose clock held at 12 Hz for soft motion; springs (coat tail, pouch, hood tip) shown as
  whole px at 12 Hz; blink 6 ticks every 180-360 from `hash01`; turn through a narrowed view in ~3 ticks (Kit turns
  in 0.04 s in the game; the skill's 7 would lag the controls), urgent actions snap.
- **Palette:** `ACTOR_RAMPS` (albedo) and `actorLitRamps(lamps)` (the materials under each lamp colour, 3 steps)
  go into each room's `buildPalette`. Without the lit tones the snap turned Kit's coat salmon pink under sodium +
  neon (measured, harness). The harness palette is 255 of 256.
- **Regions to check:** Kit's hood and face against the wall (outline and eye); the coat against the floor; the
  blade's edge against the dark; a thug's torso against a lit wall.
- **Out of scope:** the ??? boss, the Collector, props, blood and hit sparks (still the legacy layer), any gameplay.
