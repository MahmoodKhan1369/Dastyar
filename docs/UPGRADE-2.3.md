# ارتقا به نسخهٔ ۲٫۳: ایمیل یادآوری کامل

## چه چیزی تغییر **نمی‌کند**
متغیرها و Secretهای Cloudflare، توکن‌ها، نشانی Worker، اتصال D1، Cron، اسکریپت Google (`gmail-sender.gs`) و پیامک.

## مسیر داده
ثبت کار ← صف `outbox` در برنامه (اکنون همراه `details`) ← `PUT /v1/reminders/{id}` ← ستون `details` در D1 ← Cron ← Worker موضوع و متن را می‌سازد ← `{secret, to, subject, text}` به Apps Script ← Gmail.

`details` فقط برای کانال ایمیل و فقط از همان کار و مخاطب و ملک متصل به آن ساخته می‌شود: نام، نقش، شماره‌ها، نوع پیگیری، موضوع معامله، مبلغ، اولویت، یادداشت کار و مشخصات فایل. یادداشت مخاطب و ملک و مشخصات مالک فرستاده نمی‌شود. شماره تماس فقط وقتی می‌آید که مخاطب از فهرست **انتخاب** شده باشد، و مشخصات ملک وقتی که فایل با «از فایل‌ها» انتخاب شده باشد.

## به‌روزرسانی (ترتیب مهم است)
1. در برنامه **پشتیبان بگیرید**.
2. **اول Worker:** Cloudflare ← Workers & Pages ← همان Worker ← Edit code ← محتوای تازهٔ `server/worker.js` ← Deploy. به Settings و Bindings و Triggers دست نزنید.
3. **سپس برنامه:** فایل‌های تازه (از جمله `sw.js`) را در GitHub بارگذاری کنید.
4. برنامه را آنلاین باز کنید و پیام «نسخهٔ تازه» را بپذیرید. یادآوری‌های آیندهٔ ثبت‌شده خودکار جزئیات می‌گیرند.

اگر برنامه را پیش از Worker به‌روز کردید: پس از به‌روزرسانی Worker، تنظیمات ← «ذخیرهٔ تنظیمات سرور» را یک بار بزنید.

## تغییر دیتابیس و Migration
یک ستون اختیاری: `reminders.details TEXT`. Worker در اولین اجرا آن را خودکار اضافه می‌کند (`ensureSchema`)؛ کار دستی لازم نیست. هیچ ردیفی حذف یا بازنویسی نمی‌شود.
اجرای دستی (اختیاری): `server/migrations/002-add-details.sql` در D1 ← Console.
بررسی: `PRAGMA table_info(reminders);` باید `details` را نشان دهد.

**برگشت به نسخهٔ قبل:** کد قبلی Worker را دوباره Deploy کنید؛ با ستون اضافه هم کار می‌کند.

## رفتارها
- یادآوری‌ای که جزئیات ندارد، با موضوع «یادآوری: عنوان کار» و زمان‌ها فرستاده می‌شود.
- تلاش مجدد و جلوگیری از تکرار مثل قبل است: خطای HTTP 429 و 5xx تا ۴ بار؛ خطایی که خود اسکریپت برمی‌گرداند یا قطع ارتباط، «ناموفق» ثبت می‌شود و خودکار تکرار نمی‌شود.
- اطلاعات مشتری تا زمان ارسال در D1 می‌ماند و پس از نتیجهٔ نهایی پاک می‌شود. متن ایمیل در Gmail شما می‌ماند.

## راست‌چین کامل (اختیاری)
متن ساده است و هر خط نشانهٔ راست‌به‌چپ دارد، ولی ساده‌متن تراز راست را تضمین نمی‌کند. اگر در گوشی چپ‌چین دیدید، در `Code.gs` خط `MailApp.sendEmail(...)` را با این جایگزین کنید (درخواست Worker تغییری نمی‌کند):

```js
const safe = data.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
MailApp.sendEmail({ to: data.to, subject: data.subject, body: data.text, name: 'دستیار املاک محمود',
  htmlBody: '<div dir="rtl" style="text-align:right;white-space:pre-wrap">' + safe + '</div>' });
```

سپس **Deploy ← Manage deployments ← ویرایش ← Version: New version**. نشانی عوض نمی‌شود.

## فایل‌های تغییرکرده نسبت به ۲٫۲
| فایل | تغییر |
|---|---|
| `server/worker.js` | ساخت موضوع و متن ایمیل، Migration، پاک‌کردن `details` |
| `server/migrations/002-add-details.sql` | تازه |
| `src/domain/reminderDetails.js` | تازه: گردآوری اطلاعات |
| `src/services/syncService.js` | ارسال `details` و تازه‌سازی |
| `src/services/index.js` | تازه‌سازی پس از ویرایش مخاطب یا ملک |
| `src/ui/app.js` | تازه‌سازی هنگام باز شدن برنامه |
| `src/config/config.js`, `package.json`, `sw.js` | نسخهٔ ۲٫۳ |
| `tests/email.test.js` | تازه |
| `docs/UPGRADE-2.3.md`, `docs/API.md`, `docs/EMAIL.md` | مستندات |
