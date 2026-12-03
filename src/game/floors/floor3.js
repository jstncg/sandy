// TEST floor (engine builder). Level designers replace this file; keep the shape (docs/ZONES-SPEC.md section 1).
// One breather zone in m3 (floor top y = 296): no enemies, no gate, walk right.
export const FLOOR = {
  id: 3, name: 'GUTTER RUN', sub: 'THROW AND LURE',
  zones: [
    {
      id: '3-1', room: 'm3',
      box: { x0: 0, y0: 50, x1: 480, y1: 320 },
      entry: { x: 44, y: 296 },
      next: { x0: 380, y0: 250, x1: 420, y1: 296 },
      enemies: [],
      items: [],
      props: [],
    },
  ],
};
