// Emberhold — the first-day guide. A checklist that checks itself off as
// the player actually does the things, gated to real actions, never timers.
import { CONFIG } from '../state.js';
import { WOOD_PILE_X, FIRE_X, CRATE_X, DOOR_L, DOOR_R, near } from '../world.js';

const KEY = 'emberhold.tutorial.v2';

function seen() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}
function markDone() {
  try { localStorage.setItem(KEY, '1'); } catch { /* ok */ }
}

// Each step: text shown, and done(s) reading live state. The warden starts
// at the fire, so step one is walking.
const STEPS = [
  { id: 'walk', text: 'Walk left to the wood pile (A / D or the arrows)' },
  { id: 'chop', text: 'Hold the action button to chop logs' },
  { id: 'carry', text: 'Carry them to the fire and feed it' },
  { id: 'crate', text: 'Search the crates on the right for scrap and food' },
  { id: 'night', text: 'Survive the night. Watch the fire.' },
];

export function createTutorial() {
  let active = !seen();
  let stage = 0;

  function stepDone(i, s) {
    const p = s.player;
    switch (i) {
      case 0: return !near(p.x, FIRE_X, 200) || near(p.x, WOOD_PILE_X, 90);
      case 1: return p.carrying > 0 || s.stats.logsCarried > 0;
      case 2: return s.stats.logsCarried > 0 || (s.fire > 45 && p.carrying === 0);
      case 3: return s.stats.scrapGained > 1;
      case 4: return s.phase === 'ledger' || s.phase === 'night';
      default: return false;
    }
  }

  // states: 'done' | 'now' | 'todo' per step.
  function tick(s, render) {
    if (!active || s.phase === 'gameover') { render(null); return; }
    // Advance past any steps already satisfied.
    while (stage < STEPS.length - 1 && stepDone(stage, s)) stage += 1;
    if (stage >= STEPS.length - 1 && s.phase === 'ledger') {
      active = false;
      markDone();
      render(null);
      return;
    }
    const states = STEPS.map((_, i) => (i < stage ? 'done' : i === stage ? 'now' : 'todo'));
    render({ steps: STEPS, states });
  }

  function skip() {
    active = false;
    markDone();
  }

  return { tick, skip, get active() { return active; } };
}
