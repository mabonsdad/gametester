// The middle of the table in a duel game (automation style 'duel'): choose a
// hero, match powers to situations in secret, then see each round judged and
// settle a level battle by a vote or a secret situation. Used by the Playtest table and the player view.
import { cardFace, h } from '../ui.js';
import { t } from '../i18n.js';
import { combine, pointsFor, schedule } from '../duel.js';
import { activePlayer, cardDef, duelCfg, duelPairs, duelRival, duelSituations, duelVoters, player } from '../engine.js';

// What the player has ticked so far: kept while the page redraws, never saved
// or shown to anyone else, and forgotten when the turn passes.
let picks = { key: '', list: [] };

// me: the player choosing at this screen (null while someone else is).
// act(action), next(): do it / go on after the results.
export function duelPanel(project, st, { me, act, next }) {
  const D = duelCfg(project);
  const def = (u) => cardDef(project, st, u);
  const cards = (zone) => st.zones[zone]?.cards || [];
  const who = (pid) => (pid && pid !== 'rival' ? player(st, pid).name : D.rivalName);
  const key = `${st.seed}:${st.turn.number}:${me}`;
  if (picks.key !== key) picks = { key, list: Array(D.size).fill(null) };
  const root = h('section', { class: 'duel' });
  const draw = () => root.replaceChildren(...[].concat(st.pending ? results() : !me ? waiting() : st.duel.stage === 'build' ? build() : plan()).filter(Boolean));
  const title = (text, sub) => h('header', { class: 'duel-head' }, h('h2', {}, text), sub ? h('p', {}, sub) : null);
  const battleName = () => t('Battle {n} of {of}', { n: st.duel.battle, of: schedule(st.players.length).length });

  function build() {
    const chosen = picks.list.filter(Boolean);
    const toggle = (u) => {
      const at = picks.list.indexOf(u);
      const free = picks.list.indexOf(null);
      if (at >= 0) picks.list[at] = null;
      else if (free >= 0) picks.list[free] = u;
      draw();
    };
    return [
      title(t('{who}: build your hero', { who: who(me) }), t('Choose {n} powers. You keep the others in your hand, and may swap one in later.', { n: D.size })),
      h('div', { class: 'duel-cards' }, cards(`${me}.${D.handZone}`).map((u) => h('button', { class: `duel-pick ${chosen.includes(u) ? 'on' : ''}`, 'aria-pressed': String(chosen.includes(u)), onclick: () => toggle(u) }, cardFace(def(u), { size: 215 })))),
      h('button', { class: 'btn primary', disabled: chosen.length < D.size, onclick: () => act({ type: 'build', cards: chosen }) }, t('This is my hero')),
    ];
  }

  function waiting() {
    return [
      title(st.duel.stage === 'build' ? t('{who} is building a hero', { who: activePlayer(st).name }) : t('{who} is deciding in secret', { who: activePlayer(st).name }), st.duel.battle ? battleName() : ''),
      h('div', { class: 'duel-cards' }, duelSituations(project, st).map((u) => cardFace(def(u), { size: 150 }))),
    ];
  }

  // One power as a row in a situation's column: does the situation help it, and its numbers.
  function powerRow(u, sit, { on, onclick } = {}) {
    const d = def(u);
    const points = pointsFor(d, sit);
    return h(onclick ? 'button' : 'div', { class: `duel-power ${on ? 'on' : ''}`, onclick, ...(onclick ? { 'aria-pressed': String(!!on) } : {}), title: points.map((p) => p.why).join(' ') },
      h('span', { class: 'duel-name' }, `${d.icon || ''} ${d.name}`),
      h('span', { class: 'duel-facts' }, points.map((p) => (p.mark === '+' ? '👍' : '👎')).join(''), ' ',
        Object.entries(d.stats || {}).map(([k, v]) => h('span', { title: k }, `${k[0].toUpperCase()}${v} `))));
  }

  function plan() {
    const mine = cards(`${me}.${D.teamZone}`);
    const rival = duelRival(project, st, me);
    const theirs = cards(rival ? `${rival}.${D.teamZone}` : D.rivalZone);
    picks.list = picks.list.map((u) => (mine.includes(u) ? u : null)); // (after a swap)
    const choose = (i, u) => {
      picks.list = picks.list.map((x, k) => (k === i ? (x === u ? null : u) : x === u ? null : x));
      // The last one chooses itself.
      const left = mine.filter((x) => !picks.list.includes(x));
      if (left.length === 1 && picks.list[i]) picks.list = picks.list.map((x) => x || left[0]);
      draw();
    };
    const give = h('select', {}, mine.map((u) => h('option', { value: u }, def(u).name)));
    const take = h('select', {}, cards(`${me}.${D.handZone}`).map((u) => h('option', { value: u }, def(u).name)));
    return [
      title(t('{who}: which power, when?', { who: who(me) }), `${battleName()} · ${t('against {who}', { who: who(rival) })}`),
      h('p', { class: 'duel-note' }, t('Send one power to each situation. Best of {n}. Your rival cannot see your choice.', { n: D.size })),
      h('p', { class: 'duel-note' }, Object.keys(def(mine[0]).stats || {}).map((k) => `${k[0].toUpperCase()} = ${k}`).join(' · ')),
      h('div', { class: 'duel-cols' }, duelSituations(project, st).map((s, i) => h('div', { class: 'duel-col' },
        cardFace(def(s), { size: 170 }),
        h('b', {}, t('Your powers')),
        mine.map((u) => powerRow(u, def(s), { on: picks.list[i] === u, onclick: () => choose(i, u) })),
        h('b', {}, t('{who} could send', { who: who(rival) })),
        theirs.map((u) => powerRow(u, def(s)))))),
      h('button', { class: 'btn primary', disabled: picks.list.some((x) => !x), onclick: () => act({ type: 'plan', order: [...picks.list] }) }, t('Lock it in')),
      st.duel.swapped[me] || !cards(`${me}.${D.handZone}`).length ? null : h('details', { class: 'duel-swap' },
        h('summary', {}, t('Swap a power (once per game)')),
        h('div', {}, h('label', {}, `${t('Out')} `, give), h('label', {}, `${t('In')} `, take),
          h('button', { class: 'btn small', onclick: () => act({ type: 'swap', give: give.value, take: take.value }) }, t('Swap')))),
    ];
  }

  function results() {
    const last = st.duel.battle >= schedule(st.players.length).length;
    const open = st.duel.results.some((r) => !r.winner);
    const canVote = st.duel.results.some((r) => !r.winner && duelVoters(st, r).length);
    const side = (name, score, why, won) => h('div', { class: `duel-side ${won ? 'won' : ''}` },
      h('div', {}, h('b', {}, name), ' ', h('span', { class: 'duel-score' }, String(score))),
      why.map((x) => h('div', { class: 'duel-why' }, x)));
    const totals = (pid) => Object.entries(combine(cards(pid ? `${pid}.${D.teamZone}` : D.rivalZone).map(def)).stats).map(([k, v]) => `${v} ${k}`).join(' · ');
    const cardLine = (u) => `${def(u).icon || ''} ${def(u).name}`;
    return [
      title(battleName()),
      ...st.duel.results.map((r, k) => {
        const vote = (winner) => act({ type: 'vote', battle: k, winner });
        const voters = duelVoters(st, r).length;
        return h('article', { class: 'duel-result' },
          h('h3', {}, !r.winner ? t('{a} and {b} are level!', { a: who(r.a), b: who(r.b) })
            : r.winner === 'both' ? t('{a} and {b} share it', { a: who(r.a), b: who(r.b) })
              : r.showdown ? t('{who} wins the secret situation', { who: who(r.winner) })
                : r.level ? t('{who} wins the vote', { who: who(r.winner) })
                : t('{who} wins {x}-{y}', { who: who(r.winner), x: Math.max(r.wonA, r.wonB), y: Math.min(r.wonA, r.wonB) })),
          h('div', { class: 'duel-names' }, h('b', {}, who(r.a)), h('b', {}, who(r.b))),
          r.rounds.map((x) => h('div', { class: 'duel-round' },
            h('div', { class: 'duel-sit' }, `${def(x.sit).icon || ''} ${def(x.sit).name}`, x.winner ? null : ` · ${t('draw')}`),
            side(cardLine(x.cardA), x.a, x.why.a, x.winner === 'a'), side(cardLine(x.cardB), x.b, x.why.b, x.winner === 'b'))),
          (r.showdown || []).map((x) => h('div', { class: 'duel-round duel-secret' },
            h('div', { class: 'duel-sit' }, `${t('Secret situation')}: ${cardLine(x.sit)}`, x.winner ? null : ` · ${t('draw')}`),
            side(t('All powers together'), x.a, [totals(r.a), ...x.why.a], x.winner === 'a'), side(t('All powers together'), x.b, [totals(r.b), ...x.why.b], x.winner === 'b'))),
          r.winner ? null : h('div', { class: 'duel-vote' },
            h('p', {}, voters ? t('You each have 30 seconds to say why your hero did better. Then the others vote.')
              : t('There is nobody to vote, so a secret situation decides. Each hero uses all their powers together.')),
            voters ? [[r.a, who(r.a)], [r.b, who(r.b)], ['both', t('Share it')]].map(([id, label]) => h('button', { class: 'btn', onclick: () => vote(id) }, label)) : null));
      }),
      h('button', { class: `btn ${canVote ? '' : 'primary'}`, onclick: next }, `${canVote ? t('No decision? Turn over a secret situation') : open ? t('Turn over the secret situation') : last ? t('See who won') : t('Next battle')} ▶`),
    ];
  }

  draw();
  return root;
}
