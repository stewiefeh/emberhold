// Emberhold — night events: the plan made at dusk, and what happens when
// each one falls due. Raiders, thieves and weather are things that happen
// to you; supply drops and fire flares are things you can catch.
import { CONFIG, clamp, derive, rand } from '../state.js';

// Called at dusk. Also decides the night's weather.
export function planNight(s) {
  const n = s.night;
  const roll = rand(s);
  if (n >= 3 && roll < 0.22) s.weather = 'coldsnap';
  else if (n >= 2 && roll < 0.40) s.weather = 'storm';
  else s.weather = 'clear';

  const plan = [];
  if (n >= 2 && rand(s) < Math.min(0.65, 0.15 + n * 0.07)) {
    plan.push({ kind: 'raid', t: 20 + rand(s) * 40, done: false });
  }
  if (n >= 4 && rand(s) < 0.3) {
    plan.push({ kind: 'thief', t: 30 + rand(s) * 50, done: false });
  }
  if (rand(s) < 0.55) {
    plan.push({ kind: 'drop', t: 10 + rand(s) * 60, done: false });
  }
  if (rand(s) < 0.4) {
    plan.push({ kind: 'flare', t: 15 + rand(s) * 70, done: false });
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

// A catch event opens a window; resolveCatch closes it with the reward.
export function openCatchWindow(s, kind, elapsed) {
  s.catchEvent = { kind, until: elapsed + CONFIG.catchWindow };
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
    return { kind, text: 'The drop was caught: 8 scrap, 5 food.', scrap: 8, food: 5 };
  }
  if (kind === 'flare') {
    const gain = Math.min(15, CONFIG.fireCap - s.fire);
    s.fire += gain;
    s.warmth = clamp(s.warmth + 8, 0, 100);
    return { kind, text: `A flare of fat in the fire: +${Math.round(gain)} fuel, warmth steadies.`, fuel: gain };
  }
  return { kind, text: '' };
}

export function resolveRaid(s) {
  const d = derive(s);
  const breached = d.raidStrength > d.defense;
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
    strength: d.raidStrength, defense: d.defense };
}

export function resolveThief(s) {
  const take = Math.min(Math.floor(s.resources.scrap), 4 + Math.floor(s.night * 0.5));
  s.resources.scrap -= take;
  return { kind: 'thief', scrapLost: take };
}
