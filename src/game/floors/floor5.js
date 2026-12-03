// Floor 5, the Collector (study section 16): one quiet zone, then the boss.
export const FLOOR = {
  id: 5, name: 'THE COLLECTOR', sub: 'LAST FLOOR',
  zones: [
    // 5-0 breather (template G, Celeste's cool-down): the far end of Jade Hall past the vault, no enemies, no gate.
    // Kit drops off the block into the chute; falling out of its bottom starts the boss.
    {
      id: '5-0', room: 't3',
      box: { x0: 952, y0: 32, x1: 1272, y1: 360 },
      entry: { x: 1080, y: 96 },
      next: { x0: 1200, y0: 320, x1: 1264, y1: 360 },
      enemies: [],
      items: [],
      props: [],
    },
    // 5-1 the boss arena; the boss builder owns the geometry. Entry from boss-arena.js (FLOOR_Y 240, left side).
    { id: '5-1', room: 'boss', boss: true, box: { x0: 0, y0: 0, x1: 480, y1: 272 }, entry: { x: 76, y: 240 }, prompt: 'HE BLOCKS. DEFLECT SHOTS, CUT HIS BACK' },
  ],
};
