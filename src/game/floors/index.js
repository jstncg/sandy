// The six floors, in order (6 = the sewers, the Ronin). Each floor<N>.js exports FLOOR (docs/ZONES-SPEC.md section 1).
// `?testfloors` swaps in the engine's small fixture floors (floors/test/) that tools/e2e-zones.mjs is written against.
import { FLOOR as FLOOR1 } from './floor1.js';
import { FLOOR as FLOOR2 } from './floor2.js';
import { FLOOR as FLOOR3 } from './floor3.js';
import { FLOOR as FLOOR4 } from './floor4.js';
import { FLOOR as FLOOR5 } from './floor5.js';
import { FLOOR as FLOOR6 } from './floor6.js';
import { TRAINING } from './training.js';
import { FLOOR as T1 } from './test/floor1.js';
import { FLOOR as T2 } from './test/floor2.js';
import { FLOOR as T3 } from './test/floor3.js';
import { FLOOR as T4 } from './test/floor4.js';
import { FLOOR as T5 } from './test/floor5.js';

const TEST = typeof location !== 'undefined' && new URLSearchParams(location.search).has('testfloors');
export const FLOORS = TEST ? [T1, T2, T3, T4, T5] : [FLOOR1, FLOOR2, FLOOR3, FLOOR4, FLOOR5, FLOOR6];
export { TRAINING }; // floor 0 (training.js): outside FLOORS, so stage numbers and leaderboard boards stay 1-6
