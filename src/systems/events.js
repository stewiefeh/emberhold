// Emberhold — night events as physical things in the world. Raiders arrive
// at a real door, a thief creeps to the crates, a drop lands in the snow
// outside. The warden runs to each one; nothing resolves from an armchair.
import { CONFIG, clamp, derive, rand } from '../state.js';
import { WORLD_W, DOOR_L, DOOR_R, CRATE_X, FIRE_X, WALK_MIN, WALK_MAX } from '../world.js';

// Called at dusk. Also decides the night's weather.
export function planNight(s) {
  const n = s.night;
  const roll = rand(s);
  if (n >= 3 && roll < 0.22) s.weather = 'coldsnap';
  else if (n >= 2 && roll < 0.40) s.weather = 'storm';
  else s.weather = 'clear';

  const plan = [];
  if (n >= 2 && rand(s) < Math.min(0.65, 0.15 + n * 0.07)) {
    plan.push({ kind: 'raid', t: 20 + rand(s) * 40, side: rand(s) < 0.5 ? 'L' : 'R', done: false, active: false, until: 0, holds: 0 });
  }
  if (n >= 4 && rand(s) < 0.3) {
    plan.push({ kind: 'thief', t: 30 + rand(s) * 40, done: false });
  }
  if (rand(s) < 0.55) {
    const outside = rand(s) < 0.5 ? WALK_MIN + rand(s) * 60 : WALK_MAX - 60 - rand(s) * 30;
    plan.push({ kind: 'drop', t: 8 + rand(s) * 50, x: outside, done: false });
  }
  if (rand(s) < 0.4) {
    plan.push({ kind: 'flare', t: 15 + rand(s) * 70, x: FIRE_X + (rand(s) < 0.5 ? -120 : 120), done: false });
  }
  plan.sort((a, b) => a.t - b.t);
  return plan;
}

// Advance the plan; return every event that came due this frame.
export function tickNightEvents(s, elapsed) {
  const due = [];
  for (const e of s.nightPlan) {
    if (!e.done && elapsed >= e.t) {
      e.done = true;
      due.push(e);
    }
  }
  return due;
}

// A catchable thing opens a window at a spot in the world.
export function openCatchWindow(s, kind, elapsed, x) {
  s.catchEvent = { kind, x, until: elapsed + CONFIG.catchWindow };
}

export function catchRemaining(s, elapsed) {
  if (!s.catchEvent) return 0;
  return Math.max(0, s.catchEvent.until - elapsed);
}

export function resolveCatch(s, kind) {
  s.catchEvent = null;
  if (kind === 'drop') {
    s.resources.scrap += 8;
    s.resources.food += 5;
    s.stats.dropsCaught += 1;
    return { kind, text: 'The drop was hauled inside: 8 scrap, 5 food.', scrap: 8, food: 5 };
  }
  if (kind === 'flare') {
    const gain = Math.min(15, CONFIG.fireCap - s.fire);
    s.fire += gain;
    s.warmth = clamp(s.warmth + 8, 0, 100);
    return { kind, text: `A flare of fat in the fire: +${Math.round(gain)} fuel, warmth steadies.`, fuel: gain };
  }
  return { kind, text: '' };
}

// The warden shoves at the raiders working the door. Returns true when a
// push landed.
export function holdRaid(s) {
  const e = s.activeRaid;
  if (!e) return false;
  e.holds += 1;
  return true;
}

export function resolveRaid(s, holdBonus = 0) {
  const d = derive(s);
  const defense = d.defense + holdBonus;
  const breached = d.raidStrength > defense;
  let scrapLost = 0;
  let foodLost = 0;
  let injured = null;
  if (breached) {
    scrapLost = Math.min(Math.floor(s.resources.scrap), Math.ceil(s.resources.scrap * 0.3) + 4);
    foodLost = Math.min(Math.floor(s.resources.food), Math.ceil(s.resources.food * 0.3) + 2);
    s.resources.scrap -= scrapLost;
    s.resources.food -= foodLost;
    const wounded = s.crew.filter((c) => !c.sick);
    if (wounded.length && rand(s) < 0.5) {
      injured = wounded[Math.floor(rand(s) * wounded.length)];
      injured.stamina = clamp(injured.stamina - 40, 0, 100);
    }
  } else {
    s.stats.raidsSurvived += 1;
  }
  s.walls = clamp(s.walls - (breached ? 18 : 10), 0, 100);
  return { kind: 'raid', breached, scrapLost, foodLost, injured: injured ? injured.name : null,
    strength: d.raidStrength, defense, holds: holdBonus > 0 };
}

// A thief works the crates until chased off or the night ends.
export function startThief(s) {
  s.activeThief = { stolen: 0, life: 0 };
  return s.activeThief;
}

// One step of thievery. Returns scrap taken this step (0 most steps).
export function tickThief(s, dt) {
  const t = s.activeThief;
  if (!t) return 0;
  t.life += dt;
  t.stealT = (t.stealT || 0) + dt;
  if (t.stealT >= 1.6) {
    t.stealT = 0;
    const take = Math.min(Math.floor(s.resources.scrap), 2);
    if (take > 0) { s.resources.scrap -= take; t.stolen += take; return take; }
  }
  return 0;
}

// Chased off: he drops half of what he took and flees.
export function scareThief(s) {
  const t = s.activeThief;
  if (!t) return null;
  s.activeThief = null;
  const dropped = Math.ceil(t.stolen / 2);
  s.resources.scrap += dropped;
  return { chased: true, dropped, kept: t.stolen - dropped };
}

// End of night: whatever the thief still holds is gone.
export function endThief(s) {
  const t = s.activeThief;
  s.activeThief = null;
  return t ? t.stolen : 0;
}
