// Balance check for "Super, Probably" (static/js/heroes.js).
//
//   node tools/hero_balance.mjs [battles]        ties, what planning is worth, points per power and character
//   node tools/hero_balance.mjs --json > x.json  the project, ready for Import JSON
//   node tools/hero_balance.mjs --table          the situations and powers as Markdown (docs/HEROES.md)
import { CHARACTERS, POWERS, SITUATIONS, characterCard, heroesProject, powerCard, situationCard } from '../static/js/heroes.js';
import { NEEDS, SCALES, placing, rateOrders, scoreOf } from '../static/js/duel.js';
import { makeRng } from '../static/js/puzzle/rng.js';

const arg = process.argv[2];
const sit = (id) => SITUATIONS.find((s) => s.id === id);
const at = (p, s) => (p[s.stat] ? `${(p[s.stat] > 0 ? s.high : s.low).icon} ${(p[s.stat] > 0 ? s.high : s.low).name} ${Math.abs(p[s.stat])}` : `${s.name} 0`);

if (arg === '--json') {
  console.log(JSON.stringify({ ...heroesProject(), id: 'p_heroes', created: 0, updated: 0 }, null, 2));
} else if (arg === '--table') {
  console.log('## The characters\n\n| Character | +1 when a situation needs |\n|---|---|');
  for (const c of CHARACTERS) console.log(`| ${c.icon} **${c.name}**: ${c.tagline} | ${NEEDS[c.need].icon} ${NEEDS[c.need].name} |`);
  console.log('\n## The situations\n\n| Situation | Kind | Needs |\n|---|---|---|');
  for (const s of SITUATIONS) console.log(`| ${s.icon} ${s.name} | ${s.kind} | ${NEEDS[s.need].icon} ${NEEDS[s.need].name} |`);
  console.log('\n## The powers\n');
  for (const p of POWERS) {
    console.log(`### ${p.icon} ${p.name}\n\n*${p.tagline}* **${SCALES.map((s) => at(p, s)).join(', ')}**\n\n| 👍 +2 | 👎 −2 |\n|---|---|`);
    const cell = ([id, why]) => `${sit(id).icon} **${sit(id).name}**: ${why}`;
    const X = Object.entries(p.hinders);
    Object.entries(p.helps).forEach((h, i) => console.log(`| ${cell(h)} | ${cell(X[i])} |`));
    console.log('');
  }
} else {
  const N = Number(arg) || 40000;
  const rand = makeRng(1);
  const P = POWERS.map(powerCard);
  const S = SITUATIONS.map(situationCard);
  const C = CHARACTERS.map(characterCard);
  const V = P.map((p) => S.map((s) => scoreOf(s, [p]).total));
  const X = C.map((c) => S.map((s) => scoreOf(s, [], c).total)); // 1 where the character suits
  const pct = (x, n) => `${((100 * x) / n).toFixed(0)}%`;
  const pick = (n, k) => { const d = Array.from({ length: n }, (_, i) => i); for (let i = 0; i < k; i++) { const j = i + rand.int(n - i); [d[i], d[j]] = [d[j], d[i]]; } return d.slice(0, k); };

  // plans: does each seat plan (true) or choose at random?
  const run = (n, plans, battles) => {
    const o = { rounds: 0, tie: 0, best: 0, points: 0, bonus: [0, 0, 0, 0, 0, 0, 0], power: P.map(() => [0, 0]), person: C.map(() => [0, 0]) };
    for (let g = 0; g < battles; g++) {
      const cards = pick(P.length, 3 * n);
      const sits = pick(S.length, 3);
      const who = pick(C.length, n);
      const table = who.map((c, i) => [0, 1, 2].map((k) => sits.map((s) => V[cards[3 * i + k]][s] + X[c][s])));
      const order = table.map((mine, i) => {
        if (!plans(i)) return pick(3, 3);
        const rated = rateOrders(mine, table.filter((_, j) => j !== i));
        const top = Math.max(...rated.map((r) => r.value));
        return rand.pick(rated.filter((r) => r.value >= top - 0.25)).order;
      });
      const wins = Array(n).fill(0);
      for (let q = 0; q < 3; q++) {
        o.rounds++;
        const best = placing(table.map((t, i) => t[order[i][q]][q]));
        if (best.length > 1) o.tie++;
        if (best.length === 1 && best[0] === 0) o.best++;
        wins[rand.pick(best)]++; // (a tie: somebody wins the vote or the secret situation)
        for (let i = 0; i < n; i++) {
          const pts = best.includes(i) ? 1 / best.length : 0;
          for (const e of [o.power[cards[3 * i + order[i][q]]], o.person[who[i]]]) { e[0] += pts; e[1]++; }
        }
      }
      const most = placing(wins);
      o.bonus[most.length]++;
      o.points += wins[0] + (most.includes(0) ? 1 : 0);
    }
    return o;
  };
  console.log('Players   tie for best   battle bonus goes to 1 / 2 / 3 players');
  for (let n = 2; n <= 6; n++) { const o = run(n, () => true, N / 4); console.log(`${n}         ${pct(o.tie, o.rounds).padEnd(15)}${[1, 2, 3].map((k) => pct(o.bonus[k], o.rounds / 3)).join(' / ')}`); }
  const one = run(4, (i) => i === 0, N / 2);
  const level = run(4, () => false, N / 2);
  console.log(`\nOne planner against three random players: best alone ${pct(one.best, one.rounds)}, ${(one.points / (one.rounds / 3)).toFixed(2)} points a battle (a random player: ${(level.points / (level.rounds / 3)).toFixed(2)})`);
  const all = run(4, () => true, N);
  const list = (defs, e) => defs.map((d, i) => [d, e[i][0] / e[i][1]]).sort((a, b) => b[1] - a[1]);
  console.log('\nSituations won, per situation played (4 players), by character');
  for (const [c, v] of list(CHARACTERS, all.person)) console.log(`${c.name.padEnd(24)}${NEEDS[c.need].name.padEnd(12)}${v.toFixed(2)}`);
  console.log('\nSituations won, per situation played (4 players), by power');
  for (const [p, v] of list(POWERS, all.power)) console.log(`${p.name.padEnd(24)}${SCALES.map((s) => at(p, s)).join(', ').padEnd(44)}${v.toFixed(2)}`);
}
