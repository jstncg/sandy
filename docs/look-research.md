# The look: what makes eddietree's rain scenes moody

Justin, Dec 2 2026: the first references were "way too bright"; he wants it closer to two posts by @eddietree:
https://x.com/eddietree/status/2127925348516176049 ("heavy rain in LA tonight") and
https://x.com/eddietree/status/2127228606653116856. Read through Aside on Dec 2 (posts, replies, quote posts, his recent
posts, a web search). Marks: [S] stated by the source, linked; [M] measured by us; [Syn] our read.

## How he says it's made [S]
- "made in @threejs using real-time gaussian splats, astra 6.2" (his reply on both posts). Nothing in Blender: "all
  procedural in js via @threejs" (https://x.com/eddietree/status/2128055762270535726).
- Pipeline: "sdfs -> gaussian splats placed along the surface -> pixel post processing"
  (https://x.com/eddietree/status/2122218446729711972). The world is baked; characters are dynamic
  (https://x.com/eddietree/status/2122034584611381625).
- The pixel look: "upresed 2x and also dither shading" (https://x.com/eddietree/status/2127930440577347880).
- Scenes start from a concept, turned into a depth map or regenerated parametrically from a reference, then he loops
  with the model (https://x.com/eddietree/status/2122845433957646459, .../2124199314193039578, .../2127980758929485871).
- Water: "fresnel, reflection, caustics and dynamic distortion" (https://x.com/eddietree/status/2122524146718625815).
- He credits @JungleSilicon for the technique. JungleSilicon's open-source Ink Studio does SDF solids baked into
  pixel-art Gaussian splats with palette ramps, dither, rain particles, planar reflections, ripples, fog and light shafts
  (https://x.com/JungleSilicon/status/2122245074608435600). Whether Eddie uses it: unknown.
- Not stated anywhere: palette, base resolution, bloom, grain, whether rain is a separate pass.

## What makes it moody [M] [Syn]
Measured on 6 of his frames versus our first anchor:
- Average brightness 0.06 to 0.17 (his) vs 0.20 (our first anchor). His fish-shop scene is 70 to 79% near-black pixels.
- One or two light sources per scene (one neon sign plus one streetlight; or one fish tank). Ours had 10+ signs.
- Color only where light lands; the rest of the world is desaturated grey-violet or grey-teal. One hue family per
  scene (magenta, or teal), plus a small warm accent.
- Thick rain haze: light glows and falls off softly; the streetlight reads as a cone of lit rain.
- Reflections only directly under a light, short and soft, not a rainbow floor.
- Lots of empty dark space and a quiet subject (one person sitting).

The new anchor measures 0.10 average brightness with about 60% near-black pixels, inside his range.

## What we take, and what we don't
- Take: the lighting grammar above, 2x upscale with dither shading, haze and light shafts, fresnel wet surfaces with
  reflections only under lights, caustics for fish tanks. All of it fits our 2D WebGL2 pipeline.
- Don't (for now): his Gaussian-splat 3D renderer. It is what gives his scenes their 3D isometric camera, but our brief
  copies xikhar's 2D side-view engine. Switching would be a different game camera and a different engine. [Syn]
- His frames are a mood reference only. They are not fed into generation and nothing from them goes in the game.
