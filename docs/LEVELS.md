# Level design: slow time is the puzzle (Dec 4)

Justin, Dec 4: "the fantasy of the game is one where you can slow down time where others can't. so design levels where
you are forced to think during the slowed down time to actually make sure of something and then continue." Brawls are
fine sometimes, just not everywhere. This file is the rule set for every section in stages 1 to 4 and any new one.

## The rules

1. **Every section has at least one beat that slow time solves.** That means two threats inside one slash cooldown
   (0.32 s of real time), or one window too short to act on at normal speed (a 0.08 s gap is 0.4 s in slow
   time). Prove the strong ones with a bot pair in `tools/e2e-solve.mjs`: in slow time the bot solves it, and at normal
   speed the same bot dies.
2. **Pockets, not crowds.** Men sit in pockets of 2 or 3 (`pockets` on the zone, `pocket` on the man). A man only
   routes to goals inside his own pocket or a pocket it links to (`link`), so one alarm stays local. A pocket marked
   `brawl` (or a man with no pocket) is free to roam. Each stage keeps one big open fight at its finale.
3. **Backs are blind.** A man senses Kit 40 px behind him, or 24 px if Kit is Ctrl-walking (a brute senses 24 either
   way). Slash range is 30, so a careful approach gets the backstab.
4. **Use the world, not just the blade.** Kit can make these happen:
   - No crossfire (Justin, Dec 4): an enemy shot passes through other men and only kills Kit. Several gunmen in a row
     therefore all fire at once. That is a slow-time beat, like the 4-2 vault.
   - A shot Kit sends back, or an item he throws, does what a slash does to a prop: breaks a turret, drops a sign,
     flings a door open.
   - Every turret, armored ones too, breaks to a slash or a deflected shot.
   - Props: `shutter` (an alarm rolls it down; it crushes anyone under it; it reopens once the men on Kit's side of it
     are dead), shutter doors, corridors and hanging signs. Only the small blue arcs hurt Kit: no levers, electric
     walls, cables, puddles or red beams (Justin, Dec 4).
5. **Nothing can lock Kit in.** Every exit opens once the section's men are down. Ask "what if the player spends the knife on the wrong man?"
6. **Measure, don't guess.** `node tools/crowd-meter.mjs` reports, per section:
   - how many openers end with 3 or more men engaging Kit at once (target: few, and only in the brawls)
   - how many men can be approached unseen from behind

   `node tools/e2e-ai.mjs` checks three things: no man kills himself, no man falls off a ledge, and gunmen reach a
   clear shot.

## Numbers (stages 1 to 4)

| | before (integ 3cfd56d) | after |
|---|---|---|
| openers ending with 3+ engaging | 30 / 153 | 18 / 138 (12 with crossfire, which Justin cut) |
| men approachable unseen from behind (26 px, Ctrl-walk) | 2 / 155 | 49 / 140 |
| men | 155 | 140 |

## What didn't work (keep it out)

- Crossfire (enemy shots killing other men) was tried on Dec 4 and cut by Justin. With it, a row of gunmen shot each
  other dead at normal speed, and men killed each other in pile-ups (about 7 per section in e2e-ai).
- S8's first layout put the two lasers' sight ranges where they never overlapped. Check any "both at once" beat with
  a bot before calling it a puzzle.
