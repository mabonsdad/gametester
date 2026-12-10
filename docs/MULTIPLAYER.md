# Online play with several people: review and plan

Goal: several human testers, each on their own device, join the same game,
each seeing the table and only what their seat may see (their hand, their
secret Night sets), with bots filling any other seats. Players gather in a
**room**: a waiting area where seats are filled before the game starts.

This document reviews the code as it stands (December 2026) with that goal
in mind, compares ways to build it and what each costs to run, recommends
one, and breaks it into phases.

Rooms are an **extra** for games that get past the basic stage. The
single-player player view (you against bots, in your browser) stays exactly
as it is and remains the default way to test a game.

---

## 1. Review of the current code

### What is already in good shape for this

* **The engine is pure and portable.** `static/js/engine.js` (plus `sets.js`,
  `expr.js`, `model.js`) uses no browser APIs. It already runs under Node
  in the tests. State changes only through `apply(project, st, action)`, and
  `checkAction` / `legalMoves(project, st, pid)` say what a seat may do. That
  is exactly what a game server needs.
* **Visibility is already modelled.** `isVisibleTo(project, st, uid, pid)`
  decides what each seat may see: hands, secret zones, the Foresight Spirit's reserve
  card. Log entries carry both `text` and a redacted `publicText`. So
  per-seat views can be cut from the full state rather than re-modelled.
* **Seeded and replayable.** Games have a seed. The log plus the seed
  describe a game, so it can be stored and analysed afterwards (the balance
  tool and the session analysis rely on this).
* **Bots are engine functions.** `setsBotTurn` (Basic/Mean) and
  `randomSetsTurn` (Random) take a state and a seat and return actions, so
  they can run anywhere the engine runs.
* **Share links already exist.** They give a tester access to one project
  with no login, a daily limit, and saved sessions. Rooms can hang off a
  share link in the same way.
* **Background work on Lambda is solved.** `backend/jobs.py` runs slow AI
  calls by having the function invoke itself asynchronously, and the browser
  polls for the result. Room bots that call Claude can reuse this.

### What gets in the way

1. **The browser owns the game.** In the player view (`static/js/player.js`)
   the whole state, `st`, lives in the page. Every action is applied
   locally and the full session (state, log and telemetry) is saved to the
   server after each move. Nothing on the server knows whose turn it is or
   checks a move. For several people, one authority must hold the state.
2. **Every browser holds every card.** The full state includes all hands and
   the deck order. With several humans, sending it to each player would let
   anyone open the developer tools and see the other hands. For playtesting
   that matters: a tester who peeks skews the data.
3. **The player view assumes one local game.** `player.js` keeps about 30
   module-level variables (`st`, `game`, `HUMAN`, selections, drag state…)
   and calls `apply` directly from the drag-and-drop code. It needs a seam
   between "the screen" and "where moves go and state comes from".
4. **Storage has no safe concurrent writes.** `backend/store.py` writes whole
   JSON objects to S3 (or files): the last write wins. Two players acting at
   once would lose a move. S3 now supports conditional writes (`If-Match`,
   `If-None-Match`), which fixes this cheaply.
5. **The API runs Python, the engine is JavaScript.** The Lambda is Python
   3.12. A server that applies moves needs to run `engine.js`, which means
   either a second (Node) function or porting the engine (not sensible).
6. **No push channel.** The site is CloudFront in front of a Lambda function
   URL and an S3 website. There are no WebSockets today. AI jobs already use
   polling, which is fine for a turn-based card game.

### Other findings (not blocking, worth doing along the way)

* **Big files.** `engine.js` is about 2,700 lines and holds the core plus three game
  styles and the bots; `player.js` is about 1,700. Splitting them would make both easier
  to work on:
  * engine: core / tricks / shedding / sets / bots;
  * player view: welcome / table / drag-and-drop / dialogs.
* **Whole-session saves.** Each move re-uploads the full session (state,
  log and telemetry), which grows all game. Rooms should store an action list plus
  occasional snapshots instead, and the same change would make single-player
  saves cheaper.
* **Browser tests aren't kept.** The Playwright checks run during this work
  live only in the session scratchpad. A small committed smoke test run in CI
  would catch layout and drag regressions: start a game, drag a card,
  finish a turn.
* **One UI bug still unexplained.** Firefox was seen drawing another card's
  picture on a hand card. Hand cards now use an image element instead of a
  background picture, and presses are recorded, so the next report can
  settle the cause.
* **`Math.random` in the Random AI.** That's fine if bots run on the server
  (below). It would break any design where every client replays the same
  moves, which is one more reason not to choose that design.

---

## 2. What the feature needs to do

* A host (a tester with the share link) creates a **room**:
  * picks the game options and which seats are **open for a person**, a bot
    (Random, Basic or Mean) or empty, and spirits as on today's welcome
    screen;
  * gets a short **join code** and a link to send.
* Others open the link or type the code, enter a name and take an open
  seat. Everyone waits in the **waiting area**: seats, who has joined, who
  is ready, and a Start button for the host.
* During play:
  * each person sees the table, their own hand and their own secret zones,
    and only the backs or counts of other players' cards;
  * the turn bar says whose turn it is;
  * when it's your turn, you play exactly as today;
  * bot turns happen automatically.
* Refreshing or reconnecting puts you back in your seat. If someone leaves,
  the host can hand their seat to a bot.
* The game is saved as a session, like today's, so the analysis, balance and
  telemetry work carries over.
* Bots only at first; Claude seats can follow later through the existing
  job runner.

---

## 3. Ways to build it

| | A. Every browser replays the moves | B. The host's browser runs the game | C. The server runs the game (recommended) |
|---|---|---|---|
| How it works | Every browser applies the same move list | The host applies moves; others send theirs via the server | A server function applies every move and sends each seat its own view |
| Hidden cards | **Not hidden**: every browser has the full state | **Not hidden** from the host | **Hidden**: each browser gets only what its seat may see |
| Bots | Need a single designated runner; `Math.random` breaks replay | Run in the host's browser | Run on the server, in one place |
| Host leaves | Fine | **Game stops** | Fine |
| Out-of-step risk | Real (versions, random numbers) | Low | None: one authority |
| New infrastructure | None | None | A small Node.js Lambda function and one CloudFront route |
| Effort | Medium, with subtle bugs | Medium | Medium; the engine is reused as is |

**Recommendation: C, the server runs the game.** The engine already runs under
Node and has no browser dependencies, so a server that runs it is mostly glue.
In return:
* hidden information really is hidden;
* there is one source of truth;
* reconnecting is just "fetch my view";
* bots run in one place.

---

## 4. Design (option C)

### 4.1 Pieces

```
browser (player view, room mode)            CloudFront
  ├─ GET  /api/rooms/<code>/view ─────────▶ /experiments/gametester/api/rooms/*
  └─ POST /api/rooms/<code>/... ──────────▶        │
                                                    ▼
                                    Lambda "gametester-rooms" (Node.js 22)
                                    imports static/js/engine.js, sets.js, model.js
                                    reads/writes the private data bucket
                                    (rooms/<code>/room.json, conditional writes)
```

* **New Lambda, `gametester-rooms`** (Node.js 22, arm64). It's bundled from
  `static/js` with no build step: the same ES modules the browser loads. It
  shares the data bucket and the origin-secret check with the Python API.
  Share links are checked by reading the share record from the bucket (or a
  tiny shared helper).
* **CloudFront**: add the behaviour `/experiments/gametester/api/rooms/*` →
  the new function URL. This is one more call in `cloudfront_routes.py`.
  Responses use `Cache-Control: no-store`.
* **Deploy**: `deploy.yml` builds and uploads a second zip, with tests first
  as now. `template.yaml` adds the function, its URL and permissions.

### 4.2 Room record (`rooms/<code>/room.json`)

```json
{
  "code": "WOLF-4821", "projectId": "p_…", "shareToken": "…", "created": 0,
  "status": "waiting | playing | finished | closed",
  "version": 17,
  "options": { "picks": { … }, "spirits": { "p1": "random", … } },
  "seats": [
    { "seat": 1, "kind": "human", "name": "Robin", "secretHash": "…", "ready": true, "lastSeen": 0, "host": true },
    { "seat": 2, "kind": "open" },
    { "seat": 3, "kind": "bot", "bot": "mean" },
    { "seat": 4, "kind": "empty" }
  ],
  "state": { … engine state … },
  "sessionId": "v_…"
}
```

* **Join code**: a short word plus digits, for example "WOLF-4821", easy to
  read out loud. It's also the room's address: `play.html#room=WOLF-4821`.
* **Seat secret**: joining a seat returns a random secret. The browser keeps
  it in `localStorage` and sends it with every request, and the room stores
  only a hash. This is what lets a refresh or reconnect go back to the same
  seat, with no accounts.
* **Version**: goes up on every change. Writes use S3 `If-Match` on the
  object's ETag. If two moves race, one gets "412 Precondition Failed" and
  the server re-reads and retries, so no move is lost.
* **Size**: one object per room is plenty for 2–6 players. If rooms ever get
  busy, the action log can move to `rooms/<code>/actions/<n>.json`
  (create-only writes) with occasional snapshots.

### 4.3 API (all `POST` except views)

| Call | Who | Does |
|---|---|---|
| `POST /api/rooms` `{shareToken, picks, seats, name}` | host | Creates a room, seats the host, returns `{code, secret}` |
| `GET /api/rooms/<code>/lobby` | anyone with the code | Seats, names, ready flags, status. No secrets |
| `POST /api/rooms/<code>/join` `{name, seat?}` | guest | Takes an open seat, returns `{secret, seat}` |
| `POST /api/rooms/<code>/ready` / `leave` / `seat` `{secret, …}` | seated players | Toggle ready, leave, or (host) change a seat to a bot or empty |
| `POST /api/rooms/<code>/start` `{secret}` | host | `createGame` with the room's seats and spirits; runs bots until a human's turn |
| `GET /api/rooms/<code>/view?seat=N&secret=…&since=V` | seated player | **This seat's view** (see 4.4), or `304` if nothing changed since version V |
| `POST /api/rooms/<code>/act` `{secret, action, version}` | the active human | `checkAction` → `apply` → run bot turns that follow → save → return the new view |

* **Bot turns** run inside the request that made them due: a quick bot
  turn takes milliseconds to a few hundred. Each bot action goes into the
  log, so other browsers can animate it from the log, as they do now.
* **The session record** (the same format as today's player sessions) is
  updated at the end of each turn, so designers can review room games in the
  test bench like any other session. The source is marked `room`.

### 4.4 A seat's view

The server builds it from the full state:

* For every card the seat may not see (`isVisibleTo` is false), the card
  type is blanked: `{uid, defId: null, zone, faceUp: false}`. Zone order and
  counts stay, so card backs and hand counts still draw.
* The deck order beyond the top card isn't needed, so hidden cards can also
  get **fresh random uids** in each view. That stops anyone following a known
  card by its id.
* The log is sent as `publicText` only, except the seat's own private lines.
* `legalMoves` for the seat is sent with the view when it's their turn. The
  page already drives drag-and-drop from these options, so it doesn't need
  to work out legality from the blanked state.
* Set breakdowns and scores for **public** zones are computed on the server
  and included. Secret zones show only counts until the end of the game,
  when the full state is sent.

### 4.5 Keeping browsers up to date

* **Polling**, as for AI jobs:
  * `GET …/view?since=V` every 1.5 s while it's someone else's turn, and
    every 5 s in the waiting area;
  * `304 Not Modified` when nothing changed, so idle rooms cost almost
    nothing;
  * slower after 5 minutes without changes, and paused while the tab is
    hidden.
* Each poll also refreshes `lastSeen`, which drives the online dots in the
  waiting area and in the game.
* **Later**, if a room ever needs to feel instant: an API Gateway WebSocket
  API that pushes "version changed", with the same views fetched over HTTP.
  This isn't needed for a turn-based card game.

### 4.6 Player view changes

* **A "game source" seam in `player.js`:**
  * **Local:** today's code, unchanged: `apply` in the page, the bots run in
    the page.
  * **Room:** `act(action)` posts to the server, and the page renders from
    the returned view. Polling calls `render` when the version changes.
* **Welcome screen:** next to Start, a **Play online with friends** button.
  It uses the same seat grid, where a seat can also be **Open (invite a
  person)**, then creates the room and shows the waiting area.
* **Waiting area:**
  * the join code in large letters, with Copy link and Share buttons;
  * the seat tiles (the same colours and avatars), each showing the joined
    name, an online dot and a ready tick;
  * the host can turn an open seat into a bot, or remove a player;
  * Start is enabled once every open seat is filled or turned into a bot.
* **Join screen** (`#room=CODE`): enter your name, pick a free seat, and
  you're in the waiting area.
* **In game:**
  * the opponents' tiles show online dots;
  * "Your turn" also appears in the tab title, with an optional sound;
  * if a player is away for more than 2 minutes on their turn, the host gets
    a **Hand to a bot** button.

### 4.7 Security and privacy

* Rooms can only be created through a share link, so the existing project
  access and daily limits apply. Joining needs only the code; codes are
  random enough for a playtest and expire.
* Seat secrets are stored hashed. Every write checks the secret and the seat
  number, and that the seat is the active one.
* Names are shown only to the room, and are kept in the session for the
  designer as today.
* **Expiry:** rooms close after 24 hours without activity, and a scheduled
  clean-up removes rooms older than 7 days. The sessions stay.

### 4.8 Cost to run

Approximate AWS prices (eu-west-2, December 2026):

| Service | Price | Free every month |
|---|---|---|
| Lambda | $0.20 per million requests, plus $0.0000133 per GB-second (arm64) | 1M requests, 400,000 GB-seconds |
| S3 | about $0.0004 per 1,000 reads and $0.005 per 1,000 writes | none |
| CloudFront | about $0.012 per 10,000 HTTPS requests | 10M requests, 1 TB |

**One 4-player, 30-minute game**, polling every 1.5 s:

| Work | Volume | Cost |
|---|---|---|
| Polls | about 4,800 | |
| Moves, with bot turns | about 200 | |
| Lambda requests | about 5,000 | $0.001 |
| Lambda compute | about 70 GB-seconds | $0.001 |
| S3 reads and writes | about 5,000 reads, 200 writes | $0.003 |
| CloudFront requests | about 5,000 | $0.006 |
| **Total** | | **about $0.01 before the free tiers, $0 within them** |

Even 100 games a month stays inside the Lambda and CloudFront free tiers,
which leaves a few cents for S3.

**Compared with the alternatives:**

| Option | Monthly cost at playtest volumes | Notes |
|---|---|---|
| **Lambda + S3 + polling (chosen)** | **about $0** (pennies of S3) | Nothing runs when nobody plays; it uses the stack you already have |
| Lambda + API Gateway WebSockets + DynamoDB | about $0 | Instant updates, but more pieces to set up and look after; not needed for turns |
| An always-on server (smallest EC2 or Fargate) | about $4–10 even when idle | Simplest real-time model, but you pay every month and look after a server |
| A hosted real-time service (e.g. Ably, Pusher) | free tier, then per message | A third-party dependency and account |

Cost doesn't decide between the serverless options, so this plan follows
your preference: **a Lambda back end, with polling**. A WebSocket push can
be added later without changing the room design.

---

## 5. Phases

| Phase | Delivers | Rough size |
|---|---|---|
| **0. Groundwork** | Split `player.js` behind a game-source interface; a committed Playwright smoke test in CI; S3 conditional writes in `store.py` | 1–2 days |
| **1. Room service** | Node Lambda, CloudFront route, deploy steps; create/join/start/view/act; per-seat views; bots on the server; engine tests that play a full room game through the API with two "human" clients | 2–3 days |
| **2. Waiting area and join flow** | Welcome screen "Play online", the waiting area, join by code or link, ready flags, host controls, rejoin after refresh | 1–2 days |
| **3. Playing online** | Room mode in the player view: polling, animated log, online dots, turn alerts, hand to a bot, game-over for everyone, room sessions in the test bench | 2 days |
| **4. Polish** | Spectators (a view with no seat), rematch in the same room, Claude seats in rooms through the job runner, optional WebSocket push | as needed |

Each phase is shippable: Phase 1 can be tested with scripts before any
screen exists, and Phases 2–3 can go to testers as soon as they work.

---

## Status

* **Phase 1 (room service): built.** It's in `backend/rooms/`:
  * `rooms.mjs`: rooms, seats, per-seat views, bots and absent players;
  * `store.mjs`: files or S3, with conditional writes;
  * `http.mjs`: routes;
  * `lambda.mjs` and `dev.mjs`: AWS and local entry points.

  `tests/js/rooms.test.js` plays whole games through two people's views. The
  AWS pieces are ready in the template, the CloudFront script and the deploy
  workflow, and switch on with the steps in `deploy/aws/SETUP.md` ("Online
  rooms").
* **Phases 2–3 (waiting area and online play in the player view): built.**
  In `static/js/player.js` (with `static/js/roomapi.js`):
  * on a share link, the welcome screen has "Play here / Play online with
    friends". Online adds a "Friend" seat kind, and "Create the room" makes a
    room and opens its waiting area;
  * `play.html#room=CODE` opens a join screen (name and a free seat), then the
    waiting area: the code with Copy link and Share, a tile per seat with
    online and ready marks; the host can turn any seat into Friend, Random,
    Basic, Mean or empty, remove a person, start and close the room;
  * the game screen is the normal one, drawn from the server's view for that
    seat and polled every 1.5 s. Moves go to the server; the page plays no
    bots and saves nothing. There is a "Your turn" alert and tab title, an
    online dot by each person, and "Leave the online game" in the menu;
  * a reload or a new tab in the same browser rejoins the seat (its secret is
    kept per room in `localStorage`).

  Checked with two Playwright browsers on the local server: a whole game with
  two people and a bot; the host closing the room and removing a person;
  reloading mid-game.

## 6. Decisions (owner, 3 Dec 2026)

1. **Hosting:** anyone with a share link can host a room.
2. **Devices:** one person per device. No pass-and-play inside rooms.
3. **Leaving mid-game:** if a person is away for 2 minutes on their turn, a
   Basic AI takes over their seat automatically. When they return, they get
   the seat back at their next turn.
4. **Spectators:** not in the first version.
5. **Claude seats:** left out of rooms for now; rooms are bots only.
6. **Back end:** Lambda (Node.js) with S3 and polling, as costed above. The
   single-player player view stays as it is.
