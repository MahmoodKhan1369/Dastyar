import { h, icon } from './dom.js';

const stack = [];
export const closeAllSheets = () => [...stack].forEach((close) => close(undefined));

/** برگهٔ پایینی؛ Promise با مقدار close برمی‌گردد. */
export function sheet(title, build) {
  return new Promise((resolve) => {
    const previous = document.activeElement;
    const close = (value) => {
      const i = stack.indexOf(close);
      if (i < 0) return;
      stack.splice(i, 1);
      root.remove();
      document.body.classList.toggle('no-scroll', stack.length > 0);
      previous?.focus?.({ preventScroll: true });
      resolve(value);
    };
    const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' },
      h('header', { class: 'sheet-head' }, h('h2', null, title),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'بستن', onclick: () => close(undefined) }, icon('close'))),
      h('div', { class: 'sheet-body' }, build(close)));
    const root = h('div', { class: 'overlay', onclick: (e) => { if (e.target === root) close(undefined); }, onkeydown: (e) => { if (e.key === 'Escape') close(undefined); } }, panel);
    stack.push(close);
    document.body.append(root);
    document.body.classList.add('no-scroll');
    panel.focus({ preventScroll: true });
  });
}

export const confirmDialog = (title, message, { ok = 'تأیید', danger = false } = {}) =>
  sheet(title, (close) => [
    h('p', null, message),
    h('div', { class: 'btn-row' },
      h('button', { type: 'button', class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => close(true) }, ok),
      h('button', { type: 'button', class: 'btn', onclick: () => close(false) }, 'انصراف')),
  ]).then(Boolean);

export const choose = (title, options, message) =>
  sheet(title, (close) => [
    message && h('p', null, message),
    h('div', { class: 'stack' }, options.map((o) => h('button', { type: 'button', class: `btn ${o.danger ? 'danger' : ''}`, onclick: () => close(o.value) }, o.label))),
  ]);

export function toast(message, { type = 'success', action, duration = 3500 } = {}) {
  let host = document.getElementById('toasts');
  if (!host) document.body.append((host = h('div', { id: 'toasts', 'aria-live': 'polite' })));
  const el = h('div', { class: `toast ${type}`, 'data-auto': duration > 0 }, h('span', null, message),
    action && h('button', { type: 'button', onclick: () => { el.remove(); action.run(); } }, action.label));
  host.append(el);
  // حداکثر دو پیام هم‌زمان؛ پیام‌های ماندگار (یادآوری) حذف نمی‌شوند
  [...host.querySelectorAll('[data-auto]')].slice(0, -2).forEach((t) => t.remove());
  if (duration) setTimeout(() => el.remove(), duration);
}
