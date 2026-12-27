import { h, icon } from '../components/dom.js';
import { choose, confirmDialog, toast } from '../components/overlay.js';
import { markDone, postpone, saveFile, fail } from '../actions.js';
import { toICS } from '../../adapters/ics.js';
import { typeOf, STATUSES, PRIORITIES, CHANNELS, RECURRENCES, SERVER_CHANNELS, ACTIVITY_DEALS } from '../../domain/constants.js';
import { isOpen } from '../../domain/reports.js';
import * as cal from '../../lib/calendar.js';
import { formatOffset, formatMoney, formatPhone, toFa } from '../../lib/format.js';

const when = (iso) => `${cal.formatDay(cal.toParts(iso))}، ساعت ${cal.formatTime(iso)}`;
const SYNC_STATES = { pending: 'در انتظار ارسال به سرور', queued: 'در صف سرور ثبت شد (تحویل هنوز تأیید نشده)', sent: 'سرور ارسال را گزارش کرده', delivered: 'تحویل تأیید شد', failed: 'ارسال به سرور ناموفق بود' };

export async function activityDetailScreen(ctx, { id }) {
  const { activities, contacts, sync } = ctx.services;
  const a = await activities.get(id);
  if (!a) return { title: 'کار پیدا نشد', el: h('p', { class: 'empty' }, 'این کار وجود ندارد یا حذف شده است.'), back: '#/activities' };
  const [series, person, out] = await Promise.all([
    a.seriesId ? activities.getSeries(a.seriesId) : null,
    a.contactId ? contacts.get(a.contactId) : null,
    sync.status(a.id),
  ]);
  const t = typeOf(a.type);
  const row = (label, value) => value && h('div', { class: 'kv' }, h('dt', null, label), h('dd', null, value));
  const channels = Object.keys(CHANNELS).filter((c) => a.channels[c]).map((c) => CHANNELS[c]).join('، ');
  const phone = person?.mobile || person?.phone;

  const describe = (e) => {
    if (e.kind === 'status') return `وضعیت: ${STATUSES[e.from]} ← ${STATUSES[e.to]}`;
    return `${e.kind === 'postpone' ? 'تعویق' : 'تغییر زمان'}: ${when(e.from)} ← ${when(e.to)}`;
  };

  async function remove() {
    let scope = 'one';
    if (series) {
      scope = await choose('حذف کار تکرارشونده', [
        { value: 'one', label: 'حذف فقط همین نوبت', danger: true },
        { value: 'series', label: 'حذف همهٔ نوبت‌های انجام‌نشده', danger: true },
      ]);
      if (!scope) return;
    } else if (!(await confirmDialog('حذف کار', `«${a.title}» حذف شود؟`, { ok: 'حذف', danger: true }))) return;
    try { await activities.remove(a.id, { scope }); toast('کار حذف شد.'); ctx.go('#/activities', { replace: true }); } catch (e) { fail(e); }
  }

  async function stop() {
    if (!(await confirmDialog('توقف تکرار', 'نوبت‌های انجام‌نشدهٔ بعد از این تاریخ حذف می‌شوند.', { ok: 'توقف تکرار', danger: true }))) return;
    try { await activities.stopSeries(a.id); toast('تکرار متوقف شد.'); ctx.refresh(); } catch (e) { fail(e); }
  }

  const el = h('div', null,
    h('div', { class: 'card' },
      h('div', { class: 'card-top' }, h('span', { class: 'tag' }, t.label), h('span', { class: `badge s-${a.status}` }, STATUSES[a.status])),
      h('h2', { class: 'detail-title' }, a.title),
      h('dl', null,
        row('موضوع معامله', ACTIVITY_DEALS[a.deal]),
        row(t.contact, a.contactName),
        row(t.subject, a.subject),
        row('تاریخ', cal.formatDay(cal.toParts(a.startAt))),
        row('ساعت', cal.formatTime(a.startAt)),
        row('اولویت', PRIORITIES[a.priority]),
        row('یادآوری', formatOffset(a.reminderMinutes)),
        row('روش اطلاع‌رسانی', channels || 'هیچ‌کدام'),
        row('مبلغ', formatMoney(a.amount)),
        row('تکرار', series && `${RECURRENCES[series.rule]}${series.until !== null ? `، نوبت ${toFa(a.occurrence + 1)} از ${toFa(series.until + 1)}` : ''}${series.stopped ? ' (متوقف‌شده)' : ''}`),
        row('وضعیت پیامک/ایمیل', SERVER_CHANNELS.some((c) => a.channels[c]) && out && out.op === 'upsert' && SYNC_STATES[out.state]),
        row('علت خطای ارسال', out?.state === 'failed' && out.error),
        row('توضیحات', a.notes))),
    h('div', { class: 'stack' },
      isOpen(a) && h('div', { class: 'btn-row' },
        h('button', { type: 'button', class: 'btn success', onclick: () => markDone(ctx, a) }, icon('check'), 'انجام شد'),
        h('button', { type: 'button', class: 'btn', onclick: () => postpone(ctx, a) }, icon('postpone'), 'تعویق')),
      phone && h('a', { class: 'btn', href: `tel:${phone}` }, icon('phone'), `تماس ${formatPhone(phone)}`),
      h('a', { class: 'btn primary', href: `#/activity/${a.id}/edit` }, 'ویرایش'),
      isOpen(a) && h('button', { type: 'button', class: 'btn', onclick: () => saveFile('reminder.ics', toICS(a, [a.contactName, a.subject].filter(Boolean).join(' - ')), 'text/calendar') }, icon('calendar'), 'افزودن به تقویم گوشی'),
      series && !series.stopped && h('button', { type: 'button', class: 'btn', onclick: stop }, 'توقف تکرار'),
      h('button', { type: 'button', class: 'btn danger', 'data-action': 'delete', onclick: remove }, 'حذف')),
    a.history.length > 0 && h('section', null, h('h2', null, 'تاریخچه'),
      h('ul', { class: 'card history' }, [...a.history].reverse().map((e) => h('li', null, h('span', null, describe(e)), h('small', null, when(e.at)))))));
  return { title: 'جزئیات کار', el, back: true };
}
