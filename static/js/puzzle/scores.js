// Puzzle high scores: one entry per finished run, shown as three tables -
// the highest score, the highest level reached in one sitting, and the
// quickest (in play time) to reach each milestone score.
//
// Entries are kept per share link (puzzlescores/<token>.json) or per project
// for the test bench (projects/<id>/puzzlescores.json); backend/storage.py
// checks and trims them the same way as keepScores below.
import { levelsCleared } from './run.js';

export const KEEP = 100; // per table: the best KEEP by score, by level and for each milestone

export function runEntry(run, { sid, when = Date.now() } = {}) {
  return {
    id: String(sid),
    name: String(run.name || 'Player').slice(0, 24),
    score: run.total,
    level: levelsCleared(run),
    ms: run.playMs,
    reach: Object.fromEntries(Object.entries(run.reach).map(([k, v]) => [String(k), v])),
    end: run.end || '',
    when,
    // The game's star rating (1-5), when it has one.
    ...(run.rating?.stars ? { stars: run.rating.stars } : {}),
  };
}

const byScore = (a, b) => b.score - a.score || a.when - b.when;
const byLevel = (a, b) => b.level - a.level || b.score - a.score || a.when - b.when;
const byReach = (m) => (a, b) => a.reach[m] - b.reach[m] || a.when - b.when;

// Merge new entries in (each run once) and keep what any table can show.
export function keepScores(list, entries = [], keep = KEEP) {
  const all = new Map();
  for (const e of [...(list || []), ...entries]) if (e?.id && !all.has(e.id)) all.set(e.id, { reach: {}, ...e });
  const rows = [...all.values()];
  const kept = new Set();
  for (const sorted of [rows.slice().sort(byScore), rows.slice().sort(byLevel)]) sorted.slice(0, keep).forEach((e) => kept.add(e));
  const marks = new Set(rows.flatMap((e) => Object.keys(e.reach || {})));
  for (const m of marks) rows.filter((e) => e.reach[m] != null).sort(byReach(m)).slice(0, keep).forEach((e) => kept.add(e));
  return [...kept].sort(byScore);
}

// The three tables. milestones: the project's (only those shown).
export function scoreTables(list, milestones = []) {
  const rows = (list || []).map((e) => ({ reach: {}, ...e }));
  return {
    score: rows.slice().sort(byScore),
    level: rows.filter((e) => e.level > 0).sort(byLevel),
    fastest: milestones.map((m) => ({ milestone: m, rows: rows.filter((e) => e.reach[m] != null).sort(byReach(m)) })),
  };
}

// Where an entry places in each table (1-based, or null).
export function placings(list, id, milestones = []) {
  const T = scoreTables(list, milestones);
  const at = (rows) => { const i = rows.findIndex((e) => e.id === id); return i < 0 ? null : i + 1; };
  return {
    score: at(T.score),
    level: at(T.level),
    fastest: Object.fromEntries(T.fastest.map((f) => [f.milestone, at(f.rows)])),
  };
}
