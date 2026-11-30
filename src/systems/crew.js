// Emberhold — the crew: assignment, stamina, sickness.
import { CONFIG, TASKS, CREW_NAMES, CREW_ROLES, clamp, makeCrew, rand } from '../state.js';

export function crewByName(s, id) {
  return s.crew.find((c) => c.id === id) || null;
}

export function assignCrew(s, id, task) {
  const c = crewByName(s, id);
  if (c && TASKS[task]) {
    c.task = task;
    return true;
  }
  return false;
}

export function addCrew(s, name) {
  if (s.crew.length >= CONFIG.maxCrew) return null;
  const nm = name || CREW_NAMES[(s.crew.length + s.night * 3) % CREW_NAMES.length];
  const role = CREW_ROLES[(s.crew.length + s.night) % CREW_ROLES.length];
  const c = makeCrew(nm, role);
  c.task = 'rest';
  s.crew.push(c);
  return c;
}

// Nights drain everyone; cold nights drain faster. A crew member whose
// stamina runs out works at nothing until they recover past 10.
export function tickCrew(s, dt, isNight, warmth) {
  for (const c of s.crew) {
    const task = TASKS[c.task] || TASKS.rest;
    if (c.stamina < 10) {
      // Collapsed: recovers slowly, produces nothing, does no night work.
      c.stamina = clamp(c.stamina + 1.1 * dt, 0, 100);
      continue;
    }
    if (task.stamina < 0) {
      c.stamina = clamp(c.stamina - task.stamina * dt, 0, 100);
    } else {
      c.stamina = clamp(c.stamina - task.stamina * dt, 0, 100);
    }
    if (isNight) c.stamina = clamp(c.stamina - 0.05 * dt, 0, 100);
    if (warmth < 15) c.stamina = clamp(c.stamina - 0.15 * dt, 0, 100);
  }
}

export function crewWorkFactor(c) {
  if (c.stamina < 10) return 0;
  return c.sick ? 0.5 : 1;
}
