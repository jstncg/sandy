// Stage 4 (Triad Tower) rooms t5, t6, t7: Justin's Dec 4 drawings (stage4-section1..3), built 2-3 screens wide.
// One source for the geometry: tools/blockouts-t.mjs writes docs/blockouts/t5..t7.txt from these pieces, and
// district-t.js paints the same pieces (each piece's tag says what it is in the world). Tiles are 8 px; ranges are
// inclusive [x0, x1] x [y0, y1]. Pieces apply in order: '#' solid, '=' one-way catwalk, 'z' live arcs (a roll gets
// through), '^' electric floor (deadly), '.' carve back to air.
// Kit's held jump is 6 tiles; every plain climb here is 4 tiles or less. Wall hops only in t5 (his "climb up 3
// flights with wall hop"), which floor4.js marks wallHop: true.

export const T_GEO = {
  // t5 "Annex Climb" (his section 1): the street, under the neighbour's arcade (a shutter), up the light-well between
  // the tower annex and the neighbour in three wall-hop flights (a man on each setback), over the sign gantry, then
  // the flat annex roof (live arcs hanging off a dead sign mast: roll under) to the service door in the tower, top left.
  t5: {
    name: 'Annex Climb', tw: 150, th: 64,
    pieces: [
      ['#', 0, 71, 44, 63, 'tier1'], // annex, lowest block (setback B on top, x 64..71)
      ['#', 0, 63, 30, 43, 'tier2'], // annex middle block (setback A on top, x 56..63)
      ['#', 0, 55, 18, 29, 'roof'], // annex top block: the flat roof (row 18)
      ['#', 0, 3, 0, 13, 'tower'], // the Triad Tower's own wall rising off the roof; its service door is rows 14..17
      ['#', 72, 148, 58, 63, 'street'], // street
      ['#', 149, 149, 0, 63, 'edge'], // the block's end on the right
      ['#', 84, 105, 14, 49, 'neighbour'], // the neighbour: a slab block over an arcade (rows 50..57 open)
      ['#', 98, 98, 50, 53, 'lintel'], // shutter lintel in the arcade (the door prop hangs under it, rows 54..57)
      ['=', 56, 83, 18, 18, 'gantry'], // steel sign gantry across the top of the light-well (one-way)
      ['=', 118, 125, 54, 54, 'awning'], // newsstand awning on the street
      ['.', 30, 31, 1, 17, 'mast'], // the dead sign mast, art only: its live arcs are gone (Justin, Dec 4 pm), walk straight on
    ],
    notes: [
      "Justin's stage 4 drawing 1 (Dec 4): climb up 3 flights with wall hop, then the flat part. Built 2.5 screens wide",
      'and 2 tall. Street row 58 (Kit starts right). Arcade under the neighbour (rows 50..57), shutter at 98. Light-well',
      'x 72..83: wall-hop the annex face up to setback B (64..71, row 44), again to setback A (56..63, row 30), again to',
      'the roof (row 18). Gantry 56..83 row 18 (one-way) joins the roof to the neighbour; its roof (84..105 row 14) is 4 up.',
      'Roof: open to the service door in the tower wall at 0..3 rows 14..17 (the mast arcs were removed Dec 4 pm).',
    ],
  },
  // t6 "Counting House" (his section 2): the building interior, four storeys zig-zagging up. In at the top of the
  // basement stairs (left), right along the basement (a shutter, corridors), the stairwell up at the right end, left
  // along storey 1 (a shutter), up the stair through the hall floor, right along the hall (a gunman on the mezzanine,
  // live arcs to roll), drop into the atrium, up the atrium stair and the fire stairs to the top floor, out top right.
  t6: {
    name: 'Counting House', tw: 160, th: 64,
    pieces: [
      ['#', 0, 159, 0, 3, 'ceiling'],
      ['#', 0, 0, 0, 63, 'wallL'],
      ['#', 159, 159, 0, 63, 'wallR'],
      ['.', 159, 159, 6, 11, 'exit'], // the fire door out, top right
      ['#', 0, 159, 60, 63, 'floor0'], // basement floor
      ['#', 1, 7, 44, 47, 'entry'], // the landing inside the back door
      ['=', 9, 14, 48, 48, 'stairA'], ['=', 16, 21, 52, 52, 'stairA'], ['=', 23, 28, 56, 56, 'stairA'],
      ['#', 36, 147, 44, 48, 'slab1'], // storey 1 floor
      ['#', 0, 100, 28, 32, 'slab2'], // the hall floor
      ['.', 36, 43, 28, 32, 'hole'], // stair well through the hall floor
      ['=', 36, 43, 40, 40, 'stairC'], ['=', 36, 43, 36, 36, 'stairC'], ['=', 36, 43, 32, 32, 'stairC'],
      ['#', 56, 143, 12, 16, 'slab3'], // the top floor
      ['#', 10, 27, 20, 20, 'mezz'], // the mezzanine (his floating platform)
      ['#', 30, 33, 24, 27, 'safe'], // a safe-and-cabinet stack: the step up to the mezzanine
      ['z', 66, 67, 17, 27, 'arcs'], // live arcs between the hall floor and the top floor slab
      ['#', 80, 80, 49, 54, 'lintel'], // basement shutter lintel (door rows 55..59)
      ['#', 84, 84, 33, 38, 'lintel'], // storey 1 shutter lintel (door rows 39..43)
      ['=', 149, 158, 56, 56, 'stairB'], ['=', 149, 158, 52, 52, 'stairB'], ['=', 149, 158, 48, 48, 'stairB'],
      ['=', 106, 112, 40, 40, 'atrium'], ['=', 114, 120, 36, 36, 'atrium'], ['=', 122, 128, 32, 32, 'atrium'], ['=', 130, 136, 28, 28, 'atrium'],
      ['=', 144, 158, 24, 24, 'fire'], ['=', 144, 158, 20, 20, 'fire'], ['=', 144, 158, 16, 16, 'fire'], ['=', 144, 158, 12, 12, 'fire'],
    ],
    notes: [
      "Justin's stage 4 drawing 2 (Dec 4): the offset slabs as four storeys. Basement row 60, storey 1 row 44 (36..147),",
      'the hall row 28 (0..100, stair hole 36..43), top floor row 12 (56..143). Stairs are one-way landings 4 rows apart:',
      'down from the back door (left), stairwell 149..158 (basement to storey 1), the hole (storey 1 to the hall), the',
      'atrium stair 106..136 and the fire stairs 144..158 (storey 1 to the top). Shutters at 80 (basement) and 84 (storey 1).',
      'Mezzanine 10..27 row 20 (step: the safe stack 30..33 row 24). Live arcs 66..67 under the top slab. Exit top right.',
    ],
  },
  // t7 "Pagoda Roofs" (his section 3): back outside. The den block's roof (live arcs off a mast), the den inside it
  // (three men), the scaffold tower beside it (boards every 4 rows), the sign tower, the electric pit, then the stepped
  // roofs of the last block up to the top right.
  t7: {
    name: 'Pagoda Roofs', tw: 170, th: 56,
    pieces: [
      ['#', 0, 169, 52, 55, 'street'],
      ['#', 0, 44, 20, 51, 'den'], // the den block
      ['.', 4, 44, 28, 35, 'denRoom'], // the den storey, open to the scaffold side
      ['z', 22, 23, 1, 19, 'mast'],
      ['=', 54, 84, 24, 24, 'board'], ['=', 76, 84, 28, 28, 'board'], ['=', 54, 84, 32, 32, 'board'], ['=', 45, 62, 36, 36, 'bridge'],
      ['=', 76, 84, 40, 40, 'board'], ['=', 54, 84, 44, 44, 'board'], ['=', 54, 62, 48, 48, 'board'],
      ['#', 92, 102, 20, 51, 'pagoda'], // the sign tower
      ['^', 103, 110, 51, 51, 'pit'], // the electric pit floor
      ['#', 111, 169, 19, 51, 'block'], // the last block
      ['#', 140, 169, 15, 18, 'step2'],
      ['#', 160, 169, 11, 14, 'step3'],
      ['#', 169, 169, 0, 4, 'edge'],
    ],
    notes: [
      "Justin's stage 4 drawing 3 (Dec 4): back outside. Start on the den block's roof (row 20) at the left. Live arcs",
      '22..23 rows 1..19: roll under. The den (4..44, rows 28..35) opens onto the scaffold (boards every 4 rows, 54..84,',
      'the bridge 45..62 row 36 into the den). Sign tower 92..102 (top row 20, 4 up from the top board), the electric pit',
      '103..110 (deadly), the last block 111..169 row 19, steps row 15 (140..) and row 11 (160..), exit top right.',
    ],
  },
};

// Paint the pieces into blockout rows (used by tools/blockouts-t.mjs and the tests).
export function geoRows(g) {
  const rows = Array.from({ length: g.th }, () => Array(g.tw).fill('.'));
  for (const [c, x0, x1, y0, y1] of g.pieces) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) rows[y][x] = c;
  return rows.map((r) => r.join(''));
}
