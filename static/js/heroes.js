// "Super, Probably": build a super hero from three powers, then argue about
// who handles a random situation better. This file holds the game's data (the
// powers and the situations they share) and builds the sample project.
// The full list and the balance notes are in docs/HEROES.md.
import { blankCard, blankProject } from './model.js';

// Each situation has a style: a point for the hero whose total is highest or
// lowest. Four situations use each, so no score is simply good or bad to have.
export const STYLES = {
  cool: { label: 'COOL', text: 'Most Cool gets +1', stat: 'cool', sign: 1 },
  uncool: { label: 'UNCOOL', text: 'Least Cool gets +1', stat: 'cool', sign: -1 },
  good: { label: 'GOOD', text: 'Least Evil gets +1', stat: 'evil', sign: -1 },
  evil: { label: 'EVIL', text: 'Most Evil gets +1', stat: 'evil', sign: 1 },
};

// id, name, icon, kind, style, what happens
export const SITUATIONS = [
  ['volcano', 'Volcano', '🌋', 'heroic', 'cool', 'It is erupting. The village below is still arguing about whether to bring coats.'],
  ['flood', 'Flood', '🌊', 'heroic', 'good', 'The river is in the high street, and then in the shops, browsing.'],
  ['dinosaurs', 'Alien dinosaurs', '🦖', 'heroic', 'cool', 'They have big teeth, small arms and a spaceship. Nobody knows how they steer it.'],
  ['rogue', 'A slightly evil hero', '😈', 'heroic', 'evil', 'An old colleague has "gone a bit evil" and bought a cape with a collar.'],
  ['bank', 'Bank robbery', '🏦', 'heroic', 'evil', 'Six robbers, one vault, and a queue of customers who were here first.'],
  ['train', 'Runaway train', '🚂', 'heroic', 'good', 'No brakes, no driver, and still somehow eleven minutes late.'],
  ['asteroid', 'Asteroid', '☄️', 'heroic', 'cool', 'The size of Wales and heading for Wales.'],
  ['date', 'First date', '💘', 'mundane', 'cool', 'Nice restaurant. Nice person. Do not mention the lair.'],
  ['cat', 'Cat up a tree', '🐈', 'mundane', 'good', 'The cat can get down. The cat wants to see what you will do.'],
  ['oldlady', 'Old lady crossing the road', '👵', 'mundane', 'good', 'Four lanes of traffic, two bags of shopping, one strong opinion about you.'],
  ['job', 'Everyday job', '💼', 'mundane', 'uncool', 'Keep your secret identity safe from nine to five. There is a meeting about meetings.'],
  ['flatpack', 'Flat-pack wardrobe', '🪛', 'mundane', 'uncool', 'Forty-one screws, one tiny key and a picture of a smiling man who is lying.'],
  ['party', "Children's birthday party", '🎂', 'mundane', 'uncool', 'Thirty six-year-olds have had cake. The entertainer has cancelled.'],
  ['inlaws', 'Dinner with the in-laws', '🍗', 'mundane', 'uncool', 'They have questions about your career. Pass the potatoes.'],
  ['parking', 'The last parking space', '🅿️', 'mundane', 'evil', 'You saw it first. So did they.'],
  ['games', 'Family board game night', '🎲', 'mundane', 'evil', 'It is only a game. Aunt Carol has brought her own dice.'],
].map(([id, name, icon, kind, style, text]) => ({ id, name, icon, kind, style, text }));

// name, icon, cool (1-7), evil (1-7), tagline, helps { situation: why }, hinders { situation: why }.
// A situation in both lists is "double-edged": it counts for nothing, but it is
// excellent material for an argument.
export const POWERS = [
  ['Laser Eyes', '👁️', 6, 4, 'If looks could kill. They can.',
    { dinosaurs: 'Extinct again, medium rare.', bank: 'The getaway car no longer has tyres.', date: 'The closest shave of your life.' },
    { date: 'You checked that shave in a mirror.', cat: 'The cat is fine. The tree is on fire.', party: 'You lit the candles, the cake and a balloon animal.' }],
  ['Flight', '🕊️', 7, 1, 'The one everybody picks.',
    { cat: 'Eye to eye with the cat in seconds.', flood: 'Rooftop pick-ups, no wet socks.', asteroid: 'You can actually get to it.' },
    { volcano: 'Ash cloud. All flights are cancelled.', bank: 'Low ceiling. Very low ceiling.', job: '"How was your commute?" You have bugs in your teeth.' }],
  ['Invisibility', '🫥', 5, 5, 'The other one everybody picks. We have questions.',
    { bank: 'The robbers are being tripped up by nobody.', dinosaurs: 'They hunt by sight. Probably.', games: 'You have seen everyone’s cards.' },
    { oldlady: 'The drivers cannot see you either.', job: 'Marked absent every day since March.', date: 'They think they have been stood up.' }],
  ['Super Strength', '💪', 5, 2, 'Opens every jar. Breaks every jar.',
    { train: 'Stand on track. Hold out hand.', volcano: 'Put a smaller mountain in it.', parking: 'Pick the car up and post it in sideways.' },
    { flatpack: 'You snapped the tiny key. And the floor.', oldlady: 'You helped her across the road and into the next county.', rogue: 'They are strong too. The city now needs a new city.' }],
  ['Super Speed', '👟', 6, 2, 'Already finished reading this.',
    { train: 'Overtake it, clear the track, buy a coffee.', flood: 'The whole town evacuated, one piggyback at a time.', job: 'A week’s work done by 9.04.' },
    { oldlady: 'She does not do 700 miles an hour.', date: 'You finished pudding before they sat down.', games: 'You took your turn. And everyone else’s.' }],
  ['Mind Reading', '🧠', 4, 5, 'You did NOT want to know that.',
    { rogue: 'You know the plan, and the plan B.', games: 'Every bluff is adorable.', date: 'You know just what they want to hear.' },
    { date: 'You also know what they think of your shirt.', inlaws: 'Now you know what they REALLY think.', job: 'Forty inner voices in one meeting. All are bored.' }],
  ['Stretchy Limbs', '🍝', 2, 1, 'Useful, but nobody wants the poster.',
    { cat: 'No ladder. No dignity either, but no ladder.', parking: 'One leg holds the space from three streets away.', flatpack: 'You can hold both ends AND the instructions.' },
    { train: 'You are now wound round all eight wheels.', dinosaurs: 'Spaghetti that screams. They love it.', volcano: 'You went like cheese on toast.' }],
  ['Shape-Shifting', '🎭', 5, 5, 'Be anybody. Except, apparently, yourself.',
    { rogue: 'Turn into their mum. Look disappointed.', party: 'You are the pony. You are ALL the ponies.', date: 'You are exactly their type. Literally.' },
    { cat: 'You panicked and became a dog.', inlaws: 'You came as their daughter. She is also here.', bank: 'You disguised yourself as a robber. You were arrested.' }],
  ['Time Freeze', '⏱️', 7, 4, 'Two minutes’ peace, whenever you like.',
    { asteroid: 'It can wait there until somebody has an idea.', job: 'Nap. Unfreeze. Look busy.', date: 'Pause, think of something witty, resume.' },
    { flood: 'You unpaused it. It is still a flood.', party: 'You panicked and froze it. Now it will never be 4 o’clock.', games: 'Everyone noticed your sudden fourteen hotels.' }],
  ['Teleporting', '🌀', 6, 3, 'It’s not the journey, it’s the arrival.',
    { bank: 'You were in the vault before they were.', inlaws: 'You left between the soup and the questions.', oldlady: 'Pop. Other side. She hardly spilled her tea.' },
    { parking: 'You arrived at once. The car is still at home.', volcano: 'You were out by six feet. Down.', asteroid: 'You got there first. You forgot the space suit.' }],
  ['Talking to Animals', '🐾', 3, 1, 'They never stop. Not even at night.',
    { cat: 'You negotiated. It cost a whole salmon.', dinosaurs: 'They only wanted directions.', inlaws: 'Their dog has put in a good word for you.' },
    { date: 'The lobster in the tank is begging you by name.', oldlady: 'Her little dog has gossip. The lights have changed twice.', parking: 'You upset a seagull once. It knows your car.' }],
  ['Weather Control', '⛈️', 6, 5, 'Finally, someone to blame.',
    { volcano: 'One monsoon, delivered.', flood: 'You just turned the rain off.', party: 'Sunshine for the bouncy castle, on request.' },
    { rogue: 'You hit them with lightning. They run on lightning.', train: 'Wind. Then leaves on the line. Your leaves.', parking: 'Your personal raincloud has filled the convertible.' }],
  ['Ice Breath', '❄️', 4, 3, 'Minty, but dangerous.',
    { volcano: 'The world’s largest hot rock is now just a rock.', flood: 'Congratulations on the new ice rink.', party: 'Unlimited ice cream. You are a god to them.' },
    { oldlady: 'You have iced the road. She has a hip.', date: 'The first kiss needed a hairdryer.', train: 'Frozen rails: exactly as fast, less steering.' }],
  ['Magnetism', '🧲', 5, 6, 'Attractive to some.',
    { train: 'It is a big metal thing. You are good at those.', flatpack: 'All forty-one screws, to your hand, at once.', oldlady: 'You slid every car politely out of her way.' },
    { party: 'Nine children wear braces. You are now wearing nine children.', inlaws: 'The cutlery came to you. So did Grandad’s new knee.', asteroid: 'It is made of iron. It has sped up.' }],
  ['Instant Healing', '🩹', 4, 2, 'Ouch. Never mind. Ouch. Never mind.',
    { rogue: 'They will get tired before you do.', dinosaurs: 'Eaten twice, home for tea.', flatpack: 'Hammer, thumb, no problem.' },
    { job: 'You can never, ever call in sick.', bank: 'The robbers have found the perfect human shield.', asteroid: 'You will survive. Just you. Awkward.' }],
  ['Giant Growth', '🦶', 5, 4, 'Trousers sold separately. Many, many trousers.',
    { asteroid: 'Catch it. Throw it back.', flood: 'Sit down. You are the dam.', volcano: 'You sat on it. Briefly, but it worked.' },
    { cat: 'The cat has fled up your nose.', train: 'You trod on the line. And the train.', parking: 'You are now taking up nine spaces.' }],
  ['Shrinking', '🐜', 3, 3, 'Small problems, solved from the inside.',
    { flatpack: 'You climbed in and saw where peg C goes.', inlaws: 'You ate in peace behind the gravy boat.', job: 'There is a lovely bed in the stationery drawer.' },
    { cat: 'You are now the size of a mouse. The cat came down.', dinosaurs: 'Previously lunch. Now a crumb.', games: 'You have been moved to Go and may not leave.' }],
  ['Self-Cloning', '👯', 4, 5, 'You’ll never be lonely. You’ll never agree, either.',
    { job: 'One goes to work. The rest are at the beach.', flood: 'A sandbag chain, and every link is you.', games: 'You win every vote about the rules.' },
    { date: 'They prefer the third one.', inlaws: 'Six of you. Four potatoes.', rogue: 'One of your clones is on their side. Which?' }],
  ['Ghosting', '👻', 5, 4, 'You walk through walls. You never text back.',
    { bank: 'The vault is a suggestion.', dinosaurs: 'The jaws closed on nothing at all.', rogue: 'Every punch goes straight through.' },
    { asteroid: 'It passed right through you, and on to Wales.', flatpack: 'Your hands passed through the shelf. Again.', party: 'Musical chairs: you fell through all of them.' }],
  ['Sonic Scream', '📢', 3, 4, 'Karaoke has banned you.',
    { rogue: 'It is hard to monologue over.', parking: 'Every car alarm went off. Every driver left.', train: 'The best emergency whistle there is.' },
    { volcano: 'You woke the one next door.', cat: 'The cat is now up a taller tree.', inlaws: 'You sneezed. They have no windows.' }],
  ['Mind Control', '😵‍💫', 4, 7, 'You want to pick this card.',
    { bank: 'The robbers have opened a savings account.', parking: 'They gave you the space, and their car.', games: 'Aunt Carol insists that you win.' },
    { cat: 'It is a cat. It is controlling you.', asteroid: 'Rocks do not take suggestions.', inlaws: 'You told them to love you. They have moved in.' }],
  ['Sticky Hands', '🖐️', 2, 2, 'Climbs walls. Cannot put down a crisp packet.',
    { cat: 'Straight up the trunk, no rope.', train: 'You cannot fall off, even if you would like to.', party: 'Pass the parcel ended the moment it reached you.' },
    { flatpack: 'You are now part of the wardrobe.', games: 'You must play a card. The card disagrees.', oldlady: 'You took her arm. You still have her arm.' }],
  ['Super Smell', '👃', 1, 1, 'A gift. A terrible, terrible gift.',
    { volcano: 'You smelled it coming on Tuesday.', rogue: 'You tracked them by their aftershave.', inlaws: 'You saved the chicken with a minute to spare.' },
    { party: 'Thirty children. At least one accident.', flood: 'That is not just river water.', job: 'Somebody microwaved fish. In 2019.' }],
  ['Pigeon Army', '🐦', 1, 6, 'Ten million soldiers. Zero plans.',
    { oldlady: 'She has bread. They would die for her. Traffic stops.', parking: 'The other car can no longer be seen under it all.', asteroid: 'Ten million pigeons, one good shove.' },
    { cat: 'You brought the cat a buffet.', dinosaurs: 'You brought the dinosaurs a buffet.', flood: 'Pigeons do not swim. Nobody told the pigeons.' }],
].map(([name, icon, cool, evil, tagline, helps, hinders]) => ({
  id: name.toLowerCase().replace(/[^a-z]+/g, '-'), name, icon, cool, evil, tagline, helps, hinders,
}));

const situation = (id) => SITUATIONS.find((s) => s.id === id);

// One battle by the written rules. Heroes are lists of powers.
// -> { a, b, winner: 'a' | 'b' | null (a draw: argue and vote) }
export function battle(sit, heroA, heroB) {
  const st = STYLES[sit.style];
  const situationScore = (hero) => hero.reduce((n, p) => n + (p.helps[sit.id] ? 1 : 0) - (p.hinders[sit.id] ? 1 : 0), 0);
  const styleTotal = (hero) => st.sign * hero.reduce((n, p) => n + p[st.stat], 0);
  const edge = Math.sign(styleTotal(heroA) - styleTotal(heroB));
  const a = situationScore(heroA) + (edge > 0 ? 1 : 0);
  const b = situationScore(heroB) + (edge < 0 ? 1 : 0);
  return { a, b, winner: a > b ? 'a' : b > a ? 'b' : null };
}

export function heroesProject() {
  const p = blankProject('Super, Probably (sample)');
  p.description = 'Build a super hero from three powers, then argue about who would cope better with a volcano, a first date or a cat up a tree.';
  p.players = { min: 1, max: 4, default: 4 };
  p.cardBack = { color: '#b3261e', image: null, label: 'SUPER, PROBABLY' };
  p.zones = [
    { id: 'powers', name: 'Powers', scope: 'shared', layout: 'stack', faceUp: false, visibility: 'public' },
    { id: 'situations', name: 'Situations', scope: 'shared', layout: 'stack', faceUp: false, visibility: 'public' },
    { id: 'arena', name: 'The situation', scope: 'shared', layout: 'spread', faceUp: true, visibility: 'public' },
    { id: 'understudy', name: 'The Understudy (solo rival)', scope: 'shared', layout: 'spread', faceUp: true, visibility: 'public' },
    { id: 'used', name: 'Used cards', scope: 'shared', layout: 'stack', faceUp: true, visibility: 'public' },
    { id: 'hand', name: 'Hand', scope: 'player', layout: 'hand', faceUp: true, visibility: 'owner', builtin: true },
    { id: 'hero', name: 'Hero', scope: 'player', layout: 'spread', faceUp: true, visibility: 'public' },
  ];
  p.counters = [{ id: 'score', name: 'Wins', start: 0 }];
  p.setup = [
    { op: 'shuffle', zone: 'powers' },
    { op: 'shuffle', zone: 'situations' },
    { op: 'deal', from: 'powers', to: 'hand', count: 5 },
  ];
  p.turn = {
    phases: [
      { name: 'Prepare', description: 'First turn: build your hero. Later turns: look at the situation, and swap a power if you want to (once per game).' },
      { name: 'Battle', description: 'Compare the two heroes, vote if it is a draw, then turn over the next situation. (Not on your first turn.)' },
    ],
    drawAtStart: { count: 0, from: 'powers' },
    firstPlayer: 'seat1',
    direction: 'clockwise',
  };
  p.rules = {
    ...p.rules,
    overview: 'Would you rather fly or be invisible? Build a hero from three powers and find out. Every power is brilliant in some situations and a disaster in others.',
    setup: 'Shuffle the Powers and the Situations separately. Deal 5 powers to each player.',
    objective: 'Win the most battles.',
    turnRules:
      'YOUR FIRST TURN: BUILD YOUR HERO\n'
      + 'Move 3 powers from your hand to your Hero zone, face up. Give your hero a name and introduce them. Keep the other 2 powers in your hand. There is no battle yet. If you are the last player to build, turn over the top Situation: drag it from its pile to "The situation" (the Draw button would put it in your hand). End your turn.\n\n'
      + 'EVERY LATER TURN: BATTLE\n'
      + '1. The situation is already face up. Once per game, on your own turn, you may first swap one power in your hero with one in your hand.\n'
      + '2. Your rival: on your first battle turn, the next player clockwise. On your second, the player two places clockwise. With 2 players it is always the other player.\n'
      + '3. Each of the two heroes scores, using ALL three powers:\n'
      + '- +1 for each power that this situation HELPS.\n'
      + '- -1 for each power that it HINDERS. (Listed under both? It counts for nothing.)\n'
      + '- Style: add up your three Cool or Evil scores, as the card says. The hero who does better gets +1. If level, nobody does.\n'
      + '4. The higher score wins the battle: +1 Win.\n'
      + '5. Move the situation to the used pile and turn over the next one, so that the next player can start worrying. (Not after the last battle.) End your turn.\n\n'
      + 'A DRAW? ARGUE!\n'
      + 'Each of the two players has 30 seconds to say how their hero would deal with it. The other players then vote, and the winner gets +1 Win. If the vote is tied, the hero with more total Cool wins; if that is level too, both get +1 Win.\n'
      + 'With 2 players nobody can vote: nobody wins yet, and the next battle is worth 1 more Win. If the last battle is a draw, both players get its Wins.\n\n'
      + 'PLAYING ALONE\n'
      + 'Your rival is the Understudy, a new hero for each battle. Whenever you turn over a situation, also turn over 3 powers from the Powers pile into the Understudy zone. Put them in the used pile after the battle. In a draw, make your case out loud. If a stranger on a bus would believe you, take the win.',
    endGame: 'With 3 or 4 players, the game ends after everyone has had 2 battle turns (so every hero fights 4 times). With 2 players, after 3 battle turns each. Alone, after 5 battles.',
    scoring: 'The most Wins is the greatest hero. Ties are shared, with bad grace. Alone: 5 wins is a legend, 3 or 4 is a hero, 1 or 2 is a sidekick, 0 is a cautionary tale.',
    aiHints: 'Pick powers that do not share a weakness. A hero with extreme totals (very cool, very uncool, very good or very evil) wins more style points than an average one. '
      + 'Save your swap for a situation that hurts your hero. Show the sums for both heroes in your reasoning. '
      + 'If there is a draw, put both heroes’ best arguments in your reasoning and choose the more convincing one fairly, because the other seats cannot vote during your turn.',
  };
  p.automation.enforce = 'off';
  p.automation.autoScore = false; // players keep score; only the end is automatic
  p.automation.endWhen = [{
    at: 'turnEnd', winner: 'score', label: 'All battles fought',
    // One building turn each, then the battle turns.
    expr: 'turn >= (players == 1 ? 6 : players == 2 ? 8 : players * 3)',
  }];

  const line = (mark, list) => Object.entries(list).map(([id, why]) => `${mark} ${situation(id).icon} ${situation(id).name}: ${why}`).join('\n');
  p.cards = [
    ...POWERS.map((w) => ({
      ...blankCard(p), id: `k_${w.id}`, name: w.name, icon: w.icon, startZone: 'powers', color: '#fff3c9',
      description: w.tagline,
      rules: `HELPS\n${line('+', w.helps)}\nHINDERS\n${line('-', w.hinders)}`,
      stats: { cool: w.cool, evil: w.evil }, tags: ['power', 'pros-cons'],
    })),
    ...SITUATIONS.map((s) => ({
      ...blankCard(p), id: `k_s_${s.id}`, name: s.name, icon: s.icon, startZone: 'situations',
      color: s.kind === 'heroic' ? '#f6b7a6' : '#b9dcf2', description: s.text,
      rules: `Style: ${STYLES[s.style].label}\n${STYLES[s.style].text}`, tags: ['situation', s.kind],
    })),
  ];
  return p;
}
