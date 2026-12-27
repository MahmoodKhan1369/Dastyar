import { h, icon } from './dom.js';
import { typeOf, PRIORITIES, STATUSES } from '../../domain/constants.js';
import { isOpen, isOverdue } from '../../domain/reports.js';
import { formatRelativeDay, formatShort, formatTime } from '../../lib/calendar.js';

export function activityCard(a, { onDone, onPostpone, note }) {
  const type = typeOf(a.type);
  const late = isOverdue(a);
  return h('article', { class: `card activity ${late ? 'late' : ''} ${a.status}`, 'data-id': a.id },
    h('a', { href: `#/activity/${a.id}`, class: 'card-link' },
      h('div', { class: 'card-top' }, h('span', { class: 'tag' }, type.label),
        h('span', { class: `badge p-${a.priority}` }, `اولویت ${PRIORITIES[a.priority]}`)),
      h('h3', null, a.title),
      note && h('p', { class: 'meta repeat' }, note),
      a.contactName && h('p', { class: 'meta' }, `${type.contact}: ${a.contactName}`),
      a.subject && h('p', { class: 'meta' }, `${type.subject}: ${a.subject}`),
      h('p', { class: 'when' }, icon('clock'),
        h('span', null, `${formatRelativeDay(a.startAt)} · ${formatShort(a.startAt)} · ساعت ${formatTime(a.startAt)}`)),
      h('span', { class: `badge s-${a.status}` }, STATUSES[a.status])),
    isOpen(a) && h('div', { class: 'card-actions' },
      h('button', { type: 'button', class: 'btn small success', 'data-action': 'done', onclick: () => onDone(a) }, icon('check'), 'انجام شد'),
      h('button', { type: 'button', class: 'btn small', 'data-action': 'postpone', onclick: () => onPostpone(a) }, icon('postpone'), 'تعویق')));
}
