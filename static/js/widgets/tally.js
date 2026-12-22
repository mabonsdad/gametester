// A score tally: a panel that adds up a result line by line with counting
// numbers, then waits for the player to continue. Tapping while it counts
// skips to the end; tapping (or Enter / Space) after that continues.
//
//   const tl = tally(container, {
//     title: 'Level 3 cleared',
//     rows: [{ label: 'Plate', value: 42, suffix: '%' }, { label: 'Time left', value: 55, suffix: '%' }],
//                                       (a row may have prefix, format and cls)
//     result: { label: 'Level score', value: 231 },
//     total: { label: 'Total', from: 400, to: 631 },
//     button: 'Next level',             (or buttons: [{ label, value, kind }])
//   });
//   const choice = await tl.done;   the button's value (the first button's for
//                                   a tap elsewhere or Enter); also tl.skip(), tl.close()
import { h } from '../ui.js';
import { countAt, frameLoop, now, reducedMotion } from './loop.js';

export function tally(container, { title = '', subtitle = '', rows = [], result = null, total = null, button = 'OK', buttons = null, extra = null, tone = 'good', stepMs = 520, mascot = '' } = {}) {
  const line = (r, cls = '') => {
    const v = h('b', { class: 'wg-tally-value' }, '');
    const row = h('div', { class: `wg-tally-row ${cls}` }, h('span', {}, r.label), h('span', { class: 'wg-tally-num' }, r.prefix || '', v, r.suffix || ''));
    return { row, v, r };
  };
  const lines = rows.map((r) => line(r, r.cls || ''));
  const res = result ? line(result, 'wg-tally-result') : null;
  const tot = total ? line({ ...total, value: total.to }, 'wg-tally-total') : null;
  const choices = buttons?.length ? buttons : [{ label: button, value: true, kind: 'primary' }];
  const btns = choices.map((c) => h('button', { class: `wg-btn ${c.kind || ''}`, type: 'button' }, c.label));
  const btn = btns[0];
  const panel = h('div', { class: `wg-tally wg-tone-${tone}`, role: 'dialog', 'aria-label': title },
    // (mascot: a character's picture, giving the result from the card's corner.)
    mascot ? h('img', { class: 'wg-tally-mascot', src: mascot, alt: '' }) : null,
    title ? h('h2', {}, title) : null,
    subtitle ? h('p', { class: 'wg-tally-sub' }, subtitle) : null,
    lines.map((l) => l.row), res?.row, tot?.row, extra, h('div', { class: 'wg-tally-actions' }, btns));
  const el = h('div', { class: 'wg-tally-wrap' }, panel);
  container.append(el);
  const steps = [...lines, res, tot].filter(Boolean);
  steps.forEach((s) => { s.row.classList.add('wg-hidden'); s.v.textContent = String(s.r.from ?? 0); });
  let resolve;
  const done = new Promise((r) => { resolve = r; });
  let finished = false;
  let loop = null;
  const fmt = (s, x) => (s.r.format ? s.r.format(x) : String(x));
  const finish = () => {
    loop?.stop();
    finished = true;
    steps.forEach((s) => { s.row.classList.remove('wg-hidden'); s.v.textContent = fmt(s, s.r.value); });
    panel.classList.add('wg-tally-done');
    btn.focus({ preventScroll: true });
  };
  const close = (value = choices[0].value) => {
    document.removeEventListener('keydown', onKey);
    el.remove();
    resolve(value);
  };
  // Only a press that starts on the panel counts (the finger that fixed the
  // selection may still be down and lift over it).
  let armed = false;
  const press = (e, value) => {
    e?.stopPropagation?.();
    if (e?.type === 'pointerup' && !armed) return;
    armed = false;
    if (!finished) finish(); else close(value);
  };
  const onKey = (e) => {
    // (Enter on a focused button is its click.)
    if ((e.key === 'Enter' || e.key === ' ') && !btns.includes(document.activeElement)) { e.preventDefault(); press(); }
  };
  el.addEventListener('pointerdown', () => { armed = true; });
  el.addEventListener('pointerup', (e) => press(e));
  btns.forEach((b, i) => {
    b.addEventListener('pointerup', (e) => press(e, choices[i].value));
    // Keyboard (and any click not already handled by the pointer).
    b.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail === 0) { finished = true; close(choices[i].value); } });
  });
  document.addEventListener('keydown', onKey);
  if (reducedMotion() || !steps.length) finish();
  else {
    const t0 = now();
    loop = frameLoop((tm) => {
      const el2 = tm - t0;
      let all = true;
      steps.forEach((s, i) => {
        const start = i * stepMs;
        if (el2 < start) { all = false; return; }
        s.row.classList.remove('wg-hidden');
        const x = countAt(s.r.from ?? 0, s.r.value, el2 - start, stepMs * 0.85);
        s.v.textContent = fmt(s, x);
        if (x !== s.r.value) all = false;
      });
      if (all) finish();
    }).start();
  }
  return { el, done, skip: finish, close };
}
