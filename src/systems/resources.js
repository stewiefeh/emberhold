// Emberhold — production during the day and the dawn meal. The crew are
// the slow background economy; the warden's hands are the fast one.
import { CONFIG, TASKS, clamp, rand } from '../state.js';
import { crewWorkFactor } from './crew.js';

export function tickProduction(s, dt) {
  if (s.phase !== 'day') return;
  for (const c of s.crew) {
    const task = TASKS[c.task];
    if (!task) continue;
    const f = crewWorkFactor(c);
    if (f === 0) continue;
    if (task.scrap > 0) {
      s.resources.scrap += task.scrap * f * dt;
      s.stats.scrapGained += task.scrap * f * dt;
    }
    if (task.food) s.resources.food += task.food * f * dt;
    if (task.pile) s.woodpile += task.pile * f * dt;
    if (task.walls) {
      const cost = -task.scrap * dt;
      if (s.resources.scrap >= cost) {
        s.resources.scrap -= cost;
        s.walls = clamp(s.walls + task.walls * f * dt, 0, 100);
      }
    }
  }
}

// Dawn: everyone eats. A short meal starves stamina and risks sickness.
export function dawnMeals(s) {
  const need = s.crew.length * CONFIG.crewFood;
  const eaten = Math.min(s.resources.food, need);
  s.resources.food -= eaten;
  const starving = eaten < need;
  const events = [];
  if (starving) {
    const short = need - eaten;
    for (const c of s.crew) {
      c.stamina = clamp(c.stamina - 30, 0, 100);
      if (rand(s) < 0.3 && !c.sick) {
        c.sick = true;
        events.push(`${c.name} fell sick on an empty stomach.`);
      }
    }
    events.push(`The pantry came up ${Math.ceil(short)} meals short.`);
  }
  return { eaten: Math.round(eaten), needed: need, starving, events };
}
