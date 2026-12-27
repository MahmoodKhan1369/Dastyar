// همهٔ منطق تقویم اینجاست. ذخیره‌سازی: ISO (UTC). نمایش و ورودی: جلالی به وقت تهران.
import { toJalaali, toGregorian, jalaaliMonthLength, isValidJalaaliDate } from '../../vendor/jalaali.js';
import { toFa } from './format.js';
import { config } from '../config/config.js';

export const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
export const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
export const WEEKDAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
export const SEASONS = ['بهار', 'تابستان', 'پاییز', 'زمستان'];

const DAY = 86400000;
const fmt = new Intl.DateTimeFormat('en-US', {
  timeZone: config.timeZone, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function wall(ms) {
  const p = {};
  for (const { type, value } of fmt.formatToParts(ms)) p[type] = Number(value);
  return p;
}
const offsetAt = (ms) => {
  const p = wall(ms);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
};

/** لحظهٔ مطلق → اجزای جلالی به وقت تهران */
export function toParts(instant) {
  const p = wall(new Date(instant).getTime());
  const { jy, jm, jd } = toJalaali(p.year, p.month, p.day);
  return { jy, jm, jd, hour: p.hour % 24, minute: p.minute };
}

/** تاریخ و ساعت جلالیِ تهران → رشتهٔ ISO */
export function toISO({ jy, jm, jd, hour = 0, minute = 0 }) {
  if (!isValidJalaaliDate(jy, jm, jd)) throw new RangeError('تاریخ نامعتبر است');
  const { gy, gm, gd } = toGregorian(jy, jm, jd);
  const guess = Date.UTC(gy, gm - 1, gd, hour, minute);
  let ms = guess - offsetAt(guess);
  ms = guess - offsetAt(ms);
  return new Date(ms).toISOString();
}

export const monthLength = (jy, jm) => jalaaliMonthLength(jy, jm);

/** شمارهٔ روز پیوسته؛ برای محاسبهٔ فاصله و جابه‌جایی روزها */
export function dayNumber({ jy, jm, jd }) {
  const { gy, gm, gd } = toGregorian(jy, jm, jd);
  return Math.round(Date.UTC(gy, gm - 1, gd) / DAY);
}
export function fromDayNumber(n) {
  const d = new Date(n * DAY);
  return toJalaali(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}
export const addDays = (date, n) => fromDayNumber(dayNumber(date) + n);
/** شنبه = ۰ */
export const weekday = (date) => (new Date(dayNumber(date) * DAY).getUTCDay() + 1) % 7;

/** افزودن ماه با حفظ روز مبنا؛ روزهای ناموجود به آخر ماه محدود می‌شوند. */
export function addMonths({ jy, jm, jd }, n) {
  const total = jy * 12 + (jm - 1) + n;
  const y = Math.floor(total / 12);
  const m = total - y * 12 + 1;
  return { jy: y, jm: m, jd: Math.min(jd, monthLength(y, m)) };
}

export const today = (now = Date.now()) => { const { jy, jm, jd } = toParts(now); return { jy, jm, jd }; };
export const dateKey = ({ jy, jm, jd }) => `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
export const keyOf = (instant) => dateKey(toParts(instant));

export const formatShort = (instant) => toFa(keyOf(instant));
export const formatDay = (d, { year = true, week = true } = {}) =>
  `${week ? WEEKDAYS[weekday(d)] + ' ' : ''}${toFa(d.jd)} ${MONTHS[d.jm - 1]}${year ? ' ' + toFa(d.jy) : ''}`;
export const formatTime = (instant) => {
  const { hour, minute } = toParts(instant);
  return toFa(`${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
};

export function formatRelativeDay(instant, now = Date.now()) {
  const d = toParts(instant);
  const diff = dayNumber(d) - dayNumber(today(now));
  if (diff === 0) return 'امروز';
  if (diff === 1) return 'فردا';
  if (diff === -1) return 'دیروز';
  if (diff === 2) return 'پس‌فردا';
  if (diff > 0 && diff < 7) return `${toFa(diff)} روز دیگر`;
  if (diff < 0 && diff > -7) return `${toFa(-diff)} روز پیش`;
  return formatDay(d, { week: false, year: d.jy !== today(now).jy });
}

/** بازهٔ [از، تا] برای نمای روز/هفته/ماه/فصل/سال */
export function periodRange(kind, anchor) {
  const { jy, jm } = anchor;
  if (kind === 'day') return { from: anchor, to: anchor, label: formatDay(anchor) };
  if (kind === 'week') {
    const from = addDays(anchor, -weekday(anchor));
    const to = addDays(from, 6);
    return { from, to, label: `${formatDay(from, { week: false, year: false })} تا ${formatDay(to, { week: false })}` };
  }
  if (kind === 'month') return { from: { jy, jm, jd: 1 }, to: { jy, jm, jd: monthLength(jy, jm) }, label: `${MONTHS[jm - 1]} ${toFa(jy)}` };
  if (kind === 'quarter') {
    const q = Math.floor((jm - 1) / 3);
    const last = q * 3 + 3;
    return { from: { jy, jm: q * 3 + 1, jd: 1 }, to: { jy, jm: last, jd: monthLength(jy, last) }, label: `${SEASONS[q]} ${toFa(jy)}` };
  }
  return { from: { jy, jm: 1, jd: 1 }, to: { jy, jm: 12, jd: monthLength(jy, 12) }, label: `سال ${toFa(jy)}` };
}
export function shiftPeriod(kind, anchor, step) {
  if (kind === 'day') return addDays(anchor, step);
  if (kind === 'week') return addDays(anchor, 7 * step);
  const months = { month: 1, quarter: 3, year: 12 }[kind];
  return addMonths({ ...anchor, jd: 1 }, months * step);
}
