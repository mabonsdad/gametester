// Balance check for "Super, Probably" (static/js/heroes.js).
//
//   node tools/hero_balance.mjs [battles]        how often battles draw, and each power's win rate
//   node tools/hero_balance.mjs --json > x.json  the project, ready for Import JSON
//   node tools/hero_balance.mjs --table          the power list as Markdown (docs/HEROES.md)
import { POWERS, SCALES, SITUATIONS, battle, heroesProject, wants } from '../static/js/heroes.js';
import { makeRng } from '../static/js/puzzle/rng.js';

const arg = process.argv[2];
const sit = (id) => SITUATIONS.find((s) => s.id === id);

if (arg === '--json') {
  console.log(JSON.stringify({ ...heroesProject(), id: 'p_heroes', created: 0, updated: 0 }, null, 2));
} else if (arg === '--table') {
  for (const p of POWERS) {
    console.log(`### ${p.icon} ${p.name}\n\n*${p.tagline}* **${SCALES.map((c) => `${c.name} ${p[c.stat]}`).join(', ')}**\n\n| Helps | Hinders |\n|---|---|`);
    const cell = ([id, why]) => `${sit(id).icon} **${sit(id).name}**: ${why}`;
    const H = Object.entries(p.helps);
    const X = Object.entries(p.hinders);
    H.forEach((h, i) => console.log(`| ${cell(h)} | ${cell(X[i])} |`));
    console.log('');
  }
} else {
  const N = Number(arg) || 200000;
  const rand = makeRng(1);
  const wins = new Map(POWERS.map((p) => [p, [0, 0]]));
  const bySit = new Map(SITUATIONS.map((s) => [s, [0, 0]]));
  let draws = 0;
  for (let i = 0; i < N; i++) {
    const deck = [...POWERS];
    for (let k = 0; k < 6; k++) {
      const j = k + Math.floor(rand() * (deck.length - k));
      [deck[k], deck[j]] = [deck[j], deck[k]];
    }
    const a = deck.slice(0, 3);
    const b = deck.slice(3, 6);
    const s = SITUATIONS[Math.floor(rand() * SITUATIONS.length)];
    const { winner } = battle(s, a, b);
    bySit.get(s)[1]++;
    if (!winner) { draws++; bySit.get(s)[0]++; continue; }
    for (const p of a) { wins.get(p)[1]++; if (winner === 'a') wins.get(p)[0]++; }
    for (const p of b) { wins.get(p)[1]++; if (winner === 'b') wins.get(p)[0]++; }
  }
  const pct = ([x, n]) => `${((100 * x) / n).toFixed(1)}%`;
  console.log(`${N} battles between random heroes. Draws (argue and vote): ${pct([draws, N])}\n`);
  console.log('Situation                       wants                     helps hinders draws');
  for (const s of SITUATIONS) {
    const n = (k) => POWERS.filter((p) => p[k][s.id]).length;
    console.log(`${s.name.padEnd(32)}${wants(s).map((w) => w.label).join(' ').padEnd(26)}${String(n('helps')).padEnd(6)}${String(n('hinders')).padEnd(8)}${pct(bySit.get(s))}`);
  }
  console.log('\nWin rate of decided battles, by power');
  for (const [p, w] of [...wins].sort((x, y) => y[1][0] / y[1][1] - x[1][0] / x[1][1])) {
    console.log(`${p.name.padEnd(24)}${SCALES.map((c) => `${c.stat} ${p[c.stat]}`).join(' ')}  ${pct(w)}`);
  }
}
