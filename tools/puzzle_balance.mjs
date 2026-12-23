#!/usr/bin/env node
// Puzzle difficulty curve: solves many random boards of each level and
// prints how much one perfect move could take, and the "par" score.
//
//   node tools/puzzle_balance.mjs                     Greed, 200 boards a level
//   node tools/puzzle_balance.mjs my.puzzle.json      an exported puzzle project
//   options: --seeds 500  --to 20 (last level)  --time 0.5 (share of time left
//            for par)  --variant strategpea (every level with that rule
//            variant)  --json out.json
//
// Columns: level, size, special tiles, best possible as % of the board (mean,
// worst 10%, min-max), how many rectangles tie for best (median: 1 = a single
// answer to find), par points, the level's target as % of the board, and
// its rule variant. With several rectangles (StrategPEA) "best" is the most
// they could take together.
import { readFileSync, writeFileSync } from 'node:fs';
import { greedProject } from '../static/js/puzzle/samples.js';
import { normalizePuzzleProject } from '../static/js/puzzle/model.js';
import { analyseLevels } from '../static/js/puzzle/analysis.js';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const file = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const project = file ? normalizePuzzleProject(JSON.parse(readFileSync(file, 'utf8'))) : greedProject();
const P = project.puzzle;
const seeds = Number(opt('seeds', 200));
const to = Number(opt('to', P.levels.length + (P.endless.enabled ? 10 : 0)));
const rows = analyseLevels(P, { seeds, to, timeFraction: Number(opt('time', 0.5)), variant: opt('variant', ''), blastSeeds: seeds });

const pct = (x) => `${x.toFixed(1)}%`.padStart(6);
console.log(`${project.name}: ${seeds} boards per level\n`);
console.log('level  size           specials  best mean  worst10  range          ties  par  target  variant');
for (const r of rows) {
  const specials = Object.entries(r.counts).filter(([id]) => id !== (r.spec.fill || P.fill)).map(([, n]) => n).join('+');
  console.log([
    `${String(r.n).padStart(3)}${r.spec.generated ? '∞' : ' '}`,
    `  ${`${r.spec.cols}x${r.spec.rows}${r.spec.shape !== 'rect' ? ` ${r.spec.shape}` : ''}${r.spec.rotate ? ` ↻${r.spec.rotate}` : ''}`.padEnd(15)}`,
    specials.padStart(8),
    `  ${pct(r.bestPct.mean)}   `,
    pct(r.bestPct.p10),
    `   ${pct(r.bestPct.min)}-${pct(r.bestPct.max).trim()}`.padEnd(17),
    String(r.ways).padStart(4),
    String(r.par).padStart(5),
    r.targetPct ? `  ${pct(r.targetPct)}` : '        ',
    r.variant && P.variants.find((v) => v.id === r.variant && !v.base) ? `  ${r.variantName}` : '',
  ].join(''));
}
const out = opt('json', null);
if (out) { writeFileSync(out, JSON.stringify(rows, null, 1)); console.log(`\nwritten ${out}`); }
