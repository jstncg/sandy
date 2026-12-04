// Floor 1, Gom Market: Justin's own layout (Dec 4), built from his drawings one section at a time, then rebuilt wide
// (Dec 4 second pass: each section is one room 2 to 2.5 screens wide, the camera follows Kit). His beat order and set
// pieces stay; more thugs, placed with intent. Every climb is a plain jump of 4 tiles or less (Kit jumps 6), no slash
// needed; tools/check-reach.mjs --nowall proves it. Section 3's shaft out is a wall-hop climb (wallHop: true).
// Layouts and notes: docs/blockouts/m4.txt, m5.txt, m6.txt. Art: buildM4/5/6 in src/game/rooms/district-m.js.
const T = (x, y, face, patrol = null) => ({ kind: 'thug', x, y, face, patrol, turnEvery: 0 });
const TP = (x, y, face, a, b) => T(x, y, face, [a, b]); // a thug walking a beat

export const FLOOR = {
  id: 1, name: 'GOM MARKET', sub: 'LEARN THE BLADE',
  zones: [
    // 1-1 (his drawing 1, room m4, 150x45): the market street. Two stall-canopy thugs and one on the street, the
    // gate tower with live arcs under its jammed shutter (roll through), then the climb: pallets, scaffold, the car
    // park deck (a thug on it, one under it), back left onto the gate tower walkway (two thugs), the billboard catwalk,
    // the car park roof (a thug by the stair hut) and out its door.
    {
      id: '1-1', room: 'm4',
      box: { x0: 0, y0: 0, x1: 1200, y1: 360 },
      entry: { x: 28, y: 328 },
      gate: { tx: 149, ty: 14, tw: 1, th: 3 },
      next: { x0: 1192, y0: 104, x1: 1208, y1: 136 },
      enemies: [
        T(172, 304, -1), T(364, 304, 1), TP(270, 328, -1, 216, 312),
        TP(1000, 328, -1, 920, 1120),
        TP(1040, 232, -1, 940, 1180),
        T(712, 200, 1), TP(800, 200, -1, 760, 850),
        T(1100, 136, -1),
      ],
      items: [], props: [],
      prompt: 'A D MOVE  W JUMP  CLICK SLASH  S ROLL',
    },
    // 1-2 (his drawing 2, room m5, 150x40): two ways on. Over the top: the billboard walkway's two thugs, up onto the
    // market tower roof (thug). Or the street and the arcade passage through the tower (a thug inside). The wall laser
    // on the tower's east face must be cut down too (Justin: "u need to kill everyone and everything to exit"): a
    // jump-slash from the street, or drop past it off the roof. The tenement fire escape climbs back up. Then the
    // truck's thug, the street thug, the right block's fire escape and roof (thug), and out east over the roof.
    {
      id: '1-2', room: 'm5',
      box: { x0: 0, y0: 0, x1: 1200, y1: 320 },
      entry: { x: 28, y: 128 },
      gate: { tx: 149, ty: 0, tw: 1, th: 23 },
      next: { x0: 1192, y0: 8, x1: 1208, y1: 184 },
      enemies: [
        T(292, 160, -1), TP(348, 160, 1, 300, 364),
        TP(560, 128, -1, 456, 630),
        TP(560, 272, 1, 470, 630),
        { kind: 'turret', id: 'laser-1-2', x: 648, y: 196, face: 1, mount: 'wall', mustKill: true, patrol: null, turnEvery: 0 },
        T(776, 248, -1), TP(850, 272, -1, 816, 880),
        TP(1080, 184, -1, 940, 1180),
      ],
      items: [], props: [],
    },
    // 1-3 (his drawing 3, room m6, 132x48), the stage finale: walk down the canal bank into the canal. Two transformer
    // cages stand on columns of live arcs (roll through them on the floor); the pump house is the step up to both roofs.
    // A wall laser on the hanging wall watches the east half. Every thug down, then walk under the hanging wall and
    // wall-jump side to side up the shaft and out the top.
    {
      id: '1-3', room: 'm6', wallHop: true,
      box: { x0: 0, y0: 0, x1: 1056, y1: 384 },
      entry: { x: 28, y: 240 },
      gate: { tx: 122, ty: 4, tw: 6, th: 1 },
      next: { x0: 968, y0: -24, x1: 1032, y1: 12 },
      enemies: [
        TP(260, 352, -1, 200, 330),
        T(396, 288, -1), T(532, 320, -1), T(608, 352, 1), T(668, 288, -1),
        TP(820, 352, -1, 740, 890),
        { kind: 'turret', id: 'laser-1-3', x: 896, y: 300, face: -1, mount: 'wall', mustKill: true, patrol: null, turnEvery: 0 },
        T(1000, 352, -1),
      ],
      items: [], props: [],
      prompt: 'JUMP OFF THE WALLS TO CLIMB OUT',
    },
  ],
};
