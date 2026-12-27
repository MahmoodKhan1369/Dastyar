// سرور یادآوری پیامکی: Cloudflare Worker + D1 + Cron + SMS.ir
// متغیرها (در پنل Cloudflare؛ هرگز در کد یا GitHub ننویسید):
//   API_TOKEN (Secret)  رمز دلخواه و بلند، همان «توکن دسترسی» برنامه
//   SMSIR_API_KEY (Secret)
//   SMSIR_TEMPLATE_ID   شناسهٔ قالبی با پارامترهای TITLE و TIME
//   SMS_MOBILE          تنها شماره‌ای که پیامک دریافت می‌کند
//   ALLOWED_ORIGIN      مثل https://username.github.io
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

async function sendSms(env, title, startAt) {
  const res = await fetch('https://api.sms.ir/v1/send/verify', {
    method: 'POST',
    signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-API-KEY': env.SMSIR_API_KEY },
    body: JSON.stringify({
      mobile: env.SMS_MOBILE,
      templateId: Number(env.SMSIR_TEMPLATE_ID),
      // سقف SMS.ir برای مقدار هر پارامتر ۲۵ نویسه است
      parameters: [{ name: 'TITLE', value: title.slice(0, 25) }, { name: 'TIME', value: when(startAt).slice(0, 25) }],
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.status !== 1) {
    throw Object.assign(new Error(`SMS.ir: HTTP ${res.status}, کد ${body.status ?? '-'}، ${body.message ?? ''}`), { retry: res.status === 429 || res.status >= 500 });
  }
}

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
      try { await sendSms(env, r.title, r.start_at); }
      catch (e) {
        attempts++;
        // در قطع ارتباط معلوم نیست پیامک رفته یا نه؛ برای پرهیز از تکرار دوباره فرستاده نمی‌شود.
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
  const missing = ['SMSIR_API_KEY', 'SMSIR_TEMPLATE_ID', 'SMS_MOBILE', 'DB'].filter((k) => !env[k]);
  if (missing.length) return json(env, { error: `تنظیم نشده: ${missing.join(', ')}` }, 500);
  await env.DB.prepare(SCHEMA).run();

  if (request.method === 'POST' && path === '/v1/test') {
    try { await sendSms(env, 'پیامک آزمایشی', new Date().toISOString()); return json(env, { status: 'sent' }); }
    catch (e) { return json(env, { error: String(e.message) }, 502); }
  }
  if (request.method === 'GET' && path === '/v1/reminders') {
    const { results } = await env.DB.prepare('SELECT id, fire_at, status, last_error FROM reminders ORDER BY fire_at DESC LIMIT 20').all();
    return json(env, results);
  }
  const match = path.match(/^\/v1\/reminders\/([^/]{1,200})$/);
  if (!match) return json(env, { error: 'not found' }, 404);
  const id = decodeURIComponent(match[1]);

  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM reminders WHERE id = ?').bind(id).run();
    return json(env, null, 204);
  }
  if (request.method !== 'PUT') return json(env, { error: 'method' }, 405);

  const b = await request.json().catch(() => null);
  const fireAt = Date.parse(b?.fireAt);
  if (!b || Number.isNaN(fireAt) || Number.isNaN(Date.parse(b.startAt)) || !String(b.title ?? '').trim() || !Array.isArray(b.channels)) {
    return json(env, { error: 'درخواست نامعتبر' }, 400);
  }
  if (!b.channels.includes('sms')) { // ایمیل پشتیبانی نمی‌شود
    await env.DB.prepare('DELETE FROM reminders WHERE id = ?').bind(id).run();
    return json(env, { status: 'failed' });
  }
  const old = await env.DB.prepare('SELECT fire_at, status FROM reminders WHERE id = ?').bind(id).first();
  // همان یادآوریِ ارسال‌شده دوباره در صف نمی‌رود
  if (old && old.fire_at === fireAt && ['sent', 'sending'].includes(old.status)) return json(env, { status: 'sent' });
  await env.DB.prepare("INSERT OR REPLACE INTO reminders (id, fire_at, start_at, title, status) VALUES (?, ?, ?, ?, 'queued')")
    .bind(id, fireAt, b.startAt, String(b.title).slice(0, 200)).run();
  return json(env, { status: 'queued' });
}

export default {
  fetch: (request, env) => handle(request, env).catch((e) => { console.error(e); return json(env, { error: 'خطای داخلی' }, 500); }),
  scheduled: (event, env, ctx) => ctx.waitUntil(processDue(env)),
};
