// Project data model: defaults, normalisation, and a sample game.
//
// A project is plain JSON so it can be stored on the server, in the browser,
// exported, diffed and handed to an AI. See docs/PLAN.md for the full schema.

export const SCHEMA = 1;

export function uid(prefix = '') {
  return prefix + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
}

export const LAYOUTS = {
  stack: 'Pile (top card shows)',
  spread: 'Row (all cards show)',
  hand: 'Hand (fanned, private to owner)',
};

export const SETUP_OPS = {
  shuffle: 'Shuffle a zone',
  deal: 'Deal N cards to each player',
  move: 'Move N cards between zones',
  counter: 'Set a counter for every player',
};

// Optional rules automation. 'free' style = sandbox table (the original
// behaviour); 'tricks' = trick-taking engine (follow suit, trumps, tricks).
// Scoring rules and end conditions use formulas (see expr.js) and work in
// either style.
export const STYLES = {
  free: 'Free-form: any card can go anywhere; players apply the rules',
  tricks: 'Trick-taking: play one card to a trick; highest wins (Whist, Hearts, Spades…)',
  shedding: 'Shedding: match the colour or value of the top card; first to empty their hand wins',
  sets: 'Set collection: lay sets in front of you; a few actions per turn; best combination scores',
};
export const SETS_END = {
  round: 'When the draw pile runs out, finish the round (equal turns), then end',
  now: 'When the draw pile runs out, end after that turn',
  off: 'Only by the end conditions below',
};
export const ENFORCE = {
  off: 'Off - no checks',
  warn: 'Warn - allow, but log a warning',
  strict: 'Strict - block illegal moves',
};
export const SCORE_EVENTS = {
  trickWon: 'a trick is won', handEnd: 'a hand / round ends', turnEnd: 'a turn ends',
  announcement: 'a required announcement is made', penalty: 'a player is penalised for a missed announcement',
};
export const SCORE_WHO = {
  each: 'each player', team: 'each team',
  winner: 'the winner (of the trick, who went out, or who made the catch)', winnerTeam: "the winner's team",
  active: 'the player concerned (whose turn ended / who announced / who was penalised)',
};
export const MISSED = { catch: 'Other players can catch them', auto: 'Penalty applied automatically', none: 'Only recorded' };
export const STACKING = { off: 'No stacking', same: 'Same draw card only (+2 on +2, +4 on +4)', any: 'Any draw card on any draw card' };
export const END_AT = { handEnd: 'each hand / round', trickWon: 'each trick', turnEnd: 'each turn' };

export function defaultAutomation() {
  return {
    style: 'free',
    enforce: 'warn',
    autoScore: true,
    teams: 'none',
    tricks: {
      zone: 'trick',
      wonZone: 'won',
      suitStat: 'suit',
      rankStat: 'rank',
      followSuit: true,
      trump: 'none', // none | fixed | lastDealt
      trumpSuit: '',
      firstLead: 'leftOfDealer', // leftOfDealer | dealer
      redeal: true,
    },
    shedding: {
      drawZone: 'deck',
      discardZone: 'discard',
      colourStat: 'colour',
      valueStat: 'value',
      effectStat: 'effect',
      wildColour: 'Wild',
      playDrawn: true,
      stackDraws: 'off',
    },
    sets: {
      drawZone: 'deck',
      marketZone: 'market', // face-up cards that can be swapped ('' = none)
      discardZone: 'discard',
      actions: 2, // actions per turn
      handLimit: 6, // discard down to this at the end of a turn (0 = no limit)
      valueStat: 'value',
      zones: [ // per-player zones that score: { zone, multiplier, secret (scored only at the end) }
        { zone: 'day', multiplier: 2, secret: false },
        { zone: 'night', multiplier: 1, secret: true },
      ],
      giveZone: 'day', // other players' zone you can complete a trick in ('' = not allowed)
      captureZone: 'night', // where a trick you complete there goes
      giveNeedsTrick: true,
      counter: 'score',
      combos: [], // { id, label, pattern: 'werewolf + villager', points: '' (sum of values) | formula using sum, count }
      endWhenEmpty: 'round', // lastTurn (everyone one more turn) | round | now | off
      arrange: 'manual', // stackable zones: 'auto' groups tricks automatically, 'manual' = players stack them
    },
    announcements: [], // { id, label, check, when, ifMissed, penaltyDraw, penaltyCounter, penaltyAmount, aiCatch, remind }
    scoring: [], // { event, who, counter, expr, when, label }
    endWhen: [], // { at, expr, winner: '' (players matching) | counter id (highest) , label }
  };
}

export function defaultZones() {
  return [
    { id: 'deck', name: 'Draw pile', scope: 'shared', layout: 'stack', faceUp: false, visibility: 'public' },
    { id: 'discard', name: 'Discard pile', scope: 'shared', layout: 'stack', faceUp: true, visibility: 'public' },
    { id: 'table', name: 'Table', scope: 'shared', layout: 'spread', faceUp: true, visibility: 'public' },
    { id: 'hand', name: 'Hand', scope: 'player', layout: 'hand', faceUp: true, visibility: 'owner', builtin: true },
    { id: 'tableau', name: 'In front of player', scope: 'player', layout: 'spread', faceUp: true, visibility: 'public' },
  ];
}

export function blankProject(name = 'Untitled game') {
  const now = Date.now();
  return {
    schema: SCHEMA,
    id: uid('p_'),
    name,
    description: '',
    created: now,
    updated: now,
    players: { min: 2, max: 6, default: 4 },
    cardBack: { color: '#2d4f7c', image: null, label: '' },
    zones: defaultZones(),
    counters: [{ id: 'score', name: 'Score', start: 0 }],
    setup: [
      { op: 'shuffle', zone: 'deck' },
      { op: 'deal', from: 'deck', to: 'hand', count: 5 },
    ],
    turn: {
      phases: [
        { name: 'Draw', description: 'Draw a card.' },
        { name: 'Play', description: 'Play cards from your hand.' },
        { name: 'End', description: 'Tidy up and pass the turn.' },
      ],
      drawAtStart: { count: 1, from: 'deck' },
      firstPlayer: 'seat1',
      direction: 'clockwise',
    },
    rules: {
      intro: '', // optional story, shown first without a heading
      overview: '',
      setup: '',
      objective: '',
      turnRules: '',
      turnEnd: '', // the end of a turn (e.g. a hand limit), shown after the turn rules
      endGame: '',
      scoring: '',
      aiHints: '',
    },
    automation: defaultAutomation(),
    theme: '', // the player view's look (see themes.js)
    variants: [], // player options: { id, label, description, default, choices: [{ label, set: { 'path.to.setting': value } }] }
    cards: [],
  };
}

export function blankCard(project) {
  return {
    id: uid('k_'),
    name: 'New card',
    description: '',
    rules: '',
    count: 1,
    startZone: project.zones.find((z) => z.scope === 'shared' && z.layout === 'stack')?.id || 'deck',
    color: '#f4efe3',
    image: null,
    imageMode: 'art',
    icon: '', // an emoji shown as the card's picture when it has no image
    stats: {},
    tags: [],
  };
}

// Fill in anything missing so older/hand-edited projects keep working.
export function normalizeProject(p) {
  const base = blankProject(p.name || 'Untitled game');
  const out = { ...base, ...p };
  out.players = { ...base.players, ...(p.players || {}) };
  out.cardBack = { ...base.cardBack, ...(p.cardBack || {}) };
  out.turn = { ...base.turn, ...(p.turn || {}) };
  out.turn.drawAtStart = { ...base.turn.drawAtStart, ...(out.turn.drawAtStart || {}) };
  out.rules = { ...base.rules, ...(p.rules || {}) };
  const A = p.automation || {};
  out.automation = {
    ...base.automation, ...A,
    tricks: { ...base.automation.tricks, ...(A.tricks || {}) },
    shedding: { ...base.automation.shedding, ...(A.shedding || {}) },
    sets: { ...base.automation.sets, ...(A.sets || {}) },
    scoring: Array.isArray(A.scoring) ? A.scoring : [],
    endWhen: Array.isArray(A.endWhen) ? A.endWhen : [],
    announcements: Array.isArray(A.announcements) ? A.announcements : [],
  };
  out.zones = Array.isArray(p.zones) && p.zones.length ? p.zones : base.zones;
  if (!out.zones.some((z) => z.id === 'hand')) out.zones.push(defaultZones()[3]);
  out.counters = Array.isArray(p.counters) ? p.counters : base.counters;
  out.variants = Array.isArray(p.variants) ? p.variants : [];
  out.setup = Array.isArray(p.setup) ? p.setup : base.setup;
  out.cards = (p.cards || []).map((c) => ({ ...blankCard(out), ...c, stats: c.stats || {}, tags: c.tags || [] }));
  return out;
}

export function zoneDef(project, defId) {
  return project.zones.find((z) => z.id === defId);
}

export function slug(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'zone';
}

// ------------------------------------------------------------------ sample
// An original small "capture" game so the harness has something to play
// straight away. It is deliberately simple and a bit flawed, so there is
// something for the playtest/analysis tools to find.
export function sampleProject() {
  const p = blankProject('Harbour Lights (sample)');
  p.description = 'A small capture game for 2-5 players, included to try out the test bench.';
  p.players = { min: 2, max: 5, default: 3 };
  p.cardBack = { color: '#1f3b57', image: null, label: 'HARBOUR LIGHTS' };
  p.zones = [
    { id: 'deck', name: 'Sea (draw pile)', scope: 'shared', layout: 'stack', faceUp: false, visibility: 'public' },
    { id: 'harbour', name: 'Harbour', scope: 'shared', layout: 'spread', faceUp: true, visibility: 'public' },
    { id: 'discard', name: 'Wreckage (discard)', scope: 'shared', layout: 'stack', faceUp: true, visibility: 'public' },
    { id: 'hand', name: 'Hand', scope: 'player', layout: 'hand', faceUp: true, visibility: 'owner', builtin: true },
    { id: 'haul', name: 'Haul', scope: 'player', layout: 'spread', faceUp: true, visibility: 'public' },
  ];
  p.counters = [{ id: 'score', name: 'Score', start: 0 }];
  p.setup = [
    { op: 'shuffle', zone: 'deck' },
    { op: 'deal', from: 'deck', to: 'hand', count: 4 },
    { op: 'move', from: 'deck', to: 'harbour', count: 4, faceUp: true },
  ];
  p.turn = {
    phases: [
      { name: 'Draw', description: 'Draw 1 card from the Sea (done automatically).' },
      { name: 'Sail', description: 'Play exactly one card from your hand.' },
    ],
    drawAtStart: { count: 1, from: 'deck' },
    firstPlayer: 'seat1',
    direction: 'clockwise',
  };
  p.rules = {
    overview: 'Players are harbour masters guiding boats in at night. Boats come in four colours, numbered 1-6.',
    objective: 'Have the highest Score when the game ends.',
    turnRules:
      'On your turn, after drawing, play exactly ONE card from your hand:\n' +
      '- CAPTURE: if your boat has the same number as a boat in the Harbour, move both cards to your Haul and add their two numbers to your Score.\n' +
      '- MOOR: otherwise place your card face up in the Harbour.\n' +
      '- Lighthouse cards capture any ONE Harbour boat of your choice (score that boat\'s number + 2).\n' +
      '- Storm cards send every card in the Harbour to the Wreckage; the player who plays a Storm scores 1.\n' +
      'Then end your turn.',
    endGame: 'When the Sea is empty and every hand is empty, the game ends.',
    scoring: 'Score is tracked with the Score counter. Highest Score wins; ties are shared.',
    aiHints: 'Capturing high numbers is strong. Avoid mooring a boat that the next player can easily capture.',
  };
  const colours = [
    ['Amber', '#f3c969'], ['Teal', '#7fd0c6'], ['Violet', '#b9a3e3'], ['Coral', '#f39a8b'],
  ];
  for (const [cname, col] of colours) {
    for (let v = 1; v <= 6; v++) {
      p.cards.push({
        ...blankCard(p), id: `k_${cname.toLowerCase()}${v}`, name: `${cname} ${v}`,
        description: `${cname} boat`, rules: '', count: 1, color: col,
        stats: { number: v, colour: cname }, tags: ['boat'],
      });
    }
  }
  p.cards.push({
    ...blankCard(p), id: 'k_lighthouse', name: 'Lighthouse', description: 'Special',
    rules: 'Capture any one boat in the Harbour. Score its number + 2.', count: 3, color: '#fff7d6',
    stats: {}, tags: ['special'],
  });
  p.cards.push({
    ...blankCard(p), id: 'k_storm', name: 'Storm', description: 'Special',
    rules: 'Every card in the Harbour goes to the Wreckage. Score 1.', count: 2, color: '#a9b4c2',
    stats: {}, tags: ['special'],
  });
  return p;
}

// ------------------------------------------------------------------ playing cards
export const SUITS = [
  { name: 'Spades', symbol: '♠', red: false },
  { name: 'Hearts', symbol: '♥', red: true },
  { name: 'Diamonds', symbol: '♦', red: true },
  { name: 'Clubs', symbol: '♣', red: false },
];
const RANK_NAMES = { 11: ['J', 'Jack'], 12: ['Q', 'Queen'], 13: ['K', 'King'], 14: ['A', 'Ace'], 1: ['A', 'Ace'] };

// A standard deck as card definitions with stats { suit, rank } (rank 2-14,
// ace high unless aceLow). Tagged 'playing-card' for the classic card face.
export function standardDeck(project, { aceLow = false, jokers = 0 } = {}) {
  const cards = [];
  const start = project.zones.find((z) => z.scope === 'shared' && z.layout === 'stack')?.id || 'deck';
  for (const s of SUITS) {
    for (let r = 2; r <= 14; r++) {
      const rank = aceLow && r === 14 ? 1 : r;
      const [short, long] = RANK_NAMES[rank] || [String(rank), String(rank)];
      cards.push({
        ...blankCard(project), id: `k_${short.toLowerCase()}${s.name[0].toLowerCase()}`,
        name: `${short}${s.symbol}`, description: `${long} of ${s.name}`, count: 1, startZone: start,
        color: '#fdfcf8', stats: { suit: s.name, rank }, tags: ['playing-card'],
      });
    }
  }
  if (jokers > 0) {
    cards.push({ ...blankCard(project), id: 'k_joker', name: 'Joker', description: 'Joker', count: jokers, startZone: start, color: '#fdfcf8', stats: { suit: 'Joker', rank: 15 }, tags: ['playing-card'] });
  }
  return cards;
}

export function whistProject() {
  const p = blankProject('Whist (classic)');
  p.description = 'Classic short whist for four players in two partnerships. Included to show legal-move checking and automatic scoring.';
  p.players = { min: 4, max: 4, default: 4 };
  p.cardBack = { color: '#7a2531', image: null, label: 'WHIST' };
  p.zones = [
    { id: 'deck', name: 'Pack', scope: 'shared', layout: 'stack', faceUp: false, visibility: 'public' },
    { id: 'trick', name: 'Trick', scope: 'shared', layout: 'spread', faceUp: true, visibility: 'public' },
    { id: 'hand', name: 'Hand', scope: 'player', layout: 'hand', faceUp: true, visibility: 'owner', builtin: true },
    { id: 'won', name: 'Tricks won', scope: 'player', layout: 'stack', faceUp: false, visibility: 'public' },
  ];
  p.counters = [{ id: 'score', name: 'Points', start: 0 }];
  p.setup = [
    { op: 'shuffle', zone: 'deck' },
    { op: 'deal', from: 'deck', to: 'hand', count: 13 },
  ];
  p.turn = { phases: [], drawAtStart: { count: 0, from: 'deck' }, firstPlayer: 'seat1', direction: 'clockwise' };
  p.automation = {
    ...defaultAutomation(),
    style: 'tricks',
    enforce: 'strict',
    autoScore: true,
    teams: 'partners',
    tricks: { ...defaultAutomation().tricks, trump: 'lastDealt', firstLead: 'leftOfDealer', redeal: true },
    scoring: [
      { event: 'handEnd', who: 'team', counter: 'score', expr: 'max(0, teamTricks - 6)', when: '', label: 'One point per trick over six' },
    ],
    endWhen: [
      { at: 'handEnd', expr: 'score >= 5', winner: '', label: 'First partnership to 5 points' },
    ],
  };
  p.rules = {
    overview: 'Four players in two partnerships; partners sit opposite each other (seats 1 & 3 against seats 2 & 4). All 52 cards are dealt, 13 each.',
    objective: 'Be the first partnership to score 5 points.',
    turnRules:
      'Trumps: the last card dealt (it goes to the dealer) is shown to everyone; its suit is trumps for the hand.\n' +
      'The player to the dealer\'s left leads to the first trick. Each player in turn, clockwise, plays one card.\n' +
      'You MUST follow the suit that was led if you can. If you cannot, you may play any card, including a trump.\n' +
      'The trick is won by the highest trump played, or if no trump was played, the highest card of the suit led. Aces are high.\n' +
      'The winner of a trick leads to the next one.',
    endGame: 'After all 13 tricks the hand is scored. The deal passes to the left and a new hand is dealt. The game ends when a partnership reaches 5 points.',
    scoring: 'Each partnership scores 1 point for every trick it wins beyond six (the first six tricks are the "book"). Honours are not scored in this version.',
    aiHints: 'Track which cards have been played. Lead from long suits; avoid wasting high cards when your partner is already winning the trick.',
  };
  p.variants = [
    { id: 'length', label: 'Game length', description: 'Points a partnership needs to win.', default: 0, choices: [
      { label: 'Short (5 points)', set: { 'automation.endWhen.0.expr': 'score >= 5', 'automation.endWhen.0.label': 'First partnership to 5 points' } },
      { label: 'Long (7 points)', set: { 'automation.endWhen.0.expr': 'score >= 7', 'automation.endWhen.0.label': 'First partnership to 7 points' } },
    ] },
    { id: 'trumps', label: 'Trumps', description: 'How the trump suit is chosen each hand.', default: 0, choices: [
      { label: 'Turn up the last card dealt', set: { 'automation.tricks.trump': 'lastDealt' } },
      { label: 'No trumps', set: { 'automation.tricks.trump': 'none' } },
    ] },
  ];
  p.cards = standardDeck(p);
  return p;
}

// ------------------------------------------------------------------ shedding sample
// An original match-and-shed game (same family as Crazy Eights), included to
// exercise the shedding rules, card effects and round scoring.
export function blankAnnouncement(project) {
  return {
    id: 'lastCard', label: 'Last card!', check: 'afterPlay', when: 'cardsInHand == 1', ifMissed: 'catch',
    penaltyDraw: 2, penaltyCounter: '', penaltyAmount: '', aiCatch: 70, remind: false,
  };
}

export function switchbackProject() {
  const p = blankProject('Switchback (shedding sample)');
  p.description = 'Match the colour or value of the top card and be first to empty your hand. Action cards skip, reverse and make others draw. Included to show shedding rules, card effects and round scoring.';
  p.players = { min: 2, max: 6, default: 4 };
  p.cardBack = { color: '#23324a', image: null, label: 'SWITCHBACK' };
  p.zones = [
    { id: 'deck', name: 'Draw pile', scope: 'shared', layout: 'stack', faceUp: false, visibility: 'public' },
    { id: 'discard', name: 'Discard pile', scope: 'shared', layout: 'stack', faceUp: true, visibility: 'public' },
    { id: 'hand', name: 'Hand', scope: 'player', layout: 'hand', faceUp: true, visibility: 'owner', builtin: true },
  ];
  p.counters = [{ id: 'score', name: 'Points', start: 0 }, { id: 'catches', name: 'Catches', start: 0 }];
  p.setup = [
    { op: 'shuffle', zone: 'deck' },
    { op: 'deal', from: 'deck', to: 'hand', count: 7 },
    { op: 'move', from: 'deck', to: 'discard', count: 1, faceUp: true },
  ];
  p.turn = { phases: [], drawAtStart: { count: 0, from: 'deck' }, firstPlayer: 'seat1', direction: 'clockwise' };
  p.automation = {
    ...defaultAutomation(),
    style: 'shedding',
    enforce: 'strict',
    autoScore: true,
    shedding: { ...defaultAutomation().shedding, stackDraws: 'same' },
    announcements: [
      { ...blankAnnouncement(), id: 'lastCard', label: 'Last card!', when: 'cardsInHand == 1', ifMissed: 'catch', penaltyDraw: 2, aiCatch: 70 },
    ],
    scoring: [
      { event: 'handEnd', who: 'winner', counter: 'score', expr: 'othersHandSum("points")', when: '', label: "Points left in everyone else's hands" },
      { event: 'penalty', who: 'winner', counter: 'catches', expr: '1', when: '', label: 'Caught someone who forgot "Last card!"' },
    ],
    endWhen: [
      { at: 'handEnd', expr: 'score >= 150', winner: '', label: 'First to 150 points' },
    ],
  };
  p.rules = {
    overview: 'A fast matching game. Everyone starts with 7 cards; one card is turned up to start the discard pile.',
    objective: 'Be first to empty your hand in each round, and first to 150 points overall.',
    turnRules:
      'On your turn play ONE card that matches the top card of the discard pile by colour or by value (number or symbol), or play a Prism (wild).\n' +
      'If you cannot (or choose not to) play, draw one card. If that card can be played you may play it straight away; otherwise your turn ends.\n' +
      'Sidestep: the next player misses their turn.\n' +
      'Switchback: reverse the direction of play (with two players it works like Sidestep).\n' +
      '+2: the next player draws two cards and misses their turn.\n' +
      'Prism: play on anything and name the colour to follow. Prism +4: as Prism, and the next player draws four cards and misses their turn.\n' +
      'Stacking: if a +2 is played on you, you may play your own +2 instead of drawing; the next player then faces +4, and so on. Prism +4 stacks only on Prism +4. If you cannot (or choose not to) stack, take all the waiting cards and miss your turn.\n' +
      'Last card: when you play your second-to-last card you must say "Last card!" as you play it. If you forget, any other player can catch you before the next player acts, and you draw 2 cards.',
    endGame: 'A round ends as soon as someone plays their last card (any effect on that card still happens). Rounds continue until a player reaches 150 points.',
    scoring: 'The player who goes out scores the points left in everyone else\'s hands: number cards at face value, Sidestep / Switchback / +2 cards 20, Prism cards 50.',
    aiHints: 'Hold on to Prism cards for when you are stuck. Use +2 and Sidestep on a player who is close to going out. Change colour to one you hold many of. Keep a +2 back to defend against stacked draws. Remember to say "Last card!".',
  };
  const colours = [['Ember', '#e0643f'], ['Lagoon', '#2a95ab'], ['Moss', '#5f9e45'], ['Plum', '#8b5aa6']];
  const start = 'deck';
  const card = (id, name, description, colour, colourHex, value, effect, points, count) => ({
    ...blankCard(p), id, name, description, count, startZone: start, color: colourHex,
    stats: { colour, value, ...(effect ? { effect } : {}), points }, tags: ['colour-card'],
  });
  for (const [c, hex] of colours) {
    const k = c.toLowerCase();
    for (let v = 1; v <= 9; v++) p.cards.push(card(`k_${k}${v}`, `${c} ${v}`, `${c} number card`, c, hex, String(v), '', v, 2));
    p.cards.push(card(`k_${k}_skip`, `${c} Sidestep`, 'Next player misses a turn', c, hex, 'skip', 'skip', 20, 2));
    p.cards.push(card(`k_${k}_rev`, `${c} Switchback`, 'Reverse the direction of play', c, hex, 'reverse', 'reverse', 20, 2));
    p.cards.push(card(`k_${k}_d2`, `${c} +2`, 'Next player draws 2 and misses a turn', c, hex, '+2', 'draw:2', 20, 2));
  }
  p.variants = [
    { id: 'length', label: 'Game length', description: 'Points needed to win.', default: 1, choices: [
      { label: 'Quick (100 points)', set: { 'automation.endWhen.0.expr': 'score >= 100', 'automation.endWhen.0.label': 'First to 100 points' } },
      { label: 'Standard (150 points)', set: { 'automation.endWhen.0.expr': 'score >= 150', 'automation.endWhen.0.label': 'First to 150 points' } },
      { label: 'Long (250 points)', set: { 'automation.endWhen.0.expr': 'score >= 250', 'automation.endWhen.0.label': 'First to 250 points' } },
    ] },
    { id: 'stacking', label: 'Stacking draw cards', description: 'Can a +2 or +4 be passed on with another draw card?', default: 0, choices: [
      { label: 'Same card only (+2 on +2, +4 on +4)', set: { 'automation.shedding.stackDraws': 'same' } },
      { label: 'Any draw card on any draw card', set: { 'automation.shedding.stackDraws': 'any' } },
      { label: 'No stacking', set: { 'automation.shedding.stackDraws': 'off' } },
    ] },
    { id: 'lastcard', label: '"Last card!" rule', description: 'Must you announce your last card?', default: 0, choices: [
      { label: 'Yes - +2 cards if you are caught', set: { 'automation.announcements.0.ifMissed': 'catch' } },
      { label: 'No - the rule is off', set: { 'automation.announcements': [] } },
    ] },
  ];
  p.cards.push(card('k_prism', 'Prism', 'Wild: play on anything, choose the colour', 'Wild', '#2b2b33', 'wild', 'wild', 50, 4));
  p.cards.push(card('k_prism4', 'Prism +4', 'Wild: choose the colour; next player draws 4 and misses a turn', 'Wild', '#2b2b33', 'wild+4', 'wild draw:4', 50, 2));
  return p;
}


// ------------------------------------------------------------------ Weirdwolves
// Set collection with a werewolf theme: lay sets face up (Day, more points,
// but others can finish lone cards and take them) or face down (Night, safe
// and secret). Two scoring systems, chosen before a game (WEREWOLF_SCORING).

// Night characters (a moon on the card); every other role is a Day character.
// The Wolfhound is both (half sun, half moon): it counts as either.
const NIGHT_ROLES = ['seer', 'witch', 'werewolf', 'vampire', 'alpha-wolf', 'piper', 'robber'];
const BOTH_ROLES = ['wolfhound'];
const MOON_CARDS = ['seer', 'witch', 'werewolf', 'vampire', 'alpha-wolf', 'piper', 'robber'];
const SUN_CARDS = ['villager', 'cupid', 'defender', 'sister', 'hunter', 'cannibal', 'wolfhound', 'tanner', 'sheriff'];
// Lovers can be any 2 different cards except the Piper and the Tanner.
const LOVERS = 'cupid + 2 villager/seer/werewolf/witch/cupid/alpha wolf/defender/vampire/sister/hunter/cannibal/wolfhound/robber/sheriff distinct';
// Loyalty: the Sheriff with 2 Villagers or 2 Werewolves (a Wolfhound can be either).
const LOYALTY = { loyalty: 'sheriff + 2 villager/wolfhound', loyalty2: 'sheriff + 2 werewolf/wolfhound' };

// The two ways to score Weirdwolves. value: card values; combos: [pattern,
// points] by set id; text: each card's rule line.
export const WEREWOLF_SCORING = {
  sets: {
    label: 'Sets score (add up your sets)',
    cardsScore: false,
    dayMultiplier: 2,
    value: { villager: 1, seer: 1, werewolf: 2, witch: 3, cupid: 0, 'alpha-wolf': 6, defender: 'same', vampire: 5, sister: 3, hunter: 2, cannibal: 9, wolfhound: 3, piper: 0, tanner: 0, robber: 4, sheriff: 2 },
    // [pattern, points ('' = the cards' values), values for this set]. A
    // Wolfhound is a Villager or a Werewolf worth 2 more (3 or 4): where it
    // stands for a Werewolf its value here is 4.
    combos: {
      mob: ['4 villager/wolfhound', ''], vision: ['seer + 3 witch/werewolf/vampire/alpha wolf/wolfhound/piper/robber distinct', '', { wolfhound: 4 }], hunt: ['werewolf/wolfhound + villager', '', { wolfhound: 4 }],
      hunt2: ['werewolf + wolfhound', ''], potion: ['witch + villager + werewolf/wolfhound', '', { wolfhound: 4 }], potion2: ['witch + wolfhound + werewolf', ''],
      lovers: [LOVERS, ''], pack: ['alpha wolf + 3 werewolf/wolfhound', '', { wolfhound: 4 }], guard: ['defender + villager/seer/witch/sister/hunter/wolfhound', ''],
      feast: ['vampire + 3 villager/wolfhound', ''], sisters: ['2 sisters', ''], bullet: ['hunter + werewolf/wolfhound', '', { wolfhound: 4 }], banquet: ['cannibal + 5 villager/wolfhound', ''],
      // The Tanner wants to be executed: worth 4 in an Executed set (named apart from the Villagers' Execution).
      gallows: ['4 villager/wolfhound + tanner', '', { tanner: 4 }],
      // Robbed: only ever made by the Robber taking a card (a Defender with it is worth 4: 8 in all).
      robbed: ['robber + any', ''],
      loyalty: [LOYALTY.loyalty, '', { wolfhound: 3 }], loyalty2: [LOYALTY.loyalty2, '', { wolfhound: 4 }],
    },
    text: {
      villager: 'Execution: 4 Villagers.', seer: 'Vision: a Seer + 3 different Night characters (moon cards; not another Seer).', werewolf: 'Dinner: a Werewolf + a Villager.',
      witch: 'Magic: Witch + Villager (saved) + Werewolf (poisoned).', cupid: 'Lovers: Cupid + 2 different cards.', 'alpha-wolf': 'Wolfpack: Alpha Wolf + 3 Werewolves.',
      defender: 'Defend: a Defender + a Villager, Seer, Witch, Sister or Hunter.', vampire: 'Bloodlust: a Vampire + 3 Villagers.', sister: 'Sisters: a pair of Sisters.',
      hunter: 'Revenge: a Hunter + a Werewolf.', cannibal: 'Feast: a Cannibal + 5 Villagers.',
      wolfhound: 'A Villager or a Werewolf in any set, worth 2 more: 3 as a Villager, 4 as a Werewolf.',
      piper: "Charmed: play the Piper into another player's Day or Night sets to lead away a set of 4 or more cards to your Night sets (they may give up a Defender instead). He then stays alone there. Worth 0. Never a Lover.",
      tanner: 'Executed: 4 Villagers + the Tanner (+4). In no set at the end: -4 (-8 alone in your Day sets). Never a Lover.',
      robber: "Robbed: play the Robber into another player's Night sets to take one of their lone cards at random (they may give up a Defender instead): the Robber and the card make a Robbed set in your Night sets.",
      sheriff: 'Loyalty: the Sheriff + 2 Villagers, or + 2 Werewolves.',
    },
    scoring:
      'You score for every card in a set; lone cards score nothing. Each card counts in one set only. The points below are for your Night sets: your Day sets score double.\n' +
      'Night characters have a moon on the card: Seer, Witch, Werewolf, Vampire, Alpha Wolf, the Piper and the Robber. The Wolfhound has both a sun and a moon.\n' +
      'Execution: 4 Villagers band together to execute a suspect (4).\n' +
      'Dinner: a Werewolf eats a Villager (3).\n' +
      'Vision: a Seer sees 3 different other Night characters - a Witch, Werewolf, Vampire or Alpha Wolf (11 to 15).\n' +
      'Magic: a Witch saves a Villager and poisons a Werewolf (6).\n' +
      "Lovers: Cupid makes 2 different characters fall in love (the two cards' values; never the Piper or the Tanner).\n" +
      'Wolfpack: the Alpha Wolf gathers 3 Werewolves (12).\n' +
      'Defend: a Defender guards a Villager, Seer, Witch, Sister or Hunter, and is worth as much as the card it guards (e.g. a Defender and a Sister: 6).\n' +
      'Bloodlust: a Vampire drinks from 3 Villagers (8).\n' +
      'Sisters: a pair of Sisters find each other (6).\n' +
      'Revenge: a Hunter takes revenge on a Werewolf (4).\n' +
      'Feast: a Cannibal eats 5 Villagers (14).\n' +
      'Wolfhound (once earned): stands in for a Villager or a Werewolf in any set, worth 2 more (3 or 4).\n' +
      "Charmed (once earned): play the Piper into another player's Day or Night sets and he leads away one of their sets of 4 or more cards, with him, to your Night sets (in their Night, a set picked at random; never from the Shield Spirit). They may give up a Defender instead (from their hand or sets): then the Defender goes to your Night sets with the Piper. Afterwards the Piper stays alone in your Night sets, in no set, and a Robber can take him. The Piper is worth 0.\n" +
      "Robbed (once earned): play the Robber (4) into another player's Night sets (not the Shield Spirit's) and he takes one of their lone cards, picked at random. They may give up a Defender instead. The Robber and the card make a Robbed set in your Night sets (the Robber's 4 plus the card's value; with a Defender, 8). A Robber is only in a set by robbing.\n" +
      'Loyalty (once earned): the Sheriff (2) with 2 Villagers (4) or 2 Werewolves (6).\n' +
      'Tanner (once earned): he wants to be executed. With 4 Villagers he makes an Executed set and is worth 4. A Tanner in no set at the end costs you 4: in your hand, or alone in your Night sets; alone in your Day sets he costs 8. Pass him on into another player\'s Day sets! Never a Lover.',
  },
  every: {
    label: 'Every card scores (+ set bonuses)',
    cardsScore: true,
    dayMultiplier: 3,
    value: { villager: 0, seer: 1, werewolf: 2, witch: 2, cupid: 0, 'alpha-wolf': 3, defender: 'same', vampire: 4, sister: 1, hunter: 2, cannibal: 4, wolfhound: 2, piper: 0, tanner: 0, robber: 2, sheriff: 1 },
    combos: {
      mob: ['4 villager/wolfhound', '8'], vision: ['seer + 3 witch/werewolf/vampire/alpha wolf/wolfhound/piper/robber distinct', '3'], hunt: ['werewolf/wolfhound + villager', '1'],
      hunt2: ['werewolf + wolfhound', '1'], potion: ['witch + villager + werewolf/wolfhound', '2'], potion2: ['witch + wolfhound + werewolf', '2'],
      lovers: [LOVERS, '2'], pack: ['alpha wolf + 2 werewolf/wolfhound', '3'], guard: ['defender + villager/seer/witch/sister/hunter/wolfhound', '2'],
      feast: ['vampire + 3 villager/wolfhound', '4'], sisters: ['2 sisters', '2'], bullet: ['hunter + werewolf/wolfhound', '2'], banquet: ['cannibal + 5 villager/wolfhound', '10'],
      gallows: ['4 villager/wolfhound + tanner', '12'],
      robbed: ['robber + any', '2'],
      loyalty: [LOYALTY.loyalty, '2'], loyalty2: [LOYALTY.loyalty2, '2'],
    },
    text: {
      villager: 'Execution: 4 Villagers (+8).', seer: 'Vision: a Seer + 3 different Night characters, not another Seer (+3).', werewolf: 'Dinner: a Werewolf + a Villager (+1).',
      witch: 'Magic: Witch + Villager + Werewolf (+2).', cupid: 'Lovers: Cupid + 2 different cards (+2).', 'alpha-wolf': 'Wolfpack: Alpha Wolf + 2 Werewolves (+3).',
      defender: 'Defend: a Defender + a Villager, Seer, Witch, Sister or Hunter (+2).', vampire: 'Bloodlust: a Vampire + 3 Villagers (+4).', sister: 'Sisters: a pair of Sisters (+2).',
      hunter: 'Revenge: a Hunter + a Werewolf (+2).', cannibal: 'Feast: a Cannibal + 5 Villagers (+10).',
      wolfhound: 'A Villager or a Werewolf in any set.',
      piper: "Charmed: play the Piper into another player's Day or Night sets to lead away a set of 4 or more cards (they may give up a Defender instead). He then stays alone in your Night. Never a Lover.",
      tanner: 'Executed: 4 Villagers + the Tanner (+12). In no set at the end: -4 (-8 alone in your Day sets). Never a Lover.',
      robber: "Robbed: play the Robber into another player's Night sets to take one of their lone cards at random (+2; they may give up a Defender instead).",
      sheriff: 'Loyalty: the Sheriff + 2 Villagers, or + 2 Werewolves (+2).',
    },
    scoring:
      'Every card scores its value, in a set or not: triple in your Day sets, single in your Night sets. A set adds its bonus on top (multiplied the same way). Each card counts in one set only.\n' +
      'A lone card still scores, but another player can use it to complete a set and take it.\n' +
      'Night characters have a moon on the card: Seer, Witch, Werewolf, Vampire and Alpha Wolf.\n' +
      'Card values: Villager 0, Cupid 0, Seer 1, Sister 1, Witch 2, Werewolf 2, Hunter 2, Alpha Wolf 3, Vampire 4, Cannibal 4; the Defender is worth the best card in its set (nothing alone).\n' +
      'The Wolfhound (2) stands in for a Villager or a Werewolf in any set. The Piper (0) leads away another player\'s set of 4 or more cards (Charmed), and is never a Lover. The Robber (2) takes a lone card from another player\'s Night sets (Robbed, +2). The Sheriff (1) makes Loyalty with 2 Villagers or 2 Werewolves (+2). The Tanner (0) makes an Executed set with 4 Villagers (+12), and costs 4 in no set at the end (8 alone in your Day sets); never a Lover.\n' +
      'Set bonuses: Execution (4 Villagers) +8; Vision (a Seer + 3 different Night characters, not another Seer) +3; Dinner (Werewolf + Villager) +1; Magic (Witch + Villager + Werewolf) +2; Lovers (Cupid + 2 different cards) +2; Wolfpack (Alpha Wolf + 2 Werewolves) +3; Defend (Defender + Villager, Seer, Witch, Sister or Hunter) +2; Bloodlust (Vampire + 3 Villagers) +4; Sisters (2 Sisters) +2; Revenge (Hunter + Werewolf) +2; Feast (Cannibal + 5 Villagers) +10.',
  },
};

// Cards left out of the deck with fewer players. Bot games with spirits:
// leaving out Night characters (a Magic and a Vision set) left the Power
// Spirit winning 19% of 3-player games and the Trust Spirit 50% (a fair
// spirit wins 33%); Day characters gave 23-41%. With 2 players these 14 (and
// no Foresight Spirit) gave 44-59% (fair 50%).
export const WEREWOLF_REMOVE = {
  3: { villager: 3, sister: 1, cupid: 1, defender: 1, hunter: 1, wolfhound: 1, tanner: 1, sheriff: 1 },
  2: { villager: 4, werewolf: 3, sister: 2, defender: 2, cupid: 1, hunter: 1, cannibal: 1, wolfhound: 2, piper: 1, tanner: 2, robber: 1, sheriff: 1 },
};
const WEREWOLF_FEWER = '\nWith 3 players, first take 7 cards out of the deck: 3 Villagers, a Sister, a Cupid, a Defender and a Hunter (and a Wolfhound, a Tanner and a Sheriff, once earned). With 2 players, take out 14: 4 Villagers, 3 Werewolves, 2 Sisters, 2 Defenders, a Cupid, a Hunter and a Cannibal (and 2 Wolfhounds, the Piper, both Tanners, a Robber and a Sheriff, once earned).' +
  "\nWith spirits, each spirit's starting cards are extra cards, kept apart from the deck: only the spirits in play use theirs. The Foresight Spirit is not used in 2-player games.";

const WEREWOLF_SETUP = {
  down: 'Each player is dealt a hand of 3 cards. Four cards are laid face down in the centre of the table, next to the deck. You can pick up one of these blind; whenever a card is taken it is replaced face up from the deck, so the face-down ones are only ever the first four.' + WEREWOLF_FEWER,
  ramp: 'Each player is dealt a hand of 3 cards. Four cards are laid face down in the centre of the table, next to the deck. To make things fair, only one of them is face up for the first player, who can take that known card or any of the face-down ones. At the start of each turn of the first round one more is turned face up (2 for the second player, 3 for the third) until all four are; from then on there are always four face-up cards until they run out. Whenever a card is taken it is replaced from the deck.' + WEREWOLF_FEWER,
  open: 'Each player is dealt a hand of 3 cards. Four cards are laid face up in the centre of the table, next to the deck. Whenever a card is taken it is replaced from the deck.' + WEREWOLF_FEWER,
};

const WEREWOLF_TURN = {
  pick:
    'Take two actions (the same action twice is fine). Each card you take or play is one action:\n' +
    '1. Pick up one of the four cards in the middle of the table: add it to your hand, or play it straight face down to your Night sets. These are face down at the start of the game (you take one of those blind), and are replaced face up from the deck whenever they are picked up. In the basic game you cannot take from the deck.\n' +
    '2. Play a card from your hand face down to your Night sets (on your right).\n' +
    '3. Play a card from your hand face up to your Day sets (on your left). Face-up cards that make a set are stacked into it automatically (as few cards left out as possible, unless a bigger set is worth more than the cards it leaves out), and a stacked set is safe. A face-up card in no set is a lone card. Your sets only regroup on your own turn: cards other players put into your Day sets stay lone until then. On your turn you can also change which cards are in which set, without using an action: drag a card onto another of your Day cards to make the best set with it.\n' +
    "4. Put a card from your hand, or one of your own lone cards, into another player's Day sets. If it completes a set with their lone cards, you take that set (the most valuable one it makes) face down to your Night sets. If not, it stays there as one of their lone cards - so a set that needs two of your cards takes two goes.",
  draw:
    'Take two actions (the same action twice is fine). Each card you draw, swap or play is one action:\n' +
    '1. Draw a card from the deck.\n' +
    '2. Swap a card from your hand for one of the face-up cards (yours takes its place).\n' +
    '3. Play a card from your hand face down to your Night sets (on your right).\n' +
    '4. Play a card from your hand face up to your Day sets (on your left). Face-up cards that make a set are stacked into it automatically (as few cards left out as possible, unless a bigger set is worth more than the cards it leaves out), and a stacked set is safe. A face-up card in no set is a lone card. Your sets only regroup on your own turn: cards other players put into your Day sets stay lone until then. On your turn you can also change which cards are in which set, without using an action: drag a card onto another of your Day cards to make the best set with it.\n' +
    "5. Put a card from your hand, or one of your own lone cards, into another player's Day sets. If it completes a set with their lone cards, you take that set (the most valuable one it makes) face down to your Night sets. If not, it stays there as one of their lone cards - so a set that needs two of your cards takes two goes.",
};

// The end of a turn: the hand limit and where discards go (an option).
const WEREWOLF_DISCARD = {
  all: {
    label: 'Hold 5 cards; discards cover a face-up card, and whoever takes it takes the lot',
    text: 'At the end of your turn you may hold at most 5 cards. Put any extra face up on top of one of the face-up cards, covering it (there is no discard pile). Whoever takes a covered card takes the cards under it too, for the same one action: each one into their hand or straight to their Night sets, as they choose. The gap is then refilled from the deck. Play then passes to the next player.',
    set: { 'automation.sets.handLimit': 5, 'automation.sets.marketDiscard': 'all' },
  },
  reveal: {
    label: 'Hold 5 cards; discards cover a face-up card until it is taken',
    text: 'At the end of your turn you may hold at most 5 cards. Put any extra face up on top of one of the face-up cards, covering it (there is no discard pile). When someone takes a covered card, the card under it is face up again in its place, instead of a new card from the deck. Play then passes to the next player.',
    set: { 'automation.sets.handLimit': 5, 'automation.sets.marketDiscard': 'reveal' },
  },
  pile: {
    label: 'Hold 6 cards; discard onto a discard pile (old rules)',
    text: 'At the end of your turn you may hold at most 6 cards: discard any extra. Play then passes to the next player.',
    set: { 'automation.sets.handLimit': 6, 'automation.sets.marketDiscard': 'off' },
  },
};

// Spirit powers (an advanced option): each player is a spirit whose power
// changes how their sets are made and scored (see `powers` in the engine's
// set-collection settings). Made for the "Sets score" scoring.
// Each spirit's own card: the full card, and small pictures for chips.
// card: the game card whose colour the spirit uses.
const spiritArt = (name) => ({
  image: `img/weirdwolves/spirits/${name}.webp`,
  thumb: `img/weirdwolves/spirits/${name}-thumb.webp`,
  thumbSmall: `img/weirdwolves/spirits/${name}-thumb-m.webp`,
});
// Spirit ids are kept from older names: fortune = Foresight Spirit, moon = Wolf Spirit.
export const WEREWOLF_SPIRITS = [
  { id: 'courage', name: 'Courage Spirit', card: 'hunter', ...spiritArt('courage'),
    text: 'Every Villager or Hunter in a set scores +1. A Hunter\'s Revenge set can be with an Alpha Wolf or a Werewolf. You start with a Hunter and a Defender.',
    bonus: ['villager', 'hunter'].map((card) => ({ card, points: 1, perCard: true })),
    combos: { bullet: { pattern: 'hunter + werewolf/alpha wolf/wolfhound', values: { wolfhound: 4 } } },
    start: ['hunter', 'defender'] },
  { id: 'fortune', name: 'Foresight Spirit', card: 'seer', ...spiritArt('foresight'),
    text: 'You can look at the top card of the deck and once per turn may take it as an action. A Vision set requires a Seer and any 3 different cards (moon or sun). Not used in 2-player games.',
    // Taking the top card every action won 75% of 2-player games, even once a turn.
    reserve: 'once',
    minPlayers: 3,
    combos: { vision: { pattern: 'seer + 3 villager/werewolf/witch/cupid/alpha wolf/defender/vampire/sister/hunter/cannibal/wolfhound/piper/tanner/robber/sheriff distinct', values: {} } } },
  { id: 'moon', name: 'Wolf Spirit', card: 'alpha-wolf', ...spiritArt('wolf'),
    text: 'Werewolves score +2. To create a Wolfpack, an Alpha Wolf can use a Villager or a Wolfhound instead of 1 Werewolf and score +1. You start with an Alpha Wolf.',
    // Bot games (400 each, a fair spirit wins 25%): +1 with an Alpha Wolf 17%,
    // +2 with nothing 18%, +2 with an Alpha Wolf 43%, +2 with a Werewolf 26%.
    // With the full deck (600 Mean-bot games) it won 39% while a Wolfhound
    // also scored +2; now a Wolfhound scores +1, and only in a Wolfpack (4 + 1).
    bonus: [{ card: 'werewolf', points: 2, perCard: true }],
    combos: { pack: { pattern: 'alpha wolf + 2 werewolf/wolfhound + werewolf/villager/wolfhound', values: { villager: 2, wolfhound: 5 } } },
    start: ['alpha-wolf'] },
  { id: 'hunger', name: 'Hunger Spirit', card: 'cannibal', ...spiritArt('hunger'),
    text: 'To create Feast and Bloodlust sets, Cannibals and Vampires can eat either Villagers or Werewolves, and need 1 fewer or the usual number. You start with a Cannibal and a Vampire.',
    // (1 fewer only: 11% in bot games with the Piper raiding big sets; 1 fewer or the usual number gives more ways to finish one.)
    combos: { banquet: { pattern: 'cannibal + 4-5 villager/werewolf/wolfhound', values: { wolfhound: 4 } }, feast: { pattern: 'vampire + 2-3 villager/werewolf/wolfhound', values: { wolfhound: 4 } } },
    start: ['cannibal', 'vampire'] },
  { id: 'trust', name: 'Trust Spirit', card: 'cupid', ...spiritArt('trust'),
    text: 'Sisters, Cupids and Sheriffs in a set are worth +1. You start with a Cupid and a Sister.',
    // +1 per Sister is played as Sisters worth 4, so a Defender guarding a Sister matches it (4 + 4).
    values: { sister: 4 },
    bonus: [{ card: 'cupid', points: 1, perCard: true }, { card: 'sheriff', points: 1, perCard: true }],
    start: ['cupid', 'sister'] },
  // Tried in bot games (400 each, win rate; a fair spirit wins 25%): +2 29%,
  // +2 without the Witch 16%, +3 33%, +3 with the Witch 53%.
  { id: 'power', name: 'Power Spirit', card: 'witch', ...spiritArt('power'),
    text: 'Every Night character (moon card) in a set scores +2. However, sets with fewer than 3 cards score 0. You start with a Witch.',
    // The Wolfhound is half moon: it scores the +2 too.
    bonus: ['witch', 'werewolf', 'seer', 'alpha-wolf', 'vampire', 'piper', 'wolfhound', 'robber'].map((card) => ({ card, points: 2, perCard: true })),
    combos: { guard: { scoreless: true }, sisters: { scoreless: true }, bullet: { scoreless: true }, hunt: { scoreless: true }, hunt2: { scoreless: true }, robbed: { scoreless: true } },
    start: ['witch'] },
  // Bot games won about half with no Vision or Defend; Lovers instead of Defend.
  { id: 'panic', name: 'Panic Spirit', card: 'villager', ...spiritArt('panic'),
    text: 'You take 3 actions a turn instead of 2 (e.g. pick up three cards). However, you cannot make Vision or Lovers sets.',
    actions: 3,
    combos: { vision: { off: true }, lovers: { off: true } } },
  // Earned last, once a player has won as each of the spirits above (progress.js).
  { id: 'sun', name: 'Sun Spirit', card: 'sister', ...spiritArt('sun'),
    text: 'Every sun card in a set scores +2, but not the Wolfhound (it still counts towards sets). However, moon cards and any set containing a moon card score 0. Such a set still keeps its cards safe.',
    values: Object.fromEntries(MOON_CARDS.map((id) => [id, 0])),
    voidWith: MOON_CARDS,
    // (The Wolfhound, half sun, has no bonus: about half the games went to the Sun Spirit with it.)
    bonus: SUN_CARDS.filter((card) => card !== 'wolfhound').map((card) => ({ card, points: 2, perCard: true })) },
  // The Shield Spirit (first called the Guardian Spirit; its id stays).
  { id: 'guardian', name: 'Shield Spirit', card: 'defender', ...spiritArt('guardian'),
    text: 'No other player can add to or steal your Day cards, and no raider (the Piper or the Robber) can take from your Day or Night. You cannot make Lovers sets. Defenders score +2 and you start with one.',
    walls: true,
    bonus: [{ card: 'defender', points: 2, perCard: true }],
    combos: { lovers: { off: true } },
    start: ['defender'] },
];

const WEREWOLF_END = {
  lastTurn: 'When the deck runs out, the face-up cards are no longer refilled (the ones left can still be taken), and everyone gets one last full turn, ending with the player who took the last card. Then the Night sets are revealed, and the player with the most points wins.',
  round: 'When the deck runs out, the face-up cards are no longer refilled (the ones left can still be taken). Play goes on until everyone has had the same number of turns. Then the Night sets are revealed, and the player with the most points wins.',
  now: 'When the deck runs out, the game ends after that turn. The Night sets are revealed, and the player with the most points wins.',
};

// Set ids are kept from older names, so saved games and projects still match:
// mob = Execution, hunt = Dinner, potion = Magic, pack = Wolfpack,
// feast = Bloodlust (Vampire), bullet = Revenge (Hunter), banquet = Feast (Cannibal).
const WEREWOLF_COMBOS = [
  ['mob', 'Execution'], ['vision', 'Vision'], ['hunt', 'Dinner'], ['potion', 'Magic'], ['lovers', 'Lovers'], ['pack', 'Wolfpack'],
  ['guard', 'Defend'], ['feast', 'Bloodlust'], ['sisters', 'Sisters'], ['bullet', 'Revenge'], ['banquet', 'Feast'],
  // With the Wolfhound standing in for the Villager (worth 3) next to a Werewolf.
  ['hunt2', 'Dinner'], ['potion2', 'Magic'],
  ['gallows', 'Executed'],
  // Made only by the Robber's raid (made: never found among loose cards).
  ['robbed', 'Robbed', { made: true }],
  ['loyalty', 'Loyalty'], ['loyalty2', 'Loyalty'],
];

// The settings a scoring system changes, as variant paths for project p.
function werewolfScoringSet(p, sys) {
  const S = WEREWOLF_SCORING[sys];
  const set = {
    'automation.sets.cardsScore': S.cardsScore,
    'automation.sets.zones.0.multiplier': S.dayMultiplier,
    'rules.scoring': S.scoring,
  };
  p.cards.forEach((c, i) => {
    if (!(c.id in S.value)) return;
    set[`cards.${i}.stats.value`] = S.value[c.id];
    set[`cards.${i}.description`] = S.value[c.id] === 'same' ? 'Wild: worth the best card it is with' : `Value ${S.value[c.id]}`;
    set[`cards.${i}.rules`] = S.text[c.id];
  });
  p.automation.sets.combos.forEach((c, i) => {
    if (!S.combos[c.id]) return;
    set[`automation.sets.combos.${i}.pattern`] = S.combos[c.id][0];
    set[`automation.sets.combos.${i}.points`] = S.combos[c.id][1];
    set[`automation.sets.combos.${i}.values`] = S.combos[c.id][2] || null;
  });
  return set;
}

export function werewolfProject() {
  const p = blankProject('Werewolves: Spirits');
  p.theme = 'werewolf';
  p.description = 'Collect sets of werewolf-village characters from four face-up cards: face down in your Night sets, secret and safe, or face up in your Day sets for double points - where other players can use your lone cards to take a set. Two actions a turn; most points when the deck runs out wins.';
  p.players = { min: 2, max: 4, default: 4 };
  p.cardBack = { color: '#1f2540', image: 'img/weirdwolves/back.webp', label: 'NIGHT', thumb: 'img/weirdwolves/thumbs/back.webp', thumbSmall: 'img/weirdwolves/thumbs/back-m.webp',
    // Round pictures for players with no spirit, one per seat in turn, and
    // the seat colour (hue) that goes with each.
    faces: [300, 5, 45, 90, 25].map((hue, i) => ({ thumb: `img/weirdwolves/players/player-${i + 1}.webp`, thumbSmall: `img/weirdwolves/players/player-${i + 1}-m.webp`, hue })) };
  p.zones = [
    { id: 'nightpile', name: 'Deck', scope: 'shared', layout: 'stack', faceUp: false, visibility: 'public' },
    { id: 'dayrow', name: 'Face-up cards', scope: 'shared', layout: 'spread', faceUp: true, visibility: 'public' },
    { id: 'discard', name: 'Discard pile', scope: 'shared', layout: 'stack', faceUp: true, visibility: 'public' },
    { id: 'hand', name: 'Hand', scope: 'player', layout: 'hand', faceUp: true, visibility: 'owner', builtin: true },
    { id: 'day', name: 'Day sets', scope: 'player', layout: 'spread', faceUp: true, visibility: 'public' },
    { id: 'night', name: 'Night sets', scope: 'player', layout: 'spread', faceUp: false, visibility: 'owner' },
  ];
  p.counters = [{ id: 'score', name: 'Points', start: 0 }];
  p.setup = [
    { op: 'shuffle', zone: 'nightpile' },
    { op: 'deal', from: 'nightpile', to: 'hand', count: 3 },
    { op: 'move', from: 'nightpile', to: 'dayrow', count: 4, faceUp: false },
  ];
  p.turn = { phases: [], drawAtStart: { count: 0, from: 'nightpile' }, firstPlayer: 'seat1', direction: 'clockwise' };
  p.automation = {
    ...defaultAutomation(),
    style: 'sets',
    enforce: 'strict',
    autoScore: true,
    sets: {
      ...defaultAutomation().sets,
      drawZone: 'nightpile',
      marketZone: 'dayrow',
      discardZone: 'discard',
      actions: 2,
      // Discards go on top of a face-up card; taking it takes the cards under it too.
      handLimit: 5,
      marketDiscard: 'all',
      zones: [{ zone: 'day', multiplier: 2, secret: false }, { zone: 'night', multiplier: 1, secret: true }],
      giveZone: 'day',
      captureZone: 'night',
      combos: WEREWOLF_COMBOS.map(([id, label, more]) => ({ id, label, pattern: '', points: '', ...(more || {}) })),
      endWhenEmpty: 'now',
      arrange: 'auto',
      // The Tanner costs 4 when he ends in no set (in the hand or alone),
      // double alone in the Day sets.
      penalty: { tanner: 4 },
      penaltyDouble: true,
      // The Piper leads away a set of 4 or more cards from another player's
      // Day or Night (Charmed); the Robber takes a lone card from their Night
      // (Robbed). Either way they may give up a Defender instead.
      raids: {
        piper: { take: 'set', min: 4, zones: ['day', 'night'], ward: 'defender', alone: true },
        robber: { take: 'lone', zones: ['night'], ward: 'defender', makes: 'robbed' },
      },
      // A card put into another player's Day sets takes the set it completes,
      // or stays there as their lone card; it can come from your own Day too.
      giveNeedsTrick: false,
      giveFrom: ['hand', 'day'],
      // Cards are picked only from the four face-up cards: into the hand,
      // or straight to the Night sets as the same action.
      draw: false,
      swap: false,
      takeTo: ['hand', 'night'],
      // Four cards are dealt face down in the centre (setup); they can be
      // taken blind, and each card taken is replaced face up from the deck.
      marketRamp: false,
      refillFaceUp: true,
      // A spirit's starting cards are extra cards, kept apart from the deck.
      powers: { mode: 'off', fixed: {}, startExtra: true, list: WEREWOLF_SPIRITS.map((x) => JSON.parse(JSON.stringify(x))) },
      // Fewer players, fewer cards (see WEREWOLF_REMOVE).
      removeFor: JSON.parse(JSON.stringify(WEREWOLF_REMOVE)),
    },
  };
  p.rules = {
    intro: 'In the remote villages of the Varkolak Mountains, chaotic spirits play with the lives and sanity of the inhabitants, cursing some to become creatures of the night and blessing others with the powers to fight them. From village to village the spirits collect moments of hope and hunger, desire and destruction, competing to see which can sow the most chaos.',
    overview: 'A tricksy card game built on the roles loved by players of the social game Werewolves. Collect sets of character cards that fulfil the power of one of the characters - the rule printed on its card - and score for every complete set.\nLay your sets face down as Night sets, secret and safe, or face up as Day sets for double points - but other players can use your face-up cards that are not yet in a set to complete a set and take it.',
    setup: WEREWOLF_SETUP.down,
    objective: '',
    turnRules: WEREWOLF_TURN.pick,
    turnEnd: WEREWOLF_DISCARD.all.text,
    endGame: WEREWOLF_END.now,
    scoring: '',
    aiHints: 'A lone card in your Day sets can be used by another player to take a set; a set you finish within one turn is never at risk - for example play a Werewolf and a Villager. Taking a face-up card straight to your Night sets is safe and costs only one action. A card you put into another player\'s Day sets that does not complete a set stays there as theirs; a set that needs two of your cards takes two goes. Build big sets (Execution, Wolfpack, Feast) where they are safe. Watch other players\' lone cards for sets you can complete and take.',
  };
  const card = (id, name, icon, count, color) => ({
    ...blankCard(p), id, name, icon, count, color, description: '', rules: '', startZone: 'nightpile', stats: { value: 0 },
    tags: ['werewolf-sets', ...(BOTH_ROLES.includes(id) ? ['day', 'night'] : NIGHT_ROLES.includes(id) ? ['night'] : ['day'])],
  });
  p.cards = [
    // The deck: 101 cards with everything earned (spirits' starting cards are extra, more in the box).
    card('villager', 'Villager', '🧑‍🌾', 37, '#efe4c8'),
    card('seer', 'Seer', '🔮', 5, '#c9b8ee'),
    card('werewolf', 'Werewolf', '🐺', 22, '#b08a6e'),
    card('witch', 'Witch', '🧙', 3, '#9cc58c'),
    card('cupid', 'Cupid', '💘', 3, '#f6c2d6'),
    card('alpha-wolf', 'Alpha Wolf', '🌕', 3, '#8c7a9e'),
    card('defender', 'Defender', '🛡️', 5, '#a9c7e3'),
    card('vampire', 'Vampire', '🧛', 4, '#d27a86'),
    card('sister', 'Sister', '👭', 6, '#f1c9a5'),
    card('hunter', 'Hunter', '🏹', 3, '#a9bf86'),
    card('cannibal', 'Cannibal', '🍖', 2, '#c98a5a'),
    // Earned later (progress.js): until then their count is 0 for that player.
    card('wolfhound', 'Wolfhound', '🐕', 4, '#9b8a73'),
    card('piper', 'The Piper', '🪈', 2, '#b9a3d8'),
    card('tanner', 'Tanner', '🥾', 2, '#a58f6a'),
    card('robber', 'Robber', '🗝️', 2, '#7d8aa8'),
    card('sheriff', 'Sheriff', '⭐', 3, '#e3c77a'),
  ];
  // Finished card art (name, value and text are in the picture; the values
  // are those of the standard "Sets score" scoring).
  for (const id of ['villager', 'seer', 'werewolf', 'witch', 'cupid', 'alpha-wolf', 'defender', 'vampire', 'sister', 'hunter', 'cannibal', 'wolfhound', 'piper', 'tanner']) {
    const c = p.cards.find((x) => x.id === id);
    c.image = `img/weirdwolves/${id}.webp`;
    c.imageMode = 'card';
  }
  // Small pictures (no text) for where a card is shown tiny: chips, cheat
  // sheet, hand fans. thumbSmall is the flatter set made for phones.
  // (The Robber and the Sheriff have no art yet: their cards are drawn from
  // their name, icon and rule.)
  for (const c of p.cards.filter((x) => x.image)) {
    c.thumb = `img/weirdwolves/thumbs/${c.id}.webp`;
    c.thumbSmall = `img/weirdwolves/thumbs/${c.id}-m.webp`;
  }
  // The standard scoring, then the choices players get before a game.
  const scoring = { sets: werewolfScoringSet(p, 'sets'), every: werewolfScoringSet(p, 'every') };
  for (const [path, value] of Object.entries(scoring.sets)) setPath(p, path, value);
  p.variants = [
    { id: 'scoring', label: 'Scoring', description: 'Sets score: only sets count, so it is about making them safely (and easy to add up). Every card scores: lone cards count too, sets add a bonus.', default: 0, choices: [
      { label: WEREWOLF_SCORING.sets.label, set: scoring.sets },
      { label: WEREWOLF_SCORING.every.label, set: scoring.every },
    ] },
    { id: 'pickup', label: 'Picking up cards', description: 'Where your cards come from.', default: 0, choices: [
      { label: 'From the four face-up cards (into your hand, or straight to Night)', set: { 'automation.sets.draw': false, 'automation.sets.swap': false, 'automation.sets.takeTo': ['hand', 'night'], 'rules.turnRules': WEREWOLF_TURN.pick } },
      { label: 'Draw from the deck, or swap with a face-up card (old rules)', set: { 'automation.sets.draw': true, 'automation.sets.swap': true, 'automation.sets.takeTo': [], 'rules.turnRules': WEREWOLF_TURN.draw } },
    ] },
    { id: 'discards', label: 'Hand limit and discards', description: 'How many cards you may keep at the end of your turn, and where the rest go.', default: 0, choices: ['all', 'reveal', 'pile'].map((k) => ({
      label: WEREWOLF_DISCARD[k].label, set: { ...WEREWOLF_DISCARD[k].set, 'rules.turnEnd': WEREWOLF_DISCARD[k].text },
    })) },
    { id: 'actions', label: 'Actions per turn', description: 'How many actions each player takes on their turn.', default: 0, choices: [
      { label: '2 actions (standard)', set: { 'automation.sets.actions': 2 } },
      { label: '3 actions (faster game)', set: { 'automation.sets.actions': 3 } },
    ] },
    // Choices keep their old places (saved games name them by number); the
    // face-down start, added last, is the default.
    { id: 'opening', label: 'Cards in the middle at the start', description: 'Starting with the cards face down evens out the first player\'s head start.', default: 2, choices: [
      { label: '4 face down, one more turned face up each turn of the first round', set: { 'automation.sets.marketRamp': true, 'automation.sets.refillFaceUp': false, 'setup.2.faceUp': true, 'rules.setup': WEREWOLF_SETUP.ramp } },
      { label: 'All 4 face up from the start', set: { 'automation.sets.marketRamp': false, 'automation.sets.refillFaceUp': false, 'setup.2.faceUp': true, 'rules.setup': WEREWOLF_SETUP.open } },
      { label: 'All 4 face down, replaced face up as they are picked up', set: { 'automation.sets.marketRamp': false, 'automation.sets.refillFaceUp': true, 'setup.2.faceUp': false, 'rules.setup': WEREWOLF_SETUP.down } },
    ] },
    { id: 'arrange', label: 'Day sets', description: 'How your face-up cards become sets.', default: 0, choices: [
      { label: 'Grouped automatically', set: { 'automation.sets.arrange': 'auto' } },
      { label: 'Stack them yourself', set: { 'automation.sets.arrange': 'manual' } },
    ] },
    { id: 'end', label: 'When the deck runs out', description: 'How the game ends.', default: 2, choices: [
      { label: 'Everyone gets one last turn', set: { 'automation.sets.endWhenEmpty': 'lastTurn', 'rules.endGame': WEREWOLF_END.lastTurn } },
      { label: 'Finish the round (everyone gets equal turns)', set: { 'automation.sets.endWhenEmpty': 'round', 'rules.endGame': WEREWOLF_END.round } },
      { label: 'Stop after that turn', set: { 'automation.sets.endWhenEmpty': 'now', 'rules.endGame': WEREWOLF_END.now } },
    ] },
    { id: 'spirits', label: 'Spirit powers (advanced)', description: 'Each player is a different spirit with its own power. Made for "Sets score".', default: 0, choices: [
      { label: 'Off', set: { 'automation.sets.powers.mode': 'off', 'automation.sets.powers.fixed': {} } },
      { label: 'On: every player gets a random spirit', set: { 'automation.sets.powers.mode': 'random', 'automation.sets.powers.fixed': {} } },
      ...WEREWOLF_SPIRITS.map((x) => ({ label: `On: you are the ${x.name}`, set: { 'automation.sets.powers.mode': 'random', 'automation.sets.powers.fixed': { p1: x.id } } })),
    ] },
  ];
  return p;
}

// ------------------------------------------------------------------ player options (variants)
// A project can offer choices to players before a game, e.g. game length or a
// house rule. Each choice sets project settings by path, so any setting can be
// varied without code: 'automation.endWhen.0.expr': 'score >= 100'.

export function blankVariant() {
  return { id: uid('v'), label: 'New option', description: '', default: 0, choices: [{ label: 'Standard', set: {} }, { label: 'Alternative', set: {} }] };
}

function setPath(obj, path, value) {
  const keys = String(path).split('.').filter(Boolean);
  let o = obj;
  for (const [i, k] of keys.entries()) {
    const key = /^\d+$/.test(k) ? Number(k) : k;
    if (i === keys.length - 1) { o[key] = value; return; }
    if (o[key] == null || typeof o[key] !== 'object') o[key] = /^\d+$/.test(keys[i + 1]) ? [] : {};
    o = o[key];
  }
}

export function getPath(obj, path) {
  return String(path).split('.').filter(Boolean).reduce((o, k) => (o == null ? undefined : o[/^\d+$/.test(k) ? Number(k) : k]), obj);
}

// The project with the chosen options applied. picks: { variantId: choiceIndex }
export function applyVariants(project, picks = {}) {
  const p = JSON.parse(JSON.stringify(project));
  for (const v of project.variants || []) {
    const idx = Number.isInteger(picks[v.id]) ? picks[v.id] : (v.default || 0);
    const choice = v.choices?.[idx];
    for (const [path, value] of Object.entries(choice?.set || {})) setPath(p, path, value);
  }
  return p;
}

// "path = value" lines <-> { path: value } (values parsed as JSON when possible).
export function parseSetLines(text) {
  const out = {};
  for (const line of String(text || '').split('\n')) {
    const m = line.match(/^\s*([\w.]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let v = m[2];
    try { v = JSON.parse(v); } catch { /* plain text */ }
    out[m[1]] = v;
  }
  return out;
}
export const formatSetLines = (set) => Object.entries(set || {}).map(([k, v]) => `${k} = ${typeof v === 'string' ? v : JSON.stringify(v)}`).join('\n');
