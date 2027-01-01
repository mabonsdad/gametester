// "Super, Probably": build a super hero from three powers, then argue about
// who handles a random situation better. This file holds the game's data (the
// characters, the powers and the situations they share) and builds the sample project.
// The full list and the balance notes are in docs/HEROES.md.
import { NEEDS } from './duel.js';
import { blankCard, blankProject } from './model.js';

// id, name, icon, kind, the one thing it needs (five situations need each; see NEEDS in duel.js), what happens
export const SITUATIONS = [
  ['volcano', 'Volcano', '🌋', 'heroic', 'physical', 'It is erupting. The village below is still arguing about whether to bring coats.'],
  ['flood', 'Flood', '🌊', 'heroic', 'good', 'The river is in the high street, and then in the shops, browsing.'],
  ['dinosaurs', 'Alien dinosaurs', '🦖', 'heroic', 'physical', 'They have big teeth, small arms and a spaceship. Nobody knows how they steer it.'],
  ['rogue', 'A slightly evil hero', '🦹', 'heroic', 'evil', 'An old colleague has "gone a bit evil" and bought a cape with a collar.'],
  ['bank', 'Bank robbery', '🏦', 'heroic', 'evil', 'Six robbers, one vault, and a queue of customers who were here first.'],
  ['train', 'Runaway train', '🚂', 'heroic', 'physical', 'No brakes, no driver, and still somehow eleven minutes late.'],
  ['asteroid', 'Asteroid', '☄️', 'heroic', 'showy', 'The size of Wales and heading for Wales.'],
  ['zombies', 'Zombie outbreak', '🧟', 'heroic', 'clever', 'Slow, hungry and very bad at doors.'],
  ['robot', 'Giant robot', '🤖', 'heroic', 'clever', 'It was built to help. It has read the terms and conditions and changed its mind.'],
  ['bomb', 'Ticking bomb', '💣', 'heroic', 'clever', 'A red wire, a blue wire, and a third wire that nobody mentioned.'],
  ['octopus', 'Giant octopus', '🐙', 'heroic', 'physical', 'It is in the harbour. It is wearing the ferry.'],
  ['haunted', 'Haunted house', '🏚️', 'heroic', 'showy', 'The family wants the ghost out. The ghost wants the family out. Somebody must talk to somebody.'],
  ['mayor', 'Kidnapped mayor', '🎩', 'heroic', 'evil', 'The ransom note has spelling mistakes. The town is asking how much to keep the mayor there.'],
  ['talks', 'Peace talks', '🤝', 'heroic', 'clever', 'Two countries, one table, and a war about to start over the biscuits.'],
  ['moon', 'Somebody stole the moon', '🌙', 'heroic', 'showy', 'It was there last night. The tide has asked what it should do now.'],
  ['date', 'First date', '💘', 'mundane', 'showy', 'Nice restaurant. Nice person. Do not mention the lair.'],
  ['cat', 'Cat up a tree', '🐈', 'mundane', 'good', 'The cat can get down. The cat wants to see what you will do.'],
  ['oldlady', 'Old lady crossing the road', '👵', 'mundane', 'good', 'Four lanes of traffic, two bags of shopping, one strong opinion about you.'],
  ['job', 'Everyday job', '💼', 'mundane', 'sensible', 'Keep your secret identity safe from nine to five. There is a meeting about meetings.'],
  ['flatpack', 'Flat-pack wardrobe', '🪛', 'mundane', 'clever', 'Forty-one screws, one tiny key and a picture of a smiling man who is lying.'],
  ['party', "Children's birthday party", '🎂', 'mundane', 'showy', 'Thirty six-year-olds have had cake. The entertainer has cancelled.'],
  ['inlaws', 'Dinner with the in-laws', '🍗', 'mundane', 'good', 'They have questions about your career. Pass the potatoes.'],
  ['parking', 'The last parking space', '🅿️', 'mundane', 'evil', 'You saw it first. So did they.'],
  ['games', 'Family board game night', '🎲', 'mundane', 'evil', 'It is only a game. Aunt Carol has brought her own dice.'],
  ['driving', 'Driving test', '🚗', 'mundane', 'sensible', 'Mirror, signal, do not use your powers, manoeuvre.'],
  ['wedding', "Best friend's wedding", '💒', 'mundane', 'good', 'You have the rings, a speech and one job.'],
  ['checkout', 'Self-service checkout', '🛒', 'mundane', 'sensible', 'Unexpected item in the bagging area. The queue is watching.'],
  ['sports', 'School sports day', '🏅', 'mundane', 'physical', 'The parents’ race. It is just for fun. Nobody has ever believed that.'],
  ['airport', 'Airport security', '🛂', 'mundane', 'sensible', 'Shoes off, belt off, cape in the tray.'],
  ['baby', 'Baby that will not sleep', '👶', 'mundane', 'sensible', 'It is 3 a.m. It has been 3 a.m. for hours.'],
].map(([id, name, icon, kind, need, text]) => ({ id, name, icon, kind, need, text }));

// name, icon, [morality, style, aptitude] from -3 (evil, sensible, physical) to 3
// (good, showy, clever), tagline, helps { situation: why }, hinders { situation: why }.
export const POWERS = [
  ['Laser Eyes', '👁️', [-2, 2, -3], 'If looks could kill. They can.',
    { dinosaurs: 'Extinct again, medium rare.', robot: 'You drew a neat dotted line, then cut along it.', date: 'The closest shave of your life.' },
    { baby: 'Nearly asleep. Then you opened one eye.', cat: 'The cat is fine. The tree is on fire.', airport: '"Please put all sharp objects in the tray." Your eyes will not come out.' }],
  ['Flight', '🕊️', [3, 3, 0], 'The one everybody picks.',
    { cat: 'Eye to eye with the cat in seconds.', moon: 'Somebody has to go up there and look.', asteroid: 'You can actually get to it.' },
    { volcano: 'Ash cloud. All flights are cancelled.', airport: 'You are a passenger, a pilot and a plane. That is three forms.', driving: 'You may not go OVER the roundabout.' }],
  ['Invisibility', '🫥', [-2, -1, 1], 'The other one everybody picks. We have questions.',
    { bank: 'The robbers are being tripped up by nobody.', games: 'You have seen everyone’s cards.', mayor: 'You walked in. You walked out. So did the mayor.' },
    { oldlady: 'The drivers cannot see you either.', date: 'They think they have been stood up.', wedding: 'There is a gap in every photo.' }],
  ['Super Strength', '💪', [2, 0, -3], 'Opens every jar. Breaks every jar.',
    { train: 'Stand on track. Hold out hand.', parking: 'Pick the car up and post it in sideways.', octopus: 'Arm wrestling. Best of eight.' },
    { flatpack: 'You snapped the tiny key. And the floor.', oldlady: 'You helped her across the road and into the next county.', baby: 'You patted its back. The burp broke a window.' }],
  ['Super Speed', '👟', [2, 3, -3], 'Already finished reading this.',
    { flood: 'The whole town evacuated, one piggyback at a time.', job: 'A week’s work done by 9.04.', sports: 'You won, then put the cones away.' },
    { oldlady: 'She does not do 700 miles an hour.', date: 'You finished pudding before they sat down.', driving: 'Eighty offences in nine seconds.' }],
  ['Mind Reading', '🧠', [-1, -1, 3], 'You did NOT want to know that.',
    { rogue: 'You know the plan, and the plan B.', games: 'Every bluff is adorable.', date: 'You know just what they want to hear.' },
    { party: 'Thirty small minds, all thinking about cake.', inlaws: 'Now you know what they REALLY think.', baby: 'It is thinking one long scream.' }],
  ['Stretchy Limbs', '🍝', [3, -2, -2], 'Useful, but nobody wants the poster.',
    { cat: 'No ladder. No dignity either, but no ladder.', parking: 'One leg holds the space from three streets away.', baby: 'You can rock the cot from your own bed.' },
    { train: 'You are now wound round all eight wheels.', dinosaurs: 'Spaghetti that screams. They love it.', octopus: 'Twelve limbs. One knot.' }],
  ['Shape-Shifting', '🎭', [-3, 2, 1], 'Be anybody. Except, apparently, yourself.',
    { rogue: 'Turn into their mum. Look disappointed.', party: 'You are the pony. You are ALL the ponies.', mayor: 'Now there are two mayors. They let the annoying one go.' },
    { inlaws: 'You came as their daughter. She is also here.', bank: 'You disguised yourself as a robber. You were arrested.', airport: 'You do not match your passport. Nor does anyone.' }],
  ['Time Freeze', '⏱️', [-1, 3, 3], 'Two minutes’ peace, whenever you like.',
    { asteroid: 'It can wait there until somebody has an idea.', driving: 'Every junction is a chance to stop and think.', bomb: 'One second left, for as long as you like.' },
    { flood: 'You unpaused it. It is still a flood.', party: 'You panicked and froze it. Now it will never be 4 o’clock.', games: 'Everyone noticed your sudden fourteen hotels.' }],
  ['Teleporting', '🌀', [2, 3, 1], 'It’s not the journey, it’s the arrival.',
    { inlaws: 'You left between the soup and the questions.', oldlady: 'Pop. Other side. She hardly spilled her tea.', airport: 'You are already on the beach.' },
    { parking: 'You arrived at once. The car is still at home.', driving: 'You cannot pass if the examiner cannot find you.', asteroid: 'You got there first. You forgot the space suit.' }],
  ['Talking to Animals', '🐾', [3, -2, 1], 'They never stop. Not even at night.',
    { cat: 'You negotiated. It cost a whole salmon.', dinosaurs: 'They only wanted directions.', octopus: 'He is upset about the plastic bags. Fair enough.' },
    { date: 'The lobster in the tank is begging you by name.', oldlady: 'Her little dog has gossip. The lights have changed twice.', parking: 'You upset a seagull once. It knows your car.' }],
  ['Weather Control', '⛈️', [-2, 3, -1], 'Finally, someone to blame.',
    { volcano: 'One monsoon, delivered.', party: 'Sunshine for the bouncy castle, on request.', sports: 'Your lane has a tailwind. Theirs has hail.' },
    { rogue: 'You hit them with lightning. They run on lightning.', train: 'Wind. Then leaves on the line. Your leaves.', wedding: 'You got nervous. It is snowing on the bride.' }],
  ['Ice Breath', '❄️', [1, 2, -3], 'Minty, but dangerous.',
    { volcano: 'The world’s largest hot rock is now just a rock.', flood: 'Congratulations on the new ice rink.', zombies: 'Frozen, stacked and labelled.' },
    { oldlady: 'You have iced the road. She has a hip.', date: 'The first kiss needed a hairdryer.', train: 'Frozen rails: exactly as fast, less steering.' }],
  ['Magnetism', '🧲', [-3, 2, -2], 'Attractive to some.',
    { train: 'It is a big metal thing. You are good at those.', flatpack: 'All forty-one screws, to your hand, at once.', robot: 'It is made of metal. That was its first mistake.' },
    { party: 'Nine children wear braces. You are now wearing nine children.', inlaws: 'The cutlery came to you. So did Grandad’s new knee.', asteroid: 'It is made of iron. It has sped up.' }],
  ['Instant Healing', '🩹', [3, -2, -2], 'Ouch. Never mind. Ouch. Never mind.',
    { rogue: 'They will get tired before you do.', dinosaurs: 'Eaten twice, home for tea.', zombies: 'Bitten nine times. Mildly annoyed.' },
    { job: 'You can never, ever call in sick.', bank: 'The robbers have found the perfect human shield.', asteroid: 'You will survive. Just you. Awkward.' }],
  ['Giant Growth', '🦶', [-1, 3, -3], 'Trousers sold separately. Many, many trousers.',
    { asteroid: 'Catch it. Throw it back.', flood: 'Sit down. You are the dam.', robot: 'Finally, somebody your own size.' },
    { mayor: 'You lifted the roof off to look. The mayor was holding on to it.', parking: 'You are now taking up nine spaces.', haunted: 'You are wearing the porch as a hat.' }],
  ['Shrinking', '🐜', [1, -2, 2], 'Small problems, solved from the inside.',
    { flatpack: 'You climbed in and saw where peg C goes.', inlaws: 'You ate in peace behind the gravy boat.', bomb: 'You walked in and switched it off by hand.' },
    { cat: 'You are now the size of a mouse. The cat came down.', games: 'You have been moved to Go and may not leave.', sports: 'Egg and spoon race. The egg won.' }],
  ['Self-Cloning', '👯', [-2, -1, 2], 'You’ll never be lonely. You’ll never agree, either.',
    { job: 'One goes to work. The rest are at the beach.', flood: 'A sandbag chain, and every link is you.', games: 'You win every vote about the rules.' },
    { date: 'They prefer the third one.', airport: 'Six of you. One passport.', rogue: 'One of your clones is on their side. Which?' }],
  ['Ghosting', '👻', [-3, 2, -1], 'You walk through walls. You never text back.',
    { bank: 'The vault is a suggestion.', dinosaurs: 'The jaws closed on nothing at all.', haunted: 'The ghost thinks you are the new lodger.' },
    { flatpack: 'Your hands passed through the shelf. Again.', party: 'Musical chairs: you fell through all of them.', wedding: 'You handed the rings to the groom. Through the groom.' }],
  ['Sonic Scream', '📢', [-2, 2, -3], 'Karaoke has banned you.',
    { parking: 'Every car alarm went off. Every driver left.', train: 'The best emergency whistle there is.', haunted: 'You screamed first. It moved out.' },
    { volcano: 'You woke the one next door.', cat: 'The cat is now up a taller tree.', baby: 'It was asleep. Then you sneezed.' }],
  ['Mind Control', '😵‍💫', [-3, 0, 1], 'You want to pick this card.',
    { bank: 'The robbers have opened a savings account.', parking: 'They gave you the space, and their car.', talks: 'Everybody agrees with you. Everybody must.' },
    { cat: 'It is a cat. It is controlling you.', robot: 'No mind to control. That was the whole plan.', inlaws: 'You told them to love you. They have moved in.' }],
  ['Sticky Hands', '🖐️', [1, -3, -2], 'Climbs walls. Cannot put down a crisp packet.',
    { cat: 'Straight up the trunk, no rope.', octopus: 'It has suckers. Now so do you.', sports: 'Nobody has ever held a baton so well.' },
    { flatpack: 'You are now part of the wardrobe.', games: 'You must play a card. The card disagrees.', checkout: 'Unexpected hand in the bagging area.' }],
  ['Super Smell', '👃', [3, -3, 0], 'A gift. A terrible, terrible gift.',
    { volcano: 'You smelled it coming on Tuesday.', inlaws: 'You saved the chicken with a minute to spare.', mayor: 'You followed the trail of gravy and fear.' },
    { party: 'Thirty children. At least one accident.', job: 'Somebody microwaved fish. In 2019.', baby: 'You knew about the nappy before the baby did.' }],
  ['Pigeon Army', '🐦', [-2, -2, -2], 'Ten million soldiers. Zero plans.',
    { oldlady: 'She has bread. They would die for her. Traffic stops.', parking: 'The other car can no longer be seen under it all.', asteroid: 'Ten million pigeons, one good shove.' },
    { cat: 'You brought the cat a buffet.', dinosaurs: 'You brought the dinosaurs a buffet.', wedding: 'They had ordered twelve white doves.' }],
  ['Fire Hands', '🔥', [-1, 2, -3], 'Do not clap.',
    { zombies: 'Toasted on both sides.', octopus: 'Calamari for the whole town.', party: 'Perfect marshmallows for thirty.' },
    { flatpack: 'It was a wardrobe. Now it is a warm evening.', train: 'It is now a runaway train that is on fire.', bomb: 'Step away from the bomb. Please.' }],
  ['X-Ray Vision', '🩻', [0, -1, 2], 'Nobody gives you presents any more.',
    { bomb: 'It is the green wire. You can SEE it is the green wire.', airport: 'You told them what is in every bag. They gave you a job.', games: 'Cards only have one side, as far as you know.' },
    { octopus: 'Three hearts, nine brains and a bicycle. You feel unwell.', wedding: 'You will never unsee Uncle Roy.', party: 'You said what was in every present. Loudly.' }],
  ['Telekinesis', '🥄', [-2, 2, 3], 'You have not got up to fetch anything since 2011.',
    { flatpack: 'It built itself while you had tea.', moon: 'You pulled it back. Mind the tide.', checkout: 'Scanned, packed and paid. No hands.' },
    { haunted: 'Things are floating about. Everyone is looking at you.', inlaws: 'You passed the potatoes. Nobody had touched the potatoes.', sports: 'The ball went in nine times. You were on the bench.' }],
  ['Seeing the Future', '🔮', [1, 1, 3], 'You knew it would say that.',
    { asteroid: 'You booked that day off.', wedding: 'You know which joke will fail.', driving: 'You braked for a cyclist who has not left home yet.' },
    { date: 'You know how it ends. It ends on a Thursday.', talks: '"You will all be at war by June" did not help.', games: 'Nobody will play with you. You knew that.' }],
  ['Expensive Gadgets', '🧰', [-2, 2, 2], 'Your real super power is money.',
    { robot: 'You bought the company that makes it.', moon: 'You made the thief an offer.', bank: 'It is your bank.' },
    { job: 'The staff car park was not built for your tank.', checkout: 'It does not take gold bars.', cat: 'Drone, net, grappling hook. The cat has a lawyer.' }],
  ['Force Field', '🫧', [3, -2, -1], 'Personal space, enforced.',
    { driving: 'You cannot hit anything. You can only bounce.', bomb: 'You put it in a bubble. It went "pop".', oldlady: 'The cars bounce off. She waves.' },
    { parking: 'You fit. The bubble does not.', inlaws: 'Grandma’s hug bounced off. She will mention it for years.', sports: 'Nobody can pass you the baton.' }],
  ['Irresistible Charm', '😘', [-2, 3, 1], 'You could read out this card and they would clap.',
    { date: 'It is going well. It always goes well.', talks: 'They have named the peace after you.', inlaws: 'They would like to swap you for their own child.' },
    { zombies: 'Now they want you for your brains AND your looks.', robot: 'It has no feelings. You have checked twice.', job: 'Nobody is working. They are all just looking.' }],
  ['Plant Control', '🌿', [3, 0, 2], 'Speaks fluent hedge.',
    { cat: 'The tree put the cat down.', flood: 'A forest in the high street, drinking.', wedding: 'The flowers learned a dance.' },
    { flatpack: 'The planks remembered that they were trees.', rogue: 'They have brought a strimmer.', moon: 'Nothing grows in space. You checked. Slowly.' }],
  ['Super Digging', '🕳️', [1, -2, -3], 'Part hero, part mole.',
    { volcano: 'You gave the lava somewhere else to go.', mayor: 'You came up through the cell floor.', dinosaurs: 'One big hole. One big surprise.' },
    { parking: 'There is no longer a space. There is a pit.', sports: 'Long jump: you landed in Australia.', airport: 'They asked how you got in. You pointed at the floor.' }],
  ['Superhuman Baking', '🧁', [3, -1, 1], 'Armed with buns.',
    { party: 'A cake shaped like whatever they shout.', talks: 'Nobody starts a war with a scone in their mouth.', inlaws: 'They asked for the recipe. You have won.' },
    { zombies: 'They do not want cake. You did ask.', robot: 'You offered it a bun. It deleted the bun.', bank: 'You baked the robbers a cake. It had a file in it.' }],
  ['Vampire Powers', '🧛', [-3, 2, 0], 'Dramatic, pale, terrible at brunch.',
    { haunted: 'You know the owner. He is a cousin.', zombies: 'The dead do not bite the dead. It is rude.', baby: 'You are up all night anyway.' },
    { job: 'Nine to five is mostly daylight.', inlaws: 'It is garlic chicken.', sports: 'Sports DAY.' }],
  ['Losing Your Temper', '😡', [-2, 1, -3], 'You will like it when they are angry. They will not.',
    { robot: 'It is breakable, and you are very cross.', bank: 'They tried to push in front of you.', sports: 'You won the tug-of-war against a tree.' },
    { talks: 'The table is in two halves. So is the treaty.', games: 'The board has been flipped. So has the house.', driving: 'Somebody beeped.' }],
  ['Very Boring Voice', '🥱', [1, -3, 0], 'Sends anyone to sleep. Anyway, as we were say',
    { baby: 'Two words in. Gone.', dinosaurs: 'You explained mortgages. They curled up.', bank: 'The robbers are having a lovely nap.' },
    { wedding: 'Your speech was so moving that nobody moved.', driving: 'The examiner is snoring. So are you.', mayor: 'You rang to negotiate. The mayor fell asleep as well.' }],
  ['Ridiculous Luck', '🍀', [2, 2, -3], 'No plan, no skill, no problem.',
    { bomb: 'You cut a wire. Any wire.', games: 'Six. Six. Six. Six. Sorry. Six.', asteroid: 'It sneezed and missed.' },
    { checkout: 'You are the millionth customer. The confetti will not stop.', haunted: 'You found a lucky coin. It was HIS lucky coin.', moon: 'You found a moon! It is somebody else’s moon.' }],
  ['Machine Whisperer', '📟', [1, -2, 3], 'Has never needed the manual.',
    { robot: 'Nobody had ever asked how its day was.', checkout: 'You and the till go way back.', train: 'You had a quiet word. It has decided to stop.' },
    { mayor: 'The only gang in town with no gadgets at all.', job: 'You work for the printer now.', baby: 'The baby monitor will not stop gossiping.' }],
  ['Dramatic Sparkles', '🎇', [2, 3, -2], 'All style. There is no substance. We checked.',
    { party: 'The best day of thirty small lives.', wedding: 'The first dance got a standing ovation from the cake.', haunted: 'It is hard to be scary while covered in glitter.' },
    { bank: 'The robbers got away, looking fabulous.', flood: 'It is now a glitter flood. It will never be clean.', bomb: 'It is still a bomb. It looks amazing.' }],
  ['Perfect Hair', '💇', [0, 3, -3], 'That is it. That is the whole power.',
    { date: 'They have forgotten their own name.', sports: 'You came ninth, in slow motion. Everyone cheered.', airport: 'The only good passport photo in history.' },
    { octopus: 'Sea water. In the HAIR. You have gone home.', volcano: 'Ash. In the HAIR.', driving: 'You used the mirror. Not for driving.' }],
  ['Endless Custard', '🍮', [2, -2, -3], 'It comes out of your sleeves. Do not ask.',
    { train: 'It hit nine tonnes of custard and stopped.', robot: 'There is custard in its circuits. It is warm and sad.', zombies: 'They are up to their knees, and quite like it.' },
    { flatpack: 'Peg C is in there somewhere.', flood: 'You have added a second flood.', wedding: 'The dress was white. Now it is vanilla.' }],
  ['Raising the Dead', '💀', [-3, 1, 1], 'Great for reunions.',
    { zombies: 'They are on your side. They always were.', haunted: 'You introduced the ghost to his mum. He is behaving.', talks: 'You invited everyone who died in the last war. Point made.' },
    { dinosaurs: 'You have now raised the other dinosaurs as well.', oldlady: 'Her late husband would like a word. In the road.', party: 'You brought the hamster back. It is not the same hamster.' }],
  ['Grand Illusions', '🪄', [-1, 3, 2], 'None of this is real. Including the wallet.',
    { moon: 'You put up a pretend one. Nobody has noticed.', rogue: 'They have been punching a cardboard you for an hour.', octopus: 'It is hugging a boat that is not there.' },
    { flatpack: 'It looks perfect. Do not put anything in it.', cat: 'The cat was not fooled. The cat is never fooled.', flood: 'You made the water look like carpet. That was worse.' }],
  ['Truth Ray', '🔦', [0, 0, 3], 'Honestly? You have looked better.',
    { mayor: 'The first guard told you where, why, and about his mum.', job: 'The meeting ended in one honest minute.', checkout: 'Those are not "loose carrots", Sandra. Next!' },
    { talks: 'Everybody has now said what they really think.', rogue: 'You asked if they were evil. They said yes. Now what?', wedding: '"Does anyone object?" Eleven people did.' }],
  ['Endless Patience', '🧘', [2, -2, 2], 'We will wait.',
    { oldlady: 'She told you her life story. You asked for part two.', baby: '3 a.m. 4 a.m. 5 a.m. Om.', driving: 'You let everybody go first. Everybody.' },
    { train: 'You are sure that it will stop in its own time.', bomb: 'You said there was no rush. There was a rush.', parking: '"After you." "No, after you."' }],
  ['Gravity Switch', '🪐', [1, 3, 2], 'What goes up is now your fault.',
    { train: 'It floated off the rails, quite gently.', moon: 'You let go of everything else until it came back.', sports: 'High jump: still going.' },
    { oldlady: 'She is across the road. And up.', party: 'The cake is on the ceiling. So are the children.', checkout: 'The bagging area is empty. The bags are on the roof.' }],
  ['Commanding Bees', '🐝', [-2, -1, -2], 'They would like to speak to the manager.',
    { bank: 'Hands up. Then hands everywhere.', parking: 'The other driver left the car, the keys and a shoe.', mayor: 'The guards ran. So did the mayor. Job done.' },
    { party: '"Who wants to see my bees?" was the wrong question.', haunted: 'You cannot sting a ghost. The bees are upset.', driving: 'There is a bee in the car. There are nine thousand.' }],
  ['Extra Arms', '🦾', [2, -2, -3], 'Many hands make light work. All yours.',
    { flatpack: 'Six hands, one screwdriver, no tears.', octopus: 'At last, a fair fight.', checkout: 'Scan, pack, pay, wave.' },
    { airport: '"Raise your arms, please. ALL your arms."', job: 'Nobody believes that it is a thick cardigan.', driving: 'You signalled left, right and something rude.' }],
  ['Water Breathing', '🐠', [3, -1, -1], 'Very useful, when it is wet.',
    { flood: 'You did the rescue and a bit of shopping.', octopus: 'You went down and talked it over at his place.', party: 'Apple bobbing champion, eleven years running.' },
    { volcano: 'Wrong kind of liquid.', moon: 'No water up there. No air either, it turns out.', zombies: 'The sea is safe. The zombies are not in the sea.' }],
].map(([name, icon, [morality, style, aptitude], tagline, helps, hinders]) => ({
  id: name.toLowerCase().replace(/[^a-z]+/g, '-'), name, icon, morality, style, aptitude, tagline, helps, hinders,
}));

const situation = (id) => SITUATIONS.find((s) => s.id === id);

// Who the hero is: name, icon, what they are good for, tagline. Two for each need.
export const CHARACTERS = [
  ['Heart of Gold', '💛', 'good', 'Returns other people’s shopping trolleys.'],
  ['Honest Face', '🙂', 'good', 'Strangers hand you their babies.'],
  ['Evil Laugh', '🤣', 'evil', 'Practised in the shower. The neighbours moved.'],
  ['Dark Past', '🖤', 'evil', 'Nobody asks about 2009.'],
  ['Enormous Cape', '🦸', 'showy', 'It has its own dressing room.'],
  ['Dazzling Teeth', '😁', 'showy', 'Visible from space. Space has complained.'],
  ['Sensible Shoes', '👞', 'sensible', 'Saves the world. No blisters.'],
  ['Packed Lunch', '🥪', 'sensible', 'You brought a coat, too.'],
  ['Big Muscles', '💪', 'physical', 'Your shirts are all former shirts.'],
  ['Neck Like a Tree', '🌳', 'physical', 'To look left, you walk round in a circle.'],
  ['Big Brain', '🧠', 'clever', 'Your hats are made to order.'],
  ['Huge Glasses', '🤓', 'clever', 'You do not need them. They help.'],
].map(([name, icon, need, tagline]) => ({ id: name.toLowerCase().replace(/\W+/g, '-'), name, icon, need, tagline }));

// The words on the cards. The judging reads them too (see duel.js).
export function powerCard(w) {
  const lines = (mark, list) => Object.entries(list).map(([id, why]) => `${mark} ${situation(id).icon} ${situation(id).name}: ${why}`).join('\n');
  return {
    id: `k_${w.id}`, name: w.name, icon: w.icon, startZone: 'powers', color: '#fff3c9', description: w.tagline,
    rules: `HELPS\n${lines('+', w.helps)}\nHINDERS\n${lines('-', w.hinders)}`,
    stats: { morality: w.morality, style: w.style, aptitude: w.aptitude }, tags: ['power', 'pros-cons'],
  };
}
export const situationCard = (s) => ({
  id: `k_s_${s.id}`, name: s.name, icon: s.icon, startZone: 'situations', color: s.kind === 'heroic' ? '#f6b7a6' : '#b9dcf2', description: s.text,
  rules: `Needs ${NEEDS[s.need].name.toUpperCase()} ${NEEDS[s.need].icon}`, tags: ['situation', s.kind],
});

export const characterCard = (c) => ({
  id: `k_c_${c.id}`, name: c.name, icon: c.icon, startZone: 'characters', color: '#e3d3f5', description: c.tagline,
  rules: `+1 when a situation needs ${NEEDS[c.need].name.toUpperCase()} ${NEEDS[c.need].icon}`, tags: ['character'],
});

export function heroesProject() {
  const p = blankProject('Super, Probably (sample)');
  p.description = 'Build a super hero, then argue about who would cope best with a volcano, a first date or a cat up a tree.';
  p.players = { min: 2, max: 6, default: 4 };
  p.cardBack = { color: '#b3261e', image: null, label: 'SUPER, PROBABLY' };
  p.zones = [
    { id: 'powers', name: 'Powers', scope: 'shared', layout: 'stack', faceUp: false, visibility: 'public' },
    { id: 'situations', name: 'Situations', scope: 'shared', layout: 'stack', faceUp: false, visibility: 'public' },
    { id: 'arena', name: 'The situations', scope: 'shared', layout: 'spread', faceUp: true, visibility: 'public' },
    { id: 'characters', name: 'Characters', scope: 'shared', layout: 'stack', faceUp: false, visibility: 'public' },
    { id: 'used', name: 'Used cards', scope: 'shared', layout: 'stack', faceUp: true, visibility: 'public' },
    { id: 'hand', name: 'Hand', scope: 'player', layout: 'hand', faceUp: true, visibility: 'owner', builtin: true },
    { id: 'character', name: 'Character', scope: 'player', layout: 'spread', faceUp: true, visibility: 'public' },
    { id: 'hero', name: 'Hero', scope: 'player', layout: 'spread', faceUp: true, visibility: 'public' },
  ];
  p.counters = [{ id: 'score', name: 'Points', start: 0 }];
  p.setup = [
    { op: 'shuffle', zone: 'powers' },
    { op: 'shuffle', zone: 'situations' },
    { op: 'shuffle', zone: 'characters' },
    { op: 'deal', from: 'characters', to: 'hand', count: 2 },
    { op: 'deal', from: 'powers', to: 'hand', count: 5 },
  ];
  p.turn = {
    phases: [
      { name: 'Build', description: 'First turn: choose a character, 3 of your 5 powers and a name.' },
      { name: 'Plan', description: 'Every battle: decide in secret which power meets which situation.' },
    ],
    drawAtStart: { count: 0, from: 'powers' },
    firstPlayer: 'seat1',
    direction: 'clockwise',
  };
  p.rules = {
    ...p.rules,
    overview: 'Would you rather fly or be invisible? Build a hero and find out. Every power is brilliant in some situations and a disaster in others.\n\nEvery power sits on three scales, from 3 at one end, through 0, to 3 at the other. Neither end is better; it depends what you are facing.\n- Morality: 😈 Evil to 😇 Good\n- Style: 🥾 Sensible to ✨ Showy\n- Aptitude: 💪 Physical to 🧠 Clever',
    setup: 'Shuffle the Characters, the Powers and the Situations separately. Deal each player 2 characters and 5 powers. Choose 1 character and 3 powers to be your hero, face up. Give your hero a name and introduce them. Keep the other 2 powers in your hand.',
    objective: 'Finish top of the Superhero Rankings.',
    turnRules:
      'A BATTLE\n'
      + '1. Turn over 3 situations. Look at everyone\'s heroes. Talk, boast and bluff as much as you like.\n'
      + '2. Once per game, you may swap one power in your hero with one in your hand.\n'
      + '3. In secret, everyone decides which of their three powers meets which situation. Use each power once. (With real cards, put them face down in order.)\n'
      + '4. Reveal the first situation. Everyone scores their power. Then the second, then the third.\n\n'
      + 'YOUR SCORE\n'
      + '- Each situation needs one thing, such as GOOD or PHYSICAL. Find that scale on your power. If your power is at that end, score its number. If it is at the other end, lose it.\n'
      + '- Is the situation next to 👍 on your power? Add 2. Next to 👎? Take away 2.\n'
      + '- Does the situation need what your character is good for? Add 1.\n'
      + 'Read the cards carefully: it is easy to miss a 👍 or a 👎 until it is too late.\n\n'
      + 'POINTS\n'
      + 'The best score in each situation wins 1 point. After the three situations, whoever won the most gets 1 bonus point. If several players are level on the most, they all get the bonus.\n\n'
      + 'A TIE FOR BEST? ARGUE!\n'
      + 'The tied players each have 30 seconds to say why their hero did better. The other players vote.\n\n'
      + 'NOBODY TO VOTE? A SECRET SITUATION\n'
      + 'If everyone tied, or the vote is tied, turn over one more situation that nobody has seen. The tied heroes face it with all three powers at once: add up everything. The best score wins. Still tied? Turn over another.',
    endGame: 'The game ends after 3 battles (9 situations).',
    scoring: 'The most points tops the Superhero Rankings. Ties are shared, with bad grace.',
    aiHints: 'You cannot win everything: decide which situations to fight for and which power to throw away. Look at what every rival could send. If somebody is sure to win a situation, send your worst power there. Winning two situations in a battle usually wins the bonus too. Build a hero whose powers are good at different things.',
  };
  p.automation.style = 'duel';
  p.automation.enforce = 'strict';
  p.cards = [...POWERS.map(powerCard), ...SITUATIONS.map(situationCard), ...CHARACTERS.map(characterCard)].map((c) => ({ ...blankCard(p), ...c }));
  return p;
}
