// Shared by the engine (English move text) and i18n.js (every language).

// A name with its own article ("The Piper") in the middle of a sentence:
// "the Piper", with no second "the" ("New card: the Piper", not "the The
// Piper"). before: the text in front of it. At the start, or after a colon
// or full stop, it keeps its capital.
export function named(v, before = '') {
  const x = String(v);
  if (!/^The \p{Lu}/u.test(x)) return x;
  if (/\bthe $/i.test(before)) return x.slice(4);
  return before && !/[.!?:\n]\s*$/.test(before) ? `the ${x.slice(4)}` : x;
}
