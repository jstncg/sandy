// Floor 3, Skyline: Justin's own layout (Dec 4), rebuilt from his three drawings at real scale: each section is one
// room 2 to 3 screens wide (k4, k5, k6; plans in K_PLANS, src/game/rooms/district-k.js) and the camera follows Kit.
// Back outside on the roofs. Every climb is a plain jump of 4 tiles or less (Kit jumps 6); tools/check-reach.mjs
// --nowall proves it. Every gap between roofs is a fall to death, and section 2 has electric pits.
// New this stage: shotgunners (roll through the spread) and brutes (no front opening: get behind him).
// The old eight zones over k1/k3 are in git history (before Dec 4).
const T = (x, y, face, patrol = null) => ({ kind: 'thug', x, y, face, patrol, turnEvery: patrol ? 0 : undefined });
const G = (x, y, face, turnEvery = 0) => ({ kind: 'gunman', x, y, face, patrol: null, turnEvery });
const SG = (x, y, face, turnEvery = 0) => ({ kind: 'shotgunner', x, y, face, patrol: null, turnEvery });
const BR = (x, y, face) => ({ kind: 'brute', x, y, face, patrol: null, turnEvery: 0 });
const laser = (id, x, y, face) => ({ kind: 'turret', id, x, y, face, mount: 'wall', mustKill: true, patrol: null, turnEvery: 0 });

export const FLOOR = {
  id: 3, name: 'SKYLINE', sub: 'OVER THE ROOFS',
  zones: [
    // 3-1 (his drawing 1, room k4): out of the block onto its roof, over the gap to roof 1 (two men, a gunman on the
    // water tank), down a step to roof 2 (a man, a shotgunner at the tower's foot) under the billboard (two men on
    // it), up the tower's fire escape, then down to the street: a brute with his back to Kit, a man either side.
    // Out under the overhang.
    {
      id: '3-1', room: 'k4',
      box: { x0: 0, y0: 0, x1: 1200, y1: 368 },
      entry: { x: 28, y: 144 },
      gate: { tx: 149, ty: 34, tw: 1, th: 6 },
      next: { x0: 1192, y0: 272, x1: 1208, y1: 320 },
      enemies: [
        T(200, 192, 1, [184, 256]), G(292, 160, 1, 4), T(404, 192, -1, [344, 480]),
        T(596, 160, 1, [540, 650]), T(700, 160, -1, [664, 724]),
        T(560, 216, -1, [512, 620]), SG(764, 216, -1, 3.5),
        T(984, 320, 1, [944, 1050]), BR(1100, 320, 1), T(1170, 320, -1),
      ],
      items: [], props: [],
    },
    // 3-2 (his drawing 2, room k5): up onto the substation roof, two electric pits to jump, men on the machine rooms
    // (a shotgunner on the first, a brute on the second) and on the gantries over the pits (a gunman on the second),
    // then up machine room 1 -> gantry 1 -> the high left deck -> the sign bracket -> the elevated line, and along it
    // past two more to the station portal on the right.
    {
      id: '3-2', room: 'k5',
      box: { x0: 0, y0: 0, x1: 1280, y1: 384 },
      entry: { x: 28, y: 352 },
      gate: { tx: 159, ty: 14, tw: 1, th: 6 },
      next: { x0: 1272, y0: 112, x1: 1288, y1: 160 },
      enemies: [
        T(200, 320, 1, [150, 330]),
        T(410, 256, 1), SG(516, 288, -1, 4), T(560, 288, 1),
        T(680, 320, 1, [600, 770]), G(852, 256, -1, 3),
        BR(950, 288, 1), T(994, 288, -1), T(1150, 320, -1, [1060, 1200]),
        T(760, 160, 1, [700, 880]), SG(1120, 160, -1),
      ],
      items: [], props: [],
    },
    // 3-3 (his drawing 3, room k6), the stage finale: from the low step over the chimney stacks and the hanging
    // gantries (a brute waits on the second stack) to the right ledge (a gunman), up the right building's fire escape
    // (a shotgunner on its roof), then back left over the big sign box (a brute and a gunman, a laser on its left end)
    // and the floating platform to the skybridge (two men, a laser on its right end), out the door top left.
    {
      id: '3-3', room: 'k6',
      box: { x0: 0, y0: 0, x1: 1040, y1: 480 },
      entry: { x: 100, y: 416 },
      gate: { tx: 0, ty: 20, tw: 1, th: 6 },
      next: { x0: -8, y0: 160, x1: 8, y1: 208 },
      enemies: [
        T(244, 384, -1), T(292, 384, 1), SG(408, 352, 1, 3),
        BR(536, 368, -1), T(576, 368, 1), T(690, 336, -1, [648, 720]),
        G(860, 304, -1, 4), SG(1004, 208, -1),
        BR(700, 240, 1), G(808, 240, 1, 3), laser('laser-3-3b', 572, 252, -1),
        T(220, 208, 1, [120, 330]), SG(84, 208, 1), laser('laser-3-3a', 388, 220, 1),
      ],
      items: [], props: [],
    },
  ],
};
