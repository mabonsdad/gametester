// Balance check for "Super, Probably" (static/js/heroes.js).
//
//   node tools/hero_balance.mjs [battles]        how often battles are level, what planning is worth, each power's win rate
//   node tools/hero_balance.mjs --json > x.json  the project, ready for Import JSON
//   node tools/hero_balance.mjs --table          the power list as Markdown (docs/HEROES.md)
import { POWERS, SCALES, SITUATIONS, heroesProject, powerCard, situationCard, wants } from '../static/js/heroes.js';
import { combine, judge, orders } from '../static/js/duel.js';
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
  const N = Number(arg) || 50000;
  const rand = makeRng(1);
  const P = POWERS.map(powerCard);
  const S = SITUATIONS.map(situationCard);
  // Every power against every power in every situation: 1, -1 or 0.
  const VAL = { a: 1, b: -1 };
  const beats = S.map((s) => P.map((a) => P.map((b) => VAL[judge(s, a, b).winner] || 0)));
  const pct = (x, n) => `${((100 * x) / n).toFixed(1)}%`;
  const pick = (n, k) => { const d = Array.from({ length: n }, (_, i) => i); for (let i = 0; i < k; i++) { const j = i + rand.int(n - i); [d[i], d[j]] = [d[j], d[i]]; } return d.slice(0, k); };
  const perms = orders([0, 1, 2]);
  const fight = (sits, a, b) => sits.reduce((n, s, i) => n + beats[s][a[i]][b[i]], 0);

  const run = (smartA, smartB, note) => {
    let [level, winA, swing, settled] = [0, 0, 0, 0];
    for (let i = 0; i < N; i++) {
      const cards = pick(P.length, 6);
      const sits = pick(S.length, 3);
      const as = perms.map((o) => o.map((k) => cards[k]));
      const bs = perms.map((o) => o.map((k) => cards[k + 3]));
      const M = as.map((a) => bs.map((b) => Math.sign(fight(sits, a, b))));
      const best = (v) => { const m = Math.max(...v); return rand.pick(v.map((x, k) => (x === m ? k : -1)).filter((k) => k >= 0)); };
      const a = smartA ? best(M.map((r) => r.reduce((x, y) => x + y, 0))) : rand.int(6);
      const b = smartB ? best(bs.map((_, k) => -M.reduce((x, r) => x + r[k], 0))) : rand.int(6);
      const w = M[a][b];
      if (!w) {
        level++;
        let next;
        do next = rand.int(S.length); while (sits.includes(next));
        const hero = (from) => combine(cards.slice(from, from + 3).map((k) => P[k]));
        if (judge(S[next], hero(0), hero(3)).winner) settled++;
      }
      if (w > 0) winA++;
      if (M.flat().includes(1) && M.flat().includes(-1)) swing++;
      note?.(w, cards);
    }
    return { level, winA, swing, settled };
  };
  const wins = POWERS.map(() => [0, 0]);
  const both = run(true, true, (w, c) => {
    if (w) c.forEach((k, i) => { wins[k][1]++; if ((i < 3) === (w > 0)) wins[k][0]++; });
  });
  const one = run(true, false);
  console.log(`${N} battles, best of three, random heroes, both planning well:`);
  console.log(`Level battles (argue and vote): ${pct(both.level, N)}`);
  console.log(`A secret situation settles a level battle at the first try: ${pct(both.settled, both.level)}`);
  console.log(`The orders can change who wins: ${pct(both.swing, N)}`);
  console.log(`Planning well against a random order: wins ${pct(one.winA, N)}, loses ${pct(N - one.winA - one.level, N)}\n`);
  console.log('Situation                       wants                     helps hinders drawn rounds');
  SITUATIONS.forEach((s, i) => {
    const n = (k) => POWERS.filter((p) => p[k][s.id]).length;
    const drawn = beats[i].reduce((x, r, a) => x + r.filter((v, b) => a !== b && !v).length, 0);
    console.log(`${s.name.padEnd(32)}${wants(s).map((w) => w.label).join(' ').padEnd(26)}${String(n('helps')).padEnd(6)}${String(n('hinders')).padEnd(8)}${pct(drawn, P.length * (P.length - 1))}`);
  });
  console.log('\nWin rate of decided battles, by power');
  for (const [p, w] of POWERS.map((p, i) => [p, wins[i]]).sort((x, y) => y[1][0] / y[1][1] - x[1][0] / x[1][1])) {
    console.log(`${p.name.padEnd(24)}${SCALES.map((c) => `${c.stat} ${p[c.stat]}`).join(' ')}  ${pct(...w)}`);
  }
}
