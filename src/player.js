// Emberhold — the warden. The player character: walks the shelter, chops,
// carries wood to the fire, searches the crates, patches the walls, holds
// the doors and runs into the cold for what falls from the sky. Pure
// logic: input is an object, no DOM, so the harness can play it too.
import { CONFIG, clamp, rand } from './state.js';
import {
  WOOD_PILE_X, FIRE_X, CRATE_X, DOOR_L, DOOR_R, REACH, WALK_MIN, WALK_MAX,
  near, isOutside,
} from './world.js';

export function createWarden() {
  // Edge-detected action input, fed by main each frame.
  const input = { move: 0, actHeld: false, actQueued: false };
  let lastAct = false;
  const fx = [];   // this-step events for the renderer and audio: {kind, x}

  function queueAct() { input.actQueued = true; }

  function update(s, dt) {
    fx.length = 0;
    const p = s.player;
    const pressing = input.actHeld;
    const pressed = input.actQueued && !lastAct;
    lastAct = input.actQueued;
    input.actQueued = false;

    // Walk. The move axis is -1..1 from keys or touch buttons.
    if (s.phase === 'day' || s.phase === 'night') {
      p.x = clamp(p.x + input.move * CONFIG.walkSpeed * dt, WALK_MIN, WALK_MAX);
      if (input.move > 0.1) p.dir = 1;
      else if (input.move < -0.1) p.dir = -1;
    }
    p.cool = Math.max(0, p.cool - dt);
    const outside = isOutside(p.x);
    p.outside = outside;

    // The cold outside at night: the price of a drop left in the snow.
    if (outside && s.phase === 'night' && s.warmth > 0) {
      s.warmth = clamp(s.warmth - CONFIG.outsideCold * dt, 0, 100);
    }

    const canAct = (s.phase === 'day' || s.phase === 'night') && !s.paused;

    // 1) Raid at a door: push back.
    if (canAct && s.activeRaid && pressing && p.cool <= 0) {
      const doorX = s.activeRaid.side === 'L' ? DOOR_L : DOOR_R;
      if (near(p.x, doorX, REACH + 20)) {
        holdRaid(s);
        p.cool = 0.3;
        fx.push({ kind: 'hold', x: doorX });
        return { outside, fx };
      }
    }

    // 2) Catch what fell: drop or flare, at its spot in the world.
    if (canAct && s.catchEvent && pressed && near(p.x, s.catchEvent.x, REACH + 30)) {
      fx.push({ kind: 'catch', x: s.catchEvent.x });
      return { outside, fx, caught: s.catchEvent.kind };
    }

    // 3) Chase the thief off the crates.
    if (canAct && s.activeThief && pressed && near(p.x, CRATE_X, REACH + 30)) {
      fx.push({ kind: 'scare', x: CRATE_X });
      return { outside, fx, scared: true };
    }

    // 4) Fire: dump carried logs.
    if (canAct && p.carrying > 0 && near(p.x, FIRE_X, REACH + 10) && pressed) {
      const gain = p.carrying * CONFIG.logFire;
      const room = CONFIG.fireCap - s.fire;
      const real = Math.min(gain, room);
      s.fire += real;
      s.stats.logsCarried += p.carrying;
      fx.push({ kind: 'dump', x: FIRE_X, n: p.carrying });
      p.carrying = 0;
      return { outside, fx, fed: real };
    }

    // 5) Wood pile: chop swings fill the arms.
    if (canAct && p.carrying < CONFIG.carryMax && near(p.x, WOOD_PILE_X, REACH) && pressing && p.cool <= 0) {
      p.cool = CONFIG.chopCooldown;
      p.swingT += 1;
      fx.push({ kind: 'chop', x: WOOD_PILE_X, swing: p.swingT });
      if (p.swingT >= CONFIG.chopSwings) {
        p.swingT = 0;
        p.carrying += 1;
        fx.push({ kind: 'log', x: WOOD_PILE_X });
      }
      return { outside, fx, chopped: p.swingT };
    }

    // 6) Crates: search for scrap and food.
    if (canAct && p.carrying === 0 && near(p.x, CRATE_X, REACH) && pressed && p.cool <= 0) {
      p.cool = CONFIG.crateCooldown;
      s.resources.scrap += 1;
      s.stats.scrapGained += 1;
      const bonus = rand(s) < 0.3 ? 1 : 0;
      s.resources.food += bonus;
      fx.push({ kind: 'crate', x: CRATE_X, food: bonus });
      return { outside, fx, scavenged: true, food: bonus };
    }

    // 7) Walls: patch the side that needs it.
    if (canAct && s.walls < 100 && s.resources.scrap >= CONFIG.repairCost && pressed && p.cool <= 0) {
      const leftSide = p.x < FIRE_X;
      const wallX = leftSide ? DOOR_L + 40 : DOOR_R - 40;
      if (near(p.x, wallX, REACH + 40)) {
        s.resources.scrap -= CONFIG.repairCost;
        s.walls = clamp(s.walls + CONFIG.repairAmount, 0, 100);
        p.cool = 0.5;
        fx.push({ kind: 'patch', x: wallX });
        return { outside, fx, patched: CONFIG.repairAmount };
      }
    }

    return { outside, fx };
  }

  return { update, queueAct, input, fx };
}

import { holdRaid } from './systems/events.js';
