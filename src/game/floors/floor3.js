// Floor 3, Skyline: tools and the brute (study sections 14.2 and 15, recs 19 to 23).
// k1 Tank Roofs is played right to left (from the tank to the hatch up to k2), then k3 Crane Yard left to right.
// One new thing per zone (Celeste's order): throw to kill, the brute, throw to lure, breaker + live wire,
// cable into a puddle, the shotgunner, the power-cut set piece, then everything together.
// Gates are full-height teal columns because both rooms are open roofs over a zap floor: only a wall from the sky to
// the zap row truly closes the way on (tools/check-floors-34.mjs proves each one with a BFS).
export const FLOOR = {
  id: 3, name: 'SKYLINE', sub: 'TOOLS AND THE BRUTE',
  zones: [
    // 3-1 safe intro (template G-like, one enemy): a bottle at Kit's feet, one thug on the tank top facing away.
    // Solution: pick up the bottle, climb onto the tank base, throw it up at him (or wall-jump the tank and slash).
    {
      id: '3-1', room: 'k1',
      box: { x0: 1280, y0: 176, x1: 1760, y1: 448 },
      entry: { x: 1696, y: 408 }, // in from the box edge so Kit reads on screen
      gate: { tx: 162, ty: 1, tw: 1, th: 55 },
      next: { x0: 1232, y0: 176, x1: 1288, y1: 440 },
      enemies: [
        { kind: 'thug', x: 1376, y: 288, face: -1, patrol: null, turnEvery: 4 },
      ],
      items: [{ kind: 'bottle', x: 1672, y: 408 }],
      props: [],
      prompt: 'ONE BOTTLE, ONE THUG',
    },
    // 3-2 first test, the first brute (one enemy, new type): he faces Kit across the low roof and blocks frontal
    // slashes. Solution: throw the bottle past him so he turns to the noise (or hit him to stagger him), then jump
    // over and slash his back.
    {
      id: '3-2', room: 'k1',
      box: { x0: 816, y0: 176, x1: 1296, y1: 448 },
      entry: { x: 1200, y: 416 },
      gate: { tx: 128, ty: 1, tw: 1, th: 40 },
      next: { x0: 984, y0: 176, x1: 1024, y1: 240 },
      enemies: [
        { kind: 'brute', x: 1056, y: 416, face: -1, patrol: null, turnEvery: 4 }, // safe intro: his back is to Kit, he turns every 4 s
      ],
      items: [{ kind: 'bottle', x: 1184, y: 416 }],
      props: [],
      prompt: 'HE BLOCKS. GET BEHIND HIM',
    },
    // 3-3 throw to lure (window-gunman shape, template B): Kit starts on the step under the block lip, out of sight;
    // two gunmen on the block top face his way. Solution: lob the bottle over them so both turn to the noise, then
    // wall-jump up and slash their backs (or roll up and deflect).
    {
      id: '3-3', room: 'k1',
      box: { x0: 640, y0: 120, x1: 1120, y1: 392 },
      entry: { x: 1036, y: 328 },
      gate: { tx: 98, ty: 1, tw: 1, th: 55 },
      next: { x0: 752, y0: 8, x1: 784, y1: 440 },
      enemies: [
        { kind: 'gunman', x: 920, y: 240, face: 1, patrol: null, turnEvery: 0 },
        { kind: 'gunman', x: 864, y: 240, face: 1, patrol: null, turnEvery: 0 },
      ],
      items: [{ kind: 'bottle', x: 1036, y: 328 }],
      props: [{ kind: 'sign', x: 850, y: 178, w: 30, h: 12 }],
    },
    // 3-4 breaker box (template C, hazard with a switch): a live wire runs along the near edge of the block where Kit
    // lands from the pillar; three thugs beyond it. Solution: show yourself on the pillar so they charge into the
    // wire (lure), or jump the wire and slash the breaker at the far end to kill the power, then fight.
    {
      id: '3-4', room: 'k1',
      box: { x0: 384, y0: 56, x1: 864, y1: 372 }, // room above the pillar so the camera follows Kit's jump off it (fresh player hit the screen top)
      entry: { x: 732, y: 160 },
      gate: { tx: 49, ty: 1, tw: 1, th: 39 },
      next: { x0: 344, y0: 200, x1: 388, y1: 320 },
      enemies: [
        { kind: 'thug', x: 552, y: 272, face: 1, patrol: [520, 584], turnEvery: 0 },
        { kind: 'thug', x: 472, y: 272, face: -1, patrol: null, turnEvery: 3 },
        { kind: 'thug', x: 520, y: 208, face: 1, patrol: [464, 592], turnEvery: 0 },
      ],
      items: [],
      props: [
        { kind: 'zap', id: 'w34', x0: 592, x1: 640, y: 272 },
        { kind: 'breaker', x: 416, y: 272, links: ['w34'] },
      ],
      prompt: 'SLASH THE BREAKER TO CUT THE POWER',
    },
    // 3-5 cable into the puddle (new combination of known tools): two brutes stand in a rain puddle under the hanging
    // pillar; a live cable hangs from the pillar's corner. Solution: slash the cable while both stand in the water;
    // the gunman behind them turns, deflect his shot or close in. Then wall-jump the shaft to the hatch.
    {
      id: '3-5', room: 'k1',
      box: { x0: 0, y0: 0, x1: 400, y1: 328 },
      entry: { x: 384, y: 320 },
      gate: { tx: 11, ty: 1, tw: 7, th: 1 },
      next: { x0: 88, y0: 0, x1: 144, y1: 8 },
      enemies: [
        { kind: 'brute', x: 232, y: 320, face: -1, patrol: null, turnEvery: 3.5 },
        { kind: 'brute', x: 184, y: 320, face: -1, patrol: null, turnEvery: 4.5 },
        { kind: 'gunman', x: 104, y: 320, face: -1, patrol: null, turnEvery: 3 },
      ],
      items: [{ kind: 'bottle', x: 360, y: 320 }],
      props: [
        { kind: 'puddle', x0: 160, x1: 256, y: 320 },
        { kind: 'cable', id: 'c35', x0: 248, y0: 272, x1: 248, y1: 304 },
      ],
    },
    // 3-6 the shotgunner on the crane jib (window-gunman shape stretched along a beam): two thugs walk the jib, the
    // shotgunner holds its end. Solution: slash the thugs, then read the 0.5 s pump and roll through the spread.
    {
      id: '3-6', room: 'k3',
      box: { x0: 112, y0: 24, x1: 848, y1: 544 },
      entry: { x: 256, y: 160 },
      gate: { tx: 105, ty: 1, tw: 1, th: 66 },
      next: { x0: 848, y0: 24, x1: 872, y1: 300 },
      enemies: [
        { kind: 'thug', x: 424, y: 160, face: 1, patrol: null, turnEvery: 3 },
        { kind: 'thug', x: 552, y: 160, face: -1, patrol: [512, 600], turnEvery: 0 },
        { kind: 'shotgunner', x: 768, y: 160, face: -1, patrol: null, turnEvery: 0 },
      ],
      items: [],
      props: [{ kind: 'sign', x: 756, y: 100, w: 26, h: 12 }],
      prompt: 'PELLETS DONT DEFLECT. ROLL',
    },
    // 3-7 set piece, power cut (dark: the engine dims room lights, only neon reads): Kit restarts on the end of the
    // upper jib above four enemies on the lower beam. A neon sign hangs over the middle pair. Solution: drop the sign
    // on the brute and thug, then take the other two in the dark.
    {
      id: '3-7', room: 'k3', dark: true,
      box: { x0: 776, y0: 24, x1: 1160, y1: 544 },
      entry: { x: 792, y: 160 },
      gate: { tx: 141, ty: 1, tw: 1, th: 29 },
      next: { x0: 1136, y0: 24, x1: 1176, y1: 236 },
      enemies: [
        { kind: 'thug', x: 904, y: 240, face: 1, patrol: null, turnEvery: 3 },
        { kind: 'brute', x: 984, y: 240, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'thug', x: 1040, y: 240, face: -1, patrol: [1016, 1072], turnEvery: 0 },
        { kind: 'gunman', x: 1104, y: 240, face: 1, patrol: null, turnEvery: 2.5 },
      ],
      items: [],
      props: [
        { kind: 'sign', x: 1012, y: 196, w: 40, h: 12 },
      ],
    },
    // 3-8 combination (everything on the floor): bottle for the brute, a live cable over a puddle with a thug and a
    // gunman in it, a shotgunner in the tank bowl, a far gunman, and a live strip with its breaker in the bowl.
    // Solution is the player's: e.g. bottle the brute, cut the cable, deflect the far gunman, roll the shotgunner.
    {
      id: '3-8', room: 'k3',
      box: { x0: 1120, y0: 100, x1: 1688, y1: 544 },
      entry: { x: 1168, y: 240 },
      gate: { tx: 209, ty: 1, tw: 1, th: 59 },
      next: { x0: 1680, y0: 380, x1: 1720, y1: 480 },
      enemies: [
        { kind: 'brute', x: 1304, y: 240, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'thug', x: 1408, y: 240, face: 1, patrol: null, turnEvery: 3 },
        { kind: 'gunman', x: 1448, y: 240, face: 1, patrol: null, turnEvery: 3.5 },
        { kind: 'gunman', x: 1584, y: 240, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'shotgunner', x: 1560, y: 480, face: -1, patrol: null, turnEvery: 0 },
      ],
      items: [{ kind: 'bottle', x: 1176, y: 240 }],
      props: [
        { kind: 'puddle', x0: 1384, x1: 1472, y: 240 },
        { kind: 'cable', id: 'c38', x0: 1388, y0: 120, x1: 1388, y1: 216 },
        { kind: 'zap', id: 'w38', x0: 1600, x1: 1664, y: 512 },
        { kind: 'breaker', x: 1536, y: 480, links: ['w38'] },
      ],
    },
  ],
};
