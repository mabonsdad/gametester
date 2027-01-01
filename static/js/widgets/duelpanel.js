// The middle of the table in a duel game (automation style 'duel'): choose a
// hero, match powers to situations in secret, then see each situation revealed
// and settle a tie by a vote or a secret situation. Used by the Playtest table
// and the player view.
//
// The cards show what each power is good for and the situations it is good and bad at. Spotting which of those are on the table is up to the player: the
// sums are only shown when the powers are revealed.
import { cardFace, h, modal, traitChips } from '../ui.js';
import { t, tn } from '../i18n.js';
import { HERO_NAMES, needOf, prosCons } from '../duel.js';
import { activePlayer, cardDef, duelCfg, duelCharacter, duelReady, duelSeen, duelSituations, duelTeam, duelToDo, duelVoters, duelWins, isCharacter, player } from '../engine.js';

// What the player has chosen so far: kept while the page redraws, never saved
// or shown to anyone else, and forgotten when the turn passes.
let picks = { key: '' };
let redraw = () => {};

const handOf = (project, st, pid) => st.zones[`${pid}.${duelCfg(project).handZone}`].cards;
const freeName = (st, not) => {
  const free = HERO_NAMES.filter((n) => n !== not && !Object.values(st.duel.names).includes(n));
  return free[Math.floor(Math.random() * free.length)];
};

// Choose a card for the hero being built, or put it back.
function togglePick(project, st, u) {
  if (isCharacter(cardDef(project, st, u))) picks.character = u;
  else {
    const at = picks.list.indexOf(u);
    const free = picks.list.indexOf(null);
    if (at >= 0) picks.list[at] = null;
    else if (free >= 0) picks.list[free] = u;
  }
  redraw();
}

// A card from the player's hand, large, with only what can be done with it now.
export function duelHandCard(project, st, u, { me, act }) {
  const def = cardDef(project, st, u);
  const face = h('div', { class: 'duel-zoom' }, cardFace(def, { size: 300 }));
  const close = { label: t('Close') };
  if (!duelReady(project) || !duelToDo(project, st, me)) return modal(def.name, [face, h('p', { class: 'duel-note' }, t('Spare power. You can swap it in when you choose your powers for a battle (once per game).'))], [close]);
  if (st.duel.stage === 'build') {
    const on = picks.character === u || picks.list.includes(u);
    const full = !on && !isCharacter(def) && !picks.list.includes(null);
    return modal(def.name, [face, full ? h('p', { class: 'duel-note' }, t('You have chosen enough powers. Put one back first.')) : null],
      [close, full || (on && isCharacter(def)) ? null : { label: on ? t('Put it back') : t('Choose for my hero'), kind: 'primary', onClick: () => togglePick(project, st, u) }].filter(Boolean));
  }
  if (st.duel.swapped[me]) return modal(def.name, [face, h('p', { class: 'duel-note' }, t('You have used your swap for this game.'))], [close]);
  const dlg = modal(def.name, [face,
    h('p', { class: 'duel-note' }, t('Swap this into your hero? You can do this once per game. Which power should it replace?')),
    h('div', { class: 'duel-swap' }, duelTeam(project, st, me).map((x) => h('button', { class: 'btn', onclick: () => { dlg.close(); act({ type: 'swap', give: x, take: u }); } }, `${cardDef(project, st, x).icon || ''} ${cardDef(project, st, x).name}`)))],
  [{ label: t('Keep my hero as it is') }]);
  return dlg;
}

const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

// me: the player choosing at this screen (null while someone else is).
// act(action), next(): do it / go on after a result.
// self: in an online game, whose screen this is (each voter then votes on their own).
export function duelPanel(project, st, { me, act, next, self = null }) {
  const D = duelCfg(project);
  const root = h('section', { class: 'duel' });
  if (!duelReady(project) || !st.duel?.names) {
    root.append(h('p', {}, t('This game was made with older rules. Create a new copy of it to play with the new ones.')));
    return root;
  }
  const def = (u) => cardDef(project, st, u);
  const who = (pid) => player(st, pid).name;
  const hero = (pid) => st.duel.names[pid];
  // (Not the turn number: others may finish while this player is still choosing.)
  const key = [st.seed, st.duel.stage, st.duel.battle, me, me && st.duel.stage === 'build' ? [...handOf(project, st, me)].sort() : ''].join();
  if (picks.key !== key) picks = { key, list: Array(D.size).fill(null), character: null, name: freeName(st) };
  // One press is enough: nothing can be pressed again until the move has been made or refused.
  const send = async (fn) => {
    root.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    if (await fn() === false) draw();
  };
  const draw = () => root.replaceChildren(...[].concat(st.pending ? result() : !me ? waiting() : st.duel.stage === 'build' ? build() : plan()).filter(Boolean));
  const title = (text, sub) => h('header', { class: 'duel-head' }, h('h2', {}, text), sub ? h('p', {}, sub) : null);
  const battleName = () => t('Battle {n} of {of}', { n: st.duel.battle, of: D.battles });

  function build() {
    const hand = handOf(project, st, me);
    const chosen = picks.list.filter(Boolean);
    const missing = [picks.character ? '' : t('a character'), chosen.length < D.size ? tn(D.size - chosen.length, '{n} more power', '{n} more powers') : ''].filter(Boolean);
    const pick = (u, on, onclick) => h('button', { class: `duel-pick ${on ? 'on' : ''}`, 'aria-pressed': String(on), onclick }, cardFace(def(u), { size: 215 }));
    return [
      title(t('{who}: build your hero', { who: who(me) })),
      h('h3', {}, t('1. Who are you? Choose one.')),
      h('div', { class: 'duel-cards' }, hand.filter((u) => isCharacter(def(u))).map((u) => pick(u, picks.character === u, () => togglePick(project, st, u)))),
      h('h3', {}, t('2. Choose {n} powers. You keep the others, and may swap one in later.', { n: D.size })),
      h('div', { class: 'duel-cards' }, hand.filter((u) => !isCharacter(def(u))).map((u) => pick(u, chosen.includes(u), () => togglePick(project, st, u)))),
      h('h3', {}, t('3. Name your hero.')),
      h('div', { class: 'duel-name-row' },
        h('input', { type: 'text', maxlength: 30, value: picks.name, 'aria-label': t('Hero name'), oninput: (e) => { picks.name = e.target.value; } }),
        h('button', { class: 'btn small', title: t('Another name'), 'aria-label': t('Another name'), onclick: () => { picks.name = freeName(st, picks.name); draw(); } }, '🎲')),
      h('button', { class: 'btn primary', disabled: missing.length > 0, onclick: () => send(() => act({ type: 'build', character: picks.character, cards: chosen, name: picks.name })) }, t('This is my hero')),
      missing.length ? h('p', { class: 'duel-note' }, t('Still to choose: {what}', { what: missing.join(', ') })) : null,
    ];
  }

  function situationHead(u) {
    const need = needOf(def(u));
    return h('div', { class: 'duel-sit', title: def(u).description || '' },
      h('b', {}, def(u).name), h('span', { class: 'duel-sit-icon' }, def(u).icon || ''),
      h('span', { class: 'duel-need' }, t('Needs {what}', { what: `${need.name} ${need.icon}` })));
  }

  // The pictures of the situations a card is good and bad at.
  const lists = (u) => {
    const points = prosCons(def(u).rules);
    const icons = (mark, label) => h('span', { class: `duel-icons ${mark === '+' ? 'pro' : 'con'}` }, label, points.filter((p) => p.mark === mark).map((p) => h('span', { title: `${p.name}: ${p.why}` }, p.icon)));
    return points.length ? h('span', { class: 'duel-lists' }, icons('+', '👍'), icons('-', '👎')) : null;
  };

  // A power as two lines: its numbers, and the situations it is good and bad at.
  function strip(u) {
    return h('div', { class: 'duel-strip' },
      h('b', { class: 'duel-power-name' }, `${def(u).icon || ''} ${def(u).name}`),
      traitChips(def(u).stats),
      lists(u));
  }

  function heroHead(pid) {
    const c = def(duelCharacter(project, st, pid));
    const need = needOf(c);
    return h('div', { class: 'duel-hero-head' }, h('b', {}, who(pid)), h('span', {}, hero(pid)),
      h('span', { class: 'duel-character', title: c.description || '' }, `${c.icon || ''} ${c.name}: +1 ${need ? `${need.name} ${need.icon}` : ''}`), lists(duelCharacter(project, st, pid)));
  }

  const rivals = () => h('div', { class: 'duel-rivals' }, st.players.filter((p) => p.id !== me && st.duel.names[p.id])
    .map((p) => h('section', { class: 'duel-hero' }, heroHead(p.id), duelTeam(project, st, p.id).map(strip))));

  function waiting() {
    const name = st.players.filter((p) => duelToDo(project, st, p.id)).map((p) => p.name).join(', ') || activePlayer(st).name;
    const ready = self && !duelToDo(project, st, self);
    return [
      title(ready ? t('You are ready. Waiting for {who}', { who: name }) : st.duel.stage === 'build' ? t('{who} is building a hero', { who: name }) : t('{who} is deciding in secret', { who: name }), st.duel.battle ? battleName() : ''),
      h('div', { class: 'duel-sits' }, duelSituations(project, st).map(situationHead)),
      rivals(),
    ];
  }

  function plan() {
    const mine = duelTeam(project, st, me);
    const spare = handOf(project, st, me);
    const canSwap = !st.duel.swapped[me] && spare.length;
    picks.list = picks.list.map((u) => (mine.includes(u) ? u : null)); // (after a swap)
    const choose = (i, u) => {
      picks.list = picks.list.map((x, k) => (k === i ? (x === u ? null : u) : x === u ? null : x));
      // The last one chooses itself.
      const left = mine.filter((x) => !picks.list.includes(x));
      if (left.length === 1 && picks.list[i]) picks.list = picks.list.map((x) => x || left[0]);
      draw();
    };
    const sits = duelSituations(project, st);
    return [
      title(t('{who}: which power, when?', { who: who(me) }), battleName()),
      h('p', { class: 'duel-note' }, t('Send one power to each situation. Nobody can see your choice. The best score in each situation wins {n}. Whoever wins the most in this battle gets {bonus} more.', { n: D.best, bonus: D.bonus })),
      h('section', { class: 'duel-hero mine' },
        h('div', { class: 'duel-grid' },
          heroHead(me), sits.map(situationHead),
          mine.map((u) => [strip(u), sits.map((s, i) => h('button', {
            class: `duel-send ${picks.list[i] === u ? 'on' : ''}`, 'aria-pressed': String(picks.list[i] === u), 'aria-label': t('Send {power} to {situation}', { power: def(u).name, situation: def(s).name }), onclick: () => choose(i, u),
          }, picks.list[i] === u ? `✓ ${def(s).icon || ''}` : t('Send')))]))),
      h('button', { class: 'btn primary', disabled: picks.list.some((x) => !x), onclick: () => send(() => act({ type: 'plan', order: [...picks.list] })) }, t('Lock it in')),
      h('details', { class: 'duel-help' }, h('summary', {}, t('How does a power score?')),
        h('p', {}, t('Look at what the situation needs. If your power has it, score the number. If not, score 0.')),
        h('p', {}, t('Is the picture of the situation next to 👍 on your power or your character? Add 2. Next to 👎? Take away 2. Does it need what your character is good for? Add 1.'))),
      !spare.length ? null : h('section', { class: 'duel-hero duel-spare' },
        h('b', {}, canSwap ? t('Your spare powers: swap one in, once per game') : t('Your spare powers (you have used your swap)')),
        spare.map((u) => h('div', { class: 'duel-spare-row' }, strip(u), canSwap ? h('button', { class: 'btn small', 'aria-label': t('Swap in {power}', { power: def(u).name }), onclick: () => duelHandCard(project, st, u, { me, act }) }, `🔁 ${t('Swap in')}`) : null))),
      h('h3', {}, t('The others')),
      rivals(),
    ];
  }

  const partText = (p) => (p.kind === 'fit' ? `${p.name} ${signed(p.value)}` : p.kind === 'character' ? `${p.name} ${signed(p.value)}` : `${p.kind === 'help' ? '👍' : '👎'} ${p.kind !== 'fit' && p.icon ? `${p.icon} ` : ''}${signed(p.value)}`);
  const entry = (e, { cls = '', tag = '' } = {}) => h('div', { class: `duel-entry ${cls}` },
    h('span', {}, who(e.pid)),
    h('b', {}, e.card ? `${def(e.card).icon || ''} ${def(e.card).name}` : hero(e.pid)),
    h('div', { class: 'duel-total' }, signed(e.total)),
    h('div', {}, e.parts.map(partText).join(' · ')),
    e.card ? e.parts.filter((p) => p.why).map((p) => h('i', {}, p.why)) : null,
    tag ? h('b', { class: 'duel-tag' }, tag) : null);
  const byScore = (entries) => [...entries].sort((a, b) => b.total - a.total);

  function result() {
    const r = st.duel.results.at(-1);
    const n = st.duel.results.length;
    const voters = duelVoters(st, r).length;
    const names = (ids) => ids.map(who).join(' + ');
    const won = (pid) => r.winner === pid || (r.winner === 'share' && r.tied.includes(pid));
    const last = n >= D.size && st.duel.battle >= D.battles;
    const wins = duelWins(st);
    // Online only the voters decide, each on their own screen.
    const mayVote = voters && (!self || duelVoters(st, r).some((p) => p.id === self));
    const waitingVote = !r.winner && voters && !mayVote;
    const vote = (id) => send(() => act({ type: 'vote', winner: id, ...(self ? { seen: duelSeen(st) } : {}) }));
    const ranked = [...st.players].sort((a, b) => b.counters[D.counter] - a.counters[D.counter]);
    return [
      title(!r.winner ? t('{who} tie for best!', { who: names(r.tied) }) : r.winner === 'share' ? t('{who} share it', { who: names(r.tied) })
        : r.showdown ? t('{who} wins the secret situation', { who: who(r.winner) }) : r.tied.length > 1 ? t('{who} wins the vote', { who: who(r.winner) }) : t('{who} did best', { who: who(r.winner) }),
      `${battleName()} · ${t('Situation {n} of {of}', { n, of: D.size })}`),
      situationHead(r.sit),
      h('p', { class: 'duel-note' }, def(r.sit).description),
      h('div', { class: 'duel-entries' }, byScore(r.entries).map((e) => entry(e, won(e.pid) ? { cls: 'best', tag: `🏆 ${t('Wins')} ${signed(D.best)}` }
        : !r.winner && r.tied.includes(e.pid) ? { cls: 'tied', tag: t('Tied') } : {}))),
      ...(r.showdown || []).map((s) => h('div', { class: 'duel-secret' }, h('h3', {}, t('Secret situation')), situationHead(s.sit), h('p', { class: 'duel-note' }, t('All powers together')),
        h('div', { class: 'duel-entries' }, byScore(s.entries).map((e) => entry(e, { cls: s.best.includes(e.pid) ? 'best' : '' }))))),
      r.winner ? null : h('div', { class: 'duel-vote' },
        h('p', {}, voters ? t('Those who tied each have 30 seconds to say why their hero did better. Then the others vote.')
          : t('There is nobody to vote, so a secret situation decides. Each hero uses all their powers together.')),
        mayVote ? [...r.tied.map((id) => [id, who(id)]), ['share', t('Share it')]].map(([id, label]) => h('button', { class: `btn ${self && r.votes?.[self] === id ? 'primary' : ''}`, 'aria-pressed': self ? String(r.votes?.[self] === id) : undefined, onclick: () => vote(id) }, label)) : null,
        self && voters ? h('p', { class: 'duel-note' }, t('Voted: {n} of {of}', { n: Object.keys(r.votes || {}).length, of: voters })) : null),
      r.bonus ? h('p', { class: 'duel-bonus' }, `🌟 ${t('Most wins in this battle: {who}. Bonus {n}!', { who: names(r.bonus), n: signed(D.bonus) })}`) : null,
      waitingVote ? null : h('button', { class: `btn ${!r.winner && voters ? '' : 'primary'}`, onclick: () => send(async () => next()) }, `${!r.winner ? (voters ? t('No decision? Turn over a secret situation') : t('Turn over the secret situation')) : n < D.size ? t('Next situation') : last ? t('Final result') : t('Next battle')} ▶`),
      h('section', { class: 'duel-ranking' }, h('h3', {}, `🏆 ${t('Superhero Rankings')}`),
        h('ol', {}, ranked.map((p) => h('li', { value: 1 + st.players.filter((q) => q.counters[D.counter] > p.counters[D.counter]).length }, h('span', {}, `${hero(p.id)} (${p.name})`, h('small', { title: t('Situations won in this battle') }, ' ★'.repeat(wins[p.id]))), h('b', {}, signed(p.counters[D.counter])))))),
    ];
  }

  // The page is redrawn while others play: keep typing where you were.
  const typing = document.activeElement?.matches?.('.duel-name-row input') ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  draw();
  redraw = draw;
  if (typing) queueMicrotask(() => { const el = root.querySelector('.duel-name-row input'); if (el?.isConnected) { el.focus(); el.setSelectionRange(...typing); } });
  return root;
}
