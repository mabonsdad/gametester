// Seeded random numbers for puzzles: the same seed always gives the same
// board, so a level can be replayed, shared, analysed and compared fairly.

// A 32-bit seed from any mix of numbers and strings (FNV-1a).
export function seedFrom(...parts) {
  let h = 0x811c9dc5;
  for (const ch of parts.map((p) => String(p ?? '')).join('\u0001')) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export const randomSeed = () => (Math.random() * 2 ** 32) >>> 0;

// mulberry32 (the same generator as the card engine). Returns rng() in [0, 1)
// with helpers: rng.int(n) in [0, n), rng.range(a, b), rng.pick(list),
// rng.shuffle(list) (in place) and rng.spread(x) in [-x, x].
export function makeRng(seed) {
  let s = seed >>> 0;
  const rng = () => {
    let t = (s = (s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.int = (n) => Math.floor(rng() * n);
  rng.range = (a, b) => a + rng() * (b - a);
  rng.pick = (list) => list[rng.int(list.length)];
  rng.spread = (x) => (rng() * 2 - 1) * x;
  rng.shuffle = (list) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = rng.int(i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  return rng;
}
