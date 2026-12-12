// Spirit unlocks (Werewolves: Spirits): which spirits a player may play as,
// earned by winning on this device. Everyone starts as a common spirit (no
// power). Two wins unlock the first spirits; a win as each of those unlocks
// the rest. Kept per game in this browser.
//
// Only games whose spirits have these ids use it; any other game has every
// spirit open. Add #spirits=all to the page address to open them all (for
// testing; not remembered).

export const SPIRIT_TIERS = [
  { spirits: ['moon', 'trust', 'fortune', 'hunger'], commonWins: 2 },
  { spirits: ['power', 'courage', 'panic'], winAsEach: ['moon', 'trust', 'fortune', 'hunger'] },
];

const KEY = 'cgtb.progress';
const blank = () => ({ common: 0, as: {}, shown: [], counted: [] });
const readAll = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };

export function readProgress(gameId) {
  const p = readAll()[gameId || ''] || {};
  return { ...blank(), ...p, as: { ...(p.as || {}) }, shown: [...(p.shown || [])], counted: [...(p.counted || [])] };
}

function writeProgress(gameId, p) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [gameId || '']: p })); } catch { /* private window: not kept */ }
}

const allOpen = () => /(^|[#&])spirits=all(&|$)/.test(location.hash || '');

// Does this game use the unlocks? (Its spirits include every tiered one.)
export const usesTiers = (spirits) => SPIRIT_TIERS.every((t) => t.spirits.every((id) => spirits.some((s) => s.id === id)));

// The tiers this progress has opened (0, 1 or 2).
export function tiersOpen(p) {
  let n = 0;
  for (const t of SPIRIT_TIERS) {
    const ok = t.commonWins != null ? p.common >= t.commonWins : t.winAsEach.every((id) => (p.as[id] || 0) > 0);
    if (!ok) break;
    n++;
  }
  return n;
}

// The spirit ids this player may pick (all of them for a game without tiers).
export function openSpirits(gameId, spirits) {
  if (!usesTiers(spirits) || allOpen()) return new Set(spirits.map((s) => s.id));
  const n = tiersOpen(readProgress(gameId));
  return new Set(SPIRIT_TIERS.slice(0, n).flatMap((t) => t.spirits));
}

// Why a spirit is still locked, and how far along the player is.
export function lockNote(gameId, spirits, id) {
  if (!usesTiers(spirits) || allOpen()) return '';
  const p = readProgress(gameId);
  const k = SPIRIT_TIERS.findIndex((t) => t.spirits.includes(id));
  if (k < 0 || k < tiersOpen(p)) return '';
  const name = (sid) => (spirits.find((s) => s.id === sid)?.name || sid).replace(/ Spirit$/, '');
  if (k === 0 || tiersOpen(p) < k) return '';
  const t = SPIRIT_TIERS[k];
  const done = t.winAsEach.filter((sid) => (p.as[sid] || 0) > 0);
  return `Win a game as each of ${t.winAsEach.map(name).join(', ').replace(/, ([^,]*)$/, ' and $1')} to unlock.${done.length ? ` Won as: ${done.map(name).join(', ')}.` : ''}`;
}

// A finished game: count a win (once per game). -> the tiers it newly opens
// (their indexes), whose news has not been shown yet.
export function recordResult(gameId, spirits, { won, spirit, gameKey }) {
  if (!usesTiers(spirits)) return [];
  const p = readProgress(gameId);
  if (gameKey && p.counted.includes(gameKey)) return pendingNews(gameId, spirits);
  if (gameKey) p.counted = [...p.counted, gameKey].slice(-30);
  if (won) {
    if (!spirit || spirit === 'none') p.common += 1;
    else p.as[spirit] = (p.as[spirit] || 0) + 1;
  }
  writeProgress(gameId, p);
  return pendingNews(gameId, spirits);
}

// Tiers opened whose news the player has not seen.
export function pendingNews(gameId, spirits) {
  if (!usesTiers(spirits)) return [];
  const p = readProgress(gameId);
  return SPIRIT_TIERS.map((_, i) => i).filter((i) => i < tiersOpen(p) && !p.shown.includes(i));
}

export function markNewsShown(gameId, tier) {
  const p = readProgress(gameId);
  if (!p.shown.includes(tier)) p.shown.push(tier);
  writeProgress(gameId, p);
}
