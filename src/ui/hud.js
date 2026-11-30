// Emberhold — the DOM HUD. Custom plates and hand-drawn SVG icons only:
// no stock widgets anywhere. Every number the player reads lives here,
// rolling toward the truth with eased counters.
import { CONFIG, TASKS, clamp, derive } from '../state.js';
import { WOOD_PILE_X, FIRE_X, CRATE_X, DOOR_L, DOOR_R } from '../world.js';
import { crewByName } from '../systems/crew.js';

const SUN = '<circle cx="22" cy="22" r="7" fill="none" stroke="#d8b56a" stroke-width="2"/><g stroke="#d8b56a" stroke-width="2"><path d="M22 9v4M22 31v4M9 22h4M31 22h4M13 13l3 3M28 28l3 3M31 13l-3 3M13 31l3-3"/></g>';
const MOON = '<path d="M26 13 A10 10 0 1 0 31 26 A8 8 0 0 1 26 13 Z" fill="none" stroke="#9fd0e8" stroke-width="2"/>';

export function createHud(root, actions) {
  const el = (id) => root.querySelector('#' + id);
  const phaseWord = el('phaseWord');
  const dayCount = el('dayCount');
  const dayGoal = el('dayGoal');
  const dial = el('phaseDial');
  const dialFill = el('dialFill');
  const dialIcon = el('dialIcon');
  const chips = { scrap: el('chipScrap'), food: el('chipFood'), wood: el('chipWood') };
  const vitals = {
    fire: { num: el('fireNum'), fill: el('fireFill'), wrap: el('fireMeter') },
    warmth: { num: el('warmthNum'), fill: el('warmthFill'), wrap: el('warmthMeter') },
    walls: { num: el('wallsNum'), fill: el('wallsFill'), wrap: el('wallsMeter') },
  };
  const crewPanel = el('crewPanel');
  const taskRow = el('taskRow');
  const toasts = el('toasts');
  const banner = el('banner');
  const bannerTitle = el('bannerTitle');
  const bannerSub = el('bannerSub');
  const bannerArrow = el('bannerArrow');
  const prompt = el('prompt');
  const promptKey = el('promptKey');
  const promptText = el('promptText');
  const muteBtn = el('muteBtn');
  const pauseBtn = el('pauseBtn');
  const insBtn = el('insBtn');
  const feedPanel = el('feedPanel');
  const feedList = el('feedList');
  const questPanel = el('questPanel');
  const questList = el('questList');

  const shown = { scrap: 0, food: 0, wood: 0, fire: 0, warmth: 0, walls: 0 };
  let selected = null;
  let bannerTimer = null;
  let lastPrompt = '';

  const TASK_KEYS = ['scavenge', 'chop', 'repair', 'rest'];
  for (const key of TASK_KEYS) {
    const b = document.createElement('button');
    b.className = 'task-btn';
    b.dataset.task = key;
    b.textContent = TASKS[key].label;
    b.title = TASKS[key].hint;
    b.addEventListener('click', () => actions.onAssign(key));
    taskRow.appendChild(b);
  }

  function update(s, d) {
    roll(chips.scrap, 'scrap', s.resources.scrap, '0');
    roll(chips.food, 'food', s.resources.food, '0');
    roll(chips.wood, 'wood', s.woodpile, '0');
    setVital(vitals.fire, 'fire', s.fire / CONFIG.fireCap);
    setVital(vitals.warmth, 'warmth', s.warmth / 100);
    setVital(vitals.walls, 'walls', s.walls / 100);

    const isDay = s.phase === 'day' || s.phase === 'ledger';
    phaseWord.textContent = isDay ? 'Day' : 'Night';
    dayCount.textContent = String(s.night);
    dayGoal.textContent = 'of ' + CONFIG.goalNight;
    const total = isDay ? CONFIG.daySeconds : CONFIG.nightSeconds;
    dialFill.style.strokeDashoffset = String(113 - 113 * clamp(s.phaseT / total, 0, 1));
    dial.classList.toggle('day', isDay);
    if (dialIcon.innerHTML === '' || dialIcon.dataset.kind !== (isDay ? 'sun' : 'moon')) {
      dialIcon.innerHTML = isDay ? SUN : MOON;
      dialIcon.dataset.kind = isDay ? 'sun' : 'moon';
    }

    insBtn.disabled = s.resources.scrap < (CONFIG.insulationCosts[s.insulation] ?? Infinity);
    insBtn.textContent = CONFIG.insulationCosts[s.insulation] === undefined ? 'Insulated' : `Insulate (${CONFIG.insulationCosts[s.insulation]})`;

    for (const b of taskRow.children) {
      const sel = selected && crewByName(s, selected);
      b.classList.toggle('active', !!sel && sel.task === b.dataset.task);
      b.disabled = !selected;
    }
    renderCrew(s);
  }

  function roll(elm, key, value) {
    shown[key] += (value - shown[key]) * 0.2;
    if (Math.abs(value - shown[key]) < 0.4) shown[key] = value;
    elm.textContent = String(Math.floor(shown[key]));
  }

  function setVital(m, key, v) {
    shown[key] += (v - shown[key]) * 0.18;
    if (Math.abs(v - shown[key]) < 0.004) shown[key] = v;
    m.fill.style.height = (clamp(shown[key], 0, 1) * 100) + '%';
    m.wrap.classList.toggle('warn', shown[key] < 0.45);
    m.wrap.classList.toggle('bad', shown[key] < 0.2);
  }

  function renderCrew(s) {
    const sel = selected && s.crew.some((c) => c.id === selected) ? selected : null;
    let html = '';
    for (const c of s.crew) {
      html += `<button class="crew-card${sel === c.id ? ' selected' : ''}" data-id="${c.id}" title="${c.name}: ${TASKS[c.task].hint}">
        <span class="crew-name">${c.name}</span>
        <span class="crew-task">${TASKS[c.task].label}</span>
        <span class="crew-stamina"><span style="width:${c.stamina}%"></span></span>
        ${c.sick ? '<span class="crew-sick">sick</span>' : ''}
      </button>`;
    }
    if (crewPanel.innerHTML !== html) crewPanel.innerHTML = html;
    for (const b of crewPanel.children) {
      b.addEventListener('click', () => { selected = b.dataset.id; actions.onSelect(selected); });
    }
  }

  function select(id) { selected = id; }

  function toast(text, cls, ms = 5200) {
    const t = document.createElement('div');
    t.className = 'toast ' + (cls || '');
    t.textContent = text;
    toasts.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  // The banner: raid, thief, drop, dawn. One at a time, always naming the
  // door to run to.
  function showBanner(kind, title, sub, dir) {
    bannerTitle.textContent = title;
    bannerSub.textContent = sub || '';
    bannerArrow.textContent = dir === 'L' ? '\u2190' : dir === 'R' ? '\u2192' : '';
    banner.hidden = false;
    if (bannerTimer) clearTimeout(bannerTimer);
    if (kind !== 'raid') bannerTimer = setTimeout(hideBanner, 7000);
  }
  function hideBanner() { banner.hidden = true; }

  // The context prompt: what ACT does where you stand right now.
  function setPrompt(text, tone) {
    if (text === lastPrompt) return;
    lastPrompt = text;
    if (!text) { prompt.hidden = true; return; }
    prompt.hidden = false;
    promptText.textContent = text;
    promptKey.textContent = 'E';
    prompt.classList.toggle('hot', tone === 'hot');
    prompt.classList.toggle('urgent', tone === 'urgent');
  }

  // Live context for the prompt, computed from the state and the warden.
  function contextPrompt(s) {
    if (s.phase !== 'day' && s.phase !== 'night') return null;
    const p = s.player;
    const R = 70;
    const nearX = (x, pad = 0) => Math.abs(p.x - x) <= R + pad;
    if (s.activeRaid && nearX(s.activeRaid.side === 'L' ? DOOR_L : DOOR_R, 20)) {
      return { text: 'HOLD THE DOOR', tone: 'urgent' };
    }
    if (s.activeThief && nearX(CRATE_X, 30)) return { text: 'CHASE THE THIEF', tone: 'urgent' };
    if (s.catchEvent && nearX(s.catchEvent.x, 30)) {
      return { text: s.catchEvent.kind === 'drop' ? 'GRAB THE DROP' : 'GRAB THE FLARE', tone: 'hot' };
    }
    if (p.carrying > 0 && nearX(FIRE_X, 10)) return { text: `FEED THE FIRE (${p.carrying} logs)`, tone: 'hot' };
    if (p.carrying < CONFIG.carryMax && nearX(WOOD_PILE_X)) return { text: 'CHOP WOOD', tone: 'hot' };
    if (p.carrying > 0) return { text: `CARRYING ${p.carrying} log${p.carrying > 1 ? 's' : ''} to the fire`, tone: null };
    if (p.carrying === 0 && nearX(CRATE_X)) return { text: 'SEARCH CRATES', tone: null };
    if (s.walls < 100 && s.resources.scrap >= CONFIG.repairCost
      && (nearX(DOOR_L + 40, 40) || nearX(DOOR_R - 40, 40))) {
      return { text: `PATCH WALLS (${CONFIG.repairCost} scrap)`, tone: null };
    }
    return null;
  }

  function renderFeed(s) {
    const last = s.feed.slice(-8);
    feedList.innerHTML = last.map((e) =>
      `<li><span class="feed-who">${e.who}</span> ${e.text}</li>`).join('');
    feedPanel.hidden = last.length === 0;
  }

  // The first-day checklist. steps: [{id, text, done(s)}].
  function renderQuest(steps, states) {
    questPanel.hidden = false;
    questList.innerHTML = steps.map((st, i) => {
      const cls = states[i] === 'done' ? 'done' : states[i] === 'now' ? 'now' : '';
      return `<li class="${cls}">${st.text}</li>`;
    }).join('');
  }
  function hideQuest() { questPanel.hidden = true; }

  muteBtn.addEventListener('click', () => actions.onMute());
  pauseBtn.addEventListener('click', () => actions.onPause());
  insBtn.addEventListener('click', () => actions.onInsulate());
  muteBtn.textContent = 'Sound';

  return {
    update, toast, showBanner, hideBanner, setPrompt, contextPrompt,
    renderFeed, renderQuest, hideQuest, select,
    setMutedLabel: (m) => { muteBtn.textContent = m ? 'Muted' : 'Sound'; },
    setPausedLabel: (p) => { pauseBtn.textContent = p ? 'Resume' : 'Pause'; },
    get selected() { return selected; },
  };
}
