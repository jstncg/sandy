// Floor 1, Gom Market (rooms m1 then m2): movement, the slash, doors, and the first deflect.
// Study section 15 (floor 1 table) and 15b templates; Celeste order: intro, test, harder test, tool, set piece, combo,
// finale. Thugs only until the last zone. Check with `node tools/check-floors.mjs 1`.
// m1 and m2 are open-sky rooms with climbable walls, so most gates are full-height columns (ceiling to floor).
const T = (x, y, face, patrol = null) => ({ kind: 'thug', x, y, face, patrol, turnEvery: 0 });

export const FLOOR = {
  id: 1, name: 'GOM MARKET', sub: 'LEARN THE BLADE',
  zones: [
    // 1-1 safe intro (template G into A): hop the awning ledges and the two stall pillars, drop on a thug facing away.
    {
      id: '1-1', room: 'm1',
      box: { x0: 0, y0: 0, x1: 480, y1: 360 },
      entry: { x: 44, y: 328 },
      gate: { tx: 58, ty: 1, tw: 1, th: 40 },
      next: { x0: 480, y0: 8, x1: 496, y1: 328 },
      enemies: [T(400, 328, 1)],
      items: [], props: [],
      prompt: 'A D MOVE   W JUMP   CLICK SLASH',
    },
    // 1-2 first test (template B, melee only): jump the short zap pit onto the island where two thugs stand guard and
    // time the slash as they come at you one after the other. The way on is over the wide pit.
    {
      id: '1-2', room: 'm1',
      box: { x0: 472, y0: 0, x1: 760, y1: 360 },
      entry: { x: 492, y: 328 },
      gate: { tx: 83, ty: 1, tw: 1, th: 42 },
      next: { x0: 672, y0: 8, x1: 688, y1: 336 },
      enemies: [T(598, 328, -1), T(640, 328, -1)],
      items: [], props: [],
      prompt: 'S ROLLS THROUGH A SWING',
    },
    // 1-3 harder test (template D, light well): cross the wide zap pit with jump + air-slash lunge (the lantern over it
    // refills the lunge), then wall-jump up the shaft between the two stall blocks and cut the two thugs on the
    // rooftops (both face outward, away from the shaft).
    {
      id: '1-3', room: 'm1',
      box: { x0: 640, y0: 0, x1: 1000, y1: 360 },
      entry: { x: 652, y: 328 },
      gate: { tx: 122, ty: 1, tw: 1, th: 40 },
      next: { x0: 992, y0: 8, x1: 1008, y1: 328 },
      enemies: [T(790, 96, -1), T(950, 96, 1)], // both face away from the shaft, the way up
      items: [], props: [],
      prompt: 'TAP W AGAIN AND AGAIN TO CLIMB A WALL',
    },
    // 1-4 new tool (template C, door): slash the low stall shutter and it flings into the two thugs leaning on it;
    // the third thug patrols the far end. (Jumping the shutter works too, but then two thugs face you.)
    {
      id: '1-4', room: 'm1',
      box: { x0: 960, y0: 0, x1: 1440, y1: 360 },
      entry: { x: 1008, y: 328 },
      gate: { tx: 176, ty: 1, tw: 1, th: 40 },
      next: { x0: 1424, y0: 8, x1: 1440, y1: 328 },
      enemies: [T(1138, 328, -1), T(1152, 328, -1), T(1340, 328, -1, [1296, 1396])],
      items: [{ kind: 'bottle', x: 1040, y: 328 }],
      prompt: 'R-CLICK PICKS UP. R-CLICK AGAIN THROWS',
      props: [{ kind: 'door', tx: 140, ty: 38, th: 3, face: 1 }],
    },
    // 1-5 set piece (template F, one side): the shutter behind Kit is down; three thugs pour out of the stalls at once,
    // staggered by distance (street, awning top, back of the stall). Slash them as they arrive, one per swing.
    {
      id: '1-5', room: 'm2',
      box: { x0: 0, y0: 0, x1: 480, y1: 416 },
      entry: { x: 28, y: 384 },
      gate: { tx: 41, ty: 1, tw: 1, th: 47 },
      next: { x0: 344, y0: 8, x1: 360, y1: 384 },
      enemies: [T(150, 384, 1), T(260, 344, -1), T(300, 384, -1)],
      items: [],
      props: [{ kind: 'door', tx: 0, ty: 43, th: 5, face: 1 }],
    },
    // 1-6 combination (template E, routes): climb the awnings to the roof slab (2 thugs), or take the stall gallery
    // (1 thug) or the street under it (1 thug). The gap at the far end drops from the roof to the street.
    {
      id: '1-6', room: 'm2',
      box: { x0: 336, y0: 0, x1: 896, y1: 416 },
      entry: { x: 356, y: 384 },
      gate: { tx: 109, ty: 1, tw: 1, th: 47 },
      next: { x0: 888, y0: 8, x1: 904, y1: 384 },
      enemies: [T(640, 240, -1), T(820, 240, 1), T(700, 304, -1), T(760, 384, -1)],
      items: [], props: [],
      prompt: 'HOP UP THE AWNINGS TO THE ROOF', // fun check: the tester never found the way up
    },
    // 1-7 finale (template B, window gunman): two thugs in the hall under the stall block, then one gunman across the
    // zap pit. Slow time and slash his bullet back (meter full on every try). Crossing the pit under fire also works.
    {
      id: '1-7', room: 'm2',
      box: { x0: 880, y0: 0, x1: 1544, y1: 416 },
      entry: { x: 900, y: 384 },
      gate: { tx: 190, ty: 1, tw: 1, th: 47 },
      next: { x0: 1536, y0: 8, x1: 1544, y1: 384 },
      enemies: [T(1000, 384, 1), T(1072, 304, -1), { kind: 'gunman', x: 1440, y: 384, face: -1, patrol: null, turnEvery: 0 }],
      items: [], props: [],
      prompt: 'SLASH THE BULLET BACK',
      meter: 1,
    },
  ],
};
