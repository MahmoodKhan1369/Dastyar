// رفتارهای مشترک بین صفحه‌ها
import { h } from './components/dom.js';
import { sheet, toast } from './components/overlay.js';
import { pickDate, pickTime } from './components/pickers.js';
import { today, toParts, toISO, addDays, formatDay, formatTime } from '../lib/calendar.js';
import { toFa } from '../lib/format.js';

export function fail(e) {
  // پیام‌های فارسی خطای مورد انتظار (ورودی کاربر) هستند
  const expected = /[\u0600-\u06FF]/.test(e?.message);
  if (!expected) console.error(e);
  toast(expected ? e.message : 'انجام نشد. دوباره تلاش کنید.', { type: 'error' });
}

export async function markDone(ctx, a) {
  try {
    await ctx.services.activities.setStatus(a.id, 'done');
    toast('کار انجام‌شده ثبت شد.', { action: { label: 'برگرداندن', run: async () => { await ctx.services.activities.setStatus(a.id, a.status); ctx.refresh(); } } });
    ctx.refresh();
  } catch (e) { fail(e); }
}

export async function postpone(ctx, a) {
  const old = toParts(a.startAt);
  let date = addDays(today(), 1);
  let time = { hour: old.hour, minute: old.minute };
  const ok = await sheet('به تعویق انداختن', (close) => {
    const dateBtn = h('button', { type: 'button', class: 'btn picker', 'data-pick': 'date', onclick: async () => { date = (await pickDate(date)) ?? date; draw(); } });
    const timeBtn = h('button', { type: 'button', class: 'btn picker', 'data-pick': 'time', onclick: async () => { time = (await pickTime(time.hour, time.minute)) ?? time; draw(); } });
    const draw = () => {
      dateBtn.textContent = formatDay(date);
      timeBtn.textContent = `ساعت ${formatTime(toISO({ ...date, ...time }))}`;
    };
    draw();
    return [
      h('p', null, a.title),
      h('div', { class: 'chips' }, [1, 3, 7].map((n) => h('button', { type: 'button', class: 'chip', onclick: () => { date = addDays(today(), n); draw(); } }, n === 1 ? 'فردا' : `${toFa(n)} روز دیگر`))),
      h('div', { class: 'stack' }, dateBtn, timeBtn),
      h('button', { type: 'button', class: 'btn primary block', 'data-action': 'confirm-postpone', onclick: () => close(true) }, 'ثبت تعویق'),
    ];
  });
  if (!ok) return;
  try {
    await ctx.services.activities.postpone(a.id, toISO({ ...date, ...time }));
    toast('کار به تعویق افتاد.');
    ctx.refresh();
  } catch (e) { fail(e); }
}

export const cardHandlers = (ctx) => ({ onDone: (a) => markDone(ctx, a), onPostpone: (a) => postpone(ctx, a) });

/** ذخیرهٔ فایل؛ در آیفون از برگهٔ اشتراک‌گذاری استفاده می‌شود. */
export async function saveFile(name, text, type) {
  const file = new File([text], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(file);
  const link = h('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
