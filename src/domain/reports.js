import { OPEN_STATUSES } from './constants.js';
import { today, dateKey, keyOf, toParts } from '../lib/calendar.js';

export const isOpen = (a) => OPEN_STATUSES.includes(a.status);
export const isOverdue = (a, now = Date.now()) => isOpen(a) && Date.parse(a.startAt) < now;
export const byStart = (a, b) => a.startAt.localeCompare(b.startAt);

export function groupForHome(list, now = Date.now()) {
  const key = dateKey(today(now));
  const g = { overdue: [], today: [], upcoming: [], done: [] };
  for (const a of list) {
    if (a.status === 'done') g.done.push(a);
    else if (!isOpen(a)) continue;
    else if (isOverdue(a, now)) g.overdue.push(a);
    else if (keyOf(a.startAt) === key) g.today.push(a);
    else g.upcoming.push(a);
  }
  g.overdue.sort(byStart); g.today.sort(byStart); g.upcoming.sort(byStart);
  g.done.sort((a, b) => (b.completedAt ?? b.startAt).localeCompare(a.completedAt ?? a.startAt));
  return g;
}

export function filterActivities(list, f = {}, search = (s) => s) {
  const q = f.text ? search(f.text) : '';
  return list.filter((a) => {
    const day = keyOf(a.startAt);
    return (!f.from || day >= dateKey(f.from)) && (!f.to || day <= dateKey(f.to)) &&
      (!f.type || a.type === f.type) && (!f.status || a.status === f.status) &&
      (!f.priority || a.priority === f.priority) && (!f.contactId || a.contactId === f.contactId) &&
      (!f.propertyId || a.propertyId === f.propertyId) && (!f.deal || a.deal === f.deal) &&
      (!f.contactType || f.contactIds?.has(a.contactId)) && (!f.repeat || (f.repeat === 'yes') === Boolean(a.seriesId)) &&
      (!f.scope || (f.scope === 'overdue' ? isOverdue(a, f.now) : f.scope === 'upcoming' ? isOpen(a) && !isOverdue(a, f.now) : !isOpen(a) || isOverdue(a, f.now))) &&
      (!q || search([a.title, a.contactName, a.subject, a.notes].join(' ')).includes(q));
  });
}

export function summarize(list, now = Date.now()) {
  const s = { total: list.length, done: 0, postponed: 0, overdue: 0, byType: {}, byDay: {}, byMonth: {} };
  for (const a of list) {
    if (a.status === 'done') s.done++;
    // هر کاری که دست‌کم یک بار به تعویق افتاده باشد
    if (a.status === 'postponed' || a.history.some((h) => h.kind === 'postpone')) s.postponed++;
    if (isOverdue(a, now)) s.overdue++;
    s.byType[a.type] = (s.byType[a.type] ?? 0) + 1;
    const p = toParts(a.startAt);
    const day = dateKey(p);
    const month = day.slice(0, 7);
    for (const [bucket, k] of [[s.byDay, day], [s.byMonth, month]]) {
      bucket[k] ??= { total: 0, done: 0 };
      bucket[k].total++;
      if (a.status === 'done') bucket[k].done++;
    }
  }
  return s;
}
