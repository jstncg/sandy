# Native pixelcore bodies: rule by rule (Dec 4)

Kit and the five regular gang kinds (thug, gunman, brute, shotgunner, parry) drawn as pixelcore `createFigure`
bodies behind `?px=1&pcbody=1`. The turret, the Collector and ??? (Justin's hand-drawn frames) stay on the legacy
layer. Every number below was measured by a script in this folder; reproduce with the command named in its row.
"Applied" means the rule is in the code and its number is in band; "partly" means applied but a measured number is
out of band; "not applied" says why.

Sources: pixelcore `references/characters.md` (§ numbers) and `references/motion.md` §8 (the laws of motion).

## Size and detail (§1)

| rule | status | number | how measured |
|---|---|---|---|
| Size = today's sprite × 3 | applied | Kit 75-76 art px standing (sprite 25 world px); thug 92 (93), gunman 89 (92), brute 116 (119), shotgunner 90 (92), parry 86 (89) | `bands-kit.mjs`, `bands-gang.mjs`, `check-pcbody.mjs` |
| 2-8 materials at 48-100 px | applied | Kit 7 materials + 2 accents (was 16 before folding) | `kit.js` KIT |
| 5-7 steps per material | applied | Kit 5-6 (accents 3); gang 5-6 | `fig.stats().tones`: Kit 5, gang 5-6 |
| 14-36 colours | partly | Kit 24-40 per frame (36 at rest; run frames reach 40); gang 11-41 (brute 30-41) | `bands-kit.mjs` colours column |
| 12-25 parts | partly | Kit 27 parts | `Object.keys(fig.part)` |
| Eye with a highlight px | applied (Kit), not applied (gunman) | Kit: 2×2 white + 1 px catch, emis 30; gunman wears shades, so no eye | `kit.js` draw |
| 4+ secondary motions | applied | Kit: coat tail, pouch pendulum, hood tip, hem flutter; gang 1-2 springs each (bandana, tie, chain, sling, flannel) plus breath | code |

## Silhouette and readability (§2, refkit figure)

| rule | status | number | how measured |
|---|---|---|---|
| Figure stands off what is behind it, part by part | partly | Kit reads in 7 of 12 states under white light and 6 of 12 under the street's sodium + pink, both with the game's own follow light on Kit. The fails are the bottom third (dark trousers and boots over the dark wet floor: 16-30 % of px stand off, the bar is 30 %) and the top in the two slashes. Tried the skill's fix (§11, a warm additive rim on the run ends): run stayed at 21 %, also with the palette snap off, so it was reverted; the cause is not found yet | `figure-kit.mjs` on the `capture-kit.sh` frames |
| Selective outline | applied | the figure kit's INK outline only where the silhouette meets background | `createFigure({ outline: INK })` |

## Game actor structure (§7)

| rule | status | number | how measured |
|---|---|---|---|
| Gameplay and look separate: rig reads, never writes | applied | 0 writes over a full track of Kit + 5 kinds | `check-pcbody.mjs` (JSON compare before/after every draw) |
| One fixed tick, draw only replays | applied | bodies build in `step`, `draw` replays the display list | code |
| Round the root once | applied | one `Math.round` root per figure | code |
| No allocation per tick | partly | the bodies hoist their arrays, but they call the legacy pose code (`poseFor`, `computePose`), which builds small objects every tick; kept on purpose so the two renderers can't drift | code |
| Styles with all six fields | applied | every style through `st()` | `common.js` |
| Deterministic | applied | the same track twice draws identical rects | `check-pcbody.mjs` |

## Emissive accents and light (§11)

| rule | status | number | how measured |
|---|---|---|---|
| One accent and it is a real light | applied | Kit's blade edge: unlit fx line over an emis-40 rect + a `spark` light, radius 96 art px | `kit.js` |
| The light follows through `createLightFollower` | partly | rise 0.12 / fall 0.05 per tick (skill: 0.03 / 0.02); a slash lasts 0.2 s, so 0.03 would never reach full | code |
| Gang tell is a real light | applied in the harness, off in game | in game `enemyLights` already adds the tell and muzzle lights, so the bodies add none (nothing lit twice) | `createEnemyBodies({ lights: false })` |
| Palette holds the lit tones | applied | compact: Kit 18 colours, each gang kind 6, for a 2-lamp room; full harness palette 255 of 256 | `actorKeyRamps`, `actorLitRamps` |

## Timing (§12)

| rule | status | number | how measured |
|---|---|---|---|
| Turn ~7 ticks, urgent actions snap | partly | 3 ticks (rate 0.34). Tried the skill's 0.22: the wall-turn pop went 9 → 7 px but the visual turn lagged a 0.04 s game turn | `bands-kit.mjs` |
| Blink 6 ticks every 180-360 from a hash | applied | `hash01(tick + 77)` | code |
| Slash trail visible ~6 ticks | applied | the legacy crescent, scaled ×3 | code |
| Afterimages | applied | the game's own ghost snapshots, silhouette copied once per ghost, 3 held alpha steps | code |

## No-pop bands (§13), art px per tick, within a state

Kit, `node tools/pc-actors/bands-kit.mjs`; today's sprite, `node tools/pc-actors/bands-legacy.mjs` (same track, same
measure). Snap states (slash, lunge, roll) are reported, not judged.

| state | width step (≤ 4) | height step (≤ 3) | eye (≤ 4) | still (≤ 20) | planted slide (0) | today's sprite width / height step |
|---|---|---|---|---|---|---|
| idle | 3 | 1 | 1 | 5 | 0 | 0 / 0 |
| run | 12 | 4 | 8 | 0 | 0 | 12 / 4 |
| air | 3 | 2 | 1 | 4 | 0 | 2 / 2 |
| wall | 11 | 3 | 4 | 4 | 0 | 0 / 0 |

- Run: the same 12 / 4 as today's sprite. The run cycle turns 0.72 rad a tick (a full stride in about 9 ticks), so a
  foot moves about 4 world px = 12 art px a tick. In band would mean a slower-looking run; not changed.
- Wall: the turn away from the wall through a narrowed view (the sprite flips in one tick, which keeps its box width
  but is the "mirror flip" the skill warns about).
- Gang (`bands-gang.mjs`): walk 2-4 / 1 for every kind; run 5-10 / 2-4 (the planted foot moves back at run speed:
  7.5 art px a tick); the notice hop 5-7 / 3; wind-ups dH 5-9 (the raise has to finish within 60 % of the wind-up so
  the warning reads).
- Tried and reverted for Kit: a joint rate limiter (broke bone lengths, standing height fell to 34 px) and
  inertialization of pose switches (idle heights 54-84, planted slide 14). Kept: held spring steps capped at 3 px
  (idle width pop 6 → 3).

## Laws of motion (motion.md §8)

| law | status | number |
|---|---|---|
| Whole px | applied | one rounded root; held values are whole px |
| Held steps 6-12 Hz | applied | the pose clock and every spring held at 12 Hz |
| No pop | partly | see §13 above |
| Deterministic | applied | `check-pcbody.mjs` (identical rects); `record.mjs --twice` on 3 s of Kit: the run hit the cloud's 30 min limit, so 51 of 90 frames were compared by hand: 51 of 51 pixel-identical |
| Nothing allocated per frame | partly | see §7 |

## In game, on a real GPU (Justin's MacBook Pro, M6, through the wiring thread's render daemon)

- `?play&floor=1&zone=1-1&px=1&pcbody=1`: the bridge drew Kit and the gang natively (`window.__pxNative` non-empty),
  0 page errors. Kit keeps his yellow coat under 1-1's own lights.
- Frame meter (`&fps`, headless Chrome at vsync): with the native bodies 16.7 ms mean, p95 16.8, worst 16.8, 0 of 236
  frames over 18 ms; the same room with today's actors 16.7 / 16.7 / 16.8, 0 of 236. No measurable cost at 60 fps.
- The bodies' own CPU per tick on the Pro: 1.04 ms for Kit + the 15 enemies of floor 1 (600 ticks timed in the page).
- In Node (slower than Chrome's JIT on the M6): Kit 1.4-1.6 ms with afterimages, thug 1.37, gunman 1.30,
  shotgunner 1.98, parry 1.54, brute 2.94 (`bands-*.mjs`).
- Not measured: the Air (it is the slower Mac; the wiring thread's Air run had 11.3 ms mean for the room alone).
- Cloud software WebGL could not render the game with the bodies within 5 minutes (`ingame-smoke.mjs`), so the
  in-game check has to run on a Mac.
