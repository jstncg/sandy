// Floor 4, Triad Tower: Justin's own layout (Dec 4), from his three drawings, each section one room 2-2.5 screens
// wide (t5, t6, t7; geometry in src/game/rooms/t-geo.js). Every enemy kind, parry thugs included: the last stage
// before the Collector is the hardest. Plain climbs are 4 tiles or less; 4-1 is climbed with wall hops (his call:
// "climb up 3 flights with wall hop"), so it carries wallHop: true. tools/check-reach.mjs proves both.
// The old eight zones over t1-t3 are in git history (before Dec 4).
const T = (x, y, face, patrol = null, turnEvery = 0) => ({ kind: 'thug', x, y, face, patrol, turnEvery });
const E = (kind, x, y, face, patrol = null, turnEvery = 0) => ({ kind, x, y, face, patrol, turnEvery });
const door = (tx, ty, th, face = -1) => ({ kind: 'door', tx, ty, th, face });
const corridor = (id, x, y, to) => ({ kind: 'corridor', id, x, y, to });

export const FLOOR = {
  id: 4, name: 'TRIAD TOWER', sub: 'EVERYTHING AT ONCE',
  zones: [
    // 4-1 (his drawing 1, room t5): in from the street on the right. Two men out front (a shotgunner watching the
    // arcade), the shutter under the neighbour with a brute right behind it (slash it into him), a parry thug at the
    // foot of the light-well. Wall-hop up three flights: a thug on setback B, a gunman on setback A covering the well.
    // Over the gantry (a thug) with a gunman up on the neighbour's roof, then the flat annex roof: a thug, a brute,
    // the live arcs to roll under, a shotgunner and a thug at the service door. Every man down, then in the door.
    {
      id: '4-1', room: 't5', wallHop: true,
      box: { x0: 0, y0: 0, x1: 1200, y1: 512 },
      entry: { x: 1160, y: 464 },
      gate: { tx: 3, ty: 14, tw: 1, th: 4 },
      next: { x0: 0, y0: 112, x1: 16, y1: 144 },
      enemies: [
        T(1040, 464, -1, [1000, 1084]),
        E('shotgunner', 912, 464, -1, null, 0),
        // S13 (Dec 4 slow-time pass): the brute walks a beat behind the shutter; slash it open while he is close to it
        // (the flying panel is the one thing his guard can't stop). S14: security beams on the wall-hop climb blink off
        // for 0.08 s (0.4 s in slow time).
        { ...E('brute', 740, 464, -1), patrol: [688, 772], turnEvery: 0 }, T(716, 464, -1, [704, 760]),
        E('parry', 652, 464, 1),
        T(540, 352, 1, [520, 568]),
        E('gunman', 476, 240, 1, null, 3),
        T(600, 144, -1, [560, 660]),
        E('gunman', 780, 112, -1, null, 3),
        E('brute', 300, 144, 1),
        E('shotgunner', 152, 144, 1), T(72, 144, 1, [48, 120]),
      ],
      items: [],
      props: [door(98, 54, 4, -1),
        { kind: 'beam', x0: 500, y0: 252, x1: 500, y1: 348, on: 0.95, off: 0.08 },
        { kind: 'beam', x0: 436, y0: 150, x1: 436, y1: 236, on: 0.95, off: 0.08, phase: 0.5 }],
      prompt: 'JUMP OFF THE WALLS TO CLIMB',
    },
    // 4-2 (his drawing 2, room t6): the building. Down the back stairs (a thug on them) into the basement: a shotgunner,
    // the shutter with a brute behind it, a thug, a parry thug, a thug by the stairwell. Up the stairwell to storey 1
    // (a gunman, a thug, the shutter with a thug behind it, a brute, a thug), up through the hall floor: two thugs, the
    // mezzanine gunman (step up on the safes), a thug, the live arcs to roll, a shotgunner and a thug. Drop into the
    // atrium, climb its stair and the fire stairs to the top floor (a gunman, a thug), out the fire door top right.
    // Corridors link the storeys: alerted men come up or down to Kit's floor through them.
    {
      id: '4-2', room: 't6',
      box: { x0: 0, y0: 0, x1: 1280, y1: 512 },
      entry: { x: 24, y: 352 },
      gate: { tx: 158, ty: 6, tw: 1, th: 6 },
      next: { x0: 1272, y0: 48, x1: 1288, y1: 96 },
      enemies: [
        T(152, 416, -1),
        E('shotgunner', 520, 480, 1),
        E('brute', 672, 480, -1), T(800, 480, 1, [760, 880]), E('parry', 1000, 480, -1),
        // S15, the vault (Dec 4 slow-time pass): three gunmen in a row at the top of the stairwell, facing it, notice
        // together. Shots pass through other men (no crossfire), so all three fire at once and the bullets land inside one
        // slash cooldown: only slow time sends each home (e2e-solve proves both ways).
        { ...E('gunman', 960, 352, 1, null, 0), group: 'vault' }, { ...E('gunman', 1040, 352, 1, null, 0), group: 'vault' }, { ...E('gunman', 1110, 352, 1, null, 0), group: 'vault' },
        E('brute', 520, 352, 1), T(400, 352, 1, null, 4),
        T(136, 224, 1), T(224, 224, -1, [176, 232]), E('gunman', 184, 160, 1, null, 3),
        E('shotgunner', 640, 224, -1),
        E('gunman', 700, 96, -1, null, 3), T(1000, 96, 1, [940, 1080]),
      ],
      items: [],
      props: [
        door(80, 55, 5, 1), door(84, 39, 5, 1),
        corridor('S3', 600, 352, 'H1'), corridor('H1', 704, 224, 'S3'), // Dec 4: six corridors became two, so one alarm can't empty the building
      ],
      prompt: 'ROLL THROUGH THE LIVE WIRES',
    },
    // 4-3 (his drawing 3, room t7), the stage finale: on the den block's roof (a thug, the live arcs to roll under, a
    // gunman, a thug). Into the den from the scaffold (a shotgunner, a brute and a parry thug waiting inside), the
    // scaffold's boards (a parry thug up top, a shotgunner mid), the street (a thug), up to the sign tower (a gunman),
    // over the electric pit to the last block (a brute with his back turned, a shotgunner), its steps (a gunman, then a
    // brute), out top right. Dec 4 polish: three thugs became harder men so the finale outranks 4-2 (difficulty.mjs).
    {
      id: '4-3', room: 't7',
      box: { x0: 0, y0: 0, x1: 1360, y1: 448 },
      entry: { x: 16, y: 160 },
      gate: { tx: 168, ty: 5, tw: 1, th: 6 },
      next: { x0: 1352, y0: 40, x1: 1368, y1: 88 },
      enemies: [
        T(120, 160, 1, null, 3), E('gunman', 264, 160, 1, null, 3),
        // S16 (Dec 4 slow-time pass): Kit comes in from the scaffold; the brute faces him with the shotgunner behind and
        // the parry thug in front. Enemy shots pass through other men (Justin, Dec 4: no crossfire),
        // so read the shotgunner's pump past the brute's shoulder and roll it.
        E('shotgunner', 90, 288, 1), E('brute', 180, 288, 1), E('parry', 280, 288, 1),
        E('parry', 600, 192, -1), T(680, 416, -1, [600, 728]),
        E('gunman', 784, 160, -1, null, 3),
        E('brute', 960, 152, 1), E('shotgunner', 1080, 152, -1),
        E('gunman', 1216, 120, -1, null, 3), E('brute', 1320, 88, -1),
      ],
      items: [],
      props: [],
    },
  ],
};
