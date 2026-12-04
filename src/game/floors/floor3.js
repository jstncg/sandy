// Floor 3, Skyline: Justin's own layout (Dec 4), built from his three drawings (rooms k4, k5, k6, one screen each).
// Out of the building and back onto the roofs. Every climb is a plain jump (5 tiles up at most, Kit jumps 6);
// tools/check-reach.mjs --nowall proves it. Every gap between roofs is a fall to death.
// The old eight zones over k1/k3 are in git history (before Dec 4).
const T = (x, y, face, patrol = null) => ({ kind: 'thug', x, y, face, patrol, turnEvery: patrol ? 0 : undefined });
const laser = (id, x, y, face) => ({ kind: 'turret', id, x, y, face, mount: 'wall', mustKill: true, patrol: null, turnEvery: 0 });

export const FLOOR = {
  id: 3, name: 'SKYLINE', sub: 'OVER THE ROOFS',
  zones: [
    // 3-1 (his drawing 1, room k4): out of the building onto its roof, over the gap to roof 1 (one man), down a step to
    // roof 2 (two men), up to the floating platform (two men) and the tower, then down to the street (two men) and out
    // under the overhang.
    {
      id: '3-1', room: 'k4',
      box: { x0: 0, y0: 0, x1: 480, y1: 272 },
      entry: { x: 12, y: 120 },
      gate: { tx: 59, ty: 26, tw: 1, th: 4 },
      next: { x0: 472, y0: 208, x1: 488, y1: 240 },
      enemies: [
        T(188, 168, -1, [140, 204]), T(252, 176, 1, [216, 300]), T(292, 176, -1, [240, 314]),
        T(252, 128, 1), T(268, 128, -1), T(420, 240, 1, [392, 440]), T(448, 240, -1, [420, 468]),
      ],
      items: [], props: [],
    },
    // 3-2 (his drawing 2, room k5): up onto the ground, two electric pits to jump, men on the blocks and on the
    // platforms over the pits, then up block 1 -> platform 1 -> the high left platform -> the long top platform.
    {
      id: '3-2', room: 'k5',
      box: { x0: 0, y0: 0, x1: 480, y1: 272 },
      entry: { x: 12, y: 248 },
      gate: { tx: 59, ty: 3, tw: 1, th: 5 },
      next: { x0: 472, y0: 24, x1: 488, y1: 64 },
      enemies: [
        T(120, 208, 1, [80, 168]), T(268, 184, 1), T(282, 184, -1), T(414, 176, 1), T(428, 176, -1), T(460, 208, -1, [452, 470]),
        T(204, 144, -1), T(364, 144, 1), T(280, 64, -1, [216, 360]),
      ],
      items: [], props: [],
    },
    // 3-3 (his drawing 3, room k6), the stage finale: from the low step up across the pillars and platforms to the
    // right ledge, back left over the box (two men, a laser on its left end) and the floating platform to the top left
    // platform (one man, a laser on its right end), and out the top left. Every gap is a fall to death.
    {
      id: '3-3', room: 'k6',
      box: { x0: 0, y0: 0, x1: 480, y1: 272 },
      entry: { x: 16, y: 216 },
      gate: { tx: 0, ty: 8, tw: 1, th: 4 },
      next: { x0: -8, y0: 64, x1: 8, y1: 96 },
      enemies: [
        T(140, 184, 1), T(156, 184, -1), T(300, 176, 1), T(316, 176, -1), T(466, 128, -1),
        T(332, 96, 1, [296, 400]), T(360, 96, -1, [300, 404]), laser('laser-3-3b', 288, 100, -1),
        T(108, 96, -1, [24, 132]), laser('laser-3-3a', 144, 100, 1),
      ],
      items: [], props: [],
    },
  ],
};
