import { h } from './dom.js';
import { formatAmountInput, formatNumber } from '../../lib/format.js';

let seq = 0;
export function field(label, control, { name, hint } = {}) {
  const input = control.matches('input,select,textarea') ? control : control.querySelector('input,select,textarea');
  if (input && !input.id) input.id = `f${++seq}`;
  const labelEl = h(input ? 'label' : 'span', { class: 'label', for: input?.id }, label);
  return h('div', { class: 'field', 'data-field': name }, labelEl, control, hint && h('small', { class: 'hint' }, hint), h('small', { class: 'error', role: 'alert' }));
}

export function showErrors(form, errors) {
  form.querySelectorAll('.error').forEach((e) => (e.textContent = ''));
  let first;
  for (const [name, message] of Object.entries(errors)) {
    const el = form.querySelector(`[data-field="${name}"]`);
    if (!el) continue;
    el.querySelector('.error').textContent = message;
    first ??= el;
  }
  first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  return Boolean(first);
}

export function moneyInput(value, attrs = {}) {
  const el = h('input', {
    ...attrs, type: 'text', inputmode: 'numeric', autocomplete: 'off', class: 'money',
    value: value === null || value === undefined ? '' : formatNumber(value),
    oninput: () => {
      const { text, caret } = formatAmountInput(el.value, el.selectionStart ?? el.value.length);
      el.value = text;
      el.setSelectionRange(caret, caret);
    },
  });
  return el;
}

export const select = (dict, value, attrs = {}, blank) =>
  h('select', attrs, blank !== undefined && h('option', { value: '' }, blank),
    Object.entries(dict).map(([k, v]) => h('option', { value: k, selected: k === value }, v)));
export const options = (list) => Object.fromEntries(list.map((x) => [x, x]));

export function segmented(dict, value, onChange, label) {
  const el = h('div', { class: 'segmented', role: 'group', 'aria-label': label });
  const draw = () => el.replaceChildren(...Object.entries(dict).map(([k, v]) => h('button', {
    type: 'button', 'data-value': k, 'aria-pressed': String(k === value), onclick: () => { value = k; draw(); onChange(k); },
  }, v)));
  draw();
  return el;
}
