// سرور یادآوری پیامک و ایمیل: Cloudflare Worker + D1 + Cron
// متغیرها (در پنل Cloudflare؛ هرگز در کد یا GitHub ننویسید):
//   API_TOKEN (Secret)   رمز دلخواه و بلند، همان «توکن دسترسی» برنامه
//   ALLOWED_ORIGIN       مثل https://username.github.io
// پیامک (راهنما: docs/SMS.md)
//   SMS_PROVIDER         smsir (پیش‌فرض) یا http (هر پنل دیگر، فقط با تنظیمات)
//   SMS_MOBILE           تنها شماره‌ای که پیامک دریافت می‌کند
//   smsir:  SMSIR_API_KEY (Secret)، SMSIR_TEMPLATE_ID (قالب با پارامترهای TITLE و TIME)
//   http:   SMS_HTTP_URL (Secret)، SMS_HTTP_HEADERS (Secret)، SMS_HTTP_BODY، SMS_HTTP_FORMAT، SMS_HTTP_SUCCESS
// ایمیل (راهنما: docs/EMAIL.md)
//   EMAIL_PROVIDER       gmail (پیش‌فرض) یا resend
//   EMAIL_TO             تنها نشانی که ایمیل دریافت می‌کند
//   gmail:  GMAIL_WEBHOOK_URL (Secret)، GMAIL_WEBHOOK_SECRET (Secret)
//   resend: RESEND_API_KEY (Secret)، EMAIL_FROM (اختیاری)
// اتصال D1 با نام DB و Cron Trigger با عبارت * * * * *

const SCHEMA = `CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY, fire_at INTEGER NOT NULL, start_at TEXT NOT NULL, title TEXT NOT NULL,
  status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT)`;

const json = (env, data, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN ?? '',
    'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key',
  },
});

const when = (iso) => new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(iso)).replace(/[\u200e\u200f]/g, '').replace('،', '').replace(',', '');

// ───── ارسال‌کننده‌ها ─────
// برای افزودن پنل تازه، یک مورد با همین شکل (required و send) به SMS_PROVIDERS یا EMAIL_PROVIDERS اضافه کنید.
// ورودی send: env و پیام { title, time (شمسی), text }. در خطا استثنا پرتاب می‌شود.

const sendError = (message, status) => Object.assign(new Error(message), { retry: status === 429 || status >= 500 });

async function request(label, url, init) {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
    const raw = await res.text();
    let body = null;
    try { body = JSON.parse(raw); } catch { /* پاسخ غیر JSON */ }
    return { res, body };
  } catch {
    // متن خطای اصلی ثبت نمی‌شود چون ممکن است نشانیِ حاوی کلید را داشته باشد.
    throw new Error(`${label}: اتصال برقرار نشد`);
  }
}

// {{mobile}} ، {{title}} ، {{time}} ، {{text}}
const fill = (template, vars, encode = (v) => v) => template.replace(/\{\{(\w+)\}\}/g, (all, k) => (k in vars ? encode(vars[k]) : all));
const parseSetting = (name, value) => {
  if (!value) return {};
  try { return JSON.parse(value); } catch { throw new Error(`${name} باید JSON معتبر باشد`); }
};

export const SMS_PROVIDERS = {
  smsir: {
    required: ['SMSIR_API_KEY', 'SMSIR_TEMPLATE_ID', 'SMS_MOBILE'],
    async send(env, m) {
      const { res, body } = await request('SMS.ir', 'https://api.sms.ir/v1/send/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-API-KEY': env.SMSIR_API_KEY },
        body: JSON.stringify({
          mobile: env.SMS_MOBILE,
          templateId: Number(env.SMSIR_TEMPLATE_ID),
          // سقف SMS.ir برای مقدار هر پارامتر ۲۵ نویسه است
          parameters: [{ name: 'TITLE', value: m.title.slice(0, 25) }, { name: 'TIME', value: m.time.slice(0, 25) }],
        }),
      });
      if (!res.ok || body?.status !== 1) throw sendError(`SMS.ir: HTTP ${res.status}, کد ${body?.status ?? '-'}، ${body?.message ?? ''}`, res.status);
    },
  },
  // هر پنلی که API ساده دارد. بدون SMS_HTTP_BODY درخواست GET است.
  http: {
    required: ['SMS_HTTP_URL', 'SMS_MOBILE'],
    async send(env, m) {
      const vars = { mobile: env.SMS_MOBILE, ...m };
      const headers = parseSetting('SMS_HTTP_HEADERS', env.SMS_HTTP_HEADERS);
      const init = { method: 'GET', headers };
      if (env.SMS_HTTP_BODY) {
        // جای‌گذاری درون مقدارهای JSON انجام می‌شود تا عنوان نتواند ساختار درخواست را عوض کند.
        const walk = (v) => (typeof v === 'string' ? fill(v, vars)
          : Array.isArray(v) ? v.map(walk)
          : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
        const data = walk(parseSetting('SMS_HTTP_BODY', env.SMS_HTTP_BODY));
        const form = env.SMS_HTTP_FORMAT === 'form';
        init.method = 'POST';
        init.headers = { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json', ...headers };
        init.body = form ? new URLSearchParams(data).toString() : JSON.stringify(data);
      }
      const { res, body } = await request('پنل پیامک', fill(env.SMS_HTTP_URL, vars, encodeURIComponent), init);
      let ok = res.ok;
      if (ok && env.SMS_HTTP_SUCCESS) { // مثل return.status=200
        const [path, expected] = env.SMS_HTTP_SUCCESS.split('=');
        ok = String(path.split('.').reduce((o, k) => o?.[k], body)) === expected;
      }
      if (!ok) throw sendError(`پنل پیامک: HTTP ${res.status}، ${JSON.stringify(body ?? '').slice(0, 150)}`, res.status);
    },
  },
};

export const EMAIL_PROVIDERS = {
  // Google Apps Script روی Gmail خود شما (server/gmail-sender.gs)
  gmail: {
    required: ['GMAIL_WEBHOOK_URL', 'GMAIL_WEBHOOK_SECRET', 'EMAIL_TO'],
    async send(env, m) {
      const { res, body } = await request('Gmail', env.GMAIL_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: env.GMAIL_WEBHOOK_SECRET, to: env.EMAIL_TO, subject: m.subject, text: m.text }),
      });
      if (!res.ok || body?.ok !== true) throw sendError(`Gmail: HTTP ${res.status}، ${body?.error ?? 'پاسخ نامعتبر؛ نشانی و دسترسی Web app را بررسی کنید'}`, res.status);
    },
  },
  resend: {
    required: ['RESEND_API_KEY', 'EMAIL_TO'],
    async send(env, m) {
      const { res, body } = await request('Resend', 'https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.RESEND_API_KEY}` },
        body: JSON.stringify({ from: env.EMAIL_FROM || 'onboarding@resend.dev', to: [env.EMAIL_TO], subject: m.subject, text: m.text }),
      });
      if (!res.ok) throw sendError(`Resend: HTTP ${res.status}، ${body?.message ?? ''}`, res.status);
    },
  },
};

const CHANNELS = {
  sms: { label: 'پیامک', setting: 'SMS_PROVIDER', fallback: 'smsir', providers: SMS_PROVIDERS },
  email: { label: 'ایمیل', setting: 'EMAIL_PROVIDER', fallback: 'gmail', providers: EMAIL_PROVIDERS },
};

function providerFor(env, channel) {
  const c = CHANNELS[channel];
  const name = env[c.setting] || c.fallback;
  const provider = Object.hasOwn(c.providers, name) ? c.providers[name] : null;
  return { provider, missing: provider ? provider.required.filter((k) => !env[k]) : [`${c.setting} (مقدار «${name}» شناخته‌شده نیست)`] };
}

async function send(env, channel, title, startAt) {
  const { provider, missing } = providerFor(env, channel);
  if (missing.length) throw new Error(`${CHANNELS[channel].label} تنظیم نشده: ${missing.join(', ')}`);
  const time = when(startAt);
  await provider.send(env, { title, time, subject: `یادآوری: ${title}`, text: `یادآوری کار: ${title}\nزمان: ${time}\nدستیار املاک محمود` });
}

// هر کانال ردیف جدا دارد تا خطای یکی باعث ارسال دوبارهٔ دیگری نشود.
// شناسهٔ ردیف پیامک همان شناسهٔ کار است (سازگار با داده‌های قبلی).
const EMAIL_SUFFIX = '#email';
const rowId = (id, channel) => (channel === 'email' ? id + EMAIL_SUFFIX : id);
const channelOf = (row) => (row.endsWith(EMAIL_SUFFIX) ? 'email' : 'sms');

export async function processDue(env, now = Date.now()) {
  await env.DB.prepare(SCHEMA).run();
  const { results } = await env.DB.prepare("SELECT * FROM reminders WHERE status = 'queued' AND fire_at <= ? ORDER BY fire_at LIMIT 20").bind(now).all();
  for (const r of results) {
    // برداشتن اتمی: اجرای هم‌زمان دوم همین مورد را نمی‌فرستد
    const claim = await env.DB.prepare("UPDATE reminders SET status = 'sending' WHERE id = ? AND status = 'queued' AND fire_at = ?").bind(r.id, r.fire_at).run();
    if (claim.meta.changes !== 1) continue;
    let status = 'sent', error = null, attempts = r.attempts;
    if (now - r.fire_at > 6 * 3600000) status = 'expired';
    else {
      try { await send(env, channelOf(r.id), r.title, r.start_at); }
      catch (e) {
        attempts++;
        // در قطع ارتباط معلوم نیست پیام رفته یا نه؛ برای پرهیز از تکرار دوباره فرستاده نمی‌شود.
        status = e.retry && attempts < 4 ? 'queued' : 'failed';
        error = String(e.message).slice(0, 300);
        console.error(r.id, error);
      }
    }
    await env.DB.prepare('UPDATE reminders SET status = ?, attempts = ?, last_error = ? WHERE id = ? AND fire_at = ?').bind(status, attempts, error, r.id, r.fire_at).run();
  }
}

async function handle(request, env) {
  if (request.method === 'OPTIONS') return json(env, null, 204);
  if (!env.API_TOKEN || request.headers.get('Authorization') !== `Bearer ${env.API_TOKEN}`) return json(env, { error: 'توکن نادرست است' }, 401);
  const path = new URL(request.url).pathname;
  if (!env.DB) return json(env, { error: 'تنظیم نشده: DB' }, 500);
  await env.DB.prepare(SCHEMA).run();

  const testChannel = { '/v1/test': 'sms', '/v1/test-email': 'email' }[path];
  if (request.method === 'POST' && testChannel) {
    try { await send(env, testChannel, testChannel === 'sms' ? 'پیامک آزمایشی' : 'ایمیل آزمایشی', new Date().toISOString()); return json(env, { status: 'sent' }); }
    catch (e) { return json(env, { error: String(e.message) }, 502); }
  }
  if (request.method === 'GET' && path === '/v1/reminders') {
    const { results } = await env.DB.prepare('SELECT id, fire_at, status, last_error FROM reminders ORDER BY fire_at DESC LIMIT 20').all();
    return json(env, results);
  }
  const match = path.match(/^\/v1\/reminders\/([^/]{1,200})$/);
  if (!match) return json(env, { error: 'not found' }, 404);
  const id = decodeURIComponent(match[1]);
  const remove = (channel) => env.DB.prepare('DELETE FROM reminders WHERE id = ?').bind(rowId(id, channel)).run();

  if (request.method === 'DELETE') {
    for (const channel of Object.keys(CHANNELS)) await remove(channel);
    return json(env, null, 204);
  }
  if (request.method !== 'PUT') return json(env, { error: 'method' }, 405);

  const b = await request.json().catch(() => null);
  const fireAt = Date.parse(b?.fireAt);
  if (!b || Number.isNaN(fireAt) || Number.isNaN(Date.parse(b.startAt)) || !String(b.title ?? '').trim() || !Array.isArray(b.channels)) {
    return json(env, { error: 'درخواست نامعتبر' }, 400);
  }
  const statuses = [], problems = [];
  for (const channel of Object.keys(CHANNELS)) {
    if (!b.channels.includes(channel)) { await remove(channel); continue; }
    const { missing } = providerFor(env, channel);
    if (missing.length) { problems.push(`${CHANNELS[channel].label} تنظیم نشده: ${missing.join(', ')}`); continue; }
    const key = rowId(id, channel);
    const old = await env.DB.prepare('SELECT fire_at, status FROM reminders WHERE id = ?').bind(key).first();
    // همان یادآوریِ ارسال‌شده دوباره در صف نمی‌رود
    if (old && old.fire_at === fireAt && ['sent', 'sending'].includes(old.status)) { statuses.push('sent'); continue; }
    await env.DB.prepare("INSERT OR REPLACE INTO reminders (id, fire_at, start_at, title, status) VALUES (?, ?, ?, ?, 'queued')")
      .bind(key, fireAt, b.startAt, String(b.title).slice(0, 200)).run();
    statuses.push('queued');
  }
  // کانال‌های آماده در صف مانده‌اند؛ خطا برای کانال تنظیم‌نشده به برنامه برمی‌گردد.
  if (problems.length) return json(env, { error: problems.join(' | ') }, 422);
  if (!statuses.length) return json(env, { status: 'failed' });
  return json(env, { status: statuses.includes('queued') ? 'queued' : 'sent' });
}

export default {
  fetch: (request, env) => handle(request, env).catch((e) => { console.error(e); return json(env, { error: 'خطای داخلی' }, 500); }),
  scheduled: (event, env, ctx) => ctx.waitUntil(processDue(env)),
};
