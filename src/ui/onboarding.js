// Emberhold — onboarding. Every reveal is gated to a player action or a
// state the player created, never a timer. One hint at a time.

const KEY = 'emberhold.seen';
export function seenHints() {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
export function markSeen(id) {
  const seen = seenHints();
  if (!seen.includes(id)) {
    seen.push(id);
    try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* ok */ }
  }
}

// Each hint: an id, when it becomes true, and the line. `when` reads live
// state, so hints fire from what the player has actually done.
export function createOnboarding(state) {
  const hints = [
    { id: 'assign', when: (s) => s.phase === 'day', text: 'Pick a crew member, then give them a job. The day is for gathering.' },
    { id: 'feed', when: (s) => s.fire < 30, text: 'The fire is running low. Feed it before dusk.' },
    { id: 'dusk', when: (s) => s.phase === 'night' && s.night === 1, text: 'Night one. The fire burns while you watch. Hold on.' },
    { id: 'catch', when: (s) => s.phase === 'night' && !!s.catchEvent, text: 'Something is falling — grab it while the button is up.' },
    { id: 'ledger', when: (s) => s.phase === 'ledger', text: 'The ledger tells you exactly what held and what broke.' },
    { id: 'insulate', when: (s) => s.night >= 3 && s.insulation === 0, text: 'Cold snaps are coming. Insulation holds warmth for free.' },
  ];
  const seen = seenHints();
  let current = null;

  function tick(s, show) {
    if (current) return;
    for (const h of hints) {
      if (!seen.includes(h.id) && h.when(s)) {
        current = h;
        show(h.text, () => {
          markSeen(h.id);
          seen.push(h.id);
          current = null;
        });
        return;
      }
    }
  }

  function dismiss() {
    if (current) {
      markSeen(current.id);
      seen.push(current.id);
      current = null;
    }
  }
  return { tick, dismiss };
}
