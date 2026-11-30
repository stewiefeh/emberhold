// Emberhold — juice: screen shake scaled to event weight, floating numbers,
// and a reduced-motion respect built in, not bolted on.

export function createEffects(stage, fxLayer) {
  let shakeUntil = 0;
  let reduced = false;
  try {
    reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch { /* older browsers */ }

  function shake(weight) {
    // weight: 1 = a dropped log, 3 = a raid breach. Never more than it earns.
    if (reduced) return;
    const mag = Math.min(weight, 3);
    const now = performance.now();
    if (now < shakeUntil) return;
    shakeUntil = now + 120 + mag * 90;
    stage.classList.remove('shake-1', 'shake-2', 'shake-3');
    void stage.offsetWidth; // restart the animation
    stage.classList.add('shake-' + mag);
    setTimeout(() => stage.classList.remove('shake-1', 'shake-2', 'shake-3'), 400 + mag * 120);
  }

  // A number or word that floats up from a screen point and dies.
  function float(text, x, y, cls) {
    if (reduced) return;
    const el = document.createElement('div');
    el.className = 'float ' + (cls || '');
    el.textContent = text;
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
    fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }

  function floatFromElement(el, text, cls) {
    if (!el) return float(text, window.innerWidth / 2, window.innerHeight / 2, cls);
    const r = el.getBoundingClientRect();
    float(text, r.left + r.width / 2, r.top, cls);
  }

  return { shake, float, floatFromElement, get reduced() { return reduced; } };
}
