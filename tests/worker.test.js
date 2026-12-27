// آزمون سرور با D1 ساختگی (SQLite داخلی Node 22) و SMS.ir ساختگی
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker, { processDue } from '../server/worker.js';
import { createApiAdapter } from '../src/adapters/apiAdapter.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  return { prepare(sql) {
    let args = [];
    const q = {
      bind: (...a) => { args = a; return q; },
      run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      first: async () => db.prepare(sql).get(...args) ?? null,
    };
    return q;
  } };
}

test('سرور پیامک: مجوز، صف، ارسال یک‌باره، تلاش مجدد، لغو', async (t) => {
  const env = { DB: d1(), API_TOKEN: 'secret', SMSIR_API_KEY: 'k', SMSIR_TEMPLATE_ID: '42', SMS_MOBILE: '09120000000', ALLOWED_ORIGIN: 'https://me.github.io' };
  const sent = [];
  let reply = () => Response.json({ status: 1 });
  t.mock.method(globalThis, 'fetch', async (url, init) => { sent.push(JSON.parse(init.body)); return reply(); });
  t.mock.method(console, 'error', () => {});
  // برنامه و سرور از همان آداپتور واقعی به هم وصل می‌شوند
  let token = 'secret';
  const api = createApiAdapter({
    storage: { getItem: () => token }, fetchFn: (url, init) => worker.fetch(new Request(url, init), env),
  });
  const base = 'https://w.example';
  const fire = Date.now() - 1000;
  const body = { title: 'تماس با مالک برای دریافت فایل آپارتمان', startAt: new Date(fire + 1800000).toISOString(), fireAt: new Date(fire).toISOString(), channels: ['sms'], recipient: { mobile: '09999999999' } };

  token = 'bad';
  await assert.rejects(api.putReminder(base, 'a', body, 'k'), /توکن/);
  token = 'secret';
  assert.equal((await api.putReminder(base, 'a', body, 'k')).status, 'queued');
  await Promise.all([processDue(env), processDue(env)]);
  await processDue(env);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].mobile, '09120000000');
  assert.equal(sent[0].templateId, 42);
  assert.ok(sent[0].parameters.every((p) => p.value.length <= 25));
  assert.match(sent[0].parameters[1].value, /۱۴۰۵|۱۴۰۶|۱۴۰[0-9۰-۹]/);
  assert.equal((await api.putReminder(base, 'a', body, 'k')).status, 'sent');

  reply = () => Response.json({ status: 0 }, { status: 429 });
  await api.putReminder(base, 'b', body, 'k');
  for (let i = 0; i < 6; i++) await processDue(env);
  assert.equal(sent.length, 5); // ۴ تلاش برای b

  await api.putReminder(base, 'c', body, 'k');
  await api.cancelReminder(base, 'c', 'k');
  await processDue(env);
  assert.equal(sent.length, 5);
  await assert.rejects(api.putReminder(base, 'd', { ...body, channels: ['email'] }, 'k'), /ایمیل تنظیم نشده/);
  await assert.rejects(api.testSms(base), /SMS\.ir/);

  const pre = await worker.fetch(new Request(base + '/v1/test', { method: 'OPTIONS' }), env);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://me.github.io');
});

const call = (env) => createApiAdapter({ storage: { getItem: () => 's' }, fetchFn: (url, init) => worker.fetch(new Request(url, init), env) });
const reminder = () => ({ title: 'بازدید', startAt: new Date(Date.now() + 1800000).toISOString(), fireAt: new Date(Date.now() - 1000).toISOString(), channels: ['sms', 'email'] });

test('ایمیل Gmail و پیامک هر کدام جدا؛ خطای یکی دیگری را تکرار نمی‌کند', async (t) => {
  const env = { DB: d1(), API_TOKEN: 's', SMSIR_API_KEY: 'k', SMSIR_TEMPLATE_ID: '1', SMS_MOBILE: '09120000000', GMAIL_WEBHOOK_URL: 'https://script.test/exec', GMAIL_WEBHOOK_SECRET: 'g', EMAIL_TO: 'me@example.com' };
  const sms = [], mail = [];
  let mailOk = false;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    if (url.includes('sms.ir')) { sms.push(body); return Response.json({ status: 1 }); }
    mail.push(body);
    return Response.json(mailOk ? { ok: true } : { ok: false, error: 'x' });
  });
  t.mock.method(console, 'error', () => {});
  const api = call(env), r = reminder();
  assert.equal((await api.putReminder('https://w.test', 'a', r, 'k')).status, 'queued');
  await processDue(env);
  await processDue(env);
  assert.deepEqual([sms.length, mail.length], [1, 1]);
  mailOk = true;
  await api.putReminder('https://w.test', 'a', r, 'k');
  await processDue(env);
  assert.deepEqual([sms.length, mail.length], [1, 2]);
  assert.equal(mail[1].to, 'me@example.com');
  assert.equal(mail[1].secret, 'g');
  assert.match(mail[1].text, /بازدید/);
  assert.equal((await api.testEmail('https://w.test')).status, 'sent');
  await api.putReminder('https://w.test', 'b', r, 'k');
  await api.cancelReminder('https://w.test', 'b', 'k');
  await processDue(env);
  assert.deepEqual([sms.length, mail.length], [1, 3]);
});

test('پنل پیامک دلخواه (http) و Resend', async (t) => {
  const env = { DB: d1(), API_TOKEN: 's', SMS_PROVIDER: 'http', SMS_MOBILE: '0912', SMS_HTTP_URL: 'https://panel.test/send?to={{mobile}}', SMS_HTTP_BODY: '{"msg":"{{text}}"}', SMS_HTTP_SUCCESS: 'return.status=200', EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'r', EMAIL_TO: 'me@example.com' };
  const seen = [];
  let status = 200;
  t.mock.method(globalThis, 'fetch', async (url, init) => { seen.push({ url, init }); return Response.json(url.includes('panel') ? { return: { status } } : { id: '1' }); });
  const api = call(env);
  await api.testSms('https://w.test');
  assert.equal(seen[0].url, 'https://panel.test/send?to=0912');
  assert.match(JSON.parse(seen[0].init.body).msg, /پیامک آزمایشی/);
  status = 418;
  await assert.rejects(api.testSms('https://w.test'), /پنل پیامک/);
  await api.testEmail('https://w.test');
  assert.equal(seen.at(-1).url, 'https://api.resend.com/emails');
  env.SMS_PROVIDER = 'nope';
  await assert.rejects(api.testSms('https://w.test'), /شناخته/);
});
