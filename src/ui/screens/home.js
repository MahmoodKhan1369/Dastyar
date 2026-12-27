import { h, icon } from '../components/dom.js';
import { activityCard } from '../components/activityCard.js';
import { cardHandlers } from '../actions.js';
import { groupForHome, isOpen, byStart } from '../../domain/reports.js';
import { today, formatDay, formatTime, dateKey, keyOf } from '../../lib/calendar.js';
import { toFa } from '../../lib/format.js';

export async function homeScreen(ctx) {
  const list = await ctx.services.activities.list();
  const g = groupForHome(list);
  const handlers = cardHandlers(ctx);
  const clock = h('strong', { class: 'clock' }, formatTime(Date.now()));
  let day = formatDay(today());
  // با عوض‌شدن روز صفحه تازه می‌شود
  const timer = setInterval(() => {
    clock.textContent = formatTime(Date.now());
    if (formatDay(today()) !== day) ctx.refresh();
  }, 5000);

  // داشبورد فقط امروز را نشان می‌دهد
  const todayKey = dateKey(today());
  const todayOpen = list.filter((a) => isOpen(a) && keyOf(a.startAt) === todayKey).sort(byStart);
  const todayDone = list.filter((a) => a.status === 'done' && keyOf(a.completedAt ?? a.startAt) === todayKey).sort(byStart);
  const overdue = g.overdue.filter((a) => keyOf(a.startAt) !== todayKey).length;
  const important = todayOpen.filter((a) => ['high', 'urgent'].includes(a.priority));

  const stat = (cls, label, n) => h('div', { class: `stat ${cls}` }, h('b', null, toFa(n)), h('span', null, label));
  const section = (key, title, items) => items.length > 0 && h('section', { 'data-group': key },
    h('h2', null, title, h('small', null, toFa(items.length))), items.map((a) => activityCard(a, handlers)));

  const el = h('div', null,
    h('div', { class: 'hero' }, h('div', null, h('span', null, 'امروز'), h('p', null, day)), clock),
    h('a', { class: 'btn primary block big', href: '#/activity/new' }, icon('plus'), 'ثبت کار'),
    h('div', { class: 'stats three' }, stat('', 'کار امروز', todayOpen.length), stat('done', 'انجام‌شده', todayDone.length), stat('overdue', 'فوری و مهم', important.length)),
    overdue > 0 && h('a', { class: 'card notice overdue-link', href: '#/activities?scope=overdue' }, `${toFa(overdue)} کار عقب‌افتاده از روزهای قبل دارید`),
    !list.length
      ? h('div', { class: 'empty' }, h('img', { src: './assets/logo.svg', alt: '', width: '72', height: '72' }), h('p', null, 'هنوز کاری ثبت نشده است. اولین کار خود را ثبت کنید.'))
      : [
        section('today', 'برنامهٔ امروز', todayOpen),
        !todayOpen.length && h('p', { class: 'empty small' }, 'برای امروز کاری باقی نمانده است.'),
        section('done', 'انجام‌شدهٔ امروز', todayDone),
      ],
    h('a', { class: 'btn block big', href: '#/activities?scope=upcoming' }, icon('calendar'), 'بیشتر: برنامهٔ روزهای آینده'));
  return { title: 'خانه', el, nav: 'home', cleanup: () => clearInterval(timer) };
}
