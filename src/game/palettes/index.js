// Stage palettes for the pixelcore snap (?pc=1), by room id: m = stage 1, s = 2, k = 3, t = 4, boss = 5, sewer = 6.
// Each stage<N>.js is built by tools/pc-palette.mjs. A stage with no palette yet renders unsnapped.
import { PALETTE as STAGE1 } from './stage1.js'; // tools/build.mjs takes named exports only

const BY_STAGE = { 1: STAGE1 };
export function paletteFor(id) {
  const n = id === 'boss' ? 5 : id === 'sewer' ? 6 : ({ m: 1, s: 2, k: 3, t: 4 })[(id || '')[0]];
  return BY_STAGE[n] || null;
}
