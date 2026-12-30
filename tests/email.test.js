// مسیر کامل ایمیل: سرویس‌های برنامه ← Worker ← همان server/gmail-sender.gs (با MailApp ساختگی)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import worker, { processDue, composeEmail } from '../server/worker.js';
import { createApiAdapter } from '../src/adapters/apiAdapter.js';
import { createServices } from '../src/services/index.js';
import { openMemoryDb } from '../src/data/memory.js';

const SCRIPT = readFileSync(new URL('../server/gmail-sender.gs', import.meta.url), 'utf8');
const NOW = Date.now();
const START = new Date(NOW + 2 * 3600000).toISOString();
const DUE = NOW + 2 * 3600000; // پس از زمان یادآوری

function d1() {
  const raw = new DatabaseSync(':memory:');
  return { raw, prepare(sql) {
    let args = [];
    const q = {
      bind: (...a) => { args = a; return q; },
      run: async () => ({ meta: { changes: Number(raw.prepare(sql).run(...args).changes) } }),
      all: async () => ({ results: raw.prepare(sql).all(...args) }),
      first: async () => raw.prepare(sql).get(...args) ?? null,
    };
    return q;
  } };
}

async function world(t, DB = d1()) {
  const env = { DB, API_TOKEN: 'tok-SECRET-123', GMAIL_WEBHOOK_URL: 'https://script.test/exec', GMAIL_WEBHOOK_SECRET: 'gm-SECRET-456', EMAIL_TO: 'me@example.com' };
  const mails = [], logs = [];
  const gas = { down: false, http: 200 };
  const script = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => env.GMAIL_WEBHOOK_SECRET }) },
    MailApp: { sendEmail: (m) => { if (gas.down) throw new Error('Service invoked too many times'); mails.push({ ...m }); } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ setMimeType: () => text }) },
    Session: {},
  });
  vm.runInContext(SCRIPT, script);
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (gas.http !== 200) return new Response('busy', { status: gas.http });
    return new Response(script.doPost({ postData: { contents: init.body } }));
  });
  t.mock.method(console, 'error', (...a) => logs.push(a.join(' ')));
  const api = createApiAdapter({ storage: { getItem: () => env.API_TOKEN }, fetchFn: (url, init) => worker.fetch(new Request(url, init), env) });
  const db = openMemoryDb();
  const s = await createServices({ db, api, now: () => NOW });
  await s.settings.save({ apiBaseUrl: 'https://w.test' });
  const settle = async () => { await s.sync.enqueue([]); await s.sync.flush(); await s.sync.flush(); };
  const activity = async (extra) => { const a = await s.activities.create({ type: 'followup', title: 'پیگیری خرید', startAt: START, reminderMinutes: 30, channels: { email: true }, ...extra }); await settle(); return a; };
  return { env, s, db, api, mails, logs, gas, settle, activity, rows: () => DB.raw.prepare('SELECT * FROM reminders').all() };
}
const client = (w) => w.s.contacts.save({ firstName: 'علی', lastName: 'رضایی', mobile: '09121234567', type: 'buyer', notes: 'یادداشت-خصوصی-مخاطب' });
const file = (w, extra) => w.s.properties.save({ title: 'آپارتمان نوساز', type: 'apartment', dealType: 'sale', district: 'پردیسان', area: '120', rooms: '2', price: '5000000000', notes: 'یادداشت-خصوصی-ملک', ...extra });

test('۱) مشتری و شماره تماس', async (t) => {
  const w = await world(t);
  const c = await client(w);
  await w.activity({ contactId: c.id, contactName: 'علی رضایی', deal: 'buy', subject: 'آپارتمان در پردیسان' });
  await processDue(w.env, DUE);
  const [m] = w.mails;
  assert.equal(m.subject, 'یادآوری پیگیری با علی رضایی | خرید آپارتمان در پردیسان');
  for (const part of ['علی رضایی', '09121234567', 'خریدار', 'خرید', 'زمان پیگیری این کار فرا رسیده است']) assert.ok(m.body.includes(part), part);
  assert.ok(m.body.split('\n').filter(Boolean).every((x) => x.startsWith('\u200f')));
  assert.ok(!m.body.includes('خصوصی'));
  assert.deepEqual(Object.keys(m).sort(), ['body', 'name', 'subject', 'to']);
});
test('۲) فایل ملکی و کد فایل', async (t) => {
  const w = await world(t);
  const c = await client(w), p = await file(w);
  await w.activity({ type: 'visit', title: 'بازدید', contactId: c.id, propertyId: p.id, deal: 'buy', subject: 'رونوشت قدیمی', amount: 4500000000 });
  await processDue(w.env, DUE);
  const [m] = w.mails;
  assert.equal(m.subject, 'یادآوری بازدید با علی رضایی | خرید آپارتمان در پردیسان');
  for (const part of ['۲۶-۰۴', 'آپارتمان نوساز', '۱۲۰ متر', '۵٬۰۰۰٬۰۰۰٬۰۰۰ تومان', '۴٬۵۰۰٬۰۰۰٬۰۰۰ تومان']) assert.ok(m.body.includes(part), part);
  assert.ok(!m.body.includes('رونوشت') && !m.body.includes('خصوصی'));
});
test('۳ و ۴) بدون مشتری و بدون ملک: بخش خالی و «undefined» ندارد', async (t) => {
  const w = await world(t);
  await w.activity({ type: 'admin', title: 'استعلام سند' });
  await processDue(w.env, DUE);
  const [m] = w.mails;
  assert.equal(m.subject, 'یادآوری: استعلام سند');
  assert.ok(!/شخص مرتبط|اطلاعات ملک|شماره تماس|undefined|null|NaN/.test(m.body));
});
test('۵) توضیحات چندخطی', async (t) => {
  const w = await world(t);
  await w.activity({ notes: 'خط اول\nخط دوم' });
  await processDue(w.env, DUE);
  assert.match(w.mails[0].body, /توضیحات و یادداشت\n\u200fخط اول\n\u200fخط دوم/);
});
test('۶) یادآوری قبل از ارتقا: جدول قدیمی مهاجرت می‌کند و چیزی پاک نمی‌شود', async (t) => {
  const DB = d1();
  DB.raw.exec("CREATE TABLE reminders (id TEXT PRIMARY KEY, fire_at INTEGER NOT NULL, start_at TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT)");
  DB.raw.prepare("INSERT INTO reminders VALUES ('old#email', ?, ?, 'کار قدیمی', 'queued', 0, NULL)").run(NOW - 1000, START);
  DB.raw.prepare("INSERT INTO reminders VALUES ('done#email', ?, ?, 'ارسال‌شده', 'sent', 0, NULL)").run(NOW - 1000, START);
  const w = await world(t, DB);
  await Promise.all([processDue(w.env, NOW), processDue(w.env, NOW)]); // مهاجرت هم‌زمان
  await processDue(w.env, NOW);
  assert.equal(w.mails.length, 1);
  assert.equal(w.mails[0].subject, 'یادآوری: کار قدیمی');
  assert.equal(w.rows().length, 2);
});
test('۶ب) کار ثبت‌شده با برنامهٔ قدیمی پس از ارتقا جزئیات می‌گیرد؛ ویرایش مخاطب هم اعمال می‌شود', async (t) => {
  const w = await world(t);
  const c = await client(w);
  const a = await w.activity({ contactId: c.id });
  // صفِ نسخهٔ قبل: بدون details
  const item = await w.db.get('outbox', a.id);
  delete item.payload.details;
  await w.db.batch([{ store: 'outbox', put: item }]);
  w.env.DB.raw.exec('UPDATE reminders SET details = NULL');
  await w.s.refreshReminders(); await w.settle();
  assert.match(w.rows()[0].details, /09121234567/);
  await w.s.contacts.save({ id: c.id, mobile: '09350000000' }); await w.settle();
  await processDue(w.env, DUE);
  assert.ok(w.mails[0].body.includes('09350000000'));
  assert.equal(w.rows()[0].details, null); // پس از ارسال پاک می‌شود
});
test('۶ج) تازه‌سازی، یادآوریِ سررسیدشده و هنوز ارسال‌نشده را لغو نمی‌کند', async (t) => {
  const w = await world(t);
  const a = await w.activity({});
  const item = await w.db.get('outbox', a.id);
  await w.s.activities.list();
  await w.db.batch([{ store: 'activities', put: { ...(await w.db.get('activities', a.id)), startAt: new Date(NOW).toISOString() } }]);
  await w.s.refreshReminders(); await w.settle();
  assert.equal((await w.db.get('outbox', a.id)).op, item.op);
  assert.equal(w.rows().length, 1);
});
test('۷) ناموفق، ثبت خطا، تلاش مجدد و موفق', async (t) => {
  const w = await world(t);
  const c = await client(w);
  await w.activity({ contactId: c.id, notes: 'متن محرمانهٔ یادداشت' });
  w.gas.http = 503;
  await processDue(w.env, DUE);
  let [row] = w.rows();
  assert.deepEqual([row.status, row.attempts], ['queued', 1]);
  assert.ok(row.details && /503/.test(row.last_error));
  w.gas.http = 200;
  await processDue(w.env, DUE);
  [row] = w.rows();
  assert.deepEqual([row.status, w.mails.length], ['sent', 1]);
  // خطای خود اسکریپت (پاسخ ok:false) مثل قبل «ناموفق» ثبت می‌شود
  await w.activity({ title: 'دوم' });
  w.gas.down = true;
  await processDue(w.env, DUE);
  assert.equal(w.rows().find((r) => r.title === 'دوم').status, 'failed');
  const everything = w.logs.join(' ') + w.rows().map((r) => r.last_error).join(' ') + w.mails.map((m) => m.subject + m.body).join(' ');
  assert.ok(!/09121234567|محرمانه/.test(w.logs.join(' ')));
  assert.ok(!everything.includes('SECRET'));
});
test('۸) بدون ارسال تکراری', async (t) => {
  const w = await world(t);
  const c = await client(w);
  const a = await w.activity({ contactId: c.id });
  await Promise.all([processDue(w.env, DUE), processDue(w.env, DUE)]);
  await processDue(w.env, DUE);
  // ویرایش مخاطب و درخواست دوباره با همان زمان
  await w.s.contacts.save({ id: c.id, lastName: 'رضوی' }); await w.settle();
  await processDue(w.env, DUE);
  assert.equal(w.mails.length, 1);
  assert.equal((await w.s.sync.status(a.id)).state, 'sent');
});
test('عنوان و نام نمی‌توانند خط تازه در موضوع بسازند', () => {
  const { subject } = composeEmail('الف\r\nBcc: x@y', START, undefined, { type: 'call', typeLabel: 'تماس', contactName: 'ب\nج' });
  assert.ok(!/[\r\n]/.test(subject));
});
