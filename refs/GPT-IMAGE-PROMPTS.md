# GPT Image prompts: what to lock first

Make these in order. Each later step attaches the images locked before it, which is what keeps the style from
drifting. Make 3 or 4 candidates of each and drop them all in; the build agent picks and locks per `PROMPT.md`, and
you can veto.

| Step | Save to | Size | Attach |
| --- | --- | --- | --- |
| 1. Style anchor | `refs/main-ref/` | 1536x1024 | nothing |
| 2. Kit character sheet | `refs/candidates/kit/` | 1536x1024 | style anchor |
| 3. Enforcer sheet | `refs/candidates/enforcer/` | 1536x1024 | style anchor + locked Kit |
| 4. Region A: market street | `refs/candidates/region-market/` | 1536x1024 | style anchor |
| 5. Region B: rooftops | `refs/candidates/region-rooftops/` | 1536x1024 | style anchor + locked market |
| 6. Region C: the Triad back room | `refs/candidates/region-backroom/` | 1536x1024 | style anchor + locked market |
| 7. Kit run strip (optional now) | `refs/candidates/anim-kit-run/` | 1536x1024 | locked Kit sheet |

Step 1 matters most. Don't move on until one anchor makes you want to play the game. Pick one, keep it, and only one
file goes in `refs/main-ref/`.

## 1. Style anchor

```
A side-view screenshot of a 2D pixel art platformer game. Night, heavy rain. A narrow market street in an invented
city that blends Hong Kong and Seoul: stacked neon signs with short invented words in Chinese characters and Hangul
(no real brands), roll-down metal shutters, food stall awnings with steam rising, plastic stools, tangled overhead
cables, dripping air conditioner units, laundry hanging between buildings, tower blocks rising into fog behind.
The ground is wet asphalt and tiles with puddles that mirror the neon as long vertical smears of color.
Lighting: deep navy and indigo shadows, neon in hot magenta, cyan and warm amber, soft bloom around every sign, light
scattering in the rainy haze, rim light on wet edges. Rain falls as thin streaks at several depths with small splashes.
A tiny kid in an oversized yellow raincoat crouches on a stall roof, small in the frame for scale.
Pixel style: low resolution, chunky square pixels as if rendered at 480x270 and scaled up, crisp pixel edges, no
anti-aliasing, no blur on the pixels themselves, limited palette of about 32 colors, three parallax depth layers.
Clean game frame: no UI, no HUD, no text overlays, no watermark, no border.
```

## 2. Kit character sheet

```
Character sheet for a 2D pixel art game, matching the attached style exactly (same pixel size, palette and lighting).
Kit: a tiny, cartoony kid thief, about 8 years old, big head and small body (about 2.5 heads tall), oversized yellow
raincoat with the hood up and sleeves past the hands, mismatched rubber boots, a small cloth coin pouch on a string,
a cheeky grin. Readable silhouette at very small size (about 24 pixels tall in game).
Layout on a plain dark navy background, evenly spaced, each pose labeled underneath in small plain text:
turnaround (front, side, back), idle, sneaking crouch, running, jumping, clinging to a wall, swinging on a grapple
line, sliding low on the ground, lifting a wallet from a pocket, caught (startled).
Lit by a magenta neon rim light from one side and cyan from the other. No background scene, no extra characters.
```

## 3. Enforcer sheet

```
Enemy character sheet for the same 2D pixel art game, matching the attached style and the attached kid character's
pixel scale exactly (the kid is about 24 pixels tall; this man is about 3 times taller).
A Triad enforcer: big and heavy, black suit soaked by rain, open collar, gold chain, slicked hair, sunglasses at night,
holding a black umbrella in one hand and a cigarette with a glowing tip. A wallet visibly sticks out of his back
trouser pocket.
Second variant: a thin lookout with a hoodie and a flashlight that throws a visible cone of light.
Poses for each, on a plain dark navy background, labeled underneath in small plain text: side view patrolling,
suspicious (looking around), alerted, running in a chase, grabbing.
No background scene.
```

## 4. Region A: the market street (start area)

```
Wide side-view game screenshot in exactly the attached pixel art style, same palette, pixel size and lighting.
Gom Market at night in heavy rain: a long street of food stalls and tents with red and green tarps, hanging bare bulbs
and paper lanterns, glowing fish tanks, crates of fruit, a noodle stall with steam, plastic stools, shuttered shops
with graffiti, a tower block wall above with lit windows and AC units. Dark gaps under awnings and behind stalls where
a small character could hide, and bright pools of neon light on the wet ground. A big man in a black suit with an
umbrella stands under a sign, back to the viewer's left. Puddles reflect every light.
Game frame only: no UI, no text overlays, no watermark.
```

## 5. Region B: the rooftops

```
Wide side-view game screenshot in exactly the attached pixel art style, same palette, pixel size and lighting.
The rooftops of old tower blocks at night in heavy rain: water tanks on stilts, TV antennas, rusty railings, rooftop
shacks, pigeon coops, laundry lines, satellite dishes, puddles on tar roofs. Huge neon signs on steel scaffolding hang
off the building edges at different heights, glowing magenta, cyan and amber, some flickering; they are the anchor
points a character could swing from. Gaps between buildings drop into fog with street glow far below. A distant
skyline of lit towers through the rain.
Game frame only: no UI, no text overlays, no watermark.
```

## 6. Region C: the Triad back room (finale)

```
Wide side-view game screenshot in exactly the attached pixel art style, same palette, pixel size and lighting, but
indoors: rain runs down the windows and city neon spills in through blinds.
The back room of a mahjong hall run by a gang: green felt mahjong tables with tiles and piles of cash, red paper
lanterns, a glowing fish tank, a small shrine with incense smoke, cigarette smoke hanging in light beams, a steel safe
in the corner, half-closed roll shutters at floor level, an air vent near the ceiling. Several men in black suits sit
or stand; one lookout's flashlight throws a cone of light across the floor. Strong contrast between lit and shadowed
areas.
Game frame only: no UI, no text overlays, no watermark.
```

## 7. Kit run strip (motion reference)

```
An animation reference strip for a 2D pixel art game, using the attached character sheet exactly (same character,
same pixel size and palette). Eight frames of a full run cycle, side view facing right, evenly spaced in one row on a
plain dark navy background, feet on the same baseline in every frame, numbered 1 to 8 underneath in small plain text.
Cartoony, bouncy, the raincoat flapping behind.
```

Later strips the agent will ask for in `REQUESTS.md`: sneak, wall cling and wall jump, grapple swing, slide, steal,
caught, and the enforcer's patrol and chase.
