// The "Share as a game" panel: share links that open a project's player
// view with no password (used by the card Playtest page and puzzles).
import * as api from '../api.js';
import { confirmDialog, field, fmtTime, h, toast } from '../ui.js';

// Share links: let other people play this game in the player view, no login.
// page: the player page the link opens (play.html for card games,
// puzzle.html for puzzles); opponents: offer the AI opponent choices.
export function sharePanel(project, { page = 'play.html', opponents = true, about = null } = {}) {
  const box = h('section', { class: 'panel' });
  if (api.getMode() !== 'server') {
    box.append(h('h2', {}, 'Share as a game'), h('p', { class: 'muted' }, 'Share links need the server (they work on the live site).'));
    return box;
  }
  const ai = api.serverInfo()?.ai || {};
  const avail = { random: true, anthropic: ai.anthropic?.keySet && ai.anthropic?.sdkInstalled, openai: ai.openai?.keySet && ai.openai?.model };
  const label = h('input', { type: 'text', placeholder: 'Who is it for? e.g. Friday playtest group' });
  const prov = { random: true, anthropic: !!avail.anthropic, openai: false };
  const limit = h('input', { type: 'number', min: 0, max: 5000, value: 300, class: 'narrow' });
  const list = h('div', {});
  const linkFor = (t) => new URL(`${page}#s=${t}`, location.href).href;
  const refresh = async () => {
    let shares = [];
    try { shares = await api.listShares(project.id); } catch (e) { list.replaceChildren(h('p', { class: 'warn-box small' }, e.message)); return; }
    list.replaceChildren(shares.length ? h('ul', { class: 'session-list' }, shares.map((s) => h('li', { class: s.revoked ? 'revoked' : '' },
      h('div', {},
        h('strong', {}, s.label), s.revoked ? h('span', { class: 'badge' }, 'switched off') : null,
        h('div', { class: 'muted small' }, opponents
          ? `${s.providers.join(', ')} · ${s.plays || 0} game(s) started · AI turns today ${(s.usage || {})[new Date().toISOString().slice(0, 10)] || 0}/${s.dailyLimit} · ${fmtTime(s.created)}`
          : `${s.plays || 0} game(s) started · ${fmtTime(s.created)}`)),
      s.revoked ? null : h('div', { class: 'row gap' },
        h('button', { class: 'btn small primary', onclick: () => navigator.clipboard.writeText(linkFor(s.token)).then(() => toast('Link copied')) }, 'Copy link'),
        h('a', { class: 'btn small', href: linkFor(s.token), target: '_blank', rel: 'noopener' }, 'Open'),
        h('button', { class: 'btn small danger', onclick: async () => { if (await confirmDialog('Switch off link', `Switch off "${s.label}"? People with the link will no longer be able to play.`, 'Switch off')) { await api.revokeShare(project.id, s.token); refresh(); } } }, 'Switch off'))))) : h('p', { class: 'muted small' }, 'No links yet.'));
  };
  box.append(
    h('h2', {}, 'Share as a game'),
    h('p', { class: 'muted small' }, about || 'A share link opens this game in the player view - rules, options, you against AI opponents - with no password. Every game played through it is saved here as a session.'),
    field('Label', label),
    !opponents ? null : h('div', { class: 'stack' },
      h('span', { class: 'field-label' }, 'Opponents players may choose'),
      ['random', 'anthropic', 'openai'].map((id) => h('label', { class: 'inline' },
        h('input', { type: 'checkbox', checked: prov[id], disabled: !avail[id], onchange: (e) => { prov[id] = e.target.checked; } }),
        ` ${{ random: 'Quick bots (free)', anthropic: 'Claude (uses your API credit)', openai: 'ChatGPT (uses your API credit)' }[id]}${avail[id] ? '' : ' - not set up'}`))),
    !opponents ? null : h('label', { class: 'inline small' }, 'Max AI turns per day ', limit),
    h('button', {
      class: 'btn', onclick: async () => {
        const providers = Object.keys(prov).filter((k) => prov[k] && avail[k]);
        try {
          const s = await api.createShare(project.id, { label: label.value.trim() || 'Shared game', providers, dailyLimit: parseInt(limit.value, 10) || 0 });
          await navigator.clipboard?.writeText(linkFor(s.token)).catch(() => {});
          toast('Link created and copied');
          label.value = '';
          refresh();
        } catch (e) { toast(e.message, 'error'); }
      },
    }, 'Create share link'),
    list);
  refresh();
  return box;
}
