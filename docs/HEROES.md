# Super, Probably

A card game for 2-6 players (or one and some quick bots) that settles the big
questions: which super hero would win, and would you rather fly or be invisible?
(Working title.)

Everything lives in `static/js/heroes.js`: 12 characters, 50 powers, 30
situations and the sample project (New project → "Super, Probably"). The full
rules are in the project.

## The three scales

| Scale | 3 to 1 | 0 | 1 to 3 |
|---|---|---|---|
| **Morality** | 😈 Evil | neither | 😇 Good |
| **Style** | 🥾 Sensible | neither | ✨ Showy |
| **Aptitude** | 💪 Physical | neither | 🧠 Clever |

Neither end is better. In the data the left end is negative, but players never
see a minus sign on a card: "Evil 3" is just what an evil situation needs.

## How a situation is scored

Each situation needs **one** thing. Five situations need each end of each scale.

1. **Fit:** the power's number on that scale, or minus the number if it is at the
   other end (+3 to -3).
2. **👍 or 👎:** +2 or -2 if the situation is on the power's own list, with the
   joke as the reason.
3. **Character:** +1 if the situation needs what the character is good for.

The best score wins the situation: **1 point**. After a battle's three situations,
whoever won the most gets **1 bonus point**; everyone who is level on the most gets
it. The running total is the **Superhero Rankings**.

**A tie for best** is argued out and the others vote. With nobody to vote (or no
decision) the tied heroes face a **secret situation** with all three powers at
once, until somebody wins.

## A game

Everyone is dealt 2 characters (always good at different things) and 5 powers,
and builds a hero: one character, three powers and a name. Then 3 battles of 3
situations, and everybody plays in all of them. The situations and every hero are
face up; each player secretly decides which power meets which situation; then they
are revealed one at a time. Once per game a player may swap in a spare power
("Swap in" beside it, or tap it in the hand) before planning.

In an online room everyone builds and plans at the same time. Anyone may press Next
on a result; only the voters can settle a tie, each on their own screen, and a tied
vote goes to a secret situation. If everyone who could decide is away for two
minutes, the game goes on without them.

**The table does not add up the scores for you.** The cards show the scales and
the pictures of the situations each power is good and bad at. Noticing that one
of those pictures is on the table is part of the game. The sums are shown at the
reveal.

## How it runs

It uses the `duel` play style: `static/js/duel.js` scores, `engine.js` runs the
flow (search for "duels") and `widgets/duelpanel.js` draws it, on the Playtest
table and in the player view. The scoring reads the words on the cards, so
editing a card in the card designer changes how it scores: keep the `+ 🌋
Volcano: reason` lines (the name must match the situation's title), `Needs GOOD`
on a situation, and the numbers called morality, style and aptitude. The points
can be changed with `automation.duel` (`best`, `bonus`, `battles`).

Copies made before these rules cannot be played; the app asks for a new copy.

## Balance

`node tools/hero_balance.mjs` plays battles between random heroes. With everyone
planning well:

* a tie for best happens in 15% of situations with 2 players, 28% with 4 and 33%
  with 6;
* the battle bonus goes to one player in 71% of battles with 3 players, 55% with 4
  and 36% with 6. Otherwise three players won one situation each and all get it;
* one careful planner against three random players earns 1.97 points a battle (a
  random player among random players: 1.20), so the choice matters;
* all twelve characters are worth the same;
* powers win 17% to 34% of the situations they are sent to (average 25%).

`--table` prints the lists below and `--json` prints the project for Import JSON.

## To find out by playing

* **Do people miss a 👍 or 👎?** A little is fun. If it feels unfair, highlight
  the picture when its situation is on the table.
* **Is the bonus worth having when three people share it?** With more players that
  is most battles. It could go only to somebody who wins two or more.
* **Do people bluff**, or does each power have one obvious place to go?
* **Are there too many votes** with 5 or 6 players?

## The characters

| Character | +1 when a situation needs |
|---|---|
| 💛 **Heart of Gold**: Returns other people’s shopping trolleys. | 😇 Good |
| 🙂 **Honest Face**: Strangers hand you their babies. | 😇 Good |
| 🤣 **Evil Laugh**: Practised in the shower. The neighbours moved. | 😈 Evil |
| 🖤 **Dark Past**: Nobody asks about 2009. | 😈 Evil |
| 🦸 **Enormous Cape**: It has its own dressing room. | ✨ Showy |
| 😁 **Dazzling Teeth**: Visible from space. Space has complained. | ✨ Showy |
| 👞 **Sensible Shoes**: Saves the world. No blisters. | 🥾 Sensible |
| 🥪 **Packed Lunch**: You brought a coat, too. | 🥾 Sensible |
| 💪 **Big Muscles**: Your shirts are all former shirts. | 💪 Physical |
| 🌳 **Neck Like a Tree**: To look left, you walk round in a circle. | 💪 Physical |
| 🧠 **Big Brain**: Your hats are made to order. | 🧠 Clever |
| 🤓 **Huge Glasses**: You do not need them. They help. | 🧠 Clever |

## The situations

| Situation | Kind | Needs |
|---|---|---|
| 🌋 Volcano | heroic | 💪 Physical |
| 🌊 Flood | heroic | 😇 Good |
| 🦖 Alien dinosaurs | heroic | 💪 Physical |
| 🦹 A slightly evil hero | heroic | 😈 Evil |
| 🏦 Bank robbery | heroic | 😈 Evil |
| 🚂 Runaway train | heroic | 💪 Physical |
| ☄️ Asteroid | heroic | ✨ Showy |
| 🧟 Zombie outbreak | heroic | 🧠 Clever |
| 🤖 Giant robot | heroic | 🧠 Clever |
| 💣 Ticking bomb | heroic | 🧠 Clever |
| 🐙 Giant octopus | heroic | 💪 Physical |
| 🏚️ Haunted house | heroic | ✨ Showy |
| 🎩 Kidnapped mayor | heroic | 😈 Evil |
| 🤝 Peace talks | heroic | 🧠 Clever |
| 🌙 Somebody stole the moon | heroic | ✨ Showy |
| 💘 First date | mundane | ✨ Showy |
| 🐈 Cat up a tree | mundane | 😇 Good |
| 👵 Old lady crossing the road | mundane | 😇 Good |
| 💼 Everyday job | mundane | 🥾 Sensible |
| 🪛 Flat-pack wardrobe | mundane | 🧠 Clever |
| 🎂 Children's birthday party | mundane | ✨ Showy |
| 🍗 Dinner with the in-laws | mundane | 😇 Good |
| 🅿️ The last parking space | mundane | 😈 Evil |
| 🎲 Family board game night | mundane | 😈 Evil |
| 🚗 Driving test | mundane | 🥾 Sensible |
| 💒 Best friend's wedding | mundane | 😇 Good |
| 🛒 Self-service checkout | mundane | 🥾 Sensible |
| 🏅 School sports day | mundane | 💪 Physical |
| 🛂 Airport security | mundane | 🥾 Sensible |
| 👶 Baby that will not sleep | mundane | 🥾 Sensible |

## The powers

### 👁️ Laser Eyes

*If looks could kill. They can.* **😈 Evil 2, ✨ Showy 2, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🦖 **Alien dinosaurs**: Extinct again, medium rare. | 👶 **Baby that will not sleep**: Nearly asleep. Then you opened one eye. |
| 🤖 **Giant robot**: You drew a neat dotted line, then cut along it. | 🐈 **Cat up a tree**: The cat is fine. The tree is on fire. |
| 💘 **First date**: The closest shave of your life. | 🛂 **Airport security**: "Please put all sharp objects in the tray." Your eyes will not come out. |

### 🕊️ Flight

*The one everybody picks.* **😇 Good 3, ✨ Showy 3, Aptitude 0**

| 👍 +2 | 👎 −2 |
|---|---|
| 🐈 **Cat up a tree**: Eye to eye with the cat in seconds. | 🌋 **Volcano**: Ash cloud. All flights are cancelled. |
| 🌙 **Somebody stole the moon**: Somebody has to go up there and look. | 🛂 **Airport security**: You are a passenger, a pilot and a plane. That is three forms. |
| ☄️ **Asteroid**: You can actually get to it. | 🚗 **Driving test**: You may not go OVER the roundabout. |

### 🫥 Invisibility

*The other one everybody picks. We have questions.* **😈 Evil 2, 🥾 Sensible 1, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🏦 **Bank robbery**: The robbers are being tripped up by nobody. | 👵 **Old lady crossing the road**: The drivers cannot see you either. |
| 🎲 **Family board game night**: You have seen everyone’s cards. | 💘 **First date**: They think they have been stood up. |
| 🎩 **Kidnapped mayor**: You walked in. You walked out. So did the mayor. | 💒 **Best friend's wedding**: There is a gap in every photo. |

### 💪 Super Strength

*Opens every jar. Breaks every jar.* **😇 Good 2, Style 0, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🚂 **Runaway train**: Stand on track. Hold out hand. | 🪛 **Flat-pack wardrobe**: You snapped the tiny key. And the floor. |
| 🅿️ **The last parking space**: Pick the car up and post it in sideways. | 👵 **Old lady crossing the road**: You helped her across the road and into the next county. |
| 🐙 **Giant octopus**: Arm wrestling. Best of eight. | 👶 **Baby that will not sleep**: You patted its back. The burp broke a window. |

### 👟 Super Speed

*Already finished reading this.* **😇 Good 2, ✨ Showy 3, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌊 **Flood**: The whole town evacuated, one piggyback at a time. | 👵 **Old lady crossing the road**: She does not do 700 miles an hour. |
| 💼 **Everyday job**: A week’s work done by 9.04. | 💘 **First date**: You finished pudding before they sat down. |
| 🏅 **School sports day**: You won, then put the cones away. | 🚗 **Driving test**: Eighty offences in nine seconds. |

### 🧠 Mind Reading

*You did NOT want to know that.* **😈 Evil 1, 🥾 Sensible 1, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🦹 **A slightly evil hero**: You know the plan, and the plan B. | 🎂 **Children's birthday party**: Thirty small minds, all thinking about cake. |
| 🎲 **Family board game night**: Every bluff is adorable. | 🍗 **Dinner with the in-laws**: Now you know what they REALLY think. |
| 💘 **First date**: You know just what they want to hear. | 👶 **Baby that will not sleep**: It is thinking one long scream. |

### 🍝 Stretchy Limbs

*Useful, but nobody wants the poster.* **😇 Good 3, 🥾 Sensible 2, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🐈 **Cat up a tree**: No ladder. No dignity either, but no ladder. | 🚂 **Runaway train**: You are now wound round all eight wheels. |
| 🅿️ **The last parking space**: One leg holds the space from three streets away. | 🦖 **Alien dinosaurs**: Spaghetti that screams. They love it. |
| 👶 **Baby that will not sleep**: You can rock the cot from your own bed. | 🐙 **Giant octopus**: Twelve limbs. One knot. |

### 🎭 Shape-Shifting

*Be anybody. Except, apparently, yourself.* **😈 Evil 3, ✨ Showy 2, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🦹 **A slightly evil hero**: Turn into their mum. Look disappointed. | 🍗 **Dinner with the in-laws**: You came as their daughter. She is also here. |
| 🎂 **Children's birthday party**: You are the pony. You are ALL the ponies. | 🏦 **Bank robbery**: You disguised yourself as a robber. You were arrested. |
| 🎩 **Kidnapped mayor**: Now there are two mayors. They let the annoying one go. | 🛂 **Airport security**: You do not match your passport. Nor does anyone. |

### ⏱️ Time Freeze

*Two minutes’ peace, whenever you like.* **😈 Evil 1, ✨ Showy 3, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| ☄️ **Asteroid**: It can wait there until somebody has an idea. | 🌊 **Flood**: You unpaused it. It is still a flood. |
| 🚗 **Driving test**: Every junction is a chance to stop and think. | 🎂 **Children's birthday party**: You panicked and froze it. Now it will never be 4 o’clock. |
| 💣 **Ticking bomb**: One second left, for as long as you like. | 🎲 **Family board game night**: Everyone noticed your sudden fourteen hotels. |

### 🌀 Teleporting

*It’s not the journey, it’s the arrival.* **😇 Good 2, ✨ Showy 3, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🍗 **Dinner with the in-laws**: You left between the soup and the questions. | 🅿️ **The last parking space**: You arrived at once. The car is still at home. |
| 👵 **Old lady crossing the road**: Pop. Other side. She hardly spilled her tea. | 🚗 **Driving test**: You cannot pass if the examiner cannot find you. |
| 🛂 **Airport security**: You are already on the beach. | ☄️ **Asteroid**: You got there first. You forgot the space suit. |

### 🐾 Talking to Animals

*They never stop. Not even at night.* **😇 Good 3, 🥾 Sensible 2, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🐈 **Cat up a tree**: You negotiated. It cost a whole salmon. | 💘 **First date**: The lobster in the tank is begging you by name. |
| 🦖 **Alien dinosaurs**: They only wanted directions. | 👵 **Old lady crossing the road**: Her little dog has gossip. The lights have changed twice. |
| 🐙 **Giant octopus**: He is upset about the plastic bags. Fair enough. | 🅿️ **The last parking space**: You upset a seagull once. It knows your car. |

### ⛈️ Weather Control

*Finally, someone to blame.* **😈 Evil 2, ✨ Showy 3, 💪 Physical 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌋 **Volcano**: One monsoon, delivered. | 🦹 **A slightly evil hero**: You hit them with lightning. They run on lightning. |
| 🎂 **Children's birthday party**: Sunshine for the bouncy castle, on request. | 🚂 **Runaway train**: Wind. Then leaves on the line. Your leaves. |
| 🏅 **School sports day**: Your lane has a tailwind. Theirs has hail. | 💒 **Best friend's wedding**: You got nervous. It is snowing on the bride. |

### ❄️ Ice Breath

*Minty, but dangerous.* **😇 Good 1, ✨ Showy 2, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌋 **Volcano**: The world’s largest hot rock is now just a rock. | 👵 **Old lady crossing the road**: You have iced the road. She has a hip. |
| 🌊 **Flood**: Congratulations on the new ice rink. | 💘 **First date**: The first kiss needed a hairdryer. |
| 🧟 **Zombie outbreak**: Frozen, stacked and labelled. | 🚂 **Runaway train**: Frozen rails: exactly as fast, less steering. |

### 🧲 Magnetism

*Attractive to some.* **😈 Evil 3, ✨ Showy 2, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🚂 **Runaway train**: It is a big metal thing. You are good at those. | 🎂 **Children's birthday party**: Nine children wear braces. You are now wearing nine children. |
| 🪛 **Flat-pack wardrobe**: All forty-one screws, to your hand, at once. | 🍗 **Dinner with the in-laws**: The cutlery came to you. So did Grandad’s new knee. |
| 🤖 **Giant robot**: It is made of metal. That was its first mistake. | ☄️ **Asteroid**: It is made of iron. It has sped up. |

### 🩹 Instant Healing

*Ouch. Never mind. Ouch. Never mind.* **😇 Good 3, 🥾 Sensible 2, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🦹 **A slightly evil hero**: They will get tired before you do. | 💼 **Everyday job**: You can never, ever call in sick. |
| 🦖 **Alien dinosaurs**: Eaten twice, home for tea. | 🏦 **Bank robbery**: The robbers have found the perfect human shield. |
| 🧟 **Zombie outbreak**: Bitten nine times. Mildly annoyed. | ☄️ **Asteroid**: You will survive. Just you. Awkward. |

### 🦶 Giant Growth

*Trousers sold separately. Many, many trousers.* **😈 Evil 1, ✨ Showy 3, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| ☄️ **Asteroid**: Catch it. Throw it back. | 🎩 **Kidnapped mayor**: You lifted the roof off to look. The mayor was holding on to it. |
| 🌊 **Flood**: Sit down. You are the dam. | 🅿️ **The last parking space**: You are now taking up nine spaces. |
| 🤖 **Giant robot**: Finally, somebody your own size. | 🏚️ **Haunted house**: You are wearing the porch as a hat. |

### 🐜 Shrinking

*Small problems, solved from the inside.* **😇 Good 1, 🥾 Sensible 2, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🪛 **Flat-pack wardrobe**: You climbed in and saw where peg C goes. | 🐈 **Cat up a tree**: You are now the size of a mouse. The cat came down. |
| 🍗 **Dinner with the in-laws**: You ate in peace behind the gravy boat. | 🎲 **Family board game night**: You have been moved to Go and may not leave. |
| 💣 **Ticking bomb**: You walked in and switched it off by hand. | 🏅 **School sports day**: Egg and spoon race. The egg won. |

### 👯 Self-Cloning

*You’ll never be lonely. You’ll never agree, either.* **😈 Evil 2, 🥾 Sensible 1, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 💼 **Everyday job**: One goes to work. The rest are at the beach. | 💘 **First date**: They prefer the third one. |
| 🌊 **Flood**: A sandbag chain, and every link is you. | 🛂 **Airport security**: Six of you. One passport. |
| 🎲 **Family board game night**: You win every vote about the rules. | 🦹 **A slightly evil hero**: One of your clones is on their side. Which? |

### 👻 Ghosting

*You walk through walls. You never text back.* **😈 Evil 3, ✨ Showy 2, 💪 Physical 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🏦 **Bank robbery**: The vault is a suggestion. | 🪛 **Flat-pack wardrobe**: Your hands passed through the shelf. Again. |
| 🦖 **Alien dinosaurs**: The jaws closed on nothing at all. | 🎂 **Children's birthday party**: Musical chairs: you fell through all of them. |
| 🏚️ **Haunted house**: The ghost thinks you are the new lodger. | 💒 **Best friend's wedding**: You handed the rings to the groom. Through the groom. |

### 📢 Sonic Scream

*Karaoke has banned you.* **😈 Evil 2, ✨ Showy 2, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🅿️ **The last parking space**: Every car alarm went off. Every driver left. | 🌋 **Volcano**: You woke the one next door. |
| 🚂 **Runaway train**: The best emergency whistle there is. | 🐈 **Cat up a tree**: The cat is now up a taller tree. |
| 🏚️ **Haunted house**: You screamed first. It moved out. | 👶 **Baby that will not sleep**: It was asleep. Then you sneezed. |

### 😵‍💫 Mind Control

*You want to pick this card.* **😈 Evil 3, Style 0, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🏦 **Bank robbery**: The robbers have opened a savings account. | 🐈 **Cat up a tree**: It is a cat. It is controlling you. |
| 🅿️ **The last parking space**: They gave you the space, and their car. | 🤖 **Giant robot**: No mind to control. That was the whole plan. |
| 🤝 **Peace talks**: Everybody agrees with you. Everybody must. | 🍗 **Dinner with the in-laws**: You told them to love you. They have moved in. |

### 🖐️ Sticky Hands

*Climbs walls. Cannot put down a crisp packet.* **😇 Good 1, 🥾 Sensible 3, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🐈 **Cat up a tree**: Straight up the trunk, no rope. | 🪛 **Flat-pack wardrobe**: You are now part of the wardrobe. |
| 🐙 **Giant octopus**: It has suckers. Now so do you. | 🎲 **Family board game night**: You must play a card. The card disagrees. |
| 🏅 **School sports day**: Nobody has ever held a baton so well. | 🛒 **Self-service checkout**: Unexpected hand in the bagging area. |

### 👃 Super Smell

*A gift. A terrible, terrible gift.* **😇 Good 3, 🥾 Sensible 3, Aptitude 0**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌋 **Volcano**: You smelled it coming on Tuesday. | 🎂 **Children's birthday party**: Thirty children. At least one accident. |
| 🍗 **Dinner with the in-laws**: You saved the chicken with a minute to spare. | 💼 **Everyday job**: Somebody microwaved fish. In 2019. |
| 🎩 **Kidnapped mayor**: You followed the trail of gravy and fear. | 👶 **Baby that will not sleep**: You knew about the nappy before the baby did. |

### 🐦 Pigeon Army

*Ten million soldiers. Zero plans.* **😈 Evil 2, 🥾 Sensible 2, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 👵 **Old lady crossing the road**: She has bread. They would die for her. Traffic stops. | 🐈 **Cat up a tree**: You brought the cat a buffet. |
| 🅿️ **The last parking space**: The other car can no longer be seen under it all. | 🦖 **Alien dinosaurs**: You brought the dinosaurs a buffet. |
| ☄️ **Asteroid**: Ten million pigeons, one good shove. | 💒 **Best friend's wedding**: They had ordered twelve white doves. |

### 🔥 Fire Hands

*Do not clap.* **😈 Evil 1, ✨ Showy 2, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🧟 **Zombie outbreak**: Toasted on both sides. | 🪛 **Flat-pack wardrobe**: It was a wardrobe. Now it is a warm evening. |
| 🐙 **Giant octopus**: Calamari for the whole town. | 🚂 **Runaway train**: It is now a runaway train that is on fire. |
| 🎂 **Children's birthday party**: Perfect marshmallows for thirty. | 💣 **Ticking bomb**: Step away from the bomb. Please. |

### 🩻 X-Ray Vision

*Nobody gives you presents any more.* **Morality 0, 🥾 Sensible 1, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 💣 **Ticking bomb**: It is the green wire. You can SEE it is the green wire. | 🐙 **Giant octopus**: Three hearts, nine brains and a bicycle. You feel unwell. |
| 🛂 **Airport security**: You told them what is in every bag. They gave you a job. | 💒 **Best friend's wedding**: You will never unsee Uncle Roy. |
| 🎲 **Family board game night**: Cards only have one side, as far as you know. | 🎂 **Children's birthday party**: You said what was in every present. Loudly. |

### 🥄 Telekinesis

*You have not got up to fetch anything since 2011.* **😈 Evil 2, ✨ Showy 2, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🪛 **Flat-pack wardrobe**: It built itself while you had tea. | 🏚️ **Haunted house**: Things are floating about. Everyone is looking at you. |
| 🌙 **Somebody stole the moon**: You pulled it back. Mind the tide. | 🍗 **Dinner with the in-laws**: You passed the potatoes. Nobody had touched the potatoes. |
| 🛒 **Self-service checkout**: Scanned, packed and paid. No hands. | 🏅 **School sports day**: The ball went in nine times. You were on the bench. |

### 🔮 Seeing the Future

*You knew it would say that.* **😇 Good 1, ✨ Showy 1, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| ☄️ **Asteroid**: You booked that day off. | 💘 **First date**: You know how it ends. It ends on a Thursday. |
| 💒 **Best friend's wedding**: You know which joke will fail. | 🤝 **Peace talks**: "You will all be at war by June" did not help. |
| 🚗 **Driving test**: You braked for a cyclist who has not left home yet. | 🎲 **Family board game night**: Nobody will play with you. You knew that. |

### 🧰 Expensive Gadgets

*Your real super power is money.* **😈 Evil 2, ✨ Showy 2, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🤖 **Giant robot**: You bought the company that makes it. | 💼 **Everyday job**: The staff car park was not built for your tank. |
| 🌙 **Somebody stole the moon**: You made the thief an offer. | 🛒 **Self-service checkout**: It does not take gold bars. |
| 🏦 **Bank robbery**: It is your bank. | 🐈 **Cat up a tree**: Drone, net, grappling hook. The cat has a lawyer. |

### 🫧 Force Field

*Personal space, enforced.* **😇 Good 3, 🥾 Sensible 2, 💪 Physical 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🚗 **Driving test**: You cannot hit anything. You can only bounce. | 🅿️ **The last parking space**: You fit. The bubble does not. |
| 💣 **Ticking bomb**: You put it in a bubble. It went "pop". | 🍗 **Dinner with the in-laws**: Grandma’s hug bounced off. She will mention it for years. |
| 👵 **Old lady crossing the road**: The cars bounce off. She waves. | 🏅 **School sports day**: Nobody can pass you the baton. |

### 😘 Irresistible Charm

*You could read out this card and they would clap.* **😈 Evil 2, ✨ Showy 3, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 💘 **First date**: It is going well. It always goes well. | 🧟 **Zombie outbreak**: Now they want you for your brains AND your looks. |
| 🤝 **Peace talks**: They have named the peace after you. | 🤖 **Giant robot**: It has no feelings. You have checked twice. |
| 🍗 **Dinner with the in-laws**: They would like to swap you for their own child. | 💼 **Everyday job**: Nobody is working. They are all just looking. |

### 🌿 Plant Control

*Speaks fluent hedge.* **😇 Good 3, Style 0, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🐈 **Cat up a tree**: The tree put the cat down. | 🪛 **Flat-pack wardrobe**: The planks remembered that they were trees. |
| 🌊 **Flood**: A forest in the high street, drinking. | 🦹 **A slightly evil hero**: They have brought a strimmer. |
| 💒 **Best friend's wedding**: The flowers learned a dance. | 🌙 **Somebody stole the moon**: Nothing grows in space. You checked. Slowly. |

### 🕳️ Super Digging

*Part hero, part mole.* **😇 Good 1, 🥾 Sensible 2, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌋 **Volcano**: You gave the lava somewhere else to go. | 🅿️ **The last parking space**: There is no longer a space. There is a pit. |
| 🎩 **Kidnapped mayor**: You came up through the cell floor. | 🏅 **School sports day**: Long jump: you landed in Australia. |
| 🦖 **Alien dinosaurs**: One big hole. One big surprise. | 🛂 **Airport security**: They asked how you got in. You pointed at the floor. |

### 🧁 Superhuman Baking

*Armed with buns.* **😇 Good 3, 🥾 Sensible 1, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🎂 **Children's birthday party**: A cake shaped like whatever they shout. | 🧟 **Zombie outbreak**: They do not want cake. You did ask. |
| 🤝 **Peace talks**: Nobody starts a war with a scone in their mouth. | 🤖 **Giant robot**: You offered it a bun. It deleted the bun. |
| 🍗 **Dinner with the in-laws**: They asked for the recipe. You have won. | 🏦 **Bank robbery**: You baked the robbers a cake. It had a file in it. |

### 🧛 Vampire Powers

*Dramatic, pale, terrible at brunch.* **😈 Evil 3, ✨ Showy 2, Aptitude 0**

| 👍 +2 | 👎 −2 |
|---|---|
| 🏚️ **Haunted house**: You know the owner. He is a cousin. | 💼 **Everyday job**: Nine to five is mostly daylight. |
| 🧟 **Zombie outbreak**: The dead do not bite the dead. It is rude. | 🍗 **Dinner with the in-laws**: It is garlic chicken. |
| 👶 **Baby that will not sleep**: You are up all night anyway. | 🏅 **School sports day**: Sports DAY. |

### 😡 Losing Your Temper

*You will like it when they are angry. They will not.* **😈 Evil 2, ✨ Showy 1, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🤖 **Giant robot**: It is breakable, and you are very cross. | 🤝 **Peace talks**: The table is in two halves. So is the treaty. |
| 🏦 **Bank robbery**: They tried to push in front of you. | 🎲 **Family board game night**: The board has been flipped. So has the house. |
| 🏅 **School sports day**: You won the tug-of-war against a tree. | 🚗 **Driving test**: Somebody beeped. |

### 🥱 Very Boring Voice

*Sends anyone to sleep. Anyway, as we were say* **😇 Good 1, 🥾 Sensible 3, Aptitude 0**

| 👍 +2 | 👎 −2 |
|---|---|
| 👶 **Baby that will not sleep**: Two words in. Gone. | 💒 **Best friend's wedding**: Your speech was so moving that nobody moved. |
| 🦖 **Alien dinosaurs**: You explained mortgages. They curled up. | 🚗 **Driving test**: The examiner is snoring. So are you. |
| 🏦 **Bank robbery**: The robbers are having a lovely nap. | 🎩 **Kidnapped mayor**: You rang to negotiate. The mayor fell asleep as well. |

### 🍀 Ridiculous Luck

*No plan, no skill, no problem.* **😇 Good 2, ✨ Showy 2, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 💣 **Ticking bomb**: You cut a wire. Any wire. | 🛒 **Self-service checkout**: You are the millionth customer. The confetti will not stop. |
| 🎲 **Family board game night**: Six. Six. Six. Six. Sorry. Six. | 🏚️ **Haunted house**: You found a lucky coin. It was HIS lucky coin. |
| ☄️ **Asteroid**: It sneezed and missed. | 🌙 **Somebody stole the moon**: You found a moon! It is somebody else’s moon. |

### 📟 Machine Whisperer

*Has never needed the manual.* **😇 Good 1, 🥾 Sensible 2, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🤖 **Giant robot**: Nobody had ever asked how its day was. | 🎩 **Kidnapped mayor**: The only gang in town with no gadgets at all. |
| 🛒 **Self-service checkout**: You and the till go way back. | 💼 **Everyday job**: You work for the printer now. |
| 🚂 **Runaway train**: You had a quiet word. It has decided to stop. | 👶 **Baby that will not sleep**: The baby monitor will not stop gossiping. |

### 🎇 Dramatic Sparkles

*All style. There is no substance. We checked.* **😇 Good 2, ✨ Showy 3, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🎂 **Children's birthday party**: The best day of thirty small lives. | 🏦 **Bank robbery**: The robbers got away, looking fabulous. |
| 💒 **Best friend's wedding**: The first dance got a standing ovation from the cake. | 🌊 **Flood**: It is now a glitter flood. It will never be clean. |
| 🏚️ **Haunted house**: It is hard to be scary while covered in glitter. | 💣 **Ticking bomb**: It is still a bomb. It looks amazing. |

### 💇 Perfect Hair

*That is it. That is the whole power.* **Morality 0, ✨ Showy 3, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 💘 **First date**: They have forgotten their own name. | 🐙 **Giant octopus**: Sea water. In the HAIR. You have gone home. |
| 🏅 **School sports day**: You came ninth, in slow motion. Everyone cheered. | 🌋 **Volcano**: Ash. In the HAIR. |
| 🛂 **Airport security**: The only good passport photo in history. | 🚗 **Driving test**: You used the mirror. Not for driving. |

### 🍮 Endless Custard

*It comes out of your sleeves. Do not ask.* **😇 Good 2, 🥾 Sensible 2, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🚂 **Runaway train**: It hit nine tonnes of custard and stopped. | 🪛 **Flat-pack wardrobe**: Peg C is in there somewhere. |
| 🤖 **Giant robot**: There is custard in its circuits. It is warm and sad. | 🌊 **Flood**: You have added a second flood. |
| 🧟 **Zombie outbreak**: They are up to their knees, and quite like it. | 💒 **Best friend's wedding**: The dress was white. Now it is vanilla. |

### 💀 Raising the Dead

*Great for reunions.* **😈 Evil 3, ✨ Showy 1, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🧟 **Zombie outbreak**: They are on your side. They always were. | 🦖 **Alien dinosaurs**: You have now raised the other dinosaurs as well. |
| 🏚️ **Haunted house**: You introduced the ghost to his mum. He is behaving. | 👵 **Old lady crossing the road**: Her late husband would like a word. In the road. |
| 🤝 **Peace talks**: You invited everyone who died in the last war. Point made. | 🎂 **Children's birthday party**: You brought the hamster back. It is not the same hamster. |

### 🪄 Grand Illusions

*None of this is real. Including the wallet.* **😈 Evil 1, ✨ Showy 3, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌙 **Somebody stole the moon**: You put up a pretend one. Nobody has noticed. | 🪛 **Flat-pack wardrobe**: It looks perfect. Do not put anything in it. |
| 🦹 **A slightly evil hero**: They have been punching a cardboard you for an hour. | 🐈 **Cat up a tree**: The cat was not fooled. The cat is never fooled. |
| 🐙 **Giant octopus**: It is hugging a boat that is not there. | 🌊 **Flood**: You made the water look like carpet. That was worse. |

### 🔦 Truth Ray

*Honestly? You have looked better.* **Morality 0, Style 0, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🎩 **Kidnapped mayor**: The first guard told you where, why, and about his mum. | 🤝 **Peace talks**: Everybody has now said what they really think. |
| 💼 **Everyday job**: The meeting ended in one honest minute. | 🦹 **A slightly evil hero**: You asked if they were evil. They said yes. Now what? |
| 🛒 **Self-service checkout**: Those are not "loose carrots", Sandra. Next! | 💒 **Best friend's wedding**: "Does anyone object?" Eleven people did. |

### 🧘 Endless Patience

*We will wait.* **😇 Good 2, 🥾 Sensible 2, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 👵 **Old lady crossing the road**: She told you her life story. You asked for part two. | 🚂 **Runaway train**: You are sure that it will stop in its own time. |
| 👶 **Baby that will not sleep**: 3 a.m. 4 a.m. 5 a.m. Om. | 💣 **Ticking bomb**: You said there was no rush. There was a rush. |
| 🚗 **Driving test**: You let everybody go first. Everybody. | 🅿️ **The last parking space**: "After you." "No, after you." |

### 🪐 Gravity Switch

*What goes up is now your fault.* **😇 Good 1, ✨ Showy 3, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🚂 **Runaway train**: It floated off the rails, quite gently. | 👵 **Old lady crossing the road**: She is across the road. And up. |
| 🌙 **Somebody stole the moon**: You let go of everything else until it came back. | 🎂 **Children's birthday party**: The cake is on the ceiling. So are the children. |
| 🏅 **School sports day**: High jump: still going. | 🛒 **Self-service checkout**: The bagging area is empty. The bags are on the roof. |

### 🐝 Commanding Bees

*They would like to speak to the manager.* **😈 Evil 2, 🥾 Sensible 1, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🏦 **Bank robbery**: Hands up. Then hands everywhere. | 🎂 **Children's birthday party**: "Who wants to see my bees?" was the wrong question. |
| 🅿️ **The last parking space**: The other driver left the car, the keys and a shoe. | 🏚️ **Haunted house**: You cannot sting a ghost. The bees are upset. |
| 🎩 **Kidnapped mayor**: The guards ran. So did the mayor. Job done. | 🚗 **Driving test**: There is a bee in the car. There are nine thousand. |

### 🦾 Extra Arms

*Many hands make light work. All yours.* **😇 Good 2, 🥾 Sensible 2, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🪛 **Flat-pack wardrobe**: Six hands, one screwdriver, no tears. | 🛂 **Airport security**: "Raise your arms, please. ALL your arms." |
| 🐙 **Giant octopus**: At last, a fair fight. | 💼 **Everyday job**: Nobody believes that it is a thick cardigan. |
| 🛒 **Self-service checkout**: Scan, pack, pay, wave. | 🚗 **Driving test**: You signalled left, right and something rude. |

### 🐠 Water Breathing

*Very useful, when it is wet.* **😇 Good 3, 🥾 Sensible 1, 💪 Physical 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌊 **Flood**: You did the rescue and a bit of shopping. | 🌋 **Volcano**: Wrong kind of liquid. |
| 🐙 **Giant octopus**: You went down and talked it over at his place. | 🌙 **Somebody stole the moon**: No water up there. No air either, it turns out. |
| 🎂 **Children's birthday party**: Apple bobbing champion, eleven years running. | 🧟 **Zombie outbreak**: The sea is safe. The zombies are not in the sea. |
