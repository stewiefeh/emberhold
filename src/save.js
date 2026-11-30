// Emberhold — versioned localStorage saves.
// The stored blob carries a schema version so future changes to the state
// shape can be migrated instead of trashing a player's nights.

const KEY = 'emberhold.save.v1';
export const SCHEMA_VERSION = 2;

// v1 (armchair build) -> v2 (the warden walks): the fuel store became the
// woodpile, and a body now lives at the fire.
function migrateV1(old) {
  const s = { ...old, v: 2 };
  s.woodpile = Math.max(0, Math.round((old.resources && old.resources.fuel) || 0));
  s.resources = { scrap: old.resources ? old.resources.scrap : 0, food: old.resources ? old.resources.food : 0 };
  s.player = { x: FIRE_X, dir: 1, carrying: 0, swingT: 0, cool: 0, actT: 0, outside: false };
  s.victory = false;
  s.stats = { logsCarried: 0, ...(old.stats || {}) };
  return s;
}

import { FIRE_X } from './world.js';

export function serialize(state) {
  return JSON.stringify({ schema: SCHEMA_VERSION, state });
}

export function deserialize(blob) {
  const parsed = JSON.parse(blob);
  if (!parsed || typeof parsed !== 'object') return null;
  if (parsed.schema > SCHEMA_VERSION) return { tooNew: true };
  if (parsed.schema === SCHEMA_VERSION && parsed.state && parsed.state.v === 2) {
    return parsed.state;
  }
  if (parsed.state && parsed.state.v === 1) {
    return migrateV1(parsed.state);
  }
  return null;
}

export function saveGame(state) {
  try {
    localStorage.setItem(KEY, serialize(state));
    return true;
  } catch {
    return false;
  }
}

export function loadGame() {
  try {
    const blob = localStorage.getItem(KEY);
    if (!blob) return null;
    return deserialize(blob);
  } catch {
    return null;
  }
}

export function clearSave() {
  try { localStorage.removeItem(KEY); } catch { /* private mode */ }
}

export function hasSave() {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}
