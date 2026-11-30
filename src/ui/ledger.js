// Emberhold — the dawn ledger. The machine, shown plainly: what held, what
// broke, what it cost, and one honest read of the night.
import { fortuneLabel } from '../systems/rivals.js';

export function renderLedger(container, s, ledger, onContinue) {
  const raid = ledger.raid;
  const lines = [];
  lines.push(row('Warmth', `${ledger.warmthStart} → ${ledger.warmthEnd}`));
  lines.push(row('Fuel burned', String(ledger.fuelBurned)));
  lines.push(row('Scrap', signed(ledger.scrapDelta)));
  lines.push(row('Food', signed(ledger.foodDelta)));
  lines.push(row('Meals', `${ledger.meals.eaten} of ${ledger.meals.needed} eaten`));
  if (raid) {
    lines.push(row('Raiders', raid.breached
      ? `breached (${raid.strength} vs ${raid.defense}), lost ${raid.scrapLost} scrap${raid.foodLost ? `, ${raid.foodLost} food` : ''}${raid.injured ? `, ${raid.injured} hurt` : ''}`
      : `held at the walls (${raid.defense} vs ${raid.strength})`));
  }
  for (const name of ledger.deaths) {
    lines.push(row('Lost', `${name}, to the cold`));
  }
  if (ledger.meals.starving) lines.push(row('Pantry', 'came up short. Hunger drains and sickens.'));

  // The verdict: one line that names the binding constraint, not flattery.
  const verdict = verdictFor(s, ledger);

  const rivalHtml = ledger.rivalEntries.map((e) =>
    `<li><span class="feed-who">${e.who}</span> ${e.text}</li>`).join('');

  container.innerHTML = `
    <div class="ledger-card">
      <p class="ledger-kicker">The shelter held</p>
      <h2 class="ledger-title">Night ${ledger.night} ledger</h2>
      <dl class="ledger-rows">${lines.join('')}</dl>
      <p class="ledger-verdict">${verdict}</p>
      <h3 class="ledger-sub">Heard through the walls</h3>
      <ul class="ledger-rivals">${rivalHtml}</ul>
      <button id="ledgerContinue" class="action-btn primary">Begin day ${ledger.night + 1}</button>
    </div>`;
  container.querySelector('#ledgerContinue').addEventListener('click', onContinue);
}

function row(label, value) {
  return `<div class="ledger-row"><dt>${label}</dt><dd>${value}</dd></div>`;
}
function signed(n) {
  return n >= 0 ? `+${n}` : String(n);
}

function verdictFor(s, ledger) {
  if (ledger.deaths.length) return 'The cold took someone. Warmth is not a comfort stat.';
  if (ledger.warmthEnd < 30) return 'The fire is the whole game tonight. More wood before dusk.';
  if (ledger.raid && ledger.raid.breached) return 'The walls were the weak point. Scrap into stone.';
  if (ledger.meals.starving) return 'Hunger compounds into sickness. Food is crew health.';
  const weakest = Math.min(s.warmth, s.walls, s.resources.fuel * 2);
  if (weakest < 30) return weakest === s.resources.fuel * 2
    ? 'The woodpile is thin. A chopper earns their keep.'
    : 'Something is running low. Patch it while the sun is up.';
  return 'Held clean. Night ' + (ledger.night + 1) + ' leans harder.';
}

export function renderGameOver(container, s, ledger, onRestart) {
  container.innerHTML = `
    <div class="ledger-card gameover">
      <p class="ledger-kicker">The fire went out</p>
      <h2 class="ledger-title">The shelter fell on night ${s.night}</h2>
      <dl class="ledger-rows">
        ${row('Nights survived', String(s.stats.nightsSurvived))}
        ${row('Scrap gathered', String(Math.round(s.stats.scrapGained)))}
        ${row('Fuel burned', String(Math.round(s.stats.fuelBurned)))}
        ${row('Raids held', String(s.stats.raidsSurvived))}
        ${row('Drops caught', String(s.stats.dropsCaught))}
      </dl>
      <p class="ledger-verdict">Somewhere out there the other shelters are still burning.</p>
      <button id="restartBtn" class="action-btn primary">Light a new fire</button>
    </div>`;
  container.querySelector('#restartBtn').addEventListener('click', onRestart);
}
