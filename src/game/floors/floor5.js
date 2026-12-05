// Floor 5, the Collector. Kit drops down the skylight shaft and lands in the middle of the arena, and the fight starts
// at once (boss.js state 'enter').
export const FLOOR = {
  id: 5, name: 'THE COLLECTOR', sub: 'LAST FLOOR',
  zones: [
    // 5-1 the boss arena; the boss builder owns the geometry. Entry: the skylight grate at the top of the shaft
    // (boss-arena.js ARENA.grate, row 2); it gives way under Kit after the ready beat.
    { id: '5-1', room: 'boss', boss: true, box: { x0: 0, y0: 0, x1: 480, y1: 272 }, entry: { x: 240, y: 16 } },
  ],
};
