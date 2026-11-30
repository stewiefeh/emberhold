// Emberhold — the dawn ledger and the endings. The machine, shown plainly:
// what held, what broke, what it cost, and one honest read of the night.
import { CONFIG } from '../state.js';

export function renderLedger(container, s, ledger, onContinue) {
  const raid = ledger.raid;
  const lines = [];
  lines.push(row('Warmth', `${ledger.warmthStart} \u2192 ${ledger.warmthEnd}`, ledger.warmthEnd < 30 ? 'bad' : ''));
  lines.push(row('Fuel burned', String(ledger.fuelBurned)));
  lines.push(row('Scrap', signed(ledger.scrapDelta), ledger.scrapDelta < 0 ? 'bad' : 'good'));
  lines.push(row('Food', signed(ledger.foodDelta), ledger.foodDelta < 0 ? 'bad' : 'good'));
  lines.push(row('Meals', `${ledger.meals.eaten} of ${ledger.meals.needed} eaten`, ledger.meals.starving ? 'bad' : ''));
  if (raid) {
    lines.push(row('Raiders', raid.breached
      ? `breached (${raid.strength} vs ${raid.defense}${raid.holds ? ', held ' + Math.round(raid.holds / CONFIG.raidHoldPower) + ' pushes' : ''})`
      : `held at the walls (${raid.defense} vs ${raid.strength})`, raid.breached ? 'bad' : 'good'));
  }
  if (ledger.thiefKept) lines.push(row('Thief', `slipped off with ${ledger.thiefKept} scrap`, 'bad'));
  for (const name of ledger.deaths) {
    lines.push(row('Lost', `${name}, to the cold`, 'bad'));
  }
  if (ledger.meals.starving) lines.push(row('Pantry', 'came up short. Hunger drains and sickens.', 'bad'));

  const verdict = verdictFor(s, ledger);
  const rivalHtml = ledger.rivalEntries.map((e) =>
    `<li><span class="feed-who">${e.who}</span> ${e.text}</li>`).join('');

  const title = ledger.deaths.length ? 'The dawn, and a cost' : `Night ${ledger.night} ledger`;
  container.innerHTML = `
    <div class="plate">
      <p class="kicker">${ledger.deaths.length ? 'Dawn, cold light' : 'The shelter held'}</p>
      <h2>${title}</h2>
      <dl class="ledger-rows">${lines.join('')}</dl>
      <p class="ledger-verdict">${verdict}</p>
      <h3 class="ledger-sub">Heard through the walls</h3>
      <ul class="ledger-rivals">${rivalHtml}</ul>
      <button id="ledgerContinue" class="action-btn primary">Begin day ${Math.min(ledger.night + 1, CONFIG.goalNight)}</button>
    </div>`;
  container.querySelector('#ledgerContinue').addEventListener('click', onContinue);
}

function row(label, value, cls = '') {
  return `<div class="ledger-row"><dt>${label}</dt><dd class="${cls}">${value}</dd></div>`;
}
function signed(n) {
  return n >= 0 ? `+${n}` : String(n);
}

function verdictFor(s, ledger) {
  if (ledger.deaths.length) return 'The cold took someone. Warmth is not a comfort stat.';
  if (ledger.warmthEnd < 30) return 'The fire is the whole game tonight. More logs before dusk.';
  if (ledger.raid && ledger.raid.breached) return 'The walls were the weak point. Scrap into stone, and stand at the door next time.';
  if (ledger.meals.starving) return 'Hunger compounds into sickness. Food is crew health.';
  const weakest = Math.min(s.warmth, s.walls, s.woodpile * 2);
  if (weakest < 30) return weakest === s.woodpile * 2
    ? 'The woodpile is thin. Chop while the sun is up.'
    : 'Something is running low. Patch it while the sun is up.';
  return `Held clean. Night ${ledger.night + 1} leans harder.`;
}

export function renderGameOver(container, s, ledger, onRestart) {
  container.innerHTML = `
    <div class="plate">
      <p class="kicker">The fire went out</p>
      <h2>The shelter fell on night ${s.night}</h2>
      <dl class="ledger-rows">
        ${row('Nights survived', String(s.stats.nightsSurvived))}
        ${row('Logs carried to the fire', String(Math.round(s.stats.logsCarried)))}
        ${row('Scrap gathered', String(Math.round(s.stats.scrapGained)))}
        ${row('Raids held', String(s.stats.raidsSurvived))}
        ${row('Drops caught', String(s.stats.dropsCaught))}
      </dl>
      <p class="ledger-verdict">Somewhere out there the other shelters are still burning.</p>
      <button id="restartBtn" class="action-btn primary">Light a new fire</button>
    </div>`;
  container.querySelector('#restartBtn').addEventListener('click', onRestart);
}

export function renderVictory(container, s, onRestart) {
  container.innerHTML = `
    <div class="plate">
      <p class="kicker">Ten nights, and the fire still stands</p>
      <h2>You held the Emberhold</h2>
      <dl class="ledger-rows">
        ${row('Nights survived', String(s.stats.nightsSurvived))}
        ${row('Logs carried to the fire', String(Math.round(s.stats.logsCarried)))}
        ${row('Scrap gathered', String(Math.round(s.stats.scrapGained)))}
        ${row('Raids held', String(s.stats.raidsSurvived))}
        ${row('Drops caught', String(s.stats.dropsCaught))}
        ${row('Crew still breathing', String(s.crew.length))}
      </dl>
      <p class="ledger-verdict">The pass is behind you now. Whatever waits ahead, you kept them warm through it.</p>
      <button id="restartBtn" class="action-btn primary">Light a new fire</button>
    </div>`;
  container.querySelector('#restartBtn').addEventListener('click', onRestart);
}
