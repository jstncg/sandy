// Floor 3, Skyline: Justin's own layout (Dec 4), rebuilt from his three drawings at real scale: each section is one
// room 2 to 3 screens wide (k4, k5, k6; plans in K_PLANS, src/game/rooms/district-k.js) and the camera follows Kit.
// Round 2 (Dec 4, his notes): spread out evenly, live arcs (roll only) under the water tank, the billboard, the
// elevated line and the sign deck, and every man stands on a real deck, never on a sign.
// Back outside on the roofs. Every climb is a plain jump of 4 tiles or less (Kit jumps 6); tools/check-reach.mjs
// --nowall proves it. Every gap between roofs is a fall to death, and section 2 has electric pits.
// New this stage: shotgunners (roll through the spread) and brutes (no front opening: get behind him).
// Polish (Dec 4): thugs swapped for shotgunners and brutes so stage 3 is harder than stage 2 (tools/difficulty.mjs).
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
      box: { x0: 0, y0: 0, x1: 1312, y1: 368 },
      entry: { x: 28, y: 144 },
      gate: { tx: 163, ty: 34, tw: 1, th: 6 },
      next: { x0: 1304, y0: 272, x1: 1320, y1: 320 },
      enemies: [
        T(200, 192, 1, [184, 264]), G(308, 160, 1, 4), SG(440, 192, -1, 3.5),
        T(620, 160, 1, [580, 680]), BR(744, 160, 1),
        T(590, 216, -1, [540, 656]), SG(800, 216, -1, 3.5),
        // The street brute has his back to Kit (a quiet backstab), the shotgunner past him watching the street.
        T(1030, 320, 1, [1000, 1100]), BR(1180, 320, 1), SG(1270, 320, -1, 3),
      ],
      items: [], props: [],
    },
    // 3-2 (his drawing 2, room k5): up onto the substation roof, two electric pits to jump, men on the machine rooms
    // (a shotgunner on the first, a brute on the second) and on the gantries over the pits (a gunman on the second),
    // then up machine room 1 -> gantry 1 -> the high left deck -> the sign bracket -> the elevated line, and along it
    // past two more to the station portal on the right.
    {
      id: '3-2', room: 'k5',
      box: { x0: 0, y0: 0, x1: 1376, y1: 384 },
      entry: { x: 28, y: 352 },
      gate: { tx: 171, ty: 14, tw: 1, th: 6 },
      next: { x0: 1368, y0: 112, x1: 1384, y1: 160 },
      enemies: [
        T(220, 320, 1, [150, 340]),
        T(440, 256, 1), SG(548, 288, -1, 4), T(590, 288, 1),
        T(650, 320, 1, [616, 684]), G(900, 256, -1, 3),
        BR(1015, 288, 1), T(1056, 288, -1), SG(1268, 320, -1, 3), // Dec 5 arc spacing: 1260 -> 1268, a full roll fits past the arc. Dec 4: the second brute (1120) is gone: two brutes together was a wall
        SG(820, 160, 1, 3), SG(1200, 160, -1),
      ],
      items: [], props: [],
    },
    // 3-3 (his drawing 3, room k6), the stage finale: from the low step over the chimney stacks and the hanging
    // gantries (a brute waits on the second stack) to the right ledge (a gunman), up the right building's fire escape
    // (a shotgunner on its roof), then back left over the big sign box (a brute and a gunman, a laser on its left end)
    // and the floating platform to the skybridge (two men, a laser on its right end), out the door top left.
    {
      id: '3-3', room: 'k6',
      box: { x0: 0, y0: 0, x1: 1152, y1: 480 },
      entry: { x: 100, y: 416 },
      gate: { tx: 0, ty: 20, tw: 1, th: 6 },
      next: { x0: -8, y0: 160, x1: 8, y1: 208 },
      enemies: [
        T(252, 384, -1), SG(416, 352, 1, 3),
        BR(540, 368, -1), T(580, 368, 1), SG(652, 336, -1, 3),
        G(792, 304, -1, 4), SG(1060, 208, -1),
        // Dec 5 arc spacing (Justin: roll through an arc, come out of the roll, then slash): the shotgunner (724) and gunman
        // (860) stood just past the gantry arcs, too close for a roll to finish; both now hold the near end of their gantry
        // S12 (Dec 4 slow-time pass): the two wall lasers face each other across the floating platform, the second a
        // beat after the first: stand between and send each shot home in slow time.
        BR(700, 240, 1), G(820, 240, 1, 3), { ...laser('laser-3-3b', 612, 252, -1), lag: 0.15 },
        laser('laser-3-3a', 420, 220, 1),
        // B3: the skybridge is the stage's brawl. Two men wait by the exit door and the whole bridge notices together.
        // A neon sign hangs over the brute (drop it on him), and the shotgunner behind him can do the rest.
        { ...BR(240, 208, -1), group: 'bridge' }, { ...SG(84, 208, 1), group: 'bridge' },
        { ...T(28, 208, 1), group: 'bridge' }, { ...T(52, 208, 1), group: 'bridge' },
      ],
      items: [],
      props: [{ kind: 'sign', x: 216, y: 146, w: 48, h: 14, color: 'amber' }],
    },
  ],
};
