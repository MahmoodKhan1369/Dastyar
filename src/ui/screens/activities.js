import { h, icon } from '../components/dom.js';
import { sheet } from '../components/overlay.js';
import { activityCard } from '../components/activityCard.js';
import { select, field, segmented } from '../components/fields.js';
import { pickDate, monthGrid, contactSelect } from '../components/pickers.js';
import { cardHandlers } from '../actions.js';
import { filterActivities, byStart } from '../../domain/reports.js';
import { ACTIVITY_TYPES, STATUSES, PRIORITIES, ACTIVITY_DEALS, CONTACT_TYPES, RECURRENCES } from '../../domain/constants.js';
import { propertyTitle } from '../../domain/models.js';
import * as cal from '../../lib/calendar.js';
import { toFa, normalizeSearch } from '../../lib/format.js';

// حالت فیلتر بین جابه‌جایی صفحه‌ها حفظ می‌شود
const state = { scope: 'upcoming', view: 'all', anchor: null, day: null, filters: {}, text: '' };
const SCOPES = { upcoming: 'پیشِ رو', overdue: 'عقب‌افتاده', past: 'گذشته', all: 'همه' };
const TYPE_OPTIONS = Object.fromEntries(ACTIVITY_TYPES.map((t) => [t.id, t.label]));
const VIEWS = { all: 'همه‌وقت', day: 'روز', week: 'هفته', month: 'ماه', quarter: 'فصل', year: 'سال' };

export async function activitiesScreen(ctx, { query }) {
  // ورود از داشبورد با حالت تازه؛ پارامتر از نشانی پاک می‌شود تا انتخاب‌های بعدی بمانند
  if (query.scope) {
    Object.assign(state, { scope: query.scope, view: 'all', filters: {}, text: '', day: null });
    history.replaceState(null, '', '#/activities');
  }
  state.anchor ??= cal.today();
  const [list, contacts, properties] = await Promise.all([ctx.services.activities.list(), ctx.services.contacts.list(), ctx.services.properties.list()]);
  const handlers = cardHandlers(ctx);
  const rules = new Map();
  for (const id of new Set(list.map((a) => a.seriesId).filter(Boolean))) rules.set(id, (await ctx.services.activities.getSeries(id))?.rule);
  const results = h('div');
  const nav = h('div');
  const filterBtn = h('button', { type: 'button', class: 'btn', onclick: openFilters });

  function draw() {
    const f = { ...state.filters, text: state.text, scope: state.scope === 'all' ? '' : state.scope };
    if (f.contactType) f.contactIds = new Set(contacts.filter((c) => c.type === f.contactType).map((c) => c.id));
    let period;
    if (state.view !== 'all') {
      period = cal.periodRange(state.view, state.anchor);
      f.from = period.from; f.to = period.to;
    }
    let found = filterActivities(list, f, normalizeSearch).sort(byStart);
    if (state.scope === 'past') found.reverse();
    // بدون بازهٔ زمانی، از هر کار تکرارشونده فقط نزدیک‌ترین نوبت نشان داده می‌شود
    const notes = new Map();
    if (state.view === 'all' && state.scope === 'upcoming') {
      const groups = new Map();
      found = found.filter((a) => {
        if (!a.seriesId) return true;
        const first = groups.get(a.seriesId);
        if (first) { first.n++; return false; }
        groups.set(a.seriesId, { id: a.id, n: 1, rule: rules.get(a.seriesId) });
        return true;
      });
      for (const g of groups.values()) notes.set(g.id, `تکرار ${RECURRENCES[g.rule] ?? ''} · ${toFa(g.n)} نوبت پیشِ رو`);
    }
    nav.replaceChildren();
    if (period) {
      const step = (n) => () => { state.anchor = cal.shiftPeriod(state.view, state.anchor, n); state.day = null; draw(); };
      nav.append(h('div', { class: 'cal-nav' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'بازهٔ قبل', onclick: step(-1) }, icon('prev')),
        h('button', { type: 'button', class: 'btn flat', onclick: async () => { const d = await pickDate(state.anchor); if (d) { state.anchor = d; state.day = null; draw(); } } }, period.label),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'بازهٔ بعد', onclick: step(1) }, icon('next'))));
      if (state.view === 'month') {
        const marks = Object.fromEntries(found.map((a) => [cal.keyOf(a.startAt), true]));
        nav.append(h('div', { class: 'card' }, monthGrid(state.anchor, { selected: state.day, marks, onPick: (d) => { state.day = state.day && cal.dateKey(state.day) === cal.dateKey(d) ? null : d; draw(); } })));
        if (state.day) found = found.filter((a) => cal.keyOf(a.startAt) === cal.dateKey(state.day));
      }
    }
    const count = Object.values(state.filters).filter(Boolean).length;
    filterBtn.textContent = count ? `فیلتر (${toFa(count)})` : 'فیلتر';

    const out = [h('p', { class: 'hint' }, `${toFa(found.length)} مورد`)];
    let last = '';
    for (const a of found.slice(0, 300)) {
      const k = cal.keyOf(a.startAt);
      if (k !== last) { out.push(h('h2', null, cal.formatDay(cal.toParts(a.startAt)))); last = k; }
      out.push(activityCard(a, { ...handlers, note: notes.get(a.id) }));
    }
    if (!found.length) out.push(h('div', { class: 'empty' }, h('p', null, 'کاری با این مشخصات پیدا نشد.'), h('a', { class: 'btn primary', href: '#/activity/new' }, 'ثبت کار')));
    if (found.length > 300) out.push(h('p', { class: 'hint' }, 'برای دیدن موارد دیگر، بازه یا فیلتر را محدودتر کنید.'));
    results.replaceChildren(...out);
  }

  async function openFilters() {
    const f = { ...state.filters };
    const result = await sheet('فیلتر کارها', (close) => {
      const dateBtn = (key, empty) => {
        const b = h('button', { type: 'button', class: 'btn picker', onclick: async () => { const d = await pickDate(f[key] ?? cal.today()); if (d) { f[key] = d; b.textContent = cal.formatDay(d); } } }, f[key] ? cal.formatDay(f[key]) : empty);
        return b;
      };
      const sel = (key, dict) => select(dict, f[key], { onchange: (e) => (f[key] = e.target.value) }, 'همه');
      const person = contactSelect(contacts, f.contactId, () => [], 'همه');
      return [
        field('از تاریخ', dateBtn('from', 'ابتدا')),
        field('تا تاریخ', dateBtn('to', 'انتها')),
        field('نوع فعالیت', sel('type', TYPE_OPTIONS)),
        field('موضوع معامله', sel('deal', ACTIVITY_DEALS)),
        field('دستهٔ مخاطب', sel('contactType', CONTACT_TYPES)),
        field('تکرار', sel('repeat', { yes: 'فقط تکرارشونده', no: 'فقط تک‌نوبتی' })),
        field('وضعیت', sel('status', STATUSES)),
        field('اولویت', sel('priority', PRIORITIES)),
        field('مخاطب', person.el),
        field('ملک', sel('propertyId', Object.fromEntries(properties.map((p) => [p.id, propertyTitle(p)])))),
        h('div', { class: 'btn-row' },
          h('button', { type: 'button', class: 'btn primary', onclick: () => close({ ...f, contactId: person.value }) }, 'اعمال'),
          h('button', { type: 'button', class: 'btn', onclick: () => close({}) }, 'حذف فیلترها')),
      ];
    });
    if (result) {
      state.filters = result;
      if (result.from || result.to) state.view = 'all';
      ctx.refresh();
    }
  }

  const el = h('div', null,
    h('div', { class: 'toolbar' },
      h('input', { type: 'search', placeholder: 'جستجو در کارها…', 'aria-label': 'جستجو', value: state.text, oninput: (e) => { state.text = e.target.value; draw(); } }),
      filterBtn),
    segmented(SCOPES, state.scope, (v) => { state.scope = v; state.day = null; draw(); }, 'وضعیت زمانی'),
    h('div', { class: 'two quick' },
      select(TYPE_OPTIONS, state.filters.type, { 'aria-label': 'نوع فعالیت', onchange: (e) => { state.filters.type = e.target.value; draw(); } }, 'همهٔ فعالیت‌ها'),
      select(ACTIVITY_DEALS, state.filters.deal, { 'aria-label': 'موضوع معامله', onchange: (e) => { state.filters.deal = e.target.value; draw(); } }, 'همهٔ معاملات')),
    segmented(VIEWS, state.view, (v) => { state.view = v; state.day = null; state.anchor = cal.today(); if (v !== 'all') { delete state.filters.from; delete state.filters.to; } draw(); }, 'نما'),
    nav, results);
  draw();
  return { title: 'کارها', el, nav: 'activities' };
}
