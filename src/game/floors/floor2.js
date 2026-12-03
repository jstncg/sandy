// TEST floor (engine builder). Level designers replace this file; keep the shape (docs/ZONES-SPEC.md section 1).
// m2's floor top is y = 384. A different room from floor 1, so the floor start loads it.
export const FLOOR = {
  id: 2, name: 'LAUNDRY LINES', sub: 'SLOW THE WORLD',
  zones: [
    {
      id: '2-1', room: 'm2',
      box: { x0: 0, y0: 146, x1: 500, y1: 416 },
      entry: { x: 40, y: 384 },
      gate: { tx: 62, ty: 40, tw: 1, th: 8 },
      next: { x0: 504, y0: 330, x1: 520, y1: 384 },
      enemies: [
        { kind: 'gunman', x: 300, y: 384, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'gunman', x: 420, y: 384, face: -1, patrol: null, turnEvery: 0 },
      ],
      items: [],
      props: [],
      prompt: 'HOLD SHIFT. SLASH THE BULLETS BACK',
    },
    {
      id: '2-2', room: 'm2',
      box: { x0: 480, y0: 146, x1: 960, y1: 416 },
      entry: { x: 524, y: 384 },
      next: { x0: 900, y0: 330, x1: 940, y1: 384 },
      enemies: [
        { kind: 'thug', x: 700, y: 384, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'thug', x: 820, y: 384, face: -1, patrol: null, turnEvery: 0 },
      ],
      items: [{ kind: 'brick', x: 560, y: 384 }],
      props: [],
    },
  ],
};
