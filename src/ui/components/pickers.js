import { h, icon } from './dom.js';
import { sheet } from './overlay.js';
import { CONTACT_TYPES } from '../../domain/constants.js';
import { contactName } from '../../domain/models.js';
import * as cal from '../../lib/calendar.js';
import { toFa, formatOffset, formatPhone, normalizeSearch } from '../../lib/format.js';
import { config } from '../../config/config.js';

/** شبکهٔ ماه؛ برای انتخابگر تاریخ و نمای ماهانه مشترک است. */
export function monthGrid({ jy, jm }, { selected, marks = {}, onPick }) {
  const first = { jy, jm, jd: 1 };
  const todayKey = cal.dateKey(cal.today());
  const selKey = selected ? cal.dateKey(selected) : '';
  const cells = [];
  for (let i = 0; i < cal.weekday(first); i++) cells.push(h('span'));
  for (let jd = 1; jd <= cal.monthLength(jy, jm); jd++) {
    const d = { jy, jm, jd };
    const k = cal.dateKey(d);
    cells.push(h('button', {
      type: 'button', 'data-date': k, 'aria-label': cal.formatDay(d), 'aria-pressed': k === selKey ? 'true' : 'false',
      class: `day ${k === selKey ? 'selected' : ''} ${k === todayKey ? 'today' : ''} ${cal.weekday(d) === 6 ? 'friday' : ''}`,
      onclick: () => onPick(d),
    }, toFa(jd), marks[k] ? h('i') : null));
  }
  return h('div', { class: 'month-grid' }, cal.WEEKDAYS_SHORT.map((w) => h('b', null, w)), cells);
}

export function pickDate(initial = cal.today(), title = 'انتخاب تاریخ') {
  return sheet(title, (close) => {
    let view = { ...initial };
    const body = h('div');
    const draw = () => {
      const years = [];
      const now = cal.today().jy;
      for (let y = Math.min(now - 5, view.jy); y <= Math.max(now + 10, view.jy); y++) years.push(y);
      const step = (n) => () => { view = cal.addMonths({ ...view, jd: 1 }, n); draw(); };
      body.replaceChildren(
        h('div', { class: 'cal-nav' },
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'ماه قبل', onclick: step(-1) }, icon('prev')),
          h('select', { 'aria-label': 'ماه', onchange: (e) => { view = { ...view, jm: Number(e.target.value) }; draw(); } },
            cal.MONTHS.map((m, i) => h('option', { value: i + 1, selected: view.jm === i + 1 }, m))),
          h('select', { 'aria-label': 'سال', onchange: (e) => { view = { ...view, jy: Number(e.target.value) }; draw(); } },
            years.map((y) => h('option', { value: y, selected: view.jy === y }, toFa(y)))),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'ماه بعد', onclick: step(1) }, icon('next'))),
        monthGrid(view, { selected: initial, onPick: close }),
        h('div', { class: 'btn-row' },
          h('button', { type: 'button', class: 'btn', onclick: () => close(cal.today()) }, 'امروز'),
          h('button', { type: 'button', class: 'btn', onclick: () => close(cal.addDays(cal.today(), 1)) }, 'فردا')));
    };
    draw();
    return body;
  });
}

const ITEM = 44;
/** چرخ اسکرولی با دکمه‌های کم/زیاد و پشتیبانی صفحه‌کلید */
export function wheel(label, values, initial, format = toFa) {
  let index = Math.max(0, values.indexOf(initial));
  const items = values.map((v, i) => h('div', { class: 'wheel-item', onclick: () => go(i) }, format(v)));
  const list = h('div', { class: 'wheel-list', tabindex: '0', role: 'spinbutton', 'aria-label': label }, h('div', { class: 'wheel-pad' }), items, h('div', { class: 'wheel-pad' }));
  const listeners = [];
  const mark = () => {
    items.forEach((el, i) => el.classList.toggle('active', i === index));
    list.setAttribute('aria-valuenow', values[index]);
  };
  const go = (i, smooth = true) => {
    index = Math.min(values.length - 1, Math.max(0, i));
    list.scrollTo({ top: index * ITEM, behavior: smooth ? 'smooth' : 'auto' });
    mark();
    listeners.forEach((f) => f());
  };
  let timer;
  // مقدار پس از توقف اسکرول کاربر خوانده می‌شود
  list.addEventListener('scroll', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const i = Math.round(list.scrollTop / ITEM);
      if (i !== index && items[i]) { index = i; mark(); listeners.forEach((f) => f()); }
    }, 90);
  });
  list.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') { e.preventDefault(); go(index - 1); }
    if (e.key === 'ArrowDown') { e.preventDefault(); go(index + 1); }
  });
  requestAnimationFrame(() => { list.scrollTop = index * ITEM; mark(); });
  mark();
  return {
    el: h('div', { class: 'wheel', 'data-wheel': label },
      h('span', { class: 'wheel-label' }, label),
      h('button', { type: 'button', class: 'step', 'aria-label': `کم کردن ${label}`, onclick: () => go(index - 1) }, '−'),
      list,
      h('button', { type: 'button', class: 'step', 'aria-label': `زیاد کردن ${label}`, onclick: () => go(index + 1) }, '+')),
    get value() { return values[index]; },
    set(v) { go(values.indexOf(v), false); },
    onChange: (f) => listeners.push(f),
  };
}
const range = (n) => Array.from({ length: n }, (_, i) => i);
const two = (v) => toFa(String(v).padStart(2, '0'));

export function pickTime(hour, minute) {
  return sheet('انتخاب ساعت', (close) => {
    const hw = wheel('ساعت', range(24), hour, two);
    const mw = wheel('دقیقه', range(60), minute, two);
    return [
      h('div', { class: 'wheels', dir: 'ltr' }, hw.el, mw.el),
      h('div', { class: 'chips' }, [9, 10, 12, 16, 18, 20].map((x) => h('button', { type: 'button', class: 'chip', onclick: () => { hw.set(x); mw.set(0); } }, toFa(`${x}:00`)))),
      h('button', { type: 'button', class: 'btn primary block', onclick: () => close({ hour: hw.value, minute: mw.value }) }, 'تأیید ساعت'),
    ];
  });
}

/** خروجی: عدد دقیقه، null (بدون یادآوری) یا undefined (انصراف) */
export function pickReminder(current) {
  const { min, max, presets } = config.reminder;
  return sheet('زمان یادآوری', (close) => {
    const start = current ?? config.reminder.default;
    const hw = wheel('ساعت', range(9), Math.floor(start / 60));
    const mw = wheel('دقیقه', range(60), start % 60);
    const total = () => Math.min(max, Math.max(min, hw.value * 60 + mw.value));
    const out = h('p', { class: 'reminder-value', 'aria-live': 'polite' }, formatOffset(start));
    const update = () => { out.textContent = formatOffset(total()); };
    hw.onChange(update); mw.onChange(update);
    return [
      out,
      h('div', { class: 'wheels', dir: 'ltr' }, hw.el, mw.el),
      h('div', { class: 'chips' }, presets.map((p) => h('button', {
        type: 'button', class: 'chip', 'data-preset': p, onclick: () => { hw.set(Math.floor(p / 60)); mw.set(p % 60); },
      }, formatOffset(p)))),
      h('p', { class: 'hint' }, 'از ۱ دقیقه تا ۸ ساعت قبل'),
      h('div', { class: 'btn-row' },
        h('button', { type: 'button', class: 'btn primary', onclick: () => close(total()) }, 'تأیید'),
        h('button', { type: 'button', class: 'btn', onclick: () => close(null) }, 'بدون یادآوری')),
    ];
  });
}

/** انتخاب رکورد با جستجو. items: {id, title, sub} */
export function pickRecord(title, items, emptyText) {
  return sheet(title, (close) => {
    const list = h('div', { class: 'stack' });
    const draw = (q = '') => {
      const found = items.filter((i) => normalizeSearch(`${i.title} ${i.sub}`).includes(normalizeSearch(q)));
      list.replaceChildren(...(found.length
        ? found.slice(0, 100).map((i) => h('button', { type: 'button', class: 'row', onclick: () => close(i) }, h('strong', null, i.title), h('small', null, i.sub)))
        : [h('p', { class: 'hint' }, items.length ? 'موردی پیدا نشد.' : emptyText)]));
    };
    draw();
    return [h('input', { type: 'search', placeholder: 'جستجو…', 'aria-label': 'جستجو', oninput: (e) => draw(e.target.value) }), list];
  });
}

/**
 * انتخاب مخاطب: دسته‌های مرتبط بالا می‌آیند، ولی جستجو و دسته‌ها همهٔ مخاطبین را پوشش می‌دهد.
 */
export function pickContact(people, preferred = [], title = 'انتخاب مخاطب') {
  return sheet(title, (close) => {
    let category = '';
    let q = '';
    const list = h('div', { class: 'stack' });
    const row = (c) => h('button', { type: 'button', class: 'row', onclick: () => close(c) },
      h('strong', null, contactName(c)), h('small', null, [CONTACT_TYPES[c.type], formatPhone(c.mobile || c.phone)].filter(Boolean).join(' · ')));
    const draw = () => {
      const found = people.filter((c) => (!category || c.type === category) && matchContact(c, q));
      const top = found.filter((c) => preferred.includes(c.type));
      const rest = found.filter((c) => !preferred.includes(c.type));
      const out = [];
      if (top.length) out.push(h('h3', null, `پیشنهادی (${preferred.map((t) => CONTACT_TYPES[t]).join('، ')})`), ...top.map(row));
      if (rest.length) out.push(top.length ? h('h3', null, 'سایر مخاطبین') : null, ...rest.slice(0, 100).map(row));
      if (!found.length) out.push(h('p', { class: 'hint' }, people.length ? 'موردی پیدا نشد.' : 'هنوز مخاطبی ثبت نشده است.'));
      list.replaceChildren(...out.filter(Boolean));
    };
    const chips = h('div', { class: 'chips scroll' });
    const drawChips = () => chips.replaceChildren(...Object.entries({ '': 'همه', ...CONTACT_TYPES }).map(([k, v]) => h('button', {
      type: 'button', class: 'chip', 'data-category': k, 'aria-pressed': String(k === category), onclick: () => { category = k; drawChips(); draw(); },
    }, v)));
    drawChips(); draw();
    return [h('input', { type: 'search', placeholder: 'نام یا شماره…', 'aria-label': 'جستجوی مخاطب', oninput: (e) => { q = e.target.value; draw(); } }), chips, list];
  });
}

export const matchContact = (c, q) => normalizeSearch(`${contactName(c)} ${c.mobile} ${c.phone}`).includes(normalizeSearch(q));

/** فیلد انتخاب مخاطب با دکمه؛ مقدار = شناسه یا رشتهٔ خالی */
export function contactSelect(people, value, getPreferred, empty = 'انتخاب مخاطب') {
  const button = h('button', { type: 'button', class: 'btn picker' });
  const clear = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'حذف انتخاب', onclick: () => set('') }, icon('close'));
  const wrap = h('div', { class: 'with-btn' }, button, clear);
  let current = '';
  function set(id) {
    const c = people.find((x) => x.id === id);
    current = c?.id ?? '';
    button.textContent = c ? contactName(c) : empty;
    clear.hidden = !c;
  }
  button.addEventListener('click', async () => { const c = await pickContact(people, getPreferred()); if (c) set(c.id); });
  set(value);
  return { el: wrap, get value() { return current; } };
}
