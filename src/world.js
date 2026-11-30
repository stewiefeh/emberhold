// Emberhold — the shelter world: one fixed side-view cutaway. World units
// map straight onto screen space (0..WORLD_W), so what you see is where
// you walk. No camera, no scrolling: the whole shelter is always visible.
export const WORLD_W = 1600;
export const GROUND_Y = 560;      // world y of the floor line
export const DOOR_L = 120;        // left doorway (to the cold outside)
export const DOOR_R = 1480;       // right doorway
export const INSIDE_L = 175;      // inside edge of the left palisade
export const INSIDE_R = 1425;     // inside edge of the right palisade
export const WOOD_PILE_X = 330;
export const FIRE_X = 800;
export const CRATE_X = 1180;
export const BED_X = 560;

// How far the warden may wander. Past a door is outside, where the cold
// bites and the good drops land.
export const WALK_MIN = 30;
export const WALK_MAX = WORLD_W - 30;

export const REACH = 70;          // interaction distance to a station

export function near(x, target, reach = REACH) {
  return Math.abs(x - target) <= reach;
}

export function isOutside(x) {
  return x < DOOR_L - 14 || x > DOOR_R + 14;
}
