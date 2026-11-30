// Emberhold — headless logic tests. The same simulation the browser runs,
// driven whole nights at a time. Run: node tests/logic.test.mjs
import assert from 'node:assert/strict';
import { CONFIG, newGame, derive, clamp, rand } from '../src/state.js';
import { feedFire, tickFire } from '../src/systems/fire.js';
import { tickProduction, dawnMeals } from '../src/systems/resources.js';
import { assignCrew, tickCrew, addCrew } from '../src/systems/crew.js';
import { planNight, tickNightEvents, resolveCatch, resolveRaid, resolveThief } from '../src/systems/events.js';
import { rivalNight } from '../src/systems/rivals.js';
import { step, beginNight, continueFromLedger } from '../src/loop.js';

const FIXED = 1 / 60;

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n    ' + e.message); process.exitCode = 1; }
}

test('new game starts with a lit fire and two crew on tasks', () => {
  const s = newGame(1234);
  assert.equal(s.fire, 40);
  assert.equal(s.crew.length, 2);
  assert.equal(s.crew[0].task, 'scavenge');
  assert.equal(s.crew[1].task, 'chop');
});

test('feedFire moves at most 10 fuel and respects caps', () => {
  const s = newGame(1);
  s.resources.fuel = 4;
  assert.equal(feedFire(s), 4);
  assert.equal(s.resources.fuel, 0);
  s.resources.fuel = 200; s.fire = 95;
  assert.equal(feedFire(s), 5); // fire cap, not the pile, binds
  assert.equal(s.fire, 100);
});

test('warmth target: full fire clears night, dead fire freezes', () => {
  const s = newGame(2); s.phase = 'night'; s.weather = 'clear'; s.insulation = 0;
  s.fire = 100;
  assert.ok(derive(s).warmthTarget > 50, 'full fire target ' + derive(s).warmthTarget);
  s.fire = 0;
  assert.ok(derive(s).warmthTarget < 0, 'dead fire target ' + derive(s).warmthTarget);
});

test('a night survived end to end keeps crew alive and builds a ledger', () => {
  const s = newGame(42);
  const hooks = { onLedger() {} };
  // Day: gather.
  let guard = 0;
  while (s.phase === 'day' && guard++ < 6000) step(s, FIXED, hooks);
  assert.equal(s.phase, 'night');
  // Night: keep the fire fed.
  guard = 0;
  while (s.phase === 'night' && guard++ < 3000) {
    if (s.fire < 30 && s.resources.fuel > 0) feedFire(s);
    step(s, FIXED, hooks);
  }
  assert.equal(s.phase, 'ledger');
  assert.ok(s.lastLedger, 'ledger exists');
  assert.equal(s.crew.length, 2, 'no deaths on night one');
  assert.equal(s.lastLedger.night, 1);
  assert.ok(continueFromLedger(s));
  assert.equal(s.night, 2);
  assert.equal(s.phase, 'day');
});

test('five nights of sensible play end with a living crew', () => {
  const s = newGame(7);
  const hooks = { onLedger() {}, onCatchOpen() {}, onCatchMissed() {} };
  for (let night = 0; night < 5; night++) {
    let guard = 0;
    while (s.phase === 'day' && guard++ < 6000) step(s, FIXED, hooks);
    // Assign: one scavenger, one chopper, the rest repair or rest.
    s.crew.forEach((c, i) => assignCrew(s, c.id, ['scavenge', 'chop', 'repair', 'rest'][i % 4]));
    guard = 0;
    while ((s.phase === 'night' || s.phase === 'day') && guard++ < 20000) {
      if (s.fire < 40 && s.resources.fuel > 0) feedFire(s);
      if (s.walls < 50 && s.resources.scrap >= CONFIG.repairCost) {
        s.resources.scrap -= CONFIG.repairCost; s.walls += CONFIG.repairAmount;
      }
      if (s.phase === 'night' && s.catchEvent) resolveCatch(s, s.catchEvent.kind);
      step(s, FIXED, hooks);
      if (s.phase === 'ledger') { continueFromLedger(s); break; }
      if (s.phase === 'gameover') break;
    }
    if (s.phase === 'gameover') break;
  }
  assert.ok(s.stats.nightsSurvived >= 4, 'survived ' + s.stats.nightsSurvived + ' nights');
  assert.ok(s.crew.length > 0, 'crew alive');
});

test('raid resolution never invents resources', () => {
  const s = newGame(9);
  s.resources.scrap = 10; s.walls = 0; s.fire = 0; // worst defense
  const r = resolveRaid(s);
  assert.ok(r.breached);
  assert.ok(s.resources.scrap >= 0 && s.resources.food >= 0);
  assert.ok(s.walls < 60);
});

test('dawn meal with an empty pantry starves', () => {
  const s = newGame(11);
  s.resources.food = 0;
  const m = dawnMeals(s);
  assert.ok(m.starving);
  assert.ok(s.crew.some((c) => c.stamina < 100));
});

test('night plan always covers its window and sorts by time', () => {
  const s = newGame(13);
  for (let i = 0; i < 50; i++) {
    s.rngN = i * 7;
    const plan = planNight(s);
    for (let j = 1; j < plan.length; j++) assert.ok(plan[j].t >= plan[j - 1].t);
    for (const e of plan) assert.ok(e.t > 0 && e.t < CONFIG.nightSeconds, 'event at ' + e.t);
  }
});

test('rival feed grows and fortunes stay in range', () => {
  const s = newGame(17);
  const before = s.feed.length;
  rivalNight(s, false);
  rivalNight(s, true);
  assert.ok(s.feed.length >= before + 6);
  for (const r of s.rivals) assert.ok(r.fortune >= 0 && r.fortune <= 100);
});

test('determinism: same seed, same plan, same ledger numbers', () => {
  const run = (seed) => {
    const s = newGame(seed);
    const hooks = { onLedger() {} };
    let guard = 0;
    while (s.phase === 'day' && guard++ < 5000) step(s, FIXED, hooks);
    while (s.phase === 'night' && guard++ < 9000) { if (s.fire < 35 && s.resources.fuel > 0) feedFire(s); step(s, FIXED, hooks); }
    return { warmth: Math.round(s.warmth), burn: Math.round(s.stats.fuelBurned), plan: s.nightPlan.map((e) => e.kind + '@' + Math.round(e.t)).join(',') };
  };
  const a = run(777), b = run(777);
  assert.deepEqual(a, b, JSON.stringify(a) + ' vs ' + JSON.stringify(b));
});

test('addCrew respects the cap', () => {
  const s = newGame(19);
  for (let i = 0; i < 10; i++) addCrew(s);
  assert.equal(s.crew.length, CONFIG.maxCrew);
});

test('rand is serializable: counter travel reproduces draws', () => {
  const a = newGame(23); a.rngN = 5;
  const draws = [rand(a), rand(a), rand(a)];
  const b = newGame(23); b.rngN = 5;
  const draws2 = [rand(b), rand(b), rand(b)];
  assert.deepEqual(draws, draws2);
});

console.log(`\n${passed} tests passed${process.exitCode ? ', WITH FAILURES' : ''}`);
