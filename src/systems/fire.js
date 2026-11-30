// Emberhold — the fire. The one rule the whole game hangs on.
import { CONFIG, clamp } from '../state.js';

// Move fuel from the woodpile into the fire. Returns the amount moved so the
// UI can float the exact number.
export function feedFire(s) {
  const room = CONFIG.fireCap - s.fire;
  const move = Math.min(CONFIG.feedAmount, room, s.resources.fuel);
  s.resources.fuel -= move;
  s.fire += move;
  return move;
}

// The fire burns faster when it burns high, which keeps a full fire honest:
// it is a reserve, not a set-and-forget meter.
export function tickFire(s, dt, drainPerSecond) {
  const burn = drainPerSecond * dt * (0.5 + 0.5 * (s.fire / CONFIG.fireCap));
  s.fire = clamp(s.fire - burn, 0, CONFIG.fireCap);
  s.stats.fuelBurned += burn;
  return burn;
}
