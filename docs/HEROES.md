# Super, Probably

A card game for 2-6 players (or one and some quick bots) that settles the big
questions: which super hero would win, and would you rather fly or be invisible?
(Working title.)

Everything lives in `static/js/heroes.js`: 12 characters, 50 powers, 30
situations and the sample project (New project → "Super, Probably"). The full
rules are in the project.

## What is on a power card

Three numbers from 1 to 4, one from each pair, and four situations: two it is good
at (👍) and two it is bad at (👎).

| One of | or |
|---|---|
| 😈 Evil | 😇 Good |
| 🥾 Sensible | ✨ Showy |
| 💪 Physical | 🧠 Clever |

Neither side is better. The three numbers add up to 7 on every power. In the data
the first of each pair is negative, but players never see that.

A character card has one thing the hero is good for (+1), two situations they are
good at and one they are bad at.

**An even spread** (checked by the tests): every situation is on 3 or 4 powers' 👍
lists and 3 or 4 👎 lists, and on at least one character; the six things are worth
the same in total over the 50 powers.

## How a situation is scored

Each situation needs **one** thing. Five situations need each of the six.

1. **The number** on the power for what the situation needs, or 0 if it is not there.
2. **👍 or 👎:** +2 or -2 if the situation is on the power's own list, and the same
   for the character's, with the joke as the reason.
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

**The table does not add up the scores for you.** The cards show the numbers and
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

* a tie for best happens in 16% of situations with 2 players, 27% with 4 and 31%
  with 6;
* the battle bonus goes to one player in 73% of battles with 3 players, 56% with 4
  and 37% with 6. Otherwise three players won one situation each and all get it;
* one careful planner against three random players earns 1.93 points a battle (a
  random player among random players: 1.19), so the choice matters;
* all twelve characters win 24% to 26% of situations;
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

| Character | +1 when a situation needs | 👍 +2 | 👎 −2 |
|---|---|---|---|
| 💛 **Heart of Gold**: Returns other people’s shopping trolleys. | 😇 Good | 👶 **Baby that will not sleep**: You hummed until sunrise. You would do it again.<br>🤝 **Peace talks**: You cried. Then both presidents cried. | 🅿️ **The last parking space**: You gave it away. Then you gave away your car. |
| 🙂 **Honest Face**: Strangers hand you their babies. | 😇 Good | 🛂 **Airport security**: They waved you through. They did not even look at the cape.<br>🎲 **Family board game night**: Nobody believes that you would cheat. You would. | 🎩 **Kidnapped mayor**: You promised the kidnappers that you would not tell. |
| 🤣 **Evil Laugh**: Practised in the shower. The neighbours moved. | 😈 Evil | 🏚️ **Haunted house**: You laughed first. The ghost has asked for lessons.<br>🦖 **Alien dinosaurs**: They know a bigger monster when they hear one. | 🤖 **Giant robot**: It is not scared. Your laugh is now its ringtone. |
| 🖤 **Dark Past**: Nobody asks about 2009. | 😈 Evil | 💣 **Ticking bomb**: You know the people who make these.<br>🍗 **Dinner with the in-laws**: Her dad was there in 2009 too. Nobody asks any questions. | 💘 **First date**: They looked you up. |
| 🦸 **Enormous Cape**: It has its own dressing room. | ✨ Showy | 🌊 **Flood**: It makes a very good raft.<br>🏦 **Bank robbery**: You swished it. They dropped the money to clap. | 🚂 **Runaway train**: It is caught in the door. You are coming too. |
| 😁 **Dazzling Teeth**: Visible from space. Space has complained. | ✨ Showy | 👵 **Old lady crossing the road**: Four lanes of traffic stopped to shade their eyes.<br>💒 **Best friend's wedding**: The photographer did not need a flash. | 🛒 **Self-service checkout**: The scanner keeps trying to read your smile. |
| 👞 **Sensible Shoes**: Saves the world. No blisters. | 🥾 Sensible | 🌋 **Volcano**: Thick soles. You planned for this.<br>🏅 **School sports day**: Everyone else wore sandals. | 🎂 **Children's birthday party**: No child has ever asked for more arch support. |
| 🥪 **Packed Lunch**: You brought a coat, too. | 🥾 Sensible | 🧟 **Zombie outbreak**: They would rather have the egg sandwich.<br>🐙 **Giant octopus**: It let go of the ferry to hold the crisps. | 🍗 **Dinner with the in-laws**: You brought your own dinner. To dinner. |
| 💪 **Big Muscles**: Your shirts are all former shirts. | 💪 Physical | 🛒 **Self-service checkout**: Forty bags, one trip.<br>🌙 **Somebody stole the moon**: You pushed it back. Lift with the legs. | 🪛 **Flat-pack wardrobe**: You tightened the screw. It came out of the other side. |
| 🌳 **Neck Like a Tree**: To look left, you walk round in a circle. | 💪 Physical | ☄️ **Asteroid**: You headed it back.<br>🐈 **Cat up a tree**: The cat climbed down you instead. | 🚗 **Driving test**: You must look left at every junction. It takes a while. |
| 🧠 **Big Brain**: Your hats are made to order. | 🧠 Clever | 🦹 **A slightly evil hero**: You read their evil plan and marked it out of ten.<br>💼 **Everyday job**: You did the whole meeting in your head. | 🏚️ **Haunted house**: You do not believe in ghosts. It took that badly. |
| 🤓 **Huge Glasses**: You do not need them. They help. | 🧠 Clever | 🎩 **Kidnapped mayor**: You took them off. Nobody knew you. You walked straight in.<br>💘 **First date**: You took them off slowly. Somebody gasped. | 🏅 **School sports day**: The ball found them. It always does. |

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
| 💘 **First date**: The closest shave of your life. | 🛂 **Airport security**: "Please put all sharp objects in the tray." Your eyes will not come out. |

### 🕊️ Flight

*The one everybody picks.* **😇 Good 3, ✨ Showy 3, 💪 Physical 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌙 **Somebody stole the moon**: Somebody has to go up there and look. | 🌋 **Volcano**: Ash cloud. All flights are cancelled. |
| ☄️ **Asteroid**: You can actually get to it. | 🛂 **Airport security**: You are a passenger, a pilot and a plane. That is three forms. |

### 🫥 Invisibility

*The other one everybody picks. We have questions.* **😈 Evil 2, 🥾 Sensible 2, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🏦 **Bank robbery**: The robbers are being tripped up by nobody. | 💘 **First date**: They think they have been stood up. |
| 🎲 **Family board game night**: You have seen everyone’s cards. | 💒 **Best friend's wedding**: There is a gap in every photo. |

### 💪 Super Strength

*Opens every jar. Breaks every jar.* **😇 Good 2, 🥾 Sensible 1, 💪 Physical 4**

| 👍 +2 | 👎 −2 |
|---|---|
| 🅿️ **The last parking space**: Pick the car up and post it in sideways. | 🪛 **Flat-pack wardrobe**: You snapped the tiny key. And the floor. |
| 🐙 **Giant octopus**: Arm wrestling. Best of eight. | 👵 **Old lady crossing the road**: You helped her across the road and into the next county. |

### 👟 Super Speed

*Already finished reading this.* **😇 Good 3, ✨ Showy 2, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 💼 **Everyday job**: A week’s work done by 9.04. | 💘 **First date**: You finished pudding before they sat down. |
| 🏅 **School sports day**: You won, then put the cones away. | 🚗 **Driving test**: Eighty offences in nine seconds. |

### 🧠 Mind Reading

*You did NOT want to know that.* **😈 Evil 3, 🥾 Sensible 1, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🎲 **Family board game night**: Every bluff is adorable. | 🍗 **Dinner with the in-laws**: Now you know what they REALLY think. |
| 💘 **First date**: You know just what they want to hear. | 👶 **Baby that will not sleep**: It is thinking one long scream. |

### 🍝 Stretchy Limbs

*Useful, but nobody wants the poster.* **😇 Good 4, 🥾 Sensible 2, 💪 Physical 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🐈 **Cat up a tree**: No ladder. No dignity either, but no ladder. | 🦖 **Alien dinosaurs**: Spaghetti that screams. They love it. |
| 👶 **Baby that will not sleep**: You can rock the cot from your own bed. | 🐙 **Giant octopus**: Twelve limbs. One knot. |

### 🎭 Shape-Shifting

*Be anybody. Except, apparently, yourself.* **😈 Evil 3, ✨ Showy 1, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🦹 **A slightly evil hero**: Turn into their mum. Look disappointed. | 🏦 **Bank robbery**: You disguised yourself as a robber. You were arrested. |
| 🎩 **Kidnapped mayor**: Now there are two mayors. They let the annoying one go. | 🛂 **Airport security**: You do not match your passport. Nor does anyone. |

### ⏱️ Time Freeze

*Two minutes’ peace, whenever you like.* **😈 Evil 1, ✨ Showy 3, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| ☄️ **Asteroid**: It can wait there until somebody has an idea. | 🌊 **Flood**: You unpaused it. It is still a flood. |
| 💣 **Ticking bomb**: One second left, for as long as you like. | 🎂 **Children's birthday party**: You panicked and froze it. Now it will never be 4 o’clock. |

### 🌀 Teleporting

*It’s not the journey, it’s the arrival.* **😇 Good 3, ✨ Showy 2, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 👵 **Old lady crossing the road**: Pop. Other side. She hardly spilled her tea. | 🅿️ **The last parking space**: You arrived at once. The car is still at home. |
| 🛂 **Airport security**: You are already on the beach. | ☄️ **Asteroid**: You got there first. You forgot the space suit. |

### 🐾 Talking to Animals

*They never stop. Not even at night.* **😇 Good 3, 🥾 Sensible 3, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🐈 **Cat up a tree**: You negotiated. It cost a whole salmon. | 👵 **Old lady crossing the road**: Her little dog has gossip. The lights have changed twice. |
| 🦖 **Alien dinosaurs**: They only wanted directions. | 🅿️ **The last parking space**: You upset a seagull once. It knows your car. |

### ⛈️ Weather Control

*Finally, someone to blame.* **😈 Evil 3, ✨ Showy 3, 💪 Physical 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌋 **Volcano**: One monsoon, delivered. | 🦹 **A slightly evil hero**: You hit them with lightning. They run on lightning. |
| 🎂 **Children's birthday party**: Sunshine for the bouncy castle, on request. | 🚂 **Runaway train**: Wind. Then leaves on the line. Your leaves. |

### ❄️ Ice Breath

*Minty, but dangerous.* **😇 Good 1, ✨ Showy 3, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌊 **Flood**: Congratulations on the new ice rink. | 👵 **Old lady crossing the road**: You have iced the road. She has a hip. |
| 🧟 **Zombie outbreak**: Frozen, stacked and labelled. | 🚂 **Runaway train**: Frozen rails: exactly as fast, less steering. |

### 🧲 Magnetism

*Attractive to some.* **😈 Evil 4, ✨ Showy 1, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🪛 **Flat-pack wardrobe**: All forty-one screws, to your hand, at once. | 🍗 **Dinner with the in-laws**: The cutlery came to you. So did Grandad’s new knee. |
| 🤖 **Giant robot**: It is made of metal. That was its first mistake. | ☄️ **Asteroid**: It is made of iron. It has sped up. |

### 🩹 Instant Healing

*Ouch. Never mind. Ouch. Never mind.* **😇 Good 2, 🥾 Sensible 3, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🦹 **A slightly evil hero**: They will get tired before you do. | 🏦 **Bank robbery**: The robbers have found the perfect human shield. |
| 🧟 **Zombie outbreak**: Bitten nine times. Mildly annoyed. | ☄️ **Asteroid**: You will survive. Just you. Awkward. |

### 🦶 Giant Growth

*Trousers sold separately. Many, many trousers.* **😈 Evil 1, ✨ Showy 2, 💪 Physical 4**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌊 **Flood**: Sit down. You are the dam. | 🎩 **Kidnapped mayor**: You lifted the roof off to look. The mayor was holding on to it. |
| 🤖 **Giant robot**: Finally, somebody your own size. | 🏚️ **Haunted house**: You are wearing the porch as a hat. |

### 🐜 Shrinking

*Small problems, solved from the inside.* **😇 Good 2, 🥾 Sensible 2, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🪛 **Flat-pack wardrobe**: You climbed in and saw where peg C goes. | 🎲 **Family board game night**: You have been moved to Go and may not leave. |
| 💣 **Ticking bomb**: You walked in and switched it off by hand. | 🏅 **School sports day**: Egg and spoon race. The egg won. |

### 👯 Self-Cloning

*You’ll never be lonely. You’ll never agree, either.* **😈 Evil 3, 🥾 Sensible 1, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 💼 **Everyday job**: One goes to work. The rest are at the beach. | 💘 **First date**: They prefer the third one. |
| 🎲 **Family board game night**: You win every vote about the rules. | 🦹 **A slightly evil hero**: One of your clones is on their side. Which? |

### 👻 Ghosting

*You walk through walls. You never text back.* **😈 Evil 3, ✨ Showy 3, 💪 Physical 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🏦 **Bank robbery**: The vault is a suggestion. | 🎂 **Children's birthday party**: Musical chairs: you fell through all of them. |
| 🏚️ **Haunted house**: The ghost thinks you are the new lodger. | 💒 **Best friend's wedding**: You handed the rings to the groom. Through the groom. |

### 📢 Sonic Scream

*Karaoke has banned you.* **😈 Evil 3, ✨ Showy 1, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🚂 **Runaway train**: The best emergency whistle there is. | 🌋 **Volcano**: You woke the one next door. |
| 🏚️ **Haunted house**: You screamed first. It moved out. | 👶 **Baby that will not sleep**: It was asleep. Then you sneezed. |

### 😵‍💫 Mind Control

*You want to pick this card.* **😈 Evil 4, 🥾 Sensible 1, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🅿️ **The last parking space**: They gave you the space, and their car. | 🤖 **Giant robot**: No mind to control. That was the whole plan. |
| 🤝 **Peace talks**: Everybody agrees with you. Everybody must. | 🍗 **Dinner with the in-laws**: You told them to love you. They have moved in. |

### 🖐️ Sticky Hands

*Climbs walls. Cannot put down a crisp packet.* **😇 Good 2, 🥾 Sensible 3, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🐈 **Cat up a tree**: Straight up the trunk, no rope. | 🎲 **Family board game night**: You must play a card. The card disagrees. |
| 🐙 **Giant octopus**: It has suckers. Now so do you. | 🛒 **Self-service checkout**: Unexpected hand in the bagging area. |

### 👃 Super Smell

*A gift. A terrible, terrible gift.* **😇 Good 3, 🥾 Sensible 3, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌋 **Volcano**: You smelled it coming on Tuesday. | 🎂 **Children's birthday party**: Thirty children. At least one accident. |
| 🍗 **Dinner with the in-laws**: You saved the chicken with a minute to spare. | 💼 **Everyday job**: Somebody microwaved fish. In 2019. |

### 🐦 Pigeon Army

*Ten million soldiers. Zero plans.* **😈 Evil 2, 🥾 Sensible 3, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 👵 **Old lady crossing the road**: She has bread. They would die for her. Traffic stops. | 🐈 **Cat up a tree**: You brought the cat a buffet. |
| 🅿️ **The last parking space**: The other car can no longer be seen under it all. | 🦖 **Alien dinosaurs**: You brought the dinosaurs a buffet. |

### 🔥 Fire Hands

*Do not clap.* **😈 Evil 2, ✨ Showy 2, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🐙 **Giant octopus**: Calamari for the whole town. | 🪛 **Flat-pack wardrobe**: It was a wardrobe. Now it is a warm evening. |
| 🎂 **Children's birthday party**: Perfect marshmallows for thirty. | 💣 **Ticking bomb**: Step away from the bomb. Please. |

### 🩻 X-Ray Vision

*Nobody gives you presents any more.* **😈 Evil 1, 🥾 Sensible 4, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🛂 **Airport security**: You told them what is in every bag. They gave you a job. | 🐙 **Giant octopus**: Three hearts, nine brains and a bicycle. You feel unwell. |
| 🎲 **Family board game night**: Cards only have one side, as far as you know. | 💒 **Best friend's wedding**: You will never unsee Uncle Roy. |

### 🥄 Telekinesis

*You have not got up to fetch anything since 2011.* **😈 Evil 3, ✨ Showy 1, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🪛 **Flat-pack wardrobe**: It built itself while you had tea. | 🏚️ **Haunted house**: Things are floating about. Everyone is looking at you. |
| 🛒 **Self-service checkout**: Scanned, packed and paid. No hands. | 🏅 **School sports day**: The ball went in nine times. You were on the bench. |

### 🔮 Seeing the Future

*You knew it would say that.* **😇 Good 1, ✨ Showy 2, 🧠 Clever 4**

| 👍 +2 | 👎 −2 |
|---|---|
| 💒 **Best friend's wedding**: You know which joke will fail. | 🤝 **Peace talks**: "You will all be at war by June" did not help. |
| 🚗 **Driving test**: You braked for a cyclist who has not left home yet. | 🎲 **Family board game night**: Nobody will play with you. You knew that. |

### 🧰 Expensive Gadgets

*Your real super power is money.* **😈 Evil 3, ✨ Showy 2, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌙 **Somebody stole the moon**: You made the thief an offer. | 💼 **Everyday job**: The staff car park was not built for your tank. |
| 🏦 **Bank robbery**: It is your bank. | 🐈 **Cat up a tree**: Drone, net, grappling hook. The cat has a lawyer. |

### 🫧 Force Field

*Personal space, enforced.* **😇 Good 2, 🥾 Sensible 4, 💪 Physical 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🚗 **Driving test**: You cannot hit anything. You can only bounce. | 🍗 **Dinner with the in-laws**: Grandma’s hug bounced off. She will mention it for years. |
| 👵 **Old lady crossing the road**: The cars bounce off. She waves. | 🏅 **School sports day**: Nobody can pass you the baton. |

### 😘 Irresistible Charm

*You could read out this card and they would clap.* **😈 Evil 2, ✨ Showy 4, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🤝 **Peace talks**: They have named the peace after you. | 🧟 **Zombie outbreak**: Now they want you for your brains AND your looks. |
| 🍗 **Dinner with the in-laws**: They would like to swap you for their own child. | 🤖 **Giant robot**: It has no feelings. You have checked twice. |

### 🌿 Plant Control

*Speaks fluent hedge.* **😇 Good 3, 🥾 Sensible 1, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌊 **Flood**: A forest in the high street, drinking. | 🪛 **Flat-pack wardrobe**: The planks remembered that they were trees. |
| 💒 **Best friend's wedding**: The flowers learned a dance. | 🌙 **Somebody stole the moon**: Nothing grows in space. You checked. Slowly. |

### 🕳️ Super Digging

*Part hero, part mole.* **😇 Good 1, 🥾 Sensible 3, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌋 **Volcano**: You gave the lava somewhere else to go. | 🅿️ **The last parking space**: There is no longer a space. There is a pit. |
| 🎩 **Kidnapped mayor**: You came up through the cell floor. | 🛂 **Airport security**: They asked how you got in. You pointed at the floor. |

### 🧁 Superhuman Baking

*Armed with buns.* **😇 Good 4, 🥾 Sensible 2, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🤝 **Peace talks**: Nobody starts a war with a scone in their mouth. | 🧟 **Zombie outbreak**: They do not want cake. You did ask. |
| 🍗 **Dinner with the in-laws**: They asked for the recipe. You have won. | 🤖 **Giant robot**: You offered it a bun. It deleted the bun. |

### 🧛 Vampire Powers

*Dramatic, pale, terrible at brunch.* **😈 Evil 3, ✨ Showy 2, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🏚️ **Haunted house**: You know the owner. He is a cousin. | 💼 **Everyday job**: Nine to five is mostly daylight. |
| 🧟 **Zombie outbreak**: The dead do not bite the dead. It is rude. | 🏅 **School sports day**: Sports DAY. |

### 😡 Losing Your Temper

*You will like it when they are angry. They will not.* **😈 Evil 2, ✨ Showy 1, 💪 Physical 4**

| 👍 +2 | 👎 −2 |
|---|---|
| 🏦 **Bank robbery**: They tried to push in front of you. | 🤝 **Peace talks**: The table is in two halves. So is the treaty. |
| 🏅 **School sports day**: You won the tug-of-war against a tree. | 🎲 **Family board game night**: The board has been flipped. So has the house. |

### 🥱 Very Boring Voice

*Sends anyone to sleep. Anyway, as we were say* **😇 Good 2, 🥾 Sensible 4, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 👶 **Baby that will not sleep**: Two words in. Gone. | 💒 **Best friend's wedding**: Your speech was so moving that nobody moved. |
| 🦖 **Alien dinosaurs**: You explained mortgages. They curled up. | 🎩 **Kidnapped mayor**: You rang to negotiate. The mayor fell asleep as well. |

### 🍀 Ridiculous Luck

*No plan, no skill, no problem.* **😇 Good 2, ✨ Showy 2, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 💣 **Ticking bomb**: You cut a wire. Any wire. | 🛒 **Self-service checkout**: You are the millionth customer. The confetti will not stop. |
| ☄️ **Asteroid**: It sneezed and missed. | 🌙 **Somebody stole the moon**: You found a moon! It is somebody else’s moon. |

### 📟 Machine Whisperer

*Has never needed the manual.* **😇 Good 1, 🥾 Sensible 2, 🧠 Clever 4**

| 👍 +2 | 👎 −2 |
|---|---|
| 🤖 **Giant robot**: Nobody had ever asked how its day was. | 🎩 **Kidnapped mayor**: The only gang in town with no gadgets at all. |
| 🛒 **Self-service checkout**: You and the till go way back. | 👶 **Baby that will not sleep**: The baby monitor will not stop gossiping. |

### 🎇 Dramatic Sparkles

*All style. There is no substance. We checked.* **😇 Good 2, ✨ Showy 3, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🎂 **Children's birthday party**: The best day of thirty small lives. | 🏦 **Bank robbery**: The robbers got away, looking fabulous. |
| 💒 **Best friend's wedding**: The first dance got a standing ovation from the cake. | 💣 **Ticking bomb**: It is still a bomb. It looks amazing. |

### 💇 Perfect Hair

*That is it. That is the whole power.* **😈 Evil 1, ✨ Showy 4, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 💘 **First date**: They have forgotten their own name. | 🐙 **Giant octopus**: Sea water. In the HAIR. You have gone home. |
| 🛂 **Airport security**: The only good passport photo in history. | 🌋 **Volcano**: Ash. In the HAIR. |

### 🍮 Endless Custard

*It comes out of your sleeves. Do not ask.* **😇 Good 2, 🥾 Sensible 3, 💪 Physical 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🚂 **Runaway train**: It hit nine tonnes of custard and stopped. | 🪛 **Flat-pack wardrobe**: Peg C is in there somewhere. |
| 🤖 **Giant robot**: There is custard in its circuits. It is warm and sad. | 🌊 **Flood**: You have added a second flood. |

### 💀 Raising the Dead

*Great for reunions.* **😈 Evil 4, ✨ Showy 2, 🧠 Clever 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🧟 **Zombie outbreak**: They are on your side. They always were. | 🦖 **Alien dinosaurs**: You have now raised the other dinosaurs as well. |
| 🤝 **Peace talks**: You invited everyone who died in the last war. Point made. | 🎂 **Children's birthday party**: You brought the hamster back. It is not the same hamster. |

### 🪄 Grand Illusions

*None of this is real. Including the wallet.* **😈 Evil 1, ✨ Showy 4, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌙 **Somebody stole the moon**: You put up a pretend one. Nobody has noticed. | 🐈 **Cat up a tree**: The cat was not fooled. The cat is never fooled. |
| 🦹 **A slightly evil hero**: They have been punching a cardboard you for an hour. | 🌊 **Flood**: You made the water look like carpet. That was worse. |

### 🔦 Truth Ray

*Honestly? You have looked better.* **😇 Good 1, 🥾 Sensible 2, 🧠 Clever 4**

| 👍 +2 | 👎 −2 |
|---|---|
| 🎩 **Kidnapped mayor**: The first guard told you where, why, and about his mum. | 🤝 **Peace talks**: Everybody has now said what they really think. |
| 💼 **Everyday job**: The meeting ended in one honest minute. | 🦹 **A slightly evil hero**: You asked if they were evil. They said yes. Now what? |

### 🧘 Endless Patience

*We will wait.* **😇 Good 2, 🥾 Sensible 2, 🧠 Clever 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 👶 **Baby that will not sleep**: 3 a.m. 4 a.m. 5 a.m. Om. | 🚂 **Runaway train**: You are sure that it will stop in its own time. |
| 🚗 **Driving test**: You let everybody go first. Everybody. | 💣 **Ticking bomb**: You said there was no rush. There was a rush. |

### 🪐 Gravity Switch

*What goes up is now your fault.* **😇 Good 1, ✨ Showy 4, 🧠 Clever 2**

| 👍 +2 | 👎 −2 |
|---|---|
| 🚂 **Runaway train**: It floated off the rails, quite gently. | 👵 **Old lady crossing the road**: She is across the road. And up. |
| 🏅 **School sports day**: High jump: still going. | 🛒 **Self-service checkout**: The bagging area is empty. The bags are on the roof. |

### 🐝 Commanding Bees

*They would like to speak to the manager.* **😈 Evil 2, 🥾 Sensible 2, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🅿️ **The last parking space**: The other driver left the car, the keys and a shoe. | 🏚️ **Haunted house**: You cannot sting a ghost. The bees are upset. |
| 🎩 **Kidnapped mayor**: The guards ran. So did the mayor. Job done. | 🚗 **Driving test**: There is a bee in the car. There are nine thousand. |

### 🦾 Extra Arms

*Many hands make light work. All yours.* **😇 Good 2, 🥾 Sensible 2, 💪 Physical 3**

| 👍 +2 | 👎 −2 |
|---|---|
| 🪛 **Flat-pack wardrobe**: Six hands, one screwdriver, no tears. | 💼 **Everyday job**: Nobody believes that it is a thick cardigan. |
| 🛒 **Self-service checkout**: Scan, pack, pay, wave. | 🚗 **Driving test**: You signalled left, right and something rude. |

### 🐠 Water Breathing

*Very useful, when it is wet.* **😇 Good 4, 🥾 Sensible 2, 💪 Physical 1**

| 👍 +2 | 👎 −2 |
|---|---|
| 🌊 **Flood**: You did the rescue and a bit of shopping. | 🌙 **Somebody stole the moon**: No water up there. No air either, it turns out. |
| 🎂 **Children's birthday party**: Apple bobbing champion, eleven years running. | 🧟 **Zombie outbreak**: The sea is safe. The zombies are not in the sea. |
