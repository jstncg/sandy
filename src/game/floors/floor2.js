// Floor 2, The Stacks: Justin's own layout (Dec 4), built from his three drawings (rooms s5, s6, s7, one screen each).
// Every climb is a plain jump (4 or 5 tiles up at most, Kit jumps 6); tools/check-reach.mjs --nowall proves it.
// New this stage: shutter doors (slash one open with a man behind it and the flying panel kills him), corridors in the
// back wall that alerted men use to change storeys and come out fighting, and a switch that kills an electric wall.
// The old seven zones over s1/s2 are in git history (before Dec 4).
const T = (x, y, face, patrol = null) => ({ kind: 'thug', x, y, face, patrol, turnEvery: patrol ? 0 : undefined });
const door = (tx, ty, th, face = -1) => ({ kind: 'door', tx, ty, th, face });
const corridor = (id, x, y, to) => ({ kind: 'corridor', id, x, y, to });

export const FLOOR = {
  id: 2, name: 'THE STACKS', sub: 'BREAK IN, GET OUT',
  zones: [
    // 2-1 (his drawing 1, room s5): a building. Lower corridor in from the left, stairs up the diagonal well to the upper
    // storey. A shutter door on each storey; corridors (dark doorways) link the storeys: lower 29 <-> upper 37,
    // lower 50 <-> upper 54. Men pace until they notice Kit; then they come up or down through the corridors to him.
    // Every man down, then out of the upper storey on the right.
    {
      id: '2-1', room: 's5',
      box: { x0: 0, y0: 0, x1: 480, y1: 272 },
      entry: { x: 16, y: 232 },
      gate: { tx: 59, ty: 6, tw: 1, th: 6 },
      next: { x0: 472, y0: 48, x1: 488, y1: 96 },
      enemies: [
        T(256, 232, 1, [244, 280]), T(324, 232, -1, [304, 372]), T(340, 232, 1, [316, 392]), T(440, 232, -1, [416, 468]),
        T(276, 96, 1, [256, 300]), T(396, 96, -1, [336, 424]), T(408, 96, 1, [376, 460]),
      ],
      items: [],
      props: [
        door(36, 23, 6), door(39, 6, 6),
        corridor('L1', 236, 232, 'U1'), corridor('L2', 404, 232, 'U2'), corridor('U1', 300, 96, 'L1'), corridor('U2', 436, 96, 'L2'),
      ],
      prompt: 'SLASH A DOOR OPEN ON A MAN BEHIND IT',
    },
    // 2-2 (his drawing 2, room s6): up onto the long platform (four men, a door through the wall on top) or along the
    // floor under it (four men, live arcs to roll through, a door). The switch on the high box kills the electric wall
    // in front of the exit: up 4 from the platform's end, or floor -> pillar -> box. The pit has two more men on a
    // platform. Only the switch holds the exit (Justin: "the orange is a switch that users need to hit").
    {
      id: '2-2', room: 's6', free: true,
      box: { x0: 0, y0: 0, x1: 480, y1: 272 },
      entry: { x: 16, y: 176 },
      next: { x0: 472, y0: 176, x1: 488, y1: 208 },
      enemies: [
        T(128, 160, 1, [100, 168]), T(157, 160, -1, [104, 170]), T(196, 160, 1, [192, 262]), T(246, 160, -1, [192, 262]),
        T(102, 208, 1, [60, 166]), T(142, 208, -1, [60, 166]), T(206, 208, 1, [192, 226]), T(258, 208, -1, [246, 300]),
        T(364, 224, 1), T(396, 224, -1),
      ],
      items: [],
      props: [door(22, 17, 3), door(29, 22, 4), { kind: 'breaker', x: 356, y: 122, links: ['fence'] }],
      prompt: 'SLASH THE SWITCH TO KILL THE POWER',
    },
    // 2-3 (his drawing 3, room s7), the stage finale: in under the slab, up the right side (three small platforms, a
    // laser on the slab's end), along the slab, up the floating platform and the pillar to the high left platform (a
    // laser on the left wall), then a running jump onto the long top platform and out the top right. Every man and
    // both lasers down first.
    {
      id: '2-3', room: 's7',
      box: { x0: 0, y0: 0, x1: 480, y1: 272 },
      entry: { x: 16, y: 248 },
      gate: { tx: 59, ty: 6, tw: 1, th: 8 },
      next: { x0: 472, y0: 48, x1: 488, y1: 112 },
      enemies: [
        T(340, 248, 1, [300, 364]), T(444, 248, -1, [396, 470]), T(384, 224, -1), T(440, 208, -1),
        { kind: 'turret', id: 'laser-2-3b', x: 368, y: 200, face: 1, mount: 'wall', mustKill: true, patrol: null, turnEvery: 0 },
        T(96, 192, 1, [80, 112]), T(196, 192, -1, [168, 232]), T(256, 192, 1, [236, 290]), T(320, 192, -1, [296, 356]),
        T(140, 152, -1),
        { kind: 'turret', id: 'laser-2-3a', x: 48, y: 124, face: 1, mount: 'wall', mustKill: true, patrol: null, turnEvery: 0 },
        T(260, 112, -1, [200, 320]),
      ],
      items: [], props: [],
    },
  ],
};
