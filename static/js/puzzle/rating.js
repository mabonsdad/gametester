// Star ratings: 1 to 5 stars for a level and for a whole game.
//
// A level's grade (0-100) is how close it came to the best there was (the
// share of the solver's best, at most 100). Where every cleared level gets
// it all (DisaPEAr: every pea; ExactliPEA: the exact number), it is how
// quick the player was: half for clearing it, half for the time left. A
// lost try grades 0.
//
// A game's grade is the mean over every try, lost ones included, so a game
// of near-perfect levels with no lives lost earns 5 stars, and a game that
// lost its lives early earns few.
//
// The best a level could be (rec.best reached or beaten) is a "perfect":
// the page stamps it (PERFECT!, or EXACT! / ALL FOUND! where every cleared
// level reaches it, and BEAT THE SOLVER! past the solver's best).

export const STAR_GRADES = [50, 70, 85, 95]; // the grade for 2, 3, 4 and 5 stars

// Kinds of level where a cleared level always reaches the best.
const ALL_OR_NOTHING = new Set(['memory', 'exact']);

export function levelGrade(rec, kind = '') {
  if (!rec?.passed) return 0;
  if (ALL_OR_NOTHING.has(kind)) return 50 + Math.max(0, Math.min(100, rec.timePct || 0)) / 2;
  if (!rec.best) return 100;
  return Math.max(0, Math.min(100, (100 * rec.selected) / rec.best));
}

export function starsFor(grade) {
  return 1 + STAR_GRADES.filter((g) => grade >= g - 1e-9).length;
}

// -> { grade, stars } for a run's levels (each with its grade).
export function gameRating(levels = []) {
  if (!levels.length) return { grade: 0, stars: 1 };
  const grade = levels.reduce((t, l) => t + (l.grade ?? 0), 0) / levels.length;
  return { grade: Math.round(grade * 10) / 10, stars: starsFor(grade) };
}

// What a cleared level's stamp says: 'perfect' | 'beaten' | 'exact' |
// 'found' | null.
export function stampOf(rec, kind = '') {
  if (!rec?.passed || !rec.best) return null;
  if (kind === 'exact') return 'exact';
  if (kind === 'memory') return 'found';
  if (rec.selected > rec.best) return 'beaten';
  return rec.selected >= rec.best ? 'perfect' : null;
}
