// Emberhold — the rival shelters. They live through the same nights on the
// same weather, and the feed is how a single-player game feels inhabited.
import { clamp, rand } from '../state.js';

const LINES = {
  clear: [
    (n) => `${n} counted their stores at dusk and said nothing.`,
    (n) => `${n} sent a runner past with wood they did not stop to explain.`,
    (n) => `${n} burned two pallets just to see the morning.`,
  ],
  storm: [
    (n) => `${n} lashed their tarpaulins down and rode it out.`,
    (n) => `${n} lost their awning to the storm. They are cutting new poles.`,
    (n) => `The storm took ${n}'s kindling pile. Their fire is small tonight.`,
  ],
  coldsnap: [
    (n) => `${n} huddled three-deep around their stove.`,
    (n) => `Frost on ${n}'s walls this morning. Someone coughs all day.`,
    (n) => `${n} traded a coil of wire for blankets and called it cheap.`,
  ],
};

const FORTUNE = [
  { at: 70, label: 'strong' },
  { at: 40, label: 'holding' },
  { at: 0, label: 'struggling' },
];

export function fortuneLabel(fortune) {
  for (const f of FORTUNE) if (fortune >= f.at) return f.label;
  return 'struggling';
}

// One outcome per rival per night; the feed records what you'd hear through
// the walls if shelters were close enough to hear.
export function rivalNight(s, raidBreached) {
  const entries = [];
  for (const r of s.rivals) {
    const roll = rand(s);
    let delta = -4 + rand(s) * 10;
    if (s.weather === 'coldsnap') delta -= 6;
    if (s.weather === 'storm') delta -= 3;
    if (roll < 0.18) {
      delta -= 12;
      entries.push({ night: s.night, who: r.name, text: `Raiders hit ${r.name} in the night. The feed says the walls did not hold.` });
    } else {
      const pool = LINES[s.weather] || LINES.clear;
      entries.push({ night: s.night, who: r.name, text: pool[Math.floor(rand(s) * pool.length)](r.name) });
    }
    r.fortune = clamp(r.fortune + delta, 0, 100);
    if (r.fortune <= 0 && !r.fell) {
      r.fell = true;
      entries.push({ night: s.night, who: r.name, text: `${r.name} went dark. No smoke from their chimney since.` });
    }
  }
  if (raidBreached) {
    const witness = s.rivals.find((r) => !r.fell);
    if (witness) {
      entries.push({
        night: s.night,
        who: witness.name,
        text: raidBreached && witness.fortune > 50
          ? `${witness.name} saw your fire gutter and sent no help. The silence is noted.`
          : `${witness.name} left a bundle of kindling inside your gate. No note.`,
      });
    }
  }
  s.feed.push(...entries);
  return entries;
}
