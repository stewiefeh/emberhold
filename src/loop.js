// Emberhold — the simulation loop. Fixed-timestep friendly: step() advances
// the world by dt seconds and is safe to call any number of times per frame.
// Pure logic, no DOM: the headless harness runs whole nights through here.
import { CONFIG, clamp, derive, rand } from './state.js';
import { feedFire, tickFire } from './systems/fire.js';
import { tickProduction, dawnMeals } from './systems/resources.js';
import { tickCrew } from './systems/crew.js';
import {
  planNight, tickNightEvents, openCatchWindow, resolveCatch,
  resolveRaid, resolveThief,
} from './systems/events.js';
import { rivalNight } from './systems/rivals.js';

function snapshot(s) {
  return {
    warmth: s.warmth, fire: s.fire, walls: s.walls,
    scrap: s.resources.scrap, food: s.resources.food, fuel: s.resources.fuel,
    fuelBurned: s.stats.fuelBurned,
    crew: s.crew.map((c) => c.id),
  };
}

export function beginNight(s, hooks) {
  s.phase = 'night';
  s.phaseT = 0;
  s.catchEvent = null;
  s.nightPlan = planNight(s);
  s.nightStart = snapshot(s);
  if (hooks && hooks.onNightStart) hooks.onNightStart(s);
}

export function continueFromLedger(s) {
  if (s.phase !== 'ledger') return false;
  s.night += 1;
  s.phase = 'day';
  s.phaseT = 0;
  s.weather = 'clear';
  s.catchEvent = null;
  return true;
}

function moveWarmth(s, dt, rate, target) {
  const diff = target - s.warmth;
  const stepAmt = clamp(diff, -rate * dt, rate * dt);
  s.warmth = clamp(s.warmth + stepAmt, 0, 100);
}

function resolveNightEvent(s, e, hooks) {
  switch (e.kind) {
    case 'raid': {
      const r = resolveRaid(s);
      if (hooks && hooks.onRaid) hooks.onRaid(s, r);
      return r;
    }
    case 'thief': {
      const t = resolveThief(s);
      if (hooks && hooks.onEvent) hooks.onEvent(s, t);
      return t;
    }
    case 'drop':
    case 'flare':
      openCatchWindow(s, e.kind, s.phaseT);
      if (hooks && hooks.onCatchOpen) hooks.onCatchOpen(s, e.kind);
      return null;
    default:
      return null;
  }
}

function endNight(s, hooks) {
  const start = s.nightStart;
  const meals = dawnMeals(s);

  // Exposure: a shelter that ended the night below the cold line takes its
  // chances with every soul in it.
  const deaths = [];
  if (s.warmth < CONFIG.exposureWarmth) {
    const survivors = [];
    for (const c of s.crew) {
      const chance = CONFIG.exposureChance * (c.sick ? 2 : 1);
      if (rand(s) < chance) deaths.push(c);
      else survivors.push(c);
    }
    if (deaths.length) {
      s.stats.crewLost += deaths.length;
      s.crew = survivors;
      for (const d of deaths) {
        s.feed.push({ night: s.night, who: 'The shelter', text: `${d.name} did not wake with the sun. The fire was too small.` });
      }
    }
  }

  // Rivals react to whether YOUR walls held this very night.
  const thisNightBreached = s.nightPlan.some((e) => e.kind === 'raid' && e.done && e.result && e.result.breached);
  const rivalEntries = rivalNight(s, thisNightBreached);

  const ledger = {
    night: s.night,
    warmthStart: Math.round(start ? start.warmth : s.warmth),
    warmthEnd: Math.round(s.warmth),
    fireEnd: Math.round(s.fire),
    fuelBurned: Math.round(s.stats.fuelBurned - (start ? start.fuelBurned : 0)),
    scrapDelta: Math.round(s.resources.scrap - (start ? start.scrap : 0)),
    foodDelta: Math.round(s.resources.food - (start ? start.food : 0)),
    wallsEnd: Math.round(s.walls),
    meals,
    raid: null,
    deaths: deaths.map((d) => d.name),
    rivalEntries,
  };
  for (const e of s.nightPlan) {
    if (e.kind === 'raid' && e.done) ledger.raid = e.result || null;
  }

  s.stats.nightsSurvived += 1;
  s.lastLedger = ledger;
  s.phase = 'ledger';

  if (s.crew.length === 0) {
    s.over = true;
    s.phase = 'gameover';
    if (hooks && hooks.onGameOver) hooks.onGameOver(s, ledger);
    return;
  }
  if (hooks && hooks.onLedger) hooks.onLedger(s, ledger);
}

// One simulation step of dt seconds.
export function step(s, dt, hooks) {
  if (s.over || s.paused) return;
  if (s.phase !== 'day' && s.phase !== 'night') return;
  const d = derive(s);

  if (s.phase === 'day') {
    s.phaseT += dt;
    tickFire(s, dt, d.fireDrain);
    tickProduction(s, dt);
    tickCrew(s, dt, false, s.warmth);
    moveWarmth(s, dt, CONFIG.warmthDayRate, d.warmthTarget);
    if (s.phaseT >= CONFIG.daySeconds) beginNight(s, hooks);
    return;
  }

  // night
  s.phaseT += dt;
  tickFire(s, dt, d.fireDrain);
  tickCrew(s, dt, true, s.warmth);
  moveWarmth(s, dt, CONFIG.warmthNightRate, d.warmthTarget);

  for (const e of tickNightEvents(s, s.phaseT)) {
    const result = resolveNightEvent(s, e, hooks);
    if (result) e.result = result;
  }
  if (s.catchEvent && s.phaseT > s.catchEvent.until) {
    const missed = s.catchEvent.kind;
    s.catchEvent = null;
    if (hooks && hooks.onCatchMissed) hooks.onCatchMissed(s, missed);
  }
  if (s.phaseT >= CONFIG.nightSeconds) endNight(s, hooks);
}
