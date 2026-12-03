// TEST floor (engine builder). Level designers replace this file; keep the shape (docs/ZONES-SPEC.md section 1).
// One zone back in m1 (floor top y = 328) with a single thug.
export const FLOOR = {
  id: 4, name: 'THE TOWER', sub: 'EVERYTHING AT ONCE',
  zones: [
    {
      id: '4-1', room: 'm1',
      box: { x0: 480, y0: 90, x1: 960, y1: 360 },
      entry: { x: 504, y: 328 },
      next: { x0: 900, y0: 280, x1: 940, y1: 328 },
      enemies: [{ kind: 'thug', x: 610, y: 328, face: -1, patrol: null, turnEvery: 0 }],
      items: [],
      props: [],
    },
  ],
};
