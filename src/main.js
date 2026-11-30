// Emberhold — boot, phase wiring, the render loop. The simulation advances
// on a fixed 60 Hz accumulator so 120 Hz screens and background tabs cannot
// distort it; rendering happens once per animation frame.
import { CONFIG, derive, newGame, clamp } from './state.js';
import { step, beginNight, continueFromLedger } from './loop.js';
import { feedFire } from './systems/fire.js';
import { assignCrew } from './systems/crew.js';
import { resolveCatch } from './systems/events.js';
import { saveGame, loadGame, clearSave } from './save.js';
import { createScene } from './render/scene.js';
import { createEffects } from './render/effects.js';
import { createHud } from './ui/hud.js';
import { renderLedger, renderGameOver } from './ui/ledger.js';
import { createOnboarding } from './ui/onboarding.js';
import { createAudio } from './audio.js';

const FIXED = 1 / 60;
const stage = document.getElementById('stage');
const canvas = document.getElementById('scene');
const overlay = document.getElementById('overlay');
const fxLayer = document.getElementById('fx');

const scene = createScene(canvas);
const effects = createEffects(stage, fxLayer);
const audio = createAudio();
const onboarding = createOnboarding();

let state = null;
let accumulator = 0;
let lastTime = null;
let saveTimer = 0;
let selectedCrewId = null;
let hintCallback = null;

const hud = createHud(document.body, {
  onSelect(id) { selectedCrewId = id; hud.select(id); audio.stinger('click'); },
  onAssign(task) {
    if (!selectedCrewId) return;
    assignCrew(state, selectedCrewTask(), task);
    audio.stinger('click');
    markStale();
  },
  onAction(id) {
    audio.resume();
    if (!state) return;
    if (id === 'feedFire') {
      const moved = feedFire(state);
      if (moved > 0) {
        audio.stinger('feed');
        hud.toast(`+${moved} fuel on the fire`, 'good');
      }
    } else if (id === 'patchWalls') {
      if (state.resources.scrap >= CONFIG.repairCost) {
        state.resources.scrap -= CONFIG.repairCost;
        state.walls = clamp(state.walls + CONFIG.repairAmount, 0, 100);
        audio.stinger('click');
        hud.toast(`Walls +${CONFIG.repairAmount}`, 'good');
      }
    } else if (id === 'insulate') {
      const cost = CONFIG.insulationCosts[state.insulation];
      if (cost !== undefined && state.resources.scrap >= cost) {
        state.resources.scrap -= cost;
        state.insulation += 1;
        audio.stinger('catch');
        hud.toast('Insulation improved: warmth holds longer', 'good');
      }
    }
    markStale();
  },
  onCatch() {
    if (!state || !state.catchEvent) return;
    const r = resolveCatch(state, state.catchEvent.kind);
    audio.stinger('catch');
    hud.toast(r.text, 'good');
    effects.shake(1);
    markStale();
  },
  onMute() { hud.setMutedLabel(audio.toggleMute()); },
  onPause() {
    if (!state || state.phase === 'gameover') return;
    state.paused = !state.paused;
    hud.setPausedLabel(state.paused);
  },
});

function selectedCrewTask() {
  // The HUD hands us the task only after a crew card is selected; assignment
  // always targets the selected card.
  return selectedCrewId;
}

// One overlay render per state change rather than per frame.
function markStale() { overlayDirty = true; }
let overlayDirty = true;

const hooks = {
  onNightStart(s) {
    audio.stinger('night');
    hud.toast(`Night ${s.night}. ${s.weather === 'coldsnap' ? 'A cold snap rolls in.' : s.weather === 'storm' ? 'A storm is on the roof.' : 'The cold leans in.'}`, 'warn');
    effects.shake(1);
    markStale();
  },
  onRaid(s, r) {
    audio.stinger(r.breached ? 'raid' : 'raid-hold');
    effects.shake(r.breached ? 3 : 1);
    hud.toast(r.breached
      ? `Raiders breached the walls! Lost ${r.scrapLost} scrap${r.foodLost ? `, ${r.foodLost} food` : ''}`
      : `Raiders tested the walls and turned back (${r.defense} vs ${r.strength})`, r.breached ? 'bad' : 'good');
    markStale();
  },
  onEvent(s, e) {
    if (e.kind === 'thief') hud.toast(`A thief slipped off with ${e.scrapLost} scrap`, 'bad');
    effects.shake(1);
    markStale();
  },
  onCatchOpen(s, kind) {
    hud.showCatch(kind, CONFIG.catchWindow);
    if (kind === 'drop') hud.toast('A supply drop is falling over the shelter!', 'warn');
    else hud.toast('The fire spat a flare of heat — grab it!', 'warn');
    audio.stinger(kind === 'drop' ? 'drop' : 'flare');
    markStale();
  },
  onCatchMissed(s, kind) {
    hud.hideCatch();
    hud.toast(kind === 'drop' ? 'The drop landed outside the walls.' : 'The flare faded.', 'warn');
  },
  onLedger(s, ledger) {
    audio.stinger('dawn');
    renderLedger(overlay, s, ledger, () => {
      continueFromLedger(s);
      overlay.hidden = true;
      hud.renderFeed(s);
      markStale();
    });
    overlay.hidden = false;
    hud.renderFeed(s);
    saveGame(s);
  },
  onGameOver(s, ledger) {
    audio.stinger('death');
    renderGameOver(overlay, s, ledger, restart);
    overlay.hidden = false;
    clearSave();
  },
};

function startNew() {
  state = newGame();
  selectedCrewId = state.crew[0].id;
  hud.select(selectedCrewId);
  overlay.hidden = true;
  hud.renderFeed(state);
  saveGame(state);
  audio.resume();
}

function continueSaved() {
  const loaded = loadGame();
  if (loaded && !loaded.tooNew) {
    state = loaded;
    if (state.phase === 'ledger') {
      renderLedger(overlay, state, state.lastLedger, () => {
        continueFromLedger(state);
        overlay.hidden = true;
        markStale();
      });
      overlay.hidden = false;
    } else if (state.phase === 'night') {
      overlay.hidden = true;
    }
    selectedCrewId = state.crew[0] ? state.crew[0].id : null;
    hud.renderFeed(state);
    audio.resume();
    return true;
  }
  return false;
}

function restart() { startNew(); }

function showTitle() {
  const has = hasSaveSafe();
  overlay.innerHTML = `
    <div class="ledger-card title-card">
      <p class="ledger-kicker">stewiefeh Studios</p>
      <h1 class="title-word">Emberhold</h1>
      <p class="title-line">The fire is life. Keep it fed, keep the walls up,
      keep your crew warm, and the shelter holds.</p>
      <div class="title-actions">
        ${has ? '<button id="continueBtn" class="action-btn">Continue</button>' : ''}
        <button id="newBtn" class="action-btn primary">Light a new fire</button>
      </div>
    </div>`;
  overlay.hidden = false;
  overlay.querySelector('#newBtn').addEventListener('click', startNew);
  const c = overlay.querySelector('#continueBtn');
  if (c) c.addEventListener('click', () => { if (!continueSaved()) startNew(); });
}

function hasSaveSafe() {
  try { return !!localStorage.getItem('emberhold.save.v1'); } catch { return false; }
}

// Fixed timestep with clamped catch-up: a background tab returns as one
// frame, never as hundreds of catch-up steps.
function frame(now) {
  requestAnimationFrame(frame);
  if (lastTime === null) lastTime = now;
  let frameDt = (now - lastTime) / 1000;
  lastTime = now;
  if (frameDt > 0.25) frameDt = 0.25;
  accumulator += frameDt;
  while (accumulator >= FIXED) {
    if (state && !state.over && state.phase !== 'gameover') {
      step(state, FIXED, hooks);
      onboarding.tick(state, (text, ack) => {
        hud.toast('Emberhold: ' + text, 'hint', 9000);
        hintCallback = ack;
        setTimeout(() => { if (hintCallback) hintCallback(); }, 9000);
      });
    }
    accumulator -= FIXED;
  }
  if (state) {
    audio.setMood(state);
    hud.update(state, derive(state));
    if (state.catchEvent) hud.showCatch(state.catchEvent.kind, Math.max(0, state.catchEvent.until - state.phaseT));
    scene.draw(state, now / 1000);
    saveTimer += frameDt;
    if (saveTimer > 5) { saveTimer = 0; saveGame(state); }
  }
}

// Keyboard: F feeds the fire, 1-4 assign tasks to the selected crew,
// Space pauses, Enter dismisses a hint.
window.addEventListener('keydown', (e) => {
  if (!state || state.over) return;
  if (e.key === 'f' || e.key === 'F') hud && document.getElementById('act-feedFire').click();
  else if (['1', '2', '3', '4'].includes(e.key)) {
    const tasks = ['scavenge', 'chop', 'repair', 'rest'];
    const card = document.querySelector('.crew-card.selected') || document.querySelector('.crew-card');
    if (card) { selectedCrewId = card.dataset.id; hud.select(selectedCrewId); assignCrew(state, selectedCrewId, tasks[Number(e.key) - 1]); markStale(); }
  } else if (e.key === ' ') { e.preventDefault(); document.getElementById('pauseBtn').click(); }
  else if (e.key === 'Enter' && hintCallback) { hintCallback(); hintCallback = null; }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state) saveGame(state);
});

// First gesture unlocks audio.
window.addEventListener('pointerdown', () => audio.resume(), { once: true });

showTitle();
requestAnimationFrame(frame);
