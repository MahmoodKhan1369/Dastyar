# فعال‌سازی پیامک

مسیر: برنامه ← سرور شخصی شما (Cloudflare) ← پنل پیامک ← موبایل شما.
پنل پیش‌فرض SMS.ir است. برای رفتن به پنل دیگر، بخش «تعویض پنل پیامک» را ببینید. راه‌اندازی ایمیل: `EMAIL.md`.
پیامک فقط به شمارهٔ خود شما (`SMS_MOBILE`) فرستاده می‌شود، نه به مشتری.

## ۱) SMS.ir
1. ثبت‌نام، احراز هویت و شارژ پنل در sms.ir.
2. بخش «ارسال سریع» (Verify): قالب جدید با این متن، و انتظار برای تأیید:

```
یادآوری کار: #TITLE#
زمان: #TIME#
دستیار املاک محمود
```

3. **شناسهٔ قالب** را بردارید.
4. بخش «برنامه‌نویسان»: ساخت **کلید API** عملیاتی (نه Sandbox). آن را به IP محدود نکنید (IP سرور Cloudflare ثابت نیست).

مقدار هر متغیر حداکثر ۲۵ نویسه است؛ عنوان‌های بلند در پیامک کوتاه می‌شوند.

## ۲) Cloudflare
1. حساب رایگان در dash.cloudflare.com.
2. **Workers & Pages** ← ساخت Worker (قالب Hello World) با نام `estate-sms` ← Deploy.
3. **Edit code**: همهٔ کد را پاک کنید، محتوای `server/worker.js` را بچسبانید، Deploy.
4. **D1** ← Create database با نام `estate` (جدول خودکار ساخته می‌شود).
5. در Worker: زبانهٔ **Bindings** ← Add binding ← D1 database، نام متغیر دقیقاً `DB`، پایگاه `estate` ← Add binding.
6. **Settings ← Variables and Secrets**:

| نام | نوع | مقدار |
|---|---|---|
| `API_TOKEN` | Secret | رمز تصادفی دست‌کم ۳۲ نویسه (فقط لاتین و عدد) |
| `SMSIR_API_KEY` | Secret | کلید SMS.ir |
| `SMSIR_TEMPLATE_ID` | Text | شناسهٔ قالب |
| `SMS_MOBILE` | Text | `09…` |
| `ALLOWED_ORIGIN` | Text | `https://USERNAME.github.io` (بدون مسیر و بدون / آخر) |

7. **Settings ← Triggers ← Cron Triggers** ← افزودن: `* * * * *`.

## ۳) برنامه
تنظیمات ← «سرور پیامک»: نشانی Worker (`https://estate-sms.….workers.dev`) و همان `API_TOKEN` ← ذخیره ← «ارسال پیامک آزمایشی».
سپس در فرم هر کار تیک **پیامک** را بزنید و یادآوری را «بدون یادآوری» نگذارید.

## تعویض پنل پیامک
برنامهٔ روی گوشی و داده‌ها هیچ تغییری لازم ندارند؛ فقط متغیرهای Worker عوض می‌شوند.

### راه اول: فقط تنظیمات (پنل با API ساده)
از راهنمای API پنل جدید، نشانی و پارامترها را بردارید و این‌ها را بسازید:

| نام | نوع | توضیح |
|---|---|---|
| `SMS_PROVIDER` | Text | `http` |
| `SMS_HTTP_URL` | Secret | نشانی ارسال (کلید API معمولاً در آن است) |
| `SMS_HTTP_HEADERS` | Secret | اختیاری، مثل `{"Authorization":"Bearer KEY"}` |
| `SMS_HTTP_BODY` | Text | بدنهٔ JSON. اگر نگذارید درخواست GET است |
| `SMS_HTTP_FORMAT` | Text | `json` (پیش‌فرض) یا `form` |
| `SMS_HTTP_SUCCESS` | Text | اختیاری: نشانهٔ موفقیت در پاسخ، مثل `return.status=200` |
| `SMS_MOBILE` | Text | شمارهٔ خودتان |

جای‌گذارها: `{{mobile}}`، `{{title}}`، `{{time}}`، `{{text}}` (متن کامل یادآوری).

نمونه با بدنهٔ JSON (نام فیلدها را طبق راهنمای پنل خودتان عوض کنید):

```
SMS_HTTP_URL  = https://api.example-panel.ir/send
SMS_HTTP_BODY = {"receptor":"{{mobile}}","message":"{{text}}"}
```

نمونه با GET:

```
SMS_HTTP_URL = https://api.example-panel.ir/KEY/send?receptor={{mobile}}&message={{text}}
```

بیشتر پنل‌ها ارسال متن آزاد را فقط از خط خدماتی یا با قالب تأییدشده می‌پذیرند؛ پیش از خرید بپرسید.
پس از تنظیم، «ارسال پیامک آزمایشی» را بزنید. `SMS_HTTP_SUCCESS` مهم است اگر پنل در خطا هم HTTP 200 برمی‌گرداند.

### راه دوم: کد اختصاصی (اگر API پنل خاص است)
در `server/worker.js` یک مورد به `SMS_PROVIDERS` اضافه کنید و `SMS_PROVIDER` را برابر نام آن بگذارید:

```js
mypanel: {
  required: ['MYPANEL_KEY', 'SMS_MOBILE'],
  async send(env, m) {
    const { res, body } = await request('MyPanel', 'https://…', { method: 'POST', /* … m.title, m.time, m.text */ });
    if (!res.ok) throw sendError(`MyPanel: HTTP ${res.status}`, res.status);
  },
},
```

برای برگشت به SMS.ir، متغیر `SMS_PROVIDER` را پاک کنید.

## رفع اشکال
| پیام | علت |
|---|---|
| توکن نادرست است | توکن برنامه با `API_TOKEN` یکی نیست |
| تنظیم نشده: … | متغیر یا اتصال `DB` جا افتاده |
| SMS.ir کد 10 / 11 | کلید نامعتبر / غیرفعال |
| کد 12 | کلید محدود به IP است |
| کد 113 | شناسهٔ قالب اشتباه یا تأییدنشده |
| اتصال برقرار نشد | `ALLOWED_ORIGIN`، نشانی، یا فیلتر/اختلال دسترسی به `workers.dev` (دامنهٔ اختصاصی وصل کنید) |

خطاهای ارسال زمان‌بندی‌شده: در Worker بخش Logs، یا جدول `reminders` در D1.

## نکته‌ها
- گوشی هنگام ثبت کار باید دست‌کم یک بار آنلاین باشد و برنامه را باز نگه دارد تا کار به سرور برسد؛ پس از آن، برنامهٔ بسته مشکلی ندارد.
- «در صف سرور» یعنی سرور پذیرفته؛ تحویل پیامک را در گزارش پنل SMS.ir ببینید.
- برای کارهای تکرارشونده، نوبت‌های تازه با باز کردن برنامه ساخته و فرستاده می‌شوند (تا ۱۲۰ روز جلوتر).
- اگر SMS.ir درخواست از خارج ایران را نپذیرد، همین قرارداد را باید روی میزبان داخلی اجرا کرد.
