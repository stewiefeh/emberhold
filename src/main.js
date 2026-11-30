// Emberhold — boot, input, phase wiring, the render loop. The simulation
// and the warden advance on a fixed 60 Hz accumulator; rendering happens
// once per animation frame.
import { CONFIG, derive, newGame } from './state.js';
import { step, continueFromLedger } from './loop.js';
import { resolveCatch, scareThief } from './loop.js';
import { assignCrew } from './systems/crew.js';
import { clamp } from './state.js';
import { saveGame, loadGame, clearSave } from './save.js';
import { createScene } from './render/scene.js?v=4';
import { createEffects } from './render/effects.js';
import { createWarden } from './player.js';
import { createHud } from './ui/hud.js';
import { renderLedger, renderGameOver, renderVictory } from './ui/ledger.js';
import { createTutorial } from './ui/tutorial.js';
import { createAudio } from './audio.js';
import { DOOR_L, DOOR_R, FIRE_X, WOOD_PILE_X, CRATE_X } from './world.js';

const FIXED = 1 / 60;
const stage = document.getElementById('stage');
const canvas = document.getElementById('scene');
const overlay = document.getElementById('overlay');
const fxLayer = document.getElementById('fx');

const scene = createScene(canvas);
const effects = createEffects(stage, fxLayer);
const audio = createAudio();
const tutorial = createTutorial();
const warden = createWarden();

let state = null;
let accumulator = 0;
let lastTime = null;
let saveTimer = 0;
let questSig = '';

const hud = createHud(document.body, {
  onSelect(id) { hud.select(id); audio.stinger('click'); },
  onAssign(task) {
    if (!state || !hud.selected) return;
    assignCrew(state, hud.selected, task);
    audio.stinger('click');
  },
  onMute() { hud.setMutedLabel(audio.toggleMute()); },
  onPause() { togglePause(); },
  onInsulate() {
    if (!state) return;
    const cost = CONFIG.insulationCosts[state.insulation];
    if (cost !== undefined && state.resources.scrap >= cost) {
      state.resources.scrap -= cost;
      state.insulation += 1;
      audio.stinger('catch');
      hud.toast('Insulation packed into the walls: warmth holds longer', 'good');
    }
  },
});

// ---- input ----

const keys = new Set();
function readMove() {
  let m = 0;
  if (keys.has('ArrowLeft') || keys.has('a') || keys.has('A')) m -= 1;
  if (keys.has('ArrowRight') || keys.has('d') || keys.has('D')) m += 1;
  if (warden.input.move !== 0) m = warden.input.move; // touch wins while held
  return m;
}
window.addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  if (e.repeat) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'a' || e.key === 'A' || e.key === 'd' || e.key === 'D') keys.add(e.key);
  if (e.key === 'e' || e.key === 'E' || e.key === ' ') {
    audio.resume();
    warden.queueAct();
  }
  if (e.key === 'Escape') togglePause();
});
window.addEventListener('keyup', (e) => keys.delete(e.key));

function bindHold(id, on, off) {
  const b = document.getElementById(id);
  const down = (e) => { e.preventDefault(); audio.resume(); on(); };
  const up = (e) => { e.preventDefault(); off(); };
  b.addEventListener('pointerdown', down);
  b.addEventListener('pointerup', up);
  b.addEventListener('pointerleave', up);
  b.addEventListener('pointercancel', up);
}
bindHold('touchLeft', () => { warden.input.move = -1; }, () => { warden.input.move = 0; });
bindHold('touchRight', () => { warden.input.move = 1; }, () => { warden.input.move = 0; });
bindHold('touchAct', () => { warden.input.actHeld = true; warden.queueAct(); }, () => { warden.input.actHeld = false; });

// ---- pause ----

function togglePause() {
  if (!state || state.phase === 'gameover') return;
  state.paused = !state.paused;
  hud.setPausedLabel(state.paused);
  if (state.paused) showPauseMenu();
  else overlay.hidden = true;
}

function showPauseMenu() {
  overlay.innerHTML = `
    <div class="plate">
      <p class="kicker">Paused</p>
      <h2>The fire waits</h2>
      <p class="title-line">
        <b>A / D</b> or the arrow keys walk. <b>E</b> or <b>Space</b> acts:
        chop at the pile, feed the fire with what you carry, search the
        crates, patch a wall, hold a door, grab what falls.<br><br>
        The fire is life. Wood in the pile is only wood until you carry it.
        Keep warmth up, keep the walls standing, feed everyone at dawn.
      </p>
      <div class="title-actions">
        <button id="resumeBtn" class="action-btn primary">Resume</button>
        <button id="restartBtn2" class="action-btn">Restart night 1</button>
      </div>
    </div>`;
  overlay.hidden = false;
  overlay.querySelector('#resumeBtn').addEventListener('click', togglePause);
  overlay.querySelector('#restartBtn2').addEventListener('click', () => { clearSave(); startNew(); });
}

// ---- hooks: the world talking to the player ----

const hooks = {
  onNightStart(s) {
    audio.stinger('night');
    const wx = s.weather === 'coldsnap' ? 'A cold snap rolls in.' : s.weather === 'storm' ? 'A storm is on the roof.' : 'The cold leans in.';
    hud.showBanner('night', `NIGHT ${s.night}`, wx);
    hud.toast(`Night ${s.night}. ${wx}`, 'warn');
    effects.shake(1);
  },
  onRaidStart(s, e) {
    audio.stinger('raid');
    effects.shake(3);
    hud.showBanner('raid', 'RAIDERS', 'Run to the door and hold it. Push them back.', e.side);
  },
  onRaid(s, r) {
    audio.stinger(r.breached ? 'raid' : 'raid-hold');
    effects.shake(r.breached ? 3 : 1);
    hud.toast(r.breached
      ? `Raiders broke through! Lost ${r.scrapLost} scrap${r.foodLost ? `, ${r.foodLost} food` : ''}`
      : `The door held. Raiders turned back (${r.defense} vs ${r.strength})`, r.breached ? 'bad' : 'good');
    hud.hideBanner();
  },
  onThief(s) {
    audio.stinger('scare');
    hud.showBanner('thief', 'THIEF', 'Someone is at the crates. Run him off.', 'R');
  },
  onTheft(s, took) {
    hud.toast(`The thief lifted ${took} scrap`, 'bad');
  },
  onCatchOpen(s, kind, x) {
    const dir = x < s.player.x ? 'L' : 'R';
    const outside = x < DOOR_L - 14 || x > DOOR_R + 14;
    if (kind === 'drop') {
      hud.showBanner('drop', 'SUPPLY DROP', outside ? 'It landed outside the walls. Run, but mind the cold.' : 'Something fell inside the walls.', dir);
      hud.toast('A supply drop is falling. Go and get it.', 'warn');
    } else {
      hud.showBanner('flare', 'FIRE FLARE', 'The fire spat a flare of heat. Grab it.', dir);
    }
    audio.stinger(kind === 'drop' ? 'drop' : 'flare');
  },
  onCatchMissed(s, kind) {
    hud.hideBanner();
    hud.toast(kind === 'drop' ? 'The drop landed outside the walls, and stayed there.' : 'The flare faded into the snow.', 'warn');
  },
  onLedger(s, ledger) {
    audio.stinger('dawn');
    hud.hideBanner();
    renderLedger(overlay, s, ledger, () => {
      continueFromLedger(s);
      if (s.victory) {
        audio.stinger('victory');
        renderVictory(overlay, s, restart);
      } else {
        overlay.hidden = true;
      }
      hud.renderFeed(s);
    });
    overlay.hidden = false;
    hud.renderFeed(s);
    saveGame(s);
  },
  onGameOver(s, ledger) {
    audio.stinger('death');
    hud.hideBanner();
    renderGameOver(overlay, s, ledger, restart);
    overlay.hidden = false;
    clearSave();
  },
};

// ---- warden results per step ----

function applyWarden(result) {
  if (!result) return;
  for (const f of result.fx) {
    switch (f.kind) {
      case 'chop': audio.stinger('chop'); break;
      case 'log': audio.stinger('log'); effects.floatFromElement(null, '+1 log', 'good'); break;
      case 'dump':
        audio.stinger('dump');
        effects.floatFromElement(null, `+${result.fed} fire`, 'good');
        break;
      case 'crate':
        audio.stinger('pickup');
        effects.floatFromElement(null, f.food ? '+1 scrap, +1 food' : '+1 scrap', 'good');
        break;
      case 'patch':
        audio.stinger('patch');
        effects.floatFromElement(null, `+${CONFIG.repairAmount} walls`, 'good');
        break;
      case 'hold': audio.stinger('hold'); break;
      case 'scare': audio.stinger('scare'); break;
      case 'catch': break;
    }
  }
  if (result.caught) {
    const r = resolveCatch(state, result.caught);
    audio.stinger('catch');
    effects.shake(1);
    hud.toast(r.text, 'good');
    hud.hideBanner();
  }
  if (result.scared) {
    const r = scareThief(state);
    if (r) {
      effects.shake(1);
      hud.toast(r.dropped ? `The thief bolted and dropped ${r.dropped} scrap` : 'The thief bolted, empty-handed', 'good');
      hud.hideBanner();
    }
  }
  if (result.fed) hud.toast(`The fire takes ${result.fed}`, 'good', 2200);
}

// ---- screens ----

function startNew() {
  state = newGame();
  warden.input.move = 0;
  warden.input.actHeld = false;
  hud.select(state.crew[0].id);
  overlay.hidden = true;
  hud.renderFeed(state);
  questSig = '';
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
        if (state.victory) renderVictory(overlay, state, restart);
        else overlay.hidden = true;
      });
      overlay.hidden = false;
    } else {
      overlay.hidden = true;
    }
    hud.renderFeed(state);
    audio.resume();
    return true;
  }
  return false;
}

function restart() { startNew(); }

function showTitle() {
  let has = false;
  try { has = !!localStorage.getItem('emberhold.save.v1'); } catch { /* ok */ }
  overlay.innerHTML = `
    <div class="plate">
      <p class="kicker">stewiefeh Studios</p>
      <h1 class="title-word">Emberhold</h1>
      <p class="title-line">The fire is life. Walk the shelter as the Warden:
      chop wood and carry it to the fire with your own hands, hold the doors
      when raiders come, and run into the cold for what falls from the sky.
      Survive ten nights.</p>
      <p class="controls-hint"><b>A / D</b> walk &nbsp;&nbsp; <b>E</b> act &nbsp;&nbsp; or play on the touch pads</p>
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

document.getElementById('questSkip').addEventListener('click', () => tutorial.skip());

// ---- the frame ----

function frame(now) {
  requestAnimationFrame(frame);
  if (lastTime === null) lastTime = now;
  let frameDt = (now - lastTime) / 1000;
  lastTime = now;
  if (frameDt > 0.25) frameDt = 0.25;
  accumulator += frameDt;
  let lastResult = null;

  if (state && !state.over && state.phase !== 'gameover') {
    warden.input.move = readMove();
    while (accumulator >= FIXED) {
      lastResult = warden.update(state, FIXED);
      step(state, FIXED, hooks);
      applyWarden(lastResult);
      accumulator -= FIXED;
    }
    // The first-day guide, re-rendered only when it changes.
    tutorial.tick(state, (payload) => {
      const sig = payload ? payload.states.join('') + payload.steps.length : 'off';
      if (sig !== questSig) {
        questSig = sig;
        if (payload) hud.renderQuest(payload.steps, payload.states);
        else hud.hideQuest();
      }
    });
  }

  if (!state && preview) scene.draw(preview, now / 1000, null);

  if (state) {
    audio.setMood(state);
    hud.update(state, derive(state));
    const cp = hud.contextPrompt(state);
    if (cp) hud.setPrompt(cp.text, cp.tone); else hud.setPrompt(null);
    scene.draw(state, now / 1000, lastResult ? lastResult.fx : null);
    saveTimer += frameDt;
    if (saveTimer > 5) { saveTimer = 0; saveGame(state); }
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state) saveGame(state);
});
window.addEventListener('pointerdown', () => audio.resume(), { once: true });

const preview = newGame();
showTitle();
requestAnimationFrame(frame);
