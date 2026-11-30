// Emberhold — the DOM HUD. The canvas never draws a number: every value the
// player reads lives here, with eased counters that roll instead of jump.
import { CONFIG, TASKS, clamp } from '../state.js';
import { crewByName } from '../systems/crew.js';

const fmt = (n) => String(Math.floor(n));

export function createHud(root, actions) {
  const el = (id) => root.querySelector('#' + id);
  const nightLabel = el('nightLabel');
  const phaseLabel = el('phaseLabel');
  const timeBar = el('timeBar');
  const chips = { scrap: el('chipScrap'), food: el('chipFood'), fuel: el('chipFuel') };
  const meters = {
    fire: { fill: el('fireFill'), wrap: el('fireMeter') },
    warmth: { fill: el('warmthFill'), wrap: el('warmthMeter') },
    walls: { fill: el('wallsFill'), wrap: el('wallsMeter') },
  };
  const crewPanel = el('crewPanel');
  const taskRow = el('taskRow');
  const actionRow = el('actionRow');
  const toasts = el('toasts');
  const catchBtn = el('catchBtn');
  const muteBtn = el('muteBtn');
  const pauseBtn = el('pauseBtn');
  const feedPanel = el('feedPanel');
  const feedList = el('feedList');

  // Eased display values, so counters roll toward the truth.
  const shown = { scrap: 0, food: 0, fuel: 0, fire: 0, warmth: 0, walls: 0 };
  let selected = null;
  let catchTimer = null;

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
  const feedBtn = mkAction('feedFire', 'Feed fire +10');
  const patchBtn = mkAction('patchWalls', 'Patch walls');
  const insBtn = mkAction('insulate', 'Insulate');
  actionRow.append(feedBtn, patchBtn, insBtn);

  function mkAction(id, label) {
    const b = document.createElement('button');
    b.className = 'action-btn';
    b.id = 'act-' + id;
    b.textContent = label;
    b.addEventListener('click', () => actions.onAction(id));
    return b;
  }

  function update(s, d) {
    roll(chips.scrap, 'scrap', s.resources.scrap);
    roll(chips.food, 'food', s.resources.food);
    roll(chips.fuel, 'fuel', s.resources.fuel);
    setMeter(meters.fire, 'fire', s.fire / CONFIG.fireCap);
    setMeter(meters.warmth, 'warmth', s.warmth / 100);
    setMeter(meters.walls, 'walls', s.walls / 100);

    nightLabel.textContent = 'Night ' + s.night;
    phaseLabel.textContent = s.phase === 'day'
      ? 'Day · prepare before dusk'
      : 'Night · hold the line';
    timeBar.style.width = (100 * clamp(s.phaseT / (s.phase === 'day' ? CONFIG.daySeconds : CONFIG.nightSeconds), 0, 1)) + '%';

    // Costs on the action buttons, shown before the click.
    feedBtn.disabled = s.resources.fuel < 1 || s.fire >= CONFIG.fireCap;
    patchBtn.textContent = 'Patch walls (' + CONFIG.repairCost + ' scrap)';
    patchBtn.disabled = s.resources.scrap < CONFIG.repairCost || s.walls >= 100;
    const nextCost = CONFIG.insulationCosts[s.insulation];
    if (nextCost === undefined) {
      insBtn.textContent = 'Insulated (max)';
      insBtn.disabled = true;
    } else {
      insBtn.textContent = 'Insulate (' + nextCost + ' scrap)';
      insBtn.disabled = s.resources.scrap < nextCost;
    }

    for (const b of taskRow.children) {
      b.classList.toggle('active', selected && crewByName(s, selected)
        && crewByName(s, selected).task === b.dataset.task);
      b.disabled = !selected;
    }
    renderCrew(s);
  }

  function roll(elm, key, value) {
    shown[key] += (value - shown[key]) * 0.2;
    if (Math.abs(value - shown[key]) < 0.4) shown[key] = value;
    elm.textContent = fmt(shown[key]);
  }

  function setMeter(m, key, v) {
    shown[key] += (v - shown[key]) * 0.18;
    if (Math.abs(v - shown[key]) < 0.004) shown[key] = v;
    m.fill.style.width = (clamp(shown[key], 0, 1) * 100) + '%';
    m.wrap.classList.toggle('warn', shown[key] < 0.45);
    m.wrap.classList.toggle('bad', shown[key] < 0.2);
  }

  function renderCrew(s) {
    const sel = selected && s.crew.some((c) => c.id === selected) ? selected : null;
    let html = '';
    for (const c of s.crew) {
      html += `<button class="crew-card${sel === c.id ? ' selected' : ''}" data-id="${c.id}">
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

  function showCatch(kind, remaining) {
    catchBtn.hidden = false;
    catchBtn.textContent = kind === 'drop'
      ? 'Supply drop! Catch it' : 'Fire flare! Grab the extra fuel';
    if (catchTimer) clearInterval(catchTimer);
    catchTimer = setInterval(() => {
      remaining -= 0.2;
      catchBtn.style.setProperty('--left', clamp(remaining / CONFIG.catchWindow, 0, 1));
      if (remaining <= 0) hideCatch();
    }, 200);
  }
  function hideCatch() {
    catchBtn.hidden = true;
    if (catchTimer) { clearInterval(catchTimer); catchTimer = null; }
  }
  catchBtn.addEventListener('click', () => { hideCatch(); actions.onCatch(); });

  function renderFeed(s) {
    const last = s.feed.slice(-8);
    feedList.innerHTML = last.map((e) =>
      `<li><span class="feed-who">${e.who}</span> ${e.text}</li>`).join('');
    feedPanel.hidden = last.length === 0;
  }

  muteBtn.addEventListener('click', () => { actions.onMute(); });
  pauseBtn.addEventListener('click', () => { actions.onPause(); });
  muteBtn.textContent = 'Sound';

  return { update, toast, showCatch, hideCatch, select, renderFeed, setMutedLabel: (m) => { muteBtn.textContent = m ? 'Muted' : 'Sound'; }, setPausedLabel: (p) => { pauseBtn.textContent = p ? 'Resume' : 'Pause'; } };
}
