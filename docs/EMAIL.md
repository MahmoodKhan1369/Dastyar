# فعال‌سازی ایمیل

مسیر: برنامه ← Worker شما (Cloudflare) ← Gmail ← صندوق ایمیل شما.
ایمیل فقط به نشانی `EMAIL_TO` (خود شما) فرستاده می‌شود، نه به مشتری.

**پیش‌نیاز:** Worker، پایگاه D1 و Cron طبق بخش «۲) Cloudflare» در `SMS.md`. برای ایمیل به پنل پیامک نیازی نیست و متغیرهای `SMS…` را می‌توانید نگذارید.

## روش ۱ (پیشنهادی): با Gmail خودتان
رایگان و بدون دامنه. حساب عادی Gmail روزانه تا ۱۰۰ گیرنده می‌پذیرد.

### ۱) ساخت اسکریپت گوگل
1. به script.google.com بروید ← **New project** و نامش را `estate-mail` بگذارید.
2. همهٔ کد داخل `Code.gs` را پاک کنید، محتوای `server/gmail-sender.gs` را بچسبانید و ذخیره کنید.
3. **Project Settings** (چرخ‌دنده) ← **Script Properties** ← Add script property: نام `SECRET`، مقدار یک رمز تصادفی دست‌کم ۳۲ نویسه (غیر از `API_TOKEN`).
4. به **Editor** برگردید، تابع `authorize` را از بالای صفحه انتخاب و **Run** کنید. اجازه‌ها را بپذیرید. اگر هشدار «Google hasn’t verified this app» دیدید: **Advanced** ← **Go to estate-mail** (اسکریپت مال خود شماست). یک ایمیل آزمایشی باید به صندوق شما برسد.
5. **Deploy** ← **New deployment** ← نوع **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone** (بدون رمز `SECRET` کاری انجام نمی‌شود)
6. **Deploy** را بزنید و **Web app URL** را بردارید (به `/exec` ختم می‌شود).

### ۲) متغیرهای Cloudflare
ابتدا کد تازهٔ `server/worker.js` را در Worker بچسبانید و Deploy کنید. سپس **Settings ← Variables and Secrets**:

| نام | نوع | مقدار |
|---|---|---|
| `GMAIL_WEBHOOK_URL` | Secret | نشانی Web app |
| `GMAIL_WEBHOOK_SECRET` | Secret | همان `SECRET` اسکریپت |
| `EMAIL_TO` | Text | ایمیل خودتان |

و **Deploy**. (`EMAIL_PROVIDER` لازم نیست؛ پیش‌فرض `gmail` است.)

### ۳) برنامه
1. تنظیمات ← نشانی Worker و توکن ← «ذخیرهٔ تنظیمات سرور».
2. «ارسال ایمیل آزمایشی». پوشهٔ اسپم را هم ببینید.
3. در فرم کار تیک **ایمیل** را بزنید و یادآوری را «بدون یادآوری» نگذارید.

## روش ۲: با Resend
1. در resend.com با **همان ایمیلی که می‌خواهید یادآوری به آن برسد** ثبت‌نام و یک API Key بسازید.
2. در Worker: `EMAIL_PROVIDER=resend`، `RESEND_API_KEY` (Secret)، `EMAIL_TO`.

بدون دامنهٔ تأییدشده، فرستنده `onboarding@resend.dev` است و فقط به ایمیل حساب Resend می‌فرستد. اگر دامنه دارید، آن را تأیید کنید و `EMAIL_FROM` را تنظیم کنید. پیش از ثبت‌نام، شرایط استفادهٔ سرویس را دربارهٔ کاربران ایران بررسی کنید.

## رفع اشکال
| پیام | علت |
|---|---|
| ایمیل تنظیم نشده: … | متغیر جا افتاده است |
| Gmail: … رمز نادرست است | `GMAIL_WEBHOOK_SECRET` با `SECRET` یکی نیست |
| Gmail: … پاسخ نامعتبر | نشانی `/exec` اشتباه، یا دسترسی Web app روی Anyone نیست |
| Resend: HTTP 403 | گیرنده با ایمیل حساب فرق دارد و دامنه تأیید نشده |

اگر کد اسکریپت را عوض کردید: **Deploy ← Manage deployments ← ویرایش ← Version: New version**.

از نسخهٔ ۲٫۳ متن ایمیل شامل مشخصات مخاطب و ملک است؛ راهنمای ارتقا: `UPGRADE-2.3.md`.
