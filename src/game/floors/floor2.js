// Floor 2, The Stacks (rooms s1 then s2): gunmen everywhere, so slowing time is the way to live.
// Study section 15 (floor 2 table) and 15b templates; Celeste order: intro, test, harder test, new enemy (turret),
// breather, combination, set piece. Check with `node tools/check-floors.mjs 2`.
// s1 is one open room with a loop (under and over the towers), so its gates are full-height columns; zone 2-4 closes
// the same column behind Kit that 2-3 opened. s2 is a canyon, so its gates are horizontal (wall to wall).
const T = (x, y, face, patrol = null) => ({ kind: 'thug', x, y, face, patrol, turnEvery: 0 });
const G = (x, y, face) => ({ kind: 'gunman', x, y, face, patrol: null, turnEvery: 0 });

export const FLOOR = {
  id: 2, name: 'THE STACKS', sub: 'SLOW DOWN OR DIE',
  zones: [
    // 2-1 safe intro (template B, one gunman): a gunman on the first fire-escape landing above the street, nothing
    // else. Slow time, slash his shot back or jump up through the landing and cut him.
    {
      id: '2-1', room: 's1',
      box: { x0: 0, y0: 274, x1: 208, y1: 544 },
      entry: { x: 28, y: 512 },
      gate: { tx: 25, ty: 1, tw: 1, th: 63 },
      next: { x0: 216, y0: 8, x1: 232, y1: 512 },
      enemies: [G(170, 472, 1)],
      items: [], props: [],
      prompt: 'HOLD SHIFT TO SLOW TIME',
    },
    // 2-2 first test (template A, two floors): one gunman on a fire-escape landing, one on the street ahead. They fire
    // in turn; slow time, deflect one shot into the other gunman, then deal with the last.
    {
      id: '2-2', room: 's1',
      box: { x0: 200, y0: 274, x1: 464, y1: 544 },
      entry: { x: 232, y: 512 },
      gate: { tx: 57, ty: 1, tw: 1, th: 63 },
      next: { x0: 472, y0: 8, x1: 488, y1: 512 },
      enemies: [G(280, 352, 1), G(440, 512, 1)],
      items: [], props: [],
    },
    // 2-3 harder test (template D, stacked landings): three gunmen in the passage under the towers, two on the
    // stacked landings under the light well and one on the street. Slow time early and work up or around.
    {
      id: '2-3', room: 's1',
      box: { x0: 456, y0: 274, x1: 696, y1: 544 },
      entry: { x: 484, y: 512 },
      gate: { tx: 85, ty: 1, tw: 1, th: 63 },
      next: { x0: 696, y0: 8, x1: 712, y1: 512 },
      enemies: [G(590, 472, 1), G(590, 432, 1), G(660, 512, 1)],
      items: [], props: [],
    },
    // 2-4 new enemy (template D, lookout): the gate slams shut behind Kit. Climb the tall wall to the balcony while a
    // lookout turret on the wall fires one shot, then cools down 2 s: roll or deflect its shot, climb in the gap.
    // Three thugs hold the balcony. The way out is back over the tower, so the next rect is behind the gate.
    {
      id: '2-4', room: 's1',
      box: { x0: 680, y0: 0, x1: 960, y1: 544 },
      entry: { x: 716, y: 512 },
      gate: { tx: 85, ty: 1, tw: 1, th: 63 },
      next: { x0: 664, y0: 8, x1: 680, y1: 512 },
      enemies: [
        { kind: 'turret', id: 'lookout-s1', x: 800, y: 320, face: -1, patrol: null, turnEvery: 0 },
        T(840, 160, -1), T(890, 160, 1), T(930, 160, -1),
      ],
      items: [], props: [{ kind: 'sign', x: 900, y: 330, w: 14, h: 30 }], // a tall neon sign so the dark right half reads at the start
      prompt: 'SLASH THE TURRET SHOT BACK, THEN CLIMB',
    },
    // 2-5 breather (template G): no enemies. Walk the tower tops in the rain toward the roofline gap and the canyon
    // above; jump up through it.
    {
      id: '2-5', room: 's1',
      box: { x0: 296, y0: 0, x1: 696, y1: 544 },
      entry: { x: 650, y: 64 },
      next: { x0: 320, y0: -32, x1: 384, y1: 26 }, // reach into the gap from the clothesline (y1 6 needed a full 42 px jump)
      enemies: [], items: [], props: [],
      prompt: 'CROSS THE ROOFS, THEN JUMP UP AND OUT', // breather: say where to go (fun check got lost)
    },
    // 2-6 combination (template A, zig-zag landings): three thugs rush on the canyon floor and the landings while two
    // gunmen cover from the landings above. Kill the gunmen first under slow time, or use the thugs as cover. Then
    // wall-jump up the chimney beside the pillar to the gate under the laundry floor.
    {
      id: '2-6', room: 's2',
      box: { x0: 0, y0: 568, x1: 640, y1: 1088 },
      entry: { x: 156, y: 1056 },
      gate: { tx: 1, ty: 71, tw: 50, th: 1 },
      next: { x0: 8, y0: 528, x1: 408, y1: 560 },
      enemies: [T(400, 1056, 1), T(560, 1056, -1), T(330, 920, -1), G(200, 880, 1), G(470, 976, 1)],
      items: [], props: [{ kind: 'sign', x: 388, y: 1000, w: 28, h: 12 }],
      prompt: 'SLASH A SIGN DOWN ONTO THEM',
    },
    // 2-7 set piece (template D at full height): the open canyon climb. Three gunmen on the wall steps and a ledge
    // fire across while Kit wall-climbs; one thug waits at the top step. Slow time on each exposed jump; the lantern
    // halfway refills the lunge. The way out is up through the roofline gap.
    {
      id: '2-7', room: 's2',
      box: { x0: 0, y0: 0, x1: 640, y1: 576 },
      entry: { x: 40, y: 560 },
      gate: { tx: 64, ty: 0, tw: 8, th: 1 },
      next: { x0: 512, y0: -32, x1: 576, y1: 6 },
      enemies: [G(416, 424, 1), G(432, 288, -1), G(240, 256, -1), T(456, 152, -1)],
      items: [], props: [],
    },
  ],
};
