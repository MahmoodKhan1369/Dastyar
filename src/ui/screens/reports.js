import { h, icon } from '../components/dom.js';
import { segmented } from '../components/fields.js';
import { filterActivities, summarize } from '../../domain/reports.js';
import { typeOf } from '../../domain/constants.js';
import * as cal from '../../lib/calendar.js';
import { toFa } from '../../lib/format.js';

const state = { kind: 'month', anchor: null };

export async function reportsScreen(ctx) {
  state.anchor ??= cal.today();
  const list = await ctx.services.activities.list();
  const body = h('div');
  const draw = () => {
    const period = state.kind === 'all' ? null : cal.periodRange(state.kind, state.anchor);
    const s = summarize(filterActivities(list, period ? { from: period.from, to: period.to } : {}));
    const step = (n) => () => { state.anchor = cal.shiftPeriod(state.kind, state.anchor, n); draw(); };
    const stat = (label, n, cls = '') => h('div', { class: `stat ${cls}` }, h('b', null, toFa(n)), h('span', null, label));
    const bar = (label, n, max, extra) => h('div', { class: 'bar' }, h('span', null, label), h('i', null, h('u', { style: `width:${(n / max) * 100}%` })), h('b', null, extra ?? toFa(n)));
    const table = (title, bucket, format) => {
      const rows = Object.entries(bucket).sort(([a], [b]) => b.localeCompare(a));
      if (!rows.length) return null;
      const max = Math.max(...rows.map(([, v]) => v.total));
      return h('section', null, h('h2', null, title), h('div', { class: 'card' }, rows.slice(0, 62).map(([k, v]) => bar(format(k), v.total, max, `${toFa(v.done)} از ${toFa(v.total)}`))));
    };
    const types = Object.entries(s.byType).sort(([, a], [, b]) => b - a);
    body.replaceChildren(...[
      period && h('div', { class: 'cal-nav' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'بازهٔ قبل', onclick: step(-1) }, icon('prev')),
        h('strong', null, period.label),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'بازهٔ بعد', onclick: step(1) }, icon('next'))),
      h('div', { class: 'stats' }, stat('کل کارها', s.total), stat('انجام‌شده', s.done, 'done'), stat('تعویق‌شده', s.postponed), stat('عقب‌افتاده', s.overdue, 'overdue')),
      types.length ? h('section', null, h('h2', null, 'کارها بر اساس نوع'), h('div', { class: 'card' }, types.map(([k, n]) => bar(typeOf(k).label, n, types[0][1])))) : h('p', { class: 'empty' }, 'در این بازه کاری ثبت نشده است.'),
      table('خلاصهٔ ماهانه (انجام‌شده از کل)', ['month'].includes(state.kind) ? {} : s.byMonth, (k) => `${cal.MONTHS[Number(k.slice(5)) - 1]} ${toFa(k.slice(0, 4))}`),
      table('خلاصهٔ روزانه (انجام‌شده از کل)', ['week', 'month'].includes(state.kind) ? s.byDay : {}, (k) => toFa(k.slice(5))),
    ].filter(Boolean));
  };
  const el = h('div', null, segmented({ week: 'هفته', month: 'ماه', quarter: 'فصل', year: 'سال', all: 'کل' }, state.kind, (k) => { state.kind = k; state.anchor = cal.today(); draw(); }, 'بازه'), body);
  draw();
  return { title: 'گزارش‌ها', el, back: true };
}
