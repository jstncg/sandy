// District art for rooms k1..kN. Owned by this district's builder (docs/DISTRICT-BUILD.md).
// Until it is built, rooms use the default dressing from dress.js.
import { dressRoom } from './dress.js';

export function dress(room, id) {
  return dressRoom(room, 'skyline', { seed: id.charCodeAt(1) * 13 + id.charCodeAt(0) });
}
