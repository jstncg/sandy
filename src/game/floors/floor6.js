// Floor 6, the sewers (Justin, Dec 3): after the Collector falls Kit drops into the sewers under the tower, and the
// Ronin is waiting. One zone; the sewer builder owns the geometry, ronin.js runs the fight. Entry on the left.
export const FLOOR = {
  id: 6, name: 'THE SEWERS', sub: 'SOMEONE IS WAITING',
  zones: [
    { id: '6-1', room: 'sewer', ronin: true, box: { x0: 0, y0: 0, x1: 480, y1: 272 }, entry: { x: 44, y: 240 } },
  ],
};
