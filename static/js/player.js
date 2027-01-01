// Player view: a polished "you against the AI" version of any project.
//
// Opened from the test bench (play.html#p=<projectId>, uses the tester login)
// or from a share link (play.html#s=<token>, no login: the link gives access to
// that one game). Everything works from the project definition, so new games
// need no code. Every game is saved as a normal session - with what the player
// chose, how long their moves took, and when they opened the rules - so it can
// be opened in the test bench's log and insights.
import * as api from './api.js';
import { isAI, randomBot } from './ai.js';
import {
  activePlayer, announcementRules, apply, automation, canStack, cardDef, cardEffects, checkAction, clone, competitors, createGame,
  describeAutomation, dropGroups, duelSeen, duelToDo, isAutomated, isDuel, isSets, lastTurnFor, isShedding, isTricks, isVisibleTo, legalMoves, player, playerPower, setsBreakdown, setsCfg, setsCompiled, spiritDef,
  shedColours, shedTop, teamOf, zoneTricks,
} from './engine.js';
import { SUITS, applyVariants, normalizeProject, uid, zoneDef } from './model.js';
import { finishTurn, rollAiCatch, takeAiTurn } from './turns.js';
import { cardBack, cardFace, cardText, h, modal, toast } from './ui.js';
import { showReloadBar, watchVersion } from './version.js';
import { roomSeat, rooms } from './roomapi.js';
import { applyTheme, themeLoaded, themeOf } from './themes.js';
import { matchGroup, tricksUsing } from './sets.js';
import { scoreEntries } from './highscores.js';
import { cardFacts, cardUnlockPage, factsSetArt, markTourSeen, setsTourPages, showTour, spiritUnlockPage, tourKey, tourSeen } from './tour.js';
import { dropQueued, flushSaves, isOnline, keepForOffline, lastLink, parseLink, queueSave, registerOffline, rememberLink, watchFit } from './appshell.js';
import { confetti } from './confetti.js';
import { duelHandCard, duelPanel } from './widgets/duelpanel.js';
import { closeTips, setTipsOn, showTips, spotlightOpen, tipsOn } from './tips.js';
import { addOptions, canGuide, handSets, rigDeal, rigTake, smallerSet, stealSetup } from './guide.js';
import { LANGUAGES, N_, detectLocale, list, locale, localizeProject, ordinal, renderMessage, setLocale, t, tn, tx } from './i18n.js';
import { SPIRIT_WINS, UNLOCKS, heldBack, lockNote, markNewsShown, nextUnlock, openSpirits, pendingNews, readProgress, recordResult, totalWins, usesUnlocks, withoutCards } from './progress.js';

const app = document.getElementById('app');
let HUMAN = 'p1'; // the seat the person plays (set when a game starts)
let theme = themeOf(null); // the look (themes.js): opponents, words, stylesheet
let cheatOpen = false;
let burgerOpen = false; // set-collection games: the menu that replaces the top bar
let helpOpen = false; // the 'Available actions?' pop-up
let cardTip = null; // a card tapped to read about it: { uid } (shown in the coach panel)
let coachNow = null; // what the coach panel shows this redraw (see coachPanel)
// The list of what everyone did is a panel the player opens and closes; the
// choice is remembered. feedSeen counts the entries they have already seen.
const FEED_KEY = 'cgtb.player.feedOpen';
let feedOpen = (() => { try { return localStorage.getItem(FEED_KEY) === '1'; } catch { return false; } })();
let feedTotal = 0;
let feedSeen = 0;
// Who can sit in a seat. The quick bots run in the page; Claude needs the
// server (or a share link that allows it).
// (hidden: not offered for now - testers play the bots.)
const SEAT_SOURCE = [
  { id: 'human', label: N_('You'), short: N_('You'), icon: '🙂', controller: 'human', note: N_('You play this seat (only one seat can be you)') },
  // Online rooms only: a seat another person takes with the room code.
  { id: 'open', label: N_('A friend'), short: N_('Friend'), icon: '👥', online: true, note: N_('A friend: someone who joins with the room code') },
  // Random: one of these bots, picked when the game starts (you are not told which).
  { id: 'random', label: N_('Random AI'), short: N_('Random'), icon: '🎲', pick: ['basic', 'mean', 'bold'], note: N_('Random AI: a Basic, Mean or Bold AI, picked at random') },
  { id: 'basic', label: N_('Basic AI'), short: N_('Basic'), icon: '🤖', controller: 'ai-random', note: N_('Basic AI: sound, simple tactics') },
  { id: 'mean', label: N_('Mean AI'), short: N_('Mean'), icon: '😈', controller: 'ai-spoiler', note: N_('Mean AI: also plays to spoil your sets') },
  { id: 'bold', label: N_('Bold AI'), short: N_('Bold'), icon: '🎯', controller: 'ai-bold', note: N_('Bold AI: a Mean AI that takes more risks in its Day sets') },
  { id: 'slow', label: N_('Slow AI'), short: 'Claude', icon: '🧠', controller: 'ai-anthropic', needs: 'anthropic', hidden: true, note: N_('Claude: thinks for a few seconds each turn') },
  { id: 'none', label: N_('Empty'), icon: '✕', controller: null },
];
// (In the player's language.)
const seatTypes = () => SEAT_SOURCE.map((x) => ({ ...x, label: t(x.label), short: x.short && t(x.short), note: x.note && t(x.note) }));
const PREFS_KEY = 'cgtb.player';

let base = null; // the project as defined
let game = null; // the project with the player's options applied
let st = null;
let session = null;
let shareInfo = null; // { label, providers } in share-link mode
let providers = ['random'];
let choices = null; // last welcome-screen choices, for "Play again"
let avatars = {}; // pid -> emoji
// An online room (backend/rooms) when this page is in one: { code, secret, seat,
// version, lobby, seatOf, timer }. The server holds the game; the page shows
// this seat's view of it and sends moves.
let room = null;
let roomsOn = false; // the rooms service answered (share links only)
let bubbles = {}; // pid -> last action text (shown as a speech bubble)
// Set games: each player's last turn, for the pop-up that shows it:
// { turn, steps: [{ text, cards: [defId or null for a card back] }], before, day }.
let moves = {};
let dayCache = null; // everyone's Day points when the last update was shown
let feed = []; // recent public events
let thinking = null; // pid of the AI currently thinking
let running = false;
let turnStartedAt = Date.now();
let lastHandSeen = 0;
let saveTimer = null;
let saveFailed = false;
let sel = null; // set-collection games: the hand card the player has picked up
let selMarket = null; // ...or the face-up card they have tapped (arrows show where it can go)
let stackSel = []; // 'stack them yourself': the lone cards chosen to stack together

// "&fast=1" in the address shortens the pauses between AI moves (for testing).
const SPEED = /(?:^|[#&])fast=1/.test(location.hash) ? 0.12 : 1;
const wait = (ms) => new Promise((r) => setTimeout(r, ms * SPEED));
const prefs = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch { return {}; } };
const savePrefs = (p) => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* ignore */ } };
const me = () => player(st, HUMAN);
// (Not while a raid waits for its victim's answer: see askWard.)
const myTurn = () => st.status === 'playing' && !st.pending && !st.hand?.ward && (st.duel ? duelToDo(game, st, HUMAN) : activePlayer(st).id === HUMAN);
const isMate = (pid) => pid === HUMAN || (teamOf(st, HUMAN)?.players || []).includes(pid);
// A card's name, as you know it (a face-down card you cannot see is not named).
const cname = (u) => (st?.cards?.[u] && !isVisibleTo(game, st, u, HUMAN) ? t('face-down card') : cardDef(game, st, u)?.name || u);

// ================================================================ boot
async function boot() {
  setLocale(detectLocale());
  const hash = location.hash.replace(/^#/, '');
  let token = (hash.match(/(?:^|&)s=([\w-]+)/) || [])[1];
  const pid = (hash.match(/(?:^|&)p=([\w-]+)/) || [])[1];
  const code = (hash.match(/(?:^|&)room=([A-Z]{2,5}-\d{4})/) || [])[1];
  // Opened with no link (the Home Screen app can lose it): the last game link.
  if (!token && !pid && !code && lastLink()) {
    token = lastLink();
    history.replaceState(null, '', `#s=${token}${hash ? `&${hash}` : ''}`);
  }
  // The server check and the game's rules are fetched at the same time.
  const ready = api.init();
  if (code) { await ready; return openRoom(code); }
  try {
    if (token) {
      await loadSharedGame(token, ready);
    } else if (pid) {
      await ready;
      if (api.needsLogin()) return message(t('Please log in to the test bench first'), h('a', { class: 'btn primary', href: './' }, t('Go to the test bench')));
      base = localizeProject(normalizeProject(await api.getProject(pid)));
      const ai = api.serverInfo()?.ai || {};
      providers = ['random', ai.anthropic?.keySet && ai.anthropic?.sdkInstalled ? 'anthropic' : null, ai.openai?.keySet && ai.openai?.model ? 'openai' : null].filter(Boolean);
    } else {
      return message(t('No game selected'), h('div', {}, h('p', {}, t('Open this page from a game link (or a project in the test bench), or paste a game link or room code here.')), pasteLink()));
    }
  } catch (e) {
    return message(t('This game is not available'), h('div', {},
      h('p', {}, isOnline() ? e.message : t('You are offline, and this game has not been opened on this device before. Open it once while online and it will work offline after that.')),
      pasteLink()));
  }
  // A puzzle project has its own player (puzzle.html).
  if (base.kind === 'puzzle') { location.replace(`puzzle.html${location.hash}`); return; }
  document.title = base.name;
  theme = applyTheme(base);
  if (shareInfo) rememberLook(base);
  // The loading screen stays until the game's own look (its stylesheet and
  // background) and its card pictures are in, then gives way to the setup.
  await Promise.all([themeLoaded(), loadingTable(myDeck(base))]);
  await leaveLoading();
  welcome();
  if (!tourSeen(tourKeyNow(), base)) openTour(myDeck(base), 'first');
}

// The loading screen's cards fly off, then the setup screen fades in.
async function leaveLoading() {
  const boot = app.querySelector('.pv-boot');
  if (!boot) return;
  const still = matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  boot.classList.add('pv-boot-out');
  await new Promise((r) => setTimeout(r, still ? 0 : 380));
  app.classList.add('pv-entering');
  setTimeout(() => app.classList.remove('pv-entering'), 600);
}

// The first load: the loading screen (play.html) keeps shuffling, now with
// this game's name and card back, while every card picture is fetched and
// decoded, so none pops in later (it waits at most 12 s).
async function loadingTable(project) {
  const urls = [...new Set([project.cardBack?.image, ...project.cards.filter((c) => !(project.leftOut || []).includes(c.id)).map((c) => c.image)].filter(Boolean))];
  let boot = app.querySelector('.pv-boot');
  if (!boot) {
    boot = h('div', { class: 'pv-boot' }, h('h1', {}), h('div', { class: 'pv-boot-fan', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4].map((k) => h('i', { class: 'pv-boot-card', style: { '--k': k } }))), h('p', { class: 'pv-load-label' }));
    app.replaceChildren(boot);
  }
  boot.querySelector('h1').textContent = project.name || '';
  if (project.cardBack?.image) boot.querySelectorAll('.pv-boot-card').forEach((c) => { c.style.backgroundImage = `url("${absUrl(project.cardBack.image)}")`; });
  const label = boot.querySelector('.pv-load-label');
  if (!urls.length) return;
  let done = 0;
  const one = (url) => new Promise((resolve) => {
    let img = warm.get(url);
    if (!img) { img = new Image(); img.src = url; warm.set(url, img); }
    const fin = () => {
      done += 1;
      label.textContent = done < urls.length ? t('Shuffling the cards… {done} of {total}', { done, total: urls.length }) : t('Dealing…');
      resolve();
    };
    (img.decode ? img.decode() : new Promise((ok, no) => { img.onload = ok; img.onerror = no; })).then(fin, fin);
  });
  label.textContent = t('Shuffling the cards…');
  await Promise.race([Promise.all(urls.map(one)), new Promise((r) => setTimeout(r, 12000))]);
}

// A share link's game (also how an online room's players get its rules and pictures).
async function loadSharedGame(token, ready = null) {
  api.useShare(token);
  // Whether the rooms service is there is kept from last time (it seldom
  // changes) and checked again in the background, so it never holds up the
  // first screen; with nothing kept, it is asked alongside the game.
  const roomsNow = isOnline() ? rooms.available().then((on) => { keepRooms(on); return on; }) : Promise.resolve(false);
  // (The server check is not needed for a share link: it finishes on its own.)
  ready?.catch?.(() => {});
  const r = await sharedGameFast(token);
  base = localizeProject(sharedImages(normalizeProject(r.project), token));
  shareInfo = r.share;
  providers = r.share.providers?.length ? r.share.providers : ['random'];
  rememberLink(token);
  // (The game's rules and high scores were fetched before the service worker
  // first took charge: it fetches them again to keep them.)
  keepForOffline(r.project, [`api/play/${token}`, `api/play/${token}/scores`]);
  sendOfflineGames();
  const kept = keptRooms();
  if (kept === null || !isOnline()) roomsOn = await roomsNow;
  else roomsOn = kept;
}

// The game from the server; if it is slow to answer (a server waking up),
// the copy this device kept last time (the service worker keeps it) is used
// at once, and the server's answer is kept for next time.
async function sharedGameFast(token, wait = 900) {
  const net = api.getSharedGame();
  const kept = (async () => {
    await new Promise((r) => setTimeout(r, wait));
    const res = await globalThis.caches?.match(new URL(`api/play/${token}`, location.href).href);
    if (!res) throw new Error('nothing kept');
    return res.json();
  })();
  try {
    return await Promise.any([net, kept]);
  } catch {
    return net; // neither: the server's own error
  }
}

const ROOMS_KEY = 'cgtb.rooms';
const keptRooms = () => { try { const v = localStorage.getItem(ROOMS_KEY); return v === null ? null : v === '1'; } catch { return null; } };
const keepRooms = (on) => { try { localStorage.setItem(ROOMS_KEY, on ? '1' : '0'); } catch { /* private window */ } };

// The game's look (theme, card back, name), kept so the next visit's loading
// screen (play.html) shows it before anything has been fetched.
function rememberLook(project) {
  try {
    localStorage.setItem('cgtb.look', JSON.stringify({ theme: theme?.id || '', name: project.name || '', back: project.cardBack?.image ? absUrl(project.cardBack.image) : '' }));
  } catch { /* private window */ }
}

// Join a friend's online game by its room code (a link opens in Safari, not
// in the Home Screen app).
function joinByCode() {
  const input = h('input', { type: 'text', class: 'pv-join-code', placeholder: 'ABCD-1234', maxlength: 12, 'aria-label': t('Room code'), autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false' });
  const note = h('small', { class: 'pv-seat-problem', role: 'status' });
  const go = () => {
    const l = parseLink(input.value);
    if (!l?.room) { note.textContent = t('Type the room code your friend sent, like ABCD-1234.'); return; }
    location.hash = `room=${l.room}`;
    location.reload();
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  return h('details', { class: 'pv-join-box' }, h('summary', {}, `👥 ${t('Join a friend\'s game')}`),
    h('div', { class: 'pv-paste-row' }, input, h('button', { type: 'button', class: 'btn', onclick: go }, t('Join'))), note);
}

// A box to paste a game link or room code into (the Home Screen app has no
// address bar).
function pasteLink() {
  const input = h('input', { type: 'text', class: 'pv-paste-link', placeholder: t('Game link or room code'), 'aria-label': t('Game link or room code'), autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
  const note = h('p', { class: 'pv-seat-problem', role: 'status' });
  const go = () => {
    const l = parseLink(input.value);
    if (!l) { note.textContent = t('That does not look like a game link or a room code (like ABCD-1234).'); return; }
    location.hash = l.room ? `room=${l.room}` : `s=${l.token}`;
    location.reload();
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  return h('div', { class: 'pv-paste' }, h('div', { class: 'pv-paste-row' }, input, h('button', { type: 'button', class: 'btn primary', onclick: go }, t('Open'))), note);
}

// Games saved while offline go to the server once it can be reached.
async function sendOfflineGames() {
  const token = api.shareToken();
  if (!token || !base) return;
  const n = await flushSaves(token, (s) => api.saveSession(base.id, s));
  if (n) saveFailed = false;
}
window.addEventListener('online', () => sendOfflineGames());

// Card images come through the link's own media route.
function sharedImages(project, token) {
  const fix = (u) => (u && u.startsWith('media/') ? `api/play/${token}/media/${u.split('/').pop()}` : u);
  project.cards.forEach((c) => { c.image = fix(c.image); });
  if (project.cardBack) project.cardBack.image = fix(project.cardBack.image);
  return project;
}

function message(title, body) {
  app.replaceChildren(h('div', { class: 'pv-welcome' }, h('div', { class: 'pv-panel pv-setup' }, h('h1', {}, title), body)));
}

// ================================================================ welcome & options
const ADD_NTH = [N_('Add a first player'), N_('Add a second player'), N_('Add a third player'), N_('Add a fourth player'), N_('Add a fifth player'), N_('Add a sixth player')];
const PLAYS_NTH = [N_('Seat 1: plays first'), N_('Seat 2: plays second'), N_('Seat 3: plays third'), N_('Seat 4: plays fourth'), N_('Seat 5: plays fifth'), N_('Seat 6: plays sixth')];
// A translated message with *bold* parts: the pieces for h().
const bold = (s) => String(s).split(/\*([^*]+)\*/).map((x, i) => (i % 2 ? h('b', {}, x) : x)).filter((x) => x !== '');

// The language menu (welcome screen and the in-game menu). Changing it
// reloads the page: everything, the game's own words too, is redrawn in it.
function languagePicker({ inMenu = false } = {}) {
  if (LANGUAGES.length < 2) return null;
  const sel = h('select', { class: 'pv-lang', 'aria-label': t('Language'), title: t('Language') },
    LANGUAGES.map((l) => h('option', { value: l.code, selected: l.code === locale(), lang: l.code }, l.name)));
  sel.addEventListener('change', () => {
    setLocale(sel.value, { remember: true });
    location.hash = location.hash.replace(/(^#?|&)lang=[\w-]+/, '');
    location.reload();
  });
  return inMenu ? h('label', { class: 'pv-lang-row' }, h('span', { 'aria-hidden': 'true' }, '🌐 '), sel) : h('label', { class: 'pv-lang-wrap' }, h('span', { 'aria-hidden': 'true' }, '🌐'), sel);
}
const commonNote = () => tn(SPIRIT_WINS, 'You play as a common spirit, until you have proven yourself worthy by winning {n} game.', 'You play as a common spirit, until you have proven yourself worthy by winning {n} games.');
// "2 wins so far. Next: the Cannibal joins the deck after 4 wins."
function winsSoFar() {
  const n = totalWins(readProgress(base.id));
  const next = nextUnlock(base.id, base);
  return `${tn(n, '{n} win so far.', '{n} wins so far.')}${next ? ` ${t('Next: {what}.', { what: next })}` : ''}`;
}
// This player's deck: the game with the cards they have not earned yet left out.
const myDeck = (project) => withoutCards(project, heldBack(base.id, base));

// A finished game counts towards new cards and spirits (progress.js); each
// one earned is announced with a page about it.
function countResult(iWon) {
  if (!st || !usesUnlocks(base)) return [];
  const key = `${room?.code || session?.id || 'local'}:${st.seed ?? ''}:${st.turn?.number ?? ''}`;
  const news = recordResult(base.id, base, { won: iWon, spirit: st.powers?.[HUMAN], gameKey: key });
  if (news.length) setTimeout(() => announceUnlocks(news), iWon ? 1600 : 400);
  return news;
}

// One page per step earned (normally one; more if some were missed).
function announceUnlocks(steps) {
  if (!steps.length || document.querySelector('.pv-tour')) return;
  // The deck as it is now (with these cards in), for the pages' examples
  // (and the spirits' cards as this player has them).
  const deck = myDeck(base);
  const spirits = setsCfg(deck).powers?.list || [];
  const name = (x) => x.shortName || x.name.replace(/ Spirit$/, '');
  const and = (xs) => list(xs);
  const n = totalWins(readProgress(base.id));
  const pages = steps.flatMap((step) => {
    if (step.cards) {
      return step.cards.map((id) => deck.cards.find((c) => c.id === id)).filter(Boolean).map((card) => cardUnlockPage(deck, card, {
        title: t('New card: the {card}', { card: card.name }),
        intro: step.winAsEach ? t('And the {card} joins the deck.', { card: card.name }) : tn(step.wins, '{n} win! The {card} joins the deck.', '{n} wins! The {card} joins the deck.', { card: card.name }),
        story: step.story ? t(step.story) : '',
        power: step.power ? t(step.power) : '',
        tip: step.tip ? t(step.tip) : '',
      }));
    }
    const news = step.spirits.map((id) => spirits.find((x) => x.id === id)).filter(Boolean);
    const intro = step.winAsEach
      ? `${tn(n, 'You have won as {spirits}, and won {n} game.', 'You have won as {spirits}, and won {n} games.', { spirits: and(step.winAsEach.map((id) => spirits.find((x) => x.id === id)).filter(Boolean).map(name)) })} ${tn(news.length, '{n} more spirit joins them.', '{n} more spirits join them.')}`
      : tn(step.wins, 'You have proven yourself worthy: {n} win. You can now play as a spirit, each with a power that bends the rules for its own sets.', 'You have proven yourself worthy: {n} wins. You can now play as a spirit, each with a power that bends the rules for its own sets.');
    return [spiritUnlockPage(deck, news, { title: step.winAsEach ? t('New spirits: {spirits}', { spirits: and(news.map(name)) }) : t('You can now play as a Spirit'), intro })];
  });
  if (!pages.length) return;
  tele('unlocked', { steps: steps.map((x) => x.id) });
  const spiritNews = steps.some((x) => x.spirits);
  showTour({
    label: spiritNews ? t('New spirits') : t('New card'),
    pages,
    finish: spiritNews ? t('Choose my spirit') : t('Got it'),
    tele,
    onClose: () => steps.forEach((x) => markNewsShown(base.id, x.id)),
  });
}

function welcome() {
  const p = prefs();
  const minP = Math.max(2, base.players.min || 2);
  const maxP = Math.max(minP, Math.min(6, base.players.max || 6));
  const defCount = Math.min(Math.max(base.players.default || minP, minP), maxP);
  const spirits = isSets(base) ? (setsCfg(base).powers?.list || []) : [];
  // Online rooms need a share link (they belong to it), and the rooms service.
  const canOnline = !!shareInfo && roomsOn;
  // A seat given to a friend makes it an online game: starting it opens a
  // waiting room with a code to share.
  const typeOk = (t) => t && !t.hidden && (!t.needs || providers.includes(t.needs)) && (!t.online || canOnline);
  // Spirits are earned (see progress.js): until then a seat is a common spirit.
  const unlocked = openSpirits(base.id, base);
  const tiered = usesUnlocks(base) && unlocked.size < spirits.length;
  const spiritOk = (id) => id === 'none' || (id === 'random' && unlocked.size > 0) || (unlocked.has(id) && spirits.some((x) => x.id === id));
  // The seats: who sits where (and with which spirit), from the last game if it still fits.
  const saved = choices?.seats || p.seats;
  const seats = Array.from({ length: maxP }, (_, i) => {
    const o = saved?.[i];
    const type = typeOk(seatTypes().find((y) => y.id === o?.type)) ? o.type : i === 0 ? 'human' : i < defCount ? 'basic' : 'none';
    return { type, spirit: spiritOk(o?.spirit) ? o.spirit : 'none' };
  });
  if (seats.filter((x) => x.type === 'human').length > 1) seats.forEach((x, i) => { if (x.type === 'human' && i !== seats.findIndex((y) => y.type === 'human')) x.type = 'basic'; });
  const nameIn = h('input', { type: 'text', class: 'pv-seat-name', value: choices?.name || p.name || '', placeholder: t('Your name'), maxlength: 20, 'aria-label': t('Your name') });
  const powerVariant = (v) => v.choices.some((c) => Object.keys(c.set || {}).some((k) => k.startsWith('automation.sets.powers')));
  const variantSels = (base.variants || []).filter((v) => !(spirits.length && powerVariant(v))).map((v) => {
    const sel = h('select', {}, v.choices.map((c, i) => h('option', { value: String(i), selected: i === (choices?.picks?.[v.id] ?? v.default ?? 0) }, c.label)));
    return { v, sel };
  });
  const teams = automation(base).teams === 'partners';
  const seatBox = h('div', { class: 'pv-seats', role: 'group', 'aria-label': t('Players') });
  const problem = h('p', { class: 'pv-seat-problem', role: 'status' });
  const startBtn = h('button', { class: 'btn primary pv-start', onclick: () => go() }, t(theme.start));
  const startNote = h('p', { class: 'pv-start-note' });
  const online = () => canOnline && seats.some((x) => x.type === 'open');
  const count = () => seats.filter((x) => x.type !== 'none').length;
  const check = () => {
    const humans = seats.filter((x) => x.type === 'human').length;
    const n = count();
    const small = seats.map((x) => x.type !== 'none' && spirits.find((s) => s.id === x.spirit)).find((s) => s && (Number(s.minPlayers) || 0) > n);
    const why = !humans ? t('Choose a seat for yourself ("You").') : n < minP ? tn(minP, 'This game needs at least {n} player.', 'This game needs at least {n} players.') : n > maxP ? tn(maxP, 'At most {n} player.', 'At most {n} players.')
      : small ? tn(Number(small.minPlayers), 'The {spirit} needs at least {n} player.', 'The {spirit} needs at least {n} players.', { spirit: small.name }) : '';
    problem.textContent = why;
    startBtn.disabled = !!why;
    const friends = seats.filter((x) => x.type === 'open').length;
    startNote.textContent = online() ? `🌐 ${tn(friends, 'A friend is playing: this opens a waiting room with a code for them to join on their own device.', '{n} friends are playing: this opens a waiting room with a code for them to join on their own device.')}` : '';
  };
  // The colour each seat will have in the game (its avatar there).
  const hueOf = (i) => {
    if (seats[i].type === 'human') return 140;
    const j = seats.slice(0, i).filter((x) => x.type !== 'none').length; // its place among the players
    return (j * 67) % 360;
  };
  // Set games with card art: the seat's spirit card or a tinted hooded figure, in its colour.
  const hoods = usesHoods(base);
  const placeOf = (i) => seats.slice(0, i).filter((x) => x.type !== 'none').length;
  const lookOf = (i) => (hoods ? seatLook(base, seats[i].spirit, placeOf(i)) : null);
  let open = null; // the menu that is open: { i, what: 'who' | 'spirit' }
  const isOpen = (i, what) => open?.i === i && open.what === what;
  const spiritLabel = (id) => (id === 'random' ? ['✨', t('Random spirit')] : id === 'none' || !id ? [null, t('No spirit')] : [spirits.find((x) => x.id === id), spirits.find((x) => x.id === id)?.name]);
  const spiritIcon = (x) => (x && typeof x === 'object' ? spiritFace(base, x) : x ? h('span', { class: 'pv-spirit-icon' }, x) : h('span', { class: 'pv-spirit-icon none' }, '–'));
  const drawSeats = () => {
    let ai = 0;
    const kinds = seatTypes().filter((x) => x.id !== 'none' && typeOk(x));
    const tiles = seats.map((seat, i) => {
      const on = seat.type !== 'none';
      const mine = seat.type === 'human';
      const friend = seat.type === 'open';
      // Seats past the game's minimum can be switched on and off (not yours).
      const optional = i >= minP;
      const sw = optional ? h('button', {
        type: 'button', role: 'switch', class: `pv-seat-switch ${on ? 'on' : ''}`, 'aria-checked': String(on),
        'aria-label': on ? t('Seat {n}: playing', { n: i + 1 }) : t('Seat {n}: empty', { n: i + 1 }), disabled: mine,
        title: mine ? t('You sit here (choose You on another seat to move)') : on ? t('Leave this seat empty') : t('Add a player here'),
        onclick: () => {
          if (on) { seat.type = 'none'; seat.spirit = 'none'; } else seat.type = 'basic';
          if (open?.i === i) open = null;
          drawSeats();
        },
      }, h('span', { class: 'pv-switch-knob', 'aria-hidden': 'true' })) : null;
      if (!on) {
        return h('div', { class: 'pv-seat-tile off', style: { '--hue': hueOf(i) } },
          h('div', { class: 'pv-tile-head' }, h('span', { class: 'pv-tile-no' }, String(i + 1)), h('b', { class: 'pv-tile-name' }, t('Empty seat')), sw),
          h('button', { type: 'button', class: 'pv-seat-add', onclick: () => sw.click() }, h('span', { 'aria-hidden': 'true' }, '＋'), ` ${t(ADD_NTH[i])}`));
      }
      const opp = mine || friend ? null : theme.opponents[ai++ % theme.opponents.length];
      const taken = (id) => seats.some((y, j) => j !== i && y.type !== 'none' && y.spirit === id);
      const [sIcon, sName] = spiritLabel(seat.spirit);
      const kind = kinds.find((x) => x.id === seat.type) || seatTypes().find((x) => x.id === seat.type);
      const pickSpirit = (id) => () => {
        if (id !== 'none' && id !== 'random') seats.forEach((y, j) => { if (j !== i && y.spirit === id) y.spirit = 'random'; }); // one of each spirit
        // You as a spirit against common spirits is a lopsided game: the others
        // become Random spirits (they can still be set back by hand).
        if (seat.type === 'human' && id !== 'none') seats.forEach((y, j) => { if (j !== i && y.spirit === 'none') y.spirit = 'random'; });
        seat.spirit = id;
        open = null;
        drawSeats();
      };
      const pickWho = (id) => () => {
        if (id === 'human') seats.forEach((y) => { if (y.type === 'human') y.type = 'basic'; });
        seat.type = id;
        open = null;
        drawSeats();
      };
      const toggle = (what) => () => { open = isOpen(i, what) ? null : { i, what }; drawSeats(); };
      const look = lookOf(i);
      return h('div', { class: `pv-seat-tile ${mine ? 'me' : ''} ${friend ? 'friend' : ''} ${look ? 'has-seat' : ''}`, style: { '--hue': hueOf(i), '--seat': look?.colour } },
        h('div', { class: 'pv-tile-head' },
          h('span', { class: 'pv-tile-no', title: t(PLAYS_NTH[i]) }, String(i + 1)),
          look ? look.icon : h('span', { class: 'pv-avatar small' }, mine ? '🙂' : friend ? '👥' : opp[1]),
          mine ? nameIn : h('b', { class: 'pv-tile-name' }, friend ? t('Friend') : opp[0]),
          sw),
        h('div', { class: 'pv-spirit-pick' },
          h('button', {
            type: 'button', class: `pv-spirit-btn pv-who-btn set ${isOpen(i, 'who') ? 'open' : ''}`, 'aria-expanded': String(isOpen(i, 'who')),
            'aria-label': t('Seat {n}: who plays - {who}', { n: i + 1, who: kind?.label }), title: kind?.note, onclick: toggle('who'),
          }, h('span', { class: 'pv-spirit-icon' }, kind?.icon), h('span', {}, kind?.label), h('span', { class: 'pv-caret', 'aria-hidden': 'true' }, '▾')),
          isOpen(i, 'who') ? h('div', { class: 'pv-spirit-menu', role: 'listbox', 'aria-label': t('Seat {n}: who plays', { n: i + 1 }) },
            kinds.map((x) => h('button', {
              type: 'button', role: 'option', 'aria-selected': String(seat.type === x.id), class: seat.type === x.id ? 'on' : '', onclick: pickWho(x.id),
            }, h('span', { class: 'pv-spirit-icon' }, x.icon), h('span', {}, h('b', {}, x.label), h('small', {}, x.note.replace(/^[^:]*: /, '')))))) : null,
          spirits.length && !unlocked.size ? h('button', {
            type: 'button', class: 'pv-spirit-btn locked', disabled: true, 'aria-disabled': 'true', title: commonNote(),
          }, spiritIcon(null), h('span', {}, t('Common spirit')), h('span', { class: 'pv-caret', 'aria-hidden': 'true' }, '🔒')) : null,
          spirits.length && unlocked.size ? h('button', {
            type: 'button', class: `pv-spirit-btn ${isOpen(i, 'spirit') ? 'open' : ''} ${seat.spirit && seat.spirit !== 'none' ? 'set' : ''}`, 'aria-expanded': String(isOpen(i, 'spirit')),
            title: seat.spirit && seat.spirit !== 'none' && seat.spirit !== 'random' ? spirits.find((x) => x.id === seat.spirit)?.text : t('Choose a spirit power'),
            onclick: toggle('spirit'),
          }, spiritIcon(sIcon), h('span', {}, sName), h('span', { class: 'pv-caret', 'aria-hidden': 'true' }, '▾')) : null,
          spirits.length && isOpen(i, 'spirit') ? h('div', { class: 'pv-spirit-menu', role: 'listbox', 'aria-label': t('Seat {n}: spirit', { n: i + 1 }) },
            h('button', { type: 'button', role: 'option', 'aria-selected': String(seat.spirit === 'none'), class: seat.spirit === 'none' ? 'on' : '', onclick: pickSpirit('none') }, spiritIcon(null), h('span', {}, h('b', {}, t('No spirit')))),
            h('button', { type: 'button', role: 'option', 'aria-selected': String(seat.spirit === 'random'), class: seat.spirit === 'random' ? 'on' : '', onclick: pickSpirit('random') }, spiritIcon('✨'), h('span', {}, h('b', {}, t('Random spirit')), h('small', {}, tiered ? t('A different one of yours for each seat') : t('A different one for each seat')))),
            // The ones you can play first, then those still to earn.
            [...spirits.filter((sp) => unlocked.has(sp.id)), ...spirits.filter((sp) => !unlocked.has(sp.id))].map((sp) => {
              // A spirit not used with this few players (Foresight: 3 or more) can't be picked.
              const few = (Number(sp.minPlayers) || 0) > count() ? tn(Number(sp.minPlayers), 'Only with {n} or more player.', 'Only with {n} or more players.') : '';
              // Nor one not earned yet.
              const lock = unlocked.has(sp.id) ? '' : lockNote(base.id, base, sp.id) || t('Locked: keep winning to unlock it.');
              const why = lock || few;
              return h('button', {
                type: 'button', role: 'option', 'aria-selected': String(seat.spirit === sp.id), class: `${seat.spirit === sp.id ? 'on' : ''} ${taken(sp.id) ? 'taken' : ''} ${why ? 'off' : ''} ${lock ? 'locked' : ''}`,
                title: why || sp.text, disabled: !!why, 'aria-disabled': String(!!why),
                onclick: pickSpirit(sp.id),
              }, spiritIcon(sp), h('span', {}, h('b', {}, `${lock ? '🔒 ' : ''}${sp.shortName || sp.name.replace(/ Spirit$/, '')}`), h('small', {}, why || sp.text)));
            })) : null));
    });
    seatBox.replaceChildren(h('div', { class: 'pv-seat-tiles' }, tiles));
    countLabel.textContent = tn(count(), '{n} player', '{n} players');
    check();
  };
  const countLabel = h('span', { class: 'pv-players-count' });
  const go = async () => {
    if (startBtn.disabled) return;
    // Online, while some spirits are locked, a Random seat gets one of the
    // player's own here (the rooms service would pick from them all; a game
    // on this device picks from the open ones itself: see start).
    const resolved = seats.map((x) => ({ ...x }));
    if (tiered && canOnline && seats.some((x) => x.type === 'open')) {
      const n = count();
      for (const seat of resolved) {
        if (seat.type === 'none' || seat.spirit !== 'random') continue;
        const free = spirits.filter((sp) => unlocked.has(sp.id) && !resolved.some((y) => y.type !== 'none' && y.spirit === sp.id) && (Number(sp.minPlayers) || 0) <= n);
        seat.spirit = free.length ? free[Math.floor(Math.random() * free.length)].id : 'none';
      }
    }
    choices = {
      name: nameIn.value.trim() || t('You'),
      seats: resolved,
      picks: Object.fromEntries(variantSels.map(({ v, sel }) => [v.id, parseInt(sel.value, 10)])),
      online: online(),
    };
    savePrefs({ name: nameIn.value.trim(), seats: seats.map((x) => ({ ...x, type: x.type === 'open' ? 'basic' : x.type })) });
    if (!choices.online) return start();
    if (!nameIn.value.trim()) { problem.textContent = t('Type your name, so your friends know who you are.'); nameIn.focus(); return; }
    startBtn.disabled = true;
    try {
      const res = await rooms.create({ shareToken: api.shareToken(), name: choices.name, seats: choices.seats.map(({ type, spirit }) => ({ type, spirit })), picks: choices.picks, leaveOut: heldBack(base.id, base) });
      roomSeat.set(res.code, { secret: res.secret, seat: res.seat });
      room = { code: res.code, secret: res.secret, seat: res.seat, version: 0 };
      roomHash(res.code);
      lobbyScreen(res.lobby);
    } catch (e) {
      problem.textContent = e.message;
      startBtn.disabled = false;
    }
  };
  app.replaceChildren(h('div', { class: 'pv-welcome' },
    h('div', { class: 'pv-panel wide pv-setup' },
      h('div', { class: 'pv-setup-head' },
        h('h1', {}, base.name),
        h('button', { class: 'btn pv-howto-btn', onclick: () => openTour(myDeck(base), 'welcome') }, `? ${t('How to play')}`), languagePicker()),
      h('div', { class: 'pv-form' },
        h('div', { class: 'field' },
          h('div', { class: 'pv-players-head' }, h('span', { class: 'field-label' }, t('Players')), countLabel,
            canOnline ? h('small', { class: 'pv-players-tip' }, t('Choose Friend for anyone playing on their own device.')) : null),
          usesUnlocks(base) && heldBack(base.id, base).length + (spirits.length - unlocked.size) > 0 ? h('p', { class: 'pv-common-note' }, h('span', { 'aria-hidden': 'true' }, '🔒 '), unlocked.size ? '' : `${commonNote()} `, h('small', {}, winsSoFar())) : null,
          seatBox,
          teams ? h('small', { class: 'hint' }, t('Partners sit opposite each other (seats 1 & 3 against 2 & 4).')) : null),
        variantSels.length ? h('details', { class: 'pv-advanced' }, h('summary', {}, t('Advanced settings')),
          h('div', { class: 'pv-form' }, variantSels.map(({ v, sel }) => h('label', { class: 'field' }, h('span', { class: 'field-label' }, v.label), sel, v.description ? h('small', { class: 'hint' }, v.description) : null)))) : null,
        problem,
        h('div', { class: 'pv-start-row' }, startBtn, startNote),
        shareInfo && !isOnline() ? h('p', { class: 'pv-offline-note' }, `📴 ${t('You are offline. Play against the bots: your games are saved when you are back online.')}`) : null,
        canOnline ? joinByCode() : null),
      shareInfo ? highScores() : null,
      shareInfo ? h('p', { class: 'muted small pv-fine' }, t('Games are recorded to help improve this game while it is being designed.')) : null)));
  drawSeats();
  if (seats.some((x) => x.type === 'human')) nameIn.focus();
  // Spirits earned but not announced yet (e.g. the results were closed at once).
  const news = pendingNews(base.id, base);
  if (news.length && !document.querySelector('.pv-tour')) setTimeout(() => announceUnlocks(news), 500);
}

// ================================================================ high scores (per share link)
// The link's best scores so far (filled in when they arrive). `mine`: entry
// ids to pick out (the game just played); `rows`: how many to show at first.
// Who a high score was played against, as stored ("2 people, 1 AI"), in the
// player's language.
function vsText(vs) {
  if (locale() === 'en') return vs;
  const people = Number(String(vs).match(/(\d+) (?:person|people)/)?.[1] || 0);
  const bots = Number(String(vs).match(/(\d+) AI/)?.[1] || 0);
  if (!people && !bots) return vs;
  return list([people ? tn(people, '{n} person', '{n} people') : '', bots ? tn(bots, '{n} AI', '{n} AI') : '']);
}

function highScores({ mine = [], rows = 10, title = t('High scores'), token = room?.shareToken || api.shareToken(), retry = false, onMine = null } = {}) {
  const body = h('div', { class: 'pv-hs-body' }, h('p', { class: 'muted small' }, t('Loading…')));
  const box = h('details', { class: 'pv-hs', open: true }, h('summary', {}, `🏆 ${title}`), body);
  let shown = rows;
  const fill = (entries) => {
    if (!entries.length) { body.replaceChildren(h('p', { class: 'muted small' }, t('No scores yet: finish a game to be the first on the table.'))); return; }
    const rank = (e) => 1 + entries.findIndex((x) => x.id === e.id);
    const mineRows = entries.filter((e) => mine.includes(e.id));
    const top = entries.slice(0, shown);
    const extra = mineRows.filter((e) => !top.includes(e)); // your game, further down
    const when = (ms) => new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
    const row = (e) => h('tr', { class: mine.includes(e.id) ? 'mine' : '' },
      h('td', { class: 'pv-hs-rank' }, String(rank(e))),
      h('td', { class: 'pv-hs-name' }, e.name, e.won ? h('span', { class: 'pv-hs-won', title: t('Won that game') }, ' 🏆') : null),
      h('td', { class: 'pv-hs-score' }, String(e.score)),
      h('td', { class: 'pv-hs-place' }, e.won ? t('Won (of {of})', { of: e.of }) : t('{place} of {of}', { place: ordinal(e.place), of: e.of })),
      h('td', { class: 'pv-hs-spirit' }, e.spirit ? t(e.spirit) : '–'),
      h('td', { class: 'pv-hs-vs' }, e.vs ? t('vs {who}', { who: vsText(e.vs) }) : ''),
      h('td', { class: 'pv-hs-when' }, when(e.when)));
    body.replaceChildren(...[
      mineRows.length ? h('p', { class: 'pv-hs-you' }, mineRows.map((e) => (mineRows.length > 1
        ? (rank(e) === 1 ? tn(e.score, '{name}: {n} point is the best score on this link!', '{name}: {n} points is the best score on this link!', { name: e.name }) : tn(e.score, '{name}: {n} point is {place} of {of} on this link.', '{name}: {n} points is {place} of {of} on this link.', { name: e.name, place: ordinal(rank(e)), of: entries.length }))
        : (rank(e) === 1 ? tn(e.score, 'Your {n} point is the best score on this link!', 'Your {n} points is the best score on this link!') : tn(e.score, 'Your {n} point is {place} of {of} on this link.', 'Your {n} points is {place} of {of} on this link.', { place: ordinal(rank(e)), of: entries.length })))).join(' ')) : null,
      h('table', { class: 'pv-hs-table' },
        h('thead', {}, h('tr', {}, ['#', t('Name'), t('Points'), t('Result'), t('Spirit'), t('Against'), t('When')].map((label, i) => h('th', { class: ['pv-hs-rank', 'pv-hs-name', 'pv-hs-score', 'pv-hs-place', 'pv-hs-spirit', 'pv-hs-vs', 'pv-hs-when'][i] }, label)))),
        h('tbody', {}, top.map(row), extra.length ? [h('tr', { class: 'pv-hs-gap' }, h('td', { colspan: 7 }, '…')), extra.map(row)] : null)),
      entries.length > shown ? h('button', { type: 'button', class: 'btn small', onclick: () => { shown += 20; fill(entries); } }, tn(entries.length - shown, 'Show more ({n} more)', 'Show more ({n} more)')) : null,
      h('p', { class: 'muted small' }, t('Scores from games played with this link: you against the bots, and online rooms.')),
    ].filter(Boolean));
  };
  const load = async (tries) => {
    try {
      const r = await api.playScores(token);
      // The game just finished may take a moment to arrive.
      if (tries > 0 && mine.length && !mine.every((id) => r.entries.some((e) => e.id === id))) { setTimeout(() => load(tries - 1), 1500); return; }
      const entries = r.entries || [];
      fill(entries);
      const e = onMine && entries.find((x) => mine.includes(x.id));
      if (e) onMine({ rank: 1 + entries.indexOf(e), of: entries.length, score: e.score, entries, entry: e });
    } catch (e) {
      body.replaceChildren(h('p', { class: 'muted small' }, t('High scores are not available: {why}', { why: e.message })));
    }
  };
  if (token) load(retry ? 3 : 0); else body.replaceChildren(h('p', { class: 'muted small' }, t('High scores are kept for share links.')));
  return box;
}

// The rulebook as written by the designer. The welcome screen shows the
// essentials; the in-game pop-up adds the rest and, folded away, the exact
// automated rules (formulas and all) the app uses.
function rulesContent(project, brief = false, { intro = true, key = true } = {}) {
  const r = project.rules || {};
  const sec = (title, text) => (text && String(text).trim() ? [h('h4', {}, title), h('p', { class: 'pre' }, text)] : null);
  // "Execution: 5 Villagers..." - the name before the colon in bold.
  const named = (title, text) => (text && String(text).trim() ? [h('h4', {}, title), h('p', { class: 'pre' }, String(text).split('\n').map((l, i) => {
    const m = l.match(/^([^:]{1,28}):(\s.*)$/);
    return [i ? '\n' : null, m ? [h('b', {}, m[1]), ':', m[2]] : l];
  }))] : null);
  const auto = describeAutomation(project).filter((l) => !/^Legal-move checking/.test(l));
  const any = ['intro', 'overview', 'setup', 'objective', 'turnRules', 'turnEnd', 'endGame', 'scoring'].some((k) => r[k]?.trim());
  return h('div', { class: `pv-rules ${brief ? 'brief' : ''}` },
    // The welcome screen shows the story at the top instead.
    !brief && intro && r.intro?.trim() ? h('p', { class: 'pre pv-rules-intro' }, r.intro) : null,
    brief ? (r.overview?.trim() ? h('p', { class: 'pre' }, r.overview) : null) : sec(t('The game'), r.overview),
    key ? symbolKey(project) : null,
    sec(t('Set-up'), r.setup), sec(t('How to win'), r.objective), sec(t('On your turn'), [r.turnRules, r.turnEnd].filter((x) => x?.trim()).join('\n')),
    [sec(t('End of the game'), r.endGame), named(t('Scoring'), r.scoring)],
    !any ? h('p', { class: 'muted' }, t('This game has no written rules yet.')) : null,
    !brief && auto.length && locale() === 'en' ? h('details', { class: 'pv-exact' }, h('summary', {}, 'Exact rules the app uses'),
      h('ul', {}, auto.map((l) => h('li', { class: l.startsWith('  ') ? 'sub' : '' }, l.trim())))) : null);
}

// The rules of a set-collection game at a glance: the actions by type (pick
// up, play, steal), the sets as small cards from lowest score to highest, and
// the written rules folded away. pw: the reader's spirit, shown in a box.
function quickRules(project, { brief = false, C = null, pw = null } = {}) {
  const S = setsCfg(project);
  const r = project.rules || {};
  const zl = (id) => zoneLabel(project, id);
  const scoreZone = (id) => (S.zones || []).find((z) => z.zone === id);
  const sec = (title, ...body) => h('section', { class: 'pv-qr-sec' }, h('h4', {}, title), body);
  const act = (icon, name, sub, ...opts) => h('div', { class: 'pv-qr-act' },
    h('div', { class: 'pv-qr-act-head' }, h('span', { class: 'pv-qr-ico', 'aria-hidden': 'true' }, icon), h('b', {}, name)),
    h('p', { class: 'pv-qr-from' }, sub),
    h('ul', {}, opts.filter(Boolean).map((o) => h('li', {}, o))));
  const market = zoneDef(project, S.marketZone)?.name?.toLowerCase() || t('face-up cards');
  const takeTo = S.takeTo || [];
  const pick = takeTo.length || S.swap || S.draw !== false
    ? act('⤴', t('Pick up'), t('one of the {cards}; the deck fills the gap', { cards: market }),
      ...takeTo.map((z) => (z === 'hand' ? h('span', {}, ...bold(t('into your *hand*'))) : h('span', {}, ...bold(t('straight into your *{zone}*', { zone: zl(z) }))))),
      S.draw !== false ? h('span', {}, t('or draw the top card of the deck')) : null)
    : null;
  const play = act('⤵', t('Play'), t('a card from your hand'),
    ...(S.zones || []).filter((z) => zoneDef(project, z.zone)).map((z) => {
      const def = zoneDef(project, z.zone);
      const how = def.faceUp === false || z.secret ? t('face down, safe') : S.giveZone === z.zone ? t('face up: lone cards can be stolen') : t('face up');
      return h('span', {}, ...bold(t('to your *{zone}* - {how}', { zone: zl(z.zone), how })));
    }));
  const own = (S.giveFrom || ['hand']).includes(S.giveZone);
  const steal = S.giveZone ? act('⇄', S.captureZone ? t('Steal') : t('Give'),
    own ? t('a card from your hand or one of your lone {cards}, into another player\'s {zone}', { cards: zoneDef(project, S.giveZone)?.name || '', zone: zl(S.giveZone) }) : t('a card from your hand, into another player\'s {zone}', { zone: zl(S.giveZone) }),
    S.captureZone ? h('span', {}, ...bold(t('if it completes a set with their lone cards, *claim the set into your {zone}*', { zone: zl(S.captureZone) }))) : null,
    S.giveNeedsTrick === false ? h('span', {}, t('if not, it stays there as their lone card')) : h('span', {}, t('only when it completes a set'))) : null;
  const n = Number(S.actions) || 1;
  const limit = Number(S.handLimit) || 0;
  const lead = String(r.overview || '').trim().split('\n')[0];
  const auto = S.arrange === 'auto' && scoreZone(S.giveZone);
  return h('div', { class: `pv-qr ${brief ? 'brief' : ''}` },
    lead ? h('p', { class: 'pv-qr-lead' }, lead) : null,
    symbolKey(project),
    r.setup?.trim() ? sec(t('Set-up'), h('p', {}, r.setup)) : null,
    sec(tn(n, 'On your turn: {n} action', 'On your turn: {n} actions'),
      h('div', { class: 'pv-qr-acts' }, pick, play, steal),
      h('p', { class: 'pv-qr-note' }, [n > 1 ? t('Any mix of actions - the same one twice is fine.') : null,
        auto ? t('Your {zone} sort themselves into sets; a card in no set is a lone card.', { zone: zoneDef(project, S.giveZone).name }) : null,
        limit ? `${tn(limit, 'End your turn with at most {n} card in your hand:', 'End your turn with at most {n} cards in your hand:')} ${S.marketDiscard && S.marketDiscard !== 'off' ? (S.marketDiscard === 'reveal' ? t('put the rest on top of face-up cards. Taking a covered card uncovers the one under it.') : t('put the rest on top of face-up cards. Taking a covered card takes the cards under it too (hand or Night, your choice).')) : t('discard the rest.')}` : null].filter(Boolean).join(' '))),
    sec(t('Scoring'),
      h('ul', { class: 'pv-cs-notes' },
        multiplierNotes(project).map((x) => h('li', { class: 'pv-cs-mult' }, x)),
        h('li', {}, S.cardsScore ? t('Every card scores its value, in a set or not; a set adds its bonus on top.') : t('Only cards in a set score; each card counts in one set.'))),
      pw ? powerBox(project, pw, t('Your spirit: the {spirit}', { spirit: pw.name })) : null,
      setsGuide(project, C || setsCompiled(project, null, null))),
    r.endGame?.trim() ? sec(t('End of the game'), h('p', {}, r.endGame)) : null,
    h('details', { class: 'pv-qr-full' }, h('summary', {}, t('The full written rules')), rulesContent(project, false, { intro: !brief, key: false })));
}

// ================================================================ online rooms
// Links: play.html#room=CODE. The seat secret is kept per room in this browser.
const roomLink = (code) => `${location.origin}${location.pathname}#room=${code}`;
function roomHash(code) {
  const flags = (location.hash.match(/(?:fast|debug)=1/g) || []).map((f) => `&${f}`).join('');
  history.replaceState(null, '', `#room=${code}${flags}`);
}
function stopRoomPoll() { if (room?.timer) { clearInterval(room.timer); room.timer = null; } }

// Opened from a room link: join, wait, or carry on playing.
async function openRoom(code) {
  let lob;
  try {
    lob = await rooms.lobby(code);
    await loadSharedGame(lob.shareToken);
  } catch (e) {
    return message(t('Room not found'), h('p', {}, e.message));
  }
  document.title = base.name;
  theme = applyTheme(base);
  const mine = roomSeat.get(code);
  room = { code, secret: mine?.secret || null, seat: mine?.seat ?? null, version: 0, shareToken: lob.shareToken };
  if (lob.status === 'closed') return message(t('This room has closed'), h('a', { class: 'btn primary', href: `#s=${lob.shareToken}`, onclick: () => setTimeout(() => location.reload()) }, t('Start a new game')));
  if (room.secret) {
    try {
      const v = await rooms.view(code, room.secret, '');
      return v.status === 'waiting' ? lobbyScreen(v.lobby) : enterRoomGame();
    } catch (e) {
      if (e.status !== 403) return message(t('Could not reach the room'), h('p', {}, e.message));
      roomSeat.clear(code);
      room.secret = null;
    }
  }
  if (lob.status === 'waiting') return joinScreen(lob);
  return message(t('This game has already started'), h('p', {}, t('Ask the host to start a new room for you.')));
}

const seatKind = (s) => ({ human: s.host ? t('Host') : t('Player'), open: t('Waiting for a friend…'), basic: t('Basic AI'), mean: t('Mean AI'), bold: t('Bold AI'), random: t('Random AI') }[s.type] || s.type);
const seatIcon = (s) => ({ open: '👥', basic: '🤖', mean: '😈', random: '🎲' }[s.type] || (s.seat === room?.seat ? '🙂' : '🧑'));
function spiritName(id) {
  if (!id || id === 'none') return '';
  if (id === 'random') return t('Random spirit');
  return (setsCfg(base).powers?.list || []).find((x) => x.id === id)?.name || id;
}

// Set games with card art: each seat's picture is its spirit's round
// picture, or with no spirit a player's (cardBack.faces, one per seat in
// turn, each with its colour); older games tint the card back's hooded figure.
const HOOD_HUES = [210, 0, 40, 275, 165, 320];
const seatFaces = (project) => project.cardBack?.faces || [];
const hoodHue = (project, i) => {
  const faces = seatFaces(project);
  return faces.length && faces[(Number(i) || 0) % faces.length].hue != null ? faces[(Number(i) || 0) % faces.length].hue : HOOD_HUES[(Number(i) || 0) % HOOD_HUES.length];
};
const usesHoods = (project) => isSets(project) && !!(project.cardBack?.thumb || seatFaces(project).length);
// A round profile picture (thumb, and thumbSmall for phones).
const faceChip = (o, title) => h('span', { class: 'pv-chipcard pv-face', title, style: thumbStyle(o) });
function hoodChip(project, i) {
  const faces = seatFaces(project);
  if (faces.length) return faceChip(faces[(Number(i) || 0) % faces.length], t('No spirit'));
  const b = project.cardBack || {};
  return h('span', { class: 'pv-chipcard pv-hood', style: { '--hood': `url("${absUrl(b.thumb)}")`, '--hue': hoodHue(project, i) }, title: t('No spirit') });
}
// A spirit's picture: its round profile picture, or its game card if it has none.
function spiritFace(project, pw) {
  const d = spiritDef(project, pw);
  return pw?.thumb && d ? faceChip(pw, cardText(d)) : defChip(d);
}
// A seat's picture and colour, from its spirit (an id, or 'random' / 'none').
function seatLook(project, spiritId, i) {
  const sp = (setsCfg(project).powers?.list || []).find((x) => x.id === spiritId);
  const card = sp && spiritDef(project, sp);
  return card ? { icon: spiritFace(project, sp), colour: card.color } : { icon: hoodChip(project, i), colour: `hsl(${hoodHue(project, i)} 45% 48%)` };
}

// One seat as a tile in the join screen and the waiting area.
function roomSeatTile(s, i, extra = null) {
  const me = s.seat === room?.seat;
  const look = usesHoods(base) ? seatLook(base, s.spirit, s.seat) : null;
  return h('div', { class: `pv-seat-tile ${me ? 'me' : ''} ${s.type === 'open' ? 'waiting' : ''} ${look ? 'has-seat' : ''}`, style: { '--hue': me ? 140 : (i * 67) % 360, '--seat': look?.colour } },
    h('div', { class: 'pv-tile-head' },
      h('span', { class: 'pv-tile-no' }, String(s.seat + 1)),
      look ? look.icon : h('span', { class: 'pv-avatar small' }, seatIcon(s)),
      h('span', { class: 'pv-tile-who' },
        h('b', { class: 'pv-tile-name' }, s.type === 'human' ? (me ? t('{name} (you)', { name: s.name }) : s.name) : seatKind(s)),
        h('small', {}, s.type === 'human' ? [s.host ? `👑 ${t('Host')} · ` : '', s.ready ? `✓ ${t('Ready')}` : t('Not ready yet')] : s.type === 'open' ? t('Share the code') : t('Bot'))),
      s.type === 'human' ? h('span', { class: `pv-online ${s.online ? 'on' : ''}`, title: s.online ? t('Online') : t('Not seen recently') }) : null),
    spiritName(s.spirit) ? h('div', { class: 'pv-tile-spirit small' }, '✨ ', spiritName(s.spirit)) : null,
    extra);
}

function roomHeader(lob, subtitle) {
  return [
    h('div', { class: 'pv-title' }, h('div', {}, h('h1', {}, base.name), h('p', { class: 'pv-tagline' }, subtitle))),
    h('div', { class: 'pv-room-code-box' },
      h('div', {}, h('span', { class: 'field-label' }, t('Room code')), h('div', { class: 'pv-room-code' }, lob.code)),
      h('div', { class: 'pv-room-share' },
        h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(roomLink(lob.code)); toast(t('Link copied')); } catch { toast(roomLink(lob.code), 'info', 8000); } } }, `🔗 ${t('Copy link')}`),
        navigator.share ? h('button', { class: 'btn', onclick: () => navigator.share({ title: base.name, text: t('Join my game of {game}: room {code}', { game: base.name, code: lob.code }), url: roomLink(lob.code) }).catch(() => {}) }, `📤 ${t('Share')}`) : null)),
  ];
}

// Someone opened the room link: their name and a free seat, then the waiting area.
function joinScreen(lob) {
  const open = lob.seats.filter((s) => s.type === 'open');
  let pick = open[0]?.seat;
  const nameIn = h('input', { type: 'text', class: 'pv-join-name', value: prefs().name || '', placeholder: t('Your name'), maxlength: 20, 'aria-label': t('Your name') });
  const problem = h('p', { class: 'pv-seat-problem', role: 'status' });
  const btn = h('button', { class: 'btn primary pv-start', disabled: !open.length }, open.length ? t('Join the game') : t('The room is full'));
  const seatsBox = h('div', { class: 'pv-seat-tiles' });
  const draw = () => seatsBox.replaceChildren(...lob.seats.filter((s) => s.type !== 'none').map((s, i) => {
    const el = roomSeatTile(s, i);
    if (s.type === 'open') {
      el.classList.add('pickable');
      el.classList.toggle('picked', s.seat === pick);
      el.setAttribute('role', 'button');
      el.title = t('Sit here');
      el.onclick = () => { pick = s.seat; draw(); };
    }
    return el;
  }));
  btn.onclick = async () => {
    const name = nameIn.value.trim();
    if (!name) { problem.textContent = t('Type your name'); nameIn.focus(); return; }
    btn.disabled = true;
    try {
      const res = await rooms.join(lob.code, { name, seat: pick });
      roomSeat.set(lob.code, { secret: res.secret, seat: res.seat });
      savePrefs({ ...prefs(), name });
      Object.assign(room, { secret: res.secret, seat: res.seat });
      lobbyScreen(res.lobby);
    } catch (e) {
      problem.textContent = e.message;
      btn.disabled = false;
      try { lob = await rooms.lobby(lob.code); draw(); } catch { /* keep the old one */ }
    }
  };
  draw();
  app.replaceChildren(h('div', { class: 'pv-welcome' }, h('div', { class: 'pv-panel wide pv-room pv-setup' },
    ...roomHeader(lob, t('You have been invited to an online game')),
    h('div', { class: 'pv-howto-row' }, h('button', { class: 'btn pv-howto-btn', onclick: () => openTour(base, 'join') }, `? ${t('How to play')}`), languagePicker()),
    h('div', { class: 'pv-form' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('Your name')), nameIn),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, open.length > 1 ? t('Choose a free seat') : t('Players')), seatsBox),
      problem, btn))));
  nameIn.focus();
  if (!tourSeen(tourKeyNow(), base)) openTour(base, 'join');
}

// The waiting area: who is here, ready ticks; the host fills the seats and starts.
function lobbyScreen(lob) {
  stopRoomPoll();
  const draw = (l) => {
    lob = l;
    const me = l.seats.find((s) => s.seat === room.seat);
    const host = !!me?.host;
    const openSeats = l.seats.filter((s) => s.type === 'open');
    const notReady = l.seats.filter((s) => s.type === 'human' && !s.ready).map((s) => s.name);
    const why = openSeats.length ? tn(openSeats.length, '{n} seat is still waiting for a friend - share the code, or give it to a bot.', '{n} seats are still waiting for a friend - share the code, or give them to a bot.') : notReady.length ? t('Waiting for {names} to be ready.', { names: list(notReady) }) : '';
    const problem = h('p', { class: 'pv-seat-problem', role: 'status' });
    const seatControls = (s) => {
      if (!host || s.host || s.type === 'none') return null;
      const types = [['open', t('Friend'), '👥'], ['random', t('Random'), '🎲'], ['basic', t('Basic'), '🤖'], ['mean', t('Mean'), '😈'], ['bold', t('Bold'), '🎯']];
      const set = (type) => async () => { try { draw(await rooms.seat(l.code, room.secret, { seat: s.seat, type })); } catch (e) { problem.textContent = e.message; } };
      if (s.type === 'human') return h('button', { class: 'btn small pv-remove', onclick: set('open') }, t('Remove {name}', { name: s.name }));
      return h('div', { class: 'pv-seg many' }, types.map(([type, label, icon]) => h('button', { type: 'button', class: s.type === type ? 'on' : '', onclick: set(type) }, h('span', { class: 'pv-seg-icon' }, icon), h('span', { class: 'pv-seg-label' }, label))),
        h('button', { type: 'button', title: t('Leave this seat empty'), onclick: set('none') }, h('span', { class: 'pv-seg-icon' }, '✕'), h('span', { class: 'pv-seg-label' }, t('Empty'))));
    };
    const startBtn = host ? h('button', {
      class: 'btn primary pv-start', disabled: !!why,
      onclick: async () => { startBtn.disabled = true; try { await rooms.start(l.code, room.secret); enterRoomGame(); } catch (e) { problem.textContent = e.message; startBtn.disabled = false; } },
    }, t('Start the game')) : null;
    const readyBtn = !host && me ? h('button', {
      class: `btn ${me.ready ? '' : 'primary'} pv-start`,
      onclick: async () => { try { draw((await rooms.ready(l.code, room.secret, !me.ready))); } catch (e) { problem.textContent = e.message; } },
    }, me.ready ? t('Not ready after all') : `${t("I'm ready")} ✓`) : null;
    problem.textContent = why && host ? why : '';
    app.replaceChildren(h('div', { class: 'pv-welcome' }, h('div', { class: 'pv-panel wide pv-room pv-setup' },
      ...roomHeader(l, host ? t('Send the room code or link to your friends') : t('Waiting for the host to start the game')),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('Players')),
        h('div', { class: 'pv-seat-tiles' }, l.seats.filter((s) => s.type !== 'none').map((s, i) => roomSeatTile(s, i, seatControls(s))))),
      problem,
      h('div', { class: 'pv-room-actions' }, startBtn, readyBtn, h('button', { class: 'btn', onclick: () => leaveRoom() }, host ? t('Close the room') : t('Leave'))),
      h('p', { class: 'muted small pv-fine' }, t('Games are recorded to help improve this game while it is being designed.')))));
  };
  draw(lob);
  room.timer = setInterval(async () => {
    try {
      const v = await rooms.view(room.code, room.secret, '');
      if (v.status === 'waiting') {
        if (v.version !== lob.version) draw(v.lobby);
      } else if (v.status === 'closed') {
        stopRoomPoll();
        roomSeat.clear(room.code);
        message(t('The host closed the room'), h('a', { class: 'btn primary', href: `#s=${room.shareToken || api.shareToken()}`, onclick: () => setTimeout(() => location.reload()) }, t('Start your own game')));
      } else {
        enterRoomGame();
      }
    } catch (e) {
      if (e.status === 403) { stopRoomPoll(); roomSeat.clear(room.code); message(t('You are no longer in this room'), h('p', {}, t('The host gave your seat to someone else.'))); }
    }
  }, 3000);
}

// The game starts (or this browser comes back to it): play from the server's view.
async function enterRoomGame() {
  stopRoomPoll();
  let v;
  try { v = await rooms.view(room.code, room.secret, '', true); } catch (e) { return message(t('Could not reach the game'), h('p', {}, e.message)); }
  game = localizeProject(sharedImages(normalizeProject(v.game), v.shareToken));
  warmImages(game);
  room.shareToken = v.shareToken;
  HUMAN = v.pid;
  st = v.state;
  Object.assign(room, { version: v.version, lobby: v.lobby, seatOf: v.seatOf || {} });
  avatars = {};
  for (const p of st.players) avatars[p.id] = p.id === HUMAN ? '🙂' : p.controller === 'human' ? '🧑' : (theme.opponents.find(([n]) => n === p.name)?.[1] || '🤖');
  handSeen = null; arrived.clear();
  bubbles = {}; feed = []; thinking = null; lastHandSeen = 0; sel = null; selMarket = null; stackSel = [];
  moves = {}; dayCache = null;
  session = null;
  pushFeed({ text: t('Online game {code}: {players}.', { code: room.code, players: st.players.map((p) => (p.id === HUMAN ? t('you') : p.name)).join(', ') }), kind: 'sys' });
  catchUp(0, true);
  feedSeen = feedTotal;
  render();
  if (st.status === 'ended') return gameOver();
  if (st.powers && st.turn.number <= st.players.length) showSpirits(HUMAN, true);
  room.timer = setInterval(pollRoom, 1500);
  turnTitle();
}

async function pollRoom() {
  if (!room?.secret || room.busy || room.acting || document.hidden) return;
  room.busy = true;
  try {
    const v = await rooms.view(room.code, room.secret, room.version);
    if (!v.unchanged && !room.acting) applyRoomView(v);
  } catch (e) {
    if (e.status === 403) { stopRoomPoll(); message(t('You are no longer in this game'), h('p', {}, e.message)); }
  } finally {
    room.busy = false;
  }
}

function applyRoomView(v) {
  // (A poll answered after a move was saved can carry an older view.)
  if (room.version && v.version && v.version < room.version) return;
  const from = st?.log.length || 0;
  const wasMine = st && myTurn();
  st = v.state;
  Object.assign(room, { version: v.version, lobby: v.lobby, seatOf: v.seatOf || room.seatOf });
  catchUp(from);
  render();
  if (!wasMine && st.status === 'playing' && myTurn()) toast(`🔔 ${t('Your turn')}`, 'info', 3000);
  turnTitle();
  if (st.status === 'ended') { stopRoomPoll(); gameOver(); }
}

const turnTitle = () => { document.title = room && st?.status === 'playing' && myTurn() ? `● ${t('Your turn')} · ${game.name}` : (game || base).name; };

// Online, the move shows at once (played on a copy of this seat's view) while
// the server saves it, so the card does not vanish until the reply comes. The
// server's view then replaces the guess; if it refuses, the old view is back.
async function roomAct(action) {
  sel = null; selMarket = null; stackSel = [];
  const before = st;
  const guess = guessMove(action);
  guessShown = !!guess;
  room.acting = (room.acting || 0) + 1;
  if (guess) { st = guess; render(); }
  try {
    const v = await rooms.act(room.code, room.secret, action);
    st = before; // (the feed and pop-ups work from the log as it was)
    applyRoomView(v);
    return true;
  } catch (e) {
    st = before;
    toast(e.message, 'error', 4000);
    render();
    return false;
  } finally {
    room.acting--;
  }
}

let guessShown = false; // the last online move was drawn before the server answered
// This seat's view with the move played, or null when the move would turn up
// a card this seat cannot see yet (or the copy cannot play it).
function guessMove(action) {
  if (!st || action?.type === 'endTurn' || isDuel(game)) return null; // (a duel move can turn up hidden cards and others' plans)
  try {
    const s2 = clone(st);
    apply(game, s2, { actor: HUMAN, ...action });
    // A card turned face up that this seat has not seen (an opening card) stays
    // face down until the server's view shows it; one coming to this seat
    // (a card drawn) means no guess.
    for (const c of Object.values(s2.cards)) if (!c.defId) c.faceUp = false;
    if (Object.values(s2.cards).some((c) => !c.defId && isVisibleTo(game, s2, c.uid, HUMAN))) return null;
    return s2;
  } catch {
    return null;
  }
}

// A small dot by another person's name: online or away.
function roomPresence(pid) {
  if (!room?.lobby) return null;
  const s = room.lobby.seats?.[room.seatOf?.[pid]];
  if (!s || s.type !== 'human' || pid === HUMAN) return null;
  return h('span', { class: `pv-online ${s.online ? 'on' : ''}`, title: s.online ? t('Online') : s.left ? t('Left the game: a Basic AI plays for them') : t('Away: after 2 minutes a Basic AI plays their turn') });
}

async function leaveRoom() {
  stopRoomPoll();
  if (room?.secret) { try { await rooms.leave(room.code, room.secret); } catch { /* gone already */ } }
  backToShare();
}

function backToShare() {
  stopRoomPoll();
  const token = room?.shareToken || api.shareToken();
  if (room) roomSeat.clear(room.code);
  room = null;
  location.hash = token ? `s=${token}` : '';
  location.reload();
}

// ================================================================ start / save
// Every card picture loaded and decoded once, and kept: a redraw then paints
// the cards at once instead of blanking them while Safari decodes again.
const warm = new Map();
function warmImages(project) {
  const urls = [...project.cards.map((c) => c.image), project.cardBack?.image, ...(isSets(project) ? setsCfg(project)?.powers?.list || [] : []).map((p) => (typeof p === 'object' ? spiritDef(project, p)?.image : null))].filter(Boolean);
  for (const url of urls) {
    if (warm.has(url)) continue;
    const img = new Image();
    img.src = url;
    img.decode?.().catch(() => {});
    warm.set(url, img);
  }
}

function start() {
  // The cards this player has earned so far (progress.js).
  game = myDeck(applyVariants(base, choices.picks));
  warmImages(game);
  // The seats in order, empty ones left out: player 1, 2, ... (you can be any of them).
  let live = choices.seats.filter((x) => x.type !== 'none').map((x) => ({ ...x }));
  // The first game is a guided one (guide.js): you go first.
  const guided = !room && isSets(game) && tipsOn() && usesUnlocks(base) && canGuide(game)
    && (readProgress(base.id).counted.length === 0 || /[#&]guided=1/.test(location.hash)) && live.some((x) => x.type === 'human');
  if (guided) { const i = live.findIndex((x) => x.type === 'human'); live = [...live.slice(i), ...live.slice(0, i)]; }
  const n = live.length;
  avatars = {};
  const players = [];
  let k = 0;
  // A Random AI seat becomes one of its bots now (kept for the session record).
  const kindOf = (x) => {
    const kind = SEAT_SOURCE.find((y) => y.id === x.type);
    return kind?.pick ? kind.pick[Math.floor(Math.random() * kind.pick.length)] : x.type;
  };
  live.forEach((x) => { x.plays = kindOf(x); });
  live.forEach((x, j) => {
    const pid = `p${j + 1}`;
    if (x.type === 'human') {
      HUMAN = pid;
      players.push({ name: choices.name, controller: 'human' });
      avatars[pid] = '🙂';
    } else {
      const [name, emoji] = theme.opponents[k++ % theme.opponents.length];
      players.push({ name, controller: SEAT_SOURCE.find((y) => y.id === x.plays)?.controller || 'ai-random' });
      avatars[pid] = emoji;
    }
  });
  const opp = players.filter((x) => x.controller !== 'human').map((x) => [x.name]);
  // Spirits seat by seat: a chosen one, a random one, or none.
  if (isSets(game) && setsCfg(game).powers?.list?.length) {
    const fixed = {};
    // Only the spirits this player has earned (progress.js), however the seats were saved.
    // (A new object: the project's own settings stay as they are.)
    const all = game.automation.sets.powers.list;
    const mine = openSpirits(base.id, base);
    const list = all.filter((x) => mine.has(x.id));
    live.forEach((x) => { if ((x.spirit !== 'random' && !mine.has(x.spirit)) || (x.spirit === 'random' && !list.length)) x.spirit = 'none'; });
    live.forEach((x, j) => { if (x.spirit !== 'random') fixed[`p${j + 1}`] = x.spirit || 'none'; });
    game.automation.sets.powers = { ...game.automation.sets.powers, list, mode: live.some((x) => x.spirit && x.spirit !== 'none') ? 'random' : 'off', fixed };
  }
  try {
    // (askWards: with one person at the table, they are asked whether to give
    // up a Defender when a bot raids their sets.)
    const people = players.filter((x) => x.controller === 'human').length;
    st = createGame(game, { players, options: { pauseTricks: isTricks(game), pauseHands: true, askWards: people === 1 } });
  } catch (e) {
    return message(t('This game cannot start yet'), h('p', {}, e.message));
  }
  if (guided && rigDeal(game, st, HUMAN)) st.guide = { v: 1 };
  handSeen = null; arrived.clear();
  bubbles = {}; feed = []; thinking = null; lastHandSeen = 0; saveFailed = false; sel = null; selMarket = null; stackSel = [];
  moves = {}; dayCache = null;
  const picksText = Object.fromEntries((base.variants || []).filter((v) => v.id in choices.picks).map((v) => [v.label, v.choices[choices.picks[v.id] ?? v.default ?? 0]?.label]));
  const label = (id) => SEAT_SOURCE.find((y) => y.id === id)?.label; // (the record is in English)
  const seatsText = live.map((x, j) => `${j + 1}: ${label(x.type)}${x.plays !== x.type ? ` = ${label(x.plays)}` : ''}${x.spirit && x.spirit !== 'none' ? ` (${x.spirit})` : ''}`).join(', ');
  session = {
    id: uid('v_'),
    name: `Player view: ${choices.name} - ${new Date().toLocaleString()}`,
    projectId: base.id,
    created: Date.now(),
    source: { kind: shareInfo ? 'share' : 'player', via: shareInfo?.label || 'test bench', playerName: choices.name },
    options: { opponents: n - 1, seats: seatsText, choices: picksText },
    telemetry: preTele.splice(0),
    state: st,
  };
  tele('start', { opponents: n - 1, seats: seatsText, choices: picksText, viewport: `${innerWidth}x${innerHeight}`, browser: navigator.userAgent });
  pushFeed({ text: t('New game: {name} against {others}.', { name: choices.name, others: opp.map((o) => o[0]).join(', ') }), kind: 'sys' });
  catchUp(0, true);
  feedSeen = feedTotal;
  save(true);
  render();
  advance();
  if (st.powers) showSpirits(HUMAN, true);
}

// What happens before a game starts (the tour) is kept and added to its record.
let preTele = [];
function tele(type, data = {}) {
  const e = { t: Date.now(), turn: st?.turn.number, type, ...data };
  if (session && st) session.telemetry.push(e);
  else preTele = [...preTele, e].slice(-60);
}

function save(now = false) {
  if (room || !session) return; // a room's game is saved by the server
  clearTimeout(saveTimer);
  const go = async () => {
    session.state = st;
    // A finished game through a share link: its people's scores go on the link's high score table.
    if (shareInfo && st?.status === 'ended') session.scores = scoreEntries(game, st, { sid: session.id, via: 'solo' });
    try {
      await api.saveSession(base.id, session);
      if (shareInfo) dropQueued(api.shareToken(), session.id);
    } catch (e) {
      // Offline (or the server out of reach): kept on this device and sent later.
      const kept = shareInfo && (!isOnline() || e instanceof TypeError) && queueSave(api.shareToken(), { ...session, updated: Date.now() });
      if (kept) {
        if (!saveFailed) toast(t('Offline: this game is kept on this device and saved when you are back online.'), 'info', 5000);
      } else if (!saveFailed) toast(t('Could not save this game: {why}', { why: e.message }), 'warn', 6000);
      saveFailed = true;
    }
  };
  if (now) return go();
  saveTimer = setTimeout(go, 700);
}

// ================================================================ events -> feed, bubbles, celebrations
function pushFeed(item) {
  feed.unshift({ ...item, t: Date.now() });
  feed = feed.slice(0, 60);
  feedTotal++;
  if (feedOpen) feedSeen = feedTotal;
}

// Turn new public log entries into feed lines and speech bubbles.
function catchUp(from, quiet = false) {
  const touched = recordMoves(from);
  for (const e of st.log.slice(from)) {
    if (e.type === 'assess' || e.data?.kind === 'reasoning' || e.data?.kind === 'feedback') continue;
    if (e.type === 'setup' || e.type === 'shuffle' || e.type === 'pause') continue;
    if (e.actor === 'system' && e.type === 'note') continue; // harness warnings stay in the test bench log
    // Your own moves in full. The engine names you "You", so "You's" reads as "your".
    let text = symbolize(logLine(e));
    if (locale() === 'en' && e.actor === HUMAN && /^You\b/.test(text)) text = text.replace(/\btheir\b/g, 'your');
    const kind = ['trick', 'hand', 'endGame', 'trump', 'score', 'steal'].includes(e.type) ? 'big' : ['penalty', 'announce', 'final'].includes(e.type) ? 'alert' : e.actor === HUMAN ? 'me' : 'play';
    pushFeed({ text, kind, actor: e.actor });
    if (player(st, e.actor) && ['play', 'draw', 'pass', 'announce', 'move', 'endTurn', 'swap', 'take', 'placeUnder', 'steal', 'give', 'discard', 'stack', 'retire', 'raid'].includes(e.type)) bubbles[e.actor] = text.replace(new RegExp(`^${escapeRe(player(st, e.actor).name)}:?\\s*`), '').replace(/; [^;.]+ replaces it\./, '.');
    if (!quiet && e.type === 'stack' && e.actor === HUMAN) toast(`🔒 ${t('{set} stacked - nobody can take it now.', { set: t(e.data.combo) })}`, 'info', 2500);
    else if (!quiet && e.type === 'steal' && e.data?.raid && (e.actor === HUMAN || e.data.victim === HUMAN)) toast(`${e.actor === HUMAN ? '🎉' : '😱'} ${logLine(e)}`, e.actor === HUMAN ? 'win' : 'warn', 4500);
    else if (!quiet && e.type === 'steal' && e.actor === HUMAN) toast(`🎉 ${t("You completed {who}'s {set} and took it!", { who: player(st, e.data.victim).name, set: t(e.data.combo) })}${e.data.gain ? ` +${e.data.gain}` : ''}`, 'win', 3500);
    else if (!quiet && e.type === 'steal' && e.data?.victim === HUMAN) toast(`😱 ${t('{who} completed your {set} and took it!', { who: player(st, e.actor).name, set: t(e.data.combo) })}`, 'warn', 4000);
    else if (!quiet && e.type === 'play' && e.actor === HUMAN && e.data?.gain > 0) toast(e.data.combo ? `🎉 ${t('{set} complete!', { set: t(e.data.combo) })} +${e.data.gain}` : `🎉 ${t('Your sets improved:')} +${e.data.gain}`, 'win', 3000);
    else if (!quiet && e.type === 'final') toast(`🌕 ${logLine(e)}`, 'moon', 7000);
  }
  if (!quiet) celebrate();
  // A turn another player has just finished pops up (a bot's turn in a local
  // game waits for it in advance()).
  if (!quiet && !(running && !room)) {
    const done = touched.filter((pid) => pid !== HUMAN && (st.status !== 'playing' || activePlayer(st).id !== pid));
    if (done.length && flashOnPanels()) done.forEach((pid) => flashMove(pid));
    else if (done.length) flashMove(done.at(-1));
  }
}
// A log entry as this player is told it, in their language: the engine keeps
// each message as a template with its values (msg; publicMsg is what the
// others are told; an online room sends others' entries with msg already the
// public one). English, and entries with no template, use the engine's text.
// The engine's option labels, reasons and summaries, in the player's language
// (the engine gives each as a message too: see labelled in engine.js).
const optLabel = (o) => (o?.msg && locale() !== 'en' ? renderMessage(o.msg) : o?.label || '');
const lmSummary = (lm) => (lm?.summaryMsg && locale() !== 'en' ? renderMessage(lm.summaryMsg) : lm?.summary || '');
const lmWhy = (lm, u) => (lm?.cardsMsg?.[u] && locale() !== 'en' ? renderMessage(lm.cardsMsg[u]) : lm?.cards?.[u] || '');
function logLine(e) {
  const own = e.actor === HUMAN;
  const m = own || room ? e.msg : e.publicMsg;
  if (locale() === 'en' || !m) return (own ? e.text : e.publicText ?? e.text).replace(/\bYou's\b/g, 'your');
  return renderMessage(m, { context: own ? 'you' : null });
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------------------------------------------------------------- moves pop-up
const MOVE_TYPES = ['take', 'play', 'give', 'steal', 'discard', 'swap', 'draw', 'stack', 'retire'];

// Everyone's Day points (the face-up scored zones), as anyone at the table sees them.
function dayPoints() {
  if (!st || !isSets(game)) return null;
  const zones = setsCfg(game).zones.filter((z) => !z.secret);
  return Object.fromEntries(st.players.map((p) => [p.id, zones.reduce((t, z) => {
    const zid = `${p.id}.${z.zone}`;
    return st.zones[zid] ? t + zoneTricks(game, st, zid).total * (Number(z.multiplier) || 1) : t;
  }, 0)]));
}

// The cards a move shows: their faces when everyone could see them, else backs.
function moveCards(e) {
  const d = e.data || {};
  const ids = {
    take: [d.with, ...(d.under || [])], play: [d.card], give: [d.card], steal: d.cards || [d.card],
    discard: [d.card], swap: [d.card, d.with], draw: d.cards || [], stack: d.cards || [], retire: d.cards || [],
  }[e.type] || [];
  const open = e.actor === HUMAN || e.publicText === e.text;
  return ids.filter(Boolean).map((u) => {
    const def = st.cards?.[u] && cardDef(game, st, u);
    const seen = def && (open || isVisibleTo(game, st, u, HUMAN));
    // A face-down card that is now in your own hand or sets is still one you did not see them take.
    return seen && !(e.type === 'take' && d.blind) && !(e.type === 'play' && /\.night$/.test(d.to || '') && !open) ? def.id : null;
  });
}

// Fold new log entries into each player's last turn. Returns the players whose turn changed.
function recordMoves(from) {
  if (!isSets(game)) return [];
  const before = dayCache;
  const touched = [];
  for (const e of st.log.slice(from)) {
    if (!MOVE_TYPES.includes(e.type) || !player(st, e.actor)) continue;
    let m = moves[e.actor];
    if (!m || m.turn !== e.turn) m = moves[e.actor] = { turn: e.turn, steps: [], before: before ? { ...before } : null, day: null };
    const name = player(st, e.actor).name;
    let text = symbolize(logLine(e));
    text = text.replace(new RegExp(`^${escapeRe(name)}:?\\s*`), '').replace(/[.!]$/, '');
    m.steps.push({ text, cards: moveCards(e) });
    if (!touched.includes(e.actor)) touched.push(e.actor);
  }
  dayCache = dayPoints();
  for (const pid of touched) {
    const m = moves[pid];
    if (!m.before || !dayCache) continue;
    m.day = Object.fromEntries(Object.keys(dayCache).map((k) => [k, { was: m.before[k] ?? 0, now: dayCache[k] }]).filter(([, v]) => v.was !== v.now || false));
    m.day[pid] ||= { was: m.before[pid] ?? 0, now: dayCache[pid] };
  }
  return touched;
}

// The pop-up: who moved, each action with its cards, and how Day points changed.
let moveBox = null;
let moveTimer = null;
function closeMove() {
  clearTimeout(moveTimer);
  moveBox?.remove();
  moveBox = null;
  document.removeEventListener('pointerdown', outsideMove, true);
}
function outsideMove(e) { if (moveBox && !moveBox.contains(e.target)) closeMove(); }
// What a player did on their last turn: each action with its cards, and how
// Day points changed.
function moveParts(pid) {
  const p = player(st, pid);
  const m = moves[pid];
  const pw = playerPower(game, st, pid);
  const dz = setsCfg(game).zones.find((z) => !z.secret);
  const dayName = dz ? [theme?.symbols?.[dz.zone], dayWord(game, dz.zone)].filter(Boolean).join(' ') : t('Day');
  const deltas = m?.day ? Object.entries(m.day) : [];
  const dayRow = deltas.length ? h('div', { class: 'pv-move-day' }, deltas.map(([k, v]) => {
    const d = v.now - v.was;
    const label = k === HUMAN ? t('Your {day}', { day: dayName }) : k === pid ? dayName : t("{who}'s {day}", { who: player(st, k).name, day: dayName });
    return h('span', { class: `pv-move-pts ${d > 0 ? 'up' : d < 0 ? 'down' : ''}` },
      `${label} `, d ? [`${v.was} → ${v.now}`, h('b', {}, d > 0 ? ` +${d}` : ` ${d}`)] : tn(v.now, '{n} pt, no change', '{n} pts, no change'));
  })) : null;
  const steps = m?.steps.length ? h('ol', { class: 'pv-move-steps' }, m.steps.map((x) => h('li', {},
    x.cards.length ? h('span', { class: 'pv-move-cards' }, x.cards.map((id) => { const d = id && game.cards.find((c) => c.id === id); return d ? cardFace(d, { size: 38 }) : cardBack(game, { size: 38 }); })) : null,
    h('span', { class: 'pv-move-text' }, x.text))))
    : h('p', { class: 'pv-move-none' }, t('No moves yet this game.'));
  return { p, m, pw, dayRow, steps };
}

function showMove(pid, { ms = 0 } = {}) {
  closeMove();
  if (!player(st, pid)) return;
  const { p, m, pw, dayRow, steps } = moveParts(pid);
  moveBox = h('div', { class: 'pv-move', role: 'status', 'aria-live': 'polite', onclick: () => closeMove() },
    // Compact, so it hides little of the table: one header line (who, spirit,
    // round, the Day change), then one row per action, its cards beside the text.
    h('div', { class: 'pv-move-head' },
      pw ? spiritFace(game, pw) : usesHoods(game) ? hoodChip(game, p.seat) : null,
      h('div', { class: 'pv-move-who' }, h('b', {}, p.name), h('small', {}, [pw?.name, t('round {n}', { n: Math.ceil((m?.turn || 0) / st.players.length) || 1 })].filter(Boolean).join(' · '))),
      dayRow,
      h('button', { class: 'pv-move-x', 'aria-label': t('Close'), onclick: () => closeMove() }, '✕')),
    steps);
  document.body.append(moveBox);
  setTimeout(() => document.addEventListener('pointerdown', outsideMove, true));
  if (ms) moveTimer = setTimeout(closeMove, ms);
}
// After a bot's (or another person's) turn: shown for a moment. On a tablet or
// larger screen it lies over that player's own Day and Night sets, so the next
// player need not wait for it: each player's shows in their own panel, several
// at once. On a phone it pops up in the middle and play waits for it.
const FLASH_MS = 2400;
const flashOnPanels = () => window.innerWidth >= 700;
const oppFlash = {}; // pid -> { at, until }
let flashTimer = 0;
function flashMove(pid, ms = FLASH_MS * Math.max(SPEED, 0.3)) {
  if (!moves[pid]?.steps.length) return;
  if (!flashOnPanels()) return showMove(pid, { ms });
  const now = Date.now();
  oppFlash[pid] = { at: now, until: now + ms };
  closeMove();
  render();
  scheduleFlashes();
}
// Redraw as each one starts to fade, and when it has gone.
function scheduleFlashes() {
  clearTimeout(flashTimer);
  const now = Date.now();
  const next = Object.values(oppFlash).flatMap((f) => [f.until - 350, f.until]).filter((t) => t > now).sort((a, b) => a - b)[0];
  for (const [pid, f] of Object.entries(oppFlash)) if (f.until <= now) delete oppFlash[pid];
  if (next) flashTimer = setTimeout(() => { scheduleFlashes(); render(); }, next - now + 10);
}
function dropFlash(pid) { delete oppFlash[pid]; scheduleFlashes(); render(); }

// Over an opponent's sets: their last turn (tap it to put it away).
function panelMove(pid) {
  const f = oppFlash[pid];
  const now = Date.now();
  if (!f || f.until <= now || !moves[pid]) return null;
  const { m, dayRow, steps } = moveParts(pid);
  const round = Math.ceil((m?.turn || 0) / st.players.length) || 1;
  return h('div', {
    class: `pv-opp-move ${now - f.at < 300 ? 'fresh' : ''} ${f.until - now <= 360 ? 'leaving' : ''}`,
    role: 'status', 'aria-live': 'polite', title: t('Tap to put away'),
    onclick: (e) => { e.stopPropagation(); dropFlash(pid); },
  }, h('div', { class: 'pv-opp-move-head' }, h('small', {}, t('Their turn · round {n}', { n: round })), dayRow), steps);
}

// "their Day sets" -> "their ☀️": the theme's symbols for zones, to keep messages short.
function symbolize(text) {
  const sym = theme?.symbols;
  if (!sym || !game) return text;
  for (const [id, icon] of Object.entries(sym)) {
    const name = zoneDef(game, id)?.name;
    if (name) text = text.replace(new RegExp(`\\b${escapeRe(name)}\\b`, 'g'), icon);
  }
  return text;
}

// The key to those symbols, for the rules: "☀️ Day sets: face up, scored ×2".
function symbolKey(project) {
  const sym = themeOf(project).symbols;
  if (!sym || !isSets(project)) return null;
  const zones = setsCfg(project).zones || [];
  const items = Object.entries(sym).map(([id, icon]) => {
    const def = zoneDef(project, id);
    const z = zones.find((x) => x.zone === id);
    if (!def) return null;
    const how = [def.faceUp === false || z?.secret ? t('face down, secret until the end') : t('face up'), z ? t('scored ×{n}', { n: Number(z.multiplier) || 1 }) : ''].filter(Boolean).join(', ');
    return h('span', { class: 'pv-symbol' }, h('b', {}, `${icon} ${def.name}`), `: ${how}`);
  }).filter(Boolean);
  return items.length ? h('p', { class: 'pv-symbols' }, items) : null;
}

// Congratulations for hands / rounds (tricks are celebrated on the pause banner).
function celebrate() {
  if (st.handsPlayed !== lastHandSeen && st.lastHand) {
    lastHandSeen = st.handsPlayed;
    const mine = st.lastHand.changes.find((c) => c.id === HUMAN || c.id === teamOf(st, HUMAN)?.id);
    const gained = mine ? Object.values(mine.deltas).reduce((a, b) => a + Math.max(0, b), 0) : 0;
    if (st.lastHand.winner === HUMAN) toast(`🎉 ${t('You went out first!')}${gained ? ` ${tn(gained, '+{n} point', '+{n} points')}` : ''}`, 'win', 3500);
    else if (gained) toast(`🎉 ${teamOf(st, HUMAN) ? tn(gained, 'Your team scores {n} point!', 'Your team scores {n} points!') : tn(gained, 'You score {n} point!', 'You score {n} points!')}`, 'win', 3500);
  }
}

// ================================================================ the loop
async function advance() {
  if (running || room) return; // in a room the server plays the bots

  running = true;
  try {
    while (st.status === 'playing' && !st.pending && !st.hand?.ward) {
      const p = activePlayer(st);
      if (!isAI(p.controller)) break;
      // Give the human a moment to catch an AI who forgot an announcement.
      await wait(st.catchable && st.catchable.pid !== HUMAN ? 2400 : 700);
      if (st.status !== 'playing' || st.pending || activePlayer(st).id !== p.id) continue;
      thinking = p.id;
      delete bubbles[p.id];
      render();
      const from = st.log.length;
      const t0 = Date.now();
      const turnNo = st.turn.number;
      try {
        const forced = guideBot(p);
        if (forced) {
          for (const a of forced) apply(game, st, { ...a, actor: p.id });
          finishTurn(game, st, p);
        } else await takeAiTurn(game, st, { ui: {} });
      } catch (e) {
        // Keep the game going: a quick bot plays this turn instead.
        tele('aiError', { player: p.name, error: e.message });
        pushFeed({ text: t("{who}'s AI could not answer ({why}) - a quick bot played this turn.", { who: p.name, why: e.message }), kind: 'alert' });
        if (st.status === 'playing' && activePlayer(st).id === p.id) {
          for (const a of randomBot(game, st, p.id).actions) { try { apply(game, st, { ...a, actor: p.id }); } catch { /* ignore */ } }
          finishTurn(game, st, p);
        }
      }
      tele('aiTurn', { player: p.name, ms: Date.now() - t0 });
      thinking = null;
      catchUp(from);
      save();
      render();
      // Set games: what they did pops up, and the next player waits for it.
      if (isSets(game) && moves[p.id]?.turn === turnNo && moves[p.id].steps.length) {
        flashMove(p.id);
        // (On a phone it covers the table, so the next player waits for it.)
        if (!flashOnPanels()) await wait(FLASH_MS);
      }
      if (st.catchable?.pid === HUMAN) await aiMayCatchHuman();
      await wait(250);
    }
  } finally {
    running = false;
  }
  turnStartedAt = Date.now();
  render();
  if (st.status === 'ended') gameOver();
}

// The guided game (guide.js): which of your turns this is (you went first),
// and the turn of the player before you that sets up a steal (once, in the
// second round).
const guideTurn = () => Math.floor((st.turn.number - 1) / st.players.length) + 1;
function guideBot(p) {
  if (!st.guide || st.guide.steal || st.players.indexOf(p) !== st.players.length - 1 || guideTurn() !== 2) return null;
  st.guide.steal = true;
  return stealSetup(game, st, p.id, HUMAN);
}

async function aiMayCatchHuman() {
  const C = st.catchable;
  const catcher = rollAiCatch(game, st);
  if (!catcher) return;
  await wait(900);
  if (st.catchable && st.catchable.pid === C.pid && st.catchable.id === C.id) {
    const from = st.log.length;
    apply(game, st, { type: 'catch', actor: catcher });
    catchUp(from);
    toast(`😬 ${t('{who} caught you - you didn\'t say "{what}"!', { who: player(st, catcher).name, what: C.label })}`, 'warn', 4000);
    save();
    render();
  }
}

// A move by the human. Returns false if it was not allowed.
async function act(action) {
  if (placeLater(action)) action = { ...action, under: 'later' };
  if (askAboutLone(action)) return false;
  offSetWarning(action);
  if (room?.secret && st) return roomAct(action);
  const full = { actor: HUMAN, ...action };
  if (st.guide && guideTurn() === 1 && action.type === 'take' && !checkAction(game, st, full)) rigTake(game, st, HUMAN, action, (st.hand?.actionsUsed || 0) + 1);
  const why = checkAction(game, st, full);
  if (why && automation(game).enforce === 'strict') {
    toast(t('Not allowed: {why}', { why }), 'warn', 4000);
    tele('blocked', { action: action.type, reason: why });
    return false;
  }
  const from = st.log.length;
  try {
    apply(game, st, full);
  } catch (e) {
    toast(e.message, 'error');
    return false;
  }
  sel = null;
  selMarket = null;
  fanned = null;
  stackSel = [];
  cardTip = null;
  helpOpen = false;
  tele('move', { action: action.type, card: action.card ? cname(action.card) : undefined, to: action.to, ms: Date.now() - turnStartedAt });
  catchUp(from);
  save();
  render();
  if (st.catchable?.pid === HUMAN) await aiMayCatchHuman();
  if (st.status === 'ended') return gameOver();
  turnStartedAt = Date.now();
  advance();
  return true;
}

function continuePlay() {
  if (!st.pending) return;
  // Online the server moves on, for everyone.
  if (room?.secret) return roomAct({ type: 'continue', seen: duelSeen(st) });
  const from = st.log.length;
  tele('continue', { after: st.pending.type });
  apply(game, st, { type: 'continue', actor: 'designer' });
  catchUp(from);
  save();
  render();
  advance();
}

// ================================================================ human actions
function playCard(u) {
  if (selMarket) {
    const o = takeOptions(selMarket).find((x) => st.zones[x.to]?.defId === 'hand');
    if (o) return act(o.action);
  }
  if (isDuel(game)) return duelHandCard(game, st, u, { me: HUMAN, act });
  const lm = legalMoves(game, st, HUMAN);
  if (!lm) return freeFormMenu(u);
  if (lm.options) {
    // Set collection: discard straight away when a discard is due; otherwise pick the card up.
    if (lm.discarding && coverDiscard(lm)) { sel = sel === u ? null : u; return render(); }
    if (lm.discarding) return act(lm.options.find((o) => o.card === u)?.action);
    if (lm.cards[u]) { shake(u); return toast(lmWhy(lm, u), 'warn', 3000); }
    sel = sel === u ? null : u;
    return render();
  }
  if (lm.cards[u]) {
    tele('illegalClick', { card: cname(u), reason: lm.cards[u] });
    shake(u);
    return toast(lmWhy(lm, u), 'warn', 3000);
  }
  if (isShedding(game) && cardEffects(game, st, u).wild) {
    const dlg = modal(t('Choose the next colour'), h('div', { class: 'colour-picker' }, lm.colours.map((c) => h('button', {
      class: 'btn colour-btn', style: { background: colourHex(c) },
      onclick: () => { dlg.close(); act({ type: 'move', card: u, to: lm.target, choose: c }); },
    }, c))), [{ label: t('Cancel') }]);
    return;
  }
  act({ type: 'move', card: u, to: lm.target });
}

// Set collection: the ways to take face-up card u (into the hand, or straight to a zone).
// Discards go on top of a face-up card (marketDiscard): pick a card, then a face-up card.
const coverDiscard = (lm) => !!lm?.discarding && lm.options.some((o) => o.kind === 'discard' && o.onto);
// The cards under a face-up card (discards covering it), top first.
const underOf = (u) => (st.hand?.piles?.[u] || []).slice().reverse();

// Taking a covered card takes the cards under it too: the top card goes where
// it is dropped, then the cards that were under it wait in its place (glowing)
// to be dragged one by one into the hand or Night (engine: under: 'later').
const placeLater = (a) => a?.type === 'take' && !a.under && isSets(game) && setsCfg(game).marketDiscard === 'all'
  && underOf(a.with).length > 0 && (setsCfg(game).takeTo || []).length > 1;
// The cards waiting to be placed (yours or another player's), top first.
const placing = () => (st?.hand?.placing?.cards?.length ? st.hand.placing : null);
let fanned = null; // a covered face-up card tapped to see the cards under it
// "Day" for the Day sets (a zone's short name: see localizeProject).
const dayWord = (project, id) => { const z = zoneDef(project, id); return z?.shortName || z?.name?.replace(/ sets$/i, '') || id; };
const zoneWord = (zid) => (st.zones[zid]?.defId === 'hand' ? t('hand') : zoneDef(game, st.zones[zid]?.defId)?.name || zid);
const takeWords = () => list((setsCfg(game).takeTo || []).map((z) => (z === 'hand' ? t('hand') : zoneDef(game, z)?.name)), 'disjunction');

// A face-up card (el) with the cards under it (top first) behind it.
function coveredPile(el, under, open) {
  const n = under.length;
  return h('div', { class: `pv-mpile ${open ? 'fan' : ''}`, style: { '--n': n } },
    under.map((x, i) => {
      const c = cardFace(cardDef(game, st, x));
      c.classList.add('pv-under-card');
      c.style.setProperty('--i', i + 1);
      c.style.zIndex = n - i;
      return c;
    }), el);
}

// The cards that were under a taken card, waiting to be put into the hand or
// Night one at a time: glowing and draggable for the player placing them.
function placingPile(P) {
  const mine = P.pid === HUMAN && myTurn();
  const cards = P.cards.map((u, i) => {
    const el = cardFace(cardDef(game, st, u));
    el.dataset.card = u;
    if (i) { el.classList.add('pv-under-card'); el.style.setProperty('--i', i); el.style.zIndex = P.cards.length - i; }
    if (mine) {
      el.classList.add('pv-drawable', 'pv-draggable', 'pv-place');
      el.title = t('{card} (it was under {under}): drag it to your {zones}, or tap it and then tap where it goes', { card: cname(u), under: cname(P.at), zones: takeWords() });
      if (selMarket === u) el.classList.add('picked');
      el.addEventListener('click', (e) => { e.stopPropagation(); selMarket = selMarket === u ? null : u; sel = null; stackSel = []; render(); });
      el.addEventListener('pointerdown', (e) => startPress(e, u, 'place', el));
    } else el.title = t('{card}: {who} took it from under {under}', { card: cname(u), who: player(st, P.pid)?.name, under: cname(P.at) });
    return el;
  });
  const [front, ...back] = cards;
  return h('div', { class: `pv-mpile fan placing ${mine ? 'mine' : ''}` }, back, front);
}

const takeOptions = (u) => (myTurn() ? (legalMoves(game, st, HUMAN)?.options || []).filter((o) => (o.kind === 'take' && o.with === u && !o.under) || (o.kind === 'place' && o.card === u)).map(takeLater) : []);
// Taking a covered card: say that the cards under it are placed next.
const takeLater = (o) => (o.kind === 'take' && placeLater(o.action)
  ? { ...o, label: tn(underOf(o.with).length, 'Take {card} into your {zone} - then put the card under it into your {zones}', 'Take {card} into your {zone} - then put the cards under it into your {zones}', { card: cname(o.with), zone: zoneWord(o.to), zones: takeWords() }), action: { ...o.action, under: 'later' } } : o);

// ---------------------------------------------------------------- arrows to where a card can go
// From a card (a tapped face-up card, the next card to place, a card being
// dragged, your hand when you must discard) a short trunk runs out to a brief
// note, and splits there into an arrow to each place the card can go, each
// named at its end. An arrow that needs care (a card that would take your hand
// over its limit) is amber, with a note of its own. None of it takes the
// pointer, and the note keeps clear of the card so it can still be dragged.
const SVG_NS = 'http://www.w3.org/2000/svg';
function clearArrows() {
  document.getElementById('pv-arrows')?.remove();
  for (const el of document.querySelectorAll('.pv-warn')) el.classList.remove('pv-warn');
}
// What an arrow points at: the zone (or the hand) rather than a set or a card in it.
const arrowAnchor = (el) => el.closest?.('.pv-my-zone, .pv-opp-zone, .pv-hand') || el;
// The name at an arrow's end: your Hand, Day or Night (other players' zones
// have their names on them; phones leave the names off, for room).
function arrowLabel(el) {
  const z = st.zones[el.dataset.zone || el.closest?.('[data-zone]')?.dataset.zone];
  if (!z || z.owner !== HUMAN || window.innerWidth < 700) return '';
  return z.defId === 'hand' ? t('Hand') : dayWord(game, z.defId);
}
// Drop targets ({ el, option }) as one arrow per zone. Only where it makes
// sense: a card put into another player's zone gets an arrow only when it
// completes a set there and takes it (it can still be dropped there).
function arrowItems(targets) {
  const seen = new Map();
  for (const tg of targets) {
    if (!tg.el || (tg.option?.kind === 'give' && !tg.option.taking?.length)) continue;
    const el = arrowAnchor(tg.el);
    const had = seen.get(el);
    const warn = overLimit(tg.option);
    if (!had) seen.set(el, { el, warn });
    else if (!warn) had.warn = false; // another way in that is fine
  }
  return [...seen.values()].map((x) => ({
    ...x,
    label: x.warn ? '' : arrowLabel(x.el),
    pill: x.warn ? t('{n} cards in hand: discard down to {limit} at the end of your turn', { n: st.zones[`${HUMAN}.hand`].cards.length + 1, limit: setsCfg(game).handLimit }) : '',
  }));
}
// The note where the arrows split.
function arrowNote(u, from, items) {
  if (from === 'place') return tn(placing()?.cards.length || 1, 'Take this card too', 'Take these {n} cards too, one at a time');
  if (from === 'market' || from === 'tap') {
    const n = setsCfg(game).marketDiscard === 'all' ? underOf(u).length : 0;
    // (Tapped rather than dragged: tap where it goes.)
    return n ? tn(n, 'The card under it comes too', 'The {n} cards under it come too') : from === 'tap' ? t('Tap where it goes') : t('Take it');
  }
  if (legalMoves(game, st, HUMAN)?.discarding) return t('Discard it onto a face-up card');
  return items.some((x) => x.el.classList.contains('pv-opp-zone')) ? t('Play it, or steal a set') : t('Play it');
}
// Draws the arrows (and returns each one's path by the element it points at).
// tone: 'stop' for a note that must be acted on (too many cards).
// via: an element the arrows run through instead of a note (the turn lozenge
// when it says what to do).
function drawArrows(from, items, note, { tone = '', via = null } = {}) {
  clearArrows();
  if (!from?.isConnected || !items.length || items.length > 6) return null;
  const sx = window.scrollX; const sy = window.scrollY;
  const layer = h('div', { id: 'pv-arrows', class: `pv-arrows ${tone ? `tone-${tone}` : ''}`, 'aria-hidden': 'true' });
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', document.documentElement.scrollWidth); svg.setAttribute('height', document.documentElement.scrollHeight);
  const head = (id, fill) => `<marker id="${id}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${fill}"/></marker>`;
  svg.innerHTML = `<defs>${head('pv-arrowhead', '#f2c14e')}${head('pv-arrowhead-warn', '#ffa53d')}${head('pv-arrowhead-stop', '#ff6a55')}</defs>`;
  const noteEl = note ? h('div', { class: 'pv-arrow-note' }, note) : null;
  layer.append(svg, ...(noteEl ? [noteEl] : []));
  document.body.append(layer);
  const a = from.getBoundingClientRect();
  const cx = a.left + a.width / 2; const cy = a.top + a.height / 2;
  const rects = items.map((x) => x.el.getBoundingClientRect());
  // Out from the card towards the middle of where it can go.
  const mx = rects.reduce((v, r) => v + r.left + r.width / 2, 0) / rects.length;
  const my = rects.reduce((v, r) => v + r.top + r.height / 2, 0) / rects.length;
  const len = Math.hypot(mx - cx, my - cy) || 1;
  const ux = (mx - cx) / len; const uy = (my - cy) / len;
  // (From the middle of the side it leaves by.)
  const s = Math.abs(uy) * a.width >= Math.abs(ux) * a.height ? [cx, uy > 0 ? a.bottom + 4 : a.top - 4] : [ux > 0 ? a.right + 4 : a.left - 4, cy];
  // The split: about a third of the way, and far enough that the note is clear of the card.
  const vr = via?.isConnected ? via.getBoundingClientRect() : null;
  const [nw, nh] = vr ? [vr.width, vr.height] : noteEl ? [noteEl.offsetWidth, noteEl.offsetHeight] : [10, 10];
  // (Clear of the card, and of whose turn it is.)
  const keepOff = [a, app.querySelector('.pv-turnbar')?.getBoundingClientRect()].filter(Boolean);
  const clear = (x, y) => keepOff.every((b) => x + nw / 2 + 6 < b.left || x - nw / 2 - 6 > b.right || y + nh / 2 + 6 < b.top || y - nh / 2 - 6 > b.bottom);
  let d = Math.max(30, Math.min(len * 0.35, 140));
  let p = [s[0] + ux * d, s[1] + uy * d];
  if (vr) p = [vr.left + vr.width / 2, vr.top + vr.height / 2];
  else {
    for (let i = 0; i < 60 && !clear(...p); i++) { d += 6; p = [s[0] + ux * d, s[1] + uy * d]; }
    p = [Math.max(nw / 2 + 8, Math.min(window.innerWidth - nw / 2 - 8, p[0])), Math.max(nh / 2 + 8, Math.min(window.innerHeight - nh / 2 - 8, p[1]))];
  }
  const path = (dd, cls) => { const el = document.createElementNS(SVG_NS, 'path'); el.setAttribute('d', dd); el.setAttribute('class', cls); svg.append(el); return el; };
  const at = (x, y) => `${Math.round(x + sx)},${Math.round(y + sy)}`;
  if (vr) {
    // Up to the edge of the lozenge (from the side of the card facing it).
    const tl = Math.hypot(p[0] - s[0], p[1] - s[1]) || 1; const tx = (p[0] - s[0]) / tl; const ty = (p[1] - s[1]) / tl;
    const e0 = Math.min(tx ? nw / 2 / Math.abs(tx) : Infinity, ty ? nh / 2 / Math.abs(ty) : Infinity) + 3;
    if (tl > e0 + 4) path(`M${at(...s)} L${at(p[0] - tx * e0, p[1] - ty * e0)}`, 'pv-arrow trunk');
  } else path(`M${at(...s)} L${at(...p)}`, 'pv-arrow trunk');
  const paths = new Map();
  items.forEach((x, i) => {
    const r = rects[i];
    // To the near edge of the zone, just inside it.
    let tx = Math.max(r.left + Math.min(24, r.width / 2), Math.min(r.right - Math.min(24, r.width / 2), p[0]));
    let ty = Math.max(r.top + Math.min(16, r.height / 2), Math.min(r.bottom - Math.min(16, r.height / 2), p[1]));
    let dist = Math.hypot(tx - p[0], ty - p[1]);
    if (dist < 8) return;
    // Each arrow starts at the edge of the note, and shows at least a little past it.
    const dx = (tx - p[0]) / dist; const dy = (ty - p[1]) / dist;
    const e = Math.min(dx ? nw / 2 / Math.abs(dx) : Infinity, dy ? nh / 2 / Math.abs(dy) : Infinity) + 2;
    if (dist < e + 36) {
      tx = Math.max(r.left + 6, Math.min(r.right - 6, p[0] + dx * (e + 36)));
      ty = Math.max(r.top + 6, Math.min(r.bottom - 6, p[1] + dy * (e + 36)));
      dist = Math.hypot(tx - p[0], ty - p[1]);
    }
    const s0 = [p[0] + dx * Math.min(e, dist - 12), p[1] + dy * Math.min(e, dist - 12)];
    const k = Math.min(60, (dist - e) / 3);
    const q = [s0[0] + ux * k, s0[1] + uy * k];
    const kind = x.warn ? 'warn' : tone === 'stop' ? 'stop' : '';
    const el = path(`M${at(...s0)} Q${at(...q)} ${at(tx, ty)}`, `pv-arrow ${kind}`);
    el.setAttribute('marker-end', `url(#pv-arrowhead${kind ? `-${kind}` : ''})`);
    paths.set(x.el, el);
    if (x.warn) x.el.classList.add('pv-warn');
    if (x.pill) {
      // Its own note, partway along the arrow (kept on the screen).
      const pill = h('div', { class: 'pv-arrow-note warn' }, `⚠ ${x.pill}`);
      layer.append(pill);
      const f = 0.6; const bx = (1 - f) ** 2 * s0[0] + 2 * (1 - f) * f * q[0] + f * f * tx; const by = (1 - f) ** 2 * s0[1] + 2 * (1 - f) * f * q[1] + f * f * ty;
      const pw = pill.offsetWidth; const ph = pill.offsetHeight;
      pill.style.transform = `translate(${Math.round(Math.max(8, Math.min(window.innerWidth - pw - 8, bx - pw / 2)) + sx)}px, ${Math.round(Math.max(8, Math.min(window.innerHeight - ph - 8, by - ph / 2)) + sy)}px)`;
    }
    if (!x.label) return;
    // The name just short of the arrowhead, to the side the arrow came from.
    const label = document.createElementNS(SVG_NS, 'text');
    const lx = tx - (tx - p[0]) * 0.18; const ly = ty - (ty - p[1]) * 0.18;
    label.setAttribute('x', Math.round(lx + sx + (tx >= p[0] ? 8 : -8)));
    label.setAttribute('y', Math.round(ly + sy + (Math.abs(tx - p[0]) < 30 ? 0 : -6)));
    label.setAttribute('text-anchor', Math.abs(tx - p[0]) < 30 ? 'start' : tx >= p[0] ? 'start' : 'end');
    label.setAttribute('class', 'pv-arrow-label');
    label.textContent = x.label;
    svg.append(label);
  });
  if (noteEl) noteEl.style.transform = `translate(${Math.round(p[0] + sx - nw / 2)}px, ${Math.round(p[1] + sy - nh / 2)}px)`;
  else if (!vr) path(`M${at(...p)} l0.1,0`, 'pv-arrow-dot');
  return paths;
}
// ---------------------------------------------------------------- tips
// What a new player needs to know, each when it first matters (tips.js: the
// first time play pauses on it, then light reminders). Most important first.
function gameTips() {
  if (!st || !isSets(game) || !myTurn() || drag) return [];
  const lm = legalMoves(game, st, HUMAN);
  if (!lm?.options) return [];
  const S = setsCfg(game);
  const zm = (id) => Number(S.zones.find((z) => z.zone === id)?.multiplier) || 1;
  const day = S.giveZone;
  const night = (S.zones.find((z) => z.zone !== day && (z.secret || zoneDef(game, z.zone)?.faceUp === false)) || S.zones.find((z) => z.zone !== day))?.zone;
  const names = { day: dayWord(game, day), night: dayWord(game, night), dm: zm(day), nm: zm(night) };
  const hand = st.zones[`${HUMAN}.hand`]?.cards || [];
  const limit = Number(lm.handLimit) || 0;
  const market = st.zones[S.marketZone]?.cards || [];
  const left = lm.actionsLeft;
  const myDay = `.pv-me .pv-my-zone[data-zone="${HUMAN}.${day}"]`;
  // A set and its cards: "Dinner (Werewolf + Villager)"; the cards: "Werewolf and Villager".
  const setText = (x) => `${x.label} (${x.cards.map((u) => cname(u)).join(' + ')})`;
  const cardsOf = (x) => list(x.cards.map((u) => cname(u)));
  const tips = [];
  if (lm.discarding) {
    // (The lozenge says what to do, with arrows through it: this is the why.)
    const n = hand.length - limit;
    tips.push({ id: 'discard', at: ['.pv-me .pv-hand', '.pv-turnbar .pv-whose'], remind: false, title: t('Too many cards'),
      text: coverDiscard(lm) ? tn(n, 'You may keep {limit} cards at the end of your turn. Put {n} card from your hand on top of one of the face-up cards: drag it there, or tap it and then tap a face-up card. Whoever takes that card takes the whole pile, so give away what helps others least.', 'You may keep {limit} cards at the end of your turn. Put {n} cards from your hand on top of the face-up cards: drag each one there, or tap it and then tap a face-up card. Whoever takes that card takes the whole pile, so give away what helps others least.', { limit })
        : tn(n, 'You may keep {limit} cards: discard {n}.', 'You may keep {limit} cards: discard {n}.', { limit }) });
    return tips;
  }
  if (lm.placing || lm.retiring) return tips;
  const first = left === lm.actionsPerTurn;
  // A character earned along the way, the first time it is in your hand: its
  // story, its power, then a tip (as on the page that announced it).
  for (const u of hand) {
    const step = UNLOCKS.steps.find((x) => x.power && (x.cards || []).includes(st.cards[u].defId));
    if (!step || tips.some((x) => x.id === `card-${step.id}`)) continue;
    tips.push({ id: `card-${step.id}`, always: true, at: [`.pv-hand [data-card="${u}"]`], title: cname(u),
      text: [t(step.story), t(step.power), step.tip ? `${t('Tip')}: ${t(step.tip)}` : ''].filter(Boolean).join(' '),
      short: `${cname(u)}: ${t(step.power).split(/(?<=\.)\s/)[0]}` });
  }
  // A raider (the Piper) that can take a set everyone can see.
  const raid = lm.options.filter((o) => o.kind === 'raid' && o.gain > 0).sort((x, y) => y.gain - x.gain)[0];
  if (raid) tips.push({ id: 'raid', at: [`.pv-opp-zone[data-zone="${raid.to}"]`, `.pv-hand [data-card="${raid.card}"]`], title: t('{card} can take a set', { card: cname(raid.card) }),
    text: t("Drag your {card} into {who}'s {day} (or tap it, then tap their {day}) to lead away their {set} into your {night}: +{gain}. If they have a Defender, they can give that up instead.", { ...names, card: cname(raid.card), who: player(st, raid.victim)?.name, set: raid.combo || '', gain: raid.gain }),
    short: t("Your {card} can lead away {who}'s {set}", { card: cname(raid.card), who: player(st, raid.victim)?.name, set: raid.combo || '' }) });
  // Stealing: one of your cards completes a set with another player's lone cards.
  const steal = lm.options.find((o) => o.kind === 'give' && o.taking?.length);
  const lure = steal && (app.querySelector(`.pv-opp-zone[data-zone="${steal.to}"] .pv-tg.loose`) ? `.pv-opp-zone[data-zone="${steal.to}"] .pv-tg.loose` : `.pv-opp-zone[data-zone="${steal.to}"]`);
  if (steal) tips.push({ id: 'steal', at: [lure, `.pv-hand [data-card="${steal.card}"]`], title: t('You can steal a set'),
    text: `${t("Your {card} completes {set} with {who}'s lone cards. Drag it into their {day} (or tap it, then tap their {day}) and the whole set is yours, in your {night}.", { ...names, card: cname(steal.card), set: steal.combo || '', who: player(st, steal.victim)?.name })} ${t('Stealing is rare when players are careful, but sometimes a player takes the risk to get a big set down quickly.')}`,
    short: t('You can steal: your {card} completes a set for {who}', { card: cname(steal.card), who: player(st, steal.victim)?.name }) });
  // Adding to a set in your Day (sets re-form by themselves).
  const add = left ? addOptions(game, st, HUMAN, lm)[0] : null;
  if (add) tips.push({ id: 'addset', at: [`.pv-hand [data-card="${add.card}"]`, myDay], title: t('Add to a set'),
    text: t('Play your {card} into your {day} and your {was} becomes {now}: worth {after} instead of {before} (×{dm} in your {day}). Sets re-form by themselves as you add cards.', { ...names, card: cname(add.card), was: add.was, now: add.now, after: add.after, before: add.before }),
    short: t('Add your {card} to make {now}', { card: cname(add.card), now: add.now }) });
  // A set in your hand: put it down now, start on it, or wait.
  const sets = left ? handSets(game, st, HUMAN).sort((x, y) => y.points - x.points) : [];
  const set = sets[0];
  if (set && set.cards.length <= left) {
    tips.push({ id: 'haveset', at: ['.pv-me .pv-hand', myDay], covers: ['anycard'], title: t('You have a set: {set}', { set: set.label }),
      text: `${t('Your {cards} make {set}. Play them into your {day}, where the set scores ×{dm}: drag each one there (or tap it, then tap your {day}). A set finished within one turn can\'t be stolen.', { ...names, cards: cardsOf(set), set: set.label })} ${t('Any card can go in your {day} or your {night}: {night} sets are face down, secret and safe, but score only ×{nm}.', names)}`,
      short: t('Play your {set} into your {day}: ×{dm}', { ...names, set: set.label }) });
  } else if (set) {
    const part = set.cards.length > left ? smallerSet(game, st, HUMAN, set.cards, left) : null;
    const k = set.cards.length;
    if (part && left === lm.actionsPerTurn) {
      tips.push({ id: 'setpart', at: ['.pv-me .pv-hand', myDay], covers: ['anycard'], title: t('You have a set: {set}', { set: set.label }),
        text: `${tn(k, 'Your {cards} make {set}, but that takes {n} actions to put down and you have {left}. Start with {part} in your {day} this turn: next turn add the rest and it becomes {set}.', 'Your {cards} make {set}, but that takes {n} actions to put down and you have {left}. Start with {part} in your {day} this turn: next turn add the rest and it becomes {set}.', { ...names, cards: cardsOf(set), set: set.label, left, part: setText(part) })} ${t('Any card can go in your {day} or your {night}: {night} sets are face down, secret and safe, but score only ×{nm}.', names)}`,
        short: t('Start with {part} this turn', { part: part.label }) });
    } else if (k <= lm.actionsPerTurn) {
      tips.push({ id: 'setwait', at: '.pv-me .pv-hand', title: t('You have a set: {set}', { set: set.label }),
        text: tn(left, 'Your {cards} make {set}. But putting it down safely in your {day}, where it scores double, takes {k} actions, and you only have {n} left. So it is best to take another card for now, and put the set down next turn.', 'Your {cards} make {set}. But putting it down safely in your {day}, where it scores double, takes {k} actions, and you only have {n} left. So it is best to take another card for now, and put the set down next turn.', { ...names, cards: cardsOf(set), set: set.label, k }),
        short: t('Put {set} down next turn, in one go', { set: set.label }) });
    } else {
      tips.push({ id: 'setbig', at: '.pv-me .pv-hand', title: t('A big set: {set}', { set: set.label }),
        text: tn(k, 'Your {cards} make {set}, but it takes {n} actions to put down: more than one turn. Build it up in your {night}, where no one can take it, or keep it in your hand until the last cards can go down together.', 'Your {cards} make {set}, but it takes {n} actions to put down: more than one turn. Build it up in your {night}, where no one can take it, or keep it in your hand until the last cards can go down together.', { ...names, cards: cardsOf(set), set: set.label }),
        short: t('{set} takes more than one turn: build it in your {night}', { ...names, set: set.label }) });
    }
  }
  // No set yet: take cards.
  const takes = lm.options.some((o) => o.kind === 'take');
  const blind = market.some((u) => st.cards[u].faceUp === false);
  if (first && !sets.length && takes) tips.push({ id: 'start', at: '.pv-role-market', covers: blind ? ['facedown'] : [], title: tn(lm.actionsPerTurn, 'Your turn: {n} action', 'Your turn: {n} actions'),
    text: `${t('You don\'t have cards that make a set yet, so it is best to start by taking cards. You can take any of the cards in the middle: each one you take is replaced from the deck, face up. Drag a card into your hand, or tap it and then tap your hand.')}${blind ? ` ${t('Face-down cards are taken blind: they might be just what you need.')}` : ''}`,
    short: tn(lm.actionsPerTurn, 'No set yet: take cards ({n} action)', 'No set yet: take cards ({n} actions)') });
  if (blind) tips.push({ id: 'facedown', at: `.pv-role-market`, title: t('Face-down cards'),
    text: t('Some of the cards to take are face down. Take one you can see, or take a face-down card blind: it might be just what you need.'),
    short: t('A face-down card can be taken blind') });
  const pile = S.marketDiscard === 'all' && market.find((u) => underOf(u).length);
  if (pile) tips.push({ id: 'pile', at: `.pv-role-market [data-card="${pile}"]`, title: t('A covered card'),
    text: t('Cards have been put on top of this one. Take the top card and you take the whole pile, for one action: each card into your hand or your {night}.', names),
    short: t('Take the top card and you get the whole pile') });
  // (When taking is what comes next: not with a set in your hand to play.)
  if (limit && hand.length >= limit && left && !sets.length && lm.options.some((o) => overLimit(o))) tips.push({ id: 'limit', at: '.pv-me .pv-hand', remind: false,
    title: tn(limit, 'Hand limit: {n} card', 'Hand limit: {n} cards'),
    text: t('You may hold {n} cards at the end of your turn. You can still take more, but then you must put the extras on top of the face-up cards, where the other players can take them.', { n: limit }) });
  if (app.querySelector('.pv-me .pv-tg.loose.risk')) tips.push({ id: 'lone', at: '.pv-me .pv-tg.loose.risk', title: t('Lone cards can be stolen'),
    text: t('A card in your {day} that is not in a set yet can be stolen: on their turn another player can add a card that completes a set with it, and take the whole set. Finish sets within one turn, or keep cards in your hand or {night}.', names),
    short: t('Lone cards in your {day} can be stolen', names) });
  const both = hand.find((u) => [day, night].every((z) => lm.options.some((o) => o.kind === 'play' && o.card === u && o.to === `${HUMAN}.${z}`)));
  if (both && sel) tips.push({ id: 'anycard', at: '.pv-me .pv-my-zone', title: t('Any card can go in {day} or {night}', names),
    text: t('{day} sets are face up and score ×{dm}, but a lone card there can be stolen. {night} sets are face down: secret and safe, but only ×{nm}. Drag a card from your hand into either one (or tap it, then tap where it goes).', names),
    short: t('Any card can go in {day} or {night}', names) });
  if (lm.canStack && app.querySelector('.pv-me .pv-stack-btn')) tips.push({ id: 'stack', at: '.pv-me .pv-stack-btn', title: t('Lock a set'),
    text: t('Tap 🔒 Stack to lock a finished set: it is safe, and always scores as that set. It is free: it does not use an action.'),
    short: t('Tap 🔒 Stack to lock a set (free)') });
  return tips;
}
let tipTimer = 0;
function checkTips() {
  clearTimeout(tipTimer);
  // (After the table settles, and never over a dialog or the tour.)
  tipTimer = setTimeout(() => {
    // (Never in the middle of a move: a card picked up waits for where it goes.)
    if (!st || drag || sel || selMarket || document.querySelector('.modal-overlay, .pv-tour')) return;
    // (Not while another player's move is still showing: when it goes, the table redraws and this runs again.)
    if (Object.values(oppFlash).some((f) => f.until > Date.now()) || document.querySelector('.pv-move')) { tipTimer = setTimeout(checkTips, 900); return; }
    // Paused explanations while learning (the guided game, or your first game); short reminders after that.
    showTips(gameTips(), `${st.turn?.number}.${st.turn?.active}`, {
      learning: !!st.guide || (usesUnlocks(base) ? readProgress(base.id).counted.length === 0 : true),
      onShow: (tip, how) => tele('tip', { id: tip.id, how }),
      onOff: () => { tele('tipsOff', { from: 'tip' }); toast(t('Tips are off. Turn them back on in the menu.'), 'info', 4000); },
    });
  }, 450);
}
document.addEventListener('pv-tip-closed', () => checkTips());

// Arrows that stay up between redraws: from a tapped face-up card, from the
// next card to place (the one edged in green) after taking a covered card, and
// from your hand (or the card picked from it) to the face-up cards when you
// have too many cards at the end of your turn.
function drawTakeArrows() {
  if (drag) return;
  clearArrows();
  if (!st || !myTurn()) return;
  const lm = legalMoves(game, st, HUMAN);
  if (coverDiscard(lm)) {
    const from = sel ? app.querySelector(`.pv-hand [data-card="${sel}"]`) : app.querySelector('.pv-me .pv-hand');
    const onto = [...new Set(lm.options.filter((o) => o.kind === 'discard' && o.onto && (!sel || o.card === sel)).map((o) => o.onto))];
    const items = onto.map((u) => ({ el: app.querySelector(`.pv-role-market [data-card="${u}"]`) })).filter((x) => x.el);
    drawArrows(from, items, null, { tone: 'stop', via: app.querySelector('.pv-turnbar .pv-whose.stop') });
    return;
  }
  const P = placing();
  const u = selMarket || (P?.pid === HUMAN && P.cards[0]);
  if (!u) return;
  const from = app.querySelector(`.pv-role-market [data-card="${u}"]`);
  const items = arrowItems(takeOptions(u).map((o) => ({ el: app.querySelector(`[data-zone="${o.to}"]`), option: o })));
  drawArrows(from, items, arrowNote(u, P?.cards.includes(u) ? 'place' : 'tap', items));
}
window.addEventListener('resize', () => drawTakeArrows());

// Free-form games: the player chooses where the card goes.
function freeFormMenu(u) {
  const targets = st.zoneOrder.filter((z) => z !== st.cards[u].zone && (!st.zones[z].owner || st.zones[z].owner === HUMAN) && zoneDef(game, st.zones[z].defId)?.layout !== 'hand');
  const dlg = modal(cname(u), h('div', { class: 'stack' },
    h('div', { class: 'pv-menu-card' }, cardFace(cardDef(game, st, u), { size: 150 })),
    targets.map((z) => h('button', { class: 'btn', onclick: () => { dlg.close(); act({ type: 'move', card: u, to: z }); } }, st.zones[z].owner ? t('Put on your {zone}', { zone: zoneDef(game, st.zones[z].defId).name }) : t('Put on {zone}', { zone: st.zones[z].name })))),
  [{ label: t('Cancel') }]);
}

function shake(u) {
  const el = app.querySelector(`.pv-hand [data-card="${u}"]`);
  if (!el) return;
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

function colourHex(colour) {
  const S = game.automation.shedding;
  return game.cards.find((c) => String(c.stats?.[S.colourStat]) === colour)?.color || '#888';
}

// ================================================================ rendering
function render() {
  if (!st) return;
  if (drag) { renderWaiting = true; return; } // redraw when the drag ends
  const winners = st.result?.winners || [];
  if (feedOpen) feedSeen = feedTotal;
  if (selMarket && (!myTurn() || !takeOptions(selMarket).length)) selMarket = null;
  if (stackSel.length && (!myTurn() || stackSel.some((u) => st.cards[u]?.zone !== `${HUMAN}.${setsCfg(game).giveZone}`))) stackSel = [];
  coachNow = null;
  if (cardTip && (sel || selMarket)) cardTip = null;
  app.replaceChildren(h('div', { class: `pv ${feedOpen ? 'feed-open' : ''} ${isSets(game) ? 'pv-no-top' : ''}` },
    isSets(game) ? burgerMenu() : topBar(),
    h('div', { class: `pv-main ${isSets(game) ? 'pv-main-sets' : ''} ${isSets(game) && myTurn() ? 'pv-myturn' : ''}` },
      h('div', { class: 'pv-opps' }, st.players.filter((p) => p.id !== HUMAN).map((p) => opponent(p, winners))),
      tableArea(),
      myArea()),
    feedOpen ? feedPanel() : null,
    cheatOpen && isSets(game) ? cheatSheet() : null), ...[coachPanel()].filter(Boolean));
  checkHandPictures();
  fitOppSets();
  fitMyZones();
  keepPeek();
  placeCoach();
  drawTakeArrows();
  checkTips();
  askWard();
}

// A raid on your sets (the Piper, the Robber) waits for your answer: give up
// a Defender instead, or let them take what they came for (st.hand.ward).
let wardBox = null;
function askWard() {
  const W = st?.status === 'playing' ? st.hand?.ward : null;
  const key = W ? `${W.raid}:${W.to}:${st.turn.number}:${W.pick.join()}` : '';
  if (wardBox && wardBox.key !== key) { wardBox.el.remove(); wardBox = null; }
  if (!W || W.victim !== HUMAN || wardBox) return;
  const lm = legalMoves(game, st, HUMAN);
  // (Two Defenders in the same place: one button.)
  const opts = (lm?.options || []).filter((o, i, all) => o.kind === 'ward' && all.findIndex((x) => x.kind === 'ward' && x.label === o.label) === i);
  if (!opts.length) return;
  const taking = W.pick.filter((u) => st.cards[u]?.defId);
  const set = taking.length > 1 ? zoneTricks(game, st, W.to).tricks.find((x) => x.cards.length === taking.length && x.cards.every((u) => taking.includes(u))) : null;
  const answer = (o) => { el.remove(); wardBox = null; act(o.action); };
  const el = h('div', { class: 'modal-overlay pv-ward' },
    h('div', { class: 'modal', role: 'dialog', 'aria-label': t('Give up a Defender?') },
      h('header', {}, h('h2', {}, `🛡️ ${t('Give up a Defender?')}`)),
      h('div', { class: 'modal-body' },
        h('p', {}, lmSummary(lm)),
        taking.length ? h('p', {}, set ? t('Otherwise they take your {set}:', { set: set.label }) : t('Otherwise they take:')) : null,
        taking.length ? h('div', { class: 'pv-ward-cards' }, taking.map((u) => cardFace(cardDef(game, st, u), { size: 64 }))) : null,
        h('p', { class: 'muted small' }, room ? t('If you do not answer within a minute, the choice is made for you.') : t('A Defender you give up goes to their Night sets.'))),
      h('footer', {}, opts.map((o) => h('button', { class: `btn ${o.action.give ? 'primary' : ''}`, onclick: () => answer(o) }, optLabel(o))))));
  wardBox = { key, el };
  document.body.append(el);
}

// ---------------------------------------------------------------- fitting the sets to the screen
// Another player's Day sets that would make their panel too tall are drawn
// tighter: first the cards of each set overlap more ('dense'), then each set
// is one card with how many are in it ('piles'), then sets that are the same
// (name and points) are shown once with how many there are ('merged').
// Measured once per redraw, never while dragging, so nothing flips back and forth.
function fitOppSets() {
  if (!isSets(game) || !st) return;
  const fit = Number(app.querySelector('.pv')?.style.getPropertyValue('--fit')) || 1;
  const maxH = Math.max(90, (window.innerHeight / fit) * 0.2);
  for (const box of app.querySelectorAll('.pv-opp .pv-opp-zone .pv-sets.compact')) {
    for (const level of ['dense', 'piles', 'merged']) {
      if (box.offsetHeight <= maxH) break;
      box.classList.add(level);
      if (level === 'merged') mergeSameSets(box);
    }
  }
}
function mergeSameSets(box) {
  const seen = new Map();
  for (const g of box.querySelectorAll(':scope > .pv-tg:not(.loose)')) {
    const key = g.querySelector('.pv-tg-label')?.textContent;
    const first = seen.get(key);
    if (!first) { seen.set(key, g); continue; }
    g.classList.add('pv-tg-dup');
    first.dataset.times = String(Number(first.dataset.times || 1) + 1);
  }
  for (const g of seen.values()) {
    if (g.dataset.times) g.querySelector('.pv-tg-label')?.prepend(h('b', { class: 'pv-tg-times' }, `${g.dataset.times}× `));
  }
}

// On wide screens your Day and Night sets each have a column of the table
// (beside the piles and your hand) and their cards are drawn as large as
// still fits in it. Their size is worked out after each redraw (and after the
// table is fitted to the screen), never during a drag.
const ZONE_CW = [40, 104];
// A column starts below the piles (so it is clear what is yours and what is
// the table's) and reaches up beside them only when its sets need a second
// row and the extra height makes its cards larger.
function fitMyZones() {
  const zones = [...app.querySelectorAll('.pv-me .pv-my-zone')];
  const main = app.querySelector('.pv-main-sets');
  // The column with more cards in it is wider (by how many cards each has, not
  // by measuring, so it can't go back and forth).
  if (main && zones.length === 2) {
    const [d, n] = zones.map((z) => Math.max(6, z.querySelectorAll('.card').length));
    const share = Math.min(1.45, Math.max(0.55, (2 * d) / (d + n)));
    main.style.setProperty('--pv-day-fr', `${share}fr`);
    main.style.setProperty('--pv-night-fr', `${2 - share}fr`);
  }
  main?.classList.remove('pv-tall');
  const short = zones.map(fitZone);
  if (main && short.some((r) => r && r.rows > 1)) {
    main.classList.add('pv-tall');
    const tall = zones.map(fitZone);
    if (!tall.some((r, i) => r && short[i] && r.cw > short[i].cw + 4)) { main.classList.remove('pv-tall'); zones.forEach(fitZone); }
  }
  drawMyFrame(main, zones);
}
// Your part of the table, outlined: a U round the piles, its sides your Day
// and Night sets, its base your name and hand; whose turn it is sits in the
// notch, under the piles. Drawn after the columns are sized (never during a drag).
function drawMyFrame(main, zones) {
  main?.querySelector(':scope > .pv-frame')?.remove();
  const turn = main?.querySelector('.pv-me-turn');
  const hand = main?.querySelector('.pv-me-sets > .pv-hand');
  if (!main || zones.length !== 2 || !turn || !hand || !getComputedStyle(zones[0].querySelector(':scope > .pv-sets') || zones[0]).contain.includes('size')) return;
  const k = pvFit();
  const m = main.getBoundingClientRect();
  const R = (el) => { const r = el.getBoundingClientRect(); return { l: (r.left - m.left) / k, t: (r.top - m.top) / k, r: (r.right - m.left) / k, b: (r.bottom - m.top) / k }; };
  const [L, N] = zones.map(R); const T = R(turn); const H = R(hand);
  const pad = 6;
  const x0 = L.l - pad; const x1 = L.r + pad; const x2 = N.l - pad; const x3 = N.r + pad;
  const top = Math.min(L.t, N.t) - pad; const notch = T.b + pad; const bottom = Math.max(L.b, N.b, H.b) + pad;
  const pts = [[x0, top], [x1, top], [x1, notch], [x2, notch], [x2, top], [x3, top], [x3, bottom], [x0, bottom]];
  // Rounded corners.
  const rad = 16;
  let d = '';
  pts.forEach((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length]; const c = pts[(i + 1) % pts.length];
    const toward = (q, len) => { const dx = q[0] - p[0]; const dy = q[1] - p[1]; const n = Math.hypot(dx, dy) || 1; const r = Math.min(len, n / 2); return [p[0] + (dx / n) * r, p[1] + (dy / n) * r]; };
    const s0 = toward(a, rad); const s1 = toward(c, rad);
    d += `${i ? 'L' : 'M'}${s0[0].toFixed(1)},${s0[1].toFixed(1)} Q${p[0].toFixed(1)},${p[1].toFixed(1)} ${s1[0].toFixed(1)},${s1[1].toFixed(1)} `;
  });
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'pv-frame');
  svg.setAttribute('aria-hidden', 'true');
  const glow = document.createElementNS(ns, 'path');
  glow.setAttribute('d', `${d}Z`);
  glow.setAttribute('class', 'pv-frame-glow');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', `${d}Z`);
  svg.append(glow, path);
  main.prepend(svg);
}
// The largest card size (between ZONE_CW) at which a column's sets fit, and
// how many rows of sets that makes. null when the column is not sized this way.
function fitZone(zone) {
  const box = zone.querySelector(':scope > .pv-sets');
  zone.classList.remove('pv-zone-scroll');
  if (!box || !getComputedStyle(box).contain.includes('size')) { zone.style.removeProperty('--cw'); return null; }
  const fits = (cw) => {
    zone.style.setProperty('--cw', `${cw}px`);
    return box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1;
  };
  let [lo, hi] = ZONE_CW;
  if (fits(hi)) lo = hi;
  else if (!fits(lo)) zone.classList.add('pv-zone-scroll'); // (very many cards: it scrolls)
  else {
    while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (fits(mid)) lo = mid; else hi = mid; }
    fits(lo);
  }
  // Rows of sets (the drop area is not a set).
  let rows = 0; let bottom = -Infinity;
  for (const el of [...box.children].filter((c) => c.classList.contains('pv-tg')).sort((a, b) => a.offsetTop - b.offsetTop)) {
    if (el.offsetTop >= bottom - 1) { rows++; bottom = el.offsetTop + el.offsetHeight; } else bottom = Math.max(bottom, el.offsetTop + el.offsetHeight);
  }
  return { cw: lo, rows };
}
// The table is scaled to the screen after each redraw (appshell.js): the zones follow.
document.addEventListener('pv-fitted', () => { if (!drag) fitMyZones(); });

// Set-collection games: no top bar, a menu button in the corner instead.
function burgerMenu() {
  const unread = feedOpen ? 0 : feedTotal - feedSeen;
  const close = (then) => () => { burgerOpen = false; then?.(); render(); };
  const c0 = game.counters[0];
  const btn = h('button', { class: `pv-burger ${burgerOpen ? 'open' : ''}`, title: t('Menu'), 'aria-expanded': String(burgerOpen), onclick: () => { burgerOpen = !burgerOpen; render(); } },
    burgerOpen ? '✕' : '☰', !burgerOpen && unread > 0 ? h('span', { class: 'pv-unread' }, unread > 9 ? '9+' : String(unread)) : null);
  if (!burgerOpen) return btn;
  // (display: contents, so the open menu never takes a column of the table's grid)
  return h('div', { class: 'pv-burger-wrap' },
    h('div', { class: 'pv-burger-shade', onclick: close() }),
    btn,
    h('nav', { class: 'pv-burger-menu' },
      h('div', { class: 'pv-burger-title' }, h('b', {}, game.name), h('span', { class: 'muted small' }, t('Turn {n}', { n: st.turn.number }))),
      c0 && !(isSets(game) && st.status === 'playing') ? h('div', { class: 'pv-burger-scores' }, competitors(st).map((c) => {
        const mine = c.id === HUMAN || c.id === teamOf(st, HUMAN)?.id;
        return h('span', { class: `pv-score ${mine ? 'mine' : ''}` }, mine ? t('You') : c.name.split(' (')[0], ' ', h('b', {}, player(st, c.rep).counters[c0.id]));
      })) : null,
      h('button', { class: `btn ${cheatOpen ? 'primary' : ''}`, onclick: close(() => { cheatOpen = !cheatOpen; if (cheatOpen) tele('cheatOpened'); }) }, `📜 ${t('Sets & scores')}`),
      h('button', { class: `btn ${feedOpen ? 'primary' : ''}`, onclick: close(() => { feedOpen = !feedOpen; try { localStorage.setItem(FEED_KEY, feedOpen ? '1' : '0'); } catch { /* ignore */ } }) },
        `📖 ${t(theme.feedTitle)}`, unread > 0 ? h('span', { class: 'pv-unread inline' }, unread > 9 ? '9+' : String(unread)) : null),
      h('button', { class: 'btn', onclick: close(openRules) }, `? ${t('Rules')}`),
      isSets(game) ? h('button', { class: `btn ${tipsOn() ? 'primary' : ''}`, 'aria-pressed': String(tipsOn()), title: t('Explanations as you play: the first time something comes up, then short reminders'), onclick: close(() => { setTipsOn(!tipsOn()); tele('tipsOff', { on: tipsOn(), from: 'menu' }); }) }, `💡 ${tipsOn() ? t('Tips: on') : t('Tips: off')}`) : null,
      isSets(game) ? h('button', { class: 'btn', onclick: close(toggleSetLayout), title: t('How your sets are laid out on the table') }, setLayout() === 'vertical' ? `↔ ${t('Lay sets side by side')}` : `↕ ${t('Stack sets in piles')}`) : null,
      room ? h('button', { class: 'btn', onclick: close(() => leaveRoom()) }, `🚪 ${t('Leave the online game')}`) : [
        h('button', { class: 'btn', onclick: close(() => { tele('restart'); save(true); start(); }) }, `↻ ${t('Restart with the same options')}`),
        h('button', { class: 'btn', onclick: close(() => { tele('quit'); save(true); st = null; welcome(); }) }, t('Change options / quit'))],
      languagePicker({ inMenu: true })));
}

function topBar() {
  const H = st.hand;
  const where = isTricks(game) && H ? t('Hand {n} · trick {trick}', { n: H.number, trick: Math.min(13, H.tricksPlayed + 1) }) : isShedding(game) && H ? t('Round {n}', { n: H.number })
    : isSets(game) && H ? t('Turn {n} · {deck}: {left} left', { n: st.turn.number, deck: st.zones[setsCfg(game).drawZone]?.name || t('draw pile'), left: st.zones[setsCfg(game).drawZone]?.cards.length ?? 0 }) : t('Turn {n}', { n: st.turn.number });
  const c0 = game.counters[0];
  const scores = c0 ? competitors(st).map((c) => {
    const mine = c.id === HUMAN || c.id === teamOf(st, HUMAN)?.id;
    const label = mine ? (teamOf(st, HUMAN) ? t('Your team') : t('You')) : c.name.split(' (')[0];
    return h('span', { class: `pv-score ${mine ? 'mine' : ''}`, title: `${c.name}: ${game.counters.map((k) => `${k.name} ${player(st, c.rep).counters[k.id]}`).join(', ')}` }, label, ' ', h('b', {}, player(st, c.rep).counters[c0.id]));
  }) : null;
  return h('header', { class: 'pv-top' },
    h('div', { class: 'pv-top-title' }, h('b', {}, game.name), h('span', { class: 'muted' }, where)),
    h('div', { class: 'pv-scores', title: c0?.name }, c0 ? h('span', { class: 'muted small' }, `${c0.name}:`) : null, scores),
    h('div', { class: 'pv-top-btns' },
      isSets(game) ? h('button', { class: `btn small ${cheatOpen ? 'primary' : ''}`, onclick: toggleCheat, title: t('Which cards make which sets, and what they score') }, `📜 ${t('Sets')}`) : null,
      feedButton(),
      h('button', { class: 'btn small', onclick: openRules, title: t('Rules') }, `? ${t('Rules')}`),
      h('button', { class: 'btn small', onclick: menu, title: t('Menu') }, '☰')));
}

function opponent(p, winners) {
  const n = st.zones[`${p.id}.hand`]?.cards.length ?? 0;
  const active = st.duel ? duelToDo(game, st, p.id) : st.status === 'playing' && !st.pending && activePlayer(st).id === p.id;
  const team = teamOf(st, p.id);
  const partner = team && isMate(p.id);
  const chips = [];
  if (st.hand && st.dealer === p.seat && !isSets(game)) chips.push(h('span', { class: 'pv-chip' }, t('Dealer')));
  if (isTricks(game) && st.hand) chips.push(h('span', { class: 'pv-chip' }, t('Tricks {n}', { n: st.hand.tricksWon[p.id] || 0 })));
  if (isShedding(game) && n === 1 && st.status === 'playing') chips.push(h('span', { class: 'pv-chip red' }, t('Last card!')));
  if (st.catchable?.pid === p.id) chips.push(h('span', { class: 'pv-chip red' }, t('didn\'t say "{what}"', { what: st.catchable.label })));
  if (winners.includes(p.id)) chips.push(h('span', { class: 'pv-chip gold' }, t('Winner')));
  const fan = Math.min(n, 10);
  // Set collection: no emoji face; a spirit game shows the player's spirit
  // card instead, and points (Night sets are secret) only once the game ends.
  const sets = isSets(game);
  const pw = sets ? playerPower(game, st, p.id) : null;
  // Set games: the picture, name and hand open their last turn (the spirit's name, its power).
  const face = pw ? h('span', { class: 'pv-opp-face' }, spiritFace(game, pw))
    : sets ? (usesHoods(game) ? h('span', { class: 'pv-opp-face' }, hoodChip(game, p.seat)) : null) : h('div', { class: 'pv-avatar', style: { '--hue': (p.seat * 67) % 360 } }, avatars[p.id] || '🙂');
  const said = bubbles[p.id] || '';
  const last = sets ? { role: 'button', tabindex: '0', title: t("{who}'s last turn", { who: p.name }), 'aria-label': t("Show {who}'s last turn", { who: p.name }),
    onclick: () => lastMove(p.id), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); lastMove(p.id); } } } : {};
  return h('div', { class: `pv-opp ${active ? 'turn' : ''} ${thinking === p.id ? 'thinking' : ''} ${partner ? 'partner' : ''}` },
    h('div', { class: `pv-opp-head ${sets ? 'pv-opp-last' : ''}`, ...last },
      face,
      h('div', { class: 'pv-opp-id' },
        h('div', { class: 'pv-opp-name' }, roomPresence(p.id), p.name, partner ? h('span', { class: 'muted small' }, ` (${t('partner')})`) : null,
          sets && thinking === p.id ? h('span', { class: 'pv-dots' }, h('span'), h('span'), h('span')) : null),
        pw ? h('button', { class: 'pv-opp-spirit small', title: `${pw.name}: ${pw.text}`, onclick: (e) => { e.stopPropagation(); showSpirits(p.id); } }, pw.name) : spiritChip(p.id),
        game.counters.length && (!sets || st.status !== 'playing') ? h('div', { class: 'pv-opp-score small' }, game.counters.map((c) => `${c.name} ${p.counters[c.id]}`).join(' · ')) : null),
      h('div', { class: 'pv-opp-hand', title: tn(n, '{n} card in hand', '{n} cards in hand') },
        Array.from({ length: fan }, (_, i) => h('span', {
          class: `pv-mini ${game.cardBack.thumb ? 'thumb' : game.cardBack.image ? 'art' : ''}`,
          style: game.cardBack.thumb ? { '--i': i, '--n': fan, ...thumbStyle(game.cardBack) }
            : game.cardBack.image ? { '--i': i, '--n': fan, backgroundImage: `url("${String(game.cardBack.image).replace(/"/g, '%22')}")` } : { '--i': i, '--n': fan, background: game.cardBack.color },
        })),
        h('span', { class: 'pv-count' }, n))),
    // What they just did, in their own panel (set games show it as a pop-up instead).
    sets ? null : h('div', { class: `pv-opp-said ${said ? '' : 'empty'}`, title: said, 'aria-live': 'polite' },
      thinking === p.id ? h('span', { class: 'pv-dots' }, h('span'), h('span'), h('span')) : said.split(/(\+\d+)/).map((x, i) => (i % 2 ? h('b', { class: 'pv-gain' }, x) : x))),
    chips.length ? h('div', { class: 'pv-chips' }, chips) : null,
    isSets(game) && st.hand ? h('div', { class: 'pv-opp-body' }, oppSets(p), panelMove(p.id)) : null);
}
// Their last turn, on request: over their sets (a while longer), or popped up.
function lastMove(pid) {
  if (!flashOnPanels() || !moves[pid]?.steps.length) return showMove(pid);
  if (oppFlash[pid]) return dropFlash(pid);
  flashMove(pid, 6000);
}

// ---------------------------------------------------------------- set collection
const scoreZoneCfg = (zid) => setsCfg(game).zones.find((z) => z.zone === st.zones[zid]?.defId);
const selOptions = () => (sel && myTurn() ? (legalMoves(game, st, HUMAN)?.options || []).filter((o) => o.card === sel) : []);

// A compact card: the icon (or initial) on the card's colour.
function chipCard(u) {
  const d = cardDef(game, st, u);
  if (!isVisibleTo(game, st, u, HUMAN) || !d) return h('span', { class: `pv-chipcard back ${game.cardBack.thumb ? 'thumb' : ''}`, style: game.cardBack.thumb ? thumbStyle(game.cardBack) : { background: game.cardBack.color }, dataset: { card: u } });
  const el = defChip(d);
  el.dataset.card = u;
  el.addEventListener('click', (e) => { if (!e.currentTarget.closest('.pv-target')) { e.stopPropagation(); tipAbout(e.currentTarget, d); } });
  return el;
}

// A card's small picture (thumb, and thumbSmall for phones) as CSS variables.
const absUrl = (path) => new URL(path, document.baseURI).href;
const thumbStyle = (o) => (o?.thumb ? { '--thumb': `url("${absUrl(o.thumb)}")`, '--thumb-m': `url("${absUrl(o.thumbSmall || o.thumb)}")` } : null);

// A player's power (Weirdwolves spirit): its name, and its card's picture; tap for what it does.
function spiritChip(pid, { icon = true } = {}) {
  const pw = st && playerPower(game, st, pid);
  if (!pw) return null;
  return h('button', {
    class: 'pv-spirit', title: `${pw.name}: ${pw.text}`,
    onclick: (e) => { e.stopPropagation(); showSpirits(pid); },
  }, icon ? spiritFace(game, pw) : null, h('span', {}, pw.name));
}

// Your picture in a set game: your spirit's card (tap for its power), or the
// card back when you have no spirit.
function myFace() {
  const pw = st && playerPower(game, st, HUMAN);
  if (pw) return h('button', { class: 'pv-opp-face pv-me-face', title: `${pw.name}: ${pw.text}`, 'aria-label': t('Your spirit: {spirit}', { spirit: pw.name }), onclick: (e) => { e.stopPropagation(); showSpirits(HUMAN); } }, spiritFace(game, pw));
  const b = game.cardBack || {};
  return h('span', { class: 'pv-opp-face pv-me-face' }, usesHoods(game) ? hoodChip(game, player(st, HUMAN).seat) : h('span', { class: 'pv-chipcard', style: { background: b.color || '#2d4f7c' } }));
}

// Everyone's spirit and what it adds to the rules: at the start of a game, and
// again from any spirit chip (that player's power first, large, in its colours).
function showSpirits(first = HUMAN, starting = false) {
  if (!st?.powers) return;
  const pw = playerPower(game, st, first);
  if (!pw) return;
  const cardOf = (x) => spiritDef(game, x);
  const sc = cardOf(pw);
  const mine = first === HUMAN;
  const others = st.players.map((x) => x.id).filter((x) => x !== first).map((id) => ({ id, pw: playerPower(game, st, id) })).filter((x) => x.pw);
  const body = h('div', { class: 'pv-res pv-spirit-intro' },
    h('div', { class: 'pv-res-hero', style: { '--spirit': sc?.color || '#c9a227', '--art': sc?.image ? `url("${absUrl(sc.image)}")` : 'none' } },
      sc ? cardFace(sc, { size: 96, extraClass: 'pv-res-card' }) : null,
      h('div', { class: 'pv-res-head' },
        h('div', { class: 'pv-res-meta' }, starting ? t('This game uses spirit powers') : t('Spirit power')),
        h('div', { class: 'pv-res-title' }, mine ? t('You are the {spirit}', { spirit: pw.name }) : t('{who} is the {spirit}', { who: player(st, first).name, spirit: pw.name })),
        h('p', { class: 'pv-spirit-power' }, pw.text))),
    others.length ? h('div', { class: 'pv-spirit-others' },
      h('div', { class: 'pv-spirit-others-title' }, mine ? t('Your rivals') : t('The other spirits')),
      others.map(({ id, pw: o }) => h('button', {
        class: `pv-spirit-other ${id === HUMAN ? 'mine' : ''}`, title: t('Show this spirit'),
        onclick: (e) => { e.currentTarget.closest('.modal-overlay')?.remove(); showSpirits(id, starting); },
      }, spiritFace(game, o), h('span', {}, h('b', {}, id === HUMAN ? t('You') : player(st, id).name), h('small', {}, o.name)), h('span', { class: 'pv-spirit-other-text' }, o.text)))) : null,
    h('p', { class: 'pv-spirit-foot' }, t('Each spirit changes the rules for its own sets. Tap a spirit by any name during the game to see it again.')));
  const dlg = modal(starting ? t('Your spirit') : t('Spirit powers'), body, [{ label: starting ? `${t('Start playing')} ▶` : t('Back to the game'), kind: 'primary' }]);
  dlg.el.classList.add('pv-modal', 'pv-results-modal', 'pv-spirit-modal');
}

// Every power in this game and who has it (for the rules).
function spiritsSection() {
  if (!st?.powers) return null;
  const list = setsCfg(game).powers?.list || [];
  const holder = (id) => st.players.filter((x) => st.powers[x.id] === id).map((x) => (x.id === HUMAN ? t('you') : x.name));
  return [h('h4', {}, t('Spirit powers')),
    h('p', { class: 'small muted' }, t('Each player is a spirit with a power over their own sets. To take a set from another player you use your own power.')),
    h('div', { class: 'pv-spirit-list' }, list.map((pw) => {
      const who = holder(pw.id);
      return h('div', { class: `pv-spirit-row ${who.length ? 'in-play' : ''}` }, spiritFace(game, pw),
        h('div', {}, h('b', {}, pw.name), who.length ? h('span', { class: 'pv-chip gold' }, who.join(', ')) : null, h('p', { class: 'small' }, pw.text)));
    }))];
}

// A small card: its thumbnail picture, else its icon, else its art, else initials.
function defChip(d) {
  if (!d) return h('span', { class: 'pv-chipcard' }, '?');
  if (d.thumb) return h('span', { class: 'pv-chipcard thumb', title: cardText(d), style: thumbStyle(d) });
  const art = !d.icon && d.image && (d.imageMode === 'card' || d.imageMode === 'full');
  return h('span', {
    class: `pv-chipcard ${art ? 'art' : ''}`, title: cardText(d),
    style: art ? { backgroundImage: `url("${String(d.image).replace(/"/g, '%22')}")` } : { background: d.color },
  }, art ? '' : d.icon || d.name.slice(0, 2));
}

// The picked-up card's text, readable whatever the card art looks like.
function pickedInfo(d) {
  if (!d) return null;
  const v = d.stats?.[setsCfg(game).valueStat || 'value'];
  return h('div', { class: 'pv-picked' },
    defChip(d),
    h('b', {}, d.name),
    v != null ? h('span', { class: 'pv-chip gold' }, /^(same|wild|copy|match)$/i.test(String(v)) ? t('wild') : t('value {n}', { n: v })) : null,
    d.rules ? h('span', {}, d.rules) : null);
}

// Everything about a card, readable on any screen (tap a card to see it):
// the card big on the table's colours, and beside it what it is worth, the
// sets it makes (with a small one laid out) and its rule.
// ---------------------------------------------------------------- the coach panel
// One floating panel, over the table and pointing at what it is about, for
// everything that explains something as you play: a tapped card (what it is,
// with More for the whole story), a picked-up card (where it can go), the "?"
// in the turn lozenge, and cards to place. It never takes room on the page, so
// nothing moves when it opens. (A tutorial can use it too: coachFor's spec is
// { at, title, chip, card, text, buttons }.)
function tipAbout(el, d) {
  const uid = el?.dataset?.card || el?.closest?.('[data-card]')?.dataset.card;
  if (!uid || !el.closest?.('.pv')) return showCardInfo(d);
  cardTip = cardTip?.uid === uid ? null : { uid };
  helpOpen = false;
  render();
}
// The tip without the card's name in front (the panel's heading names it).
const unnamed = (s) => (s ? s.replace(/^[^:]{1,40}: /, '').replace(/^./, (c) => c.toUpperCase()) : s);
function coachFor(context, lm, tip) {
  const more = (d) => ({ label: t('More about it'), onclick: () => showCardInfo(d) });
  if (sel && st.cards[sel] && myTurn()) {
    const d = cardDef(game, st, sel);
    return { at: `.pv-hand [data-card="${sel}"]`, card: d, text: unnamed(context), buttons: [{ label: t('Put it back'), onclick: () => { sel = null; render(); } }, more(d)] };
  }
  if (selMarket && myTurn()) {
    // The arrows say where it can go (and the note on them what to do), so
    // this is only the card itself: none on a phone, where it would cover the
    // hand the arrows point to.
    if (window.innerWidth < 700) return null;
    const seen = isVisibleTo(game, st, selMarket, HUMAN);
    const d = seen ? cardDef(game, st, selMarket) : null;
    // (Above the piles: the arrows to where it can go run down from them.)
    return { at: `.pv-table [data-card="${selMarket}"]`, card: d, title: d ? null : t('A face-down card'), text: d ? null : t('Tap it again to leave it.'), buttons: [{ label: t('Leave it'), onclick: () => { selMarket = null; render(); } }, d ? more(d) : null] };
  }
  // (Cards to place have arrows instead, from the next one to where it can go: see drawTakeArrows.)
  if (myTurn() && lm?.options && lm.retiring && context) return { at: '.pv-turnbar', title: t('Move a set'), text: context };
  if (helpOpen && myTurn() && lm?.options && tip) return { at: '.pv-turnbar .pv-whose', title: t('What you can do'), text: tip, buttons: [{ label: t('Got it'), onclick: () => { helpOpen = false; render(); } }] };
  return null;
}
function coachPanel() {
  let spec = coachNow;
  if (!spec && cardTip) {
    const c = st.cards[cardTip.uid];
    const d = c && isVisibleTo(game, st, cardTip.uid, HUMAN) ? cardDef(game, st, cardTip.uid) : null;
    if (d) spec = { at: `.pv [data-card="${cardTip.uid}"]`, card: d, buttons: [{ label: t('More about it'), onclick: () => { cardTip = null; render(); showCardInfo(d); } }], closable: true };
    else cardTip = null;
  }
  if (!spec) return null;
  const d = spec.card;
  const v = d?.stats?.[setsCfg(game)?.valueStat || 'value'];
  const close = spec.closable ? h('button', { class: 'pv-coach-x', title: t('Close'), 'aria-label': t('Close'), onclick: () => { cardTip = null; render(); } }, '✕') : null;
  const panel = h('div', { class: 'pv-coach', role: 'dialog', 'aria-live': 'polite', dataset: { at: spec.at, side: spec.side || '' } },
    h('div', { class: 'pv-coach-head' },
      d ? defChip(d) : null,
      h('b', {}, spec.title || d?.name || ''),
      d && v != null ? h('span', { class: 'pv-chip gold' }, /^(same|wild|copy|match)$/i.test(String(v)) ? t('wild') : t('value {n}', { n: v })) : null,
      close),
    d?.rules ? h('p', { class: 'pv-coach-rules' }, d.rules) : null,
    spec.text ? h('p', { class: 'pv-coach-text' }, spec.text) : null,
    spec.buttons?.filter(Boolean).length ? h('div', { class: 'pv-coach-btns' }, spec.buttons.filter(Boolean).map((b) => h('button', { class: 'btn small', onclick: (e) => { e.stopPropagation(); b.onclick(); } }, b.label))) : null,
    h('span', { class: 'pv-coach-arrow', 'aria-hidden': 'true' }));
  panel.addEventListener('click', (e) => e.stopPropagation());
  return panel;
}
// Next to what it is about: above it if there is room (below for the piles at the top), kept on the screen.
function placeCoach() {
  const panel = app.querySelector(':scope > .pv-coach');
  if (!panel) return;
  const anchor = app.querySelector(panel.dataset.at);
  if (!anchor) { panel.remove(); return; }
  // Phones: a sheet along the bottom of the screen, clear of the zones you tap.
  const dock = window.innerWidth < 700;
  panel.classList.toggle('docked', dock);
  if (dock) { panel.style.left = ''; panel.style.top = ''; panel.classList.add('placed'); return; }
  const a = anchor.getBoundingClientRect();
  const p = panel.getBoundingClientRect();
  const gap = 12;
  const below = panel.dataset.side === 'below' ? a.bottom + gap + p.height < window.innerHeight - 8 || a.top - gap - p.height < 8 : a.top - gap - p.height < 8;
  const top = below ? Math.min(window.innerHeight - p.height - 8, a.bottom + gap) : a.top - gap - p.height;
  const left = Math.max(8, Math.min(window.innerWidth - p.width - 8, a.left + a.width / 2 - p.width / 2));
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(Math.max(8, top))}px`;
  panel.classList.toggle('below', below);
  panel.style.setProperty('--arrow-x', `${Math.round(Math.max(16, Math.min(p.width - 16, a.left + a.width / 2 - left)))}px`);
  panel.classList.add('placed');
}
window.addEventListener('resize', () => placeCoach());
document.addEventListener('pv-fitted', () => { placeCoach(); drawTakeArrows(); });

function showCardInfo(d) {
  if (!d) return;
  tele('cardInfo', { card: d.name });
  const inDeck = game?.cards?.some((c) => c.id === d.id);
  const facts = inDeck && isSets(game) ? cardFacts(game, d) : null;
  const wildWord = (v) => /^(same|wild|copy|match)$/i.test(String(v));
  // (A set collection game says it in words; other games list the card's stats.)
  const stats = facts ? [] : Object.entries(d.stats || {});
  const B = (s) => h('b', {}, s);
  const dlg = modal(d.name, h('div', { class: 'pv-cardinfo' },
    h('div', { class: 'pv-cardinfo-art' },
      h('div', { class: 'pv-cardinfo-card' }, cardFace(d)),
      facts ? factsSetArt(game, facts, 'pv-cardinfo-set') : null),
    h('div', { class: 'pv-cardinfo-text' },
      facts?.value ? h('p', { class: 'pv-cardinfo-value' }, h('span', { class: 'pv-chip gold' }, facts.wild ? t('Wild') : t('Value {n}', { n: facts.points ?? facts.value.replace(/^\D+/, '') })),
        facts.wild ? ` ${t('worth as much as the best other card in its set')}` : null) : null,
      stats.length ? h('p', { class: 'pv-cardinfo-stats' }, stats.map(([k, v]) => h('span', {}, `${k.charAt(0).toUpperCase()}${k.slice(1)}: `, B(wildWord(v) ? t('wild (worth the best card it is with)') : String(v))))) : null,
      facts?.sets.length ? [
        h('h4', {}, facts.sets.length > 1 ? t('Sets it is in') : t('The set it makes')),
        h('ul', { class: 'pv-cardinfo-sets' }, facts.sets.map((x) => h('li', {}, B(`${x.cb.label}`), h('span', {}, x.parts.join(' + ')),
          x.pts && !x.alts && !x.varies ? h('small', {}, tn(x.pts, '{n} point', '{n} points')) : null))),
      ] : null,
      facts?.range ? h('p', { class: 'pv-cardinfo-range' }, `${facts.range[0]}; ${facts.range[1]}.`) : null,
      facts?.sets.length ? (() => {
        // The points above are a set's own; say which zones multiply them.
        const extra = (setsCfg(game).zones || []).filter((z) => Number(z.multiplier) > 1 && zoneDef(game, z.zone))
          .map((z) => t('{zone} sets score ×{n}', { zone: [theme?.symbols?.[z.zone], dayWord(game, z.zone)].filter(Boolean).join(' '), n: Number(z.multiplier) }));
        return extra.length ? h('p', { class: 'pv-cardinfo-note' }, t('Points for one set; {notes}.', { notes: extra.join(', ') })) : null;
      })() : null,
      !facts?.sets.length && d.rules ? h('p', { class: 'pv-cardinfo-rules' }, d.rules) : null,
      d.description && !d.valueOnly && !/^Value \d+$/.test(d.description) && !(facts && /^(value|wild|worth)\b/i.test(d.description)) ? h('p', { class: 'muted' }, d.description) : null)),
  [{ label: t('Close'), kind: 'primary' }]);
  dlg.el.classList.add('pv-modal', 'pv-cardinfo-modal');
}
const infoOnClick = (el, d) => {
  el.addEventListener('click', (e) => {
    const el2 = e.currentTarget;
    if (e.defaultPrevented || el2.closest('.pv-target') || el2.classList.contains('pv-drawable')) return; // a click that does something else
    e.stopPropagation();
    tipAbout(el2, d);
  });
  el.classList.add('pv-info');
  return el;
};

// A scoring zone as groups of tricks plus the loose cards.
function trickGroups(zid, { compact = false } = {}) {
  const z = st.zones[zid];
  const cfg = scoreZoneCfg(zid);
  const m = Number(cfg?.multiplier) || 1;
  const r = zoneTricks(game, st, zid);
  const own = z.owner === HUMAN;
  // "Stack them yourself": on your turn, tap your own lone cards to choose a stack.
  const choosing = own && myTurn() && !compact && setsCfg(game).arrange === 'manual' && canStack(game, st, zid);
  const arranging = own && myTurn() && !compact && ['manual', 'auto'].includes(setsCfg(game).arrange) && canStack(game, st, zid);
  // Somewhere to drop a card into your Day sets without aiming at a set:
  // the sets then sort themselves (a drop onto a set puts it in that set).
  // Behind walls (the Shield Spirit) no one else can use the lone cards.
  const walled = isSets(game) && !cfg?.secret && !!st.powers && !!playerPower(game, st, z.owner)?.walls;
  const dayDrop = own && !compact && isSets(game) && st.status === 'playing' && myTurn() && zid === `${HUMAN}.${setsCfg(game).giveZone}`;
  const card = (u) => {
    if (compact) return chipCard(u);
    const d = cardDef(game, st, u);
    if (arranging && d && !r.lone.includes(u)) {
      // A card in one of your stacked sets: drag it to move it.
      const el = infoOnClick(cardFace(d), d);
      el.dataset.card = u;
      el.classList.add('pv-draggable');
      el.title = `${cardText(d)}\n${dragHint(u, 'day')}`;
      el.addEventListener('pointerdown', (e) => startPress(e, u, 'day', el));
      return el;
    }
    if (choosing && r.lone.includes(u) && d) {
      const el = cardFace(d);
      el.dataset.card = u;
      el.classList.add('pv-stackable', 'pv-draggable');
      el.addEventListener('pointerdown', (e) => startPress(e, u, 'day', el));
      if (stackSel.includes(u)) el.classList.add('pv-stack-pick');
      el.title = `${cardText(d)}\n${stackSel.includes(u) ? t('Tap to leave it out of the stack') : t('Tap to add it to a stack, or drag it onto a set')}`;
      el.addEventListener('click', (e) => { e.stopPropagation(); stackSel = stackSel.includes(u) ? stackSel.filter((x) => x !== u) : [...stackSel, u]; sel = null; selMarket = null; render(); });
      return el;
    }
    if (own && d && myTurn() && zid === `${HUMAN}.${setsCfg(game).giveZone}` && r.lone.includes(u) && (arranging || dragOptions(u, 'day').length)) {
      // One of your lone cards: drag it onto your other cards to make a set
      // with them, or into another player's Day sets.
      const el = infoOnClick(cardFace(d), d);
      el.dataset.card = u;
      el.classList.add('pv-draggable');
      el.title = `${cardText(d)}\n${dragHint(u, 'day')}`;
      el.addEventListener('pointerdown', (e) => startPress(e, u, 'day', el));
      return el;
    }
    const el = isVisibleTo(game, st, u, HUMAN) && d ? infoOnClick(cardFace(d), d) : cardBack(game);
    if (!st.cards[u].faceUp && own) el.classList.add('pv-facedown');
    return el;
  };
  // Stacking applies to face-up zones that allow it; secret zones are always safe.
  const canStackHere = !cfg?.secret && (r.stacks.length > 0 || (setsCfg(game).stackZones || [setsCfg(game).giveZone]).includes(z.defId));
  const stackOpts = own && myTurn() ? (legalMoves(game, st, HUMAN)?.options || []).filter((o) => o.kind === 'stack' && o.zone === zid) : [];
  const Cz = setsCompiled(game, st, zid);
  const pts = (t) => {
    const all = Math.round(t.points * m * 100) / 100;
    const flat = Cz.flatOf ? Cz.flatOf(t.cards.map((u) => st.cards[u].defId)) : 0;
    if (m === 1) return `${all}`;
    return flat ? `${(all - flat) / m} ×${m} +${flat} = ${all}` : `${t.points} ×${m} = ${all}`;
  };
  const vertical = !compact && setLayout() === 'vertical';
  const tl = t; // (t is a set below)
  return h('div', { class: `pv-sets ${compact ? 'compact' : ''} ${vertical ? 'vertical' : ''}` },
    r.tricks.map((t) => {
      const o = stackOpts.find((x) => x.cards.length === t.cards.length && x.cards.every((u) => t.cards.includes(u)));
      const open = !t.stacked && canStackHere;
      const gi = t.stacked ? r.stacks.indexOf(t) : -1;
      return h('div', { class: `pv-tg ${t.stacked ? 'stacked' : ''} ${open ? 'open' : ''}`, dataset: { ...(gi >= 0 && own ? { group: gi } : {}), n: t.cards.length }, title: t.stacked ? tl('Stacked: safe, and it always scores as this set') : open ? tl('Not stacked: other players can use these cards') : '' },
        h('div', { class: 'pv-tg-cards' }, (vertical || compact ? keyCardLast(t) : t.cards).map((u, k) => { const el = card(u); el.style.setProperty('--k', k); return el; })),
        h('div', { class: 'pv-tg-label' }, `${t.stacked ? '🔒 ' : ''}${t.label} `,
          h('span', { class: 'pv-tg-calc' }, pts(t)), h('span', { class: 'pv-tg-total' }, String(Math.round(t.points * m * 100) / 100)), open && !o ? ` · ${tl('not stacked')}` : ''),
        o ? h('button', { class: 'btn small pv-stack-btn', onclick: (e) => { e.stopPropagation(); act(o.action); }, title: optLabel(o) }, `🔒 ${tl('Stack')}`) : null);
    }),
    r.loose.length ? h('div', { class: `pv-tg loose ${cfg?.secret || walled ? '' : 'risk'}` }, h('div', { class: 'pv-tg-cards' }, r.loose.map(card)),
      h('div', { class: 'pv-tg-label' }, cfg?.secret ? t('not in a set yet') : walled ? t('lone - safe, but not scoring') : own ? t('lone - others can use these') : t('lone'))) : null,
    !z.cards.length && !dayDrop ? h('div', { class: 'pv-empty' }, compact ? '-' : t('empty')) : null,
    dayDrop ? h('div', { class: 'pv-day-drop', dataset: { dayDrop: zid }, title: t('Drop a card here to add it to your {zone}: they sort themselves into the best sets', { zone: zoneDef(game, z.defId)?.name }) },
      h('b', {}, t('Drop here')), h('small', {}, t('your sets sort themselves'))) : null,
    choosing && stackSel.length ? stackChooser() : null,
    choosing && !stackSel.length && r.lone.length + r.stacks.length > 1 ? h('div', { class: 'pv-stack-help' }, t('Tap lone cards to choose a set to stack, or drag a card onto a set to swap it in.')) : null);
}

// Sets as vertical piles (each card's name showing above the next) or side by
// side; a choice in the menu, kept in this browser.
const LAYOUT_KEY = 'cgtb.setLayout';
function setLayout() { try { return localStorage.getItem(LAYOUT_KEY) || 'vertical'; } catch { return 'vertical'; } }
function toggleSetLayout() {
  try { localStorage.setItem(LAYOUT_KEY, setLayout() === 'vertical' ? 'row' : 'vertical'); } catch { /* this visit only */ }
  render();
}

// A set's cards with the one that makes the set last, in front of the pile:
// the card whose rule names this set (the Vampire of a Bloodlust); the others keep
// their order behind it.
function keyCardLast(t) {
  const label = String(t.label || '').toLowerCase();
  const key = [...t.cards].reverse().find((u) => {
    const d = cardDef(game, st, u);
    return label && d && String(d.rules || '').toLowerCase().startsWith(`${label}:`);
  });
  return key ? [...t.cards.filter((u) => u !== key), key] : t.cards;
}

// The cards chosen to stack: which set they make, and the button that stacks them.
function stackChooser() {
  const m = matchGroup(setsCompiled(game, st, st.cards[stackSel[0]]?.zone), stackSel.map((u) => st.cards[u].defId));
  const names = stackSel.map(cname).join(' + ');
  return h('div', { class: 'pv-stack-chooser' },
    h('span', {}, names, ': ', m ? h('b', {}, m.label) : h('i', {}, t('not a set (yet)'))),
    m ? h('button', { class: 'btn small primary', onclick: (e) => { e.stopPropagation(); act({ type: 'stack', cards: stackSel.slice() }); } }, `🔒 ${t('Stack the {set}', { set: m.label })}`) : null,
    h('button', { class: 'btn small', onclick: (e) => { e.stopPropagation(); stackSel = []; render(); } }, t('Clear')));
}

// Every trick the human can take from this player right now: obvious buttons.
function stealButtons(p) {
  if (!myTurn()) return null;
  const lm = legalMoves(game, st, HUMAN);
  const opts = (lm?.options || []).filter((o) => (o.kind === 'give' || o.kind === 'steal') && o.victim === p.id && o.gain > 0);
  if (!opts.length) return null;
  const seen = new Set();
  const uniq = opts.filter((o) => {
    const k = `${o.combo}|${o.cards.map((u) => st.cards[u].defId).sort().join(',')}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).sort((a, b) => b.gain - a.gain || a.cards.length - b.cards.length).slice(0, 2);
  return h('div', { class: 'pv-steals' }, uniq.map((o) => h('button', {
    class: 'btn small pv-steal-btn', title: optLabel(o), onclick: () => act(o.action),
  }, `🗡 ${o.combo ? t('Take their {set} with', { set: t(o.combo) }) : t('Take their set with')} `, h('span', { class: 'pv-steal-cards' }, o.cards.map(chipCard)), ` +${o.gain}${o.cards.length > 1 ? ` · ${tn(o.cards.length, '{n} action', '{n} actions')}` : ''}`)));
}

const oppOpen = new Set(); // other players' zones unfolded on a phone (see oppSets)
function oppSets(p) {
  // (A raid into a zone everyone can see: the set worth most.)
  const opts = selOptions().filter((o) => (o.kind === 'give' || o.kind === 'raid') && o.victim === p.id).sort((a, b) => (b.gain || 0) - (a.gain || 0));
  return h('div', { class: 'pv-opp-sets' }, setsCfg(game).zones.filter((z) => st.zones[`${p.id}.${z.zone}`]).map((z) => {
    const zid = `${p.id}.${z.zone}`;
    const name = zoneDef(game, z.zone).name;
    const o = opts.find((x) => x.to === zid);
    if (z.secret && !st.revealed) {
      // Face down: only a raider (the Piper, the Robber) can go in.
      const n = st.zones[zid].cards.length;
      return h('div', { class: `pv-opp-zone pv-zone-def-${z.zone} ${o ? 'pv-target' : ''}`, dataset: { zone: zid }, title: o ? optLabel(o) : '', onclick: o ? () => act(o.action) : null },
        h('span', { class: 'pv-zone-label' }, tn(n, '{zone}: {n} card face down', '{zone}: {n} cards face down', { zone: name }), o ? h('b', { class: 'pv-target-hint' }, ` ← ${optLabel(o)}`) : null));
    }
    // Phones: their finished sets fold away (tap to see them), so there is
    // room; lone cards, the ones that can be stolen, always show.
    const nSets = zoneTricks(game, st, zid).tricks.length;
    const folded = nSets && !oppOpen.has(zid) && !st.revealed;
    const fold = nSets && !st.revealed ? h('button', {
      class: 'pv-fold-btn', 'aria-expanded': String(!folded),
      onclick: (e) => { e.stopPropagation(); if (oppOpen.has(zid)) oppOpen.delete(zid); else oppOpen.add(zid); render(); },
    }, folded ? `${tn(nSets, '{n} set', '{n} sets')} ▸` : `${t('Hide')} ▴`) : null;
    return h('div', {
      class: `pv-opp-zone pv-zone-def-${z.zone} ${o ? 'pv-target' : ''} ${folded ? 'pv-fold' : ''}`, title: o ? optLabel(o) : '', dataset: { zone: zid },
      onclick: o ? () => act(o.action) : null,
    }, h('span', { class: 'pv-zone-label' }, fold, h('b', {}, name), ` ×${Number(z.multiplier) || 1} · ${tn(zoneTricks(game, st, zid).total * (Number(z.multiplier) || 1), '{n} pt', '{n} pts')}`,
      o ? h('b', { class: 'pv-target-hint' }, ` ← ${optLabel(o)}`) : null), trickGroups(zid, { compact: true }));
  }));
}

function mySets() {
  const opts = selMarket ? takeOptions(selMarket).map((o) => ({ ...o, kind: 'play' })) : selOptions();
  return h('div', { class: 'pv-my-sets' }, setsCfg(game).zones.filter((z) => st.zones[`${HUMAN}.${z.zone}`]).map((z) => {
    const zid = `${HUMAN}.${z.zone}`;
    const o = opts.find((x) => x.kind === 'play' && x.to === zid);
    const def = zoneDef(game, z.zone);
    const points = zoneTricks(game, st, zid).total * (Number(z.multiplier) || 1);
    return h('div', { class: `pv-my-zone pv-zone-def-${z.zone} ${o ? 'pv-target' : ''} ${o?.gain > 0 ? 'scores' : ''}`, dataset: { zone: zid }, onclick: o ? () => act(o.action) : null, title: o ? optLabel(o) : '' },
      h('div', { class: 'pv-zone-label' }, h('b', {}, def.name), ` ×${Number(z.multiplier) || 1}`, h('span', { class: 'pv-zone-desc' }, ` · ${def.faceUp === false ? t('face down, secret until the end') : t('face up')}`), ` · ${tn(points, '{n} pt', '{n} pts')}`,
        o ? h('b', { class: 'pv-target-hint' }, o.gain > 0 ? ` ← ${t('tap to play: +{n}', { n: o.gain })}` : ` ← ${t('tap to play here')}`) : null),
      trickGroups(zid));
  }));
}

function zoneView(zid) {
  const z = st.zones[zid];
  const def = zoneDef(game, z.defId) || {};
  const H = st.hand;
  const trickZone = isTricks(game) && H && z.defId === automation(game).tricks.zone;
  const lm = myTurn() ? legalMoves(game, st, HUMAN) : null;
  const drawPile = (isShedding(game) && zid === automation(game).shedding.drawZone) || (isSets(game) && zid === setsCfg(game).drawZone);
  const market = isSets(game) && zid === setsCfg(game).marketZone;
  const discard = isSets(game) && zid === setsCfg(game).discardZone;
  const cardEl = (u) => {
    const d = cardDef(game, st, u);
    return isVisibleTo(game, st, u, HUMAN) && d ? infoOnClick(cardFace(d), d) : cardBack(game);
  };
  let body;
  if (trickZone) {
    const who = Object.fromEntries(H.trick.map((t) => [t.card, t.pid]));
    body = z.cards.length
      ? z.cards.map((u) => h('div', { class: `pv-trick-play ${st.pending?.type === 'trick' && st.pending.winningCard === u ? 'win' : ''}` }, cardEl(u), h('span', {}, who[u] === HUMAN ? t('You') : player(st, who[u])?.name)))
      : h('div', { class: 'pv-empty' }, st.status === 'playing' ? (activePlayer(st).id === HUMAN ? t('You lead') : t('{who} leads', { who: activePlayer(st).name })) : '');
  } else if (def.layout === 'stack') {
    const top = z.cards[z.cards.length - 1];
    const canDraw = (drawPile && lm?.canDraw) || (!isAutomated(game) && myTurn() && top);
    const el = top ? cardEl(top) : h('div', { class: 'card empty-slot' });
    if (canDraw && top) {
      el.classList.add('pv-drawable');
      el.title = lm?.takeCount ? tn(lm.takeCount, 'Take {n} card', 'Take {n} cards') : t('Draw a card');
      el.addEventListener('click', () => (isAutomated(game) ? act({ type: 'draw' }) : act({ type: 'draw', from: zid })));
    }
    // A power that sees the top of the deck (Foresight Spirit): take it like a face-up card.
    const reserve = drawPile && top && !sel && lm?.options && !lm.discarding && lm.options.some((o) => o.kind === 'take' && o.with === top);
    if (reserve) {
      el.dataset.card = top;
      el.classList.add('pv-drawable', 'pv-draggable', 'pv-reserve');
      el.title = t('{card} (top of the deck - only you can see it): {hint}', { card: cname(top), hint: dragHint(top, 'market') });
      if (selMarket === top) el.classList.add('picked');
      el.addEventListener('click', () => { selMarket = selMarket === top ? null : top; sel = null; stackSel = []; render(); });
      el.addEventListener('pointerdown', (e) => startPress(e, top, 'market', el));
    } else if (drawPile && top && isSets(game) && isVisibleTo(game, st, top, HUMAN)) {
      el.classList.add('pv-reserve');
      el.title = t('{card}: the top of the deck (only you can see it)', { card: cname(top) });
    }
    body = h('div', { class: 'pv-pile', style: { '--depth': Math.min(6, Math.ceil(z.cards.length / 8)) }, title: tn(z.cards.length, '{zone}: {n} card', '{zone}: {n} cards', { zone: z.name }) }, el,
      isSets(game) && drawPile ? h('span', { class: 'pv-pile-count' }, h('b', {}, z.cards.length), h('small', {}, tn(z.cards.length, 'card left', 'cards left'))) : null,
      discard ? h('span', { class: 'pv-pile-count pale' }, h('b', {}, z.cards.length), h('small', {}, t('discarded'))) : null);
  } else if (market) {
    const swaps = selOptions().filter((o) => o.kind === 'swap');
    const takes = !sel && lm?.options && !lm.discarding ? lm.options.filter((o) => o.kind === 'take') : [];
    const covers = sel && coverDiscard(lm) ? lm.options.filter((o) => o.kind === 'discard' && o.card === sel) : [];
    const S = setsCfg(game);
    body = z.cards.map((u) => {
      const el = cardEl(u);
      const o = swaps.find((x) => x.with === u);
      const tk = takes.filter((x) => x.with === u);
      const cover = covers.find((x) => x.onto === u);
      el.dataset.card = u;
      const under = underOf(u);
      if (under.length) {
        // Discards on top of it: a pile, with the cards under it named.
        el.classList.add('pv-covered');
        el.style.setProperty('--under', Math.min(3, under.length));
        el.append(h('span', { class: 'pv-under', title: t('Under it: {cards}', { cards: under.map(cname).join(', ') }) }, h('b', {}, `+${under.length}`), h('small', {}, t('under'))));
      }
      const pileNote = under.length ? `\n${S.marketDiscard === 'reveal' ? t('Under it: {cards} (the top one is uncovered when it is taken)', { cards: under.map(cname).join(', ') }) : t('Under it: {cards} (taken with it)', { cards: under.map(cname).join(', ') })}` : '';
      if (cover) { el.classList.add('pv-drawable', 'pv-drop'); el.title = `${t('Discard your {card} on top of {onto}', { card: cname(sel), onto: cname(u) })}${pileNote}`; el.addEventListener('click', () => act(cover.action)); }
      else if (o) { el.classList.add('pv-drawable'); el.title = t('Swap your {card} for {with}', { card: cname(sel), with: cname(u) }); el.addEventListener('click', () => act(o.action)); }
      else if (tk.length) {
        el.classList.add('pv-drawable', 'pv-draggable');
        el.title = isVisibleTo(game, st, u, HUMAN) ? `${cname(u)}: ${dragHint(u, 'market')}${pileNote}` : `${t('A face-down card (turned up later in the first round): take it blind.')} ${dragHint(u, 'market')}`;
        if (selMarket === u) el.classList.add('picked');
        el.addEventListener('click', () => { selMarket = selMarket === u ? null : u; sel = null; stackSel = []; render(); });
        el.addEventListener('pointerdown', (e) => startPress(e, u, 'market', el));
      }
      else if (myTurn() && swaps.length) el.title = t('To swap: tap a card in your hand, then tap this card');
      else if (pileNote) el.title = `${cname(u)}${pileNote}`;
      if (!under.length) return el;
      // The cards under it pop up behind it (names and scores showing) on
      // mouse-over, or while it is tapped.
      const wrap = coveredPile(el, under, fanned === u || selMarket === u);
      if (!cover && !o && !tk.length) wrap.addEventListener('click', (e) => { e.stopPropagation(); fanned = fanned === u ? null : u; render(); });
      return wrap;
    });
    // Cards taken from under a face-up card, still to be placed: in its slot.
    const P = placing();
    if (P) body.splice(Math.min(P.index ?? body.length, body.length), 0, placingPile(P));
    if (!body.length) body = h('div', { class: 'pv-empty' }, t('empty'));
  } else {
    body = z.cards.length ? z.cards.map(cardEl) : h('div', { class: 'pv-empty' }, t('empty'));
  }
  const role = isSets(game) ? (drawPile ? 'pv-role-draw' : market ? 'pv-role-market' : discard ? 'pv-role-discard' : '') : '';
  const label = isSets(game) && (drawPile || market || discard) ? null : h('div', { class: 'pv-zone-label' }, z.name, def.layout === 'stack' ? h('span', { class: 'pv-count' }, z.cards.length) : null);
  const extra = isShedding(game) && H && zid === automation(game).shedding.discardZone && H.colour
    ? h('div', { class: 'colour-chip', style: { background: colourHex(H.colour) } }, t('Colour: {colour}', { colour: H.colour })) : null;
  // While others play, the cards to draw from are dimmed (and can't be dragged).
  const waiting = (drawPile || market) && isSets(game) && st.status === 'playing' && !myTurn();
  return h('div', { class: `pv-zone pv-zone-def-${z.defId} layout-${def.layout || 'spread'} ${trickZone ? 'trick' : ''} ${role} ${waiting ? 'pv-wait' : ''}`, dataset: { zone: zid }, title: waiting ? t('Wait for your turn to take a card') : undefined },
    label,
    h('div', { class: 'pv-zone-cards' }, body), extra);
}

function statusLine() {
  const H = st.hand;
  const bits = [];
  if (isTricks(game) && H) {
    const sym = SUITS.find((x) => x.name === H.trump)?.symbol || '';
    bits.push(h('span', { class: `pv-trump ${['Hearts', 'Diamonds'].includes(H.trump) ? 'red' : ''}` }, H.trump ? t('Trumps {sym} {suit}', { sym, suit: t(H.trump) }) : t('No trumps')));
    if (H.led) bits.push(h('span', { class: 'muted' }, t('{sym} {suit} led', { sym: SUITS.find((x) => x.name === H.led)?.symbol || '', suit: t(H.led) })));
  }
  if (isShedding(game) && H) bits.push(h('span', { class: 'muted' }, st.dir === 1 ? `⟳ ${t('play goes clockwise')}` : `⟲ ${t('play is reversed')}`));
  if (st.status === 'playing' && !st.pending) {
    const a = activePlayer(st);
    bits.unshift(h('span', { class: `pv-whose ${a.id === HUMAN || myTurn() ? 'me' : ''}` }, a.id === HUMAN || myTurn() ? t(theme.yourTurn) : thinking ? t('{who} is thinking…', { who: a.name }) : t("{who}'s turn", { who: a.name })));
  }
  return h('div', { class: 'pv-status' }, bits);
}

function tableArea() {
  const S = isSets(game) ? setsCfg(game) : null;
  // With discards on the face-up cards there is no discard pile to show (it only holds the covered cards).
  const noPile = S && S.marketDiscard && S.marketDiscard !== 'off';
  const shared = st.zoneOrder.filter((z) => !st.zones[z].owner && !(noPile && z === S.discardZone));
  return h('section', { class: 'pv-table' },
    isSets(game) ? null : statusLine(),
    isDuel(game) ? (st.status === 'playing' ? duelPanel(game, st, { me: myTurn() ? HUMAN : null, act, next: continuePlay, self: room?.secret ? HUMAN : null }) : null) : h('div', { class: 'pv-zones' }, shared.map(zoneView)),
    pauseBanner());
}

function pauseBanner() {
  const P = st.pending;
  if (!P || P.type === 'duel') return null;
  if (P.type === 'trick') {
    const w = P.winner;
    const msg = w === HUMAN ? `🎉 ${t('You win the trick!')}` : isMate(w) ? `👏 ${t('Your partner {who} wins the trick', { who: player(st, w).name })}` : t('{who} wins the trick', { who: player(st, w).name });
    return h('div', { class: 'pv-banner' }, h('p', { class: 'big' }, msg), h('p', { class: 'muted small' }, t('with {card}', { card: cname(P.winningCard) })),
      h('button', { class: 'btn primary', onclick: continuePlay, autofocus: true }, `${t('Next trick')} ▶`));
  }
  const L = st.lastHand;
  const head = isShedding(game) && L?.winner ? (L.winner === HUMAN ? `🎉 ${t('You went out first!')}` : t('{who} went out first', { who: player(st, L.winner).name })) : isShedding(game) ? t('End of round {n}', { n: L?.number ?? '' }) : t('End of hand {n}', { n: L?.number ?? '' });
  return h('div', { class: 'pv-banner wide' },
    h('p', { class: 'big' }, head),
    L ? standings(L) : null,
    L?.scoreLines?.length ? h('ul', { class: 'score-why' }, L.scoreLines.map((t) => h('li', {}, t.replace(/^Score: /, '')))) : null,
    h('button', { class: 'btn primary', onclick: continuePlay }, `${isShedding(game) ? t('Deal the next round') : t('Deal the next hand')} ▶`));
}

function standings(L) {
  return h('table', { class: 'mini-table standings' },
    h('thead', {}, h('tr', {}, h('th', {}, ''), L?.tricks ? h('th', {}, t('Tricks')) : null, game.counters.map((c) => h('th', {}, c.name)))),
    h('tbody', {}, competitors(st).map((c) => {
      const ch = L?.changes?.find((x) => x.id === c.id);
      const mine = c.id === HUMAN || c.id === teamOf(st, HUMAN)?.id;
      return h('tr', { class: mine ? 'mine' : '' },
        h('td', {}, mine ? (teamOf(st, HUMAN) ? t('Your team ({names})', { names: c.name.split('(')[1]?.replace(')', '') || '' }) : t('You')) : c.name),
        L?.tricks ? h('td', {}, L.tricks[c.id]) : null,
        game.counters.map((k) => h('td', {}, player(st, c.rep).counters[k.id], ch?.deltas?.[k.id] ? h('span', { class: 'delta' }, ` +${ch.deltas[k.id]}`) : null)));
    })));
}

function myArea() {
  const p = me();
  const lm = myTurn() ? legalMoves(game, st, HUMAN) : null;
  const handZ = `${HUMAN}.hand`;
  const cards = sortHand(st.zones[handZ]?.cards || []);
  noteArrivals(cards);
  const wonZone = isTricks(game) ? `${HUMAN}.${automation(game).tricks.wonZone}` : null;
  const sets = isSets(game) && st.hand;
  const setZones = sets ? setsCfg(game).zones.map((z) => `${HUMAN}.${z.zone}`) : [];
  const others = st.zoneOrder.filter((z) => st.zones[z].owner === HUMAN && z !== handZ && z !== wonZone && !setZones.includes(z));
  const handTake = selMarket ? takeOptions(selMarket).find((o) => o.to === handZ) : null;
  const actions = [];
  if (myTurn() && sets && lm?.options && lm.retiring) {
    for (const o of lm.options.filter((x) => x.kind === 'retire')) actions.push(h('button', { class: 'btn', onclick: () => act(o.action) }, `🌙 ${optLabel(o)}`));
  } else if (myTurn() && sets && lm?.options) {
    if (!lm.discarding) {
      // Where a picked-up card can go is shown on the zones themselves (tap one, or drag the card there).
      if (sel && !sets) actions.push(h('button', { class: 'btn small', onclick: () => { sel = null; render(); } }, t('Put it back')));
      if (selMarket && !sets) actions.push(h('button', { class: 'btn small', onclick: () => { selMarket = null; render(); } }, t('Leave it')));
      if (lm.canDraw) actions.push(h('button', { class: 'btn', onclick: () => act({ type: 'draw' }) }, t('Draw from the {deck}', { deck: st.zones[setsCfg(game).drawZone]?.name || t('pile') })));
      if (!sel && !selMarket && !lm.placing) actions.push(h('button', { class: `btn pv-end-btn ${lm.actionsLeft ? '' : 'primary'}`, onclick: () => act({ type: 'endTurn' }) }, lm.actionsLeft ? t('End turn early') : t('End turn')));
    }
  } else if (myTurn()) {
    if (lm?.canDraw && isShedding(game)) actions.push(h('button', { class: `btn ${lm.legal.length ? '' : 'primary'}`, onclick: () => act({ type: 'draw' }) }, lm.takeCount ? tn(lm.takeCount, 'Take {n} card', 'Take {n} cards') : t('Draw a card')));
    if (lm?.canPass) actions.push(h('button', { class: 'btn', onclick: () => act({ type: 'endTurn' }) }, t('Pass')));
    for (const r of announcementRules(game)) {
      const said = st.announce?.pid === HUMAN && st.announce.ids.includes(r.id);
      actions.push(h('button', { class: `btn announce-btn ${said ? 'said' : ''}`, disabled: said, onclick: () => act({ type: 'announce', id: r.id }) }, said ? `📣 "${r.label}" ✓` : `📣 ${t('Say "{what}"', { what: r.label })}`));
    }
    if (!isAutomated(game) && !isDuel(game)) actions.push(h('button', { class: 'btn primary', onclick: () => act({ type: 'endTurn' }) }, t('End my turn')));
  }
  if (st.catchable && st.catchable.pid !== HUMAN && st.status === 'playing') {
    actions.unshift(h('button', { class: 'btn catch-btn pv-catch', onclick: () => act({ type: 'catch' }) }, t('Catch {who}! (didn\'t say "{what}")', { who: player(st, st.catchable.pid).name, what: st.catchable.label })));
  }
  const tip = st.status !== 'playing' || isDuel(game) ? '' : st.pending ? '' : myTurn()
    ? (sets && lm?.options ? (lm.retiring ? lmSummary(lm) : lm.placing && !selMarket ? `${lmSummary(lm)} ${t('Drag each glowing card there (or tap it, then tap where it goes).')}` : lm.discarding ? '' : selMarket ? t('{card}: drag it along an arrow - or tap your {zones} - to take it. Tap it again to leave it.', { card: isVisibleTo(game, st, selMarket, HUMAN) ? cname(selMarket) : t('A face-down card'), zones: list(takeOptions(selMarket).map((o) => (st.zones[o.to]?.defId === 'hand' ? t('hand') : zoneDef(game, st.zones[o.to].defId)?.name)), 'disjunction') }) : sel ? `${cname(sel)}: ${lm.options.some((o) => o.kind === 'give' && o.card === sel) ? (lm.options.some((o) => o.kind === 'swap') ? t('tap where it goes - one of your glowing zones or a glowing opponent, or a face-up card to swap.') : t('tap where it goes - one of your glowing zones or a glowing opponent.')) : lm.options.some((o) => o.kind === 'swap') ? t('tap where it goes - one of your glowing zones, or a face-up card to swap.') : t('tap where it goes - one of your glowing zones.')}` : [lmSummary(lm), t('Drag cards to where they go (or tap them).'), lm.canStack ? t('You have an unstacked set: tap 🔒 Stack to protect it (free).') : '', lm.options.some((o) => o.kind === 'give' && o.gain > 0) ? `🗡 ${t('You can complete a set in another player\'s Day sets and take it: drag a card there.')}` : ''].filter(Boolean).join(' '))
      : lm ? `${lmSummary(lm)}${lm.legal.length ? ` ${t('Tap a highlighted card to play it.')}` : ''}` : t('Tap a card to play it, or draw from a pile; then end your turn.'))
    : t('Waiting for the other players…');
  const chips = [];
  if (st.hand && st.dealer === p.seat && !isSets(game)) chips.push(h('span', { class: 'pv-chip' }, t('Dealer')));
  if (isTricks(game) && st.hand) chips.push(h('span', { class: 'pv-chip' }, t('Tricks {n}', { n: st.hand.tricksWon[HUMAN] || 0 })));
  if (sets && myTurn() && lm?.options) chips.push(h('span', { class: 'pv-chip gold' }, lm.retiring ? t('Move a set') : lm.discarding ? t('Discard') : t('Actions left: {n} of {of}', { n: lm.actionsLeft, of: lm.actionsPerTurn })));
  if (sets && !st.revealed) {
    const b = setsBreakdown(game, st, HUMAN);
    if (b.hidden) chips.push(h('span', { class: 'pv-chip', title: t('Points in your face-down zones (and any Tanner in your hand): only you know about them until the end') }, t('{n} hidden', { n: `${b.hidden > 0 ? '+' : '−'}${Math.abs(b.hidden)}` })));
  }
  const manualScore = !(automation(game).autoScore && automation(game).scoring.length);
  const handEl = h('div', {
    class: `pv-hand ${cards.length > 9 ? 'many' : ''} ${handTake ? 'pv-target' : ''} ${sets && myTurn() && lm?.discarding ? 'pv-discarding' : ''}`, dataset: { zone: handZ }, style: { '--n': cards.length },
    onclick: handTake ? (e) => { if (e.target === e.currentTarget) act(handTake.action); } : null,
    title: handTake ? `${optLabel(handTake)}${overLimit(handTake) ? limitNote() : ''}` : '',
  }, cards.length ? null : h('div', { class: 'pv-hand-slot' }, t('Your hand')), cards.map((u) => handCard(u, lm, sets)));
  if (sets) {
    // Whose turn it is (and End turn) first, so it is never pushed out of view;
    // then your name, prompts that need you now, and the hand.
    // What to do with a picked-up card (or the cards to place) goes in the coach
    // panel over the table, so the page itself does not move.
    const context = myTurn() && lm?.options && (sel || selMarket || lm.retiring || lm.placing) ? tip : '';
    coachNow = coachFor(context, lm, tip);
    return h('section', { class: `pv-me pv-me-sets ${myTurn() ? 'turn' : ''}` },
      mySets(),
      // Whose turn it is, End turn and the last-turn warning: on wide screens
      // just under the piles, in the notch of your part of the table.
      h('div', { class: 'pv-me-turn' },
        turnBar(lm, tip),
        myTurn() && lm?.lastTurn && !lm.discarding ? lastTurnNote('final', '🌕', t('Your last turn!'), t('The deck is empty. After this turn, the Night sets are revealed.')) : null,
        myTurn() && lm?.lastTurnRisk && !lm.discarding ? lastTurnWarning(lm.lastTurnRisk) : null),
      h('div', { class: 'pv-me-info' },
        h('div', { class: 'pv-me-name' }, myFace(), h('b', {}, p.name), spiritChip(HUMAN, { icon: false })),
        myTurn() && lm?.discarding && !coverDiscard(lm) ? h('div', { class: 'pv-alert' }, h('b', {}, `✋ ${tn(lm.handLimit, 'Too many cards: you may keep {n}.', 'Too many cards: you may keep {n}.')}`), discardHelp(cards.length - lm.handLimit, lm)) : null,
        actions.filter((b) => !b.classList.contains('pv-end-btn')).length ? h('div', { class: 'pv-actions' }, actions.filter((b) => !b.classList.contains('pv-end-btn'))) : null),
      handEl);
  }
  return h('section', { class: `pv-me ${myTurn() ? 'turn' : ''} ${sets ? 'pv-me-sets' : ''}` },
    h('div', { class: 'pv-me-head' },
      h('span', { class: 'pv-avatar small', style: { '--hue': 140 } }, avatars[HUMAN]),
      h('b', {}, p.name),
      game.counters.map((c) => h('span', { class: 'pv-chip' }, `${c.name} ${p.counters[c.id]}`,
        manualScore && !isAutomated(game) && !isDuel(game) ? [h('button', { class: 'mini', onclick: () => act({ type: 'counter', player: HUMAN, counter: c.id, delta: -1 }) }, '−'), h('button', { class: 'mini', onclick: () => act({ type: 'counter', player: HUMAN, counter: c.id, delta: 1 }) }, '+')] : null)),
      chips,
      others.map((z) => h('span', { class: 'pv-chip', title: st.zones[z].name }, tn(st.zones[z].cards.length, '{zone}: {n} card', '{zone}: {n} cards', { zone: zoneDef(game, st.zones[z].defId).name })))),
    sets ? mySets() : null,
    h('div', { class: 'pv-me-info' },
      sets && myTurn() && lm?.discarding && !coverDiscard(lm) ? h('div', { class: 'pv-alert' }, h('b', {}, `✋ ${tn(lm.handLimit, 'Too many cards: you may keep {n}.', 'Too many cards: you may keep {n}.')}`), discardHelp(cards.length - lm.handLimit, lm)) : null,
      sel && st.cards[sel] ? pickedInfo(cardDef(game, st, sel)) : null,
      tip ? h('p', { class: 'pv-tip' }, tip) : null,
      actions.length ? h('div', { class: 'pv-actions' }, actions) : null),
    handEl);
}

// Cards that have just come into your hand: they glow and rise for a moment,
// so a card sorted next to its twin (two Sisters) is not lost behind it.
let handSeen = null; // the hand at the last render
const arrived = new Map(); // uid -> time its arrival highlight ends
// After drawing the hand: every card must show its own picture. If one does
// not, record it and draw again.
let mismatchRedraws = 0;
function checkHandPictures() {
  const bad = [...app.querySelectorAll('.pv-hand .pv-card[data-card]')].filter((el) => {
    const d = cardDef(game, st, el.dataset.card);
    const src = el.querySelector('img.pv-art-img')?.getAttribute('src') || el.style.backgroundImage;
    return d?.image && !src.includes(d.image);
  });
  if (!bad.length) { mismatchRedraws = 0; return; }
  tele('pictureMismatch', { cards: bad.map((el) => `${cname(el.dataset.card)} shown as ${shownCard(el)}`) });
  console.warn('Hand card showing the wrong picture', bad);
  if (mismatchRedraws++ < 2) requestAnimationFrame(render);
}

function noteArrivals(cards) {
  const now = Date.now();
  if (handSeen) for (const u of cards) if (!handSeen.has(u)) arrived.set(u, now + 2000);
  handSeen = new Set(cards);
  for (const [u, t] of arrived) if (t < now || !handSeen.has(u)) arrived.delete(u);
}

// Hand cards draw their picture with an image element rather than a CSS
// background: Firefox was seen painting another card's picture on a hand card.
// (Not draggable: the card itself is dragged.)
function artAsImage(el, d) {
  if (!d?.image || !['card', 'full'].includes(d.imageMode)) return;
  el.style.backgroundImage = 'none';
  el.classList.add('pv-img-art');
  el.prepend(h('img', { class: 'pv-art-img', src: d.image, alt: '', draggable: 'false' }));
}

function handCard(u, lm, sets) {
  const d = cardDef(game, st, u);
  const el = cardFace(d);
  el.dataset.card = u;
  el.classList.add('pv-card');
  artAsImage(el, d);
  const until = arrived.get(u);
  if (until) {
    el.classList.add('pv-new');
    el.style.animationDuration = `${Math.max(200, until - Date.now())}ms`; // a redraw does not restart it
    // Back into its place in the stack as soon as the glow ends.
    el.addEventListener('animationend', () => { el.classList.remove('pv-new'); el.style.animationDuration = ''; arrived.delete(u); }, { once: true });
  }
  if (sel === u) el.classList.add('picked');
  if (lm) {
    if (lm.cards[u]) { el.classList.add('no'); el.title = `${cardText(d)}\n${lmWhy(lm, u)}`; } else { el.classList.add('ok'); el.title = `${cardText(d)}\n${coverDiscard(lm) ? t('Drag onto a face-up card to discard it there (or tap it, then tap a face-up card)') : lm.discarding ? t('Tap to discard') : lm.options ? t('{hint} (or tap, then choose)', { hint: dragHint(u, 'hand') }) : t('Tap to play')}`; }
  } else if (myTurn()) {
    el.classList.add('ok');
  }
  if (myTurn() || isDuel(game)) {
    el.addEventListener('click', () => playCard(u));
    if (sets && lm?.options && (!lm.discarding || coverDiscard(lm)) && !lm.cards[u]) {
      el.classList.add('pv-draggable');
      el.addEventListener('pointerdown', (e) => startPress(e, u, 'hand', el));
    }
  } else infoOnClick(el, d);
  return el;
}

// What to do with the cards over the hand limit.
function discardHelp(n, lm) {
  if (!coverDiscard(lm)) return ` ${tn(n, 'Tap a card in your hand to discard it.', 'Tap {n} cards in your hand to discard them.')}`;
  const S = setsCfg(game);
  return ` ${tn(n, 'Put a card on top of the face-up cards: drag it onto one (or tap it, then tap the face-up card).', 'Put {n} cards on top of the face-up cards: drag each one onto one (or tap it, then tap the face-up card).')} ${S.marketDiscard === 'reveal' ? t('It covers that card until someone takes it.') : t('Whoever takes it takes the cards under it too.')}`;
}

// The deck may run out before your next turn: say so, so this turn counts.
function lastTurnWarning(risk) {
  const detail = setsCfg(game).endWhenEmpty === 'now'
    ? tn(risk.left, 'Only {n} card left in the deck, and the game ends as soon as it runs out.', 'Only {n} cards left in the deck, and the game ends as soon as it runs out.')
    : tn(risk.left, 'Only {n} card left in the deck, and when it runs out, the game ends at the end of this round.', 'Only {n} cards left in the deck, and when it runs out, the game ends at the end of this round.');
  return risk.level === 'likely'
    ? lastTurnNote('likely', '🌖', t('Probably your last turn'), detail)
    : lastTurnNote('possible', '🌗', t('This could be your last turn'), detail);
}

// The end-of-game notes: a moon, a heading and a line of detail.
function lastTurnNote(level, moon, title, detail) {
  return h('div', { class: `pv-alert pv-last ${level}`, role: 'status' },
    h('span', { class: 'pv-last-moon', 'aria-hidden': 'true' }, moon),
    h('span', { class: 'pv-last-text' }, h('b', {}, title), h('span', {}, detail)));
}

// What to do with too many cards, in a few words (in the turn lozenge).
function discardNote() {
  if (sel) return t('Put it on top of a face-up card');
  const extra = (st.zones[`${HUMAN}.hand`]?.cards.length || 0) - (Number(legalMoves(game, st, HUMAN).handLimit) || 0);
  return tn(extra, 'Too many cards: put {n} on top of a face-up card', 'Too many cards: put {n} on top of the face-up cards');
}

// Below the hand: whose turn it is; on your turn, the actions left, what you
// can do ("Available actions?") and ending the turn early.
function turnBar(lm, tip) {
  const playing = st.status === 'playing' && !st.pending;
  const a = playing ? activePlayer(st) : null;
  const mine = myTurn() && lm?.options;
  const step = mine ? (lm.retiring ? t('Move a set') : lm.discarding ? t('Discard') : t('Action {n}/{of}', { n: lm.actionsPerTurn - lm.actionsLeft, of: lm.actionsPerTurn })) : '';
  const last = playing && lastTurnFor(game, st);
  // Too many cards: the lozenge says what to do, and the arrows from your hand to the face-up cards run through it.
  const cover = mine && coverDiscard(lm);
  const ward = playing && st.hand?.ward ? lmSummary(legalMoves(game, st, HUMAN)) : '';
  const whose = cover ? `✋ ${discardNote()}` : !playing ? (st.status === 'playing' ? '' : t('Game over')) : ward ? `⏳ ${ward}`
    : a.id === HUMAN ? `${last ? t('Your last turn') : t(theme.yourTurn)}${step ? ` · ${step}` : ''}` : `${last ? t("{who}'s last turn", { who: a.name }) : t("{who}'s turn", { who: a.name })}${thinking === a.id ? ` · ${t('thinking…')}` : ''}`;
  const help = mine && !lm.discarding && !lm.retiring ? tip : '';
  // On your turn the lozenge ends in a "?" that opens what you can do.
  return h('div', { class: `pv-turnbar ${mine ? 'mine' : ''}` },
    whose ? h('span', { class: `pv-whose ${mine ? 'me' : ''} ${cover ? 'stop' : ''} ${last ? 'last' : ''} ${help ? 'pv-help-wrap has-help' : ''}`, role: cover ? 'status' : null }, whose,
      help ? h('button', {
        class: `pv-whose-help ${helpOpen ? 'open' : ''}`, title: t('What can I do?'), 'aria-label': t('Available actions'), 'aria-expanded': String(helpOpen),
        onclick: () => { helpOpen = !helpOpen; render(); },
      }, '?') : null,
      help && helpOpen && !isSets(game) ? h('div', { class: 'pv-help-pop', role: 'tooltip' }, help) : null) : null,
    // (Kept in its place, just unavailable, while a card is picked up: nothing shifts.)
    mine && !lm.discarding && !lm.retiring
      ? h('button', { class: `btn small ${lm.actionsLeft ? '' : 'primary'} ${lm.placing || sel || selMarket ? 'pv-unavailable' : ''}`, disabled: !!(lm.placing || sel || selMarket), onclick: () => { helpOpen = false; act({ type: 'endTurn' }); } }, lm.actionsLeft ? t('End turn early') : t('End turn')) : null);
}

function sortHand(cards) {
  if (!isAutomated(game)) return cards;
  if (isSets(game)) {
    const order = game.cards.map((c) => c.id);
    return cards.slice().sort((a, b) => order.indexOf(st.cards[a].defId) - order.indexOf(st.cards[b].defId));
  }
  const A = automation(game);
  const shed = isShedding(game);
  const g = shed ? A.shedding.colourStat : A.tricks.suitStat;
  const v = shed ? A.shedding.valueStat : A.tricks.rankStat;
  const order = shed ? shedColours(game) : SUITS.map((x) => x.name);
  const key = (u) => {
    const s = cardDef(game, st, u)?.stats || {};
    const i = order.indexOf(String(s[g]));
    const n = Number(s[v]);
    return [i < 0 ? 99 : i, shed ? (Number.isFinite(n) ? n : 50) : -(n || 0)];
  };
  return cards.slice().sort((a, b) => key(a)[0] - key(b)[0] || key(a)[1] - key(b)[1]);
}

function feedButton() {
  const unread = feedOpen ? 0 : feedTotal - feedSeen;
  return h('button', {
    class: `btn small pv-feed-btn ${feedOpen ? 'primary' : ''}`, onclick: toggleFeed, 'aria-expanded': String(feedOpen),
    title: feedOpen ? t('Hide the {feed}', { feed: t(theme.feedTitle).toLocaleLowerCase(locale()) }) : t('Show the {feed}: what everyone has done', { feed: t(theme.feedTitle).toLocaleLowerCase(locale()) }),
  }, `📖 ${t(theme.feedShort)}`, unread > 0 ? h('span', { class: 'pv-unread', title: t('{n} new', { n: unread }) }, unread > 9 ? '9+' : String(unread)) : null);
}

function toggleFeed() {
  feedOpen = !feedOpen;
  try { localStorage.setItem(FEED_KEY, feedOpen ? '1' : '0'); } catch { /* ignore */ }
  render();
}

function feedPanel() {
  return h('aside', { class: 'pv-feed', 'aria-label': t(theme.feedTitle) },
    h('div', { class: 'pv-feed-head' }, h('h3', {}, t(theme.feedTitle)), h('button', { class: 'icon-btn', onclick: toggleFeed, title: t('Close') }, '✕')),
    h('ol', {}, feed.slice(0, 30).map((f) => h('li', { class: `pv-f-${f.kind}` }, f.text))));
}

// ================================================================ cheat sheet (set collection)
function toggleCheat() {
  cheatOpen = !cheatOpen;
  if (cheatOpen) tele('cheatOpened');
  render();
}

// Points for a trick written with named cards: a number or a range (e.g. a
// slot with alternatives). Tricks with "any" cards score the cards' values.
function trickPoints(C, cb, project = game) {
  if (cb.scoreless) return [0, 0]; // still a set (its cards are safe), but it scores nothing
  // A fixed number of points (e.g. a bonus) needs no cards worked out.
  if (/^\s*-?\d+(\.\d+)?\s*$/.test(cb.points || '')) return [Number(cb.points), Number(cb.points)];
  if (cb.slots.some((s) => !s.ids)) return null;
  const inDeck = Object.fromEntries(project.cards.map((c) => [c.id, Number(c.count) || 0]));
  // Every way to fill the slots, as card types (combinations, so few enough to try).
  const choose = (ids, k, distinct, from = 0) => {
    if (!k) return [[]];
    const out = [];
    for (let i = from; i < ids.length && out.length < 400; i++) for (const rest of choose(ids, k - 1, distinct, distinct ? i + 1 : i)) out.push([ids[i], ...rest]);
    return out;
  };
  let fills = [[]];
  let open = false; // "1 or more": the points have no top
  for (const s of cb.slots) {
    const next = [];
    const lo = s.min ?? s.count;
    const hi = Math.min(s.max ?? s.count, lo + 5);
    if ((s.max ?? s.count) > hi) open = true;
    for (let k = lo; k <= hi; k++) for (const pre of fills) for (const pick of choose([...s.ids], k, s.distinct)) next.push([...pre, ...pick]);
    fills = next.filter((f) => f.length).slice(0, 400);
  }
  // Only sets the deck can actually make (no more copies of a card than it has).
  const possible = (ids) => ids.every((id) => ids.filter((x) => x === id).length <= (inDeck[id] ?? 99));
  const pts = fills.filter(possible).map((ids) => C.pointsOf(cb, ids)).filter((n) => n > 0);
  return pts.length ? [Math.min(...pts), Math.max(...pts), open] : null;
}

// How many cards a slot takes when it is a range: "1+" or "2-3".
const slotRange = (s) => ((s.min ?? s.count) === (s.max ?? s.count) ? null : s.max >= 20 ? `${s.min}+` : `${s.min}-${s.max}`);

// A zone's theme icon and name: "☀️ Day sets".
const zoneLabel = (project, id) => {
  const def = zoneDef(project, id);
  if (!def) return '';
  const icon = themeOf(project).symbols?.[id];
  return icon ? `${icon} ${def.name}` : def.name;
};

// "☀️ Day sets score double (×2)." for each zone with a multiplier.
function multiplierNotes(project) {
  const S = setsCfg(project);
  return (S.zones || []).filter((z) => zoneDef(project, z.zone) && (Number(z.multiplier) || 1) !== 1).map((z) => {
    const m = Number(z.multiplier);
    const zone = zoneLabel(project, z.zone);
    return h('span', {}, ...bold(m === 2 ? t('*{zone} score double* (×2).', { zone }) : m === 3 ? t('*{zone} score triple* (×3).', { zone }) : t('*{zone} score ×{n}*.', { zone, n: m })));
  });
}

// The sets of a set-collection game as small cards: the card values first
// (a wild card marked *), then every set from the lowest score to the highest.
// C is the compiled rules to show (a player's, with their spirit, or the game's).
function setsGuide(project, C) {
  const S = setsCfg(project);
  const byId = Object.fromEntries(project.cards.map((c) => [c.id, c]));
  const chip = (id) => defChip(byId[id]);
  // Cards left out of this deck (until earned: progress.js), and the sets that need them.
  const out = new Set(project.leftOut || []);
  const cards = project.cards.filter((c) => !out.has(c.id));
  const possible = (cb) => cb.slots.every((s) => !s.ids || [...s.ids].some((id) => !out.has(id)));
  const slotView = (s) => {
    const ids = s.ids ? [...s.ids].filter((id) => !out.has(id)) : null;
    if (!ids) return h('span', { class: 'pv-cs-slot' }, Array.from({ length: Math.min(s.count, 3) }, () => h('span', { class: 'pv-chipcard any' }, '?')), h('span', { class: 'pv-cs-x' }, s.distinct ? t('{n} different', { n: s.count }) : s.count === 1 ? t('any card') : t('any {n}', { n: s.count })));
    const one = ids.length === 1 ? chip(ids[0]) : h('span', { class: 'pv-cs-alt' }, ids.map((id, i) => [i ? h('span', { class: 'pv-cs-or' }, t('or')) : null, chip(id)]));
    const many = slotRange(s);
    if (many) return h('span', { class: 'pv-cs-slot' }, one, h('span', { class: 'pv-cs-x' }, `×${many}`));
    return h('span', { class: 'pv-cs-slot' }, one, s.count > 1 ? h('span', { class: 'pv-cs-x' }, s.distinct ? t('{n} different', { n: s.count }) : `×${s.count}`) : null);
  };
  const range = (r) => (r[2] ? `${r[0]}+` : r[0] === r[1] ? `${r[0]}` : `${r[0]}-${r[1]}`);
  const rows = C.combos.filter(possible).map((cb) => ({ cb, r: trickPoints(C, cb, project) }))
    .sort((a, b) => (a.r ? a.r[0] : 1e9) - (b.r ? b.r[0] : 1e9) || (a.r ? a.r[1] : 0) - (b.r ? b.r[1] : 0));
  const wild = cards.filter((c) => C.wild.has(c.id));
  return h('div', { class: 'pv-sets-guide' },
    h('div', { class: 'pv-cs-values' }, h('span', { class: 'pv-cs-label' }, S.cardsScore ? t('Card values (every card scores)') : t('Card values')),
      cards.map((c) => h('span', { class: 'pv-cs-value' }, chip(c.id), h('b', {}, C.wild.has(c.id) ? '*' : String(C.values[c.id] ?? 0))))),
    wild.map((c) => {
      // The sets this wild card can be part of.
      const sets = rows.map((x) => x.cb).filter((cb) => cb.slots.some((sl) => !sl.ids || sl.ids.has(c.id))).map((cb) => cb.label);
      return h('p', { class: 'pv-cs-wild' }, h('b', {}, `* ${c.name}:`),
        ` ${t('wild - worth as much as the best other card in its set.')}`,
        sets.length ? ` ${t('It can go in {sets}.', { sets: list(sets, 'disjunction') })}` : '');
    }),
    h('table', { class: 'pv-cheat-table' },
      h('thead', {}, h('tr', {}, h('th', {}, t('Set')), h('th', {}, t('Cards')), h('th', { class: 'num' }, S.cardsScore ? t('Bonus') : t('Points')))),
      h('tbody', {}, rows.map(({ cb, r }) => h('tr', {},
        h('td', { class: 'pv-cs-name' }, cb.label),
        h('td', {}, h('span', { class: 'pv-cs-cards' }, cb.slots.map((s, i) => [i ? h('span', { class: 'pv-cs-plus' }, '+') : null, slotView(s)]))),
        h('td', { class: 'num' }, r ? `${S.cardsScore ? '+' : ''}${range(r)}` : t('sum')))))));
}

// A spirit's power, in a box of its own.
function powerBox(project, pw, title) {
  const card = spiritDef(project, pw);
  return h('div', { class: 'pv-power-box', style: { '--spirit': card?.color || '#c9a227' } },
    card ? defChip(card) : null,
    h('div', {}, h('b', {}, title), h('p', {}, pw.text)));
}

function cheatSheet() {
  const S = setsCfg(game);
  const C = setsCompiled(game, st, HUMAN); // your sets: with your power, if you have one
  const pw = st && playerPower(game, st, HUMAN);
  const stackable = (Array.isArray(S.stackZones) ? S.stackZones : S.giveZone ? [S.giveZone] : []).map((z) => zoneDef(game, z)?.name).filter(Boolean);
  return h('aside', { class: 'pv-cheat', role: 'dialog', 'aria-label': t('Sets & scores') },
    h('div', { class: 'pv-cheat-head' }, h('b', {}, `📜 ${t('Sets & scores')}`), h('button', { class: 'icon-btn', onclick: toggleCheat, title: t('Close') }, '✕')),
    pw ? powerBox(game, pw, t('You are the {spirit}', { spirit: pw.name })) : null,
    setsGuide(game, C),
    h('ul', { class: 'pv-cs-notes' },
      multiplierNotes(game).map((n) => h('li', { class: 'pv-cs-mult' }, n)),
      h('li', {}, S.cardsScore ? t('Every card scores its value, in a set or not; a set adds its bonus on top. Each card counts in one set.') : t('Only cards in a set score; each card counts in one set.')),
      stackable.length && S.arrange !== 'auto' ? h('li', {}, t('Stack a finished set in your {zones} (free) so nobody can take it.', { zones: list(stackable, 'disjunction') })) : null));
}

// ================================================================ drag and drop
// Hand cards and the four face-up cards can be dragged to where they go (a tap
// still works: pick the card up, then tap a zone). Pointer events, so a finger
// works as well as a mouse.
let drag = null; // { u, from, el, targets: [{ el, option }], sx, sy, moved, over, ghost, tip }
let renderWaiting = false;
let noClickUntil = 0; // the click that ends a drag is not a tap

// Where card u (from 'hand' or 'market') can go now: one option per place.
function dragOptions(u, from) {
  const lm = myTurn() ? legalMoves(game, st, HUMAN) : null;
  if (!lm?.options || lm.retiring) return [];
  if (lm.discarding) {
    if (from !== 'hand') return [];
    return lm.options.filter((o) => o.kind === 'discard' && o.card === u && o.onto).map((o) => ({ place: `card:${o.onto}`, option: o }));
  }
  const opts = from === 'market'
    ? lm.options.filter((o) => o.kind === 'take' && o.with === u && !o.under).map(takeLater)
    : from === 'place' ? lm.options.filter((o) => o.kind === 'place' && o.card === u)
    : from === 'day' ? lm.options.filter((o) => o.card === u && o.kind === 'give')
      : lm.options.filter((o) => o.card === u && ['play', 'give', 'swap', 'raid'].includes(o.kind));
  const byPlace = new Map();
  for (const o of opts) {
    const place = o.kind === 'swap' ? `card:${o.with}` : `zone:${o.to}`;
    const had = byPlace.get(place);
    // Stacking keeps a finished set safe; a raid takes the set worth most.
    if (!had || (o.stack && !had.stack) || (o.kind === 'raid' && had.kind === 'raid' && o.gain > had.gain)) byPlace.set(place, o);
  }
  return [...byPlace.entries()].map(([place, option]) => ({ place, option }));
}

// The last action of a turn into your Day sets, when it leaves cards on their
// own (where other players can take them): if another way of grouping the Day
// sets with the same card leaves no card alone, the sets are simply grouped
// that way. Only when some card has to be left alone however they are grouped,
// and another grouping leaves fewer (or cheaper) cards alone or scores more,
// ask: keep the sets as dropped, or take the other grouping. Either way the
// move is made and play goes on. -> true when it grouped them or asked.
let loneAsked = false;
// A card put into your own sets that would make a set your spirit forbids
// (the Panic Spirit: no Vision or Lovers) gets a reminder; the move still goes
// ahead and the card stays on its own.
function offSetWarning(action) {
  const x = action?.type === 'take' ? action.with : action?.card;
  // (Not for a face-down card: the warning would give it away.)
  if (!isSets(game) || !st?.powers || !x || !st.cards[x] || !isVisibleTo(game, st, x, HUMAN) || !['move', 'arrange', 'take'].includes(action.type)) return;
  const pw = playerPower(game, st, HUMAN);
  const off = Object.entries(pw?.combos || {}).filter(([, c]) => c?.off).map(([id]) => id);
  if (!off.length) return;
  const to = action.type === 'arrange' ? action.zone : action.to;
  const zid = st.zones[to] ? to : `${HUMAN}.${to}`;
  if (!st.zones[zid] || st.zones[zid].owner !== HUMAN || zid === `${HUMAN}.hand`) return;
  const base = setsCompiled(game); // the sets without any spirit
  const C = { ...base, combos: base.combos.filter((c) => off.includes(c.id)), cache: new Map() };
  const defOf = (u) => st.cards[u].defId;
  const pool = st.zones[zid].cards.filter((u) => u !== x).map(defOf);
  const made = tricksUsing(C, pool, [defOf(x)], 1)[0];
  if (made) toast(t('{spirit}: you can\'t make {set} sets, so your {card} doesn\'t make one here.', { spirit: pw.name, set: made.label, card: cname(x) }), 'warn', 5000);
}

function askAboutLone(action) {
  if (loneAsked || !isSets(game) || !st?.hand || action?.type !== 'move' || !myTurn()) return false;
  const S = setsCfg(game);
  const zid = `${HUMAN}.${S.giveZone}`;
  if (![zid, S.giveZone].includes(action.to) || st.cards[action.card]?.zone !== `${HUMAN}.hand`) return false;
  if (!['manual', 'auto'].includes(S.arrange) || !canStack(game, st, zid)) return false;
  const lm = legalMoves(game, st, HUMAN);
  if (!lm?.options || lm.discarding || lm.retiring || lm.placing || lm.actionsLeft !== 1) return false;
  const x = action.card;
  const C = setsCompiled(game, st, zid);
  const value = (u, s) => C.worth(s.cards[u].defId);
  const outcome = (a) => {
    const s = clone(st);
    try { apply(game, s, { ...a, actor: HUMAN }); } catch { return null; }
    const r = zoneTricks(game, s, zid);
    return { a, lone: r.lone, worth: r.lone.reduce((n, u) => n + value(u, s), 0), points: r.total, sets: r.stacks };
  };
  const mine = outcome(action);
  if (!mine?.lone.length) return false;
  // The same card into the Day sets, grouped every other way the game offers.
  const now = zoneTricks(game, st, zid).stacks.map((t) => t.cards.slice());
  const cands = [{ type: 'move', card: x, to: zid },
    ...(now.length ? [{ type: 'move', card: x, to: zid, groups: now }] : []), // your sets as they are
    ...lm.options.filter((o) => o.kind === 'play' && o.card === x && o.to === zid).map((o) => o.action),
    ...st.zones[zid].cards.map((y) => dropGroups(game, st, zid, x, y)).filter(Boolean).map((d) => ({ type: 'move', card: x, to: zid, groups: d.groups })),
    ...setTargets(x, 'hand').map((t) => t.option?.action).filter((a) => a?.type === 'move')];
  // Safer: fewer cards left out (or less valuable ones). Richer: more points,
  // by more than the worth of the extra cards it leaves out - e.g. a Power
  // Spirit's Dinners score nothing, so a Feast that leaves the Werewolves out
  // is worth offering.
  const safer = (a, b) => a.lone.length < b.lone.length || (a.lone.length === b.lone.length && a.worth < b.worth);
  const richer = (a, b) => a.points > b.points && a.points - b.points > a.worth - b.worth;
  // Two groupings that would read the same (the same sets of the same kinds of
  // card, the same kinds left out) count as one, whichever copies they use.
  const sig = (o) => `${o.sets.map((t) => `${t.label}:${t.cards.map(cname).sort().join('+')}`).sort().join('|')}/${o.lone.map(cname).sort().join('+')}`;
  const seen = new Set([sig(mine)]);
  const outs = [];
  for (const a of cands) {
    const o = outcome(a);
    if (!o || seen.has(sig(o))) continue;
    seen.add(sig(o));
    outs.push(o);
  }
  const go = (o) => { loneAsked = true; try { act(o.a); } finally { loneAsked = false; } };
  // Every card can be in a set: group them that way (the most points of those), no question.
  const fix = outs.filter((o) => !o.lone.length).sort((p, q) => q.points - p.points)[0];
  if (fix) {
    tele('loneFix', { card: cname(x), lone: mine.lone.map(cname), points: [mine.points, fix.points] });
    toast(t('Your {zone} were regrouped so that no card is left on its own: {sets}.', { zone: zoneWord(zid), sets: fix.sets.map((x) => x.label).join(', ') }), 'info', 4500);
    go(fix);
    return true;
  }
  // Behind walls (the Shield Spirit) no one can take lone cards: no question.
  if (playerPower(game, st, HUMAN)?.walls) return false;
  const safe = outs.filter((o) => safer(o, mine)).sort((p, q) => p.lone.length - q.lone.length || p.worth - q.worth || q.points - p.points);
  const rich = outs.filter((o) => richer(o, mine)).sort((p, q) => q.points - p.points || p.lone.length - q.lone.length);
  // The safest grouping, and the best-scoring one only when it scores more
  // than that (otherwise the safest is better on both counts).
  const alts = [safe[0], rich[0] && (!safe[0] || rich[0].points > safe[0].points) ? rich[0] : null].filter(Boolean);
  if (!alts.length) return false;
  const title = (o) => (safer(o, mine) && o.points >= mine.points ? t('Better option') : safer(o, mine) ? t('Fewer cards left out') : t('More points'));
  const plural = (n) => (locale() !== 'en' ? n : /f$/.test(n) ? `${n.slice(0, -1)}ves` : `${n}s`);
  const names = (us) => {
    const count = new Map();
    for (const u of us) count.set(cname(u), (count.get(cname(u)) || 0) + 1);
    return list([...count].map(([n, k]) => (k > 1 ? tn(k, '{n} {card}', '{n} {cards}', { card: n, cards: plural(n) }) : t('the {card}', { card: n }))));
  };
  const setsText = (o) => o.sets.map((x) => `${x.label} (${x.cards.map(cname).join(', ')})`).join(' · ') || t('no sets');
  const loneText = (o) => (o.lone.length ? tn(o.lone.length, 'leaves {cards} on its own', 'leaves {cards} on their own', { cards: names(o.lone) }) : t('every card is in a set'));
  tele('loneAsk', { card: cname(x), lone: mine.lone.map(cname), better: alts[0].lone.map(cname), points: [mine.points, ...alts.map((o) => o.points)] });
  const dlg = modal(t('Leave {cards} outside a set?', { cards: names(mine.lone) }), h('div', { class: 'pv-lone-ask' },
    h('p', {}, tn(mine.lone.length, 'This is your last action, so your turn ends with {cards} on its own in your {zone}, where another player can take it.', 'This is your last action, so your turn ends with {cards} on their own in your {zone}, where another player can take them.', { cards: names(mine.lone), zone: zoneWord(zid) })),
    h('div', { class: 'pv-lone-opt mine' }, h('b', {}, t('As you dropped it')), h('span', {}, setsText(mine)), h('small', {}, `${loneText(mine)} · ${tn(mine.points, '{n} pt', '{n} pts')}`)),
    alts.slice(0, 2).map((o, i) => h('div', { class: 'pv-lone-opt' },
      h('b', {}, title(o)), h('span', {}, setsText(o)), h('small', {}, `${loneText(o)} · ${tn(o.points, '{n} pt', '{n} pts')}`),
      h('button', { class: `btn ${i ? '' : 'primary'}`, onclick: () => { dlg.close(); tele('loneAnswer', { choice: `better${i + 1}` }); go(o); } }, t('Use these sets'))))),
  [{ label: t('Keep my sets'), onClick: () => { tele('loneAnswer', { choice: 'mine' }); go(mine); } }]);
  return true;
}

// "Stack them yourself": dropping card x (from the hand, or already in your Day
// sets) onto one of your stacked sets swaps it in for the card it can replace -
// or, when it could replace several, the set spreads out and you drop it on
// the one you want. Onto a lone card: the two make a set. Out of a set onto
// empty space: it is left alone. -> [{ el, option: { label, action }, split }]
function setTargets(x, from) {
  const S = setsCfg(game);
  const zid = `${HUMAN}.${S.giveZone}`;
  if (!myTurn() || !['manual', 'auto'].includes(S.arrange) || !st.zones[zid] || !canStack(game, st, zid)) return [];
  const manual = S.arrange === 'manual';
  const lm = legalMoves(game, st, HUMAN);
  if (!lm?.options || lm.retiring || lm.discarding) return [];
  const fromHand = from === 'hand';
  if (fromHand && !lm.options.some((o) => o.kind === 'play' && o.card === x && o.to === zid)) return [];
  if (!fromHand && from !== 'day') return [];
  const zoneEl = app.querySelector(`.pv-my-zone[data-zone="${zid}"]`);
  if (!zoneEl) return [];
  const C = setsCompiled(game, st, zid);
  const r = zoneTricks(game, st, zid);
  const stacks = r.stacks.map((t) => t.cards.slice());
  const defOf = (u) => st.cards[u].defId;
  const valid = (cards) => matchGroup(C, cards.map(defOf));
  const src = stacks.findIndex((g) => g.includes(x));
  // When sets group themselves, only the sets you arrange (and ones arranged
  // before) are kept as they are; the rest go on grouping automatically.
  const action = (groups, changed) => {
    const g = groups.filter((grp, i) => grp && (manual || i >= stacks.length || r.stacks[i]?.pinned || changed.includes(i)));
    return fromHand ? { type: 'move', card: x, to: zid, groups: g } : { type: 'arrange', zone: zid, groups: g };
  };
  // Take x out of its own set; the card it replaces goes there instead if that still makes a set.
  const fromSource = (groups, y) => {
    if (src < 0) return '';
    const rest = stacks[src].filter((u) => u !== x);
    const swapped = y ? valid([...rest, y]) : null;
    if (swapped) { groups[src] = [...rest, y]; return ` ${t('({card} goes into its {set})', { card: cname(y), set: swapped.label })}`; }
    const kept = rest.length ? valid(rest) : null;
    groups[src] = kept ? rest : null;
    return kept ? '' : ` ${t('(its {set} breaks up)', { set: r.stacks[src].label })}`;
  };
  const out = [];
  stacks.forEach((G, gi) => {
    if (gi === src) return;
    const groupEl = zoneEl.querySelector(`[data-group="${gi}"]`);
    if (!groupEl) return;
    const opts = [];
    const seen = new Set();
    const add = valid([...G, x]);
    if (add) opts.push({ y: null, newG: [...G, x], m: add });
    for (const y of G) {
      if (seen.has(defOf(y))) continue; // replacing either of two Villagers is the same
      const newG = [...G.filter((u) => u !== y), x];
      const m = valid(newG);
      if (m) { seen.add(defOf(y)); opts.push({ y, newG, m }); }
    }
    const option = (o) => {
      const groups = stacks.map((g) => g.slice());
      groups[gi] = o.newG;
      const note = fromSource(groups, o.y);
      return {
        label: o.y ? `${fromHand ? t('Play {card} in for the {out}: {set}', { card: cname(x), out: cname(o.y), set: o.m.label }) : t('Move {card} in for the {out}: {set}', { card: cname(x), out: cname(o.y), set: o.m.label })}${note || t('; the {card} is left alone', { card: cname(o.y) })}`
          : `${fromHand ? t('Play {card} into the set: {set}', { card: cname(x), set: o.m.label }) : t('Move {card} into the set: {set}', { card: cname(x), set: o.m.label })}${note}`,
        action: action(groups, [gi, src]),
      };
    };
    if (!opts.length) return;
    // The set spreads out while the card is over it: drop it on the card to swap out
    // (every card of that kind is a target, so you choose which one is left alone).
    const swaps = opts.filter((o) => o.y);
    const addOpt = opts.find((o) => !o.y);
    out.push({ el: groupEl, split: true, option: addOpt ? option(addOpt) : swaps.length === 1 ? option(swaps[0]) : { label: t('{card} could replace {cards}: drop it on the one to swap out', { card: cname(x), cards: list(swaps.map((o) => t('the {card}', { card: cname(o.y) })), 'disjunction') }), action: null } });
    for (const o of swaps) {
      for (const y of G.filter((u) => defOf(u) === defOf(o.y))) {
        const el = groupEl.querySelector(`[data-card="${y}"]`);
        if (el) out.push({ el, option: option({ ...o, y, newG: [...G.filter((u) => u !== y), x] }) });
      }
    }
  });
  // Onto a lone card: the two make a set.
  for (const y of r.lone) {
    if (y === x) continue;
    const m = valid([x, y]);
    const el = zoneEl.querySelector(`[data-card="${y}"]`);
    if (!m || !el) continue;
    const groups = stacks.map((g) => g.slice());
    const note = fromSource(groups, null);
    groups.push([x, y]);
    out.push({ el, option: { label: `${fromHand ? t('Play {card} with the {other}: {set}', { card: cname(x), other: cname(y), set: m.label }) : t('Move {card} with the {other}: {set}', { card: cname(x), other: cname(y), set: m.label })}${note}`, action: action(groups, [src]) } });
  }
  // Onto any other card: a set with the two of them, taking the other cards it
  // needs from the zone (engine dropGroups: the set that leaves the fewest lone
  // cards, then the most points; sets that lose a card break up and their cards
  // are grouped again). E.g. an Alpha Wolf onto a Werewolf in a Dinner makes a
  // Wolfpack from the three Dinners' Werewolves.
  const taken = new Set(out.map((t) => t.el));
  const loneNow = r.lone.filter((u) => u !== x).length;
  const build = (y) => {
    const d = dropGroups(game, st, zid, x, y);
    if (!d) return null;
    const n = d.broken.length;
    const more = d.o.lone - loneNow;
    const notes = [
      n ? (n === 1 ? t('breaks up the {set}', { set: d.broken[0] }) : t('breaks up {n} sets: {sets}', { n, sets: d.broken.join(', ') })) : '',
      more > 0 ? tn(more, 'leaves a card on its own', 'leaves {n} cards on their own') : '',
    ].filter(Boolean);
    const making = { card: cname(x), set: d.m.label, cards: d.set.map(cname).join(' + ') };
    return {
      label: `${fromHand ? t('Play {card} to make {set}: {cards}', making) : t('Move {card} to make {set}: {cards}', making)}${notes.length ? ` (${notes.join('; ')})` : ''}`,
      action: fromHand ? { type: 'move', card: x, to: zid, groups: d.groups } : { type: 'arrange', zone: zid, groups: d.groups },
      lone: d.o.lone,
      points: d.o.points,
    };
  };
  // Of two drops, the one that leaves fewer cards alone, then more points.
  const better = (a, b) => !b || a.lone < b.lone || (a.lone === b.lone && a.points > b.points);
  // Each card, and each set as a whole (the best set with any of its cards, for
  // a drop between or on cards that cannot make one).
  const bestIn = new Map();
  for (const y of st.zones[zid].cards) {
    if (y === x) continue;
    const el = zoneEl.querySelector(`[data-card="${y}"]`);
    const gi = stacks.findIndex((g) => g.includes(y));
    const groupEl = gi >= 0 && gi !== src ? zoneEl.querySelector(`[data-group="${gi}"]`) : null;
    if (!el || taken.has(el) || (groupEl && taken.has(groupEl))) continue;
    const option = build(y);
    if (!option) continue;
    out.push({ el, option });
    if (groupEl && better(option, bestIn.get(groupEl))) bestIn.set(groupEl, option);
  }
  for (const [el, option] of bestIn) out.push({ el, option });
  // Out of its set, onto empty space in the zone: left alone.
  if (!fromHand && src >= 0) {
    const groups = stacks.map((g) => g.slice());
    const note = fromSource(groups, null);
    out.push({ el: zoneEl, option: { label: `${t('Take {card} out of the {set}: it is left alone', { card: cname(x), set: r.stacks[src].label })}${note}`, action: action(groups, [src]) } });
  }
  return out;
}

// The drop area in your Day sets: the same move as dropping onto the zone,
// with no set aimed at, so the sets sort themselves.
function dayDropTargets(u, from) {
  if (!isSets(game) || !['hand', 'market'].includes(from)) return [];
  const zid = `${HUMAN}.${setsCfg(game).giveZone}`;
  const el = app.querySelector(`.pv-day-drop[data-day-drop="${zid}"]`);
  const to = el && dragOptions(u, from).find((x) => x.place === `zone:${zid}`);
  return to ? [{ el, option: { ...to.option, label: `${optLabel(to.option)}: ${t('your sets sort themselves')}`, msg: null } }] : [];
}

function placeName(o) {
  if (o.kind === 'swap') return t('a card from the {market} to swap', { market: st.zones[setsCfg(game).marketZone]?.name || t('face-up cards') });
  if (o.kind === 'discard') return t('one of the face-up cards');
  const z = st.zones[o.to];
  if (!z) return '';
  const name = z.defId === 'hand' ? t('hand') : zoneDef(game, z.defId)?.name || z.name;
  return z.owner === HUMAN ? t('your {zone}', { zone: name }) : t("{who}'s {zone}", { who: player(st, z.owner).name, zone: name });
}

function dragHint(u, from) {
  if (from === 'day') {
    const manual = setsCfg(game).arrange === 'manual';
    const give = dragOptions(u, 'day').length;
    return [manual ? t('Drag onto one of your sets to swap it in, onto a lone card to pair them, or out of its set onto empty space') : t('Drag onto another of your cards to make the best set with it (other sets are regrouped)'),
      give ? t("or into another player's {zone}: a set it completes there is yours, otherwise it stays with them", { zone: zoneDef(game, setsCfg(game).giveZone)?.name || t('zone') }) : ''].filter(Boolean).join(', ');
  }
  const opts = dragOptions(u, from).map((x) => x.option);
  if (!opts.length) return '';
  const mine = [...new Set(opts.filter((o) => o.kind !== 'give').map(placeName))];
  const theirs = opts.filter((o) => o.kind === 'give');
  const places = list(mine, 'disjunction');
  const them = theirs.length === 1 ? placeName(theirs[0]) : t('a glowing opponent');
  if (!theirs.length) return t('Drag to {places}', { places });
  return places ? t('Drag to {places}, or onto {them} to complete their set and take it', { places, them }) : t('Drag onto {them} to complete their set and take it', { them });
}

// A card taken into the hand would put it over the hand limit.
function overLimit(o) {
  const limit = Number(setsCfg(game).handLimit) || 0;
  return !!limit && ['take', 'place'].includes(o?.kind) && st.zones[o.to]?.defId === 'hand' && (st.zones[o.to].cards.length + 1) > limit;
}
const limitNote = () => ` - ${tn(st.zones[`${HUMAN}.hand`].cards.length + 1, 'your hand would have {n} card: at the end of your turn you must discard down to {limit}', 'your hand would have {n} cards: at the end of your turn you must discard down to {limit}', { limit: setsCfg(game).handLimit })}`;

// Which card picture an element was given (its art file, else its label).
const shownCard = (el) => ((el?.querySelector('img.pv-art-img')?.getAttribute('src') || el?.style.backgroundImage || '').match(/([\w-]+)\.\w+"?\)?$/) || [])[1] || el?.getAttribute('aria-label')?.split(' (')[0] || '?';

function startPress(e, u, from, el) {
  if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
  // A record of what was pressed and what it looked like (to chase "wrong picture" reports).
  tele('press', { card: cname(u), from, shows: shownCard(el), pointer: e.pointerType });
  const targets = dragOptions(u, from).map(({ place, option }) => {
    const [kind, id] = place.split(/:(.*)/);
    return { el: app.querySelector(kind === 'card' ? `.pv-role-market [data-card="${id}"]` : `[data-zone="${id}"]`), option };
  }).concat(dayDropTargets(u, from), setTargets(u, from)).filter((t) => t.el);
  // A Day card that can go nowhere still lifts on your turn, so that dropping
  // it onto your cards can say why it makes no set there (see noSetHint).
  if (!targets.length && !(from === 'day' && isSets(game) && myTurn())) return;
  drag = { u, from, el, targets, sx: e.clientX, sy: e.clientY, moved: false, over: null, ghost: null, tip: null };
  // Held for a moment (or moved), arrows show where it can go (not on a quick tap).
  if (from !== 'day') drag.arrowTimer = setTimeout(dragArrows, 160);
  window.addEventListener('pointermove', dragMove, { passive: false });
  window.addEventListener('pointerup', dragEnd);
  window.addEventListener('pointercancel', dragCancel);
}

// Arrows from the pressed card to each place it can go (Day cards being
// rearranged among your sets say it in a tip instead: their targets are cards).
function dragArrows() {
  if (!drag || drag.arrows || drag.from === 'day') return;
  clearTimeout(drag.arrowTimer);
  const items = arrowItems(drag.targets);
  const via = coverDiscard(legalMoves(game, st, HUMAN)) && app.querySelector('.pv-turnbar .pv-whose.stop');
  drag.arrows = drawArrows(drag.el, items, via ? null : arrowNote(drag.u, drag.from, items), { tone: via ? 'stop' : '', via });
}

// (Its size is measured only when its text changes, and it moves by transform,
// so following a finger costs no layout: smoother on iPads and phones.)
function showDragTip(x, y, text) {
  if (!drag) return;
  if (!drag.tip) { drag.tip = h('div', { class: 'pv-drag-tip' }); document.body.append(drag.tip); }
  if (drag.tipText !== text) {
    drag.tipText = text;
    drag.tip.textContent = text;
    drag.tipSize = [drag.tip.offsetWidth, drag.tip.offsetHeight];
  }
  const [w, th] = drag.tipSize;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, x - w / 2));
  // While dragging, the card floats above the pointer and the tip sits below it.
  const top = Math.min(window.innerHeight - th - 8, y + 28);
  drag.tip.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
}

function hideDragTip() {
  drag?.tip?.remove();
  if (drag) { drag.tip = null; drag.tipText = null; }
}

function dragMove(e) {
  if (!drag) return;
  if (drag.moved) {
    // One update a frame, however many pointer events arrive.
    e.preventDefault();
    drag.at = [e.clientX, e.clientY];
    if (!drag.frame) drag.frame = requestAnimationFrame(dragFrame);
    return;
  }
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 8) return;
  drag.moved = true;
  clearPeek();
  dragArrows();
  const r = drag.el.getBoundingClientRect();
  drag.ghost = drag.el.cloneNode(true);
  drag.ghost.classList.add('pv-ghost');
  // A smaller copy that floats just above the pointer (or finger), so what is under it stays visible.
  const k = Math.min(1, 64 / r.width);
  Object.assign(drag.ghost.style, { width: `${r.width * k}px`, height: `${r.height * k}px`, '--cw': `${r.width * k}px` });
  drag.size = [r.width * k, r.height * k];
  document.body.append(drag.ghost);
  drag.el.classList.add('pv-drag-source');
  for (const t of drag.targets) t.el.classList.add('pv-drop');
  document.body.classList.add('pv-dragging');
  e.preventDefault();
  drag.at = [e.clientX, e.clientY];
  dragFrame();
}

function dragFrame() {
  if (!drag?.ghost) return;
  drag.frame = 0;
  const [x, y] = drag.at;
  const [gw, gh] = drag.size;
  drag.ghost.style.transform = `translate3d(${Math.round(x - gw / 2)}px, ${Math.round(y - gh - 14)}px, 0) rotate(-4deg) scale(1.06)`;
  const e = { clientX: x, clientY: y };
  const hit = document.elementFromPoint(e.clientX, e.clientY);
  // The innermost target under the pointer (a card in a set before the set, the set before the zone).
  const over = (hit && drag.targets.filter((t) => t.el === hit || t.el.contains(hit))
    .sort((a, b) => (b.el.contains(a.el) ? -1 : a.el.contains(b.el) ? 1 : 0))[0]) || null;
  // A set the card could go into in several ways spreads out while the card is over it.
  const group = hit?.closest?.('.pv-tg[data-group]');
  const splitting = group && drag.targets.some((t) => t.split && t.el === group) ? group : null;
  if (splitting !== drag.spread) { unspread(drag.spread); spreadSet(splitting); drag.spread = splitting; }
  if (over !== drag.over) {
    drag.over?.el.classList.remove('pv-drop-over', 'pv-limit');
    over?.el.classList.add('pv-drop-over');
    const full = overLimit(over?.option);
    over?.el.classList.toggle('pv-limit', full);
    drag.ghost.classList.toggle('pv-limit', full);
    for (const el of app.querySelectorAll('.pv-take-hl')) el.classList.remove('pv-take-hl');
    for (const u of over?.option.taking || []) over.el.querySelector(`[data-card="${u}"]`)?.classList.add('pv-take-hl');
    drag.over = over;
    document.getElementById('pv-arrows')?.classList.toggle('over', !!over);
    for (const [el, path] of drag.arrows || []) path.classList.toggle('on', !!over && arrowAnchor(over.el) === el);
  }
  // Over a place: what dropping it there does. Elsewhere the arrows say where it can go.
  if (over) showDragTip(e.clientX, e.clientY, `${overLimit(over.option) ? '⚠ ' : ''}${optLabel(over.option)}${overLimit(over.option) ? limitNote() : ''}`);
  else if (drag.arrows?.size) hideDragTip();
  else showDragTip(e.clientX, e.clientY, dragHint(drag.u, drag.from));
  drag.tip?.classList.toggle('pv-limit-tip', !!over && overLimit(over.option));
}

// A set spreads out over what is around it (it is moved, not resized, so the
// rest of the table stays where it is). It spreads back (up or left) as far as
// it needs to so that it stays on the screen.
function spreadSet(g) {
  if (!g) return;
  const cards = [...g.querySelectorAll(':scope > .pv-tg-cards > .card')];
  if (cards.length > 1) {
    const fit = Number(app.querySelector('.pv')?.style.getPropertyValue('--fit')) || 1;
    const cw = cards[0].getBoundingClientRect().width / fit;
    const vertical = !!g.closest('.pv-sets.vertical') && !g.classList.contains('loose');
    const strip = parseFloat(getComputedStyle(g).getPropertyValue('--pv-strip')) || 0.3;
    // How far apart each card moves: enough to show the whole card (with a small gap).
    const step = vertical ? (1.4 - strip) * cw + 4 : (g.classList.contains('stacked') ? 0.62 : 0.42) * cw + 6;
    const box = g.getBoundingClientRect();
    const over = vertical ? box.bottom + (cards.length - 1) * step * fit - (window.innerHeight - 6) : box.right + (cards.length - 1) * step * fit - (window.innerWidth - 6);
    const back = over > 0 ? Math.min(cards.length - 1, Math.ceil(over / (step * fit))) : 0;
    g.style.setProperty('--sd', `${step}px`);
    g.style.setProperty('--sk', String(-back));
    g.classList.toggle('pv-spread-v', vertical);
  }
  g.classList.add('pv-spread');
}
function unspread(g) {
  g?.classList.remove('pv-spread');
}

// ---------------------------------------------------------------- peeking at your sets
// With a mouse, the card under the pointer in one of your own sets comes to the
// top, larger, so a card in a stack can be read. It lets the pointer through,
// so moving down a stack shows each card in turn; it stays on the screen.
// Not while dragging (the sets spread out for a drop then).
//
// Hover intent, as menus and tooltips do it: a card opens once the pointer
// rests on it for a moment (not as it passes over), and closes a moment after
// the pointer leaves both the card and its larger copy; once one is open, the
// next card under the pointer takes over after a shorter pause. Every check
// goes by where the cards sit in their stacks (not where they are drawn while
// growing or shrinking), so a card on its way back can't be caught again.
const PEEK = 1.7;
const PEEK_OPEN = 140; // ms resting on a card before it opens
const PEEK_SWITCH = 70; // ms on another card while one is open
const PEEK_CLOSE = 180; // ms away before it closes
let peekEl = null;
let peekRect = null; // where the peeked card sits in its stack
let peekBig = null; // where its larger copy is drawn
let peekWant; // the card a pending timer will open (null: close)
let peekTimer = 0;
function clearPeek() {
  clearTimeout(peekTimer);
  peekWant = undefined;
  if (!peekEl) return;
  peekEl.classList.remove('pv-peek');
  peekEl.style.removeProperty('--peek-t');
  peekEl = null;
  peekRect = null;
  peekBig = null;
}
const pvFit = () => Number(app.querySelector('.pv')?.style.getPropertyValue('--fit')) || 1;
// A card's place in its stack, on the screen, whatever transform it has now.
function restRect(card) {
  const box = card.parentElement.getBoundingClientRect();
  const k = pvFit();
  const left = box.left + card.offsetLeft * k; const top = box.top + card.offsetTop * k;
  return { left, top, right: left + card.offsetWidth * k, bottom: top + card.offsetHeight * k, width: card.offsetWidth * k, height: card.offsetHeight * k };
}
const inRect = (r, x, y) => !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
// The card whose visible part is under the point: in a stack, later cards lie
// over earlier ones.
function stackCardAt(x, y) {
  const boxes = new Set(document.elementsFromPoint(x, y).map((el) => el.closest?.('.pv-me .pv-my-zone .pv-tg-cards')).filter(Boolean));
  for (const box of boxes) {
    if (box.closest('.pv-spread')) continue;
    const cards = [...box.children].filter((c) => c.classList.contains('card'));
    for (let i = cards.length - 1; i >= 0; i--) if (inRect(restRect(cards[i]), x, y)) return cards[i];
  }
  return null;
}
function showPeek(card, { now = false } = {}) {
  clearPeek();
  const r = restRect(card);
  const k = pvFit();
  const w = r.width * PEEK;
  const ht = r.height * PEEK;
  // Centred over the card, its top a little above the card's; kept on screen.
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  const top = Math.max(8, Math.min(window.innerHeight - ht - 8, r.top - r.height * 0.15));
  card.style.setProperty('--peek-t', `translate(${(left - r.left) / k}px, ${(top - r.top) / k}px) scale(${PEEK})`);
  card.classList.toggle('pv-peek-now', now);
  card.classList.add('pv-peek');
  peekEl = card;
  peekRect = r;
  peekBig = { left, top, right: left + w, bottom: top + ht };
}
let peekAtXY = null;
function peekAt(e) {
  if (e.pointerType !== 'mouse' || drag || !st || document.body.classList.contains('pv-dragging')) { peekAtXY = null; return clearPeek(); }
  peekAtXY = [e.clientX, e.clientY];
  if (peekEl && !peekEl.isConnected) { peekEl = null; peekRect = null; peekBig = null; }
  const card = stackCardAt(e.clientX, e.clientY);
  // Over the open card's larger copy (and no other card): it stays open.
  const want = card || (peekEl && inRect(peekBig, e.clientX, e.clientY) ? peekEl : null);
  if (want === peekEl) { clearTimeout(peekTimer); peekWant = undefined; return; }
  if (want === peekWant) return; // already on its way
  clearTimeout(peekTimer);
  peekWant = want;
  if (!want && !peekEl) return;
  peekTimer = setTimeout(() => {
    peekWant = undefined;
    if (want?.isConnected && !drag) showPeek(want); else if (!want) clearPeek();
  }, !want ? PEEK_CLOSE : peekEl ? PEEK_SWITCH : PEEK_OPEN);
}
// After a redraw (another player's move) the card open before stays open.
function keepPeek() {
  const uid = peekEl?.dataset.card;
  if (!uid || peekEl.isConnected || drag || !peekAtXY) return;
  peekEl = null;
  const card = app.querySelector(`.pv-me .pv-my-zone .pv-tg-cards > .card[data-card="${uid}"]`);
  if (card && (stackCardAt(...peekAtXY) === card || inRect(restRect(card), ...peekAtXY))) showPeek(card, { now: true }); else clearPeek();
}
document.addEventListener('pointermove', peekAt, { passive: true });
document.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') clearPeek(); }, true);
window.addEventListener('blur', clearPeek);

// After a drop the pointer rests on the hand: no card lifts until it moves on.
function holdHover(x, y) {
  document.body.classList.add('pv-just-dropped');
  const release = (e) => {
    if (Math.hypot(e.clientX - x, e.clientY - y) < 6) return;
    document.body.classList.remove('pv-just-dropped');
    window.removeEventListener('pointermove', release);
  };
  window.addEventListener('pointermove', release);
}

function dragEnd(e) {
  // Where the card was let go counts, even if that frame was not drawn yet.
  if (drag?.moved && e) { if (drag.frame) cancelAnimationFrame(drag.frame); drag.at = [e.clientX, e.clientY]; dragFrame(); }
  const d = drag;
  stopDrag();
  if (!d?.moved) return; // a tap: the click handler takes it from here
  noClickUntil = Date.now() + 350;
  holdHover(e?.clientX ?? 0, e?.clientY ?? 0);
  if (!d.over?.option.action) return noSetHint(d, e);
  sel = null;
  // Online, the dropped card stays where it was let go until the move shows.
  const left = d.keepGhost;
  guessShown = false;
  const done = Promise.resolve(act(d.over.option.action));
  if (guessShown) left?.remove();
  else done.finally(() => left?.remove());
}

// A card in your Day sets dropped onto another of your cards that it makes no
// set with: say why, rather than nothing happening (e.g. a Cannibal onto a
// Dinner with only 4 Villagers in the zone).
function noSetHint(d, e) {
  if (d.from !== 'day' || !e || !isSets(game) || !myTurn()) return;
  const on = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.pv-me .pv-my-zone [data-card]');
  if (!on || on.dataset.card === d.u || !st.cards[d.u]) return;
  const def = game.cards.find((c) => c.id === st.cards[d.u].defId);
  if (!def) return;
  const pw = playerPower(game, st, HUMAN);
  const name = (def.name || '').toLowerCase();
  const own = pw?.combos && Object.values(pw.combos).some((c) => c?.pattern?.toLowerCase().startsWith(name));
  const rule = own ? `${pw.name}: ${pw.text}` : def.rules || '';
  toast(`Your ${cname(d.u)} makes no set with the cards there.${rule ? ` ${rule}` : ''}`, 'warn', 6000);
}

function dragCancel() { stopDrag(); }

function stopDrag() {
  if (!drag) return;
  if (drag.frame) cancelAnimationFrame(drag.frame);
  clearTimeout(drag.arrowTimer);
  if (drag.arrows !== undefined) clearArrows();
  // (A drop online keeps the floating card until the move is drawn.)
  if (room?.secret && drag.moved && drag.over?.option.action && drag.ghost) { drag.keepGhost = drag.ghost; drag.ghost = null; }
  window.removeEventListener('pointermove', dragMove);
  window.removeEventListener('pointerup', dragEnd);
  window.removeEventListener('pointercancel', dragCancel);
  drag.ghost?.remove();
  drag.tip?.remove();
  drag.el.classList.remove('pv-drag-source');
  for (const t of drag.targets) t.el.classList.remove('pv-drop', 'pv-drop-over', 'pv-limit');
  unspread(drag.spread);
  for (const el of app.querySelectorAll('.pv-take-hl')) el.classList.remove('pv-take-hl');
  document.body.classList.remove('pv-dragging');
  drag = null;
  if (renderWaiting) { renderWaiting = false; render(); } else drawTakeArrows();
}

app.addEventListener('click', (e) => {
  if (Date.now() < noClickUntil) { e.stopPropagation(); e.preventDefault(); }
}, true);
// A tap anywhere else puts a tapped face-up card (and the cards under it) back.
document.addEventListener('click', (e) => {
  if (cardTip && !e.target.closest?.('.pv-coach, dialog, .modal') && e.target.isConnected) { cardTip = null; if (!fanned && !selMarket) { render(); return; } }
  if (!fanned && !selMarket) return;
  if (e.target.closest?.('[data-card], [data-zone], .pv-mpile, button, a, input, select, dialog, .modal, .pv-hand')) return;
  if (!e.target.isConnected) return;
  fanned = null;
  selMarket = null;
  render();
});

// ================================================================ dialogs
// ================================================================ how to play
// The tour (tour.js) is shown once per share link in this browser, before the
// first game; the How to play and Rules buttons open it again.
const tourKeyNow = () => tourKey(base, shareInfo ? api.shareToken() : null);
function openTour(project = game || base, from = 'menu') {
  const inGame = !!st && from === 'menu';
  const pages = isSets(project)
    ? setsTourPages(project, { highScores: !!shareInfo, inGame, brief: from === 'first' || from === 'join' })
    : [{ id: 'rules', title: t('How to play {game}', { game: project.name }), art: null, text: rulesContent(project, true) }];
  showTour({
    label: t('How to play {game}', { game: project.name }),
    pages,
    finish: inGame ? t('Back to the game') : from === 'join' ? `${t('Join the game')} ▶` : `${t('Set up a game')} ▶`,
    extra: isSets(project) ? { label: `📜 ${t('Quick reference: every set, card and rule')}`, onClick: () => showRules(project) } : null,
    onClose: () => markTourSeen(tourKeyNow(), base),
    tele: (type, d) => tele(type, { ...d, from }),
  });
}
// The Rules buttons in a game: the tour for set games, the written rules otherwise.
function openRules() {
  if (isSets(game)) openTour(game, 'menu');
  else showRules();
}

function showRules(project = game) {
  tele('rulesOpened');
  const cardTypes = project.cards.filter((c) => c.rules || c.stats?.effect);
  const options = st && session?.options?.choices && Object.keys(session.options.choices).length ? session.options.choices : null;
  const cardList = cardTypes.length ? h('div', { class: 'pv-cardlist' }, cardTypes.map((c) => h('div', { class: 'pv-cardrow' }, cardFace(c, { size: 64 }), h('div', {}, h('b', {}, c.name), h('p', { class: 'small' }, c.rules || c.description))))) : null;
  if (!isSets(project)) {
    modal(t('{game}: rules', { game: project.name }), h('div', {},
      rulesContent(project),
      options ? [h('h4', {}, t('Options in this game')), h('ul', {}, Object.entries(options).map(([k, v]) => h('li', {}, `${t(k)}: ${t(v)}`)))] : null,
      cardList ? [h('h4', {}, t('Special cards')), cardList] : null),
    [{ label: st ? t('Back to the game') : t('Close'), kind: 'primary' }], { wide: true });
    return;
  }
  // Set games: styled like the spirit and results windows.
  const back = project.cardBack || {};
  const pw = st && playerPower(project, st, HUMAN);
  const body = h('div', { class: 'pv-res pv-rules-window' },
    h('div', { class: 'pv-res-hero', style: { '--spirit': back.color || '#3b2a4a', '--art': back.image ? `url("${absUrl(back.image)}")` : 'none' } },
      cardBack(project, { size: 72, extraClass: 'pv-res-card' }),
      h('div', { class: 'pv-res-head' },
        h('div', { class: 'pv-res-meta' }, t('How to play')),
        h('div', { class: 'pv-res-title' }, project.name),
        theme?.tagline ? h('div', { class: 'pv-res-sub' }, t(theme.tagline)) : null)),
    h('div', { class: 'pv-rules-body' },
      quickRules(project, { C: st ? setsCompiled(project, st, HUMAN) : null, pw }),
      st?.powers ? h('details', { class: 'pv-qr-more' }, h('summary', {}, t('Every spirit in this game')), spiritsSection()) : null,
      cardList ? h('details', { class: 'pv-qr-more' }, h('summary', {}, t('Every card')), cardList) : null,
      options ? h('details', { class: 'pv-qr-more' }, h('summary', {}, t('Options in this game')), h('ul', {}, Object.entries(options).map(([k, v]) => h('li', {}, `${t(k)}: ${t(v)}`)))) : null));
  const dlg = modal(t('{game}: rules', { game: project.name }), body, [{ label: st ? t('Back to the game') : t('Close'), kind: 'primary' }], { wide: true });
  dlg.el.classList.add('pv-modal', 'pv-results-modal', 'pv-rules-modal');
}

function menu() {
  modal(t('Menu'), h('div', { class: 'stack' },
    h('button', { class: 'btn', onclick: () => { document.querySelector('.modal-overlay')?.remove(); openRules(); } }, t('Rules')),
    room ? h('button', { class: 'btn', onclick: () => { document.querySelector('.modal-overlay')?.remove(); leaveRoom(); } }, t('Leave the online game')) : [
      h('button', { class: 'btn', onclick: () => { document.querySelector('.modal-overlay')?.remove(); tele('restart'); save(true); start(); } }, t('Restart with the same options')),
      h('button', { class: 'btn', onclick: () => { document.querySelector('.modal-overlay')?.remove(); tele('quit'); save(true); st = null; welcome(); } }, t('Change options / quit'))],
    languagePicker({ inMenu: true })),
  [{ label: t('Close') }]);
}

function gameOver() {
  if (document.querySelector('.pv-results')) return;
  const winners = st.result?.winners || [];
  const iWon = winners.some((w) => isMate(w));
  tele('gameEnd', { winners: winners.map((w) => player(st, w)?.name), iWon, turns: st.turn.number, hands: st.handsPlayed });
  save(true);
  const news = countResult(iWon);
  if (iWon) confetti({ colours: theme.confetti });
  const names = winners.map((w) => (w === HUMAN ? t('You') : player(st, w).name));
  // New spirits earned: the way to the setup screen to try them, pulsing.
  const newSpirits = news.some((x) => x.spirits);
  const buttons = room ? [{ label: t('Back to the start'), kind: 'primary', onClick: () => backToShare() }] : [
    { label: newSpirits ? t('Try new Spirits') : t('Change options'), kind: newSpirits ? 'pv-pulse' : '', onClick: () => { st = null; welcome(); } },
    { label: `${t('Play again')} ▶`, kind: 'primary', onClick: () => { tele('playAgain'); start(); } },
  ];
  const who = list(names) || t('Nobody');
  if (isSets(game)) {
    document.getElementById('toasts')?.replaceChildren(); // the last turn's news would cover the results
    const dlg = modal(iWon ? t('You win!') : winners.length > 1 ? t('{names} win!', { names: who }) : t('{name} wins!', { name: who }), setsResults(winners, iWon, names), buttons);
    dlg.el.classList.add('pv-modal', 'pv-results-modal');
    const before = personalBest(dlg, setsBreakdown(game, st, HUMAN).total);
    addHighScores(dlg, before);
    return;
  }
  const dlg = modal(iWon ? `🏆 ${t('You win!')}` : t('Game over'), h('div', { class: 'stack pv-results' },
    h('p', { class: 'big' }, iWon ? (winners.length > 1 ? t('Well played - {names} win the game!', { names: who }) : t('Congratulations - you won the game!')) : t('{names} won the game.', { names: who })),
    st.result?.reason ? h('p', { class: 'muted small' }, st.result.reasonMsg && locale() !== 'en' ? renderMessage(st.result.reasonMsg) : st.result.reason.replace(/ \([^)]*[<>=][^)]*\)$/, '')) : null,
    standings(st.lastHand),
    isSets(game) && st.lastHand?.scoreLines?.length ? h('ul', { class: 'score-why small' }, st.lastHand.scoreLines.map((t) => h('li', {}, t))) : null,
    h('p', { class: 'muted small' }, `${st.handsPlayed ? `${isShedding(game) ? tn(st.handsPlayed, '{n} round', '{n} rounds') : tn(st.handsPlayed, '{n} hand', '{n} hands')} · ` : ''}${tn(st.turn.number, '{n} turn', '{n} turns')}`)),
  buttons);
  dlg.el.classList.add('pv-modal');
  addHighScores(dlg);
}

// A line at the top of the results (the high score table is further down,
// out of sight on a tablet until you scroll).
function resultNotice(dlg, kind, text) {
  const body = dlg.el.querySelector('.modal-body');
  if (!body) return;
  let box = body.querySelector('.pv-res-notices');
  if (!box) {
    box = h('div', { class: 'pv-res-notices', role: 'status' });
    const hero = body.querySelector('.pv-res-hero');
    if (hero) hero.after(box); else body.prepend(box);
  }
  box.querySelector(`[data-kind="${kind}"]`)?.remove();
  const note = h('p', { class: `pv-res-notice ${kind}`, 'data-kind': kind }, text);
  box.append(note);
  // A burst out of the notice itself (after it has slid in).
  setTimeout(() => confetti({ from: note, colours: theme.confetti }), 250);
}

// This player's best score in this game on this device (by name): a new best
// is announced on the results. Kept as { [gameId]: { [name]: points } }.
const BEST_KEY = 'cgtb.best';
function personalBest(dlg, points) {
  if (!Number.isFinite(points)) return;
  const name = player(st, HUMAN)?.name || 'You';
  let all = {};
  try { all = JSON.parse(localStorage.getItem(BEST_KEY) || '{}') || {}; } catch { /* none kept */ }
  const mine = all[game.id] || {};
  const before = mine[name];
  if (before === undefined || points > before) {
    try { localStorage.setItem(BEST_KEY, JSON.stringify({ ...all, [game.id]: { ...mine, [name]: points } })); } catch { /* private window */ }
  }
  if (before !== undefined && points > before) bestNotice(dlg, points, before);
  return before;
}
const bestNotice = (dlg, points, before) => resultNotice(dlg, 'best', `🎉 ${tn(points, 'A new personal best: {n} point, beating your best of {before}.', 'A new personal best: {n} points, beating your best of {before}.', { before })}`);

// After a game through a share link: where it puts you on the link's high scores.
// `before`: this player's best kept on this device (none yet: their earlier
// scores on the link, by name, stand in).
function addHighScores(dlg, before) {
  if (!shareInfo && !room?.shareToken) return;
  const sid = room ? `v_room_${room.code}` : session?.id;
  if (!sid) return;
  const onMine = ({ rank, of, score, entries, entry }) => {
    if (rank === 1 && of > 1) resultNotice(dlg, 'top', `🏆 ${tn(score, 'A new high score on this link: {n} point, the best of {of} games!', 'A new high score on this link: {n} points, the best of {of} games!', { of })}`);
    if (before === undefined) {
      const earlier = entries.filter((x) => x !== entry && x.name === entry.name).map((x) => x.score);
      if (earlier.length && score > Math.max(...earlier)) bestNotice(dlg, score, Math.max(...earlier));
    }
  };
  dlg.el.querySelector('.modal-body')?.append(highScores({ mine: [`${sid}:${HUMAN}`], rows: 5, title: t('High scores on this link'), retry: true, onMine }));
}

// "Tanners": the cards that cost points when they end in no set.
const penaltyNames = () => list(Object.keys(setsCfg(game).penalty || {}).map((d) => game.cards.find((c) => c.id === d)?.name || d));

// Set collection results: the winner (in their spirit's colours and picture),
// then everyone's Day and Night points side by side, adding up to the total.
function setsResults(winners, iWon, names) {
  const rows = st.players.map((p) => ({ p, b: setsBreakdown(game, st, p.id) })).sort((x, y) => y.b.total - x.b.total);
  const top = rows.find((r) => winners.includes(r.p.id)) || rows[0];
  const pw = playerPower(game, st, top.p.id);
  const spiritCard = pw ? spiritDef(game, pw) : null;
  const hue = spiritCard?.color || '#c9a227';
  const art = spiritCard?.image ? `url("${absUrl(spiritCard.image)}")` : 'none';
  const who = (p) => (p.id === HUMAN ? t('You') : p.name);
  // "Defend ×2, Dinner, Magic"
  const setNames = (z) => {
    const n = {};
    z.tricks.forEach((t) => { n[t.label] = (n[t.label] || 0) + 1; });
    return Object.entries(n).map(([k, v]) => (v > 1 ? `${k} ×${v}` : k)).join(', ') || t('no sets');
  };
  const zoneCell = (z, icon) => h('div', { class: `pv-res-zone ${z.secret ? 'night' : 'day'}` },
    h('span', { class: 'pv-res-zname' }, icon, ' ', z.name),
    h('b', { class: 'pv-res-pts' }, String(z.points)),
    h('small', {}, z.multiplier !== 1 ? `${z.raw} ×${z.multiplier}` : '\u00a0'));
  const reason = st.result?.reasonMsg && locale() !== 'en' ? renderMessage(st.result.reasonMsg) : st.result?.reason ? st.result.reason.replace(/ \([^)]*[<>=][^)]*\)$/, '') : '';
  return h('div', { class: 'pv-res' },
    h('div', { class: 'pv-res-hero', style: { '--spirit': hue, '--art': art } },
      spiritCard ? cardFace(spiritCard, { size: 96, extraClass: 'pv-res-card' }) : h('div', { class: 'pv-res-crown' }, '🏆'),
      h('div', { class: 'pv-res-head' },
        h('div', { class: 'pv-res-title' }, iWon ? (winners.length > 1 ? t('{names} share the win!', { names: list(names) }) : t('You win!')) : winners.length > 1 ? t('{names} share the win', { names: list(names) }) : t('{name} wins', { name: list(names) || t('Nobody') })),
        h('div', { class: 'pv-res-sub' }, pw ? tn(top.b.total, '{n} point as the {spirit}', '{n} points as the {spirit}', { spirit: pw.name }) : tn(top.b.total, '{n} point', '{n} points')),
        h('div', { class: 'pv-res-meta' }, [reason, tn(st.turn.number, '{n} turn', '{n} turns')].filter(Boolean).join(' · ')))),
    h('div', { class: 'pv-res-table' },
      rows.map((r, i) => {
        const won = winners.includes(r.p.id);
        const rpw = playerPower(game, st, r.p.id);
        const day = r.b.zones.filter((z) => !z.secret);
        const night = r.b.zones.filter((z) => z.secret);
        return h('div', { class: `pv-res-row ${won ? 'won' : ''} ${r.p.id === HUMAN ? 'mine' : ''}` },
          h('div', { class: 'pv-res-rank' }, won ? '👑' : String(i + 1)),
          h('div', { class: 'pv-res-who' },
            rpw ? spiritFace(game, rpw) : usesHoods(game) ? hoodChip(game, r.p.seat) : null,
            h('div', {}, h('b', {}, who(r.p)), rpw ? h('small', {}, rpw.name) : null)),
          day.map((z) => zoneCell(z, '☀️')),
          h('span', { class: 'pv-res-op op1' }, '+'),
          night.map((z) => zoneCell(z, '🌙')),
          h('span', { class: 'pv-res-op op2' }, '='),
          h('div', { class: 'pv-res-total' }, h('b', {}, String(r.b.total)), h('small', {}, tn(r.b.total, 'point', 'points'))),
          h('div', { class: 'pv-res-sets' }, r.b.zones.map((z) => h('span', {}, z.secret ? '🌙 ' : '☀️ ', setNames(z))),
            r.b.penalty ? h('span', { class: 'pv-res-pen' }, t('−{n} for {cards} in no set (taken off the Day and Night points)', { n: r.b.penalty, cards: penaltyNames() })) : null));
      })));
}

// ================================================================ keyboard
document.addEventListener('keydown', (e) => {
  if (!st || document.querySelector('.modal-overlay, .pv-tour')) return;
  if ((e.key === 'Enter' || e.key === ' ') && st.pending) { e.preventDefault(); continuePlay(); }
});

// "&debug=1" in the address exposes the game for automated tests.
if (/(?:^|[#&])debug=1/.test(location.hash)) window.__pv = { get st() { return st; }, get game() { return game; }, get session() { return session; }, get room() { return room; }, get human() { return HUMAN; }, render, act, over: () => gameOver(), info: (d) => showCardInfo(d), legal: () => legalMoves(game, st, HUMAN) };

watchFit(app);
registerOffline();
boot();
watchVersion(() => showReloadBar(t('A new version of this game has been published - reload to use it.')));
