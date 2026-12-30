# قرارداد سرور یادآوری

پیامک و ایمیل در `server/worker.js` پیاده شده‌اند (راهنما: `SMS.md` و `EMAIL.md`). خواندن وضعیت تحویل پیاده نشده است.

ارسال‌کننده‌ها در `SMS_PROVIDERS` و `EMAIL_PROVIDERS` تعریف شده‌اند و با متغیر `SMS_PROVIDER` / `EMAIL_PROVIDER` انتخاب می‌شوند؛ قرارداد زیر با تعویض آن‌ها تغییر نمی‌کند.

آزمایش: `POST /v1/test` (پیامک) و `POST /v1/test-email`. گیرنده را سرور تعیین می‌کند (`SMS_MOBILE` و `EMAIL_TO`) و `recipient` نادیده گرفته می‌شود. کانال تنظیم‌نشده پاسخ `422` می‌دهد.

همهٔ درخواست‌ها: `https`، هدر `Authorization: Bearer <token کاربر>`، هدر `Idempotency-Key` (URL-encoded).

## PUT /v1/reminders/{activityId}  — ساخت یا به‌روزرسانی

```json
{ "activityId": "…", "title": "…", "startAt": "2026-12-27T12:30:00.000Z", "fireAt": "2026-12-27T12:00:00.000Z",
  "channels": ["sms", "email"], "recipient": { "mobile": "09…", "email": "…" } }
```

پاسخ `200`: `{ "status": "queued" }`. مقادیر بعدی: `sent`، `delivered`، `failed`.
برنامه فعلاً وضعیت تحویل را از سرور نمی‌خواند؛ برای آن `GET /v1/reminders/{id}` و متد متناظر در آداپتور اضافه شود.

## DELETE /v1/reminders/{activityId}  — لغو

پاسخ `204`. کد `404` هم لغوشده حساب می‌شود.

## رفتار کلاینت

خطای شبکه، 408، 429 و 5xx: تلاش مجدد با فاصلهٔ افزایشی تا ۸ بار. سایر 4xx: `failed`.

## پیشنهاد پیاده‌سازی (Cloudflare)

- **Workers** برای API (با CORS محدود به دامنهٔ برنامه)، **D1** برای داده، **Cron Trigger** هر دقیقه.
- کلید SMS.ir و Resend فقط با `wrangler secret put`.
- گیرنده را به گیرندهٔ ثبت‌شدهٔ همان توکن محدود کنید تا API برای ارسال پیام به دیگران سوءاستفاده نشود.

```sql
CREATE TABLE reminders (
  user_id TEXT NOT NULL, activity_id TEXT NOT NULL, fire_at TEXT NOT NULL, payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT,
  PRIMARY KEY (user_id, activity_id));
CREATE INDEX reminders_due ON reminders (status, fire_at);
CREATE TABLE idempotency (user_id TEXT, key TEXT, response TEXT, created_at TEXT, PRIMARY KEY (user_id, key));
CREATE TABLE deliveries (user_id TEXT, activity_id TEXT, channel TEXT, fire_at TEXT, status TEXT, error TEXT,
  UNIQUE (user_id, activity_id, channel, fire_at));
```

قید یکتای `deliveries` مانع ارسال دوباره می‌شود.

## فیلد اختیاری `details` (نسخهٔ ۲٫۳)
در `PUT` برای کانال ایمیل فرستاده می‌شود و متن ایمیل از آن ساخته می‌شود. ساختار: `src/domain/reminderDetails.js`. بیش از ۲۰٬۰۰۰ نویسه نادیده گرفته می‌شود.
