# Super, Probably

A card game for 1-4 players that settles the big questions: which super hero
would win, and would you rather fly or be invisible? (Working title.)

Everything lives in `static/js/heroes.js`: 50 powers, 30 situations and the
sample project (New project → "Super, Probably"). The rules are in the project.

* Each **power** has three measures from 1 to 7, three situations it **helps** and
  three it **hinders**, with the reason, which is ammunition for the argument.
* The **situations** are shared: each helps at least 3 powers and hinders at
  least 3. Half are heroic, half are mundane. Powers are, on purpose, better at
  heroics and worse at ordinary life.
* Two powers are **double-edged** (Laser Eyes and Mind Reading on a first date):
  the same situation is on both lists, so it counts for nothing.

## The three measures

| Measure | 1 | 7 |
|---|---|---|
| **Style** | 🥾 sensible: it works, nobody wants the poster | ✨ showy: all style, substance optional |
| **Evil** | 😇 service: for other people | 👑 power: for yourself, and for being in charge |
| **Brains** | 💪 brawn: physical | 🧠 brains: clever |

Neither end is better. Every situation wants one end of each measure, and
exactly half want each end.

## How a battle is decided

A battle is the **best of three**. Three situations are turned up. Everyone sees
them and both heroes; then each player secretly decides which power meets which
situation, using each power once. Reveal, and settle them one at a time, power
against power: +1 if the situation helps, -1 if it hinders, and +1 for each of
the three measures where the power is nearer the end the situation wants.

Whoever wins more situations wins the battle. If it is level (one each and a
draw, or three draws) both argue their case and the others vote.

**Nobody to vote** (one or two players, only AI seats left, or a tied vote): a
secret situation is turned over and both heroes face it with all three powers at
once. Every help and hinder counts, and the totals of Style, Evil and Brains are
compared. If that is a draw too, another is turned over. So a hero who is good as
a whole, not only power by power, has an edge in small games.

There are three battles. Four players have two fights at once and everyone meets
everyone; with three, one player sits out and judges; two players meet three
times; alone, you fight the Understudy.

**Why the situations are face up first:** if they came afterwards, choosing an
order would be a guess. Face up, it is a bluffing game: you only need two of the
three, so it can be right to throw your worst power at your rival's best.

## How it runs

It uses the `duel` play style: `static/js/duel.js` judges, `engine.js` runs the
flow (search for "duels") and `widgets/duelpanel.js` draws it, on the Playtest
table and in the player view. The judging reads the words on the cards, so
editing a card in the card designer changes how it scores: keep the
`+ 🌋 Volcano: reason` lines (the name must match the situation's title) and the
`Showy (most Style)` lines.

## Balance

`node tools/hero_balance.mjs` plays 50,000 battles between random heroes. Now,
when both players plan well:

* 23% of battles are level and go to a vote or a secret situation;
* a secret situation settles 82% of those at the first try;
* the orders can change who wins in 94% of battles, and planning well against a
  random order wins 72% and loses 13%, so the choice matters;
* every power wins 44-57% of decided battles. Specialists (1s and 7s) do
  a little better than all-rounders, because you choose when to use them.

Run it again after changing a power. `--table` prints the list of powers below
and `--json` prints the project for Import JSON.

## The situations

| Situation | Kind | Wants |
|---|---|---|
| 🌋 Volcano | heroic | ✨ showy, 😇 service, 💪 brawn |
| 🌊 Flood | heroic | 🥾 sensible, 😇 service, 💪 brawn |
| 🦖 Alien dinosaurs | heroic | ✨ showy, 👑 power, 💪 brawn |
| 😈 A slightly evil hero | heroic | ✨ showy, 👑 power, 🧠 brains |
| 🏦 Bank robbery | heroic | 🥾 sensible, 👑 power, 💪 brawn |
| 🚂 Runaway train | heroic | 🥾 sensible, 😇 service, 💪 brawn |
| ☄️ Asteroid | heroic | ✨ showy, 😇 service, 💪 brawn |
| 🧟 Zombie outbreak | heroic | 🥾 sensible, 👑 power, 💪 brawn |
| 🤖 Giant robot | heroic | ✨ showy, 👑 power, 💪 brawn |
| 💣 Ticking bomb | heroic | 🥾 sensible, 😇 service, 🧠 brains |
| 🐙 Giant octopus | heroic | ✨ showy, 😇 service, 💪 brawn |
| 🏚️ Haunted house | heroic | ✨ showy, 😇 service, 🧠 brains |
| 🎩 Kidnapped mayor | heroic | ✨ showy, 👑 power, 🧠 brains |
| 🤝 Peace talks | heroic | 🥾 sensible, 👑 power, 🧠 brains |
| 🌙 Somebody stole the moon | heroic | ✨ showy, 👑 power, 🧠 brains |
| 💘 First date | mundane | ✨ showy, 😇 service, 🧠 brains |
| 🐈 Cat up a tree | mundane | 🥾 sensible, 😇 service, 💪 brawn |
| 👵 Old lady crossing the road | mundane | 🥾 sensible, 😇 service, 💪 brawn |
| 💼 Everyday job | mundane | 🥾 sensible, 👑 power, 🧠 brains |
| 🪛 Flat-pack wardrobe | mundane | 🥾 sensible, 👑 power, 🧠 brains |
| 🎂 Children's birthday party | mundane | ✨ showy, 😇 service, 💪 brawn |
| 🍗 Dinner with the in-laws | mundane | ✨ showy, 😇 service, 🧠 brains |
| 🅿️ The last parking space | mundane | 🥾 sensible, 👑 power, 💪 brawn |
| 🎲 Family board game night | mundane | ✨ showy, 👑 power, 🧠 brains |
| 🚗 Driving test | mundane | 🥾 sensible, 😇 service, 🧠 brains |
| 💒 Best friend's wedding | mundane | ✨ showy, 😇 service, 🧠 brains |
| 🛒 Self-service checkout | mundane | 🥾 sensible, 👑 power, 💪 brawn |
| 🏅 School sports day | mundane | ✨ showy, 👑 power, 💪 brawn |
| 🛂 Airport security | mundane | 🥾 sensible, 👑 power, 🧠 brains |
| 👶 Baby that will not sleep | mundane | 🥾 sensible, 😇 service, 🧠 brains |

## To find out by playing

* **Do people bluff**, or does each power have one obvious place to go?
* **Is there enough arguing?** If not, let the loser of a 2-1 battle object once
  per game and put one situation to a vote.
* **Do voters vote fairly**, or against whoever is in the lead?
* **Is the swap fair?** The second player to plan sees the first one's swap. The
  order of planning turns round every battle to even that out.

## The powers

### 👁️ Laser Eyes

*If looks could kill. They can.* **Style 6, Evil 6, Brains 1**

| Helps | Hinders |
|---|---|
| 🦖 **Alien dinosaurs**: Extinct again, medium rare. | 💘 **First date**: You checked that shave in a mirror. |
| 🤖 **Giant robot**: You drew a neat dotted line, then cut along it. | 🐈 **Cat up a tree**: The cat is fine. The tree is on fire. |
| 💘 **First date**: The closest shave of your life. | 🛂 **Airport security**: "Please put all sharp objects in the tray." Your eyes will not come out. |

### 🕊️ Flight

*The one everybody picks.* **Style 7, Evil 1, Brains 4**

| Helps | Hinders |
|---|---|
| 🐈 **Cat up a tree**: Eye to eye with the cat in seconds. | 🌋 **Volcano**: Ash cloud. All flights are cancelled. |
| 🌙 **Somebody stole the moon**: Somebody has to go up there and look. | 🛂 **Airport security**: You are a passenger, a pilot and a plane. That is three forms. |
| ☄️ **Asteroid**: You can actually get to it. | 🚗 **Driving test**: You may not go OVER the roundabout. |

### 🫥 Invisibility

*The other one everybody picks. We have questions.* **Style 3, Evil 6, Brains 5**

| Helps | Hinders |
|---|---|
| 🏦 **Bank robbery**: The robbers are being tripped up by nobody. | 👵 **Old lady crossing the road**: The drivers cannot see you either. |
| 🎲 **Family board game night**: You have seen everyone’s cards. | 💘 **First date**: They think they have been stood up. |
| 🎩 **Kidnapped mayor**: You walked in. You walked out. So did the mayor. | 💒 **Best friend's wedding**: There is a gap in every photo. |

### 💪 Super Strength

*Opens every jar. Breaks every jar.* **Style 4, Evil 2, Brains 1**

| Helps | Hinders |
|---|---|
| 🚂 **Runaway train**: Stand on track. Hold out hand. | 🪛 **Flat-pack wardrobe**: You snapped the tiny key. And the floor. |
| 🅿️ **The last parking space**: Pick the car up and post it in sideways. | 👵 **Old lady crossing the road**: You helped her across the road and into the next county. |
| 🐙 **Giant octopus**: Arm wrestling. Best of eight. | 👶 **Baby that will not sleep**: You patted its back. The burp broke a window. |

### 👟 Super Speed

*Already finished reading this.* **Style 6, Evil 2, Brains 2**

| Helps | Hinders |
|---|---|
| 🌊 **Flood**: The whole town evacuated, one piggyback at a time. | 👵 **Old lady crossing the road**: She does not do 700 miles an hour. |
| 💼 **Everyday job**: A week’s work done by 9.04. | 💘 **First date**: You finished pudding before they sat down. |
| 🏅 **School sports day**: You won, then put the cones away. | 🚗 **Driving test**: Eighty offences in nine seconds. |

### 🧠 Mind Reading

*You did NOT want to know that.* **Style 3, Evil 5, Brains 7**

| Helps | Hinders |
|---|---|
| 😈 **A slightly evil hero**: You know the plan, and the plan B. | 💘 **First date**: You also know what they think of your shirt. |
| 🎲 **Family board game night**: Every bluff is adorable. | 🍗 **Dinner with the in-laws**: Now you know what they REALLY think. |
| 💘 **First date**: You know just what they want to hear. | 👶 **Baby that will not sleep**: It is thinking one long scream. |

### 🍝 Stretchy Limbs

*Useful, but nobody wants the poster.* **Style 2, Evil 1, Brains 2**

| Helps | Hinders |
|---|---|
| 🐈 **Cat up a tree**: No ladder. No dignity either, but no ladder. | 🚂 **Runaway train**: You are now wound round all eight wheels. |
| 🅿️ **The last parking space**: One leg holds the space from three streets away. | 🦖 **Alien dinosaurs**: Spaghetti that screams. They love it. |
| 👶 **Baby that will not sleep**: You can rock the cot from your own bed. | 🐙 **Giant octopus**: Twelve limbs. One knot. |

### 🎭 Shape-Shifting

*Be anybody. Except, apparently, yourself.* **Style 6, Evil 7, Brains 5**

| Helps | Hinders |
|---|---|
| 😈 **A slightly evil hero**: Turn into their mum. Look disappointed. | 🍗 **Dinner with the in-laws**: You came as their daughter. She is also here. |
| 🎂 **Children's birthday party**: You are the pony. You are ALL the ponies. | 🏦 **Bank robbery**: You disguised yourself as a robber. You were arrested. |
| 🎩 **Kidnapped mayor**: Now there are two mayors. They let the annoying one go. | 🛂 **Airport security**: You do not match your passport. Nor does anyone. |

### ⏱️ Time Freeze

*Two minutes’ peace, whenever you like.* **Style 6, Evil 5, Brains 6**

| Helps | Hinders |
|---|---|
| ☄️ **Asteroid**: It can wait there until somebody has an idea. | 🌊 **Flood**: You unpaused it. It is still a flood. |
| 🚗 **Driving test**: Every junction is a chance to stop and think. | 🎂 **Children's birthday party**: You panicked and froze it. Now it will never be 4 o’clock. |
| 💣 **Ticking bomb**: One second left, for as long as you like. | 🎲 **Family board game night**: Everyone noticed your sudden fourteen hotels. |

### 🌀 Teleporting

*It’s not the journey, it’s the arrival.* **Style 7, Evil 2, Brains 5**

| Helps | Hinders |
|---|---|
| 🍗 **Dinner with the in-laws**: You left between the soup and the questions. | 🅿️ **The last parking space**: You arrived at once. The car is still at home. |
| 👵 **Old lady crossing the road**: Pop. Other side. She hardly spilled her tea. | 🚗 **Driving test**: You cannot pass if the examiner cannot find you. |
| 🛂 **Airport security**: You are already on the beach. | ☄️ **Asteroid**: You got there first. You forgot the space suit. |

### 🐾 Talking to Animals

*They never stop. Not even at night.* **Style 2, Evil 1, Brains 5**

| Helps | Hinders |
|---|---|
| 🐈 **Cat up a tree**: You negotiated. It cost a whole salmon. | 💘 **First date**: The lobster in the tank is begging you by name. |
| 🦖 **Alien dinosaurs**: They only wanted directions. | 👵 **Old lady crossing the road**: Her little dog has gossip. The lights have changed twice. |
| 🐙 **Giant octopus**: He is upset about the plastic bags. Fair enough. | 🅿️ **The last parking space**: You upset a seagull once. It knows your car. |

### ⛈️ Weather Control

*Finally, someone to blame.* **Style 7, Evil 6, Brains 3**

| Helps | Hinders |
|---|---|
| 🌋 **Volcano**: One monsoon, delivered. | 😈 **A slightly evil hero**: You hit them with lightning. They run on lightning. |
| 🎂 **Children's birthday party**: Sunshine for the bouncy castle, on request. | 🚂 **Runaway train**: Wind. Then leaves on the line. Your leaves. |
| 🏅 **School sports day**: Your lane has a tailwind. Theirs has hail. | 💒 **Best friend's wedding**: You got nervous. It is snowing on the bride. |

### ❄️ Ice Breath

*Minty, but dangerous.* **Style 5, Evil 3, Brains 1**

| Helps | Hinders |
|---|---|
| 🌋 **Volcano**: The world’s largest hot rock is now just a rock. | 👵 **Old lady crossing the road**: You have iced the road. She has a hip. |
| 🌊 **Flood**: Congratulations on the new ice rink. | 💘 **First date**: The first kiss needed a hairdryer. |
| 🧟 **Zombie outbreak**: Frozen, stacked and labelled. | 🚂 **Runaway train**: Frozen rails: exactly as fast, less steering. |

### 🧲 Magnetism

*Attractive to some.* **Style 6, Evil 6, Brains 2**

| Helps | Hinders |
|---|---|
| 🚂 **Runaway train**: It is a big metal thing. You are good at those. | 🎂 **Children's birthday party**: Nine children wear braces. You are now wearing nine children. |
| 🪛 **Flat-pack wardrobe**: All forty-one screws, to your hand, at once. | 🍗 **Dinner with the in-laws**: The cutlery came to you. So did Grandad’s new knee. |
| 🤖 **Giant robot**: It is made of metal. That was its first mistake. | ☄️ **Asteroid**: It is made of iron. It has sped up. |

### 🩹 Instant Healing

*Ouch. Never mind. Ouch. Never mind.* **Style 2, Evil 2, Brains 2**

| Helps | Hinders |
|---|---|
| 😈 **A slightly evil hero**: They will get tired before you do. | 💼 **Everyday job**: You can never, ever call in sick. |
| 🦖 **Alien dinosaurs**: Eaten twice, home for tea. | 🏦 **Bank robbery**: The robbers have found the perfect human shield. |
| 🧟 **Zombie outbreak**: Bitten nine times. Mildly annoyed. | ☄️ **Asteroid**: You will survive. Just you. Awkward. |

### 🦶 Giant Growth

*Trousers sold separately. Many, many trousers.* **Style 6, Evil 4, Brains 1**

| Helps | Hinders |
|---|---|
| ☄️ **Asteroid**: Catch it. Throw it back. | 🎩 **Kidnapped mayor**: You lifted the roof off to look. The mayor was holding on to it. |
| 🌊 **Flood**: Sit down. You are the dam. | 🅿️ **The last parking space**: You are now taking up nine spaces. |
| 🤖 **Giant robot**: Finally, somebody your own size. | 🏚️ **Haunted house**: You are wearing the porch as a hat. |

### 🐜 Shrinking

*Small problems, solved from the inside.* **Style 2, Evil 3, Brains 6**

| Helps | Hinders |
|---|---|
| 🪛 **Flat-pack wardrobe**: You climbed in and saw where peg C goes. | 🐈 **Cat up a tree**: You are now the size of a mouse. The cat came down. |
| 🍗 **Dinner with the in-laws**: You ate in peace behind the gravy boat. | 🎲 **Family board game night**: You have been moved to Go and may not leave. |
| 💣 **Ticking bomb**: You walked in and switched it off by hand. | 🏅 **School sports day**: Egg and spoon race. The egg won. |

### 👯 Self-Cloning

*You’ll never be lonely. You’ll never agree, either.* **Style 3, Evil 6, Brains 6**

| Helps | Hinders |
|---|---|
| 💼 **Everyday job**: One goes to work. The rest are at the beach. | 💘 **First date**: They prefer the third one. |
| 🌊 **Flood**: A sandbag chain, and every link is you. | 🛂 **Airport security**: Six of you. One passport. |
| 🎲 **Family board game night**: You win every vote about the rules. | 😈 **A slightly evil hero**: One of your clones is on their side. Which? |

### 👻 Ghosting

*You walk through walls. You never text back.* **Style 6, Evil 6, Brains 3**

| Helps | Hinders |
|---|---|
| 🏦 **Bank robbery**: The vault is a suggestion. | 🪛 **Flat-pack wardrobe**: Your hands passed through the shelf. Again. |
| 🦖 **Alien dinosaurs**: The jaws closed on nothing at all. | 🎂 **Children's birthday party**: Musical chairs: you fell through all of them. |
| 🏚️ **Haunted house**: The ghost thinks you are the new lodger. | 💒 **Best friend's wedding**: You handed the rings to the groom. Through the groom. |

### 📢 Sonic Scream

*Karaoke has banned you.* **Style 5, Evil 5, Brains 1**

| Helps | Hinders |
|---|---|
| 🅿️ **The last parking space**: Every car alarm went off. Every driver left. | 🌋 **Volcano**: You woke the one next door. |
| 🚂 **Runaway train**: The best emergency whistle there is. | 🐈 **Cat up a tree**: The cat is now up a taller tree. |
| 🏚️ **Haunted house**: You screamed first. It moved out. | 👶 **Baby that will not sleep**: It was asleep. Then you sneezed. |

### 😵‍💫 Mind Control

*You want to pick this card.* **Style 4, Evil 7, Brains 6**

| Helps | Hinders |
|---|---|
| 🏦 **Bank robbery**: The robbers have opened a savings account. | 🐈 **Cat up a tree**: It is a cat. It is controlling you. |
| 🅿️ **The last parking space**: They gave you the space, and their car. | 🤖 **Giant robot**: No mind to control. That was the whole plan. |
| 🤝 **Peace talks**: Everybody agrees with you. Everybody must. | 🍗 **Dinner with the in-laws**: You told them to love you. They have moved in. |

### 🖐️ Sticky Hands

*Climbs walls. Cannot put down a crisp packet.* **Style 1, Evil 2, Brains 2**

| Helps | Hinders |
|---|---|
| 🐈 **Cat up a tree**: Straight up the trunk, no rope. | 🪛 **Flat-pack wardrobe**: You are now part of the wardrobe. |
| 🐙 **Giant octopus**: It has suckers. Now so do you. | 🎲 **Family board game night**: You must play a card. The card disagrees. |
| 🏅 **School sports day**: Nobody has ever held a baton so well. | 🛒 **Self-service checkout**: Unexpected hand in the bagging area. |

### 👃 Super Smell

*A gift. A terrible, terrible gift.* **Style 1, Evil 1, Brains 4**

| Helps | Hinders |
|---|---|
| 🌋 **Volcano**: You smelled it coming on Tuesday. | 🎂 **Children's birthday party**: Thirty children. At least one accident. |
| 🍗 **Dinner with the in-laws**: You saved the chicken with a minute to spare. | 💼 **Everyday job**: Somebody microwaved fish. In 2019. |
| 🎩 **Kidnapped mayor**: You followed the trail of gravy and fear. | 👶 **Baby that will not sleep**: You knew about the nappy before the baby did. |

### 🐦 Pigeon Army

*Ten million soldiers. Zero plans.* **Style 2, Evil 6, Brains 2**

| Helps | Hinders |
|---|---|
| 👵 **Old lady crossing the road**: She has bread. They would die for her. Traffic stops. | 🐈 **Cat up a tree**: You brought the cat a buffet. |
| 🅿️ **The last parking space**: The other car can no longer be seen under it all. | 🦖 **Alien dinosaurs**: You brought the dinosaurs a buffet. |
| ☄️ **Asteroid**: Ten million pigeons, one good shove. | 💒 **Best friend's wedding**: They had ordered twelve white doves. |

### 🔥 Fire Hands

*Do not clap.* **Style 6, Evil 5, Brains 1**

| Helps | Hinders |
|---|---|
| 🧟 **Zombie outbreak**: Toasted on both sides. | 🪛 **Flat-pack wardrobe**: It was a wardrobe. Now it is a warm evening. |
| 🐙 **Giant octopus**: Calamari for the whole town. | 🚂 **Runaway train**: It is now a runaway train that is on fire. |
| 🎂 **Children's birthday party**: Perfect marshmallows for thirty. | 💣 **Ticking bomb**: Step away from the bomb. Please. |

### 🩻 X-Ray Vision

*Nobody gives you presents any more.* **Style 3, Evil 4, Brains 6**

| Helps | Hinders |
|---|---|
| 💣 **Ticking bomb**: It is the green wire. You can SEE it is the green wire. | 🐙 **Giant octopus**: Three hearts, nine brains and a bicycle. You feel unwell. |
| 🛂 **Airport security**: You told them what is in every bag. They gave you a job. | 💒 **Best friend's wedding**: You will never unsee Uncle Roy. |
| 🎲 **Family board game night**: Cards only have one side, as far as you know. | 🎂 **Children's birthday party**: You said what was in every present. Loudly. |

### 🥄 Telekinesis

*You have not got up to fetch anything since 2011.* **Style 6, Evil 5, Brains 6**

| Helps | Hinders |
|---|---|
| 🪛 **Flat-pack wardrobe**: It built itself while you had tea. | 🏚️ **Haunted house**: Things are floating about. Everyone is looking at you. |
| 🌙 **Somebody stole the moon**: You pulled it back. Mind the tide. | 🍗 **Dinner with the in-laws**: You passed the potatoes. Nobody had touched the potatoes. |
| 🛒 **Self-service checkout**: Scanned, packed and paid. No hands. | 🏅 **School sports day**: The ball went in nine times. You were on the bench. |

### 🔮 Seeing the Future

*You knew it would say that.* **Style 5, Evil 3, Brains 7**

| Helps | Hinders |
|---|---|
| ☄️ **Asteroid**: You booked that day off. | 💘 **First date**: You know how it ends. It ends on a Thursday. |
| 💒 **Best friend's wedding**: You know which joke will fail. | 🤝 **Peace talks**: "You will all be at war by June" did not help. |
| 🚗 **Driving test**: You braked for a cyclist who has not left home yet. | 🎲 **Family board game night**: Nobody will play with you. You knew that. |

### 🧰 Expensive Gadgets

*Your real super power is money.* **Style 6, Evil 6, Brains 6**

| Helps | Hinders |
|---|---|
| 🤖 **Giant robot**: You bought the company that makes it. | 💼 **Everyday job**: The staff car park was not built for your tank. |
| 🌙 **Somebody stole the moon**: You made the thief an offer. | 🛒 **Self-service checkout**: It does not take gold bars. |
| 🏦 **Bank robbery**: It is your bank. | 🐈 **Cat up a tree**: Drone, net, grappling hook. The cat has a lawyer. |

### 🫧 Force Field

*Personal space, enforced.* **Style 4, Evil 1, Brains 3**

| Helps | Hinders |
|---|---|
| 🚗 **Driving test**: You cannot hit anything. You can only bounce. | 🅿️ **The last parking space**: You fit. The bubble does not. |
| 💣 **Ticking bomb**: You put it in a bubble. It went "pop". | 🍗 **Dinner with the in-laws**: Grandma’s hug bounced off. She will mention it for years. |
| 👵 **Old lady crossing the road**: The cars bounce off. She waves. | 🏅 **School sports day**: Nobody can pass you the baton. |

### 😘 Irresistible Charm

*You could read out this card and they would clap.* **Style 7, Evil 6, Brains 5**

| Helps | Hinders |
|---|---|
| 💘 **First date**: It is going well. It always goes well. | 🧟 **Zombie outbreak**: Now they want you for your brains AND your looks. |
| 🤝 **Peace talks**: They have named the peace after you. | 🤖 **Giant robot**: It has no feelings. You have checked twice. |
| 🍗 **Dinner with the in-laws**: They would like to swap you for their own child. | 💼 **Everyday job**: Nobody is working. They are all just looking. |

### 🌿 Plant Control

*Speaks fluent hedge.* **Style 4, Evil 1, Brains 6**

| Helps | Hinders |
|---|---|
| 🐈 **Cat up a tree**: The tree put the cat down. | 🪛 **Flat-pack wardrobe**: The planks remembered that they were trees. |
| 🌊 **Flood**: A forest in the high street, drinking. | 😈 **A slightly evil hero**: They have brought a strimmer. |
| 💒 **Best friend's wedding**: The flowers learned a dance. | 🌙 **Somebody stole the moon**: Nothing grows in space. You checked. Slowly. |

### 🕳️ Super Digging

*Part hero, part mole.* **Style 2, Evil 3, Brains 1**

| Helps | Hinders |
|---|---|
| 🌋 **Volcano**: You gave the lava somewhere else to go. | 🅿️ **The last parking space**: There is no longer a space. There is a pit. |
| 🎩 **Kidnapped mayor**: You came up through the cell floor. | 🏅 **School sports day**: Long jump: you landed in Australia. |
| 🦖 **Alien dinosaurs**: One big hole. One big surprise. | 🛂 **Airport security**: They asked how you got in. You pointed at the floor. |

### 🧁 Superhuman Baking

*Armed with buns.* **Style 3, Evil 1, Brains 5**

| Helps | Hinders |
|---|---|
| 🎂 **Children's birthday party**: A cake shaped like whatever they shout. | 🧟 **Zombie outbreak**: They do not want cake. You did ask. |
| 🤝 **Peace talks**: Nobody starts a war with a scone in their mouth. | 🤖 **Giant robot**: You offered it a bun. It deleted the bun. |
| 🍗 **Dinner with the in-laws**: They asked for the recipe. You have won. | 🏦 **Bank robbery**: You baked the robbers a cake. It had a file in it. |

### 🧛 Vampire Powers

*Dramatic, pale, terrible at brunch.* **Style 6, Evil 7, Brains 4**

| Helps | Hinders |
|---|---|
| 🏚️ **Haunted house**: You know the owner. He is a cousin. | 💼 **Everyday job**: Nine to five is mostly daylight. |
| 🧟 **Zombie outbreak**: The dead do not bite the dead. It is rude. | 🍗 **Dinner with the in-laws**: It is garlic chicken. |
| 👶 **Baby that will not sleep**: You are up all night anyway. | 🏅 **School sports day**: Sports DAY. |

### 😡 Losing Your Temper

*You will like it when they are angry. They will not.* **Style 5, Evil 6, Brains 1**

| Helps | Hinders |
|---|---|
| 🤖 **Giant robot**: It is breakable, and you are very cross. | 🤝 **Peace talks**: The table is in two halves. So is the treaty. |
| 🏦 **Bank robbery**: They tried to push in front of you. | 🎲 **Family board game night**: The board has been flipped. So has the house. |
| 🏅 **School sports day**: You won the tug-of-war against a tree. | 🚗 **Driving test**: Somebody beeped. |

### 🥱 Very Boring Voice

*Sends anyone to sleep. Anyway, as we were say* **Style 1, Evil 3, Brains 4**

| Helps | Hinders |
|---|---|
| 👶 **Baby that will not sleep**: Two words in. Gone. | 💒 **Best friend's wedding**: Your speech was so moving that nobody moved. |
| 🦖 **Alien dinosaurs**: You explained mortgages. They curled up. | 🚗 **Driving test**: The examiner is snoring. So are you. |
| 🏦 **Bank robbery**: The robbers are having a lovely nap. | 🎩 **Kidnapped mayor**: You rang to negotiate. The mayor fell asleep as well. |

### 🍀 Ridiculous Luck

*No plan, no skill, no problem.* **Style 6, Evil 2, Brains 1**

| Helps | Hinders |
|---|---|
| 💣 **Ticking bomb**: You cut a wire. Any wire. | 🛒 **Self-service checkout**: You are the millionth customer. The confetti will not stop. |
| 🎲 **Family board game night**: Six. Six. Six. Six. Sorry. Six. | 🏚️ **Haunted house**: You found a lucky coin. It was HIS lucky coin. |
| ☄️ **Asteroid**: It sneezed and missed. | 🌙 **Somebody stole the moon**: You found a moon! It is somebody else’s moon. |

### 📟 Machine Whisperer

*Has never needed the manual.* **Style 2, Evil 3, Brains 7**

| Helps | Hinders |
|---|---|
| 🤖 **Giant robot**: Nobody had ever asked how its day was. | 🎩 **Kidnapped mayor**: The only gang in town with no gadgets at all. |
| 🛒 **Self-service checkout**: You and the till go way back. | 💼 **Everyday job**: You work for the printer now. |
| 🚂 **Runaway train**: You had a quiet word. It has decided to stop. | 👶 **Baby that will not sleep**: The baby monitor will not stop gossiping. |

### 🎇 Dramatic Sparkles

*All style. There is no substance. We checked.* **Style 7, Evil 2, Brains 2**

| Helps | Hinders |
|---|---|
| 🎂 **Children's birthday party**: The best day of thirty small lives. | 🏦 **Bank robbery**: The robbers got away, looking fabulous. |
| 💒 **Best friend's wedding**: The first dance got a standing ovation from the cake. | 🌊 **Flood**: It is now a glitter flood. It will never be clean. |
| 🏚️ **Haunted house**: It is hard to be scary while covered in glitter. | 💣 **Ticking bomb**: It is still a bomb. It looks amazing. |

### 💇 Perfect Hair

*That is it. That is the whole power.* **Style 7, Evil 4, Brains 1**

| Helps | Hinders |
|---|---|
| 💘 **First date**: They have forgotten their own name. | 🐙 **Giant octopus**: Sea water. In the HAIR. You have gone home. |
| 🏅 **School sports day**: You came ninth, in slow motion. Everyone cheered. | 🌋 **Volcano**: Ash. In the HAIR. |
| 🛂 **Airport security**: The only good passport photo in history. | 🚗 **Driving test**: You used the mirror. Not for driving. |

### 🍮 Endless Custard

*It comes out of your sleeves. Do not ask.* **Style 2, Evil 2, Brains 1**

| Helps | Hinders |
|---|---|
| 🚂 **Runaway train**: It hit nine tonnes of custard and stopped. | 🪛 **Flat-pack wardrobe**: Peg C is in there somewhere. |
| 🤖 **Giant robot**: There is custard in its circuits. It is warm and sad. | 🌊 **Flood**: You have added a second flood. |
| 🧟 **Zombie outbreak**: They are up to their knees, and quite like it. | 💒 **Best friend's wedding**: The dress was white. Now it is vanilla. |

### 💀 Raising the Dead

*Great for reunions.* **Style 5, Evil 7, Brains 5**

| Helps | Hinders |
|---|---|
| 🧟 **Zombie outbreak**: They are on your side. They always were. | 🦖 **Alien dinosaurs**: You have now raised the other dinosaurs as well. |
| 🏚️ **Haunted house**: You introduced the ghost to his mum. He is behaving. | 👵 **Old lady crossing the road**: Her late husband would like a word. In the road. |
| 🤝 **Peace talks**: You invited everyone who died in the last war. Point made. | 🎂 **Children's birthday party**: You brought the hamster back. It is not the same hamster. |

### 🪄 Grand Illusions

*None of this is real. Including the wallet.* **Style 7, Evil 5, Brains 6**

| Helps | Hinders |
|---|---|
| 🌙 **Somebody stole the moon**: You put up a pretend one. Nobody has noticed. | 🪛 **Flat-pack wardrobe**: It looks perfect. Do not put anything in it. |
| 😈 **A slightly evil hero**: They have been punching a cardboard you for an hour. | 🐈 **Cat up a tree**: The cat was not fooled. The cat is never fooled. |
| 🐙 **Giant octopus**: It is hugging a boat that is not there. | 🌊 **Flood**: You made the water look like carpet. That was worse. |

### 🔦 Truth Ray

*Honestly? You have looked better.* **Style 4, Evil 4, Brains 7**

| Helps | Hinders |
|---|---|
| 🎩 **Kidnapped mayor**: The first guard told you where, why, and about his mum. | 🤝 **Peace talks**: Everybody has now said what they really think. |
| 💼 **Everyday job**: The meeting ended in one honest minute. | 😈 **A slightly evil hero**: You asked if they were evil. They said yes. Now what? |
| 🛒 **Self-service checkout**: Those are not "loose carrots", Sandra. Next! | 💒 **Best friend's wedding**: "Does anyone object?" Eleven people did. |

### 🧘 Endless Patience

*We will wait.* **Style 2, Evil 1, Brains 6**

| Helps | Hinders |
|---|---|
| 👵 **Old lady crossing the road**: She told you her life story. You asked for part two. | 🚂 **Runaway train**: You are sure that it will stop in its own time. |
| 👶 **Baby that will not sleep**: 3 a.m. 4 a.m. 5 a.m. Om. | 💣 **Ticking bomb**: You said there was no rush. There was a rush. |
| 🚗 **Driving test**: You let everybody go first. Everybody. | 🅿️ **The last parking space**: "After you." "No, after you." |

### 🪐 Gravity Switch

*What goes up is now your fault.* **Style 7, Evil 3, Brains 6**

| Helps | Hinders |
|---|---|
| 🚂 **Runaway train**: It floated off the rails, quite gently. | 👵 **Old lady crossing the road**: She is across the road. And up. |
| 🌙 **Somebody stole the moon**: You let go of everything else until it came back. | 🎂 **Children's birthday party**: The cake is on the ceiling. So are the children. |
| 🏅 **School sports day**: High jump: still going. | 🛒 **Self-service checkout**: The bagging area is empty. The bags are on the roof. |

### 🐝 Commanding Bees

*They would like to speak to the manager.* **Style 3, Evil 6, Brains 2**

| Helps | Hinders |
|---|---|
| 🏦 **Bank robbery**: Hands up. Then hands everywhere. | 🎂 **Children's birthday party**: "Who wants to see my bees?" was the wrong question. |
| 🅿️ **The last parking space**: The other driver left the car, the keys and a shoe. | 🏚️ **Haunted house**: You cannot sting a ghost. The bees are upset. |
| 🎩 **Kidnapped mayor**: The guards ran. So did the mayor. Job done. | 🚗 **Driving test**: There is a bee in the car. There are nine thousand. |

### 🦾 Extra Arms

*Many hands make light work. All yours.* **Style 2, Evil 2, Brains 3**

| Helps | Hinders |
|---|---|
| 🪛 **Flat-pack wardrobe**: Six hands, one screwdriver, no tears. | 🛂 **Airport security**: "Raise your arms, please. ALL your arms." |
| 🐙 **Giant octopus**: At last, a fair fight. | 💼 **Everyday job**: Nobody believes that it is a thick cardigan. |
| 🛒 **Self-service checkout**: Scan, pack, pay, wave. | 🚗 **Driving test**: You signalled left, right and something rude. |

### 🐠 Water Breathing

*Very useful, when it is wet.* **Style 3, Evil 1, Brains 3**

| Helps | Hinders |
|---|---|
| 🌊 **Flood**: You did the rescue and a bit of shopping. | 🌋 **Volcano**: Wrong kind of liquid. |
| 🐙 **Giant octopus**: You went down and talked it over at his place. | 🌙 **Somebody stole the moon**: No water up there. No air either, it turns out. |
| 🎂 **Children's birthday party**: Apple bobbing champion, eleven years running. | 🧟 **Zombie outbreak**: The sea is safe. The zombies are not in the sea. |
