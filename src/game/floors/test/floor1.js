// TEST floor (engine builder). Level designers replace this file; keep the shape (docs/ZONES-SPEC.md section 1).
// Three zones along the floor of m1 (floor top y = 328): two thugs, a thug and a gunman, a thug and a gunman.
export const FLOOR = {
  id: 1, name: 'GOM MARKET', sub: 'LEARN THE BLADE',
  zones: [
    {
      id: '1-1', room: 'm1',
      box: { x0: 0, y0: 90, x1: 500, y1: 360 },
      entry: { x: 44, y: 328 },
      gate: { tx: 61, ty: 25, tw: 1, th: 16 },
      next: { x0: 496, y0: 280, x1: 512, y1: 328 },
      enemies: [
        { kind: 'thug', x: 300, y: 328, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'thug', x: 420, y: 328, face: -1, patrol: null, turnEvery: 3 },
      ],
      items: [{ kind: 'bottle', x: 150, y: 328 }],
      props: [],
      prompt: 'CLEAR THE ZONE TO OPEN THE GATE',
    },
    {
      id: '1-2', room: 'm1',
      box: { x0: 480, y0: 90, x1: 960, y1: 360 },
      entry: { x: 504, y: 328 },
      gate: { tx: 118, ty: 34, tw: 1, th: 7 },
      next: { x0: 952, y0: 280, x1: 968, y1: 328 },
      enemies: [
        { kind: 'thug', x: 610, y: 328, face: -1, patrol: [580, 650], turnEvery: 0 },
        { kind: 'gunman', x: 840, y: 328, face: -1, patrol: null, turnEvery: 0 },
      ],
      items: [],
      props: [],
    },
    {
      id: '1-3', room: 'm1',
      box: { x0: 940, y0: 90, x1: 1440, y1: 360 },
      entry: { x: 972, y: 328 },
      next: { x0: 1396, y0: 270, x1: 1430, y1: 328 },
      enemies: [
        { kind: 'thug', x: 1120, y: 328, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'gunman', x: 1320, y: 328, face: -1, patrol: null, turnEvery: 0 },
      ],
      items: [{ kind: 'knife', x: 1000, y: 328 }],
      props: [],
      meter: 1,
    },
  ],
};
