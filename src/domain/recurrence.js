import { addDays, addMonths, dayNumber, toISO } from '../lib/calendar.js';

/** تاریخ نوبت nام همیشه از روز مبنا محاسبه می‌شود تا روز ۳۱ یا ۳۰ اسفند «نلغزد». */
export function occurrenceDate(anchor, rule, n) {
  switch (rule) {
    case 'daily': return addDays(anchor, n);
    case 'weekly': return addDays(anchor, 7 * n);
    case 'monthly': return addMonths(anchor, n);
    case 'quarterly': return addMonths(anchor, 3 * n);
    case 'yearly': return addMonths(anchor, 12 * n);
    default: throw new Error('الگوی تکرار نامعتبر است');
  }
}

export const MAX_COUNT = { daily: 365, weekly: 104, monthly: 60, quarterly: 20, yearly: 10 };

/** با تعداد مشخص، همهٔ نوبت‌ها؛ سری‌های بی‌پایان قدیمی تا افق و دست‌کم minUpcoming نوبت. */
export function dueOccurrences(series, todayDate, { horizonDays, minUpcoming }) {
  const out = [];
  const now = dayNumber(todayDate);
  let upcoming = 0;
  for (let n = 0; n < 5000; n++) {
    const date = occurrenceDate(series.anchor, series.rule, n);
    const day = dayNumber(date);
    if (series.until === null && day > now + horizonDays && upcoming >= minUpcoming) break;
    if (series.until !== null && n > series.until) break;
    if (day >= now) upcoming++;
    if (series.skip.includes(n)) continue;
    out.push({ n, id: `${series.id}:${n}`, startAt: toISO({ ...date, hour: series.hour, minute: series.minute }) });
  }
  return out;
}
