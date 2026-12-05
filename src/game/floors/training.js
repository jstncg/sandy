// Training, floor 0 (Justin, Dec 5: "make a much larger, basic tutorial for swing and sandevistan. make them like fixed
// areas that are easily repeatable like rooms or smth in the beginning so players get through the game easily").
// NEW GAME starts here, then goes straight on to stage 1; Level Select lists it first. Six one-screen bays in room m7
// (docs/blockouts/m7.txt), each its own zone: the camera holds on the bay, its gate stays shut until its men are down,
// and a death restarts only that bay, with a full Sandevistan meter. Three teach the swing (a man with his back turned,
// two who come at Kit, a bullet to slash back), three the Sandevistan (a pair that swings together, a rush of three,
// two gunmen). `teach` is the keycap line main.js shows at the top of the bay until it's cleared. Not timed: no run
// opens on the leaderboard and no clock shows (main.js TRAINING_FLOOR).
const T = (x, y, face, extra = {}) => ({ kind: 'thug', x, y, face, patrol: null, turnEvery: 0, ...extra });
const G = (x, y, face, extra = {}) => ({ kind: 'gunman', x, y, face, patrol: null, turnEvery: 0, ...extra });
const GROUND = 240, BAY = 480; // a bay is one screen: 60 tiles
// bay k: the camera box, Kit's spot, the gate at tile 58 and the trigger into bay k+1 (tiles 60-62)
const bay = (k, def) => ({
  id: '0-' + (k + 1), room: 'm7', refill: true,
  box: { x0: k * BAY, y0: 0, x1: (k + 1) * BAY, y1: 272 },
  entry: { x: k * BAY + 32, y: GROUND },
  gate: { tx: k * 60 + 58, ty: 0, tw: 1, th: 30 },
  next: { x0: (k + 1) * BAY, y0: 0, x1: (k + 1) * BAY + 24, y1: GROUND },
  items: [], props: [], ...def,
  enemies: def.enemies.map((e) => ({ ...e, x: k * BAY + e.x })),
  ...(def.lesson ? { lesson: { ...def.lesson, from: k * BAY + def.lesson.from, wall: k * BAY + def.lesson.wall } } : {}),
  ...(def.props ? { props: def.props.map((p) => ({ ...p, x: k * BAY + p.x })) } : {}),
});

export const TRAINING = {
  id: 0, name: 'TRAINING', sub: 'THE BLADE AND THE SANDEVISTAN', training: true,
  zones: [
    // the swing: one man, his back to Kit
    bay(0, { teach: { keys: ['CLICK'], text: 'SLASH TOWARD THE CURSOR' }, enemies: [T(240, GROUND, 1)] }),
    // two who see Kit and come at him, one after the other
    bay(1, { teach: { keys: ['CLICK'], text: 'SLASH THEM AS THEY COME' }, enemies: [T(210, GROUND, -1), T(360, GROUND, -1)] }),
    // a harmless gunman whose shots must go back to him (the 1-1 deflect lesson, main.js makeLesson)
    bay(2, { teach: { keys: ['CLICK'], text: 'SLASH THE BULLET BACK' }, lesson: { kind: 'deflect', from: 120, wall: 236 }, enemies: [G(310, GROUND, -1, { lesson: 'deflect' })] }),
    // the Sandevistan: off the crate between two men who swing together; only slow time cuts both
    bay(3, {
      teach: { keys: ['SHIFT'], hold: true, text: 'SLOW TIME, THEN CUT BOTH' },
      enemies: [T(232, GROUND, 1, { group: 'pair' }), T(312, GROUND, -1, { group: 'pair' })],
      props: [{ kind: 'glyph', x: 180, y: 208, key: 'SHIFT' }],
    }),
    // a rush of three at once
    bay(4, { teach: { keys: ['SHIFT'], hold: true, text: 'SLOW TIME, CUT ALL THREE' }, enemies: [T(270, GROUND, -1, { group: 'trio' }), T(318, GROUND, -1, { group: 'trio' }), T(366, GROUND, -1, { group: 'trio' })] }),
    // two gunmen: slow time, send their shots back
    bay(5, { teach: { keys: ['SHIFT', 'CLICK'], join: '+', text: 'SEND THE BULLETS BACK' }, enemies: [G(300, GROUND, -1, { group: 'guns' }), G(400, GROUND, -1, { group: 'guns' })] }),
  ],
};
