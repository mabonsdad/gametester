// The puzzle player (puzzle.html): plays any puzzle project, level after
// level, from its definition - the mechanic, board, tiles, levels and
// scoring all come from project.puzzle, so a new puzzle needs no code here.
//
// Opened from the test bench (puzzle.html#p=<projectId>, with the tester's
// login) or a share link (puzzle.html#s=<token>, no login). Test options in
// the address: &level=N starts at level N, &seed=X uses that seed,
// &variant=ID plays every level with that rule variant (all mark the run
// as a test, kept off the high scores).
//
// The start screen lists the kinds of level (sPEAd, StrategPEA...): each
// opens a box with its rules, a little animation and a few practice rounds
// (a test run of that kind alone). "How to play" has the rest of the rules.
//
// Before each level a briefing says what it asks: its target, and its rule
// variant - with its rules and animation the first two times this player
// meets it in a game (kept in this browser), then just its name. A lost
// level costs a life and is played again.
// Taking the best there was stamps PERFECT! over the board; each cleared
// level, and the game at its end, gets 1-5 stars (rating.js).
//
// Each game a player finishes starts puzzle.progression.perGame levels
// later than the one before (kept in this browser, per game and name).
//
// Every run is saved as a session (kind: 'puzzle') with what happened on
// each level - the board's seed, the rectangle, how it was fixed, reaction
// and drag times and a sampled pointer path - so the test bench can show
// level-by-level insights and replay any level.
import * as api from '../api.js';
import { uid } from '../model.js';
import { h } from '../ui.js';
import { LANGUAGES, detectLocale, localizeProject, locale, ordinal, setLocale, t, tn } from '../i18n.js';
import { confetti } from '../confetti.js';
import { findCount, firstLevelOf, gameSeed, normalizePuzzleProject } from './model.js';
import { demoKind, variantDemo } from './demo.js';
import { bestMarks, canRetry, createRun, finishLevel, levelsCleared, prepareLevel, retryLevel, startRound } from './run.js';
import { boardView } from './render.js';
import { stampOf } from './rating.js';
import { iconFor, mascotFor, preloadArt, s } from './icons.js';
import { keepScores, placings, runEntry, scoreTables } from './scores.js';
import { livesWidget, meterWidget, scoreWidget, statWidget, timerWidget } from '../widgets/hud.js';
import { countdown } from '../widgets/countdown.js';
import { tally } from '../widgets/tally.js';
import { scoreTabs } from '../widgets/scoretable.js';
import { fmtDuration, frameLoop, now } from '../widgets/loop.js';

const app = document.getElementById('app');
const NAME_KEY = 'cgtb.puzzle.name';
const GAMES_KEY = 'cgtb.puzzle.games.'; // + project id: { name: games finished }
const SEEN_KEY = 'cgtb.puzzle.seen.'; // + project id: { name: { variant: levels briefed } }
const SHOW_RULES = 2; // the rules in the briefing the first two times
const PATH_MS = 40; // pointer path: at most one point per 40 ms
const PATH_MAX = 160;
const TAG_H = 34; // room for the level's name over the board

let raw = null; // the project as saved
let project = null; // ...in the player's language
let pid = null;
let opts = { level: null, seed: null, variant: '' };
let scores = []; // high score entries
let scoresError = '';
let run = null;
let session = null;
let playing = null; // the level being played: { lv, round, view, goAt, ... }
let seen = null; // { variant: levels briefed } for this player (null in test runs)

const P = () => project.puzzle;
const tileOf = (id) => P().tiles.find((x) => x.id === id);
const targets = () => P().tiles.filter((x) => x.role === 'target');
const forbidden = () => P().tiles.filter((x) => x.role === 'forbidden');
const savedName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
const saveName = (n) => { try { localStorage.setItem(NAME_KEY, n); } catch { /* private window */ } };

// ---------------------------------------------------------------- progression
const nameKey = (name) => String(name || '').trim().toLowerCase();
function gamesFinished() {
  try { return JSON.parse(localStorage.getItem(GAMES_KEY + pid) || '{}') || {}; } catch { return {}; }
}
function setGamesFinished(name, n) {
  const all = gamesFinished();
  all[nameKey(name)] = n;
  try { localStorage.setItem(GAMES_KEY + pid, JSON.stringify(all)); } catch { /* private window */ }
}
// How many levels of each kind a player has been briefed on (in games, not
// practice).
function seenKinds(name) {
  try { return (JSON.parse(localStorage.getItem(SEEN_KEY + pid) || '{}') || {})[nameKey(name)] || {}; } catch { return {}; }
}
function setSeenKinds(name, seen) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem(SEEN_KEY + pid) || '{}') || {}; } catch { /* none yet */ }
  if (seen) all[nameKey(name)] = seen; else delete all[nameKey(name)];
  try { localStorage.setItem(SEEN_KEY + pid, JSON.stringify(all)); } catch { /* private window */ }
}
// The level a player's next game starts on.
function startLevelFor(name) {
  const per = P().progression?.perGame || 0;
  if (!per) return 1;
  const n = 1 + per * (gamesFinished()[nameKey(name)] || 0);
  return P().endless.enabled ? n : Math.min(n, P().levels.length);
}
const isTall = () => innerHeight > innerWidth * 1.05;

// ================================================================ boot
async function boot() {
  setLocale(detectLocale());
  const hash = location.hash.replace(/^#/, '');
  const arg = (k) => (hash.match(new RegExp(`(?:^|&)${k}=([\\w-]+)`)) || [])[1];
  const token = arg('s');
  pid = arg('p');
  opts = { level: parseInt(arg('level'), 10) || null, seed: arg('seed') != null ? Number(arg('seed')) >>> 0 : null, variant: arg('variant') || '' };
  await api.init();
  try {
    if (token) {
      api.useShare(token);
      raw = (await api.getSharedGame()).project;
      pid = raw.id;
    } else if (pid) {
      if (api.needsLogin()) return message(t('Please log in to the test bench first'), h('a', { class: 'wg-btn primary', href: './' }, t('Go to the test bench')));
      raw = await api.getProject(pid);
    } else {
      return message(t('No game selected'), h('p', {}, t('Open this page from a game link (or a project in the test bench).')));
    }
  } catch (e) {
    return message(t('This game is not available'), h('p', {}, e.message));
  }
  if (raw.kind !== 'puzzle') { location.replace(`play.html${location.hash}`); return; }
  localize();
  await loadScores();
  welcome();
}

function localize() {
  project = localizeProject(normalizePuzzleProject(raw));
  document.title = project.name;
  const L = P().look;
  const root = document.documentElement.style;
  root.setProperty('--pz-bg', L.background);
  root.setProperty('--pz-board', L.board);
  root.setProperty('--pz-accent', L.accent);
  root.setProperty('--pz-ink', L.ink);
}

async function loadScores() {
  try {
    scores = (await api.puzzleScores(pid)).entries || [];
    scoresError = '';
  } catch (e) { scores = []; scoresError = e.message; }
}

function message(title, body) {
  app.replaceChildren(h('div', { class: 'pz-page' }, h('div', { class: 'pz-card' }, h('h1', {}, title), body)));
}

// ================================================================ welcome
function tileLegend() {
  const chip = (tile, note) => {
    // (Big tiles drawn lying down, at their shape.)
    const w = Math.max(tile.w || 1, tile.h || 1);
    const hh = Math.min(tile.w || 1, tile.h || 1);
    const svg = s('svg', { viewBox: `${-w / 2} ${-hh / 2} ${w} ${hh}`, class: 'pz-legend-icon', 'aria-hidden': 'true', style: w > hh ? `width: ${Math.round((34 * w) / hh / 1.6)}px` : null },
      iconFor(tile, { w, h: hh }));
    // (The first level it can turn up on: the puzzle's, or a variant's.)
    const firsts = [...P().introduce, ...P().variants.flatMap((v) => (v.introduce || []).map((r) => ({ ...r, from: Math.max(r.from, firstLevelOf(P(), v.id) || r.from) })))]
      .filter((r) => r.tile === tile.id).map((r) => r.from);
    const from = firsts.length ? Math.min(...firsts) : null;
    return h('li', { class: `pz-legend-${tile.role}` }, svg, h('span', {}, h('b', {}, tile.name), h('br'),
      h('span', { class: 'pz-muted' }, note, from > 1 ? ` · ${t('from level {n}', { n: from })}` : '')));
  };
  const big = (x) => (x.w || 1) * (x.h || 1) > 1;
  const pct = Math.round((P().mechanicOptions.pieceThreshold ?? 0.3) * 100);
  return h('ul', { class: 'pz-legend' },
    targets().map((x) => chip(x, big(x)
      ? t('worth {n} squares, taken once your rectangle covers more than {pct}% of it', { n: x.value ?? x.w * x.h, pct })
      : t('take as many as you can'))),
    forbidden().map((x) => chip(x, big(x) ? t('never take more than {pct}% of one', { pct }) : t('never take one'))));
}

// ---------------------------------------------------------------- rule variants
const hasVariants = () => P().variants.length > 1;
// (One-word names in lower case mid-sentence - "pea" - but not "Brussels sprout".)
const tileName = (tile) => { const n = tile?.name || ''; return /\s/.test(n) ? n : n.toLowerCase(); };
const goodTile = () => tileOf(P().fill) || targets()[0];
const badTile = () => forbidden().find((x) => (x.w || 1) * (x.h || 1) === 1) || forbidden()[0];
// The tile a CarROTation level counts (worth something when others are not).
const onlyTile = (v) => targets().find((x) => v?.values?.[x.id] > 0) || goodTile();

// One line saying what a variant's levels ask. n: targets to find (DisaPEAr).
function variantRules(v, { ms = v.timeLimitMs ?? P().timing.timeLimitMs, n } = {}) {
  const sec = Math.round(ms / 100) / 10;
  const kind = demoKind(v);
  if (kind === 'memory') {
    return t('Remember the {n} squares with a {tile}: after {r} seconds every square hides under a ?. Then tap all {n} in {s} seconds. Tap anything else and you lose a life.',
      { n: n ?? findCount(v, firstLevelOf(P(), v.id) ?? v.from, firstLevelOf(P(), v.id) ?? v.from), tile: tileName(goodTile()), r: Math.round(v.revealMs / 100) / 10, s: sec });
  }
  if (kind === 'blast') return t('Tap a {tile} to blow it up, then drag one rectangle, in {s} seconds. Get close to the best there is.', { tile: tileName(badTile()), s: sec });
  if (kind === 'path') {
    return t('Press on the ring and drag a path through side-by-side squares to the flag, in {s} seconds: never onto a {bad}, never through a square twice. The flag opens once your path reaches the target.',
      { bad: tileName(badTile()), s: sec });
  }
  if (kind === 'slip' && v.refill) return t('Draw {n} rectangles, one after another, in {s} seconds. After each one its squares are cleared, everything above slides down and new {tile}s and {bad}s slide in at the top. Together they must reach the target.', { n: v.rects, s: sec, tile: tileName(goodTile()), bad: tileName(badTile()) });
  if (kind === 'slip') return t('Draw {n} rectangles, one after another, in {s} seconds. After each one its squares are cleared and everything above slides down. Together they must reach the target.', { n: v.rects, s: sec });
  if (kind === 'exact') return t('Drag one rectangle holding exactly the number of squares on the card, in {s} seconds. You can pull back to take fewer; lift to keep it.', { s: sec });
  if (kind === 'only') return t('Only {tile}s count. Drag one rectangle that catches as many as it can, in {s} seconds, without taking a {bad}.', { tile: tileName(onlyTile(v)), bad: tileName(badTile()), s: sec });
  if (kind === 'multi') return t('Draw {n} rectangles in {s} seconds. Together they must reach the target; a square inside two of them counts once.', { n: v.rects, s: sec });
  return t('Press, drag one rectangle round the {tile}s and lift, in {s} seconds.', { tile: tileName(goodTile()), s: sec });
}

// The start screen's list of level kinds (when there is more than one):
// each opens its box (rules, animation, practice).
function variantList(nameInput) {
  if (!hasVariants()) return null;
  const kinds = [...P().variants].map((v) => ({ v, n: firstLevelOf(P(), v.id) ?? v.from })).sort((a, b) => a.n - b.n);
  return h('div', { class: 'pz-variants' },
    h('h2', {}, tn(P().variants.length, '{n} kind of level', '{n} kinds of level')),
    h('p', { class: 'pz-muted pz-variants-hint' }, t('Tap one to see how it works and practise it.')),
    h('ul', {}, kinds.map(({ v, n }) => h('li', {},
      h('button', { class: 'pz-kind', type: 'button', onclick: () => kindBox(v, nameInput) },
        h('b', { class: 'pz-variant-name' }, v.name),
        h('span', { class: 'pz-muted' }, n > 1 ? t('from level {n}', { n }) : t('from the start')),
        h('span', { class: 'pz-kind-go', 'aria-hidden': 'true' }, '›'))))));
}

// A box over the page (Escape or ✕ closes it). buttons: [{ label, kind, onClick }].
function box(title, body, buttons = []) {
  const last = document.activeElement;
  const close = () => { overlay.remove(); removeEventListener('keydown', key); last?.focus?.({ preventScroll: true }); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  const shut = h('button', { class: 'pz-box-close', type: 'button', title: t('Close'), 'aria-label': t('Close'), onclick: close }, '✕');
  const overlay = h('div', { class: 'pz-box-overlay', onmousedown: (e) => { if (e.target === overlay) close(); } },
    h('div', { class: 'pz-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'pz-box-head' }, h('h2', {}, title), shut),
      h('div', { class: 'pz-box-body' }, body),
      buttons.length ? h('div', { class: 'pz-box-buttons' }, buttons.map((b) => h('button', {
        class: `wg-btn ${b.kind || ''}`, type: 'button', onclick: () => { close(); b.onClick?.(); },
      }, b.label))) : null));
  addEventListener('keydown', key);
  document.body.append(overlay);
  (overlay.querySelector('.wg-btn.primary') || shut).focus({ preventScroll: true });
  return { close };
}

const PRACTICE_ROUNDS = 3;
// One kind of level: its rules and animation, and a few rounds to practise.
function kindBox(v, nameInput) {
  const n = firstLevelOf(P(), v.id) ?? v.from;
  box(v.name, h('div', { class: `pz-kind-box pz-brief-${demoKind(v)}` },
    variantDemo(v, P()),
    h('p', {}, variantRules(v)),
    h('p', { class: 'pz-muted' }, n > 1 ? t('In a game it first comes on level {n}.', { n }) : t('Most levels in a game are this kind.'))), [
    { label: tn(PRACTICE_ROUNDS, 'Practise: {n} round ▶', 'Practise: {n} rounds ▶'), kind: 'primary', onClick: () => startRun(playerName(nameInput), { practice: { variant: v.id, rounds: PRACTICE_ROUNDS } }) },
    { label: t('Close') },
  ]);
}

// The rest of the rules (the tiles, scoring, the end of a game).
function rulesBox() {
  const R = project.rules || {};
  box(t('How to play'), h('div', { class: 'pz-rules' },
    tileLegend(),
    R.overview ? h('p', {}, R.overview) : null,
    R.objective ? h('p', {}, R.objective) : null,
    R.scoring ? h('p', { class: 'pz-muted' }, R.scoring) : null,
    R.endGame ? h('p', { class: 'pz-muted' }, R.endGame) : null), [{ label: t('Close'), kind: 'primary' }]);
}

const playerName = (input) => {
  const n = input.value.trim();
  if (n) saveName(n);
  return n || t('Player');
};

function languagePicker(onChange) {
  return h('label', { class: 'pz-lang' }, '🌐 ',
    h('select', { 'aria-label': t('Language'), onchange: (e) => { setLocale(e.target.value, { remember: true }); onChange(); } },
      LANGUAGES.map((l) => h('option', { value: l.code, selected: l.code === locale() }, l.name))));
}

function welcome() {
  stopPlaying();
  const name = h('input', { type: 'text', maxlength: 24, value: savedName(), placeholder: t('Your name'), autocomplete: 'nickname', 'aria-label': t('Your name') });
  const start = () => startRun(playerName(name));
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') start(); });
  const R = project.rules || {};
  const test = opts.level || opts.seed != null || opts.variant;
  // Where this player's next game starts (later each game they finish).
  const startNote = h('p', { class: 'pz-start-note' });
  const showStart = () => {
    const who = name.value.trim() || t('Player');
    const n = startLevelFor(who);
    startNote.replaceChildren();
    if (test || n <= 1) { startNote.hidden = true; return; }
    startNote.hidden = false;
    startNote.append(t('You start at level {n}.', { n }), ' ',
      h('button', { class: 'pz-link', type: 'button', onclick: () => { setGamesFinished(who, 0); setSeenKinds(who, null); showStart(); } }, t('Start from level 1 again')));
  };
  name.addEventListener('input', showStart);
  showStart();
  app.replaceChildren(h('div', { class: 'pz-page' },
    h('div', { class: 'pz-card pz-welcome' },
      h('div', { class: 'pz-title-row' }, h('h1', {}, project.name), languagePicker(() => { localize(); welcome(); })),
      R.intro ? h('p', { class: 'pz-intro' }, R.intro) : null,
      // (With kinds of level, the rules are in boxes: one per kind, and How to play.)
      ...(hasVariants() ? [
        variantList(name),
        h('p', {}, h('button', { class: 'pz-link', type: 'button', onclick: rulesBox }, t('How to play: the tiles, scoring and lives'))),
      ] : [
        tileLegend(),
        R.overview ? h('p', {}, R.overview) : null,
        R.objective ? h('p', {}, R.objective) : null,
        R.scoring ? h('p', { class: 'pz-muted' }, R.scoring) : null,
        R.endGame ? h('p', { class: 'pz-muted' }, R.endGame) : null,
      ]),
      test ? h('p', { class: 'pz-test-note' }, t('Test run: starting at level {n}. Not on the high scores.', { n: opts.level || 1 })) : null,
      h('div', { class: 'pz-start-row' }, name, h('button', { class: 'wg-btn primary big', onclick: start }, t('Start ▶'))),
      startNote),
    highScores()));
  // (Not on a phone or tablet: the keyboard would cover the rules.)
  if (!savedName() && !matchMedia?.('(pointer: coarse)').matches) name.focus({ preventScroll: true });
}

function highScores(highlight = null) {
  if (scoresError) return h('div', { class: 'pz-card pz-muted' }, t('High scores are not available: {why}', { why: scoresError }));
  const T = scoreTables(scores, P().highScores.milestones);
  const tabs = [
    { id: 'score', label: t('Top scores'), rows: T.score, columns: [{ label: t('Name'), value: (r) => r.name }, { label: t('Score'), value: (r) => r.score, cls: 'num' }, { label: t('Level'), value: (r) => r.level, cls: 'num' }, { label: '★', value: (r) => (r.stars ? '★'.repeat(r.stars) : ''), cls: 'pz-stars-cell' }] },
    { id: 'level', label: t('Highest level'), rows: T.level, columns: [{ label: t('Name'), value: (r) => r.name }, { label: t('Level'), value: (r) => r.level, cls: 'num' }, { label: t('Score'), value: (r) => r.score, cls: 'num' }] },
    ...T.fastest.map((f) => ({
      id: `fast${f.milestone}`, label: t('Quickest to {n}', { n: f.milestone }), rows: f.rows,
      columns: [{ label: t('Name'), value: (r) => r.name }, { label: t('Time'), value: (r) => fmtDuration(r.reach[f.milestone]), cls: 'num' }],
      empty: t('Nobody has reached {n} yet.', { n: f.milestone }),
    })),
  ];
  return h('div', { class: 'pz-card' }, scoreTabs({ tabs, highlight, title: t('High scores') }).el);
}

// ================================================================ a run
// practice: { variant, rounds } - a few rounds of one kind (a new board each
// time, off the high scores).
function startRun(name, { practice = null } = {}) {
  const test = !!(opts.level || opts.seed != null || opts.variant);
  const seed = practice ? (Math.random() * 2 ** 32) >>> 0 : opts.seed ?? gameSeed(P());
  run = createRun(project, { seed, name, startLevel: opts.level || startLevelFor(name), test, variant: opts.variant, practice });
  // (The kinds this player has been briefed on, in games.)
  seen = run.test ? null : seenKinds(name);
  session = {
    id: uid('v_'),
    kind: 'puzzle',
    name: `${raw.name} - ${name}${practice ? ` (${t('practice')})` : ''}`,
    projectId: raw.id,
    created: Date.now(),
    state: { status: 'playing', players: [{ id: 'p1', name, controller: 'human' }], turn: { number: run.level }, result: null },
    run,
    telemetry: { lang: locale(), screen: { w: innerWidth, h: innerHeight }, touch: matchMedia?.('(pointer: coarse)').matches || false },
  };
  buildStage();
  playLevel();
}

// The play screen: the widgets along the top, the board below.
let stage = null;
let hud = null;
function buildStage() {
  hud = {
    level: statWidget({ label: run.practice ? t('Round') : t('Level'), value: 1 }),
    meter: meterWidget({ label: t('Taken') }),
    total: scoreWidget({ label: t('Total') }),
    timer: timerWidget({ label: t('Time') }),
    lives: (P().lives > 1 || P().extraLife.every) && !run.practice ? livesWidget({ label: t('Lives'), max: P().lives }) : null,
  };
  stage = h('div', { class: 'pz-stage' });
  app.replaceChildren(h('div', { class: 'pz-game' },
    h('div', { class: `pz-hud ${hud.lives ? 'pz-hud-lives' : ''}` }, hud.level.el, hud.lives?.el, hud.meter.el, hud.total.el, hud.timer.el,
      h('button', { class: 'pz-quit', title: t('Stop'), 'aria-label': t('Stop'), onclick: quit }, '✕')),
    stage));
  hud.total.set(run.total, { animate: false });
  showLives();
}
// The hearts, and the part of the next bonus life earned.
const showLives = () => hud?.lives?.set(run.lives, { part: P().extraLife.every ? (run.lifeParts || 0) / P().extraLife.every : 0 });

function fitBoard() {
  if (!playing?.view || !stage) return;
  const r = stage.getBoundingClientRect();
  playing.view.fit(r.width - 8, r.height - 8 - (stage.classList.contains('pz-tagged') ? TAG_H : 0));
}
addEventListener('resize', () => fitBoard());

async function playLevel() {
  // (On a tall screen a wide board is turned upright.)
  const lv = prepareLevel(project, run, run.level, { upright: isTall() });
  if (!lv) return endRun();
  const round = startRound(project, lv);
  // (TorPEAdo: the sprouts are about to be blown up, and look it.)
  // (Practice rounds look like early levels, whichever level they are.)
  const view = boardView(lv.board, lv.puzzle || P(), { mood: lv.blasts ? 'scared' : '', early: !!run.practice });
  // (PEAthfinder: the start and the end show from the first.)
  if (lv.kind === 'path') view.ends(lv.ends.start, lv.ends.end, { open: !lv.target });
  playing = { lv, round, view, goAt: 0, downAt: null, lockAt: null, path: [], lastPathAt: -1, loop: null, ended: false, tag: null };
  const me = playing;
  hud.level.set(run.practice ? run.levels.length + 1 : lv.n);
  hud.meter.set(0, { mark: markOf(lv) });
  hud.timer.set(lv.timeLimitMs, lv.timeLimitMs);
  session.state.turn.number = lv.n;
  // What the level asks, before its board is shown.
  stage.className = 'pz-stage';
  stage.replaceChildren();
  const b = briefing(lv);
  me.brief = tally(stage, { title: b.title, subtitle: b.subtitle, extra: h('div', { class: 'pz-brief' }, b.lines), button: t('Ready ▶') });
  if ((await me.brief.done) === false || playing !== me) return;
  me.brief = null;
  // (The level's name - "Diagonal", "Fat cross"... - over the board, and
  // with several rectangles to make, which one this is.)
  me.tag = h('div', { class: 'pz-level-tag' });
  stage.replaceChildren(view.el, me.tag);
  showTag(me);
  stage.classList.toggle('pz-tagged', !me.tag.hidden);
  stage.classList.add('pz-waiting');
  fitBoard();
  const cd = countdown(stage, { ms: lv.countdownMs });
  me.countdown = cd;
  if (!(await cd.done) || playing !== me) return;
  stage.classList.remove('pz-waiting');
  // DisaPEAr: the board for revealMs, then every square under a '?' (the
  // clock starts then).
  if (lv.kind === 'memory') {
    const until = now() + lv.revealMs;
    await new Promise((done) => {
      me.loop = frameLoop((tm) => {
        showTag(me, until - tm);
        if (tm >= until) { me.loop.stop(); done(); }
      }).start();
    });
    if (playing !== me) return;
    view.cover(true);
    showTag(me);
  }
  me.goAt = now();
  me.loop = frameLoop((tm) => {
    const left = lv.timeLimitMs - (tm - me.goAt);
    hud.timer.set(left, lv.timeLimitMs);
    if (left <= 0 && !me.round.done) { me.round.timeout(); draw(); endLevel(); }
  }).start();
  bindPointer(me);
}

// memoLeft: the time left to remember a DisaPEAr board.
function showTag(me, memoLeft = null) {
  const { lv, round } = me;
  const parts = [lv.spec.name, hasVariants() || lv.rects > 1 ? lv.variant.name : ''];
  if (lv.kind === 'path') {
    parts.push(!round.route.length ? t('start on the ring') : round.open ? t('{n} taken · the flag is open!', { n: round.selected }) : t('{n} of {target}', { n: round.selected, target: lv.target }));
  } else if (lv.kind === 'exact') {
    parts.push(t('{n} of exactly {of}', { n: round.selected, of: lv.exact }));
  } else if (lv.variant.values) {
    parts.push(t('{n} of {target}', { n: round.selected, target: lv.target }));
  } else if (lv.kind === 'memory') {
    parts.push(memoLeft != null
      ? t('remember! {s}', { s: (Math.max(0, memoLeft) / 1000).toFixed(1) })
      : t('{n} of {of} found', { n: round.found.length, of: lv.best.count }));
  } else if (lv.rects > 1) {
    parts.push(t('rectangle {n} of {of}', { n: Math.min(lv.rects, round.fixed.length + (round.done ? 0 : 1)), of: lv.rects }));
    if (lv.kind === 'slip') parts.push(t('{n} of {target}', { n: round.selected, target: lv.target }));
  } else if (lv.blasts && round.blastsLeft > 0 && round.phase === 'ready') {
    parts.push(t('tap a {tile} to blow it up', { tile: tileName(badTile()) }));
  }
  const text = parts.filter(Boolean).join(' · ');
  me.tag.textContent = text;
  me.tag.hidden = !text;
}

// The target as a % of the meter (the plate, or the best when the level
// counts something else), for the meter's line.
const meterMax = (lv) => lv.meterMax || lv.board.live;
const markOf = (lv) => (lv.target && meterMax(lv) ? (100 * lv.target) / meterMax(lv) : null);

// A level's briefing: { title, subtitle, lines }. Its target, which try this
// is, and the lives left; level rule variants will add their lines here.
function briefing(lv) {
  const lines = [];
  // The rule variant (when the puzzle has more than one): its name, and the
  // first two times this player meets it in a game (always in practice and
  // test runs), what it asks and a little animation of the moves.
  if (hasVariants() || lv.rects > 1) {
    const id = lv.variant.id || '';
    // (A retry shows what its first try did.)
    if (seen && !lv.attempt) seen[id] = (seen[id] || 0) + 1;
    if (seen && !lv.attempt) setSeenKinds(run.name, seen);
    const k = seen ? seen[id] || 1 : 0; // the how-manyth level of this kind
    const full = !seen || k <= SHOW_RULES;
    const name = h('b', { class: 'pz-variant-name' }, lv.variant.name || '');
    lines.push(full
      ? h('div', { class: `pz-brief-variant pz-brief-${demoKind(lv.variant)}` },
        variantDemo(lv.variant, P()),
        h('div', {}, name, seen && k === 1 && !lv.variant.base ? h('span', { class: 'pz-new' }, t('New!')) : null,
          h('p', {}, variantRules(lv.variant, { ms: lv.timeLimitMs, n: lv.best.count }))))
      : h('div', { class: 'pz-brief-variant pz-brief-short' }, name));
  }
  if (lv.kind === 'memory') {
    // (Every target must be found: no separate target line.)
  } else if (lv.kind === 'exact') {
    lines.push(h('p', { class: 'pz-brief-target' }, tn(lv.exact, 'Take exactly {n} square', 'Take exactly {n} squares', { n: lv.exact })));
    lines.push(h('p', { class: 'pz-muted' }, t('No more, no less.')));
  } else if (lv.kind === 'slip' && lv.target) {
    lines.push(h('p', { class: 'pz-brief-target' }, tn(lv.target, 'Take at least {n} square', 'Take at least {n} squares', { n: lv.target })));
    lines.push(h('p', { class: 'pz-muted' }, t('{pct}% of the most {n} rectangles can take, one after another.', { pct: Math.round(lv.share * 100), n: lv.rects })));
  } else if (lv.kind === 'path' && lv.target) {
    lines.push(h('p', { class: 'pz-brief-target' }, tn(lv.target, 'Take at least {n} square', 'Take at least {n} squares', { n: lv.target })));
    lines.push(h('p', { class: 'pz-muted' }, t('{pct}% of the longest path there is on this plate.', { pct: Math.round(lv.share * 100) })));
  } else if (lv.variant.values && lv.target) {
    const tile = tileName(onlyTile(lv.variant));
    lines.push(h('p', { class: 'pz-brief-target' }, tn(lv.target, 'Catch at least {n} {tile}', 'Catch at least {n} {tile}s', { n: lv.target, tile })));
    lines.push(h('p', { class: 'pz-muted' }, t('{pct}% of the most one rectangle could catch on this plate.', { pct: Math.round(lv.share * 100) })));
  } else if (lv.target) {
    const pct = Math.round(lv.share * 100);
    lines.push(h('p', { class: 'pz-brief-target' }, tn(lv.target, 'Take at least {n} square', 'Take at least {n} squares', { n: lv.target })));
    lines.push(h('p', { class: 'pz-muted' }, lv.rects > 1
      ? t('{pct}% of the most {n} rectangles could take on this plate.', { pct, n: lv.rects })
      : t('{pct}% of the biggest rectangle on this plate.', { pct })));
  }
  if (lv.retry) lines.push(h('p', {}, t('Another go for 5 stars, on a new plate. This score replaces your first one.')));
  else if (lv.attempt) lines.push(h('p', {}, t('Try {n}, on a new plate.', { n: lv.attempt + 1 })));
  if (P().lives > 1 && !run.practice) lines.push(h('p', { class: 'pz-brief-lives' }, '♥'.repeat(run.lives), ' ', tn(run.lives, '{n} life left', '{n} lives left')));
  if (run.practice) return { title: t('Practice: round {n} of {of}', { n: run.levels.length + 1, of: run.practice.rounds }), subtitle: lv.spec.name || '', lines };
  return { title: t('Level {n}', { n: lv.n }), subtitle: lv.spec.name || '', lines };
}

// ---------------------------------------------------------------- input
function bindPointer(me) {
  const el = me.view.el;
  const at = (e) => me.view.toCell(e.clientX, e.clientY);
  // (With several rectangles, a 4th number says which one's drag it is.)
  const sample = (p, force = false) => {
    const tm = now() - me.goAt;
    const k = me.round.fixed?.length || 0;
    if (me.path.length < PATH_MAX * (me.lv.kind === 'path' ? 5 : me.lv.rects || 1) && (force || tm - me.lastPathAt >= PATH_MS)) {
      const pt = [Math.round(tm), Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100];
      if (k) pt.push(k);
      me.path.push(pt);
      me.lastPathAt = tm;
    }
  };
  el.addEventListener('pointerdown', (e) => {
    if (me.ended || me.round.phase !== 'ready') return;
    const p = at(e);
    if (!me.round.down(p)) return;
    e.preventDefault();
    el.setPointerCapture?.(e.pointerId);
    me.pointerId = e.pointerId;
    if (me.downAt == null) me.downAt = now();
    sample(p, true);
    draw();
    if (me.round.done) endLevel();
  });
  el.addEventListener('pointermove', (e) => {
    if (me.ended || e.pointerId !== me.pointerId || me.round.phase !== 'dragging') return;
    // Every point the device saw since the last frame: a quick flick can
    // cross a sprout between two frames.
    const evs = e.getCoalescedEvents?.() || [];
    for (const ev of evs.length ? evs : [e]) {
      const p = at(ev);
      me.round.move(p);
      sample(p);
      if (me.round.done) break;
    }
    draw();
    if (me.round.done) endLevel();
  });
  const up = (e) => {
    if (me.ended || e.pointerId !== me.pointerId) return;
    me.round.up();
    draw();
    // (With rectangles still to make, the next press starts one.)
    if (me.round.done) endLevel();
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

function draw() {
  const { round, view, lv } = playing;
  const state = round.phase === 'failed' ? 'failed' : round.phase === 'locked' ? 'locked' : 'live';
  if (lv.kind === 'memory') {
    const shown = playing.shown || (playing.shown = new Set());
    const fresh = round.found.filter((i) => !shown.has(i));
    fresh.forEach((i) => shown.add(i));
    view.reveal(fresh);
    if (round.phase === 'failed') { view.reveal(round.hits.map((c) => c.i), 'pz-hidden'); view.hits(round.hits); }
    if (playing.tag) showTag(playing);
    hud.meter.set(lv.best.count ? (100 * round.selected) / lv.best.count : 0, { state, mark: null });
    return;
  }
  if (lv.kind === 'path') {
    view.path(round.route, state);
    view.ends(lv.ends.start, lv.ends.end, { open: round.open });
    if (round.phase === 'failed') view.hits(round.hits);
    if (playing.tag) showTag(playing);
    hud.meter.set((100 * round.selected) / meterMax(lv), { state, mark: markOf(lv) });
    return;
  }
  if (round.blasts?.length) view.blasts(round.blasts, { word: t('BOOM!') });
  // SlipPEAry: the squares just taken cleared, the tiles above sliding down.
  if (lv.kind === 'slip') {
    const seen = playing.falls || 0;
    for (const f of round.falls.slice(seen)) view.fall(f);
    playing.falls = round.falls.length;
  }
  view.select(round.rect, state);
  view.rects(lv.kind === 'slip' ? [] : (round.rects || []).filter((r) => r !== round.rect));
  if (playing.tag) showTag(playing);
  view.band(round.phase === 'dragging' ? round.band() : null);
  view.pieces(round.taken, round.phase === 'dragging' ? round.touched : []);
  if (round.phase === 'failed') view.hits(round.hits);
  // (ExactliPEA: past the number goes red.)
  const over = lv.kind === 'exact' && round.selected > lv.exact && state === 'live' ? 'over' : state;
  hud.meter.set(meterMax(lv) ? (100 * round.selected) / meterMax(lv) : 0, { state: over, mark: markOf(lv) });
}

// ---------------------------------------------------------------- a level's end
async function endLevel() {
  const me = playing;
  if (!me || me.ended) return;
  me.ended = true;
  me.loop?.stop();
  const tm = now();
  const usedMs = Math.min(me.lv.timeLimitMs, tm - me.goAt);
  const before = run.total;
  const rec = finishLevel(project, run, me.lv, me.round, {
    usedMs,
    reactionMs: me.downAt == null ? null : me.downAt - me.goAt,
    path: me.path,
  });
  hud.timer.set(me.lv.timeLimitMs - usedMs, me.lv.timeLimitMs);
  save();
  if (rec.passed) {
    // The biggest rectangle there was (dashed), for a moment before the tally.
    // (SlipPEAry's plate has slid since: its best is not drawn on it.)
    const missed = me.lv.kind !== 'slip' && (bestMarks(rec).length || rec.bestRoute?.length) && rec.selected < rec.best;
    if (missed) showBest(me, rec);
    const reached = P().highScores.milestones.filter((m) => before < m && run.total >= m);
    hud.total.set(run.total);
    showLives();
    // The best there was: PERFECT! over the board.
    const st = stampOf(rec, me.lv.kind);
    if (st) { stamp(st); confetti({ colours: [P().look.accent, ...targets().map((x) => x.color)] }); }
    await new Promise((r) => setTimeout(r, st ? 1300 : missed ? 900 : 350));
    const B = rec.bonus;
    const retryable = canRetry(run, rec);
    const tl = tally(stage, {
      title: run.practice ? t('Round {n} cleared!', { n: rec.round }) : t('Level {n} cleared!', { n: rec.n }),
      // (A happy pea gives a good result, a sad sprout a poor one.)
      mascot: mascotFor(P(), rec.stars >= 4 || st ? 'happy' : rec.stars <= 2 ? 'sad' : ''),
      rows: [
        // (Scored on the share of the biggest rectangle, or of the whole board.)
        me.lv.kind === 'memory'
          ? { label: t('Found all {n}', { n: rec.best }), value: rec.bestPct, suffix: '%', format: (x) => Number(x).toFixed(0) }
          : me.lv.kind === 'exact'
          ? { label: t('Exactly {n}!', { n: rec.exact }), value: rec.bestPct, suffix: '%', format: (x) => Number(x).toFixed(0) }
          : me.lv.variant.values
          ? { label: t('{n} of a possible {best}', { n: rec.selected, best: rec.best }), value: rec.bestPct, suffix: '%', format: (x) => Number(x).toFixed(0) }
          : /\bbestPct\b/.test(P().scoring.formula)
          ? { label: t('{n} of a possible {best} squares', { n: rec.selected, best: rec.best }), value: rec.bestPct, suffix: '%', format: (x) => Number(x).toFixed(0) }
          : { label: tn(rec.selected, '{n} square taken', '{n} squares taken'), value: rec.gridPct, suffix: '%', format: (x) => Number(x).toFixed(0) },
        { label: t('Time left'), value: rec.timePct, suffix: '%', format: (x) => Number(x).toFixed(0) },
        ...(B ? [{ label: t('Points'), value: rec.points, prefix: '+' }] : []),
        ...(B?.best ? [{ label: { memory: t('All found bonus'), exact: t('Exact bonus'), path: t('Best path bonus') }[me.lv.kind] || t('Biggest rectangle bonus'), value: B.best, prefix: '+', cls: 'pz-bonus' }] : []),
        ...(B?.streak ? [{ label: t('{n} in a row!', { n: rec.streak }), value: B.streak, prefix: '+', cls: 'pz-bonus' }] : []),
      ],
      result: { label: t('Level score'), value: rec.points + (B?.total || 0), prefix: '+' },
      total: { label: t('Total'), from: before, to: run.total },
      extra: h('div', { class: 'pz-tally-extra' },
        rec.stars ? starRow(rec.stars, { small: true }) : null,
        // (5 stars: a part of a bonus life, or a whole one.)
        rec.extraLife ? h('p', { class: 'pz-milestone pz-bonus-life' }, '♥ ', t('A bonus life!'))
          : rec.lifeParts ? h('p', { class: 'pz-bonus-part' }, '♥ ', t('{n} of {of} towards a bonus life', { n: rec.lifeParts, of: P().extraLife.every }))
          : rec.lifePartsLost ? h('p', { class: 'pz-muted' }, t('Fewer than 5 stars: the run towards a bonus life starts again.')) : null,
        // (Fewer than 5 stars: another go, for more.)
        retryable ? h('p', { class: 'pz-muted' }, t('Another go is on a new plate and replaces this score. Missing the target costs a life.')) : null,
        rec.target && !['memory', 'exact'].includes(me.lv.kind) ? h('p', { class: 'pz-muted' }, t('Target {n}: made it!', { n: rec.target })) : null,
        me.lv.kind === 'path' ? h('p', { class: 'pz-muted' }, rec.selected >= rec.best
          ? t('Perfect: the longest path there was!')
          : t('The longest path took {n} (dashed).', { n: rec.best })) : null,
        me.lv.variant.values && rec.best ? h('p', { class: 'pz-muted' }, rec.selected >= rec.best
          ? t('Perfect: the biggest rectangle there was!')
          : t('The most one rectangle could catch: {n} (dashed).', { n: rec.best })) : null,
        rec.best && ['sweep', 'slip'].includes(me.lv.kind) && !me.lv.variant.values ? h('p', { class: 'pz-muted' }, rec.selected >= rec.best
          ? (rec.rects ? t('Perfect: as much as {n} rectangles could take!', { n: rec.rects.length }) : t('Perfect: the biggest rectangle there was!'))
          : (rec.rects ? t('The most {k} rectangles could take: {n} squares (dashed).', { n: rec.best, k: rec.rects.length }) : t('The biggest possible: {n} squares (dashed).', { n: rec.best }))) : null,
        reached.map((m) => h('p', { class: 'pz-milestone' }, t('{n} points reached in {time}!', { n: m, time: fmtDuration(run.reach[m]) })))),
      button: run.status === 'complete' ? t('Finish') : run.practice ? t('Next round ▶') : t('Next level ▶'),
      buttons: retryable ? [{ label: t('Next level ▶'), value: 'next', kind: 'primary' }, { label: t('Try again for 5 stars ↻'), value: 'retry' }] : null,
    });
    if (reached.length || (rec.selected >= rec.best && !st)) confetti({ colours: [P().look.accent, ...targets().map((x) => x.color)] });
    const choice = await tl.done;
    if (playing !== me) return;
    if (run.status === 'complete') return endRun();
    if (choice === 'retry' && retryLevel(project, run)) {
      save();
      hud.total.set(run.total);
      showLives();
    }
    playLevel();
  } else {
    stage.classList.add(`pz-lost-${rec.reason}`);
    showLives();
    // Short of the target: show what was there to take.
    if (rec.reason === 'short' || rec.reason === 'exact' || (me.lv.kind === 'path' && rec.reason === 'timeout')) showBest(me, rec);
    // DisaPEAr: where they all were.
    if (me.lv.kind === 'memory') {
      me.view.cover(false);
      me.view.hits(rec.hits.map((i) => me.lv.board.cells[i]));
      me.lv.board.cells.filter((c) => c.tile === P().fill && !rec.found.includes(c.i)).forEach((c) => me.view.mark({ x0: c.x, y0: c.y, x1: c.x, y1: c.y }));
    }
    await new Promise((r) => setTimeout(r, rec.reason === 'forbidden' ? 1100 : rec.reason === 'short' || rec.reason === 'exact' || me.lv.kind === 'path' ? 900 : 600));
    if (playing !== me) return;
    if (run.status !== 'playing' && !run.practice) return endRun(rec);
    // A life lost: the same level again, on a new plate. (Practice: the next round.)
    const tl = tally(stage, {
      title: lostTitle(rec, me.lv.board),
      subtitle: run.practice ? '' : tn(run.lives, 'You have {n} life left.', 'You have {n} lives left.'),
      tone: 'bad',
      mascot: mascotFor(P(), 'crying'),
      extra: h('div', { class: 'pz-tally-extra' },
        rec.reason === 'short' ? h('p', { class: 'pz-muted' }, rec.rects
          ? t('You took {n}; the target was {target} (the most {k} rectangles could take, dashed: {best}).', { n: rec.selected, target: rec.target, best: rec.best, k: rec.rects.length })
          : t('You took {n}; the target was {target} (the biggest possible, dashed: {best}).', { n: rec.selected, target: rec.target, best: rec.best })) : null,
        rec.reason === 'timeout' && me.lv.rects > 1 ? h('p', { class: 'pz-muted' }, t('{n} of {of} rectangles made.', { n: me.round.fixed.length, of: me.lv.rects })) : null,
        rec.reason === 'exact' ? h('p', { class: 'pz-muted' }, t('You took {n}; it had to be exactly {target}. One way to do it is dashed.', { n: rec.selected, target: rec.exact })) : null,
        rec.reason === 'timeout' && me.lv.kind === 'path' ? h('p', { class: 'pz-muted' }, t('Your path took {n} of the {target} needed. The longest path is dashed.', { n: rec.selected, target: rec.target })) : null,
        me.lv.kind === 'memory' ? h('p', { class: 'pz-muted' }, t('{n} of {of} found (the others are dashed).', { n: rec.selected, of: rec.best })) : null),
      button: run.practice ? (run.status === 'complete' ? t('Finish') : t('Next round ▶')) : t('Try again ▶'),
    });
    await tl.done;
    if (playing !== me) return;
    if (run.status === 'complete') return endRun();
    playLevel();
  }
}

// 1-5 stars, lighting up one by one.
function starRow(n, { small = false } = {}) {
  return h('div', { class: `pz-stars${small ? ' pz-stars-small' : ''}`, role: 'img', 'aria-label': tn(n, '{n} star out of 5', '{n} stars out of 5') },
    Array.from({ length: 5 }, (_, i) => h('span', { class: `pz-star${i < n ? ' pz-star-on' : ''}`, style: { animationDelay: `${0.35 + i * 0.18}s` }, 'aria-hidden': 'true' }, '★')));
}

// A big word over the board for a moment: PERFECT! (the best there was, or
// more), EXACT! or ALL FOUND!
function stamp(kind) {
  const text = { perfect: t('PERFECT!'), exact: t('EXACT!'), found: t('ALL FOUND!') }[kind];
  if (!text || !stage) return;
  const el = h('div', { class: `pz-stamp pz-stamp-${kind}`, role: 'status' }, h('span', {}, text));
  stage.append(el);
  setTimeout(() => el.remove(), 1600);
}

// The best there was, dashed (and for TorPEAdo, the tile to blow up).
function showBest(me, rec) {
  bestMarks(rec).forEach((r) => me.view.mark(r));
  if (rec.bestRoute) me.view.route(rec.bestRoute);
  const b = rec.bestBlast != null ? me.lv.board.cells[rec.bestBlast] : null;
  if (b && !(rec.blasts || []).includes(rec.bestBlast)) {
    const p = b.piece != null ? me.lv.board.pieces[b.piece] : null;
    me.view.mark(p ? { x0: p.x, y0: p.y, x1: p.x + p.w - 1, y1: p.y + p.h - 1 } : { x0: b.x, y0: b.y, x1: b.x, y1: b.y }, 'pz-best pz-best-blast');
  }
}

function lostTitle(rec, board) {
  if (!rec) return t('Game over');
  if (rec.reason === 'forbidden') {
    // (The forbidden tile that was taken.)
    const tile = tileOf(board?.cells[rec.hits?.[0]]?.tile)?.name || forbidden()[0]?.name || '';
    return t('Oh no, a {tile}!', { tile });
  }
  if (rec.reason === 'timeout') return t("Time's up!");
  if (rec.reason === 'short') return t('Short of the target!');
  if (rec.reason === 'exact') return t('Not exactly {n}!', { n: rec.exact });
  return t('Nothing taken!');
}

async function endRun(rec = null) {
  if (run.practice) return endPractice();
  const me = playing;
  // (Test runs, and runs that cleared nothing, stay off the high scores.)
  const entry = run.test || !levelsCleared(run) ? null : runEntry(run, { sid: session.id });
  session.state.status = 'ended';
  session.state.result = { total: run.total, levels: levelsCleared(run), end: run.end };
  if (entry) session.scores = [entry];
  // A finished game: the next one starts further on.
  if (!run.test) setGamesFinished(run.name, (gamesFinished()[nameKey(run.name)] || 0) + 1);
  await save(true);
  if (entry) {
    scores = keepScores(scores, [entry]);
    api.keepLocalPuzzleScores(pid, scores);
  }
  const place = entry ? placings(scores, entry.id, P().highScores.milestones) : null;
  const best = place && (place.score === 1 || place.level === 1 || Object.values(place.fastest).includes(1));
  if (best) confetti({ colours: [P().look.accent, '#ffffff', ...targets().map((x) => x.color)] });
  const done = run.end === 'complete';
  const tl = tally(stage || app, {
    title: done ? t('All levels cleared!') : lostTitle(rec, me?.lv.board),
    subtitle: done ? '' : P().lives > 1 ? t('No lives left. You keep your score.') : t('You keep the score from before this level.'),
    tone: done ? 'good' : 'bad',
    mascot: mascotFor(P(), done || run.rating?.stars >= 4 ? 'happy' : run.rating?.stars <= 2 ? 'crying' : ''),
    rows: [
      { label: t('Levels cleared'), value: run.levels.filter((l) => l.passed && !l.retried).length },
      { label: t('Play time'), value: Math.round(run.playMs / 100), format: (x) => fmtDuration(x * 100) },
    ],
    total: { label: t('Final score'), from: 0, to: run.total },
    extra: h('div', { class: 'pz-tally-extra' },
      run.rating ? h('div', { class: 'pz-rating' }, h('p', { class: 'pz-muted' }, t('Your rating for this game')), starRow(run.rating.stars),
        h('p', { class: 'pz-muted small' }, t('{pct}% of the best there was, over {n} tries.', { pct: Math.round(run.rating.grade), n: run.levels.filter((l) => !l.retried).length }))) : null,
      best ? h('p', { class: 'pz-milestone' }, t('A new best!')) : null,
      place?.score ? h('p', { class: 'pz-muted' }, t('{place} on the high scores.', { place: ordinal(place.score) })) : null,
      run.test ? h('p', { class: 'pz-muted' }, t('Test run: not on the high scores.')) : null,
      !run.test && startLevelFor(run.name) > run.startLevel ? h('p', { class: 'pz-muted' }, t('Your next game starts at level {n}.', { n: startLevelFor(run.name) })) : null),
    buttons: [{ label: t('Play again'), value: 'again', kind: 'primary' }, { label: t('Menu'), value: 'menu' }],
  });
  const goMenu = (await tl.done) === 'menu';
  if (playing !== me && playing) return;
  playing = null;
  if (goMenu) { await loadScores(); scores = entry ? keepScores(scores, [entry]) : scores; welcome(); return; }
  startRun(run.name);
}

// The end of a few practice rounds: how they went, and again or the menu.
async function endPractice() {
  const me = playing;
  session.state.status = 'ended';
  session.state.result = { total: run.total, levels: levelsCleared(run), end: run.end };
  save(true);
  const v = P().variants.find((x) => x.id === run.practice.variant);
  const cleared = run.levels.filter((l) => l.passed).length;
  const good = cleared === run.levels.length;
  const tl = tally(stage || app, {
    title: t('Practice over'),
    subtitle: v?.name || '',
    tone: good ? 'good' : 'bad',
    mascot: mascotFor(P(), good || run.rating?.stars >= 4 ? 'happy' : cleared ? '' : 'sad'),
    rows: [{ label: t('Rounds cleared'), value: cleared, format: (x) => `${x} / ${run.levels.length}` }],
    extra: h('div', { class: 'pz-tally-extra' },
      run.rating ? h('div', { class: 'pz-rating' }, starRow(run.rating.stars)) : null,
      h('p', { class: 'pz-muted' }, t('Practice is not on the high scores.'))),
    buttons: [{ label: t('Practise again'), value: 'again', kind: 'primary' }, { label: t('Menu'), value: 'menu' }],
  });
  const again = (await tl.done) === 'again';
  if (playing !== me && playing) return;
  playing = null;
  if (again) startRun(run.name, { practice: run.practice });
  else welcome();
}

function stopPlaying() {
  if (!playing) return;
  playing.loop?.stop();
  playing.countdown?.cancel();
  playing.brief?.close(false);
  playing.ended = true;
  playing = null;
}

async function quit() {
  if (!run) return welcome();
  if (run.status === 'playing') {
    run.status = 'over';
    run.end = 'quit';
    session.state.status = 'ended';
    session.state.result = { total: run.total, levels: levelsCleared(run), end: 'quit' };
    save(true);
  }
  stopPlaying();
  welcome();
}

// ---------------------------------------------------------------- saving
let saving = Promise.resolve();
function save(wait = false) {
  if (!session) return Promise.resolve();
  session.run = run;
  const copy = JSON.parse(JSON.stringify(session));
  saving = saving.then(() => api.saveSession(raw.id, copy)).catch((e) => console.warn('save failed', e));
  return wait ? saving : Promise.resolve();
}

preloadArt();
boot();
