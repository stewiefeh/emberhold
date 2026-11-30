// Emberhold — state model, tuning constants and the seeded RNG.
// Pure data and math only: nothing in here touches the DOM, so the
// headless test harness can import it directly.
import { FIRE_X } from './world.js';

export const CONFIG = {
  daySeconds: 75,
  nightSeconds: 100,
  crewFood: 2,
  maxCrew: 6,
  fireCap: 100,
  fireDrainDay: 0.08,
  fireDrainNight: 0.16,
  fireDrainStorm: 1.4,
  warmthDayRate: 2.2,
  warmthNightRate: 3.0,
  coldClear: 20,
  coldSnap: 45,
  repairCost: 2,        // scrap per patch, paid at the wall itself
  repairAmount: 14,
  insulationCosts: [8, 14, 22],
  exposureWarmth: 5,
  exposureChance: 0.2,
  catchWindow: 14,      // seconds a drop stays catchable on foot
  // The warden (the player character) and their physical actions.
  walkSpeed: 300,       // world units per second
  carryMax: 4,          // logs carried at once
  chopSwings: 3,        // swings to fell one log
  chopCooldown: 0.28,   // seconds between swings
  logFire: 7,           // fire gained per log carried to the fire
  crateCooldown: 0.4,   // seconds between crate searches
  outsideCold: 9,       // extra warmth drain per second while outside at night
  goalNight: 10,        // survive to the dawn of this night to win
  raidDuration: 16,     // seconds raiders work at a door
  raidHoldPower: 6,     // each push-back press weakens them by this
};

export const TASKS = {
  scavenge: { label: 'Scavenge', scrap: 0.10, food: 0.07, stamina: 0.08, hint: 'Brings in scrap and food during the day.' },
  chop:     { label: 'Chop wood', pile: 0.05, stamina: 0.10, hint: 'Grows the woodpile while you work.' },
  repair:   { label: 'Repair', scrap: -0.08, walls: 0.30, stamina: 0.09, hint: 'Spends scrap to raise the walls.' },
  rest:     { label: 'Rest', stamina: -1.4, hint: 'Recovers strength. Nights drain everyone.' },
};

export const CREW_NAMES = ['Mara', 'Odo', 'Tessa', 'Bram', 'Ivo', 'Wren', 'Sela', 'Garin', 'Nell', 'Josce'];
export const CREW_ROLES = ['forager', 'chopper', 'scout', 'mender'];

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rand(state) {
  const r = mulberry32((state.seed * 7919 + state.rngN * 104729) >>> 0);
  state.rngN = (state.rngN + 1) >>> 0;
  return r();
}

let crewIdCounter = 1;
export function makeCrew(name, role = 'forager') {
  return { id: 'c' + (crewIdCounter++), name, role, task: 'rest', stamina: 100, sick: false };
}

export function newGame(seed = (Date.now() % 1e9) >>> 0) {
  crewIdCounter = 1;
  const s = {
    v: 2,
    seed: seed >>> 0,
    rngN: 0,
    night: 1,
    phase: 'day',
    phaseT: 0,
    paused: false,
    over: false,
    victory: false,
    resources: { scrap: 6, food: 8 },
    woodpile: 4,
    fire: 40,
    warmth: 70,
    walls: 60,
    insulation: 0,
    weather: 'clear',
    player: { x: FIRE_X, dir: 1, carrying: 0, swingT: 0, cool: 0, actT: 0 },
    crew: [
      makeCrew(CREW_NAMES[0], 'forager'),
      makeCrew(CREW_NAMES[1], 'chopper'),
    ],
    feed: [],
    nightPlan: [],
    catchEvent: null,
    lastLedger: null,
    rivals: [
      { name: 'Halloran Mill', fortune: 62 },
      { name: 'The Fen Keep', fortune: 48 },
      { name: 'Ashcamp Nine', fortune: 55 },
    ],
    stats: { nightsSurvived: 0, scrapGained: 0, fuelBurned: 0, raidsSurvived: 0, dropsCaught: 0, crewLost: 0, logsCarried: 0 },
    nightStart: null,
    selectedCrew: null,
  };
  s.crew[0].task = 'scavenge';
  s.crew[1].task = 'chop';
  return s;
}

// Derived values every system and the UI agree on. Computed fresh on every
// read; never stored, so it never needs saving.
export function derive(s) {
  const intensity = clamp(s.fire / CONFIG.fireCap, 0, 1);
  const cold = s.weather === 'coldsnap' ? CONFIG.coldSnap : CONFIG.coldClear;
  const ins = s.insulation;
  const nightTarget = intensity * 70 * (1 + ins * 0.1) + ins * 8 - cold * 0.5;
  const dayTarget = Math.min(100, 45 + intensity * 55);
  const raidStrength = Math.round(s.night * 4 + 6);
  const defense = Math.round(s.walls + intensity * 30);
  const fireDrain = (s.phase === 'night' ? CONFIG.fireDrainNight : CONFIG.fireDrainDay)
    * (s.weather === 'storm' ? CONFIG.fireDrainStorm : 1);
  // What the coming night will burn out of the pile, in whole logs of fire.
  const nightFuelNeed = Math.round(fireDrain * CONFIG.nightSeconds * 0.75 / CONFIG.logFire * 0.75);
  return {
    intensity, cold, storm: s.weather === 'storm',
    warmthTarget: s.phase === 'night' ? nightTarget : dayTarget,
    raidStrength, defense, fireDrain, nightFuelNeed,
  };
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
