// Floor 1, Gom Market: Justin's own layout (Dec 4), built from his drawings one section at a time. Every climb is a
// plain jump (steps of 4 tiles or less, Kit jumps 6), no slash needed; tools/check-reach.mjs --nowall proves it.
// The old seven zones over m1/m2 are in git history (before Dec 4).
const T = (x, y, face, patrol = null) => ({ kind: 'thug', x, y, face, patrol, turnEvery: 0 });

export const FLOOR = {
  id: 1, name: 'GOM MARKET', sub: 'LEARN THE BLADE',
  zones: [
    // 1-1 (his drawing 1, room m4, one screen): two thugs on low ledges, roll under the live arcs below the hanging
    // pillar, climb the steps on the right, the long platform's two thugs and the ledge thug, then the doorway top right.
    {
      id: '1-1', room: 'm4',
      box: { x0: 0, y0: 0, x1: 480, y1: 272 },
      entry: { x: 12, y: 240 },
      gate: { tx: 58, ty: 11, tw: 1, th: 3 },
      next: { x0: 470, y0: 88, x1: 488, y1: 112 },
      enemies: [T(100, 216, 1), T(160, 216, -1), T(292, 144, 1), T(332, 144, -1), T(452, 176, -1)],
      items: [], props: [],
      prompt: 'A D MOVE  W JUMP  CLICK SLASH  S ROLL',
    },
    // 1-2 (his drawing 2, room m5, one screen): two ways on. Over the top: the floating platform's two thugs, up onto the
    // tower roof (thug). Or drop to the street and take the tunnel through the tower. A wall laser on the tower's right
    // face must be cut down too (Justin: "u need to kill everyone and everything to exit"): drop past it off the roof,
    // or wall-slide the tower. Then the low platform's thug and the right building's thug, and out past the roof.
    {
      id: '1-2', room: 'm5',
      box: { x0: 0, y0: 0, x1: 480, y1: 272 },
      entry: { x: 20, y: 96 },
      gate: { tx: 59, ty: 1, tw: 1, th: 20 },
      next: { x0: 472, y0: 8, x1: 488, y1: 168 },
      enemies: [
        T(120, 128, 1), T(148, 128, -1), T(244, 96, -1),
        { kind: 'turret', id: 'laser-1-2', x: 288, y: 148, face: 1, mount: 'wall', mustKill: true, patrol: null, turnEvery: 0 },
        T(350, 200, -1), T(436, 168, -1),
      ],
      items: [], props: [],
    },
    // 1-3 (his drawing 3, room m6, one screen), the stage finale: drop off the high ledge into the valley. Two platforms
    // stand on columns of live arcs (roll through them on the floor); the middle platform is the step up to both. Every
    // thug down, then walk under the hanging wall and wall-jump side to side up the shaft and out the top.
    {
      id: '1-3', room: 'm6',
      box: { x0: 0, y0: 0, x1: 480, y1: 272 },
      entry: { x: 16, y: 152 },
      gate: { tx: 53, ty: 2, tw: 5, th: 1 },
      next: { x0: 424, y0: -24, x1: 464, y1: 12 },
      enemies: [T(116, 240, 1), T(176, 184, -1), T(244, 208, 1), T(248, 240, -1), T(308, 176, -1), T(440, 240, -1)],
      items: [], props: [],
      prompt: 'JUMP OFF THE WALLS TO CLIMB OUT',
    },
  ],
};
