// Emberhold — headless logic tests. The same simulation the browser runs,
// driven whole nights at a time, plus the warden's own body and hands.
// Run: node tests/logic.test.mjs
import assert from 'node:assert/strict';
import { CONFIG, newGame, derive, clamp, rand } from '../src/state.js';
import { feedFire, tickFire } from '../src/systems/fire.js';
import { tickProduction, dawnMeals } from '../src/systems/resources.js';
import { assignCrew, tickCrew, addCrew } from '../src/systems/crew.js';
import { planNight, tickNightEvents, resolveCatch, resolveRaid, holdRaid } from '../src/systems/events.js';
import { rivalNight } from '../src/systems/rivals.js';
import { step, beginNight, continueFromLedger } from '../src/loop.js';
import { createWarden } from '../src/player.js';
import { WOOD_PILE_X, FIRE_X, CRATE_X, DOOR_L, DOOR_R } from '../src/world.js';

const FIXED = 1 / 60;

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n    ' + e.message); process.exitCode = 1; }
}

// --- the world ---

test('new game starts with a lit fire, a warden at the fire and two crew on tasks', () => {
  const s = newGame(1234);
  assert.equal(s.fire, 40);
  assert.equal(s.crew.length, 2);
  assert.equal(s.crew[0].task, 'scavenge');
  assert.equal(s.crew[1].task, 'chop');
  assert.equal(s.player.x, FIRE_X);
  assert.equal(s.woodpile, 4);
});

test('feedFire moves logs from the woodpile into the fire', () => {
  const s = newGame(1);
  s.woodpile = 4;
  s.fire = 40;
  const gained = feedFire(s);
  assert.equal(gained, 28); // 4 logs x 7
  assert.equal(s.woodpile, 0);
  assert.equal(s.fire, 68);
  s.woodpile = 4;
  s.fire = 95;
  const capped = feedFire(s);
  assert.ok(capped <= 5, 'cap binds the fire, not the pile');
  assert.equal(s.fire, 100);
});

test('warmth target: full fire clears night, dead fire freezes', () => {
  const s = newGame(2); s.phase = 'night'; s.weather = 'clear'; s.insulation = 0;
  s.fire = 100;
  assert.ok(derive(s).warmthTarget > 50, 'full fire target ' + derive(s).warmthTarget);
  s.fire = 0;
  assert.ok(derive(s).warmthTarget < 0, 'dead fire target ' + derive(s).warmthTarget);
});

// --- the warden ---

test('the warden walks and stops at the edge of the world', () => {
  const s = newGame(3);
  const w = createWarden();
  w.input.move = -1;
  for (let i = 0; i < 600; i++) w.update(s, FIXED);
  assert.equal(s.player.x, 30); // WALK_MIN
  assert.ok(s.player.outside, 'past the door is outside');
});

test('chop cycle: three swings fell a log into the arms', () => {
  const s = newGame(4);
  s.player.x = WOOD_PILE_X;
  const w = createWarden();
  w.input.move = 0;
  w.input.actHeld = true;
  for (let i = 0; i < 7; i++) {
    w.queueAct();
    w.update(s, CONFIG.chopCooldown + 0.01);
  }
  assert.equal(s.player.carrying, 2, 'two logs after seven swing windows');
});

test('carried logs feed the fire at the fire pit', () => {
  const s = newGame(5);
  const w = createWarden();
  s.player.x = FIRE_X;
  s.player.carrying = 3;
  w.queueAct();
  const r = w.update(s, FIXED);
  assert.equal(r.fed, 3 * CONFIG.logFire);
  assert.equal(s.player.carrying, 0);
  assert.equal(s.stats.logsCarried, 3);
});

test('crates give scrap, walls take scrap', () => {
  const s = newGame(6);
  const w = createWarden();
  s.player.x = CRATE_X;
  w.queueAct();
  w.update(s, FIXED);
  assert.ok(s.resources.scrap >= 7, 'crate searched');
  s.player.x = DOOR_R - 40;
  const wallsBefore = s.walls;
  const scrapBefore = s.resources.scrap;
  w.update(s, 0.5); // the crate cooldown clears first
  w.queueAct();
  w.update(s, FIXED);
  assert.equal(s.walls, clamp(wallsBefore + CONFIG.repairAmount, 0, 100));
  assert.equal(s.resources.scrap, scrapBefore - CONFIG.repairCost);
});

test('holding the door adds pushes to an active raid', () => {
  const s = newGame(7);
  s.phase = 'night';
  s.activeRaid = { side: 'L', until: 999, holds: 0 };
  s.player.x = DOOR_L;
  const w = createWarden();
  w.input.actHeld = true;
  w.queueAct();
  w.update(s, FIXED);
  assert.equal(s.activeRaid.holds, 1);
});

// --- the loop ---

test('a night survived end to end keeps crew alive and builds a ledger', () => {
  const s = newGame(42);
  s.woodpile = 60;
  const hooks = { onLedger() {} };
  let guard = 0;
  while (s.phase === 'day' && guard++ < 6000) step(s, FIXED, hooks);
  assert.equal(s.phase, 'night');
  guard = 0;
  while (s.phase === 'night' && guard++ < 9000) {
    if (s.fire < 30 && s.woodpile > 0) feedFire(s);
    step(s, FIXED, hooks);
  }
  assert.equal(s.phase, 'ledger');
  assert.ok(s.lastLedger, 'ledger exists');
  assert.ok(s.crew.length > 0, 'crew alive');
});

test('five nights of sensible scripted play keep the crew alive', () => {
  const s = newGame(7);
  s.woodpile = 60;
  const hooks = { onLedger() {}, onRaid() {}, onCatchOpen() {} };
  for (let night = 0; night < 5 && !s.over; night++) {
    let guard = 0;
    while (s.phase === 'day' && guard++ < 6000) {
      step(s, FIXED, hooks);
      if (s.crew[0]) assignCrew(s, s.crew[0].id, 'scavenge');
      if (s.crew[1]) assignCrew(s, s.crew[1].id, 'chop');
    }
    guard = 0;
    while (s.phase === 'night' && guard++ < 9000) {
      if (s.fire < 30 && s.woodpile > 0) feedFire(s);
      step(s, FIXED, hooks);
    }
    if (s.phase === 'ledger') continueFromLedger(s);
  }
  assert.ok(!s.over, 'the shelter stands');
  assert.ok(s.crew.length > 0, 'crew alive after five nights');
  assert.ok(s.night >= 6, 'reached night six, at night ' + s.night);
});

test('determinism: the same seed produces the same night plan', () => {
  const a = newGame(99); const b = newGame(99);
  const pa = planNight(a); const pb = planNight(b);
  assert.deepEqual(pa, pb);
});

test('the night plan always sorts and stays inside the night window', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = newGame(seed * 13);
    const plan = planNight(s);
    for (let i = 1; i < plan.length; i++) assert.ok(plan[i].t >= plan[i - 1].t, 'sorted');
    for (const e of plan) assert.ok(e.t >= 0 && e.t < CONFIG.nightSeconds, 'inside the window');
  }
});

test('raids never invent resources: a breach only takes', () => {
  const s = newGame(11);
  s.resources.scrap = 10;
  s.resources.food = 10;
  s.walls = 5;
  s.fire = 0;
  const r = resolveRaid(s);
  assert.ok(r.breached);
  assert.ok(s.resources.scrap <= 10 && s.resources.food <= 10);
  assert.ok(r.scrapLost >= 0 && r.foodLost >= 0);
});

test('crew cap holds', () => {
  const s = newGame(12);
  for (let i = 0; i < 10; i++) addCrew(s);
  assert.equal(s.crew.length, CONFIG.maxCrew);
});

test('dawn meals: the pantry feeds until it cannot', () => {
  const s = newGame(13);
  s.crew = s.crew.slice(0, 2);
  s.resources.food = 10;
  const m = dawnMeals(s);
  assert.equal(m.eaten, 4);
  assert.ok(!m.starving);
  s.resources.food = 1;
  const m2 = dawnMeals(s);
  assert.ok(m2.starving);
});

console.log(`\n${passed} tests passed${process.exitCode ? ' (with failures)' : ''}`);
