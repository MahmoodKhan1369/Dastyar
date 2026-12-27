import { h } from '../components/dom.js';
import { field, showErrors } from '../components/fields.js';
import { pickReminder } from '../components/pickers.js';
import { choose, confirmDialog, sheet, toast } from '../components/overlay.js';
import { saveFile, fail } from '../actions.js';
import { formatOffset, formatNumber, normalizePhone, isMobile, toFa, toEn } from '../../lib/format.js';
import { today, dateKey, formatShort, formatTime } from '../../lib/calendar.js';
import { config } from '../../config/config.js';

export async function settingsScreen(ctx) {
  const { settings, backup, notifier, lock, sync, api, activities } = ctx.services;
  const prefs = await settings.get();
  const pending = await sync.pendingCount();
  const section = (title, ...children) => h('section', null, h('h2', null, title), h('div', { class: 'card' }, ...children));
  const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: `btn block ${cls}`, onclick }, label);

  const name = h('input', { type: 'text', value: prefs.userName });
  const mobile = h('input', { type: 'tel', inputmode: 'tel', dir: 'ltr', value: prefs.userMobile });
  const email = h('input', { type: 'email', inputmode: 'email', dir: 'ltr', value: prefs.userEmail });
  const url = h('input', { type: 'url', inputmode: 'url', dir: 'ltr', placeholder: 'https://', value: prefs.apiBaseUrl });
  const token = h('input', { type: 'password', dir: 'ltr', autocomplete: 'off', placeholder: api.hasToken() ? 'ذخیره شده است' : '' });

  const profile = h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    if (mobile.value && !isMobile(mobile.value)) return showErrors(profile, { mobile: 'شماره موبایل معتبر نیست.' });
    if (email.value && !email.checkValidity()) return showErrors(profile, { email: 'نشانی ایمیل معتبر نیست.' });
    showErrors(profile, {});
    await settings.save({ userName: name.value.trim(), userMobile: mobile.value ? normalizePhone(mobile.value) : '', userEmail: email.value.trim() });
    toast('ذخیره شد.');
  } }, field('نام شما', name), field('موبایل برای پیامک یادآوری', mobile, { name: 'mobile' }), field('ایمیل برای یادآوری', email, { name: 'email' }), h('button', { class: 'btn primary block' }, 'ذخیرهٔ مشخصات'));

  const reminderBtn = btn(`یادآوری پیش‌فرض: ${formatOffset(prefs.defaultReminder)}`, async () => {
    const r = await pickReminder(prefs.defaultReminder);
    if (r === undefined) return;
    await settings.save({ defaultReminder: r });
    ctx.refresh();
  });
  const permissions = { granted: 'اعلان سیستم فعال است', denied: 'اعلان سیستم مسدود شده است', default: 'فعال‌سازی اعلان سیستم', unsupported: 'اعلان سیستم در این مرورگر در دسترس نیست' };

  async function exportData() {
    try {
      const d = today();
      if (await saveFile(`mahmoud-estate-backup-${dateKey(d).replaceAll('/', '-')}.json`, await backup.exportText(), 'application/json')) {
        await settings.save({ lastBackupAt: new Date().toISOString() });
        toast('فایل پشتیبان آماده شد.');
        ctx.refresh();
      }
    } catch (e) { fail(e); }
  }

  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'data-testid': 'import-file', onchange: async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    try {
      if (f.size > 25e6) throw new Error('حجم فایل بیش از حد مجاز است.');
      const parsed = backup.parse(await f.text());
      const c = parsed.counts;
      const mode = await choose('بازیابی پشتیبان', [
        { value: 'merge', label: 'ادغام با داده‌های فعلی (پیشنهادی)' },
        { value: 'replace', label: 'جایگزینی کامل', danger: true },
      ], `این فایل ${formatNumber(c.activities)} کار، ${formatNumber(c.contacts)} مخاطب و ${formatNumber(c.properties)} فایل ملک دارد.`);
      if (!mode) return;
      if (mode === 'replace' && !(await confirmDialog('جایگزینی داده‌ها', 'همهٔ داده‌های فعلی پاک و با محتوای این فایل جایگزین می‌شود. این کار قابل بازگشت نیست.', { ok: 'جایگزین کن', danger: true }))) return;
      await backup.restore(parsed, mode);
      await activities.generate();
      await sync.enqueue(await activities.list());
      toast('اطلاعات بازیابی شد.');
      ctx.refresh();
    } catch (e) { fail(e); }
  } });

  async function setLock() {
    const pin = h('input', { type: 'password', inputmode: 'numeric', maxlength: '8', autocomplete: 'off', 'aria-label': 'رمز' });
    const again = h('input', { type: 'password', inputmode: 'numeric', maxlength: '8', autocomplete: 'off', 'aria-label': 'تکرار رمز' });
    await sheet('قفل برنامه', (close) => [
      h('p', { class: 'hint' }, 'این قفل فقط مانع دیدن برنامه می‌شود و داده‌ها را رمزنگاری نمی‌کند. اگر رمز را فراموش کنید، باید داده‌های سایت را پاک کنید؛ پس پیش از آن پشتیبان بگیرید.'),
      field('رمز ۴ تا ۸ رقمی', pin), field('تکرار رمز', again),
      btn('فعال‌سازی قفل', async () => {
        try {
          if (toEn(pin.value) !== toEn(again.value)) throw new Error('دو رمز یکسان نیستند.');
          await lock.set(pin.value);
          toast('قفل فعال شد.');
          close();
        } catch (e) { fail(e); }
      }, 'primary'),
    ]);
    ctx.refresh();
  }

  async function removeLock() {
    if (!(await confirmDialog('برداشتن قفل', 'قفل برنامه غیرفعال شود؟', { ok: 'غیرفعال کن', danger: true }))) return;
    await lock.clear(); ctx.refresh();
  }

  async function sendTest(run, done) {
    const base = (await settings.get()).apiBaseUrl;
    if (!base || !api.hasToken()) return fail(new Error('ابتدا نشانی سرور و توکن را ذخیره کنید.'));
    try { await run(base); toast(done); }
    catch (e) { fail(/[\u0600-\u06FF]/.test(e.message) ? e : new Error('اتصال به سرور برقرار نشد. نشانی، ALLOWED_ORIGIN و اینترنت را بررسی کنید.')); }
  }

  const el = h('div', null,
    section('مشخصات', profile),
    section('یادآوری و اعلان', reminderBtn,
      btn(permissions[notifier.state()], async () => { await notifier.request(); ctx.refresh(); }),
      h('p', { class: 'hint' }, 'اعلان‌ها فقط وقتی برنامه باز است بررسی می‌شوند. برای یادآوری در حالت بسته، از «افزودن به تقویم گوشی» در جزئیات کار استفاده کنید.')),
    section('پشتیبان‌گیری', btn('دریافت فایل پشتیبان', exportData, 'primary'), btn('بازیابی از فایل پشتیبان', () => file.click()), file,
      h('p', { class: 'hint' }, prefs.lastBackupAt ? `آخرین پشتیبان: ${formatShort(prefs.lastBackupAt)} ساعت ${formatTime(prefs.lastBackupAt)}` : 'هنوز پشتیبان نگرفته‌اید. داده‌ها فقط روی همین دستگاه است.'),
      h('p', { class: 'hint' }, `مبالغ به ${config.currency.label} نگهداری می‌شوند.`)),
    section('سرور پیامک و ایمیل (اختیاری)',
      h('p', { class: 'hint' }, 'پس از راه‌اندازی سرور (راهنما: docs/SMS.md و docs/EMAIL.md)، نشانی و توکن شخصی را وارد کنید. کلید سرویس پیامک یا ایمیل را اینجا وارد نکنید.'),
      h('p', { class: 'hint' }, 'شماره و ایمیل گیرنده برای امنیت روی خود سرور تنظیم می‌شود (SMS_MOBILE و EMAIL_TO).'),
      field('نشانی سرور', url), field('توکن دسترسی', token),
      btn('ذخیرهٔ تنظیمات سرور', async () => {
        const value = url.value.trim();
        if (value && !/^https:\/\//i.test(value)) return fail(new Error('نشانی سرور باید با https آغاز شود.'));
        await settings.save({ apiBaseUrl: value });
        if (token.value) api.setToken(token.value.trim());
        if (!value) api.setToken('');
        toast('ذخیره شد.');
        await sync.retryFailed();
        sync.flush().catch(() => {});
      }),
      btn('ارسال پیامک آزمایشی', () => sendTest(api.testSms, 'سرویس پیامک درخواست را پذیرفت.')),
      btn('ارسال ایمیل آزمایشی', () => sendTest(api.testEmail, 'ایمیل ارسال شد؛ صندوق ورودی و اسپم را ببینید.')),
      h('p', { class: 'hint' }, `موارد در انتظار ارسال: ${toFa(pending)}`)),
    section('امنیت', prefs.lock ? btn('برداشتن قفل برنامه', removeLock) : btn('فعال‌سازی قفل برنامه', setLock)),
    section('نصب و به‌روزرسانی',
      h('p', null, 'آیفون: در Safari دکمهٔ اشتراک‌گذاری، سپس «Add to Home Screen».'),
      h('p', null, 'اندروید و رایانه: از منوی مرورگر «نصب برنامه».'),
      ctx.canInstall() && btn('نصب برنامه', () => ctx.install(), 'primary'),
      btn('بررسی به‌روزرسانی', () => ctx.checkUpdate()),
      h('p', { class: 'hint' }, `${config.appName} · نسخهٔ ${toFa(config.version)}`)));
  return { title: 'تنظیمات', el, back: true };
}
