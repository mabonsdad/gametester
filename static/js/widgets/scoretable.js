// A high score table with tabs (e.g. "Top scores", "Highest level",
// "Quickest to 500"). Generic: each tab gives its columns and rows.
//
//   scoreTabs({ tabs: [{ id, label, columns: [{ label, value: (row) => text, cls }], rows, empty }],
//               highlight: rowId, limit: 10, initial: tabId })
import { h } from '../ui.js';
import { ordinal, t } from '../i18n.js';

export function scoreTabs({ tabs, highlight = null, limit = 10, initial = null, title = '' }) {
  let active = tabs.find((x) => x.id === initial)?.id || tabs[0]?.id;
  const body = h('div', { class: 'wg-scores-body' });
  const bar = h('div', { class: 'wg-scores-tabs', role: 'tablist' });
  const el = h('section', { class: 'wg-scores' }, title ? h('h3', {}, title) : null, bar, body);
  const draw = () => {
    bar.replaceChildren(...tabs.map((tab) => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(tab.id === active), class: tab.id === active ? 'on' : '',
      onclick: () => { active = tab.id; draw(); },
    }, tab.label)));
    const tab = tabs.find((x) => x.id === active);
    if (!tab) { body.replaceChildren(); return; }
    let rows = tab.rows.slice(0, limit);
    // Your entry, even if it is further down.
    const mineAt = highlight ? tab.rows.findIndex((r) => r.id === highlight) : -1;
    if (mineAt >= limit) rows = [...rows.slice(0, limit - 1), tab.rows[mineAt]];
    body.replaceChildren(rows.length ? h('table', { class: 'wg-scores-table' },
      h('thead', {}, h('tr', {}, h('th', {}, '#'), tab.columns.map((c) => h('th', { class: c.cls || '' }, c.label)))),
      h('tbody', {}, rows.map((r) => {
        const place = tab.rows.indexOf(r) + 1;
        return h('tr', { class: r.id === highlight ? 'mine' : '' },
          h('td', { class: 'wg-place' }, ordinal(place)),
          tab.columns.map((c) => h('td', { class: c.cls || '' }, c.value(r))));
      }))) : h('p', { class: 'wg-scores-empty' }, tab.empty || t('No scores yet.')));
  };
  draw();
  return { el, redraw: draw, show(id) { active = id; draw(); } };
}
