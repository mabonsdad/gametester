// Test bench views for puzzle projects:
//   renderPuzzleEditor  #/p/<id>/levels  the puzzle as data: mechanic, timing,
//                       tiles, levels, endless levels, scoring and look, with
//                       a live board preview and a difficulty curve
//   renderPuzzleTests   #/p/<id>/tests   how real players got on: a level
//                       funnel, replays of every level, high scores, share links
import * as api from '../api.js';
import { confirmDialog, debounce, field, fmtTime, h, modal, toast } from '../ui.js';
import { SURPRISES, blankLevel, firstLevelOf, levelSeed, normalizeLevel, normalizePuzzle, ROLES, SEED_MODES, levelSpec, timeLimitOf, uprightSpec, variantPuzzle } from '../puzzle/model.js';
import { MECHANICS, mechanicOf } from '../puzzle/mechanics/index.js';
import { PLACEMENTS, SHAPES, createBoard, slipped } from '../puzzle/board.js';
import { ICONS, iconFor, s } from '../puzzle/icons.js';
import { boardView } from '../puzzle/render.js';
import { SCORE_VARS, checkFormula, levelPoints, scoreVars } from '../puzzle/scoring.js';
import { analyseLevels, playtestInsights } from '../puzzle/analysis.js';
import { bestMarks, solveLevel, variantSpec } from '../puzzle/run.js';
import { scoreTables } from '../puzzle/scores.js';
import { scoreTabs } from '../widgets/scoretable.js';
import { fmtDuration } from '../widgets/loop.js';
import { randomSeed } from '../puzzle/rng.js';
import { isGreed, updateFromGreed } from '../puzzle/samples.js';
import { sharePanel } from './share.js';

const pct = (x) => `${Math.round(x)}%`;
const secs = (ms) => (ms == null ? '' : `${(ms / 1000).toFixed(ms % 1000 ? 1 : 0)} s`);
// The puzzle as the game will read it (inputs may hold half-typed values).
const clean = (project) => normalizePuzzle(JSON.parse(JSON.stringify(project.puzzle)));

function tileIcon(tile, size = 26) {
  // (A big tile at its shape, lying down.)
  const w = Math.max(tile.w || 1, tile.h || 1);
  const hh = Math.min(tile.w || 1, tile.h || 1);
  return s('svg', { viewBox: `${-w / 2} ${-hh / 2} ${w} ${hh}`, width: Math.round((size * w) / hh), height: size, class: 'pz-ed-icon' }, iconFor(tile, { w, h: hh }));
}
// The faces a level's sprouts wear: scared on a TorPEAdo one.
const moodOf = (pz, spec) => ((pz.variants || []).find((v) => v.id === spec.variant)?.blasts ? 'scared' : '');
const ROTATIONS = { 0: 'Straight', 45: 'Diagonal (45°)', 90: 'On its side (90°)' };

// ================================================================ editor
export async function renderPuzzleEditor(root, ctx) {
  const project = ctx.project;
  const preview = { level: 1, seed: 12345, best: true, upright: false };
  const left = h('div', { class: 'pz-ed-forms' });
  const right = h('div', { class: 'pz-ed-side' });
  root.append(h('div', { class: 'page wide' },
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Puzzle & levels'),
        h('p', { class: 'muted' }, 'The game as data: its core mechanic, tiles, levels and scoring. The preview and difficulty curve update as you edit.')),
      h('div', { class: 'row gap' },
        h('a', { class: 'btn primary', href: `puzzle.html#p=${project.id}`, target: '_blank', rel: 'noopener' }, 'Play ↗'))),
    h('div', { class: 'pz-ed' }, left, right)));

  const P = () => project.puzzle;
  const changed = () => { ctx.changed(); refreshSide(); };
  // Structural changes (tiles, levels added/removed): tidy the data and redraw the forms.
  const rebuild = () => { project.puzzle = normalizePuzzle(project.puzzle); ctx.changed(); drawForms(); refreshSide(); };

  const text = (obj, key, attrs = {}) => h('input', { type: 'text', value: obj[key] ?? '', ...attrs, oninput: (e) => { obj[key] = e.target.value; changed(); } });
  const area = (obj, key, rows = 2) => h('textarea', { rows, value: obj[key] ?? '', oninput: (e) => { obj[key] = e.target.value; changed(); } });
  const number = (obj, key, { scale = 1, blank, cls = 'narrow', ...attrs } = {}) => h('input', {
    type: 'number', class: cls, value: obj[key] == null ? '' : Math.round((obj[key] / scale) * 1000) / 1000, ...attrs,
    oninput: (e) => { obj[key] = e.target.value === '' ? (blank === undefined ? 0 : blank) : Number(e.target.value) * scale; changed(); },
  });
  const select = (obj, key, choices, onChange = changed) => h('select', { onchange: (e) => { obj[key] = e.target.value; onChange(); } },
    Object.entries(choices).map(([v, label]) => h('option', { value: v, selected: String(obj[key]) === v }, typeof label === 'string' ? label : label.label)));
  const check = (obj, key, label) => h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: !!obj[key], onchange: (e) => { obj[key] = e.target.checked; changed(); } }), ` ${label}`);

  function drawForms() {
    left.replaceChildren(gamePanel(), mechanicPanel(), tilesPanel(), levelsPanel(), endlessPanel(), specialsPanel(), variantsPanel(), scoringPanel());
  }

  function gamePanel() {
    const R = project.rules;
    return h('section', { class: 'panel' },
      h('h2', {}, 'Game'),
      isGreed(project) ? greedUpdateRow() : null,
      h('div', { class: 'grid-2' }, field('Name', text(project, 'name')), field('Description', text(project, 'description'))),
      field('Intro (shown first)', area(R, 'intro')),
      field('How to play', area(R, 'overview', 3)),
      h('div', { class: 'grid-2' }, field('Aim', area(R, 'objective')), field('Scoring', area(R, 'scoring'))),
      field('The end', area(R, 'endGame')));
  }

  // A saved Greed project keeps its own settings: this brings in the
  // sample's latest rules text, times and kinds of level.
  function greedUpdateRow() {
    const pending = updateFromGreed(JSON.parse(JSON.stringify(project)));
    const go = async () => {
      if (!(await confirmDialog('Update to the latest Greed?', `This changes: ${pending.join('; ')}. Tiles, levels, look, scoring and high scores stay as they are.`, 'Update'))) return;
      updateFromGreed(project);
      rebuild();
      toast('Greed updated');
    };
    return h('div', { class: 'row gap wrap' }, pending.length
      ? [h('button', { class: 'btn primary small', onclick: go }, 'Update to the latest Greed…'), h('span', { class: 'muted small' }, `${pending.length} change${pending.length > 1 ? 's' : ''}: ${pending.join('; ')}`)]
      : h('span', { class: 'muted small' }, 'Up to date with the latest Greed sample.'));
  }

  function mechanicPanel() {
    const pz = P();
    const m = mechanicOf(pz);
    const opts = pz.mechanicOptions;
    const summary = h('p', { class: 'muted small' }, m.describe({ ...opts }));
    const optField = ([k, o]) => {
      const set = (v) => { opts[k] = v; summary.textContent = m.describe({ ...opts }); changed(); };
      if (o.type === 'bool') return h('label', { class: 'inline', title: o.hint || '' }, h('input', { type: 'checkbox', checked: !!opts[k], onchange: (e) => set(e.target.checked) }), ` ${o.label}`);
      if (o.type === 'select') return field(o.label, h('select', { onchange: (e) => set(e.target.value) }, Object.entries(o.choices).map(([v, l]) => h('option', { value: v, selected: opts[k] === v }, l))), o.hint);
      return field(o.label, h('input', { type: 'number', class: 'narrow', min: o.min, max: o.max, step: o.step, value: opts[k], oninput: (e) => set(Number(e.target.value)) }), o.hint);
    };
    return h('section', { class: 'panel' },
      h('h2', {}, 'Mechanic & timing'),
      field('Core mechanic', select(pz, 'mechanic', Object.fromEntries(Object.values(MECHANICS).filter((x) => x.id !== 'memoryTap').map((x) => [x.id, x.label])), rebuild)),
      h('div', { class: 'grid-2' }, Object.entries(m.options || {}).map(optField)),
      summary,
      h('div', { class: 'grid-3' },
        field('Countdown before each level (s)', number(pz.timing, 'countdownMs', { scale: 1000, step: 0.5, min: 0 })),
        field('Time limit (s)', number(pz.timing, 'timeLimitMs', { scale: 1000, step: 0.5, min: 0.5 }), 'Levels can set their own.'),
        field('Boards', select(pz, 'seeds', SEED_MODES))),
      pz.seeds !== 'random' ? field('Board seed', number(pz, 'seed', { step: 1 }), 'Change it for a new set of boards.') : null);
  }

  function tilesPanel() {
    const pz = P();
    const rows = pz.tiles.map((tile, i) => h('tr', {},
      h('td', {}, tileIcon(tile)),
      h('td', {}, h('input', { type: 'text', value: tile.id, class: 'narrow', title: 'An id used in levels (letters and numbers)', onchange: (e) => {
        const id = e.target.value.trim().replace(/[^\w-]/g, '') || tile.id;
        for (const l of pz.levels) if (l.counts[tile.id] != null) { l.counts[id] = l.counts[tile.id]; delete l.counts[tile.id]; }
        if (pz.fill === tile.id) pz.fill = id;
        tile.id = id;
        rebuild();
      } })),
      h('td', {}, text(tile, 'name')),
      h('td', {}, select(tile, 'role', ROLES, rebuild)),
      h('td', {}, select(tile, 'icon', Object.fromEntries(Object.entries(ICONS).map(([k, v]) => [k, v.label])), rebuild),
        tile.icon === 'emoji' ? h('input', { type: 'text', class: 'narrow', value: tile.emoji, placeholder: '🍓', oninput: (e) => { tile.emoji = e.target.value; changed(); } }) : null),
      h('td', {}, h('input', { type: 'color', value: tile.color, oninput: (e) => { tile.color = e.target.value; changed(); }, onchange: rebuild })),
      h('td', {}, number(tile, 'size', { step: 0.02, min: 0.2, max: 1 })),
      h('td', { class: 'nowrap', title: 'Squares it covers: bigger than 1 × 1 makes a big tile, taken whole' },
        tile.id === pz.fill ? '1 × 1' : [number(tile, 'w', { min: 1, max: 4, step: 1, cls: 'tiny', onchange: rebuild }), ' × ', number(tile, 'h', { min: 1, max: 4, step: 1, cls: 'tiny', onchange: rebuild })]),
      h('td', { title: 'What it scores, in squares (blank: one per square it covers)' }, tile.role === 'target' ? number(tile, 'value', { min: 0, step: 1, blank: null, cls: 'tiny', placeholder: String((tile.w || 1) * (tile.h || 1)) }) : null),
      h('td', { title: 'May be placed on its side' }, (tile.w || 1) !== (tile.h || 1) ? h('input', { type: 'checkbox', checked: !!tile.turn, onchange: (e) => { tile.turn = e.target.checked; changed(); } }) : null),
      h('td', {}, pz.tiles.length > 1 ? h('button', { class: 'icon-btn', title: 'Remove', onclick: () => { pz.tiles.splice(i, 1); rebuild(); } }, '✕') : null)));
    return h('section', { class: 'panel' },
      h('h2', {}, 'Tiles'),
      h('p', { class: 'muted small' }, `The icons on the board. Every cell starts as the fill tile; each level scatters the others over it. A tile bigger than 1 × 1 is a big tile: it is taken whole, for its value, once the drag covers more than ${Math.round((pz.mechanicOptions.pieceThreshold ?? 0.3) * 100)}% of it (set under Mechanic).`),
      h('div', { class: 'table-scroll' }, h('table', { class: 'edit-table' }, h('thead', {}, h('tr', {}, ['', 'Id', 'Name', 'Role', 'Icon', 'Colour', 'Size (of a cell)', 'Squares', 'Value', 'Turns', ''].map((x) => h('th', {}, x)))), h('tbody', {}, rows))),
      h('div', { class: 'row gap wrap' },
        field('Fill tile', select(pz, 'fill', Object.fromEntries(pz.tiles.map((x) => [x.id, x.name])), rebuild)),
        h('button', { class: 'btn small', onclick: () => { pz.tiles.push({ id: `t${pz.tiles.length + 1}`, name: 'New tile', role: 'forbidden', icon: 'dot', color: '#c0504d', size: 0.6 }); rebuild(); } }, '+ Add tile')));
  }

  function levelsPanel() {
    const pz = P();
    const specials = pz.tiles.filter((x) => x.id !== pz.fill);
    const move = (i, d) => { const [l] = pz.levels.splice(i, 1); pz.levels.splice(i + d, 0, l); rebuild(); };
    const rows = pz.levels.map((l, i) => h('tr', { class: preview.level === i + 1 ? 'pz-ed-current' : '' },
      h('td', {}, h('button', { class: 'btn small', title: 'Preview this level', onclick: () => { preview.level = i + 1; drawForms(); refreshSide(); } }, String(i + 1))),
      h('td', {}, text(l, 'name', { class: 'pz-ed-name', placeholder: '(optional)' })),
      h('td', { class: 'nowrap' }, number(l, 'cols', { min: 2, max: 60, cls: 'tiny' }), ' × ', number(l, 'rows', { min: 2, max: 60, cls: 'tiny' })),
      h('td', {}, select(l, 'shape', Object.fromEntries(Object.entries(SHAPES).map(([k, v]) => [k, v.label])))),
      h('td', {}, select(l, 'rotate', ROTATIONS)),
      specials.map((tile) => h('td', {}, h('input', {
        type: 'text', class: 'tiny', value: l.counts[tile.id] ?? 0, title: 'How many, or a share of the board such as 8%',
        oninput: (e) => { const v = e.target.value.trim(); l.counts[tile.id] = /%$/.test(v) ? v : Math.max(0, parseInt(v, 10) || 0); changed(); },
      }))),
      h('td', {}, select(l, 'placement', Object.fromEntries(Object.entries(PLACEMENTS).map(([k, v]) => [k, v.label.split(':')[0]])))),
      h('td', { class: 'nowrap', title: 'Icon size varies by up to this much (0.2 = ±20%)' }, number(l.vary, 'size', { step: 0.05, min: 0, max: 0.8, cls: 'tiny' })),
      h('td', { class: 'nowrap', title: 'Icon colour varies by up to this many degrees round the colour wheel' }, number(l.vary, 'hue', { step: 5, min: 0, max: 180, cls: 'tiny' })),
      h('td', {}, number(l, 'timeLimitMs', { scale: 1000, step: 0.5, min: 0.3, blank: null, cls: 'tiny', placeholder: secs(pz.timing.timeLimitMs).replace(' s', '') })),
      h('td', { class: 'nowrap' },
        h('button', { class: 'icon-btn', title: 'Move up', disabled: i === 0, onclick: () => move(i, -1) }, '↑'),
        h('button', { class: 'icon-btn', title: 'Move down', disabled: i === pz.levels.length - 1, onclick: () => move(i, 1) }, '↓'),
        h('button', { class: 'icon-btn', title: 'Duplicate', onclick: () => { pz.levels.splice(i + 1, 0, normalizeLevel(JSON.parse(JSON.stringify(l)), pz)); rebuild(); } }, '⧉'),
        pz.levels.length > 1 ? h('button', { class: 'icon-btn', title: 'Delete', onclick: () => { pz.levels.splice(i, 1); preview.level = Math.min(preview.level, pz.levels.length); rebuild(); } }, '✕') : null)));
    return h('section', { class: 'panel' },
      h('h2', {}, 'Levels'),
      h('p', { class: 'muted small' }, 'Played in order; after the last one the endless rules below take over. Counts can be a number or a share of the board (8%).'),
      h('div', { class: 'table-scroll' }, h('table', { class: 'edit-table pz-levels' },
        h('thead', {}, h('tr', {}, ['#', 'Name', 'Columns × rows', 'Shape', 'Turned', ...specials.map((x) => x.name), 'Placement', 'Size ±', 'Colour ±°', 'Time (s)', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, rows))),
      h('button', { class: 'btn small', onclick: () => { pz.levels.push(blankLevel(pz)); rebuild(); } }, '+ Add level'));
  }

  function endlessPanel() {
    const E = P().endless;
    const f = (label, key, attrs = {}, hint) => field(label, number(E, key, attrs), hint);
    return h('section', { class: 'panel' },
      h('h2', {}, 'After the last level'),
      check(E, 'enabled', 'Carry on with made-up levels (otherwise the game ends after the last level)'),
      h('div', { class: 'grid-3 pz-ed-endless' },
        f('Grow every N levels', 'growEvery', { min: 1, step: 1 }),
        f('Columns added', 'colsStep', { min: 0, step: 1 }),
        f('Rows added', 'rowsStep', { min: 0, step: 1 }),
        f('Most columns', 'maxCols', { min: 2, step: 1 }),
        f('Most rows', 'maxRows', { min: 2, step: 1 }),
        f('Extra specials per level', 'addCount', { min: 0, step: 0.1 }, '0.3 = one more every 3 or so levels (big tiles come from "Special levels & new tiles").'),
        f('Most specials (share of board)', 'maxDensity', { min: 0, max: 0.9, step: 0.01 }),
        f('Size variety added per level', 'varySizeStep', { min: 0, step: 0.01 }),
        f('Colour variety added per level (°)', 'varyHueStep', { min: 0, step: 1 }),
        f('Less time per level (s)', 'timeStepMs', { scale: 1000, min: 0, step: 0.1 }),
        f('Shortest time (s)', 'minTimeMs', { scale: 1000, min: 0.3, step: 0.1 }),
        f('Surprise every N levels', 'surpriseEvery', { min: 0, step: 1 }, 'A smaller board, a stretched one or another shape (0 = never).'),
        f('Size wobble (cells)', 'jitter', { min: 0, max: 4, step: 1 }, 'Each level up to this many columns and rows bigger or smaller, so sizes vary as they grow.')),
      h('div', { class: 'row gap wrap small' }, 'Surprises: ', Object.entries(SURPRISES).map(([k, label]) => h('label', { class: 'inline' },
        h('input', { type: 'checkbox', checked: (E.surprises || []).includes(k), onchange: (e) => { E.surprises = Object.keys(SURPRISES).filter((x) => (x === k ? e.target.checked : (E.surprises || []).includes(x))); changed(); } }),
        ` ${label}`))));
  }

  function specialsPanel() {
    const pz = P();
    const del = (list, i) => h('button', { class: 'icon-btn', title: 'Remove', onclick: () => { list.splice(i, 1); rebuild(); } }, '✕');
    const specialRows = pz.specials.map((sp, i) => h('tr', {},
      h('td', {}, text(sp, 'label', { class: 'pz-ed-name', placeholder: 'Shown as the level name' })),
      h('td', { class: 'nowrap' }, number(sp.every, 0, { min: 2, step: 1, cls: 'tiny' }), ' to ', number(sp.every, 1, { min: 2, step: 1, cls: 'tiny' })),
      h('td', {}, number(sp, 'from', { min: 1, step: 1, cls: 'tiny' })),
      h('td', {}, select(sp.set, 'rotate', ROTATIONS)),
      h('td', {}, select(sp.set, 'shape', { '': '(as the level)', ...Object.fromEntries(Object.entries(SHAPES).map(([k, v]) => [k, v.label])) })),
      h('td', { title: 'Columns and rows times this (a turned board takes more room)' }, number(sp.set, 'size', { min: 0.3, max: 2, step: 0.05, cls: 'tiny' })),
      h('td', {}, del(pz.specials, i))));
    const big = Object.fromEntries(pz.tiles.filter((x) => x.id !== pz.fill).map((x) => [x.id, x.name]));
    const introRows = pz.introduce.map((r, i) => h('tr', {},
      h('td', {}, select(r, 'tile', big)),
      h('td', {}, number(r, 'from', { min: 1, step: 1, cls: 'tiny' })),
      h('td', { class: 'nowrap' }, number(r, 'min', { min: 0, step: 1, cls: 'tiny' }), ' to ', number(r, 'max', { min: 0, step: 1, cls: 'tiny' })),
      h('td', {}, number(r, 'growEvery', { min: 0, step: 1, cls: 'tiny' })),
      h('td', {}, del(pz.introduce, i))));
    return h('section', { class: 'panel' },
      h('h2', {}, 'Special levels & new tiles'),
      h('p', { class: 'muted small' }, 'Special levels come every so many levels (the gap picked at random, the same in every game): a diagonal board, a cross... The label is added to the level\'s name.'),
      specialRows.length ? h('div', { class: 'table-scroll' }, h('table', { class: 'edit-table' },
        h('thead', {}, h('tr', {}, ['Label', 'Every (levels)', 'From level', 'Turned', 'Shape', 'Size ×', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, specialRows))) : null,
      h('button', { class: 'btn small', onclick: () => { pz.specials.push({ id: `special${Date.now() % 100000}`, label: 'Diagonal', every: [4, 6], from: 1, set: { rotate: 45, shape: '', size: 0.8 } }); rebuild(); } }, '+ Add special level'),
      h('p', { class: 'muted small' }, 'New tiles: from a level on, each level has some of a tile on top of its own count (min to max, picked at random; the max goes up by one every N levels, 0 = never). The first level always has at least one.'),
      introRows.length ? h('div', { class: 'table-scroll' }, h('table', { class: 'edit-table' },
        h('thead', {}, h('tr', {}, ['Tile', 'From level', 'How many', 'One more every N levels', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, introRows))) : null,
      Object.keys(big).length ? h('button', { class: 'btn small', onclick: () => { pz.introduce.push({ tile: Object.keys(big)[0], from: pz.levels.length + 1, min: 0, max: 1, growEvery: 10 }); rebuild(); } }, '+ Bring in a tile') : null,
      h('p', {}, check(pz, 'portrait', 'On a tall screen (a phone held upright), turn wide boards so they are taller than wide')));
  }

  // Rule variants: puzzle types on the same boards (Greed: sPEAd, StrategPEA).
  function variantsPanel() {
    const pz = P();
    const del = (i) => h('button', { class: 'icon-btn', title: 'Remove', onclick: () => { pz.variants.splice(i, 1); rebuild(); } }, '✕');
    // A variant's own target (blank share = the puzzle's target).
    const share = (v, key, attrs = {}) => h('input', {
      type: 'number', class: 'tiny', min: 0, max: 1, step: 0.05, value: v.target?.[key] ?? '', placeholder: key === 'share' ? String(Math.round(pz.target.share * 100) / 100) : '', ...attrs,
      oninput: (e) => {
        const x = e.target.value === '' ? null : Number(e.target.value);
        if (key === 'share' && x == null) v.target = null;
        else v.target = { share: v.target?.share ?? pz.target.share, shareTo: v.target?.shareTo ?? null, rampTo: v.target?.rampTo ?? 40, [key]: x };
        changed();
      },
    });
    const na = () => h('span', { class: 'muted' }, '–');
    // { tileId: n } as "pea: 0, carrot: 1".
    const tileMapInput = (v, key, title) => h('input', {
      type: 'text', class: 'small', title, placeholder: 'tile: n, ...', value: Object.entries(v[key] || {}).map(([k, x]) => `${k}: ${x}`).join(', '),
      oninput: (e) => {
        const m = {};
        for (const part of e.target.value.split(',')) {
          const [k, x] = part.split(':').map((y) => y.trim());
          if (k && x !== undefined && x !== '' && Number.isFinite(Number(x)) && pz.tiles.some((t) => t.id === k)) m[k] = Number(x);
        }
        v[key] = Object.keys(m).length ? m : null;
        changed();
      },
    });
    // Tiles a variant brings in, growing: "courgette 1-2 +1/20" (1-2 on its
    // levels, one more possible every 20 levels from its first).
    const introduceInput = (v) => h('input', {
      type: 'text', class: 'small', placeholder: 'tile min-max +1/N', title: 'Tiles on these levels: e.g. courgette 1-2 +1/20 (1 to 2, one more possible every 20 levels)',
      value: (v.introduce || []).map((r) => `${r.tile} ${r.min}-${r.max}${r.growEvery ? ` +1/${r.growEvery}` : ''}`).join(', '),
      oninput: (e) => {
        const list = [];
        for (const part of e.target.value.split(',')) {
          const m = part.trim().match(/^([\w-]+)\s*:?\s*(\d+)(?:\s*-\s*(\d+))?(?:\s*\+1\/(\d+))?$/);
          if (m && pz.tiles.some((t) => t.id === m[1])) list.push({ tile: m[1], from: v.from || 1, min: Number(m[2]), max: Number(m[3] ?? m[2]), growEvery: Number(m[4] || 0) });
        }
        v.introduce = list.length ? list : null;
        changed();
      },
    });
    const check = (label, on, set, title) => h('label', { class: 'nowrap small', title }, h('input', { type: 'checkbox', checked: !!on, onchange: (e) => { set(e.target.checked); rebuild(); } }), ` ${label}`);
    // Less common settings: plate size, exact, tile values and extra tiles.
    const extras = (v) => {
      const rect = v.mechanic !== 'memoryTap' && v.mechanic !== 'pathDraw';
      return h('div', { class: 'pz-ed-extras' },
        h('label', { class: 'nowrap small', title: 'The plate is this many times as big as the level\'s (PEAthfinder: 0.7)' }, 'Plate × ', number(v, 'size', { min: 0.3, max: 2, step: 0.05, cls: 'tiny', placeholder: '1' })),
        rect && (v.rects || 1) === 1 ? check('Exact number', v.exact, (on) => { v.exact = on ? { min: 0.3, max: 0.7 } : null; if (on) v.options = { ...(v.options || {}), lockOnShrink: false }; }, 'ExactliPEA: one rectangle of exactly a number the solver picks') : null,
        v.exact ? h('span', { class: 'nowrap small' }, 'between ', number(v.exact, 'min', { min: 0, max: 1, step: 0.05, cls: 'tiny' }), ' and ', number(v.exact, 'max', { min: 0, max: 1, step: 0.05, cls: 'tiny' }), ' of the biggest') : null,
        rect && (v.rects || 1) > 1 ? check('Slides down after each', v.gravity, (on) => { v.gravity = on; }, 'SlipPEAry: after each rectangle its squares clear and the tiles above slide down (no big tiles, never turned)') : null,
        rect && v.gravity ? check('New tiles slide in', v.refill, (on) => { v.refill = on; }, 'New tiles slide in from the top to fill the gap, as many forbidden ones as the plate has; otherwise the top is left empty') : null,
        rect ? check('Pulling back takes fewer', v.options?.lockOnShrink === false, (on) => { v.options = { ...(v.options || {}), lockOnShrink: !on }; }, 'Off: the rectangle is fixed when it would shrink (the puzzle\'s setting)') : null,
        h('label', { class: 'small' }, 'Tile values ', tileMapInput(v, 'values', 'What tiles are worth on these levels, e.g. pea: 0, carrot: 1 (CarROTation)')),
        h('label', { class: 'small' }, 'Extra tiles ', tileMapInput(v, 'counts', 'Tiles added to these levels\' plates, e.g. carrot: 6')),
        h('label', { class: 'small' }, 'Brings in ', introduceInput(v)));
    };
    const rows = pz.variants.map((v, i) => h('tr', {},
      h('td', {}, text(v, 'name', { class: 'pz-ed-name' })),
      h('td', {}, select(v, 'mechanic', { '': 'Rectangles', memoryTap: 'Memory tap', pathDraw: 'Path' }, rebuild)),
      h('td', { title: 'The usual rules: every level not taken by a scheduled variant' }, h('input', { type: 'radio', name: 'pz-base-variant', checked: !!v.base, onchange: () => { pz.variants.forEach((x) => { x.base = x === v; }); rebuild(); } })),
      h('td', {}, v.base ? h('span', { class: 'muted' }, '–') : number(v, 'from', { min: 1, step: 1, cls: 'tiny' })),
      h('td', { class: 'nowrap' }, v.base ? h('span', { class: 'muted' }, '–') : h('span', {}, number(v.every, 0, { min: 1, step: 1, cls: 'tiny' }), ' to ', number(v.every, 1, { min: 1, step: 1, cls: 'tiny' }))),
      h('td', {}, v.mechanic || v.exact ? na() : number(v, 'rects', { min: 1, max: 9, step: 1, cls: 'tiny' })),
      h('td', { title: 'Forbidden tiles the player may blow up before the rectangle (one rectangle only)' }, v.mechanic || v.rects > 1 || v.exact ? na() : number(v, 'blasts', { min: 0, max: 5, step: 1, cls: 'tiny' })),
      h('td', {}, number(v, 'timeLimitMs', { scale: 1000, step: 0.5, min: 0.3, blank: null, cls: 'tiny', placeholder: secs(pz.timing.timeLimitMs).replace(' s', '') })),
      h('td', { title: 'Memory tap: how long the board shows before it hides' }, v.mechanic === 'memoryTap' ? number(v, 'revealMs', { scale: 1000, step: 0.5, min: 0.5, cls: 'tiny' }) : na()),
      h('td', { class: 'nowrap', title: 'Memory tap: targets to find, one more every N levels, at most' }, v.mechanic === 'memoryTap'
        ? h('span', {}, number(v.find, 'count', { min: 1, step: 1, cls: 'tiny' }), ' +1 every ', number(v.find, 'addEvery', { min: 0, step: 1, cls: 'tiny' }), ' max ', number(v.find, 'max', { min: 1, step: 1, cls: 'tiny' }))
        : na()),
      h('td', { class: 'nowrap' }, v.mechanic === 'memoryTap' || v.exact ? h('span', { class: 'muted small' }, v.exact ? 'exactly' : 'all of them') : h('span', {}, share(v, 'share'), ' → ', share(v, 'shareTo', { disabled: !v.target }), ' by ', h('input', {
        type: 'number', class: 'tiny', min: 1, step: 1, value: v.target?.rampTo ?? '', disabled: !v.target,
        oninput: (e) => { if (v.target) { v.target.rampTo = Number(e.target.value) || 40; changed(); } },
      }))),
      h('td', {}, extras(v)),
      h('td', {}, del(i))));
    // Greed's variants (an older Greed project can add them here).
    const add = (preset) => {
      if (!pz.variants.some((v) => v.base)) pz.variants.unshift({ id: 'spead', name: 'sPEAd', base: true });
      pz.variants.push({ ...JSON.parse(JSON.stringify(preset)), id: pz.variants.some((v) => v.id === preset.id) ? `variant${Date.now() % 100000}` : preset.id });
      rebuild();
    };
    return h('section', { class: 'panel' },
      h('h2', {}, 'Rule variants'),
      h('p', { class: 'muted small' }, 'Puzzle types on the same boards. The base one is every level\'s rules unless a scheduled one takes the level. New ones come one at a time, in order of their "from" level (the earliest each can come): each once the last has been played the number of times set below, then every few levels until it has been played that often too; after that, one every so many levels (the gap picked at random, the same in every game; when two fall on one level, the more overdue for its own gap takes it). With 0 plays, each simply starts on its "from" level. A rectangles variant can ask for several (squares inside more than one count once; the level ends when the last is fixed, and time running out before then loses it) or let the first presses blow up forbidden tiles (blasts), with its own time limit and target: a share of the best the solver finds, rising to a second share by a level. A memory tap variant turns the plate over (all forbidden tiles but a few targets), shows it for a while, hides it, and every target must be tapped. A path variant asks for a path through side-by-side squares from a start square to an end one (which opens at the target), against a share of the longest path the solver finds. More: a plate size (× the level\'s), an exact number (one rectangle of exactly a number the solver picks, between two shares of the biggest), pulling back taking fewer instead of fixing the rectangle, other tile values on its levels (CarROTation: pea: 0, carrot: 1) and extra tiles on its plates. The briefing before each level names the variant, with a line of rules and a little animation.'),
      newKindsRow(pz),
      rows.length ? h('div', { class: 'table-scroll' }, h('table', { class: 'edit-table' },
        h('thead', {}, h('tr', {}, ['Name', 'Kind', 'Base', 'From level', 'Then every', 'Rectangles', 'Blasts', 'Time (s)', 'Shown for (s)', 'To find', 'Target share → rising to, by level', 'More', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, rows))) : null,
      h('div', { class: 'row gap wrap' },
        VARIANT_PRESETS.map((v) => h('button', { class: 'btn small', onclick: () => add(v) }, `+ Add ${v.name} (${v.hint})`)),
        h('button', { class: 'btn small', onclick: () => { pz.variants.push({ id: `variant${Date.now() % 100000}`, name: 'New variant', base: !pz.variants.length, every: [4, 6], from: 3, rects: 1, timeLimitMs: null, target: null }); rebuild(); } }, '+ Add variant')));
  }

  // New kinds one at a time: plays of the last first, and the gaps until then.
  function newKindsRow(pz) {
    const N = pz.newKinds;
    const num = (value, set, min = 0) => h('input', { type: 'number', class: 'tiny', min, max: 50, step: 1, value, oninput: (e) => { set(Math.max(min, Number(e.target.value) || 0)); changed(); } });
    const firsts = pz.variants.filter((v) => !v.base).map((v) => `${v.name} ${firstLevelOf(pz, v.id) ?? '-'}`).join(', ');
    return h('div', { class: 'row gap wrap' },
      h('label', {}, 'A new one after the last has been played ', num(N.after, (x) => { N.after = x; }), ' times,'),
      h('label', {}, ' then every ', num(N.every[0], (x) => { N.every[0] = Math.max(1, x); }, 1), ' to ', num(N.every[1], (x) => { N.every[1] = Math.max(1, x); }, 1), ' levels until it has been too.'),
      firsts ? h('span', { class: 'muted small' }, `First levels: ${firsts}.`) : null);
  }

  function scoringPanel() {
    const pz = P();
    const err = h('div', { class: 'formula-err' }, checkFormula(pz.scoring.formula));
    const L = pz.look;
    const colour = (key, label) => field(label, h('input', { type: 'color', value: L[key], oninput: (e) => { L[key] = e.target.value; changed(); } }));
    return h('section', { class: 'panel' },
      h('h2', {}, 'Scoring & high scores'),
      field('Level score formula', h('input', { type: 'text', class: 'formula', value: pz.scoring.formula, oninput: (e) => { pz.scoring.formula = e.target.value; err.textContent = checkFormula(e.target.value); changed(); } })),
      err,
      h('details', {}, h('summary', { class: 'small' }, 'Names a formula can use'),
        h('ul', { class: 'small muted' }, Object.entries(SCORE_VARS).map(([k, v]) => h('li', {}, h('code', {}, k), ` ${v}`)),
          h('li', {}, 'Functions: ', h('code', {}, 'round, floor, ceil, min, max, abs')))),
      h('div', { class: 'grid-3' },
        field('Biggest rectangle bonus', number(pz.bonus, 'best', { min: 0, step: 1 }), 'Points for taking the most a level allowed (0 = none).'),
        field('Streak every N levels', number(pz.bonus, 'streakEvery', { min: 1, step: 1 })),
        field('Streak points per level', number(pz.bonus, 'streakBonus', { min: 0, step: 1 }), 'At every N in a row: this × the streak (3 in a row: 30, 6 in a row: 60...).')),
      h('div', { class: 'grid-2' },
        field('Lives', number(pz, 'lives', { min: 1, max: 9, step: 1 }), 'A lost level costs a life and is played again on a new board; 1 = the first lost level ends the game.'),
        field('Bonus life every N levels with 5 stars', number(pz.extraLife, 'every', { min: 0, max: 20, step: 1 }), 'Each 5-star level earns 1/N of a life, shown as a heart filling up (0 = none; not in practice).'),
        field('Level target (share of the best)', number(pz.target, 'share', { min: 0, max: 1, step: 0.05 }), 'Each level must take at least this share of the biggest rectangle the solver finds on its board (0.67 = two thirds; 0 = no target). Shown before the level starts.')),
      field('Each finished game starts this many levels later', number(pz.progression, 'perGame', { min: 0, max: 50, step: 1 }), 'Per player name, in their browser (0 = always from level 1). Players can go back to level 1 from the start screen.'),
      field('"Quickest to" milestones', h('input', { type: 'text', value: pz.highScores.milestones.join(', '), oninput: (e) => { pz.highScores.milestones = e.target.value.split(/[,\s]+/).map(Number).filter((n) => n > 0); changed(); } }),
        'A high score table for each: the least play time (from "Go" to the rectangle being fixed, added up over the levels) to reach that total.'),
      h('h3', {}, 'Look'),
      h('div', { class: 'row gap wrap' }, colour('background', 'Background'), colour('board', 'Board'), colour('cell', 'Cells'), colour('accent', 'Accent'), colour('ink', 'Text')));
  }

  // ---------------------------------------------------------------- the preview
  const previewBox = h('div', { class: 'pz-ed-preview' });
  const stats = h('div', { class: 'small' });
  const levelPick = h('select', { onchange: (e) => { preview.level = Number(e.target.value); drawForms(); refreshSide(); } });
  const seedIn = h('input', { type: 'number', class: 'narrow', value: preview.seed, oninput: (e) => { preview.seed = Number(e.target.value) >>> 0; drawPreview(); } });
  const playLink = h('a', { class: 'btn small', target: '_blank', rel: 'noopener' }, 'Play this board ↗');
  const curve = h('div', {});
  right.append(
    h('section', { class: 'panel pz-ed-sticky' },
      h('h2', {}, 'Preview'),
      h('div', { class: 'row gap wrap' },
        field('Level', levelPick),
        field('Seed', h('span', { class: 'row gap' }, seedIn, h('button', { class: 'btn small', title: 'Another board', onclick: () => { preview.seed = randomSeed() % 100000; seedIn.value = preview.seed; drawPreview(); } }, '🎲'))),
        h('label', { class: 'inline small' }, h('input', { type: 'checkbox', checked: preview.best, onchange: (e) => { preview.best = e.target.checked; drawPreview(); } }), ' Show the best rectangle'),
        h('label', { class: 'inline small', title: 'As on a phone held upright: wide boards turned to be taller than wide' }, h('input', { type: 'checkbox', checked: preview.upright, onchange: (e) => { preview.upright = e.target.checked; drawPreview(); } }), ' Tall screen')),
      previewBox, stats, h('div', { class: 'row gap' }, playLink)),
    h('section', { class: 'panel' },
      h('h2', {}, 'Difficulty curve'),
      h('p', { class: 'muted small' }, 'Each level solved on 40 random boards: the most of the board one rectangle (or a variant\'s rectangles together) could take without a forbidden tile, and the score for taking it with half the time left ("par").'),
      curve));

  function drawPreview() {
    const pz = clean(project);
    let spec = levelSpec(pz, preview.level);
    if (!spec) { previewBox.replaceChildren(h('p', { class: 'muted' }, 'No such level.')); return; }
    spec = variantSpec(pz, spec);
    if (preview.upright && pz.portrait) spec = uprightSpec(spec);
    // The board a game with this seed gets at this level (see levelSeed).
    // (The puzzle as the variant plays it: CarROTation's tile values.)
    const vp = variantPuzzle(pz, spec);
    const board = createBoard(vp, spec, levelSeed(preview.seed, preview.level));
    const view = boardView(board, vp, { className: 'pz-ed-board', mood: moodOf(pz, spec) });
    const lv = solveLevel(vp, board, spec);
    const b = lv.best;
    if (lv.kind === 'path') { view.ends(lv.ends.start, lv.ends.end, { open: true }); if (preview.best) view.route(b.route); }
    // (SlipPEAry: only the first, as the plate slides after it.)
    else if (preview.best && b.count && lv.kind !== 'memory') (lv.kind === 'slip' ? b.rects.slice(0, 1) : b.rects || [b]).forEach((r) => view.mark(r, 'pz-best-ed'));
    if (preview.best && b.blast != null) view.blasts([b.blast], { burst: false });
    previewBox.replaceChildren(view.el);
    view.fit(previewBox.clientWidth || 360, preview.upright ? 460 : 380);
    const limit = timeLimitOf(pz, spec);
    const vars = scoreVars({ board, puzzle: vp, selected: b.count, best: b.count, timeLeftMs: limit / 2, timeLimitMs: limit, level: preview.level });
    const counts = Object.entries(board.counts).map(([id, n]) => `${n} ${pz.tiles.find((x) => x.id === id)?.name || id}`).join(', ');
    // (In a div: replaceChildren would write a null out as "null".)
    stats.replaceChildren(h('div', {},
      h('p', {}, h('b', {}, `Level ${preview.level}${spec.generated ? ' (made up by the endless rules)' : ''}${spec.name ? `: ${spec.name}` : ''}`), ' · ', `${board.cols} × ${board.rows}`, board.live !== board.cols * board.rows ? ` (${board.live} cells)` : '', ` · ${secs(limit)}`),
      h('p', { class: 'muted' }, counts),
      lv.variant.name ? h('p', {}, `Rules: ${lv.variant.name}${lv.rects > 1 && lv.kind !== 'slip' ? ` (${lv.rects} rectangles)` : lv.blasts ? ` (blow up ${lv.blasts} first)` : lv.kind === 'memory' ? ` (shown ${secs(lv.revealMs)}, then find all ${b.count})` : lv.kind === 'path' ? ' (a path from the ring to the flag)' : lv.kind === 'slip' ? ` (${lv.rects} rectangles, sliding down after each)` : lv.kind === 'exact' ? ` (exactly ${b.count}: ${b.ways} way${b.ways === 1 ? '' : 's'}; the biggest rectangle takes ${b.top})` : lv.variant.values ? ` (tile values: ${Object.entries(lv.variant.values).map(([k, x]) => `${k} ${x}`).join(', ')})` : ''}.`) : null,
      lv.target && !['memory', 'exact'].includes(lv.kind) ? h('p', {}, `Target: at least ${lv.target} (${Math.round(lv.share * 100)}% of the best).`) : null,
      lv.kind === 'slip' ? h('p', {}, `Best ${lv.rects} one after another (the plate sliding down after each): ${b.byStep.join(' + ')} = ${b.count} (the first dashed). Par: ${levelPoints(pz, vars).points} points.`) : null,
      lv.kind === 'path' ? h('p', {}, `Solver's path: ${b.count} through ${b.route.length} squares (dashed). Par: ${levelPoints(pz, vars).points} points.`) : null,
      ['memory', 'path', 'exact', 'slip'].includes(lv.kind) ? null : lv.rects > 1
        ? h('p', {}, `Best ${lv.rects} rectangles together: ${b.count} = ${pct(vars.gridPct)} of the board (the best ${b.byCount.map((n, i) => `${i + 1}: ${n}`).join(', ')}). Par: ${levelPoints(pz, vars).points} points.`)
        : h('p', {}, `Best rectangle: ${b.count} target ${board.pieces.length ? 'squares (big tiles at their value)' : 'tiles'} = ${pct(vars.gridPct)} of the board${b.ways > 1 ? ` (${b.ways} ways)` : ''}. Par: ${levelPoints(pz, vars).points} points${pz.bonus.best ? ` + ${pz.bonus.best} bonus` : ''}.`)));
    playLink.href = `puzzle.html#p=${project.id}&level=${preview.level}&seed=${preview.seed}`;
    playLink.title = 'A test run from this level with this seed: this board first, then the levels after it.';
  }

  function drawCurve() {
    const pz = clean(project);
    const rows = analyseLevels(pz, { seeds: 40, to: pz.levels.length + (pz.endless.enabled ? 6 : 0) });
    const maxPct = Math.max(1, ...rows.map((r) => r.bestPct.mean));
    curve.replaceChildren(h('div', { class: 'table-scroll' }, h('table', { class: 'edit-table pz-curve' },
      h('thead', {}, h('tr', {}, ['Level', 'Size', 'Specials', 'Rules', 'Best (mean)', 'Worst 10%', 'Target', 'Par', 'Time'].map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map((r) => h('tr', { class: `${r.spec.generated ? 'pz-gen' : ''} ${r.n === preview.level ? 'pz-ed-current' : ''}`, onclick: () => { preview.level = r.n; drawForms(); refreshSide(); } },
        h('td', {}, String(r.n), r.spec.generated ? h('span', { class: 'muted' }, ' ∞') : null),
        h('td', { class: 'nowrap' }, `${r.spec.cols}×${r.spec.rows}${r.spec.shape !== 'rect' ? ` ${r.spec.shape}` : ''}${r.spec.rotate ? ` ↻${r.spec.rotate}°` : ''}`),
        h('td', {}, Object.entries(r.counts).filter(([id]) => id !== (r.spec.fill || pz.fill)).map(([, n]) => n).join(' + ')),
        h('td', {}, pz.variants.find((v) => v.id === r.variant && !v.base) ? r.variantName : ''),
        h('td', { class: 'pz-bar-cell' }, h('span', { class: 'pz-bar', style: { width: `${(r.bestPct.mean / maxPct) * 100}%` } }), h('span', {}, pct(r.bestPct.mean))),
        h('td', {}, pct(r.bestPct.p10)),
        h('td', {}, r.targetPct ? pct(r.targetPct) : '–'),
        h('td', {}, String(r.par)),
        h('td', {}, secs(r.timeLimitMs))))))));
  }

  function refreshLevelPick() {
    const pz = P();
    const extra = pz.endless.enabled ? 50 : 0;
    levelPick.replaceChildren(...Array.from({ length: pz.levels.length + extra }, (_, i) => h('option', { value: i + 1, selected: preview.level === i + 1 }, `${i + 1}${i >= pz.levels.length ? ' (endless)' : ''}`)));
  }

  const slowSide = debounce(() => drawCurve(), 500);
  function refreshSide() {
    refreshLevelPick();
    drawPreview();
    slowSide();
  }

  drawForms();
  refreshSide();
  drawCurve();
  const onResize = debounce(drawPreview, 150);
  addEventListener('resize', onResize);
  return () => removeEventListener('resize', onResize);
}

// ================================================================ playtests
export async function renderPuzzleTests(root, ctx) {
  const project = ctx.project;
  const pz = normalizePuzzle(project.puzzle);
  let includeTests = false;
  const body = h('div', {});
  root.append(h('div', { class: 'page wide' },
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Playtests'),
        h('p', { class: 'muted' }, 'Every run played in the player view is saved here: how far players got, where they lost, and how close they came to the best possible rectangle.')),
      h('div', { class: 'row gap' },
        h('button', { class: 'btn', onclick: () => load() }, 'Refresh'),
        h('a', { class: 'btn primary', href: `puzzle.html#p=${project.id}`, target: '_blank', rel: 'noopener' }, 'Play ↗'))),
    body));

  let sessions = [];
  let scores = [];
  async function load() {
    body.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
    try {
      sessions = (await api.listSessions(project.id)).filter((x) => x.kind === 'puzzle' && x.run);
    } catch (e) { body.replaceChildren(h('p', { class: 'warn-box' }, e.message)); return; }
    try { scores = (await api.puzzleScores(project.id)).entries || []; } catch { scores = []; }
    draw();
  }

  function draw() {
    const I = playtestInsights(sessions, { includeTests });
    const ends = Object.entries(I.ends).map(([k, n]) => `${n} ${END_TEXT[k] || k}`).join(' · ');
    body.replaceChildren(
      h('section', { class: 'panel' },
        h('h2', {}, 'Summary'),
        h('label', { class: 'inline small' }, h('input', { type: 'checkbox', checked: includeTests, onchange: (e) => { includeTests = e.target.checked; draw(); } }), ' Include test runs (started part way or with a fixed seed)'),
        I.runs ? h('div', { class: 'pz-stats' },
          stat('Runs', I.runs), stat('Players', I.players), stat('Levels cleared (median)', I.levelsCleared),
          stat('Score (median)', I.medianScore), stat('Best score', I.bestScore)) : h('p', { class: 'muted' }, 'No runs yet. Play the game (or share a link) and come back.'),
        ends ? h('p', { class: 'muted small' }, `How runs ended: ${ends}`) : null),
      I.levels.length ? h('section', { class: 'panel' },
        h('h2', {}, 'Level by level'),
        h('p', { class: 'muted small' }, '"Of best" compares each cleared selection with the biggest rectangle that board allowed. Reaction is the time from "Go" to pressing; time used runs from "Go" to the rectangle being fixed.'),
        h('div', { class: 'table-scroll' }, h('table', { class: 'edit-table pz-funnel' },
          h('thead', {}, h('tr', {}, ['Level', 'Played', 'Cleared', 'Lost to', 'Fixed by', 'Board taken', 'Of best', 'Time left', 'Points', 'Reaction', 'Time used'].map((x) => h('th', {}, x)))),
          h('tbody', {}, I.levels.map((l) => h('tr', {},
            h('td', {}, String(l.n)),
            h('td', {}, String(l.played)),
            h('td', { class: 'pz-bar-cell' }, h('span', { class: 'pz-bar', style: { width: `${l.clearRate}%` } }), h('span', {}, `${l.cleared} (${pct(l.clearRate)})`)),
            h('td', { class: 'small' }, Object.entries(l.fails).map(([k, n]) => `${n} ${END_TEXT[k] || k}`).join(', ')),
            h('td', { class: 'small' }, Object.entries(l.locks).map(([k, n]) => `${n} ${LOCK_TEXT[k] || k}`).join(', ')),
            h('td', {}, l.cleared ? pct(l.gridPct) : ''),
            h('td', {}, l.cleared ? pct(l.efficiency) : ''),
            h('td', {}, l.cleared ? pct(l.timePct) : ''),
            h('td', {}, l.cleared ? String(Math.round(l.points)) : ''),
            h('td', {}, l.reactionMs ? secs(Math.round(l.reactionMs / 100) * 100) : ''),
            h('td', {}, secs(Math.round(l.usedMs / 100) * 100)))))))) : null,
      scoresPanel(),
      sessionsPanel(),
      sharePanel(project, { page: 'puzzle.html', opponents: false, about: 'A share link opens this puzzle in the player view with no password. Each link has its own high score tables, and every run played through it is saved here.' }));
  }

  const stat = (label, value) => h('div', { class: 'pz-stat' }, h('b', {}, String(value)), h('span', { class: 'muted small' }, label));

  function scoresPanel() {
    const T = scoreTables(scores, pz.highScores.milestones);
    const cols = [{ label: 'Name', value: (r) => r.name }, { label: 'Score', value: (r) => r.score, cls: 'num' }, { label: 'Level', value: (r) => r.level, cls: 'num' }, { label: 'When', value: (r) => fmtTime(r.when) }];
    return h('section', { class: 'panel pz-ed-scores' },
      h('h2', {}, 'High scores (test bench)'),
      h('p', { class: 'muted small' }, 'Runs played from the test bench. Each share link keeps its own tables.'),
      scoreTabs({
        limit: 20,
        tabs: [
          { id: 'score', label: 'Top scores', rows: T.score, columns: cols },
          { id: 'level', label: 'Highest level', rows: T.level, columns: cols },
          ...T.fastest.map((f) => ({ id: `f${f.milestone}`, label: `Quickest to ${f.milestone}`, rows: f.rows, columns: [cols[0], { label: 'Time', value: (r) => fmtDuration(r.reach[f.milestone]), cls: 'num' }, cols[3]] })),
        ],
      }).el);
  }

  function sessionsPanel() {
    const list = sessions.filter((x) => includeTests || !x.run.test).slice(0, 60);
    return h('section', { class: 'panel' },
      h('h2', {}, 'Runs'),
      list.length ? h('ul', { class: 'session-list' }, list.map((x) => {
        const r = x.run;
        const cleared = (r.levels || []).filter((l) => l.passed).length;
        return h('li', {},
          h('div', {},
            h('strong', {}, r.name || '(no name)'), r.test ? h('span', { class: 'badge' }, r.practice ? 'practice' : 'test') : null,
            h('div', { class: 'muted small' }, `${r.total} points · ${cleared} level${cleared === 1 ? '' : 's'} cleared · ${END_TEXT[r.end] || (r.status === 'playing' ? 'unfinished' : r.end || '')} · play time ${fmtDuration(r.playMs)} · ${x.source?.via ? `via ${x.source.via} · ` : ''}${fmtTime(x.updated)}`)),
          h('div', { class: 'row gap' },
            h('button', { class: 'btn small primary', onclick: () => replay(x) }, 'Replay'),
            h('button', { class: 'btn small danger', onclick: async () => { if (await confirmDialog('Delete run', `Delete ${r.name || 'this'}'s run?`, 'Delete')) { await api.deleteSession(project.id, x.id); load(); } } }, 'Delete')));
      })) : h('p', { class: 'muted' }, 'No runs yet.'));
  }

  // Every level of a run, as it was played: the board (made again from its
  // seed), the player's rectangle and path, and the best rectangle (dashed).
  async function replay(x) {
    let run = x.run;
    try { run = (await api.getSession(project.id, x.id)).run || run; } catch { /* the summary has all but the paths */ }
    const cards = (run.levels || []).map((l) => {
      const spec = l.spec || levelSpec(pz, l.n);
      const vp = variantPuzzle(pz, spec);
      let board = createBoard(vp, { ...spec, n: spec.n || l.n }, l.seed);
      // (SlipPEAry: the plate as the last rectangle found it, after the
      // others slid it down.)
      // (Every fixed one slid the plate, but the last of a cleared level.)
      const slides = l.kind === 'slip' ? (l.passed ? (l.rects || []).slice(0, -1) : l.rects || []) : [];
      const slid = slides.length > 0;
      for (const r of slides) board = slipped(board, r).board;
      const view = boardView(board, vp, { className: 'pz-replay-board', mood: moodOf(pz, spec) });
      if (l.ends) view.ends(l.ends.start, l.ends.end, { open: true });
      if (l.bestRoute) view.route(l.bestRoute, 'pz-best-route');
      if (l.route?.length) view.path(l.route, l.passed ? 'locked' : 'failed');
      if (l.kind !== 'slip') bestMarks(l).forEach((r) => view.mark(r, 'pz-best-ed'));
      if (l.rects?.length && !slid) view.rects(l.rects.filter((r) => !l.rect || JSON.stringify(r) !== JSON.stringify(l.rect)));
      if (l.rect) view.select(l.rect, l.passed ? 'locked' : 'failed');
      if (l.taken?.length) view.pieces(l.taken);
      if (l.blasts?.length) view.blasts(l.blasts, { burst: false });
      if (l.found?.length) view.reveal(l.found);
      if (l.hits?.length) view.hits(l.hits.map((i) => board.cells[i]));
      if (l.path) view.trace(l.path);
      view.fit(260, 260);
      return h('figure', { class: 'pz-replay' }, view.el,
        h('figcaption', { class: 'small' },
          h('b', {}, `Level ${l.n}${l.attempt ? ` (try ${l.attempt + 1})` : ''}`), ` · ${l.cols}×${l.rows} · `,
          l.target ? `target ${l.target} · ` : '',
          l.spec?.name ? `${l.spec.name} · ` : '',
          l.variant && pz.variants.find((v) => v.id === l.variant && !v.base) ? `${pz.variants.find((v) => v.id === l.variant).name}${l.rects ? ` (${l.rects.length} made)` : ''}${l.blasts ? ` (${l.blasts.length} blown up)` : ''}${l.found ? ` (${l.found.length} of ${l.best} found)` : ''}${l.exact ? ` (exactly ${l.exact})` : ''}${l.route ? ` (path of ${l.route.length})` : ''}${slid ? ' (the plate after it slid; the last rectangle)' : ''} · ` : '',
          l.passed ? `${l.selected} taken (${pct(l.gridPct)}; best ${l.best}) · ${pct(l.timePct)} time left · +${l.points}${l.bonus ? ` +${l.bonus.total} bonus (${l.streak} in a row)` : ''}` : `lost: ${END_TEXT[l.reason] || l.reason}`,
          h('br'), h('span', { class: 'muted' }, `${l.passed ? `fixed by ${LOCK_TEXT[l.reason] || l.reason} · ` : ''}reaction ${l.reactionMs == null ? '-' : secs(l.reactionMs)} · used ${secs(l.usedMs)}`)));
    });
    modal(`${run.name || 'Run'}: ${run.total} points`, h('div', { class: 'pz-replays' }, cards.length ? cards : h('p', { class: 'muted' }, 'No levels played.')), undefined, { wide: true });
  }

  await load();
}

// Greed's rule variants, to add to a project (see samples.js).
const VARIANT_PRESETS = [
  { id: 'strategpea', name: 'StrategPEA', hint: '3 rectangles, 28 s', every: [4, 6], from: 3, rects: 3, timeLimitMs: 28000, target: { share: 0.6, shareTo: 0.9, rampTo: 40 } },
  { id: 'torpeado', name: 'TorPEAdo', hint: 'blow up a sprout, 10 s', every: [4, 7], from: 5, blasts: 1, timeLimitMs: 10000, target: { share: 0.85, shareTo: 0.95, rampTo: 40 } },
  { id: 'disapear', name: 'DisaPEAr', hint: 'remember the peas, 10 s', every: [5, 8], from: 7, mechanic: 'memoryTap', timeLimitMs: 10000, revealMs: 5000, find: { count: 3, addEvery: 6, max: 10 } },
  { id: 'peathfinder', name: 'PEAthfinder', hint: 'a path from start to flag, 25 s', every: [3, 5], from: 4, mechanic: 'pathDraw', size: 0.7, timeLimitMs: 25000, target: { share: 0.5, shareTo: 0.65, rampTo: 40 },
    introduce: [{ tile: 'courgette', from: 4, min: 1, max: 2, growEvery: 20 }] },
  { id: 'slippeary', name: 'SlipPEAry', hint: '3 rectangles, the plate slides down, 30 s', every: [4, 6], from: 10, rects: 3, gravity: true, refill: true, timeLimitMs: 30000, target: { share: 0.6, shareTo: 0.85, rampTo: 50 } },
  { id: 'exactlipea', name: 'ExactliPEA', hint: 'exactly N, 15 s', every: [8, 12], from: 25, exact: { min: 0.3, max: 0.7 }, options: { lockOnShrink: false }, timeLimitMs: 15000 },
  { id: 'carrotation', name: 'CarROTation', hint: 'only carrots count, 10 s', every: [5, 8], from: 30, values: { pea: 0, bigpea: 0, carrot: 1 }, counts: { carrot: 8 }, timeLimitMs: 10000, target: { share: 0.5, shareTo: 0.75, rampTo: 60 } },
];

const END_TEXT = { forbidden: 'took a forbidden tile', timeout: 'ran out of time', empty: 'took nothing', short: 'fell short of the target', exact: 'missed the exact number', quit: 'stopped', complete: 'cleared every level', practice: 'practice rounds done', unknown: 'unknown' };
const LOCK_TEXT = { end: 'reaching the end square', found: 'finding them all', lift: 'lifting', shrink: 'shrinking', timeout: 'time running out', forbidden: 'a forbidden tile', empty: 'lifting (empty)' };
