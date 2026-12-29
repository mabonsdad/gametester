// The middle of the table in a duel game (automation style 'duel'): choose a
// hero, match powers to situations in secret, then see each situation revealed
// and settle a tie by a vote or a secret situation. Used by the Playtest table
// and the player view.
//
// The cards show each power's place on the scales and the situations it is good
// and bad at. Spotting which of those are on the table is up to the player: the
// sums are only shown when the powers are revealed.
import { cardFace, h, scaleBars } from '../ui.js';
import { t } from '../i18n.js';
import { HERO_NAMES, needOf, prosCons } from '../duel.js';
import { activePlayer, cardDef, duelCfg, duelCharacter, duelReady, duelSituations, duelTeam, duelVoters, isCharacter, player } from '../engine.js';

// What the player has chosen so far: kept while the page redraws, never saved
// or shown to anyone else, and forgotten when the turn passes.
let picks = { key: '' };

const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

// me: the player choosing at this screen (null while someone else is).
// act(action), next(): do it / go on after a result.
export function duelPanel(project, st, { me, act, next }) {
  const D = duelCfg(project);
  const root = h('section', { class: 'duel' });
  if (!duelReady(project) || !st.duel?.names) {
    root.append(h('p', {}, t('This game was made with older rules. Create a new copy of it to play with the new ones.')));
    return root;
  }
  const def = (u) => cardDef(project, st, u);
  const who = (pid) => player(st, pid).name;
  const hero = (pid) => st.duel.names[pid];
  const key = `${st.seed}:${st.turn.number}:${me}`;
  if (picks.key !== key) picks = { key, list: Array(D.size).fill(null), character: null, name: HERO_NAMES[Math.floor(Math.random() * HERO_NAMES.length)] };
  const draw = () => root.replaceChildren(...[].concat(st.pending ? result() : !me ? waiting() : st.duel.stage === 'build' ? build() : plan()).filter(Boolean));
  const title = (text, sub) => h('header', { class: 'duel-head' }, h('h2', {}, text), sub ? h('p', {}, sub) : null);
  const battleName = () => t('Battle {n} of {of}', { n: st.duel.battle, of: D.battles });

  function build() {
    const hand = st.zones[`${me}.${D.handZone}`].cards;
    const chosen = picks.list.filter(Boolean);
    const toggle = (u) => {
      const at = picks.list.indexOf(u);
      const free = picks.list.indexOf(null);
      if (at >= 0) picks.list[at] = null;
      else if (free >= 0) picks.list[free] = u;
      draw();
    };
    const pick = (u, on, onclick) => h('button', { class: `duel-pick ${on ? 'on' : ''}`, 'aria-pressed': String(on), onclick }, cardFace(def(u), { size: isCharacter(def(u)) ? 150 : 215 }));
    return [
      title(t('{who}: build your hero', { who: who(me) })),
      h('h3', {}, t('1. Who are you? Choose one.')),
      h('div', { class: 'duel-cards' }, hand.filter((u) => isCharacter(def(u))).map((u) => pick(u, picks.character === u, () => { picks.character = u; draw(); }))),
      h('h3', {}, t('2. Choose {n} powers. You keep the others, and may swap one in later.', { n: D.size })),
      h('div', { class: 'duel-cards' }, hand.filter((u) => !isCharacter(def(u))).map((u) => pick(u, chosen.includes(u), () => toggle(u)))),
      h('h3', {}, t('3. Name your hero.')),
      h('div', { class: 'duel-name-row' },
        h('input', { type: 'text', maxlength: 30, value: picks.name, 'aria-label': t('Hero name'), oninput: (e) => { picks.name = e.target.value; } }),
        h('button', { class: 'btn small', title: t('Another name'), 'aria-label': t('Another name'), onclick: () => { picks.name = HERO_NAMES[(HERO_NAMES.indexOf(picks.name) + 1) % HERO_NAMES.length]; draw(); } }, '🎲')),
      h('button', { class: 'btn primary', disabled: chosen.length < D.size || !picks.character, onclick: () => act({ type: 'build', character: picks.character, cards: chosen, name: picks.name }) }, t('This is my hero')),
    ];
  }

  function situationHead(u) {
    const need = needOf(def(u));
    return h('div', { class: 'duel-sit', title: def(u).description || '' },
      h('b', {}, def(u).name), h('span', { class: 'duel-sit-icon' }, def(u).icon || ''),
      h('span', { class: 'duel-need' }, t('Needs {what}', { what: `${need.name} ${need.icon}` })));
  }

  // A power as one line: its scales, then the situations it is good and bad at.
  function strip(u) {
    const points = prosCons(def(u).rules);
    const icons = (mark, label) => h('span', { class: `duel-icons ${mark === '+' ? 'pro' : 'con'}` }, label, points.filter((p) => p.mark === mark).map((p) => h('span', { title: `${p.name}: ${p.why}` }, p.icon)));
    return h('div', { class: 'duel-strip' },
      h('b', { class: 'duel-power-name' }, `${def(u).icon || ''} ${def(u).name}`),
      scaleBars(def(u).stats),
      h('span', { class: 'duel-lists' }, icons('+', '👍'), icons('-', '👎')));
  }

  function heroHead(pid) {
    const c = def(duelCharacter(project, st, pid));
    const need = needOf(c);
    return h('div', { class: 'duel-hero-head' }, h('b', {}, who(pid)), h('span', {}, hero(pid)),
      h('span', { class: 'duel-character', title: c.description || '' }, `${c.icon || ''} ${c.name}: +1 ${need ? `${need.name} ${need.icon}` : ''}`));
  }

  const rivals = () => h('div', { class: 'duel-rivals' }, st.players.filter((p) => p.id !== me && st.duel.names[p.id])
    .map((p) => h('section', { class: 'duel-hero' }, heroHead(p.id), duelTeam(project, st, p.id).map(strip))));

  function waiting() {
    const name = activePlayer(st).name;
    return [
      title(st.duel.stage === 'build' ? t('{who} is building a hero', { who: name }) : t('{who} is deciding in secret', { who: name }), st.duel.battle ? battleName() : ''),
      h('div', { class: 'duel-sits' }, duelSituations(project, st).map(situationHead)),
      rivals(),
    ];
  }

  function plan() {
    const mine = duelTeam(project, st, me);
    const spare = st.zones[`${me}.${D.handZone}`].cards;
    picks.list = picks.list.map((u) => (mine.includes(u) ? u : null)); // (after a swap)
    const choose = (i, u) => {
      picks.list = picks.list.map((x, k) => (k === i ? (x === u ? null : u) : x === u ? null : x));
      // The last one chooses itself.
      const left = mine.filter((x) => !picks.list.includes(x));
      if (left.length === 1 && picks.list[i]) picks.list = picks.list.map((x) => x || left[0]);
      draw();
    };
    const sits = duelSituations(project, st);
    const give = h('select', {}, mine.map((u) => h('option', { value: u }, def(u).name)));
    const take = h('select', {}, spare.map((u) => h('option', { value: u }, def(u).name)));
    return [
      title(t('{who}: which power, when?', { who: who(me) }), battleName()),
      h('p', { class: 'duel-note' }, t('Send one power to each situation. Nobody can see your choice. Best gets {best}, last gets {last}.', { best: signed(D.best), last: signed(D.last) })),
      h('section', { class: 'duel-hero mine' },
        h('div', { class: 'duel-grid' },
          heroHead(me), sits.map(situationHead),
          mine.map((u) => [strip(u), sits.map((s, i) => h('button', {
            class: `duel-send ${picks.list[i] === u ? 'on' : ''}`, 'aria-pressed': String(picks.list[i] === u), 'aria-label': t('Send {power} to {situation}', { power: def(u).name, situation: def(s).name }), onclick: () => choose(i, u),
          }, picks.list[i] === u ? `✓ ${def(s).icon || ''}` : t('Send')))]))),
      h('button', { class: 'btn primary', disabled: picks.list.some((x) => !x), onclick: () => act({ type: 'plan', order: [...picks.list] }) }, t('Lock it in')),
      h('details', { class: 'duel-help' }, h('summary', {}, t('How does a power score?')),
        h('p', {}, t('Look at the scale the situation needs. Score the number if the power is at that end, or lose it if it is at the other end.')),
        h('p', {}, t('Is the picture of the situation next to 👍? Add 2. Next to 👎? Take away 2. Does it suit your character? Add 1.'))),
      st.duel.swapped[me] || !spare.length ? null : h('details', { class: 'duel-help' },
        h('summary', {}, t('Swap a power (once per game)')),
        h('div', { class: 'duel-spare' }, spare.map(strip)),
        h('div', { class: 'duel-swap' }, h('label', {}, `${t('Out')} `, give), h('label', {}, `${t('In')} `, take),
          h('button', { class: 'btn small', onclick: () => act({ type: 'swap', give: give.value, take: take.value }) }, t('Swap')))),
      h('h3', {}, t('The others')),
      rivals(),
    ];
  }

  const partText = (p) => (p.kind === 'fit' ? `${p.name} ${signed(p.value)}` : p.kind === 'character' ? `${p.name} ${signed(p.value)}` : `${p.kind === 'help' ? '👍' : '👎'} ${signed(p.value)}`);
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
    const ranked = [...st.players].sort((a, b) => b.counters[D.counter] - a.counters[D.counter]);
    return [
      title(!r.winner ? t('{who} tie for best!', { who: names(r.tied) }) : r.winner === 'share' ? t('{who} share it', { who: names(r.tied) })
        : r.showdown ? t('{who} wins the secret situation', { who: who(r.winner) }) : r.tied.length > 1 ? t('{who} wins the vote', { who: who(r.winner) }) : t('{who} did best', { who: who(r.winner) }),
      `${battleName()} · ${t('Situation {n} of {of}', { n, of: D.size })}`),
      situationHead(r.sit),
      h('p', { class: 'duel-note' }, def(r.sit).description),
      h('div', { class: 'duel-entries' }, byScore(r.entries).map((e) => entry(e, won(e.pid) ? { cls: 'best', tag: `🏆 ${t('Best')} ${signed(D.best)}` }
        : !r.winner && r.tied.includes(e.pid) ? { cls: 'tied', tag: t('Tied') } : r.last.includes(e.pid) ? { cls: 'last', tag: `🤦 ${t('Last')} ${signed(D.last)}` } : { tag: t('Safe') }))),
      ...(r.showdown || []).map((s) => h('div', { class: 'duel-secret' }, h('h3', {}, t('Secret situation')), situationHead(s.sit), h('p', { class: 'duel-note' }, t('All powers together')),
        h('div', { class: 'duel-entries' }, byScore(s.entries).map((e) => entry(e, { cls: s.best.includes(e.pid) ? 'best' : '' }))))),
      r.winner ? null : h('div', { class: 'duel-vote' },
        h('p', {}, voters ? t('Those who tied each have 30 seconds to say why their hero did better. Then the others vote.')
          : t('There is nobody to vote, so a secret situation decides. Each hero uses all their powers together.')),
        voters ? [...r.tied.map((id) => [id, who(id)]), ['share', t('Share it')]].map(([id, label]) => h('button', { class: 'btn', onclick: () => act({ type: 'vote', winner: id }) }, label)) : null),
      h('button', { class: `btn ${!r.winner && voters ? '' : 'primary'}`, onclick: next }, `${!r.winner ? (voters ? t('No decision? Turn over a secret situation') : t('Turn over the secret situation')) : n < D.size ? t('Next situation') : last ? t('Final result') : t('Next battle')} ▶`),
      h('section', { class: 'duel-ranking' }, h('h3', {}, `🏆 ${t('Superhero Rankings')}`),
        h('ol', {}, ranked.map((p) => h('li', { value: 1 + st.players.filter((q) => q.counters[D.counter] > p.counters[D.counter]).length }, h('span', {}, `${hero(p.id)} (${p.name})`), h('b', {}, signed(p.counters[D.counter])))))),
    ];
  }

  draw();
  return root;
}
