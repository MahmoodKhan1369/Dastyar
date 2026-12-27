const FA = '۰۱۲۳۴۵۶۷۸۹';
const AR = '٠١٢٣٤٥٦٧٨٩';
export const GROUP = '٬';

export const toFa = (v) => String(v ?? '').replace(/\d/g, (d) => FA[d]);
export const toEn = (v) =>
  String(v ?? '')
    .replace(/[۰-۹]/g, (d) => FA.indexOf(d))
    .replace(/[٠-٩]/g, (d) => AR.indexOf(d));
export const digitsOnly = (v) => toEn(v).replace(/\D/g, '');

/** مبلغ همیشه عدد صحیح است؛ ورودی خالی null می‌شود. */
export function parseAmount(v) {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v >= 0 ? v : null;
  const d = digitsOnly(v).slice(0, 15);
  return d ? Number(d) : null;
}
export const groupDigits = (d) => String(d).replace(/\B(?=(\d{3})+(?!\d))/g, GROUP);
export const formatNumber = (n) => toFa(groupDigits(Math.trunc(n)));
export function formatMoney(n, label = 'تومان') {
  if (n === null || n === undefined || n === '') return '';
  return `${formatNumber(n)} ${label}`;
}

/** قالب‌بندی هنگام تایپ؛ مکان‌نما بر اساس تعداد ارقام قبل از آن حفظ می‌شود. */
export function formatAmountInput(value, caret) {
  const before = digitsOnly(value.slice(0, caret)).length;
  let digits = digitsOnly(value).slice(0, 15);
  const lead = digits.length - digits.replace(/^0+(?=\d)/, '').length;
  digits = digits.slice(lead);
  const target = Math.max(0, Math.min(before - lead, digits.length));
  const text = toFa(groupDigits(digits));
  let pos = 0;
  for (let seen = 0; pos < text.length && seen < target; pos++) if (text[pos] !== GROUP) seen++;
  return { text, caret: pos };
}

export function formatDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const parts = [];
  if (h) parts.push(`${toFa(h)} ساعت`);
  if (m) parts.push(`${toFa(m)} دقیقه`);
  return parts.join(' و ');
}
export const formatOffset = (m) => (m ? `${formatDuration(m)} قبل` : 'بدون یادآوری');

/** شماره‌های ایرانی: موبایل 09xxxxxxxxx و ثابت با یا بدون پیش‌شماره. */
export function normalizePhone(v) {
  let d = digitsOnly(v);
  if (d.startsWith('0098')) d = '0' + d.slice(4);
  else if (d.startsWith('98') && d.length === 12) d = '0' + d.slice(2);
  else if (d.length === 10 && d.startsWith('9')) d = '0' + d;
  return d;
}
export const isMobile = (v) => /^09\d{9}$/.test(normalizePhone(v));
export const isLandline = (v) => /^(0[1-8]\d{9}|[1-9]\d{7})$/.test(normalizePhone(v));
export function formatPhone(v) {
  const d = normalizePhone(v);
  if (/^09\d{9}$/.test(d)) return toFa(`${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`);
  if (/^0\d{10}$/.test(d)) return toFa(`${d.slice(0, 3)} ${d.slice(3)}`);
  return toFa(d);
}

/** یکسان‌سازی ی/ک عربی، نیم‌فاصله و ارقام برای جستجو. */
export const normalizeSearch = (v) =>
  toEn(v).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
