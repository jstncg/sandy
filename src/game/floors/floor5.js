// TEST floor (engine builder). The boss builder / level designers replace this file (docs/ZONES-SPEC.md sections 1, 5).
// room 'boss' is the arena; until src/game/rooms/boss-arena.js registers it, main falls back to m1 (with a warning)
// and the boss.js stub returns no boss, so this zone clears at once and the next rect ends the game.
export const FLOOR = {
  id: 5, name: 'THE COLLECTOR', sub: 'LAST FLOOR',
  zones: [
    {
      id: '5-1', room: 'boss',
      box: { x0: 0, y0: 0, x1: 480, y1: 272 },
      entry: { x: 60, y: 240 },
      next: { x0: 420, y0: 190, x1: 470, y1: 240 },
      enemies: [],
      items: [],
      props: [],
      meter: 1,
    },
  ],
};
