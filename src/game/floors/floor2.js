// Floor 2, The Stacks: Justin's own layout (Dec 4), from his three drawings, rebuilt Dec 4 pm much wider (2.5 screens
// each, 150 tiles) with more men, gunmen added, and a hand-built interior (district-s.js s5-s7). His drawings set the
// beats; spacing is ours: every climb is a plain jump of 4 tiles up (Kit jumps 6), proven by tools/check-reach.mjs.
// This stage: shutter doors (slash one open on a man behind it and the flying panel kills him), corridors in the back
// wall that alerted men use to change storeys, a switch that kills an electric wall, and the first gunmen.
const T = (x, y, face, patrol = null) => ({ kind: 'thug', x, y, face, patrol, turnEvery: patrol ? 0 : undefined });
const G = (x, y, face, patrol = null) => ({ kind: 'gunman', x, y, face, patrol, turnEvery: patrol ? 0 : undefined });
const laser = (id, x, y, face) => ({ kind: 'turret', id, x, y, face, mount: 'wall', mustKill: true, patrol: null, turnEvery: 0 });
const door = (tx, ty, th, face = -1) => ({ kind: 'door', tx, ty, th, face });
const corridor = (id, x, y, to) => ({ kind: 'corridor', id, x, y, to });

export const FLOOR = {
  id: 2, name: 'THE STACKS', sub: 'BREAK IN, GET OUT',
  zones: [
    // 2-1 (his drawing 1, room s5, 150x36): in from the alley through the back door (a man right behind it), the back
    // hall, up the switchback stairwell. Ground floor: the workshop past a second shutter, a gunman up on the cutting
    // gantry. Upper floor: the stair lobby, a shutter into the gambling den (a gunman on the dais), the arch into the
    // office (a gunman by the window). Corridors link the storeys: alerted men come up or down to Kit. Every man
    // down, then out of the office window on the right.
    {
      id: '2-1', room: 's5',
      box: { x0: 0, y0: 0, x1: 1200, y1: 288 },
      entry: { x: 16, y: 256 },
      gate: { tx: 149, ty: 10, tw: 1, th: 6 },
      next: { x0: 1192, y0: 80, x1: 1208, y1: 128 },
      enemies: [
        T(168, 256, -1), T(260, 256, 1, [228, 300]),
        T(540, 256, -1, [480, 640]), T(700, 256, -1), G(860, 224, -1), T(980, 256, 1, [940, 1060]), T(1120, 256, -1, [1080, 1180]),
        T(520, 128, 1, [476, 596]), T(640, 128, -1), T(720, 128, 1, [690, 760]), G(800, 96, -1), T(900, 128, -1, [850, 930]),
        T(1040, 128, 1, [1000, 1100]), G(1150, 128, -1),
      ],
      items: [],
      props: [
        door(17, 28, 4), door(84, 27, 5), door(76, 11, 5),
        corridor('L1', 600, 256, 'U1'), corridor('U1', 700, 128, 'L1'), corridor('L2', 1080, 256, 'U2'), corridor('U2', 1000, 128, 'L2'),
      ],
      prompt: 'SLASH A DOOR OPEN ON A MAN BEHIND IT',
    },
    // 2-2 (his drawing 2, room s6, 150x46): the block's electrical plant. Over the top along the gantry deck (a shutter
    // in the wall, a gunman at the deck's end) or down the shaft to the plant floor (live arcs to roll through, a
    // second shutter, a gunman under the switch house). The switch on the switch house kills the electric wall in front
    // of the exit: up 4 from the deck's end, or drums -> transformer -> bracket -> roof from the floor. Two men on the
    // platform in the cable trench, one by the electric wall. Only the switch holds the exit (Justin: "the orange is a
    // switch that users need to hit").
    {
      id: '2-2', room: 's6', free: true,
      box: { x0: 0, y0: 0, x1: 1200, y1: 368 },
      entry: { x: 16, y: 208 },
      next: { x0: 1192, y0: 240, x1: 1208, y1: 288 },
      enemies: [
        T(250, 192, 1, [150, 390]), T(340, 192, -1, [150, 390]), T(430, 192, -1), T(560, 192, 1, [500, 620]), G(650, 192, -1),
        T(200, 288, 1, [130, 300]), T(250, 288, -1, [140, 310]), T(420, 288, 1, [350, 480]), T(520, 288, -1), G(770, 288, -1),
        G(728, 160, -1),
        T(924, 320, 1), T(948, 320, -1), T(1010, 288, -1),
      ],
      items: [],
      props: [door(50, 18, 6), door(62, 30, 6), { kind: 'breaker', x: 756, y: 154, links: ['fence'] }],
      prompt: 'SLASH THE SWITCH TO KILL THE POWER',
    },
    // 2-3 (his drawing 3, room s7, 150x48), the stage finale: in under the roof slab (the top floor), out to the loading
    // bay, up the fire escape past a laser on the slab's end, west along the roof, up the scaffold plank, the water
    // tank and the sign gantry to the balcony on the west tower (a laser on the tower wall), then a running jump east
    // onto the skybridge and out the top right. Every man and both lasers down first.
    {
      id: '2-3', room: 's7',
      box: { x0: 0, y0: 0, x1: 1200, y1: 384 },
      entry: { x: 16, y: 352 },
      gate: { tx: 149, ty: 0, tw: 1, th: 8 },
      next: { x0: 1192, y0: 0, x1: 1208, y1: 64 },
      enemies: [
        T(200, 352, 1, [140, 300]), T(420, 352, -1, [360, 520]), G(700, 352, 1), T(860, 352, -1, [800, 900]),
        T(1000, 352, 1, [960, 1100]), T(1150, 352, -1), G(1030, 288, -1),
        laser('laser-2-3b', 908, 244, 1),
        T(150, 224, 1, [80, 300]), T(450, 224, -1, [390, 560]), T(640, 224, 1, [600, 760]), G(870, 224, -1),
        G(344, 160, 1),
        T(150, 96, 1, [80, 220]), laser('laser-2-3a', 52, 76, 1),
        T(500, 64, -1, [440, 640]), G(820, 64, -1), T(1000, 64, 1, [940, 1100]), T(1150, 64, -1),
      ],
      items: [], props: [],
      prompt: 'SLOW TIME, SLASH A SHOT BACK',
    },
  ],
};
