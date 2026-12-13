// Looks for the player view. A project picks one with project.theme (an id
// below); everything else about the game still comes from the project, so a
// theme only changes the presentation: a stylesheet (css/themes/<id>.css),
// opponent names and a few words.

export const THEMES = {
  '': {
    label: 'Classic (green felt)',
    logo: '🂡',
    opponents: [['Ava', '🦊'], ['Ben', '🐻'], ['Cai', '🦉'], ['Dot', '🐢'], ['Eli', '🐙']],
    feedTitle: 'What happened',
    feedShort: 'History',
    start: 'Start game ▶',
    tagline: '',
    yourTurn: 'Your turn',
  },
  werewolf: {
    label: 'Werewolf village (moonlit night)',
    logo: '🐺',
    opponents: [['Charlie', '🧓'], ['Artemis', '🧔'], ['Sabrina', '👩‍🌾'], ['Constable Vey', '💂'], ['Brother Ash', '🧙‍♂️']],
    feedTitle: 'Village chronicle',
    feedShort: 'Chronicle',
    start: 'Enter the village 🌕',
    tagline: 'The moon is rising over the mountain villages, and the spirits are restless.',
    // Who the player is: the first line of How to Play.
    premise: 'In this tricksy card game, based on the beloved roles of the social game Werewolves, you play as the spirits of chaos, manipulating the villagers to get them to use their powers to their fullest potential, whether for good or evil.',
    yourTurn: 'Your turn',
    // Zones named by a symbol in messages (and a key to them in the rules).
    symbols: { day: '☀️', night: '🌙' },
    // Gold, ivory, blood red and moonlight.
    confetti: ['#e9c46a', '#f7e7b0', '#c9a227', '#b3242f', '#e4e7f2', '#8fa3d9'],
  },
};

export const themeOf = (project) => THEMES[project?.theme] ? { id: project.theme, ...THEMES[project.theme] } : { id: '', ...THEMES[''] };

// Load the theme's stylesheet and mark the page with it.
// Resolves once the theme's stylesheet has loaded (at most `timeout` ms), so
// the loading screen is not taken down to show a page without its look.
export function themeLoaded(timeout = 2500) {
  const root = document.documentElement;
  const link = document.getElementById('pv-theme-css');
  const ready = () => root.classList.add('pv-theme-ready');
  if (!link) { ready(); return Promise.resolve(); }
  if (root.classList.contains('pv-theme-ready')) return Promise.resolve();
  try { if (link.sheet?.cssRules?.length) { ready(); return Promise.resolve(); } } catch { /* not readable yet */ }
  return new Promise((ok) => {
    const done = () => { ready(); ok(); };
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
    setTimeout(done, timeout);
  });
}

export function applyTheme(project) {
  const t = themeOf(project);
  document.body.classList.forEach((c) => { if (c.startsWith('theme-') && c !== `theme-${t.id}`) document.body.classList.remove(c); });
  const kept = document.getElementById('pv-theme-css');
  // (Already there from the loading screen: kept, so the background stays.)
  if (t.id && kept?.getAttribute('href') === `css/themes/${t.id}.css`) return t;
  kept?.remove();
  document.documentElement.classList.remove('pv-theme-ready');
  if (t.id) {
    document.body.classList.add(`theme-${t.id}`);
    const link = document.createElement('link');
    link.id = 'pv-theme-css';
    link.rel = 'stylesheet';
    link.href = `css/themes/${t.id}.css`;
    document.head.append(link);
  }
  return t;
}
