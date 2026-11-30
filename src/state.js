// Emberhold — state model, tuning constants and the seeded RNG.
// Pure data and math only: nothing in here touches the DOM, so the
// headless test harness can import it directly.

export const CONFIG = {
  daySeconds: 75,
  nightSeconds: 100,
  crewFood: 2,
  maxCrew: 6,
  fireCap: 100,
  feedAmount: 10,
  fireDrainDay: 0.15,
  fireDrainNight: 0.25,
  fireDrainStorm: 1.6,
  warmthDayRate: 2.2,
  warmthNightRate: 3.0,
  coldClear: 20,
  coldSnap: 45,
  repairCost: 5,
  repairAmount: 15,
  insulationCosts: [8, 14, 22],
  exposureWarmth: 5,
  exposureChance: 0.25,
  catchWindow: 6,
};

export const TASKS = {
  scavenge: { label: 'Scavenge', scrap: 0.10, food: 0.06, stamina: 0.08, hint: 'Brings in scrap and food during the day.' },
  chop:     { label: 'Chop wood', fuel: 0.10, stamina: 0.10, hint: 'Turns a day into fuel for the fire.' },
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
    v: 1,
    seed: seed >>> 0,
    rngN: 0,
    night: 1,
    phase: 'day',
    phaseT: 0,
    paused: false,
    over: false,
    resources: { scrap: 6, food: 8, fuel: 10 },
    fire: 40,
    warmth: 70,
    walls: 60,
    insulation: 0,
    weather: 'clear',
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
    stats: { nightsSurvived: 0, scrapGained: 0, fuelBurned: 0, raidsSurvived: 0, dropsCaught: 0, crewLost: 0 },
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
  const storm = s.weather === 'storm';
  const ins = s.insulation;
  const nightTarget = intensity * 70 * (1 + ins * 0.1) + ins * 8 - cold * 0.5;
  const dayTarget = Math.min(100, 45 + intensity * 55);
  return {
    intensity,
    cold,
    storm,
    warmthTarget: s.phase === 'night' ? nightTarget : dayTarget,
    raidStrength: Math.round(s.night * 4 + 6),
    defense: Math.round(s.walls + intensity * 30),
    fireDrain: (s.phase === 'night' ? CONFIG.fireDrainNight : CONFIG.fireDrainDay)
      * (storm ? CONFIG.fireDrainStorm : 1),
  };
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
