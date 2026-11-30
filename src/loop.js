// Emberhold — the simulation loop. Fixed-timestep friendly: step() advances
// the world by dt seconds and is safe to call any number of times per frame.
// Pure logic, no DOM: the headless harness runs whole nights through here.
// The warden's body lives in player.js; the loop owns everything else.
import { CONFIG, clamp, derive, rand } from './state.js';
import { feedFire, tickFire } from './systems/fire.js';
import { tickProduction, dawnMeals } from './systems/resources.js';
import { tickCrew } from './systems/crew.js';
import {
  planNight, tickNightEvents, openCatchWindow, resolveCatch,
  resolveRaid, holdRaid, startThief, tickThief, scareThief, endThief,
} from './systems/events.js';
import { rivalNight } from './systems/rivals.js';

function snapshot(s) {
  return {
    warmth: s.warmth, fire: s.fire, walls: s.walls,
    scrap: s.resources.scrap, food: s.resources.food,
    fuelBurned: s.stats.fuelBurned,
    crew: s.crew.map((c) => c.id),
  };
}

export function beginNight(s, hooks) {
  s.phase = 'night';
  s.phaseT = 0;
  s.catchEvent = null;
  s.activeRaid = null;
  s.activeThief = null;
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
  s.activeRaid = null;
  s.activeThief = null;
  if (s.night > CONFIG.goalNight) {
    s.over = true;
    s.victory = true;
    s.phase = 'gameover';
    return true;
  }
  return true;
}

function moveWarmth(s, dt, rate, target) {
  const diff = target - s.warmth;
  const stepAmt = clamp(diff, -rate * dt, rate * dt);
  s.warmth = clamp(s.warmth + stepAmt, 0, 100);
}

// Night events become physical things. The loop starts them; player.js and
// main.js finish them with the warden's hands.
function resolveNightEvent(s, e, hooks) {
  switch (e.kind) {
    case 'raid':
      e.active = true;
      e.until = s.phaseT + CONFIG.raidDuration;
      e.holds = 0;
      s.activeRaid = e;
      if (hooks && hooks.onRaidStart) hooks.onRaidStart(s, e);
      return null;
    case 'thief':
      s.activeThief = startThief(s);
      if (hooks && hooks.onThief) hooks.onThief(s, e);
      return null;
    case 'drop':
    case 'flare':
      openCatchWindow(s, e.kind, s.phaseT, e.x);
      if (hooks && hooks.onCatchOpen) hooks.onCatchOpen(s, e.kind, e.x);
      return null;
    default:
      return null;
  }
}

function endNight(s, hooks) {
  const start = s.nightStart;

  // A raid still raging at dawn is settled with whatever holds were put in.
  let raid = null;
  if (s.activeRaid) {
    raid = resolveRaid(s, s.activeRaid.holds * CONFIG.raidHoldPower);
    if (hooks && hooks.onRaid) hooks.onRaid(s, raid);
    s.activeRaid = null;
  } else {
    for (const e of s.nightPlan) {
      if (e.kind === 'raid' && e.done && e.active) {
        raid = resolveRaid(s, e.holds * CONFIG.raidHoldPower);
        if (hooks && hooks.onRaid) hooks.onRaid(s, raid);
      }
    }
  }
  const thiefKept = endThief(s);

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
  const thisNightBreached = !!(raid && raid.breached);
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
    raid,
    thiefKept,
    deaths: deaths.map((d) => d.name),
    rivalEntries,
  };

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
    resolveNightEvent(s, e, hooks);
  }

  // The raid wears at the door until dawn or defeat.
  if (s.activeRaid && s.phaseT >= s.activeRaid.until) {
    const r = resolveRaid(s, s.activeRaid.holds * CONFIG.raidHoldPower);
    if (hooks && hooks.onRaid) hooks.onRaid(s, r);
    s.activeRaid = null;
  }

  // The thief works the crates until chased off.
  if (s.activeThief) {
    const took = tickThief(s, dt);
    if (took && hooks && hooks.onTheft) hooks.onTheft(s, took);
  }

  if (s.catchEvent && s.phaseT > s.catchEvent.until) {
    const missed = s.catchEvent.kind;
    s.catchEvent = null;
    if (hooks && hooks.onCatchMissed) hooks.onCatchMissed(s, missed);
  }
  if (s.phaseT >= CONFIG.nightSeconds) endNight(s, hooks);
}

export { resolveCatch, holdRaid, scareThief };
