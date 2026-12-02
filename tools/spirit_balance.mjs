// Weirdwolves spirit balance: quick-bot games with every player a random
// different spirit, then win rate, score and sets per spirit.
//
//   node tools/spirit_balance.mjs [games=100] [first seed=1] [--json out.json] [--spoilers k]
//
// --spoilers k: the first k seats are spoiler bots (the rest quick bots);
// --styles a,b,c,d: each seat's bot style (standard, spoiler, standard+nobank,
// spoiler+nobank). The table then also shows the win rate by style.
//
// A 4-player game takes a few seconds; run several copies with different
// seeds side by side for more games (and merge their --json files with
// --merge a.json b.json ...).
import fs from 'node:fs';

const root = new URL('../static/js/', import.meta.url);
const { werewolfProject, normalizeProject, applyVariants } = await import(new URL('model.js', root));
const { createGame, apply, activePlayer, setsBotTurn, setsBreakdown, clone } = await import(new URL('engine.js', root));

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : null; };
const jsonOut = flag('--json');
const spoilers = Number(flag('--spoilers')) || 0;
const styles = (flag('--styles') || '').split(',').filter(Boolean);
const styleOf = (pid) => styles[Number(pid.slice(1)) - 1] || (Number(pid.slice(1)) <= spoilers ? 'spoiler' : 'standard');
let games = [];
const mergeAt = args.indexOf('--merge');
if (mergeAt >= 0) {
  for (const f of args.slice(mergeAt + 1)) games.push(...JSON.parse(fs.readFileSync(f, 'utf8')));
} else {
  const [n = 100, seed0 = 1] = args.map(Number);
  const base = normalizeProject(werewolfProject());
  const p = applyVariants(base, { spirits: 1 }); // On: every player gets a random spirit
  const players = ['A', 'B', 'C', 'D'].map((name) => ({ name, controller: 'ai-random' }));
  for (let seed = seed0; seed < seed0 + n; seed++) {
    const st = createGame(p, { players, seed });
    let guard = 0;
    while (st.status === 'playing' && guard++ < 3000) {
      const pid = activePlayer(st).id;
      for (const a of setsBotTurn(p, st, pid, styleOf(pid))) {
        apply(p, st, { ...a, actor: pid });
        if (st.status !== 'playing' || activePlayer(st).id !== pid) break;
      }
    }
    const plain = clone(st);
    delete plain.powers; // the same cards scored without any power
    games.push({ seed, players: st.players.map((x) => {
      const b = setsBreakdown(p, st, x.id);
      return { spirit: st.powers[x.id], bot: styleOf(x.id), score: b.total, plain: setsBreakdown(p, plain, x.id).total, sets: b.zones.flatMap((z) => z.tricks.map((t) => t.label)) };
    }) });
    process.stderr.write(`\rgame ${seed - seed0 + 1}/${n}`);
  }
  process.stderr.write('\n');
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(games));

const by = {};
for (const g of games) {
  const top = Math.max(...g.players.map((x) => x.score));
  const winners = g.players.filter((x) => x.score === top).length;
  for (const x of g.players) (by[x.spirit] ||= []).push({ ...x, win: x.score === top ? 1 / winners : 0 });
}
const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
console.log(`${games.length} games. A fair spirit wins 25% (4 players). "power" = points its power added to its final cards.`);
console.log('spirit       games  win%  score  power  most common sets (per game)');
for (const [sp, rows] of Object.entries(by).sort((a, b) => mean(b[1].map((x) => x.win)) - mean(a[1].map((x) => x.win)))) {
  const count = {};
  for (const r of rows) for (const s of r.sets) count[s] = (count[s] || 0) + 1;
  const sets = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${(v / rows.length).toFixed(1)}`).join(', ');
  console.log(`${sp.padEnd(12)} ${String(rows.length).padStart(5)} ${(100 * mean(rows.map((x) => x.win))).toFixed(0).padStart(4)}% ${mean(rows.map((x) => x.score)).toFixed(1).padStart(6)} ${('+' + mean(rows.map((x) => x.score - x.plain)).toFixed(1)).padStart(6)}  ${sets}`);
}

// By kind of bot, when some seats were spoiler bots.
const byBot = {};
for (const g of games) {
  const top = Math.max(...g.players.map((x) => x.score));
  const winners = g.players.filter((x) => x.score === top).length;
  for (const x of g.players) if (x.bot) (byBot[x.bot] ||= []).push({ win: x.score === top ? 1 / winners : 0, score: x.score });
}
if (Object.keys(byBot).length > 1) {
  console.log('\nbot          seats  win%  score');
  for (const [k, rows] of Object.entries(byBot)) console.log(`${k.padEnd(12)} ${String(rows.length).padStart(5)} ${(100 * mean(rows.map((x) => x.win))).toFixed(0).padStart(4)}% ${mean(rows.map((x) => x.score)).toFixed(1).padStart(6)}`);
}
