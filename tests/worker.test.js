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
  assert.equal((await api.putReminder(base, 'd', { ...body, channels: ['email'] }, 'k')).status, 'failed');
  await assert.rejects(api.testSms(base), /SMS\.ir/);

  const pre = await worker.fetch(new Request(base + '/v1/test', { method: 'OPTIONS' }), env);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://me.github.io');
});
