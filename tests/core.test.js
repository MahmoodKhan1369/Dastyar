import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as cal from '../src/lib/calendar.js';
import * as fmt from '../src/lib/format.js';
import { occurrenceDate } from '../src/domain/recurrence.js';
import { groupForHome, filterActivities, summarize } from '../src/domain/reports.js';
import { ACTIVITY_TYPES, typeOf } from '../src/domain/constants.js';
import { createServices } from '../src/services/index.js';
import { openMemoryDb } from '../src/data/memory.js';
import { nextFileCode } from '../src/domain/models.js';
import { dueReminders } from '../src/services/reminderService.js';
import { toICS } from '../src/adapters/ics.js';

const NOW = Date.parse(cal.toISO({ jy: 1405, jm: 10, jd: 5, hour: 12, minute: 0 }));
const at = (jd, hour = 15, jm = 10, jy = 1405) => cal.toISO({ jy, jm, jd, hour, minute: 0 });
const fakeApi = (log, fail) => ({
  hasToken: () => true, setToken() {},
  putReminder: async (b, id, body, key) => { if (fail?.()) throw new Error('net'); log.push(['put', id, key, body]); return { status: 'queued' }; },
  cancelReminder: async (b, id) => { log.push(['cancel', id]); },
});
const setup = async (api = fakeApi([])) => { const db = openMemoryDb(); return { db, s: await createServices({ db, api, now: () => NOW }) }; };
const base = { type: 'call', title: 'تماس با مالک', startAt: at(6), channels: { inApp: true }, reminderMinutes: 30 };

test('تبدیل جلالی و وقت تهران', () => {
  assert.equal(cal.toISO({ jy: 1405, jm: 1, jd: 1, hour: 0, minute: 0 }), '2026-03-20T20:30:00.000Z');
  assert.deepEqual(cal.toParts('2026-12-26T09:48:00Z'), { jy: 1405, jm: 10, jd: 5, hour: 13, minute: 18 });
  assert.equal(cal.WEEKDAYS[cal.weekday({ jy: 1405, jm: 10, jd: 5 })], 'شنبه');
});
test('مرز روز', () => {
  assert.equal(cal.keyOf('2026-12-26T20:29:00Z'), '1405/10/05');
  assert.equal(cal.keyOf('2026-12-26T20:30:00Z'), '1405/10/06');
});
test('رفت‌وبرگشت همهٔ روزهای چند سال', () => {
  for (let n = cal.dayNumber({ jy: 1399, jm: 1, jd: 1 }); n < cal.dayNumber({ jy: 1410, jm: 1, jd: 1 }); n++) {
    const d = cal.fromDayNumber(n);
    assert.equal(cal.keyOf(cal.toISO({ ...d, hour: 12 })), cal.dateKey(d));
  }
});
test('کبیسه و آخر ماه در تکرار', () => {
  assert.equal(cal.monthLength(1403, 12), 30);
  assert.equal(cal.monthLength(1404, 12), 29);
  const a = { jy: 1405, jm: 6, jd: 31 };
  assert.deepEqual([1, 6, 7].map((n) => cal.dateKey(occurrenceDate(a, 'monthly', n))), ['1405/07/30', '1405/12/29', '1406/01/31']);
  const leap = { jy: 1403, jm: 12, jd: 30 };
  assert.equal(cal.dateKey(occurrenceDate(leap, 'yearly', 1)), '1404/12/29');
  assert.equal(cal.dateKey(occurrenceDate(leap, 'yearly', 5)), '1408/12/30');
  assert.equal(cal.dateKey(occurrenceDate({ jy: 1405, jm: 11, jd: 30 }, 'quarterly', 1)), '1406/02/30');
});
test('بازه‌ها', () => {
  const d = { jy: 1405, jm: 10, jd: 8 };
  assert.equal(cal.dateKey(cal.periodRange('week', d).from), '1405/10/05');
  assert.equal(cal.dateKey(cal.periodRange('quarter', d).to), '1405/12/29');
  assert.equal(cal.dateKey(cal.periodRange('year', d).from), '1405/01/01');
});
test('مبلغ، ارقام و تلفن', () => {
  assert.equal(fmt.formatMoney(1250000000), '۱٬۲۵۰٬۰۰۰٬۰۰۰ تومان');
  assert.equal(fmt.parseAmount('۲۵٬۰۰۰٬۰۰۰'), 25000000);
  assert.deepEqual(fmt.formatAmountInput('1234', 4), { text: '۱٬۲۳۴', caret: 5 });
  assert.deepEqual(fmt.formatAmountInput('۱٬۹۲۳٬۴۵۶', 3), { text: '۱٬۹۲۳٬۴۵۶', caret: 3 });
  assert.equal(fmt.normalizePhone('+98 912 345 6789'), '09123456789');
  assert.ok(fmt.isMobile('۰۹۱۲۳۴۵۶۷۸۹') && !fmt.isMobile('0912') && fmt.isLandline('02512345678'));
  assert.equal(fmt.formatOffset(90), '۱ ساعت و ۳۰ دقیقه قبل');
});
test('برچسب‌های وابسته به نوع', () => {
  assert.equal(ACTIVITY_TYPES.length, 11);
  assert.equal(typeOf('visit').contact, 'همراه با / بازدید با');
  assert.equal(typeOf('payment').contact, 'طرف حساب');
  assert.equal(typeOf('visit').subject, 'ملک مورد بازدید');
});
test('ساخت، اعتبارسنجی، تعویق، تاریخچه و حذف', async () => {
  const { s } = await setup();
  await assert.rejects(s.activities.create({ ...base, title: ' ' }), /عنوان/);
  const a = await s.activities.create({ ...base, reminderMinutes: 9999 });
  assert.equal(a.reminderMinutes, 480);
  await assert.rejects(s.activities.postpone(a.id, at(1)), /آینده/);
  const p = await s.activities.postpone(a.id, at(9));
  assert.equal(p.status, 'postponed');
  assert.equal(p.history[0].from, at(6));
  const d = await s.activities.setStatus(a.id, 'done');
  assert.ok(d.completedAt);
  assert.equal(summarize([d], NOW).postponed, 1);
  await s.activities.remove(a.id);
  assert.equal((await s.activities.list()).length, 0);
});
test('گروه‌بندی و فیلتر', async () => {
  const { s } = await setup();
  for (const [t, start] of [['گذشته', at(4)], ['امروز', at(5, 18)], ['آینده', at(8)]]) await s.activities.create({ ...base, title: t, startAt: start });
  const list = await s.activities.list();
  const g = groupForHome(list, NOW);
  assert.deepEqual([g.overdue.length, g.today.length, g.upcoming.length], [1, 1, 1]);
  assert.equal(filterActivities(list, { from: { jy: 1405, jm: 10, jd: 8 } }).length, 1);
  assert.equal(filterActivities(list, { text: 'امروز' }, fmt.normalizeSearch).length, 1);
});
test('تکرار: بدون نوبت تکراری، حذف یک نوبت، ویرایش سری، توقف', async () => {
  const { s } = await setup();
  const first = await s.activities.create(base, 'weekly');
  const count = (await s.activities.list()).length;
  assert.ok(count >= 17);
  await Promise.all([s.activities.generate(), s.activities.generate()]);
  await s.activities.generate();
  assert.equal((await s.activities.list()).length, count);
  const second = `${first.seriesId}:1`;
  await s.activities.remove(second);
  await s.activities.generate();
  assert.equal(await s.activities.get(second), null);
  await s.activities.setStatus(first.id, 'done');
  const third = await s.activities.get(`${first.seriesId}:2`);
  await s.activities.update(third.id, { title: 'عنوان تازه' }, { scope: 'series' });
  assert.equal((await s.activities.get(first.id)).title, base.title);
  assert.equal((await s.activities.get(`${first.seriesId}:3`)).title, 'عنوان تازه');
  await s.activities.stopSeries(third.id);
  await s.activities.generate();
  assert.equal((await s.activities.list()).length, 2);
});
test('تغییر زمان سری: سری تازه بدون تکرار نوبت‌ها', async () => {
  const { s } = await setup();
  const first = await s.activities.create(base, 'weekly');
  const before = (await s.activities.list()).length;
  const third = await s.activities.get(`${first.seriesId}:2`);
  const head = await s.activities.update(third.id, { startAt: new Date(Date.parse(third.startAt) + 3600000).toISOString() }, { scope: 'series' });
  const list = await s.activities.list();
  assert.notEqual(head.seriesId, first.seriesId);
  assert.equal(new Set(list.map((a) => a.startAt.slice(0, 10))).size, list.length);
  assert.ok(Math.abs(list.length - before) <= 1);
});
test('مخاطب تکراری و کد فایل', async () => {
  const { s } = await setup();
  await s.contacts.save({ firstName: 'علی', mobile: '09121234567' });
  await assert.rejects(s.contacts.save({ firstName: 'رضا', mobile: '۰۹۱۲۱۲۳۴۵۶۷' }), /قبلاً/);
});
test('کدفایل خودکار و ترتیبی، عنوان الزامی', async () => {
  const { s } = await setup();
  await assert.rejects(s.properties.save({}), /عنوان/);
  const a = await s.properties.save({ title: 'اول', code: '999', price: '۵٬۰۰۰٬۰۰۰' });
  assert.equal(a.code, '26-04');
  assert.equal(a.price, 5000000);
  const [b, c] = await Promise.all([s.properties.save({ title: 'دوم' }), s.properties.save({ title: 'سوم' })]);
  assert.deepEqual([b.code, c.code], ['26-05', '26-06']);
  await s.properties.remove(c.id);
  assert.equal((await s.properties.save({ title: 'چهارم' })).code, '26-07');
  assert.equal((await s.properties.save({ ...a, title: 'ویرایش', code: '1' })).code, '26-04');
  assert.equal(nextFileCode(['26-99', '101', '']), '26-100');
  const backup = s.backup.parse(await s.backup.exportText());
  assert.ok(backup.data.properties.some((p) => p.title === 'ویرایش'));
});
test('پشتیبان: خروجی، جایگزینی، ادغام، رد فایل خراب', async () => {
  const a = await setup();
  await a.s.activities.create(base);
  await a.s.contacts.save({ firstName: 'علی' });
  await a.s.lock.set('1234');
  const text = await a.s.backup.exportText();
  assert.ok(!text.includes('hash'));
  const b = await setup();
  await b.s.activities.create({ ...base, title: 'محلی' });
  await b.s.backup.restore(b.s.backup.parse(text), 'merge');
  assert.equal((await b.s.activities.list()).length, 2);
  await b.s.backup.restore(b.s.backup.parse(text), 'merge');
  assert.equal((await b.s.activities.list()).length, 2);
  await b.s.backup.restore(b.s.backup.parse(text), 'replace');
  assert.equal((await b.s.activities.list()).length, 1);
  assert.throws(() => b.s.backup.parse('{x'), /JSON/);
  assert.throws(() => b.s.backup.parse('{"a":1}'), /پشتیبان/);
  const bad = JSON.parse(text); bad.data.activities[0].title = '';
  assert.throws(() => b.s.backup.parse(JSON.stringify(bad)), /آسیب/);
});
test('حذف پس از پشتیبان، با ادغام زنده نمی‌شود', async () => {
  const { s } = await setup();
  const a = await s.activities.create(base);
  const text = await s.backup.exportText();
  await new Promise((r) => setTimeout(r, 5));
  await s.activities.remove(a.id);
  await s.backup.restore(s.backup.parse(text), 'merge');
  assert.equal((await s.activities.list()).length, 0);
});
test('صف سرور: بدون تنظیم در انتظار، تلاش مجدد، لغو', async () => {
  const log = []; let down = false;
  const { db, s } = await setup(fakeApi(log, () => down));
  const a = await s.activities.create({ ...base, channels: { sms: true } });
  assert.equal((await s.sync.status(a.id)).state, 'pending');
  assert.equal(log.length, 0);
  await s.settings.save({ apiBaseUrl: 'https://example.test' });
  down = true;
  await s.sync.flush();
  assert.equal((await s.sync.status(a.id)).attempts, 1);
  down = false;
  await db.batch([{ store: 'outbox', put: { ...(await s.sync.status(a.id)), nextAt: 0 } }]);
  await s.sync.flush();
  assert.equal((await s.sync.status(a.id)).state, 'queued');
  await s.activities.setStatus(a.id, 'done');
  await s.sync.flush();
  assert.equal(log.at(-1)[0], 'cancel');
  assert.equal(await s.sync.status(a.id), undefined);
});
test('یادآوری محلی و خروجی تقویم', async () => {
  const { s } = await setup();
  const a = await s.activities.create({ ...base, startAt: at(5, 12), reminderMinutes: 1 });
  assert.equal(dueReminders([a], NOW).length, 1);
  assert.equal(dueReminders([{ ...a, remindedFor: a.startAt }], NOW).length, 0);
  assert.equal(dueReminders([a], NOW - 120000).length, 0);
  assert.match(toICS(a), /TRIGGER:-PT1M/);
});

test('تعداد تکرار: دقیق، کم و زیاد کردن، اعتبارسنجی', async () => {
  const { s } = await setup();
  const first = await s.activities.create(base, 'daily', 5);
  const count = async () => (await s.activities.list()).length;
  assert.equal(await count(), 5);
  await s.activities.generate();
  assert.equal(await count(), 5);
  await s.activities.update(first.id, {}, { scope: 'series', count: 3 });
  assert.equal(await count(), 3);
  await s.activities.update(first.id, {}, { scope: 'series', count: 7 });
  assert.equal(await count(), 7);
  // نوبتی که کاربر حذف کرده برنمی‌گردد
  await s.activities.remove(`${first.seriesId}:2`);
  await s.activities.update(first.id, {}, { scope: 'series', count: 8 });
  assert.equal(await count(), 7);
  await assert.rejects(s.activities.create(base, 'daily', 0), /بین/);
  await assert.rejects(s.activities.create(base, 'yearly', 11), /بین/);
  const y = await s.activities.create({ ...base, title: 'سالانه' }, 'yearly', 3);
  assert.equal((await s.activities.list()).filter((a) => a.seriesId === y.seriesId).length, 3);
});
test('فیلدهای ملک بر اساس نوع و معامله؛ سازگاری با فایل قدیمی', async () => {
  const { s } = await setup();
  const g = await s.properties.save({ title: 'باغ', code: 'g', type: 'garden', dealType: 'sale', usage: 'residential', rooms: '3', landArea: '۱۰۰۰', water: 'چاه', price: '10', rent: '5', amenities: ['چاه آب', 'آسانسور'] });
  assert.equal(g.landArea, 1000);
  assert.ok(!('rooms' in g) && !('rent' in g));
  assert.deepEqual(g.amenities, ['چاه آب']);
  const old = await s.properties.save({ title: 'قدیمی', code: 'o', type: 'apartment', deposit: 100, rent: 5 });
  assert.equal(old.dealType, 'rent');
  assert.equal(old.deposit, 100);
  const a = await s.activities.create({ ...base, deal: 'buy' });
  assert.equal(filterActivities([a], { deal: 'buy', scope: 'upcoming', now: NOW }).length, 1);
  assert.equal(filterActivities([a], { deal: 'sell' }).length, 0);
});
