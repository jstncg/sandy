// Floor 1, Gom Market: Justin's own layout (Dec 4), built from his drawings one section at a time, then rebuilt wide
// (Dec 4 second pass: each section is one room 2 to 2.5 screens wide, the camera follows Kit). His beat order and set
// pieces stay; more thugs, placed with intent. Every climb is a plain jump of 4 tiles or less (Kit jumps 6), no slash
// needed; tools/check-reach.mjs --nowall proves it. Section 3's shaft out is a wall-hop climb (wallHop: true).
// Layouts and notes: docs/blockouts/m4.txt, m5.txt, m6.txt. Art: buildM4/5/6 in src/game/rooms/district-m.js.
const T = (x, y, face, patrol = null) => ({ kind: 'thug', x, y, face, patrol, turnEvery: 0 });
const TP = (x, y, face, a, b) => T(x, y, face, [a, b]); // a thug walking a beat

export const FLOOR = {
  id: 1, name: 'GOM MARKET', sub: 'LEARN THE BLADE',
  zones: [
    // 1-1 (his drawing 1, room m4, 166x45): the market street. Kit starts inside a shop whose shutter is jammed over live
    // arcs (roll out: the roll beat, before any fight). Two stall-canopy thugs and one on the street, a long open
    // stretch of street (Justin, Dec 4: more room before the arcs), the gate tower with live arcs under its jammed shutter
    // (roll through), then the climb. Justin (Dec 4): one thug a floor on the right side wasn't enough, so the street
    // under the car park, the car park deck, the gate tower walkway and the car park roof hold three each.
    {
      id: '1-1', room: 'm4',
      box: { x0: 0, y0: 0, x1: 1328, y1: 360 },
      entry: { x: 28, y: 328 },
      gate: { tx: 165, ty: 14, tw: 1, th: 3 },
      next: { x0: 1320, y0: 104, x1: 1336, y1: 136 },
      lesson: { kind: 'deflect', from: 120, wall: 236 },
      enemies: [
        // Dec 4 cold play: three men converged on Kit within 1.2 s of the spawn. Now one at a time to learn the blade:
        // a lone thug on the street with his back turned. Then (out of his sight and shout, 400 px on) the Sandevistan
        // beat: two men at the noodle bar facing each other just past the box truck. Kit comes off the truck between
        // them; they're one group, so both wind up together and only slow time (Shift) cuts both before they land.
        T(200, 328, 1),
        // Justin, Dec 4 pm: "can u teach users to deflect bullets". Past the lone thug, a gunman under the stall
        // canopies fires slow, harmless shots at Kit; Kit can't walk past x 236 until he slashes one back (main.js
        // lesson). The returned shot drops him; if it misses, he's still harmless and the way is open.
        { kind: 'gunman', x: 310, y: 328, face: -1, patrol: null, turnEvery: 0, lesson: 'deflect' },
        { ...T(600, 328, 1), group: 'pincer' }, { ...T(680, 328, -1), group: 'pincer' },
        // Dec 4 slow-time pass (Justin: "not everyone surrounding you"): every deck held 3 men who all saw each other;
        // now 2 a deck, each its own small fight. The street: one man facing the tower, and two walking out of step
        // under a hanging neon sign (E1): drop it when both are under it (slow time makes the overlap easy to catch).
        // Pockets (fresh tester, Dec 4: 7 of 12 deaths were men dropping off the decks onto the street fight from every
        // side): each storey's men stay on their storey, so the street is three men and every deck its own fight of two.
        { ...T(968, 328, -1), pocket: 'street' }, { ...TP(1104, 328, -1, 1064, 1160), pocket: 'street' }, { ...TP(1150, 328, 1, 1092, 1176), pocket: 'street' },
        { ...TP(1090, 232, -1, 1040, 1150), pocket: 'deck' }, { ...TP(1280, 232, -1, 1230, 1310), pocket: 'deck' },
        { ...T(800, 200, -1), pocket: 'cat' }, { ...T(968, 200, 1), pocket: 'cat' }, // the first has his back to the catwalks Kit comes up by (Q2)
        { ...TP(1140, 136, 1, 1100, 1200), pocket: 'top' }, { ...T(1290, 136, -1), pocket: 'top' },
      ],
      pockets: {
        street: { x0: 880, x1: 1328, y0: 300, y1: 340 }, deck: { x0: 1016, x1: 1328, y0: 200, y1: 240 },
        cat: { x0: 760, x1: 1000, y0: 180, y1: 210 }, top: { x0: 1000, x1: 1328, y0: 60, y1: 176 },
      },
      items: [],
      // no words (Justin, Dec 4): a pulsing keycap mark at each beat, gone once Kit first uses that move. S at the start
      // shop's arced shutter (the roll), SHIFT at the box truck's east edge over the pincer (the Sandevistan).
      // Dec 4 evening: the S glyph at the start gave way to the movement lesson's keycaps (main.js MOVE_STEPS)
      props: [{ kind: 'glyph', x: 548, y: 296, key: 'SHIFT' },
        { kind: 'sign', x: 1100, y: 268, w: 48, h: 14, color: 'pink' }], // E1: hung under the car park deck
    },
    // 1-2 (his drawing 2, room m5, 150x40): two ways on. Over the top: the billboard walkway's two thugs, up onto the
    // market tower roof (thug). Or the street and the arcade passage through the tower (a thug inside). The wall laser
    // on the tower's east face must be cut down too (Justin: "u need to kill everyone and everything to exit"): a
    // jump-slash from the street, or drop past it off the roof. The tenement fire escape climbs back up. Then the
    // truck's thug, the street thug, the right block's fire escape and roof (thug), and out east over the roof.
    {
      id: '1-2', room: 'm5',
      box: { x0: 0, y0: 0, x1: 1200, y1: 320 },
      entry: { x: 28, y: 128 },
      gate: { tx: 149, ty: 0, tw: 1, th: 23 },
      next: { x0: 1192, y0: 8, x1: 1208, y1: 184 },
      enemies: [
        T(312, 160, 1), TP(360, 160, 1, 324, 376), // the first has his back to Kit (Q); his partner walks the board
        TP(560, 128, -1, 456, 630),
        TP(560, 272, 1, 470, 630),
        // S2: armoured, a slash only sparks off it. The way to break it: send its own shot back (slow time to aim).
        { kind: 'turret', id: 'laser-1-2', x: 648, y: 196, face: 1, mount: 'wall', mustKill: true, armored: true, patrol: null, turnEvery: 0 },
        // E2: two men cross the puddle by the truck out of step; a live cable hangs over it. Cut it near the truck and
        // the long strand drops into the water: anyone standing in it dies. Slow time to wait until both are in.
        TP(826, 272, 1, 812, 868), TP(856, 272, -1, 812, 868),
        TP(1080, 184, -1, 940, 1180),
      ],
      items: [],
      props: [], // the live cable and puddle are gone (Justin, Dec 4 pm: no yellow electric lines, only the blue arcs)
    },
    // 1-3 (his drawing 3, room m6, 132x48), the stage finale: walk down the canal bank into the canal. Two transformer
    // cages stand on columns of live arcs (roll through them on the floor); the pump house is the step up to both roofs.
    // A wall laser on the hanging wall watches the east half. A service gantry runs under the street lip (thug on it),
    // with a fire-escape ladder back up from the canal floor. Every thug down, then walk under the hanging wall and
    // wall-jump side to side up the shaft and out the top.
    {
      id: '1-3', room: 'm6', wallHop: true,
      box: { x0: 0, y0: 0, x1: 1056, y1: 384 },
      entry: { x: 28, y: 240 },
      gate: { tx: 122, ty: 4, tw: 6, th: 1 },
      next: { x0: 968, y0: -24, x1: 1032, y1: 12 },
      enemies: [
        // S3 (Dec 4 slow-time pass): the whole canal floor is water and a live cable hangs off the pump house. Drop in
        // and the canal men all come (the stage's brawl). Or stand on the pump house roof, wait in slow time until
        // they are all in the water, and cut the cable near its high end: the long strand drops into the canal.
        TP(260, 352, -1, 200, 330),
        TP(420, 208, 1, 320, 600), // on the service gantry, walking away from the start ledge (Q)
        T(396, 288, -1), T(476, 352, 1), T(608, 352, 1), T(668, 288, -1), // Dec 5 arc spacing (tools/check-arc-spacing.mjs): the floor thug stood inside the arc column (400)
        TP(820, 352, -1, 740, 890),
        { kind: 'turret', id: 'laser-1-3', x: 896, y: 300, face: -1, mount: 'wall', mustKill: true, armored: true, patrol: null, turnEvery: 0 },
        T(1000, 352, -1),
      ],
      items: [],
      props: [], // cable and canal water gone (Justin, Dec 4 pm: only the blue arcs hurt)
      prompt: 'JUMP OFF THE WALLS TO CLIMB OUT',
    },
  ],
};
