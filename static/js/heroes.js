// "Super, Probably": build a super hero from three powers, then argue about
// who handles a random situation better. This file holds the game's data (the
// powers and the situations they share) and builds the sample project.
// The full list and the balance notes are in docs/HEROES.md.
import { blankCard, blankProject } from './model.js';

// Every power is measured on three scales from 1 to 7. Neither end is better:
// each situation wants one end of each scale, and half want the other end.
export const SCALES = [
  { stat: 'style', name: 'Style', low: { code: 'P', icon: '🥾', label: 'SENSIBLE', text: 'least Style' }, high: { code: 'S', icon: '✨', label: 'SHOWY', text: 'most Style' } },
  { stat: 'evil', name: 'Evil', low: { code: 'V', icon: '😇', label: 'SERVICE', text: 'least Evil' }, high: { code: 'E', icon: '👑', label: 'POWER', text: 'most Evil' } },
  { stat: 'brains', name: 'Brains', low: { code: 'R', icon: '💪', label: 'BRAWN', text: 'least Brains' }, high: { code: 'B', icon: '🧠', label: 'BRAINS', text: 'most Brains' } },
];

// id, name, icon, kind, what it wants (one code per scale, see SCALES), what happens
export const SITUATIONS = [
  ['volcano', 'Volcano', '🌋', 'heroic', 'SVR', 'It is erupting. The village below is still arguing about whether to bring coats.'],
  ['flood', 'Flood', '🌊', 'heroic', 'PVR', 'The river is in the high street, and then in the shops, browsing.'],
  ['dinosaurs', 'Alien dinosaurs', '🦖', 'heroic', 'SER', 'They have big teeth, small arms and a spaceship. Nobody knows how they steer it.'],
  ['rogue', 'A slightly evil hero', '😈', 'heroic', 'SEB', 'An old colleague has "gone a bit evil" and bought a cape with a collar.'],
  ['bank', 'Bank robbery', '🏦', 'heroic', 'PER', 'Six robbers, one vault, and a queue of customers who were here first.'],
  ['train', 'Runaway train', '🚂', 'heroic', 'PVR', 'No brakes, no driver, and still somehow eleven minutes late.'],
  ['asteroid', 'Asteroid', '☄️', 'heroic', 'SVR', 'The size of Wales and heading for Wales.'],
  ['zombies', 'Zombie outbreak', '🧟', 'heroic', 'PER', 'Slow, hungry and very bad at doors.'],
  ['robot', 'Giant robot', '🤖', 'heroic', 'SER', 'It was built to help. It has read the terms and conditions and changed its mind.'],
  ['bomb', 'Ticking bomb', '💣', 'heroic', 'PVB', 'A red wire, a blue wire, and a third wire that nobody mentioned.'],
  ['octopus', 'Giant octopus', '🐙', 'heroic', 'SVR', 'It is in the harbour. It is wearing the ferry.'],
  ['haunted', 'Haunted house', '🏚️', 'heroic', 'SVB', 'The family wants the ghost out. The ghost wants the family out. Somebody must talk to somebody.'],
  ['mayor', 'Kidnapped mayor', '🎩', 'heroic', 'SEB', 'The ransom note has spelling mistakes. The town is asking how much to keep the mayor there.'],
  ['talks', 'Peace talks', '🤝', 'heroic', 'PEB', 'Two countries, one table, and a war about to start over the biscuits.'],
  ['moon', 'Somebody stole the moon', '🌙', 'heroic', 'SEB', 'It was there last night. The tide has asked what it should do now.'],
  ['date', 'First date', '💘', 'mundane', 'SVB', 'Nice restaurant. Nice person. Do not mention the lair.'],
  ['cat', 'Cat up a tree', '🐈', 'mundane', 'PVR', 'The cat can get down. The cat wants to see what you will do.'],
  ['oldlady', 'Old lady crossing the road', '👵', 'mundane', 'PVR', 'Four lanes of traffic, two bags of shopping, one strong opinion about you.'],
  ['job', 'Everyday job', '💼', 'mundane', 'PEB', 'Keep your secret identity safe from nine to five. There is a meeting about meetings.'],
  ['flatpack', 'Flat-pack wardrobe', '🪛', 'mundane', 'PEB', 'Forty-one screws, one tiny key and a picture of a smiling man who is lying.'],
  ['party', "Children's birthday party", '🎂', 'mundane', 'SVR', 'Thirty six-year-olds have had cake. The entertainer has cancelled.'],
  ['inlaws', 'Dinner with the in-laws', '🍗', 'mundane', 'SVB', 'They have questions about your career. Pass the potatoes.'],
  ['parking', 'The last parking space', '🅿️', 'mundane', 'PER', 'You saw it first. So did they.'],
  ['games', 'Family board game night', '🎲', 'mundane', 'SEB', 'It is only a game. Aunt Carol has brought her own dice.'],
  ['driving', 'Driving test', '🚗', 'mundane', 'PVB', 'Mirror, signal, do not use your powers, manoeuvre.'],
  ['wedding', "Best friend's wedding", '💒', 'mundane', 'SVB', 'You have the rings, a speech and one job.'],
  ['checkout', 'Self-service checkout', '🛒', 'mundane', 'PER', 'Unexpected item in the bagging area. The queue is watching.'],
  ['sports', 'School sports day', '🏅', 'mundane', 'SER', 'The parents’ race. It is just for fun. Nobody has ever believed that.'],
  ['airport', 'Airport security', '🛂', 'mundane', 'PEB', 'Shoes off, belt off, cape in the tray.'],
  ['baby', 'Baby that will not sleep', '👶', 'mundane', 'PVB', 'It is 3 a.m. It has been 3 a.m. for hours.'],
].map(([id, name, icon, kind, wants, text]) => ({ id, name, icon, kind, wants, text }));

// name, icon, [style, evil, brains], tagline, helps { situation: why }, hinders { situation: why }.
// A situation in both lists is "double-edged": it counts for nothing, but it is
// excellent material for an argument.
export const POWERS = [
  ['Laser Eyes', '👁️', [6, 5, 2], 'If looks could kill. They can.',
    { dinosaurs: 'Extinct again, medium rare.', robot: 'You drew a neat dotted line, then cut along it.', date: 'The closest shave of your life.' },
    { date: 'You checked that shave in a mirror.', cat: 'The cat is fine. The tree is on fire.', airport: '"Please put all sharp objects in the tray." Your eyes will not come out.' }],
  ['Flight', '🕊️', [7, 1, 3], 'The one everybody picks.',
    { cat: 'Eye to eye with the cat in seconds.', moon: 'Somebody has to go up there and look.', asteroid: 'You can actually get to it.' },
    { volcano: 'Ash cloud. All flights are cancelled.', airport: 'You are a passenger, a pilot and a plane. That is three forms.', driving: 'You may not go OVER the roundabout.' }],
  ['Invisibility', '🫥', [3, 6, 5], 'The other one everybody picks. We have questions.',
    { bank: 'The robbers are being tripped up by nobody.', games: 'You have seen everyone’s cards.', mayor: 'You walked in. You walked out. So did the mayor.' },
    { oldlady: 'The drivers cannot see you either.', date: 'They think they have been stood up.', wedding: 'There is a gap in every photo.' }],
  ['Super Strength', '💪', [4, 2, 1], 'Opens every jar. Breaks every jar.',
    { train: 'Stand on track. Hold out hand.', parking: 'Pick the car up and post it in sideways.', octopus: 'Arm wrestling. Best of eight.' },
    { flatpack: 'You snapped the tiny key. And the floor.', oldlady: 'You helped her across the road and into the next county.', baby: 'You patted its back. The burp broke a window.' }],
  ['Super Speed', '👟', [6, 2, 2], 'Already finished reading this.',
    { flood: 'The whole town evacuated, one piggyback at a time.', job: 'A week’s work done by 9.04.', sports: 'You won, then put the cones away.' },
    { oldlady: 'She does not do 700 miles an hour.', date: 'You finished pudding before they sat down.', driving: 'Eighty offences in nine seconds.' }],
  ['Mind Reading', '🧠', [3, 5, 7], 'You did NOT want to know that.',
    { rogue: 'You know the plan, and the plan B.', games: 'Every bluff is adorable.', date: 'You know just what they want to hear.' },
    { date: 'You also know what they think of your shirt.', inlaws: 'Now you know what they REALLY think.', baby: 'It is thinking one long scream.' }],
  ['Stretchy Limbs', '🍝', [2, 1, 2], 'Useful, but nobody wants the poster.',
    { cat: 'No ladder. No dignity either, but no ladder.', parking: 'One leg holds the space from three streets away.', baby: 'You can rock the cot from your own bed.' },
    { train: 'You are now wound round all eight wheels.', dinosaurs: 'Spaghetti that screams. They love it.', octopus: 'Twelve limbs. One knot.' }],
  ['Shape-Shifting', '🎭', [5, 6, 5], 'Be anybody. Except, apparently, yourself.',
    { rogue: 'Turn into their mum. Look disappointed.', party: 'You are the pony. You are ALL the ponies.', mayor: 'Now there are two mayors. They let the annoying one go.' },
    { inlaws: 'You came as their daughter. She is also here.', bank: 'You disguised yourself as a robber. You were arrested.', airport: 'You do not match your passport. Nor does anyone.' }],
  ['Time Freeze', '⏱️', [6, 5, 6], 'Two minutes’ peace, whenever you like.',
    { asteroid: 'It can wait there until somebody has an idea.', driving: 'Every junction is a chance to stop and think.', bomb: 'One second left, for as long as you like.' },
    { flood: 'You unpaused it. It is still a flood.', party: 'You panicked and froze it. Now it will never be 4 o’clock.', games: 'Everyone noticed your sudden fourteen hotels.' }],
  ['Teleporting', '🌀', [6, 3, 4], 'It’s not the journey, it’s the arrival.',
    { inlaws: 'You left between the soup and the questions.', oldlady: 'Pop. Other side. She hardly spilled her tea.', airport: 'You are already on the beach.' },
    { parking: 'You arrived at once. The car is still at home.', driving: 'You cannot pass if the examiner cannot find you.', asteroid: 'You got there first. You forgot the space suit.' }],
  ['Talking to Animals', '🐾', [2, 1, 5], 'They never stop. Not even at night.',
    { cat: 'You negotiated. It cost a whole salmon.', dinosaurs: 'They only wanted directions.', octopus: 'He is upset about the plastic bags. Fair enough.' },
    { date: 'The lobster in the tank is begging you by name.', oldlady: 'Her little dog has gossip. The lights have changed twice.', parking: 'You upset a seagull once. It knows your car.' }],
  ['Weather Control', '⛈️', [7, 6, 3], 'Finally, someone to blame.',
    { volcano: 'One monsoon, delivered.', party: 'Sunshine for the bouncy castle, on request.', sports: 'Your lane has a tailwind. Theirs has hail.' },
    { rogue: 'You hit them with lightning. They run on lightning.', train: 'Wind. Then leaves on the line. Your leaves.', wedding: 'You got nervous. It is snowing on the bride.' }],
  ['Ice Breath', '❄️', [5, 3, 1], 'Minty, but dangerous.',
    { volcano: 'The world’s largest hot rock is now just a rock.', flood: 'Congratulations on the new ice rink.', zombies: 'Frozen, stacked and labelled.' },
    { oldlady: 'You have iced the road. She has a hip.', date: 'The first kiss needed a hairdryer.', train: 'Frozen rails: exactly as fast, less steering.' }],
  ['Magnetism', '🧲', [5, 6, 3], 'Attractive to some.',
    { train: 'It is a big metal thing. You are good at those.', flatpack: 'All forty-one screws, to your hand, at once.', robot: 'It is made of metal. That was its first mistake.' },
    { party: 'Nine children wear braces. You are now wearing nine children.', inlaws: 'The cutlery came to you. So did Grandad’s new knee.', asteroid: 'It is made of iron. It has sped up.' }],
  ['Instant Healing', '🩹', [2, 2, 2], 'Ouch. Never mind. Ouch. Never mind.',
    { rogue: 'They will get tired before you do.', dinosaurs: 'Eaten twice, home for tea.', zombies: 'Bitten nine times. Mildly annoyed.' },
    { job: 'You can never, ever call in sick.', bank: 'The robbers have found the perfect human shield.', asteroid: 'You will survive. Just you. Awkward.' }],
  ['Giant Growth', '🦶', [6, 4, 1], 'Trousers sold separately. Many, many trousers.',
    { asteroid: 'Catch it. Throw it back.', flood: 'Sit down. You are the dam.', robot: 'Finally, somebody your own size.' },
    { mayor: 'You lifted the roof off to look. The mayor was holding on to it.', parking: 'You are now taking up nine spaces.', haunted: 'You are wearing the porch as a hat.' }],
  ['Shrinking', '🐜', [2, 3, 5], 'Small problems, solved from the inside.',
    { flatpack: 'You climbed in and saw where peg C goes.', inlaws: 'You ate in peace behind the gravy boat.', bomb: 'You walked in and switched it off by hand.' },
    { cat: 'You are now the size of a mouse. The cat came down.', games: 'You have been moved to Go and may not leave.', sports: 'Egg and spoon race. The egg won.' }],
  ['Self-Cloning', '👯', [4, 6, 5], 'You’ll never be lonely. You’ll never agree, either.',
    { job: 'One goes to work. The rest are at the beach.', flood: 'A sandbag chain, and every link is you.', games: 'You win every vote about the rules.' },
    { date: 'They prefer the third one.', airport: 'Six of you. One passport.', rogue: 'One of your clones is on their side. Which?' }],
  ['Ghosting', '👻', [5, 4, 4], 'You walk through walls. You never text back.',
    { bank: 'The vault is a suggestion.', dinosaurs: 'The jaws closed on nothing at all.', haunted: 'The ghost thinks you are the new lodger.' },
    { flatpack: 'Your hands passed through the shelf. Again.', party: 'Musical chairs: you fell through all of them.', wedding: 'You handed the rings to the groom. Through the groom.' }],
  ['Sonic Scream', '📢', [5, 4, 1], 'Karaoke has banned you.',
    { parking: 'Every car alarm went off. Every driver left.', train: 'The best emergency whistle there is.', haunted: 'You screamed first. It moved out.' },
    { volcano: 'You woke the one next door.', cat: 'The cat is now up a taller tree.', baby: 'It was asleep. Then you sneezed.' }],
  ['Mind Control', '😵‍💫', [4, 7, 6], 'You want to pick this card.',
    { bank: 'The robbers have opened a savings account.', parking: 'They gave you the space, and their car.', talks: 'Everybody agrees with you. Everybody must.' },
    { cat: 'It is a cat. It is controlling you.', robot: 'No mind to control. That was the whole plan.', inlaws: 'You told them to love you. They have moved in.' }],
  ['Sticky Hands', '🖐️', [1, 2, 2], 'Climbs walls. Cannot put down a crisp packet.',
    { cat: 'Straight up the trunk, no rope.', octopus: 'It has suckers. Now so do you.', sports: 'Nobody has ever held a baton so well.' },
    { flatpack: 'You are now part of the wardrobe.', games: 'You must play a card. The card disagrees.', checkout: 'Unexpected hand in the bagging area.' }],
  ['Super Smell', '👃', [1, 1, 4], 'A gift. A terrible, terrible gift.',
    { volcano: 'You smelled it coming on Tuesday.', inlaws: 'You saved the chicken with a minute to spare.', mayor: 'You followed the trail of gravy and fear.' },
    { party: 'Thirty children. At least one accident.', job: 'Somebody microwaved fish. In 2019.', baby: 'You knew about the nappy before the baby did.' }],
  ['Pigeon Army', '🐦', [2, 6, 2], 'Ten million soldiers. Zero plans.',
    { oldlady: 'She has bread. They would die for her. Traffic stops.', parking: 'The other car can no longer be seen under it all.', asteroid: 'Ten million pigeons, one good shove.' },
    { cat: 'You brought the cat a buffet.', dinosaurs: 'You brought the dinosaurs a buffet.', wedding: 'They had ordered twelve white doves.' }],
  ['Fire Hands', '🔥', [6, 5, 1], 'Do not clap.',
    { zombies: 'Toasted on both sides.', octopus: 'Calamari for the whole town.', party: 'Perfect marshmallows for thirty.' },
    { flatpack: 'It was a wardrobe. Now it is a warm evening.', train: 'It is now a runaway train that is on fire.', bomb: 'Step away from the bomb. Please.' }],
  ['X-Ray Vision', '🩻', [3, 4, 6], 'Nobody gives you presents any more.',
    { bomb: 'It is the green wire. You can SEE it is the green wire.', airport: 'You told them what is in every bag. They gave you a job.', games: 'Cards only have one side, as far as you know.' },
    { octopus: 'Three hearts, nine brains and a bicycle. You feel unwell.', wedding: 'You will never unsee Uncle Roy.', party: 'You said what was in every present. Loudly.' }],
  ['Telekinesis', '🥄', [6, 5, 6], 'You have not got up to fetch anything since 2011.',
    { flatpack: 'It built itself while you had tea.', moon: 'You pulled it back. Mind the tide.', checkout: 'Scanned, packed and paid. No hands.' },
    { haunted: 'Things are floating about. Everyone is looking at you.', inlaws: 'You passed the potatoes. Nobody had touched the potatoes.', sports: 'The ball went in nine times. You were on the bench.' }],
  ['Seeing the Future', '🔮', [5, 3, 7], 'You knew it would say that.',
    { asteroid: 'You booked that day off.', wedding: 'You know which joke will fail.', driving: 'You braked for a cyclist who has not left home yet.' },
    { date: 'You know how it ends. It ends on a Thursday.', talks: '"You will all be at war by June" did not help.', games: 'Nobody will play with you. You knew that.' }],
  ['Expensive Gadgets', '🧰', [6, 6, 6], 'Your real super power is money.',
    { robot: 'You bought the company that makes it.', moon: 'You made the thief an offer.', bank: 'It is your bank.' },
    { job: 'The staff car park was not built for your tank.', checkout: 'It does not take gold bars.', cat: 'Drone, net, grappling hook. The cat has a lawyer.' }],
  ['Force Field', '🫧', [4, 1, 3], 'Personal space, enforced.',
    { driving: 'You cannot hit anything. You can only bounce.', bomb: 'You put it in a bubble. It went "pop".', oldlady: 'The cars bounce off. She waves.' },
    { parking: 'You fit. The bubble does not.', inlaws: 'Grandma’s hug bounced off. She will mention it for years.', sports: 'Nobody can pass you the baton.' }],
  ['Irresistible Charm', '😘', [7, 6, 5], 'You could read out this card and they would clap.',
    { date: 'It is going well. It always goes well.', talks: 'They have named the peace after you.', inlaws: 'They would like to swap you for their own child.' },
    { zombies: 'Now they want you for your brains AND your looks.', robot: 'It has no feelings. You have checked twice.', job: 'Nobody is working. They are all just looking.' }],
  ['Plant Control', '🌿', [4, 2, 4], 'Speaks fluent hedge.',
    { cat: 'The tree put the cat down.', flood: 'A forest in the high street, drinking.', wedding: 'The flowers learned a dance.' },
    { flatpack: 'The planks remembered that they were trees.', rogue: 'They have brought a strimmer.', moon: 'Nothing grows in space. You checked. Slowly.' }],
  ['Super Digging', '🕳️', [1, 2, 1], 'Part hero, part mole.',
    { volcano: 'You gave the lava somewhere else to go.', mayor: 'You came up through the cell floor.', dinosaurs: 'One big hole. One big surprise.' },
    { parking: 'There is no longer a space. There is a pit.', sports: 'Long jump: you landed in Australia.', airport: 'They asked how you got in. You pointed at the floor.' }],
  ['Superhuman Baking', '🧁', [3, 1, 5], 'Armed with buns.',
    { party: 'A cake shaped like whatever they shout.', talks: 'Nobody starts a war with a scone in their mouth.', inlaws: 'They asked for the recipe. You have won.' },
    { zombies: 'They do not want cake. You did ask.', robot: 'You offered it a bun. It deleted the bun.', bank: 'You baked the robbers a cake. It had a file in it.' }],
  ['Vampire Powers', '🧛', [6, 7, 4], 'Dramatic, pale, terrible at brunch.',
    { haunted: 'You know the owner. He is a cousin.', zombies: 'The dead do not bite the dead. It is rude.', baby: 'You are up all night anyway.' },
    { job: 'Nine to five is mostly daylight.', inlaws: 'It is garlic chicken.', sports: 'Sports DAY.' }],
  ['Losing Your Temper', '😡', [5, 6, 1], 'You will like it when they are angry. They will not.',
    { robot: 'It is breakable, and you are very cross.', bank: 'They tried to push in front of you.', sports: 'You won the tug-of-war against a tree.' },
    { talks: 'The table is in two halves. So is the treaty.', games: 'The board has been flipped. So has the house.', driving: 'Somebody beeped.' }],
  ['Very Boring Voice', '🥱', [1, 3, 4], 'Sends anyone to sleep. Anyway, as we were say',
    { baby: 'Two words in. Gone.', dinosaurs: 'You explained mortgages. They curled up.', bank: 'The robbers are having a lovely nap.' },
    { wedding: 'Your speech was so moving that nobody moved.', driving: 'The examiner is snoring. So are you.', mayor: 'You rang to negotiate. The mayor fell asleep as well.' }],
  ['Ridiculous Luck', '🍀', [5, 3, 2], 'No plan, no skill, no problem.',
    { bomb: 'You cut a wire. Any wire.', games: 'Six. Six. Six. Six. Sorry. Six.', asteroid: 'It sneezed and missed.' },
    { checkout: 'You are the millionth customer. The confetti will not stop.', haunted: 'You found a lucky coin. It was HIS lucky coin.', moon: 'You found a moon! It is somebody else’s moon.' }],
  ['Machine Whisperer', '📟', [2, 3, 7], 'Has never needed the manual.',
    { robot: 'Nobody had ever asked how its day was.', checkout: 'You and the till go way back.', train: 'You had a quiet word. It has decided to stop.' },
    { mayor: 'The only gang in town with no gadgets at all.', job: 'You work for the printer now.', baby: 'The baby monitor will not stop gossiping.' }],
  ['Dramatic Sparkles', '🎇', [7, 2, 2], 'All style. There is no substance. We checked.',
    { party: 'The best day of thirty small lives.', wedding: 'The first dance got a standing ovation from the cake.', haunted: 'It is hard to be scary while covered in glitter.' },
    { bank: 'The robbers got away, looking fabulous.', flood: 'It is now a glitter flood. It will never be clean.', bomb: 'It is still a bomb. It looks amazing.' }],
  ['Perfect Hair', '💇', [7, 4, 3], 'That is it. That is the whole power.',
    { date: 'They have forgotten their own name.', sports: 'You came ninth, in slow motion. Everyone cheered.', airport: 'The only good passport photo in history.' },
    { octopus: 'Sea water. In the HAIR. You have gone home.', volcano: 'Ash. In the HAIR.', driving: 'You used the mirror. Not for driving.' }],
  ['Endless Custard', '🍮', [2, 2, 1], 'It comes out of your sleeves. Do not ask.',
    { train: 'It hit nine tonnes of custard and stopped.', robot: 'There is custard in its circuits. It is warm and sad.', zombies: 'They are up to their knees, and quite like it.' },
    { flatpack: 'Peg C is in there somewhere.', flood: 'You have added a second flood.', wedding: 'The dress was white. Now it is vanilla.' }],
  ['Raising the Dead', '💀', [5, 7, 6], 'Great for reunions.',
    { zombies: 'They are on your side. They always were.', haunted: 'You introduced the ghost to his mum. He is behaving.', talks: 'You invited everyone who died in the last war. Point made.' },
    { dinosaurs: 'You have now raised the other dinosaurs as well.', oldlady: 'Her late husband would like a word. In the road.', party: 'You brought the hamster back. It is not the same hamster.' }],
  ['Grand Illusions', '🪄', [7, 5, 6], 'None of this is real. Including the wallet.',
    { moon: 'You put up a pretend one. Nobody has noticed.', rogue: 'They have been punching a cardboard you for an hour.', octopus: 'It is hugging a boat that is not there.' },
    { flatpack: 'It looks perfect. Do not put anything in it.', cat: 'The cat was not fooled. The cat is never fooled.', flood: 'You made the water look like carpet. That was worse.' }],
  ['Truth Ray', '🔦', [4, 4, 7], 'Honestly? You have looked better.',
    { mayor: 'The first guard told you where, why, and about his mum.', job: 'The meeting ended in one honest minute.', checkout: 'Those are not "loose carrots", Sandra. Next!' },
    { talks: 'Everybody has now said what they really think.', rogue: 'You asked if they were evil. They said yes. Now what?', wedding: '"Does anyone object?" Eleven people did.' }],
  ['Endless Patience', '🧘', [1, 1, 6], 'We will wait.',
    { oldlady: 'She told you her life story. You asked for part two.', baby: '3 a.m. 4 a.m. 5 a.m. Om.', driving: 'You let everybody go first. Everybody.' },
    { train: 'You are sure that it will stop in its own time.', bomb: 'You said there was no rush. There was a rush.', parking: '"After you." "No, after you."' }],
  ['Gravity Switch', '🪐', [6, 4, 5], 'What goes up is now your fault.',
    { train: 'It floated off the rails, quite gently.', moon: 'You let go of everything else until it came back.', sports: 'High jump: still going.' },
    { oldlady: 'She is across the road. And up.', party: 'The cake is on the ceiling. So are the children.', checkout: 'The bagging area is empty. The bags are on the roof.' }],
  ['Commanding Bees', '🐝', [3, 6, 2], 'They would like to speak to the manager.',
    { bank: 'Hands up. Then hands everywhere.', parking: 'The other driver left the car, the keys and a shoe.', mayor: 'The guards ran. So did the mayor. Job done.' },
    { party: '"Who wants to see my bees?" was the wrong question.', haunted: 'You cannot sting a ghost. The bees are upset.', driving: 'There is a bee in the car. There are nine thousand.' }],
  ['Extra Arms', '🦾', [3, 3, 3], 'Many hands make light work. All yours.',
    { flatpack: 'Six hands, one screwdriver, no tears.', octopus: 'At last, a fair fight.', checkout: 'Scan, pack, pay, wave.' },
    { airport: '"Raise your arms, please. ALL your arms."', job: 'Nobody believes that it is a thick cardigan.', driving: 'You signalled left, right and something rude.' }],
  ['Water Breathing', '🐠', [3, 1, 3], 'Very useful, when it is wet.',
    { flood: 'You did the rescue and a bit of shopping.', octopus: 'You went down and talked it over at his place.', party: 'Apple bobbing champion, eleven years running.' },
    { volcano: 'Wrong kind of liquid.', moon: 'No water up there. No air either, it turns out.', zombies: 'The sea is safe. The zombies are not in the sea.' }],
].map(([name, icon, [style, evil, brains], tagline, helps, hinders]) => ({
  id: name.toLowerCase().replace(/[^a-z]+/g, '-'), name, icon, style, evil, brains, tagline, helps, hinders,
}));

const situation = (id) => SITUATIONS.find((s) => s.id === id);

// The end of each scale that a situation wants: [{ stat, sign, icon, label, text }].
export const wants = (sit) => SCALES.map((sc, i) => {
  const high = sc.high.code === sit.wants[i];
  return { stat: sc.stat, sign: high ? 1 : -1, ...(high ? sc.high : sc.low) };
});

// One battle by the written rules. Heroes are lists of powers.
// -> { a, b, winner: 'a' | 'b' | null (a draw: argue and vote) }
export function battle(sit, heroA, heroB) {
  const listed = (hero) => hero.reduce((n, p) => n + (p.helps[sit.id] ? 1 : 0) - (p.hinders[sit.id] ? 1 : 0), 0);
  let a = listed(heroA);
  let b = listed(heroB);
  for (const w of wants(sit)) {
    const total = (hero) => w.sign * hero.reduce((n, p) => n + p[w.stat], 0);
    if (total(heroA) > total(heroB)) a++;
    if (total(heroB) > total(heroA)) b++;
  }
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
  p.counters = [
    { id: 'score', name: 'Wins', start: 0 },
    // Each hero's three totals, kept up to date by the table.
    ...SCALES.map((sc) => ({ id: sc.stat, name: sc.name, start: 0, expr: `zoneSum("hero", "${sc.stat}")` })),
  ];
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
    overview: 'Would you rather fly or be invisible? Build a hero from three powers and find out. Every power is brilliant in some situations and a disaster in others.\n\nEvery power has three measures from 1 to 7. Neither end is better; it depends what you are facing.\n- Style: 1 is sensible, 7 is showy.\n- Evil: 1 serves others, 7 serves itself.\n- Brains: 1 is all brawn, 7 is all brains.',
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
      + '- The three measures: the card says which end of each scale it wants. The hero with the better total for that scale gets +1. If level, nobody does. (The table adds up each hero\'s Style, Evil and Brains for you.)\n'
      + '4. The higher score wins the battle: +1 Win.\n'
      + '5. Move the situation to the used pile and turn over the next one, so that the next player can start worrying. (Not after the last battle.) End your turn.\n\n'
      + 'A DRAW? ARGUE!\n'
      + 'Each of the two players has 30 seconds to say how their hero would deal with it. The other players then vote, and the winner gets +1 Win. If the vote is tied, the hero with more total Style wins; if that is level too, both get +1 Win.\n'
      + 'With 2 players nobody can vote: nobody wins yet, and the next battle is worth 1 more Win. If the last battle is a draw, both players get its Wins.\n\n'
      + 'PLAYING ALONE\n'
      + 'Your rival is the Understudy, a new hero for each battle. Whenever you turn over a situation, also turn over 3 powers from the Powers pile into the Understudy zone. Put them in the used pile after the battle. In a draw, make your case out loud. If a stranger on a bus would believe you, take the win.',
    endGame: 'With 3 or 4 players, the game ends after everyone has had 2 battle turns (so every hero fights 4 times). With 2 players, after 3 battle turns each. Alone, after 5 battles.',
    scoring: 'The most Wins is the greatest hero. Ties are shared, with bad grace. Alone: 5 wins is a legend, 3 or 4 is a hero, 1 or 2 is a sidekick, 0 is a cautionary tale.',
    aiHints: 'Pick powers that do not share a weakness. Three measures are worth up to 3 points, so a hero with extreme totals (high or low) is strong in the right situation and weak in the wrong one. '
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
      stats: { style: w.style, evil: w.evil, brains: w.brains }, tags: ['power', 'pros-cons'],
    })),
    ...SITUATIONS.map((s) => ({
      ...blankCard(p), id: `k_s_${s.id}`, name: s.name, icon: s.icon, startZone: 'situations',
      color: s.kind === 'heroic' ? '#f6b7a6' : '#b9dcf2', description: s.text,
      rules: wants(s).map((w) => `${w.icon} ${w.label[0]}${w.label.slice(1).toLowerCase()} (${w.text})`).join('\n'), tags: ['situation', s.kind],
    })),
  ];
  return p;
}
