// Emberhold — versioned localStorage saves.
// The stored blob carries a schema version so future changes to the state
// shape can be migrated instead of trashing a player's nights.

const KEY = 'emberhold.save.v1';
export const SCHEMA_VERSION = 1;

export function serialize(state) {
  // Everything stored is already plain data; strip nothing, version it.
  return JSON.stringify({ schema: SCHEMA_VERSION, state });
}

export function deserialize(blob) {
  const parsed = JSON.parse(blob);
  if (!parsed || typeof parsed !== 'object') return null;
  if (parsed.schema === SCHEMA_VERSION && parsed.state && parsed.state.v === 1) {
    return parsed.state;
  }
  // A newer schema than this build understands is left alone, never
  // overwritten: the caller shows a "needs a newer build" state instead.
  if (parsed.schema > SCHEMA_VERSION) return { tooNew: true };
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
