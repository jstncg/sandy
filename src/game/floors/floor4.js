// Floor 4, Triad Tower: everything at once, the densest floor (study sections 14.4 and 15, recs 17 and 19).
// t1 Tower Face (one climb zone), t2 Tower Stairs (one zone per storey, template A: the way up alternates sides so
// Kit crosses every floor), the lift shaft breather, then t3 Jade Hall (tables, then the vault).
// New this floor: the parry thug (4-2) and doors as weapons (4-3). Everything else is a known tool in harder mixes.
export const FLOOR = {
  id: 4, name: 'TRIAD TOWER', sub: 'EVERYTHING AT ONCE',
  zones: [
    // 4-1 tower face climb, gunmen in the windows (Hotline Miami's window gunman): Kit starts on the pillar top; three
    // gunmen hold the top ledge. Solution: climb the tower wall (or chain the two lanterns), slow time when the aim
    // lines appear and deflect, pop over the lip and slash.
    {
      id: '4-1', room: 't1',
      box: { x0: 232, y0: 8, x1: 720, y1: 1088 },
      entry: { x: 412, y: 416 },
      gate: { tx: 88, ty: 1, tw: 1, th: 9 },
      next: { x0: 712, y0: 40, x1: 720, y1: 80 },
      enemies: [
        { kind: 'gunman', x: 504, y: 80, face: 1, patrol: null, turnEvery: 3 },
        { kind: 'gunman', x: 584, y: 80, face: 1, patrol: null, turnEvery: 5 }, // backs to the lip: the climb ends in a choice, not a shot
        { kind: 'gunman', x: 656, y: 80, face: 1, patrol: [632, 680], turnEvery: 0 },
      ],
      items: [],
      props: [],
      prompt: 'CLIMB. SLOW TIME WHEN THEY AIM',
    },
    // 4-2 storey 1, safe intro to the parry thug (new type, template A floor): he faces the entry, three thugs behind
    // him. Solution: a frontal slash bounces, so roll through him (or wait out his swing) and slash his back, then
    // the thugs; the way up is the ladder of ledges back at the entry.
    {
      id: '4-2', room: 't2',
      box: { x0: 0, y0: 440, x1: 784, y1: 640 },
      entry: { x: 32, y: 632 },
      gate: { tx: 1, ty: 61, tw: 21, th: 1 },
      next: { x0: 8, y0: 440, x1: 176, y1: 486 },
      enemies: [
        { kind: 'parry', x: 304, y: 632, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'thug', x: 440, y: 632, face: 1, patrol: null, turnEvery: 3 },
        { kind: 'thug', x: 568, y: 632, face: -1, patrol: [520, 640], turnEvery: 0 },
        { kind: 'thug', x: 704, y: 632, face: 1, patrol: null, turnEvery: 4 },
      ],
      items: [],
      props: [],
      prompt: 'HE PARRIES. ROLL BEHIND HIM',
    },
    // 4-3 storey 2, doors as weapons (template C with shop doors): a brute and a thug stand right behind two doors,
    // a gunman between, a second brute and a gunman on the ledges up to storey 3. Solution: slash each door open into
    // whoever is behind it, deflect the gunmen, bottle-free brute = get behind him.
    {
      id: '4-3', room: 't2',
      box: { x0: 0, y0: 300, x1: 784, y1: 500 },
      entry: { x: 196, y: 488 },
      gate: { tx: 81, ty: 43, tw: 15, th: 1 },
      next: { x0: 648, y0: 300, x1: 768, y1: 342 },
      enemies: [
        { kind: 'brute', x: 344, y: 488, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'gunman', x: 472, y: 488, face: 1, patrol: null, turnEvery: 3 },
        { kind: 'thug', x: 584, y: 488, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'brute', x: 648, y: 488, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'gunman', x: 708, y: 448, face: -1, patrol: null, turnEvery: 0 },
      ],
      items: [],
      props: [{ kind: 'sign', x: 460, y: 432, w: 26, h: 12 }, 
        { kind: 'door', tx: 40, ty: 57, th: 4, face: 1 },
        { kind: 'door', tx: 70, ty: 57, th: 4, face: 1 },
      ],
      prompt: 'SLASH THE DOOR INTO HIM',
    },
    // 4-4 storey 3, shotgunners and a turret: a ceiling turret covers the middle of the floor, two shotgunners, a
    // thug, and a gunman on the ledge up to storey 4. Solution: slash the breaker by the entry to kill the turret (or
    // roll its shot), roll the spreads, deflect the gunman.
    {
      id: '4-4', room: 't2',
      box: { x0: 0, y0: 160, x1: 784, y1: 352 },
      entry: { x: 632, y: 344 },
      gate: { tx: 1, ty: 25, tw: 21, th: 1 },
      next: { x0: 8, y0: 160, x1: 176, y1: 198 },
      enemies: [
        { kind: 'shotgunner', x: 520, y: 344, face: -1, patrol: null, turnEvery: 3 },
        { kind: 'thug', x: 432, y: 344, face: -1, patrol: [400, 464], turnEvery: 0 },
        { kind: 'shotgunner', x: 256, y: 344, face: 1, patrol: null, turnEvery: 0 },
        { kind: 'gunman', x: 136, y: 264, face: 1, patrol: null, turnEvery: 3 },
        { kind: 'thug', x: 56, y: 344, face: 1, patrol: null, turnEvery: 4 },
        { kind: 'turret', id: 'tu44', x: 360, y: 216, face: -1 },
      ],
      items: [],
      props: [{ kind: 'sign', x: 508, y: 292, w: 26, h: 12 },
        { kind: 'breaker', x: 600, y: 344, links: ['tu44'] },
      ],
    },
    // 4-5 storey 4, everyone, choose the order (combination): one of every enemy type along the top floor. Solution is
    // the player's; the open ceiling gives room to jump the brute and the parry thug.
    {
      id: '4-5', room: 't2',
      box: { x0: 0, y0: 24, x1: 840, y1: 216 },
      entry: { x: 196, y: 200 },
      gate: { tx: 96, ty: 20, tw: 2, th: 5 },
      next: { x0: 784, y0: 120, x1: 832, y1: 200 },
      enemies: [
        { kind: 'thug', x: 304, y: 200, face: 1, patrol: null, turnEvery: 3 },
        { kind: 'gunman', x: 384, y: 200, face: 1, patrol: null, turnEvery: 3.5 },
        { kind: 'brute', x: 472, y: 200, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'shotgunner', x: 560, y: 200, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'parry', x: 648, y: 200, face: -1, patrol: [624, 704], turnEvery: 0 },
        { kind: 'gunman', x: 744, y: 200, face: -1, patrol: null, turnEvery: 0 },
      ],
      items: [],
      props: [],
    },
    // 4-6 breather (template G): the lift shaft, no enemies, no gate. Wall-jump up the shaft to the top landing.
    {
      id: '4-6', room: 't2',
      box: { x0: 600, y0: 24, x1: 960, y1: 640 },
      entry: { x: 776, y: 200 },
      next: { x0: 944, y0: 64, x1: 960, y1: 104 },
      enemies: [],
      items: [],
      props: [],
      prompt: 'WALL-JUMP UP THE LIFT SHAFT', // breather: say where to go (fun check got lost)
    },
    // 4-7 Jade Hall, table hopping (template E, two routes: over the tables or along the floor): kitchen steam
    // between the first two tables hides Kit from the table gunman. Solution: hop table to table under the steam's
    // cover, deflect the far gunman, roll the shotgunner by the door.
    {
      id: '4-7', room: 't3',
      box: { x0: 0, y0: 32, x1: 560, y1: 264 },
      entry: { x: 32, y: 256 },
      gate: { tx: 69, ty: 4, tw: 1, th: 28 },
      next: { x0: 560, y0: 32, x1: 600, y1: 256 },
      enemies: [
        { kind: 'thug', x: 192, y: 232, face: 1, patrol: null, turnEvery: 3 },
        { kind: 'thug', x: 272, y: 256, face: -1, patrol: [240, 304], turnEvery: 0 },
        { kind: 'gunman', x: 352, y: 232, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'brute', x: 432, y: 256, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'gunman', x: 512, y: 232, face: -1, patrol: null, turnEvery: 3 },
        { kind: 'shotgunner', x: 548, y: 256, face: -1, patrol: null, turnEvery: 0 },
      ],
      items: [{ kind: 'bottle', x: 56, y: 256 }],
      props: [
        { kind: 'steam', x: 288, y: 176, w: 24, h: 80, on: 2, off: 1.5 },
      ],
    },
    // 4-8 set piece, the vault alarm (template F door arena, one per floor): two lookouts on the balcony, a thug and a
    // brute on the floor, and the vault door at the far end with a parry thug and a thug behind it (`wave: 2`: if the
    // engine supports waves they wait behind the door until the first four are down). Solution: deflect the balcony,
    // get behind the brute, then slash the vault door into the pair behind it.
    {
      id: '4-8', room: 't3', alarm: true,
      box: { x0: 552, y0: 32, x1: 1040, y1: 264 },
      entry: { x: 576, y: 256 },
      gate: { tx: 129, ty: 4, tw: 1, th: 28 },
      next: { x0: 1040, y0: 32, x1: 1128, y1: 96 },
      enemies: [
        { kind: 'thug', x: 696, y: 256, face: 1, patrol: [672, 744], turnEvery: 0 },
        { kind: 'gunman', x: 760, y: 160, face: 1, patrol: null, turnEvery: 3 },
        { kind: 'gunman', x: 904, y: 160, face: 1, patrol: null, turnEvery: 0 },
        { kind: 'brute', x: 840, y: 256, face: -1, patrol: null, turnEvery: 0 },
        { kind: 'parry', x: 992, y: 256, face: -1, patrol: null, turnEvery: 0, wave: 2 },
        { kind: 'thug', x: 1016, y: 256, face: -1, patrol: null, turnEvery: 0, wave: 2 },
      ],
      items: [],
      props: [
        { kind: 'door', tx: 121, ty: 28, th: 4, face: 1 },
      ],
      prompt: 'ALARM! MORE WAIT BEHIND THE FAR DOOR',
    },
  ],
};
