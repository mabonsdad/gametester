# Super, Probably

A card game for 1-4 players that settles the big questions: which super hero
would win, and would you rather fly or be invisible? (Working title.)

Everything lives in `static/js/heroes.js`: 24 powers, 16 situations and the
sample project (New project → "Super, Probably"). The rules are in the project.

* Each **power** has a Cool score and an Evil score out of 7, three situations it
  **helps** and three it **hinders**, with the reason, which is ammunition for
  the argument.
* The 16 **situations** are shared: each one helps at least 3 powers and hinders
  at least 3. Seven are heroic, nine are mundane.
* Two powers are **double-edged** (Laser Eyes and Mind Reading on a first date):
  the same situation is on both lists, so it counts for nothing.

## How a battle is decided

Each hero has three powers and uses all of them: +1 for each one the situation
helps, -1 for each one it hinders, and +1 for the better **style**. The higher
score wins. In a draw both players argue their case and the others vote.

Style is what makes Cool and Evil matter, and stops either being simply good:

| Style | Gets +1 | Situations |
|---|---|---|
| Cool | highest total Cool | Volcano, Alien dinosaurs, Asteroid, First date |
| Uncool | lowest total Cool (blend in!) | Everyday job, Flat-pack wardrobe, Children's birthday party, Dinner with the in-laws |
| Good | lowest total Evil | Flood, Runaway train, Cat up a tree, Old lady crossing the road |
| Evil | highest total Evil | A slightly evil hero, Bank robbery, The last parking space, Family board game night |

## Balance

`node tools/hero_balance.mjs` plays 200,000 battles between random heroes. Now:
20% of battles are draws, and every power wins between 48% and 52% of decided
battles. Run it again after changing a power. `--table` prints the list below
and `--json` prints the project for Import JSON.

## To find out by playing

* **Is there enough arguing?** One battle in five is about two votes in a
  four-player game. If that is too few, let a battle won by only 1 go to a vote too.
* **Do voters vote fairly**, or against whoever is in the lead?
* **Is the swap fun?** Players see the situation before using it.
* **Do later builders gain** from seeing the earlier heroes? If so, build in
  secret and reveal together.
* AI seats run a whole battle on their own turn and cannot vote out of turn, so
  draws need people (or the designer) to be a fair test.

## The powers

### 👁️ Laser Eyes

*If looks could kill. They can.* **Cool 6/7, Evil 4/7**

| Helps | Hinders |
|---|---|
| 🦖 **Alien dinosaurs**: Extinct again, medium rare. | 💘 **First date**: You checked that shave in a mirror. |
| 🏦 **Bank robbery**: The getaway car no longer has tyres. | 🐈 **Cat up a tree**: The cat is fine. The tree is on fire. |
| 💘 **First date**: The closest shave of your life. | 🎂 **Children's birthday party**: You lit the candles, the cake and a balloon animal. |

### 🕊️ Flight

*The one everybody picks.* **Cool 7/7, Evil 1/7**

| Helps | Hinders |
|---|---|
| 🐈 **Cat up a tree**: Eye to eye with the cat in seconds. | 🌋 **Volcano**: Ash cloud. All flights are cancelled. |
| 🌊 **Flood**: Rooftop pick-ups, no wet socks. | 🏦 **Bank robbery**: Low ceiling. Very low ceiling. |
| ☄️ **Asteroid**: You can actually get to it. | 💼 **Everyday job**: "How was your commute?" You have bugs in your teeth. |

### 🫥 Invisibility

*The other one everybody picks. We have questions.* **Cool 5/7, Evil 5/7**

| Helps | Hinders |
|---|---|
| 🏦 **Bank robbery**: The robbers are being tripped up by nobody. | 👵 **Old lady crossing the road**: The drivers cannot see you either. |
| 🦖 **Alien dinosaurs**: They hunt by sight. Probably. | 💼 **Everyday job**: Marked absent every day since March. |
| 🎲 **Family board game night**: You have seen everyone’s cards. | 💘 **First date**: They think they have been stood up. |

### 💪 Super Strength

*Opens every jar. Breaks every jar.* **Cool 5/7, Evil 2/7**

| Helps | Hinders |
|---|---|
| 🚂 **Runaway train**: Stand on track. Hold out hand. | 🪛 **Flat-pack wardrobe**: You snapped the tiny key. And the floor. |
| 🌋 **Volcano**: Put a smaller mountain in it. | 👵 **Old lady crossing the road**: You helped her across the road and into the next county. |
| 🅿️ **The last parking space**: Pick the car up and post it in sideways. | 😈 **A slightly evil hero**: They are strong too. The city now needs a new city. |

### 👟 Super Speed

*Already finished reading this.* **Cool 6/7, Evil 2/7**

| Helps | Hinders |
|---|---|
| 🚂 **Runaway train**: Overtake it, clear the track, buy a coffee. | 👵 **Old lady crossing the road**: She does not do 700 miles an hour. |
| 🌊 **Flood**: The whole town evacuated, one piggyback at a time. | 💘 **First date**: You finished pudding before they sat down. |
| 💼 **Everyday job**: A week’s work done by 9.04. | 🎲 **Family board game night**: You took your turn. And everyone else’s. |

### 🧠 Mind Reading

*You did NOT want to know that.* **Cool 4/7, Evil 5/7**

| Helps | Hinders |
|---|---|
| 😈 **A slightly evil hero**: You know the plan, and the plan B. | 💘 **First date**: You also know what they think of your shirt. |
| 🎲 **Family board game night**: Every bluff is adorable. | 🍗 **Dinner with the in-laws**: Now you know what they REALLY think. |
| 💘 **First date**: You know just what they want to hear. | 💼 **Everyday job**: Forty inner voices in one meeting. All are bored. |

### 🍝 Stretchy Limbs

*Useful, but nobody wants the poster.* **Cool 2/7, Evil 1/7**

| Helps | Hinders |
|---|---|
| 🐈 **Cat up a tree**: No ladder. No dignity either, but no ladder. | 🚂 **Runaway train**: You are now wound round all eight wheels. |
| 🅿️ **The last parking space**: One leg holds the space from three streets away. | 🦖 **Alien dinosaurs**: Spaghetti that screams. They love it. |
| 🪛 **Flat-pack wardrobe**: You can hold both ends AND the instructions. | 🌋 **Volcano**: You went like cheese on toast. |

### 🎭 Shape-Shifting

*Be anybody. Except, apparently, yourself.* **Cool 5/7, Evil 5/7**

| Helps | Hinders |
|---|---|
| 😈 **A slightly evil hero**: Turn into their mum. Look disappointed. | 🐈 **Cat up a tree**: You panicked and became a dog. |
| 🎂 **Children's birthday party**: You are the pony. You are ALL the ponies. | 🍗 **Dinner with the in-laws**: You came as their daughter. She is also here. |
| 💘 **First date**: You are exactly their type. Literally. | 🏦 **Bank robbery**: You disguised yourself as a robber. You were arrested. |

### ⏱️ Time Freeze

*Two minutes’ peace, whenever you like.* **Cool 7/7, Evil 4/7**

| Helps | Hinders |
|---|---|
| ☄️ **Asteroid**: It can wait there until somebody has an idea. | 🌊 **Flood**: You unpaused it. It is still a flood. |
| 💼 **Everyday job**: Nap. Unfreeze. Look busy. | 🎂 **Children's birthday party**: You panicked and froze it. Now it will never be 4 o’clock. |
| 💘 **First date**: Pause, think of something witty, resume. | 🎲 **Family board game night**: Everyone noticed your sudden fourteen hotels. |

### 🌀 Teleporting

*It’s not the journey, it’s the arrival.* **Cool 6/7, Evil 3/7**

| Helps | Hinders |
|---|---|
| 🏦 **Bank robbery**: You were in the vault before they were. | 🅿️ **The last parking space**: You arrived at once. The car is still at home. |
| 🍗 **Dinner with the in-laws**: You left between the soup and the questions. | 🌋 **Volcano**: You were out by six feet. Down. |
| 👵 **Old lady crossing the road**: Pop. Other side. She hardly spilled her tea. | ☄️ **Asteroid**: You got there first. You forgot the space suit. |

### 🐾 Talking to Animals

*They never stop. Not even at night.* **Cool 3/7, Evil 1/7**

| Helps | Hinders |
|---|---|
| 🐈 **Cat up a tree**: You negotiated. It cost a whole salmon. | 💘 **First date**: The lobster in the tank is begging you by name. |
| 🦖 **Alien dinosaurs**: They only wanted directions. | 👵 **Old lady crossing the road**: Her little dog has gossip. The lights have changed twice. |
| 🍗 **Dinner with the in-laws**: Their dog has put in a good word for you. | 🅿️ **The last parking space**: You upset a seagull once. It knows your car. |

### ⛈️ Weather Control

*Finally, someone to blame.* **Cool 6/7, Evil 5/7**

| Helps | Hinders |
|---|---|
| 🌋 **Volcano**: One monsoon, delivered. | 😈 **A slightly evil hero**: You hit them with lightning. They run on lightning. |
| 🌊 **Flood**: You just turned the rain off. | 🚂 **Runaway train**: Wind. Then leaves on the line. Your leaves. |
| 🎂 **Children's birthday party**: Sunshine for the bouncy castle, on request. | 🅿️ **The last parking space**: Your personal raincloud has filled the convertible. |

### ❄️ Ice Breath

*Minty, but dangerous.* **Cool 4/7, Evil 3/7**

| Helps | Hinders |
|---|---|
| 🌋 **Volcano**: The world’s largest hot rock is now just a rock. | 👵 **Old lady crossing the road**: You have iced the road. She has a hip. |
| 🌊 **Flood**: Congratulations on the new ice rink. | 💘 **First date**: The first kiss needed a hairdryer. |
| 🎂 **Children's birthday party**: Unlimited ice cream. You are a god to them. | 🚂 **Runaway train**: Frozen rails: exactly as fast, less steering. |

### 🧲 Magnetism

*Attractive to some.* **Cool 5/7, Evil 6/7**

| Helps | Hinders |
|---|---|
| 🚂 **Runaway train**: It is a big metal thing. You are good at those. | 🎂 **Children's birthday party**: Nine children wear braces. You are now wearing nine children. |
| 🪛 **Flat-pack wardrobe**: All forty-one screws, to your hand, at once. | 🍗 **Dinner with the in-laws**: The cutlery came to you. So did Grandad’s new knee. |
| 👵 **Old lady crossing the road**: You slid every car politely out of her way. | ☄️ **Asteroid**: It is made of iron. It has sped up. |

### 🩹 Instant Healing

*Ouch. Never mind. Ouch. Never mind.* **Cool 4/7, Evil 2/7**

| Helps | Hinders |
|---|---|
| 😈 **A slightly evil hero**: They will get tired before you do. | 💼 **Everyday job**: You can never, ever call in sick. |
| 🦖 **Alien dinosaurs**: Eaten twice, home for tea. | 🏦 **Bank robbery**: The robbers have found the perfect human shield. |
| 🪛 **Flat-pack wardrobe**: Hammer, thumb, no problem. | ☄️ **Asteroid**: You will survive. Just you. Awkward. |

### 🦶 Giant Growth

*Trousers sold separately. Many, many trousers.* **Cool 5/7, Evil 4/7**

| Helps | Hinders |
|---|---|
| ☄️ **Asteroid**: Catch it. Throw it back. | 🐈 **Cat up a tree**: The cat has fled up your nose. |
| 🌊 **Flood**: Sit down. You are the dam. | 🚂 **Runaway train**: You trod on the line. And the train. |
| 🌋 **Volcano**: You sat on it. Briefly, but it worked. | 🅿️ **The last parking space**: You are now taking up nine spaces. |

### 🐜 Shrinking

*Small problems, solved from the inside.* **Cool 3/7, Evil 3/7**

| Helps | Hinders |
|---|---|
| 🪛 **Flat-pack wardrobe**: You climbed in and saw where peg C goes. | 🐈 **Cat up a tree**: You are now the size of a mouse. The cat came down. |
| 🍗 **Dinner with the in-laws**: You ate in peace behind the gravy boat. | 🦖 **Alien dinosaurs**: Previously lunch. Now a crumb. |
| 💼 **Everyday job**: There is a lovely bed in the stationery drawer. | 🎲 **Family board game night**: You have been moved to Go and may not leave. |

### 👯 Self-Cloning

*You’ll never be lonely. You’ll never agree, either.* **Cool 4/7, Evil 5/7**

| Helps | Hinders |
|---|---|
| 💼 **Everyday job**: One goes to work. The rest are at the beach. | 💘 **First date**: They prefer the third one. |
| 🌊 **Flood**: A sandbag chain, and every link is you. | 🍗 **Dinner with the in-laws**: Six of you. Four potatoes. |
| 🎲 **Family board game night**: You win every vote about the rules. | 😈 **A slightly evil hero**: One of your clones is on their side. Which? |

### 👻 Ghosting

*You walk through walls. You never text back.* **Cool 5/7, Evil 4/7**

| Helps | Hinders |
|---|---|
| 🏦 **Bank robbery**: The vault is a suggestion. | ☄️ **Asteroid**: It passed right through you, and on to Wales. |
| 🦖 **Alien dinosaurs**: The jaws closed on nothing at all. | 🪛 **Flat-pack wardrobe**: Your hands passed through the shelf. Again. |
| 😈 **A slightly evil hero**: Every punch goes straight through. | 🎂 **Children's birthday party**: Musical chairs: you fell through all of them. |

### 📢 Sonic Scream

*Karaoke has banned you.* **Cool 3/7, Evil 4/7**

| Helps | Hinders |
|---|---|
| 😈 **A slightly evil hero**: It is hard to monologue over. | 🌋 **Volcano**: You woke the one next door. |
| 🅿️ **The last parking space**: Every car alarm went off. Every driver left. | 🐈 **Cat up a tree**: The cat is now up a taller tree. |
| 🚂 **Runaway train**: The best emergency whistle there is. | 🍗 **Dinner with the in-laws**: You sneezed. They have no windows. |

### 😵‍💫 Mind Control

*You want to pick this card.* **Cool 4/7, Evil 7/7**

| Helps | Hinders |
|---|---|
| 🏦 **Bank robbery**: The robbers have opened a savings account. | 🐈 **Cat up a tree**: It is a cat. It is controlling you. |
| 🅿️ **The last parking space**: They gave you the space, and their car. | ☄️ **Asteroid**: Rocks do not take suggestions. |
| 🎲 **Family board game night**: Aunt Carol insists that you win. | 🍗 **Dinner with the in-laws**: You told them to love you. They have moved in. |

### 🖐️ Sticky Hands

*Climbs walls. Cannot put down a crisp packet.* **Cool 2/7, Evil 2/7**

| Helps | Hinders |
|---|---|
| 🐈 **Cat up a tree**: Straight up the trunk, no rope. | 🪛 **Flat-pack wardrobe**: You are now part of the wardrobe. |
| 🚂 **Runaway train**: You cannot fall off, even if you would like to. | 🎲 **Family board game night**: You must play a card. The card disagrees. |
| 🎂 **Children's birthday party**: Pass the parcel ended the moment it reached you. | 👵 **Old lady crossing the road**: You took her arm. You still have her arm. |

### 👃 Super Smell

*A gift. A terrible, terrible gift.* **Cool 1/7, Evil 1/7**

| Helps | Hinders |
|---|---|
| 🌋 **Volcano**: You smelled it coming on Tuesday. | 🎂 **Children's birthday party**: Thirty children. At least one accident. |
| 😈 **A slightly evil hero**: You tracked them by their aftershave. | 🌊 **Flood**: That is not just river water. |
| 🍗 **Dinner with the in-laws**: You saved the chicken with a minute to spare. | 💼 **Everyday job**: Somebody microwaved fish. In 2019. |

### 🐦 Pigeon Army

*Ten million soldiers. Zero plans.* **Cool 1/7, Evil 6/7**

| Helps | Hinders |
|---|---|
| 👵 **Old lady crossing the road**: She has bread. They would die for her. Traffic stops. | 🐈 **Cat up a tree**: You brought the cat a buffet. |
| 🅿️ **The last parking space**: The other car can no longer be seen under it all. | 🦖 **Alien dinosaurs**: You brought the dinosaurs a buffet. |
| ☄️ **Asteroid**: Ten million pigeons, one good shove. | 🌊 **Flood**: Pigeons do not swim. Nobody told the pigeons. |
