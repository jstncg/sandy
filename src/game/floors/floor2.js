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
      // Dec 4 slow-time pass: a shutter at tile 50 and one corridor pair (not two) split the floors into pockets, so one
      // alarm no longer brings both storeys. S4: the workshop gantry gunman fires as Kit comes through door 84: send the
      // shot back into him. S5: the dais gunman and the office gunman see the den arch from two heights at once: in
      // slow time send each bullet into the OTHER gunman.
      pockets: {
        a: { x0: 136, x1: 400, y0: 200, y1: 264 }, b: { x0: 408, x1: 672, y0: 200, y1: 264 },
        c: { x0: 680, x1: 1200, y0: 200, y1: 264, link: ['e'] },
        d: { x0: 470, x1: 608, y0: 60, y1: 136 }, e: { x0: 616, x1: 1200, y0: 60, y1: 136, link: ['c'] },
      },
      enemies: [
        { ...T(168, 256, -1), pocket: 'a' }, { ...T(260, 256, 1, [228, 300]), pocket: 'a' },
        { ...T(540, 256, -1, [480, 640]), pocket: 'b' },
        { ...T(700, 256, -1), pocket: 'c' }, { ...G(860, 224, -1), pocket: 'c' }, { ...T(980, 256, 1, [940, 1060]), pocket: 'c' }, { ...T(1120, 256, -1, [1080, 1180]), pocket: 'c' },
        { ...T(520, 128, 1, [476, 596]), pocket: 'd' }, { ...T(640, 128, -1), pocket: 'd' },
        { ...G(800, 96, -1), pocket: 'e' }, { ...T(1040, 128, 1, [1000, 1100]), pocket: 'e' }, { ...G(1150, 128, -1), pocket: 'e' },
      ],
      items: [],
      props: [
        door(17, 28, 4), door(50, 27, 5), door(84, 27, 5), door(76, 11, 5),
        corridor('L2', 1080, 256, 'U2'), corridor('U2', 1000, 128, 'L2'),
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
      // Dec 4 pm (Justin: "the lever to turn off stuff is behind the fucking electric wall?? that makes it impossible"):
      // the lever hangs on Kit's side of the electric wall again, in slash reach from the floor. The guard behind the
      // wall still shoots through the arcs (send it back, or slash the lever and go). tools/check-reach.mjs fails any
      // switch Kit can only reach through a live wall. Doors split both floors into pockets of two.
      pockets: {
        a: { x0: 120, x1: 400, y0: 140, y1: 200 }, b: { x0: 408, x1: 700, y0: 140, y1: 200 },
        c: { x0: 96, x1: 488, y0: 240, y1: 296 }, d: { x0: 504, x1: 800, y0: 240, y1: 296 },
      },
      enemies: [
        { ...T(250, 192, 1, [150, 390]), pocket: 'a' }, { ...T(340, 192, -1, [150, 390]), pocket: 'a' },
        { ...T(560, 192, 1, [500, 620]), pocket: 'b' }, { ...G(650, 192, -1), pocket: 'b' },
        { ...T(200, 288, 1, [130, 300]), pocket: 'c' }, { ...T(250, 288, -1, [140, 310]), pocket: 'c' },
        { ...T(520, 288, -1), pocket: 'd' }, { ...G(770, 288, -1), pocket: 'd' },
        G(728, 160, -1),
        T(924, 320, 1), T(948, 320, -1),
        { ...G(1110, 288, -1), turnEvery: 0 }, // the guard behind the electric wall
      ],
      items: [{ kind: 'knife', x: 1000, y: 288 }],
      props: [door(50, 18, 6), door(62, 30, 6), { kind: 'breaker', x: 1000, y: 262, links: ['fence'], failsafe: true }],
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
      // Dec 4 slow-time pass. S7: the ground-floor gunman is a lookout facing away; if he sees Kit, three alarm shutters
      // roll down along the floor one after another. Roll under each in slow time, or get sealed in with that pocket's
      // men (a shutter rolls back up once the men on Kit's side of it are dead). S8: the wall laser at the west end and
      // the ceiling laser over the middle both cover the middle floor, the second 0.15 s behind: their shots land inside one
      // slash cooldown, so only slow time sends both home (e2e-solve proves both ways). B2: the roof stays an
      // open fight, the stage's brawl.
      pockets: {
        g1: { x0: 0, x1: 320, y0: 300, y1: 360 }, g2: { x0: 328, x1: 600, y0: 300, y1: 360 },
        g3: { x0: 608, x1: 896, y0: 300, y1: 360 }, g4: { x0: 904, x1: 1200, y0: 260, y1: 360 },
        roof: { x0: 0, x1: 1200, y0: 0, y1: 110, brawl: true },
      },
      enemies: [
        { ...T(200, 352, 1, [140, 300]), pocket: 'g1' }, { ...T(420, 352, -1, [360, 520]), pocket: 'g2' },
        { ...G(700, 352, 1), pocket: 'g3', alarm: 'lookout-2-3', turnEvery: 3.2 }, { ...T(860, 352, -1, [800, 880]), pocket: 'g3' },
        { ...T(1150, 352, -1), pocket: 'g4' }, { ...G(1030, 288, -1), pocket: 'g4' },
        { kind: 'turret', id: 'laser-2-3a', x: 372, y: 200, face: 1, mount: 'wall', mustKill: true, patrol: null, turnEvery: 0 },
        { kind: 'turret', id: 'laser-2-3b', x: 700, y: 104, face: -1, mount: 'ceiling', mustKill: true, patrol: null, turnEvery: 0, lag: 0.15 },
        T(150, 224, 1, [80, 300]), T(640, 224, 1, [600, 760]), G(870, 224, -1),
        G(344, 160, 1),
        { ...T(150, 96, 1, [80, 220]), pocket: 'roof' },
        { ...T(500, 64, -1, [440, 640]), pocket: 'roof' }, { ...G(820, 64, -1), pocket: 'roof' }, { ...T(1000, 64, 1, [940, 1100]), pocket: 'roof' }, { ...T(1150, 64, -1), pocket: 'roof' },
      ],
      items: [],
      props: [
        { kind: 'shutter', tx: 40, ty: 38, th: 6, alarm: 'lookout-2-3', delay: 0.15, close: 0.35, opens: ['g1', 'g2'] },
        { kind: 'shutter', tx: 75, ty: 38, th: 6, alarm: 'lookout-2-3', delay: 0.4, close: 0.35, opens: ['g2', 'g3'] },
        { kind: 'shutter', tx: 112, ty: 38, th: 6, alarm: 'lookout-2-3', delay: 0.65, close: 0.35, opens: ['g3', 'g4'] },
      ],
      prompt: 'SLOW TIME, SLASH A SHOT BACK',
    },
  ],
};
