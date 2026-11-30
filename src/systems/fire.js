// Emberhold — the fire. The one rule the whole game hangs on. Wood only
// becomes fire when a warden carries it there: the pile is a store, the
// fire is the thing that keeps you alive.
import { CONFIG, clamp } from '../state.js';

// Move logs from the woodpile into the fire. Returns the fire gained so
// the UI can float the exact number. (The warden's carried logs land here
// through their own action; this path is the quick-top-up for tests and
// helpers.)
export function feedFire(s) {
  const room = CONFIG.fireCap - s.fire;
  const gain = Math.min(CONFIG.logFire * 4, room, s.woodpile * CONFIG.logFire);
  const logs = Math.ceil(gain / CONFIG.logFire);
  s.woodpile = Math.max(0, s.woodpile - logs);
  s.fire = clamp(s.fire + gain, 0, CONFIG.fireCap);
  return gain;
}

// The fire burns faster when it burns high, which keeps a full fire honest:
// it is a reserve, not a set-and-forget meter.
export function tickFire(s, dt, drainPerSecond) {
  const burn = drainPerSecond * dt * (0.5 + 0.5 * (s.fire / CONFIG.fireCap));
  s.fire = clamp(s.fire - burn, 0, CONFIG.fireCap);
  s.stats.fuelBurned += burn;
  return burn;
}
