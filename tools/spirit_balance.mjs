// Weirdwolves spirit balance: quick-bot games with every player a random
// different spirit, then win rate, score and sets per spirit.
//
//   node tools/spirit_balance.mjs [games=100] [first seed=1] [--json out.json] [--spoilers k]
//
// --spirits off: games without spirit powers (cards and seats only).
// --variants opening=1,actions=1: other player options (choice numbers).
// --set automation.sets.handLimit=5,...: any other project setting (JSON values).
//
// --players n: 2, 3 or 4 players (default 4).
// --add cannibal=1,alpha-wolf=2: extra copies of cards in the deck (negative removes).
// --remove witch=1,seer=1: the cards left out for this number of players
//   (instead of the project's removeFor; --remove none leaves none out).
// --start deck: spirits' starting cards come from the deck (the old rule)
//   instead of being extra cards.
// --power id.key=JSON;id.key=JSON: change a spirit (e.g. panic.start=["defender"]).
// --only moon,trust,fortune,hunger: use only these spirits.
// --focus moon (or none): one seat, a different one each game in turn, is
//   always this spirit (none: no spirit); the others get random spirits. The
//   table then also shows that seat's win rate.
//
// --spoilers k: the first k seats are spoiler bots (the rest quick bots);
// --styles a,b,c,d: each seat's bot style (standard, spoiler, bold,
// standard+nobank, spoiler+nobank). The table then also shows the win rate by style.
//
// A 4-player game takes a few seconds; run several copies with different
// seeds side by side for more games (and merge their --json files with
// --merge a.json b.json ...).
import fs from 'node:fs';

const root = new URL('../static/js/', import.meta.url);
const { werewolfProject, normalizeProject, applyVariants } = await import(new URL('model.js', root));
const { createGame, apply, activePlayer, setsBotTurn, setsBreakdown, clone, zoneTricks } = await import(new URL('engine.js', root));

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : null; };
const jsonOut = flag('--json');
const spoilers = Number(flag('--spoilers')) || 0;
const styles = (flag('--styles') || '').split(',').filter(Boolean);
const spiritsOff = flag('--spirits') === 'off';
const nPlayers = Number(flag('--players')) || 4;
const removeArg = flag('--remove');
const startFrom = flag('--start');
const only = (flag('--only') || '').split(',').filter(Boolean);
const focus = flag('--focus');
const powerEdits = (flag('--power') || '').split(';').filter(Boolean).map((kv) => { const i = kv.indexOf('='); return [kv.slice(0, i), JSON.parse(kv.slice(i + 1))]; });
const extra = Object.fromEntries((flag('--add') || '').split(',').filter(Boolean).map((kv) => kv.split('=')).map(([k, v]) => [k, Number(v)]));
const variants = Object.fromEntries((flag('--variants') || '').split(',').filter(Boolean).map((kv) => kv.split('=')).map(([k, v]) => [k, Number(v)]));
const settings = (flag('--set') || '').split(',').filter(Boolean).map((kv) => kv.split('=')).map(([k, v]) => { try { return [k, JSON.parse(v)]; } catch { return [k, v]; } });
const styleOf = (pid) => styles[Number(pid.slice(1)) - 1] || (Number(pid.slice(1)) <= spoilers ? 'spoiler' : 'standard');
let games = [];
const mergeAt = args.indexOf('--merge');
if (mergeAt >= 0) {
  for (const f of args.slice(mergeAt + 1)) games.push(...JSON.parse(fs.readFileSync(f, 'utf8')));
} else {
  const [n = 100, seed0 = 1] = args.map(Number);
  const base = normalizeProject(werewolfProject());
  const p = applyVariants(base, { ...variants, spirits: spiritsOff ? 0 : 1 }); // 1 = every player gets a random spirit
  for (const [path, value] of settings) {
    const keys = path.split('.');
    keys.slice(0, -1).reduce((o, k) => (o[k] ??= {}), p)[keys.at(-1)] = value;
  }
  for (const [id, n] of Object.entries(extra)) {
    const c = p.cards.find((x) => x.id === id);
    if (!c) throw new Error(`no card "${id}"`);
    c.count = Math.max(0, c.count + n);
  }
  if (removeArg) {
    p.automation.sets.removeFor = { ...(p.automation.sets.removeFor || {}) };
    p.automation.sets.removeFor[nPlayers] = removeArg === 'none' ? {} : Object.fromEntries(removeArg.split(',').map((kv) => kv.split('=')).map(([k, v]) => [k, Number(v)]));
  }
  if (only.length) {
    const list = p.automation.sets.powers.list;
    for (const id of only) if (!list.some((x) => x.id === id)) throw new Error(`no spirit "${id}"`);
    p.automation.sets.powers.list = list.filter((x) => only.includes(x.id));
  }
  if (startFrom === 'deck') p.automation.sets.powers.startExtra = false;
  for (const [path, value] of powerEdits) {
    const [id, ...keys] = path.split('.');
    const pw = p.automation.sets.powers.list.find((x) => x.id === id);
    if (!pw) throw new Error(`no spirit "${id}"`);
    keys.slice(0, -1).reduce((o, k) => (o[k] ??= {}), pw)[keys.at(-1)] = value;
  }
  const players = ['A', 'B', 'C', 'D'].slice(0, nPlayers).map((name) => ({ name, controller: 'ai-random' }));
  if (focus && focus !== 'none' && !p.automation.sets.powers.list.some((x) => x.id === focus)) throw new Error(`no spirit "${focus}"`);
  for (let seed = seed0; seed < seed0 + n; seed++) {
    const focusSeat = focus ? `p${((seed - seed0) % nPlayers) + 1}` : null;
    if (focus) p.automation.sets.powers.fixed = { [focusSeat]: focus };
    const st = createGame(p, { players, seed });
    let guard = 0;
    const exposed = {};
    while (st.status === 'playing' && guard++ < 3000) {
      const pid = activePlayer(st).id;
      for (const a of setsBotTurn(p, st, pid, styleOf(pid))) {
        apply(p, st, { ...a, actor: pid });
        if (st.status !== 'playing' || activePlayer(st).id !== pid) break;
      }
      // Lone cards each player leaves in their Day at the end of their turn.
      if (st.zones[`${pid}.day`]) exposed[pid] = (exposed[pid] || 0) + zoneTricks(p, st, `${pid}.day`).lone.length;
    }
    const plain = clone(st);
    delete plain.powers; // the same cards scored without any power
    const count = (type) => st.log.filter((e) => e.type === type).length;
    const piles = st.log.filter((e) => e.type === 'take' && (e.data?.revealed || e.data?.under)).length;
    // Per player: steals made and suffered, and lone cards left in their Day (summed over their turns).
    const mine = (x, type, f = () => true) => st.log.filter((e) => e.type === type && f(e, x)).length;
    // Raids (the Piper, the Robber): how many, how many met a Defender, how many found nothing.
    const raids = {};
    for (const e of st.log.filter((x) => x.data?.raid || x.type === 'raid')) {
      const k = e.type === 'raid' ? `${st.cards[e.data.card]?.defId} missed` : e.data.ward ? `${e.data.raid} warded` : e.data.raid;
      raids[k] = (raids[k] || 0) + 1;
    }
    games.push({ seed, raids, steals: count('steal'), discards: count('discard'), piles, turns: st.turn.number, players: st.players.map((x) => {
      const b = setsBreakdown(p, st, x.id);
      return { seat: x.id, focus: x.id === focusSeat, spirit: st.powers?.[x.id] || 'none', bot: styleOf(x.id), score: b.total,
        stole: mine(x, 'steal', (e) => e.actor === x.id), lost: mine(x, 'steal', (e) => e.data?.victim === x.id),
        lone: exposed[x.id] || 0, plain: setsBreakdown(p, plain, x.id).total, sets: b.zones.flatMap((z) => z.tricks.map((t) => t.label)),
        pts: b.zones.flatMap((z) => z.tricks.map((t) => [t.label, t.points * z.multiplier, z.defId])) };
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
const np = games[0]?.players.length || 4;
console.log(`${games.length} games, ${np} players. A fair spirit or seat wins ${Math.round(100 / np)}%. "power" = points its power added to its final cards.`);
const per = (k) => mean(games.filter((g) => k in g).map((g) => g[k]));
const raidKinds = [...new Set(games.flatMap((g) => Object.keys(g.raids || {})))].sort();
if (raidKinds.length) console.log(`Raids per game: ${raidKinds.map((k) => `${k} ${(games.reduce((a, g) => a + (g.raids?.[k] || 0), 0) / games.length).toFixed(2)}`).join(', ')}.`);
if (games.some((g) => 'steals' in g)) console.log(`Per game: ${per('steals').toFixed(1)} steals, ${per('discards').toFixed(1)} discards${games.some((g) => g.piles) ? ` (${per('piles').toFixed(1)} covered cards taken)` : ''}, ${per('turns').toFixed(0)} turns.`);
console.log('spirit       games  win%  score  power  most common sets (per game)');
for (const [sp, rows] of Object.entries(by).sort((a, b) => mean(b[1].map((x) => x.win)) - mean(a[1].map((x) => x.win)))) {
  const count = {};
  for (const r of rows) for (const s of r.sets) count[s] = (count[s] || 0) + 1;
  const sets = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${(v / rows.length).toFixed(1)}`).join(', ');
  console.log(`${sp.padEnd(12)} ${String(rows.length).padStart(5)} ${(100 * mean(rows.map((x) => x.win))).toFixed(0).padStart(4)}% ${mean(rows.map((x) => x.score)).toFixed(1).padStart(6)} ${('+' + mean(rows.map((x) => x.score - x.plain)).toFixed(1)).padStart(6)}  ${sets}`);
}

// The focus seat (--focus): its spirit's win rate against random spirits.
const foc = games.flatMap((g) => {
  const top = Math.max(...g.players.map((x) => x.score));
  const winners = g.players.filter((x) => x.score === top).length;
  return g.players.filter((x) => x.focus).map((x) => ({ ...x, win: x.score === top ? 1 / winners : 0 }));
});
if (foc.length) console.log(`\nfocus seat (${foc[0].spirit}): ${foc.length} games, win ${(100 * mean(foc.map((x) => x.win))).toFixed(0)}%, score ${mean(foc.map((x) => x.score)).toFixed(1)}, steals made ${mean(foc.map((x) => x.stole)).toFixed(2)}, suffered ${mean(foc.map((x) => x.lost)).toFixed(2)}`);

// By kind of bot, when some seats were spoiler bots.
const byBot = {};
for (const g of games) {
  const top = Math.max(...g.players.map((x) => x.score));
  const winners = g.players.filter((x) => x.score === top).length;
  for (const x of g.players) if (x.bot) (byBot[x.bot] ||= []).push({ ...x, win: x.score === top ? 1 / winners : 0 });
}
if (Object.keys(byBot).length > 1) {
  const extra = games.some((g) => g.players.some((x) => 'lone' in x));
  console.log(`\nbot          seats  win%  score${extra ? '  lone Day cards left  steals made  steals suffered (per player per game)' : ''}`);
  for (const [k, rows] of Object.entries(byBot)) console.log(`${k.padEnd(12)} ${String(rows.length).padStart(5)} ${(100 * mean(rows.map((x) => x.win))).toFixed(0).padStart(4)}% ${mean(rows.map((x) => x.score)).toFixed(1).padStart(6)}${extra ? `  ${mean(rows.map((x) => x.lone || 0)).toFixed(2).padStart(14)}  ${mean(rows.map((x) => x.stole || 0)).toFixed(2).padStart(11)}  ${mean(rows.map((x) => x.lost || 0)).toFixed(2).padStart(15)}` : ''}`);
}

// By seat (p1 plays first).
const bySeat = {};
for (const g of games) {
  const top = Math.max(...g.players.map((x) => x.score));
  const winners = g.players.filter((x) => x.score === top).length;
  for (const x of g.players) if (x.seat) (bySeat[x.seat] ||= []).push({ win: x.score === top ? 1 / winners : 0, score: x.score });
}
if (Object.keys(bySeat).length) {
  console.log('\nseat         games  win%  score');
  for (const [k, rows] of Object.entries(bySeat).sort()) console.log(`${k.padEnd(12)} ${String(rows.length).padStart(5)} ${(100 * mean(rows.map((x) => x.win))).toFixed(0).padStart(4)}% ${mean(rows.map((x) => x.score)).toFixed(1).padStart(6)}`);
}

// By set: how often a player makes it, what it scores (Day sets doubled), its
// share of all points, and the win rate of players who made at least one.
const bySet = {};
let players = 0;
let allPts = 0;
for (const g of games) {
  const top = Math.max(...g.players.map((x) => x.score));
  const winners = g.players.filter((x) => x.score === top).length;
  for (const x of g.players) {
    if (!x.pts) continue;
    players++;
    allPts += x.score;
    const made = new Set();
    for (const [label, pts, zone] of x.pts) {
      const r = (bySet[label] ||= { n: 0, pts: 0, day: 0, holders: 0, wins: 0 });
      r.n++; r.pts += pts; if (zone === 'day') r.day++;
      made.add(label);
    }
    for (const label of made) { bySet[label].holders++; bySet[label].wins += x.score === top ? 1 / winners : 0; }
  }
}
if (players) {
  console.log('\nset          per player  avg pts  in Day  share of points  win% when made');
  for (const [k, r] of Object.entries(bySet).sort((a, b) => b[1].pts - a[1].pts)) {
    console.log(`${k.padEnd(12)} ${(r.n / players).toFixed(2).padStart(10)} ${(r.pts / r.n).toFixed(1).padStart(8)} ${(100 * r.day / r.n).toFixed(0).padStart(6)}% ${(100 * r.pts / allPts).toFixed(0).padStart(15)}% ${(100 * r.wins / r.holders).toFixed(0).padStart(14)}%`);
  }
}
