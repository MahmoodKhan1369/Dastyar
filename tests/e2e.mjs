// آزمون مرورگر: npm i -D playwright && npx playwright install chromium && npm run test:e2e
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const PORT = 8123, BASE = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS || 'test-output';
await mkdir(SHOTS, { recursive: true });
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT } });
await new Promise((r) => server.stdout.once('data', r));
const browser = await chromium.launch();
const errors = [];
let passed = 0;
const step = async (name, fn) => { try { await fn(); passed++; console.log('✓', name); } catch (e) { console.log('✗', name, '\n ', e.message.split('\n').slice(0, 6).join('\n  ')); process.exitCode = 1; } };

async function open(viewport, mobile = true) {
  const context = await browser.newContext({ viewport, hasTouch: false, isMobile: mobile, locale: 'fa-IR', timezoneId: 'America/New_York', acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(BASE);
  await page.locator('.app-header').waitFor();
  return { context, page };
}
const go = async (page, hash) => { await page.evaluate((h) => (location.hash = h), hash); await page.waitForTimeout(150); };
const overflow = (page) => page.evaluate(() => {
  const w = document.documentElement.clientWidth;
  const bad = [...document.querySelectorAll('body *')].filter((el) => {
    if (el.closest('.chips.scroll, svg')) return false;
    const r = el.getBoundingClientRect();
    return r.width && (r.right > w + 1 || r.left < -1);
  }).map((el) => `${el.tagName}.${el.className}`);
  if (document.documentElement.scrollWidth > w || window.innerWidth > w + 1) bad.push(`scrollWidth ${document.documentElement.scrollWidth}/${w}`);
  return bad.slice(0, 5);
});

const { context, page } = await open({ width: 390, height: 844 });
const save = () => page.locator('.form-actions [type=submit]').click();
const label = (name) => page.locator(`[data-field=${name}] .label`).innerText();

await step('شروع برنامه و صفحهٔ خانهٔ خالی', async () => {
  assert.match(await page.locator('main').innerText(), /هنوز کاری ثبت نشده/);
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
});
await step('برچسب‌های پویا برای هر ۱۱ نوع', async () => {
  await go(page, '#/activity/new');
  const expected = { call: 'تماس با', followup: 'پیگیری برای', visit: 'همراه با / بازدید با', meeting: 'جلسه با', appointment: 'ملاقات با', negotiation: 'مذاکره با', contract_draft: 'قرارداد با', contract_sign: 'امضای قرارداد با', admin: 'مربوط به', payment: 'طرف حساب', other: 'مرتبط با' };
  for (const [k, v] of Object.entries(expected)) { await page.selectOption('[name=type]', k); assert.equal(await label('contact'), v); }
  await page.selectOption('[name=type]', 'visit');
  assert.equal(await label('subject'), 'ملک مورد بازدید');
});
await step('اعتبارسنجی فارسی', async () => {
  await save();
  assert.match(await page.locator('[data-field=title] .error').innerText(), /عنوان/);
});
await step('افزودن مخاطب با اعتبارسنجی موبایل', async () => {
  await go(page, '#/contact/new');
  await page.fill('[name=firstName]', 'علی'); await page.fill('[name=lastName]', 'رضایی');
  await page.fill('[name=mobile]', '123'); await save();
  assert.match(await page.locator('[data-field=mobile] .error').innerText(), /۰۹/);
  await page.fill('[name=mobile]', '۰۹۱۲۳۴۵۶۷۸۹'); await save();
  await page.locator('.person').waitFor();
  assert.match(await page.locator('.person').innerText(), /۰۹۱۲ ۳۴۵ ۶۷۸۹/);
});
await step('افزودن ملک و قالب‌بندی مبلغ هنگام تایپ', async () => {
  await go(page, '#/property/new');
  assert.equal(await page.inputValue('[name=code]'), '۲۶-۰۴'); await page.fill('[name=title]', 'آپارتمان نوساز پردیسان'); await page.fill('[name=district]', 'پردیسان'); await page.fill('[name=area]', '120');
  await page.locator('[name=price]').pressSequentially('1250000000');
  assert.equal(await page.inputValue('[name=price]'), '۱٬۲۵۰٬۰۰۰٬۰۰۰');
  // ویرایش وسط عدد: مکان‌نما نباید به آخر بپرد
  await page.evaluate(() => document.querySelector('[name=price]').setSelectionRange(1, 1));
  await page.keyboard.type('9');
  assert.deepEqual(await page.evaluate(() => { const e = document.querySelector('[name=price]'); return [e.value, e.selectionStart]; }), ['۱۹٬۲۵۰٬۰۰۰٬۰۰۰', 2]);
  await page.fill('[name=price]', '5000000000');
  await page.locator('[data-field=ownerId] .btn').click(); await page.locator('.sheet .row').first().click();
  await save();
  await page.locator('.money-line').waitFor();
  assert.match(await page.locator('.money-line').innerText(), /۵٬۰۰۰٬۰۰۰٬۰۰۰ تومان/);
});
await step('ثبت کار با مخاطب، ملک، تقویم جلالی، ساعت و یادآوری', async () => {
  await go(page, '#/activity/new');
  await page.selectOption('[name=type]', 'visit');
  await page.fill('[name=title]', 'بازدید ویژه');
  await page.locator('.btn.add').click(); await page.locator('.chip.saved').waitFor();
  await page.fill('[name=title]', ''); await page.locator('.chip.saved .pick').click();
  assert.equal(await page.inputValue('[name=title]'), 'بازدید ویژه');
  await page.fill('[name=contact]', 'رضا'); await page.locator('.matches .row').first().click();
  assert.equal(await page.inputValue('[name=contact]'), 'علی رضایی');
  await page.selectOption('[name=deal]', 'buy');
  await page.locator('[data-field=contact] .btn').click(); await page.locator('.sheet .row').first().click();
  await page.locator('[data-field=subject] .btn').click(); await page.locator('.sheet .row').first().click();
  await page.locator('[data-pick=date]').click();
  await page.locator('.sheet').screenshot({ path: `${SHOTS}/datepicker.png` });
  await page.locator('.sheet .btn', { hasText: 'فردا' }).click();
  await page.locator('[data-pick=time]').click();
  await page.locator('.sheet .chip', { hasText: '۱۶:۰۰' }).click(); await page.waitForTimeout(400);
  await page.locator('.sheet .btn.primary').click();
  assert.match(await page.locator('[data-pick=time]').innerText(), /۱۶:۰۰/);
  await page.locator('[data-pick=reminder]').click();
  for (const [preset, text] of [[1, '۱ دقیقه قبل'], [480, '۸ ساعت قبل'], [120, '۲ ساعت قبل']]) {
    await page.locator(`[data-preset="${preset}"]`).click(); await page.waitForTimeout(350);
    assert.equal(await page.locator('.reminder-value').innerText(), text);
  }
  await page.locator('[aria-label="زیاد کردن دقیقه"]').click(); await page.waitForTimeout(350);
  assert.equal(await page.locator('.reminder-value').innerText(), '۲ ساعت و ۱ دقیقه قبل');
  // اسکرول مستقیم چرخ
  await page.locator('[data-wheel="دقیقه"] .wheel-list').evaluate((e) => (e.scrollTop = 44 * 30)); await page.waitForTimeout(400);
  assert.equal(await page.locator('.reminder-value').innerText(), '۲ ساعت و ۳۰ دقیقه قبل');
  await page.locator('.sheet').screenshot({ path: `${SHOTS}/reminder.png` });
  await page.locator('.sheet .btn.primary').click();
  await page.check('[name=ch-sms]');
  assert.match(await page.locator('main').innerText(), /سرور تنظیم نشده/);
  await page.screenshot({ path: `${SHOTS}/form.png`, fullPage: true });
  await save();
  await page.locator('.hero').waitFor();
  // کار فردا روی داشبورد امروز نیست
  assert.equal(await page.locator('.activity').count(), 0);
  await go(page, '#/activities');
  await page.locator('.activity').first().waitFor();
  const card = await page.locator('.activity').first().innerText();
  for (const s of ['بازدید', 'علی رضایی', '۲۶-۰۴', 'فردا', '۱۶:۰۰']) assert.ok(card.includes(s), `${s} در کارت نیست`);
});
await step('ویرایش', async () => {
  await page.locator('.activity .card-link').first().click();
  await page.locator('a.btn.primary', { hasText: 'ویرایش' }).click();
  await page.fill('[name=title]', 'بازدید ملک در پردیسان'); await save();
  await page.locator('.detail-title', { hasText: 'پردیسان' }).waitFor();
});
await step('تعویق و تاریخچه', async () => {
  await page.locator('main .btn', { hasText: 'تعویق' }).click();
  await page.locator('.sheet .chip').nth(1).click();
  await page.locator('[data-action=confirm-postpone]').click();
  await page.locator('.history').waitFor();
  assert.match(await page.locator('.history').innerText(), /تعویق/);
});
await step('افزودن به تقویم (ICS)', async () => {
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('.btn', { hasText: 'تقویم گوشی' }).click()]);
  assert.match(await readFile(await d.path(), 'utf8'), /TRIGGER:-PT150M/);
});
await step('انجام و برگرداندن', async () => {
  await page.locator('main .btn.success').click();
  await page.locator('.card-top .s-done').waitFor();
});
await step('حذف با تأیید', async () => {
  await go(page, '#/activity/new'); await page.fill('[name=title]', 'برای حذف'); await save();
  await page.locator('.activity .card-link', { hasText: 'برای حذف' }).click();
  await page.locator('[data-action=delete]').click();
  await page.locator('.sheet .btn.danger').click();
  await page.locator('.toolbar').waitFor();
  assert.ok(!(await page.locator('main').innerText()).includes('برای حذف'));
});
await step('کار تکرارشونده و ویرایش سری', async () => {
  await go(page, '#/activity/new');
  await page.fill('[name=title]', 'پیگیری هفتگی'); await page.selectOption('[name=rule]', 'weekly'); await save();
  assert.match(await page.locator('[data-field=count] .error').innerText(), /عددی/);
  await page.fill('[name=count]', '12'); await save();
  await page.locator('.activity .card-link', { hasText: 'پیگیری هفتگی' }).first().click();
  await page.locator('a.btn.primary').click(); await page.fill('[name=title]', 'پیگیری سری'); await save();
  await page.locator('.sheet .btn', { hasText: 'همهٔ نوبت‌ها' }).click();
  await page.locator('.detail-title', { hasText: 'پیگیری سری' }).waitFor();
  await go(page, '#/activities');
  // در نمای «همه‌وقت» فقط نزدیک‌ترین نوبت
  assert.equal(await page.locator('.activity', { hasText: 'پیگیری سری' }).count(), 1);
  assert.match(await page.locator('.repeat').innerText(), /۱۲ نوبت/);
});
await step('داشبورد فقط امروز و صفحهٔ «بیشتر»', async () => {
  await go(page, '#/home');
  assert.equal(await page.locator('.activity', { hasText: 'پیگیری سری' }).count(), 1);
  // کارِ دیروز/فردا در برنامهٔ امروز نیست (ولی «انجام‌شدهٔ امروز» دیده می‌شود)
  assert.equal(await page.locator('[data-group=today] .activity', { hasText: 'پردیسان' }).count(), 0);
  await page.locator('a.btn', { hasText: 'بیشتر' }).click(); await page.locator('.toolbar').waitFor();
  await page.locator('[aria-label="موضوع معامله"]').selectOption('buy');
  await page.locator('[aria-label="نما"] [data-value=year]').click();
  assert.equal(await page.locator('.activity').count(), 0); // تنها کار «خرید» انجام شده است
  await page.locator('[aria-label="وضعیت زمانی"] [data-value=all]').click();
  assert.equal(await page.locator('.activity').count(), 1);
  await page.locator('[aria-label="موضوع معامله"]').selectOption('');
  await page.locator('[aria-label="نما"] [data-value=all]').click();
});
await step('انتخاب مخاطب با دسته و جستجو', async () => {
  await go(page, '#/activity/new'); await page.selectOption('[name=deal]', 'buy');
  await page.locator('[data-field=contact] .btn').click();
  await page.locator('[data-category=owner]').click(); assert.equal(await page.locator('.sheet .row').count(), 0);
  await page.locator('[data-category=""]').click(); await page.fill('[aria-label="جستجوی مخاطب"]', 'علی');
  assert.equal(await page.locator('.sheet .row').count(), 1);
  assert.match(await page.locator('.sheet').innerText(), /پیشنهادی/);
  await page.keyboard.press('Escape');
});
await step('فیلدهای متناسب با نوع ملک', async () => {
  await go(page, '#/property/new');
  const has = async (n) => (await page.locator(`[name=${n}]`).count()) > 0;
  await page.selectOption('[name=type]', 'garden');
  assert.ok((await has('water')) && !(await has('rooms')) && !(await has('floor')));
  await page.screenshot({ path: `${SHOTS}/garden.png`, fullPage: true });
  await go(page, '#/properties'); await page.screenshot({ path: `${SHOTS}/property-list.png` }); await go(page, '#/property/new');
  await page.selectOption('[name=type]', 'garden');
  await page.selectOption('[name=type]', 'apartment');
  await page.locator('[aria-label="نوع معامله"] [data-value=rent]').click();
  assert.ok((await has('deposit')) && (await has('rent')) && !(await has('price')) && !(await has('deed')));
  for (const t of ['house', 'villa', 'land', 'farm', 'shop', 'office', 'industrial', 'other']) { await page.selectOption('[name=type]', t); assert.deepEqual(await overflow(page), [], t); }
  await page.selectOption('[name=type]', 'apartment');
  assert.equal(await page.inputValue('[name=code]'), '۲۶-۰۵'); await page.fill('[name=title]', 'واحد اجاره‌ای'); await page.fill('[name=deposit]', '500000000'); await page.fill('[name=rooms]', '۲'); await page.getByLabel('آسانسور').check(); await save();
  await page.locator('.card', { hasText: 'واحد اجاره‌ای' }).locator('a').click();
  assert.equal(await page.inputValue('[name=rooms]'), '۲'); assert.ok(await page.getByLabel('آسانسور').isChecked());
});
await step('جستجو، نماها و فیلتر', async () => {
  await go(page, '#/activities');
  await page.locator('[aria-label="وضعیت زمانی"] [data-value=all]').click();
  await page.fill('[type=search]', 'پردیسان'); assert.equal(await page.locator('.activity').count(), 1);
  await page.fill('[type=search]', '');
  for (const v of ['day', 'week', 'month', 'quarter', 'year', 'all']) { await page.locator(`[aria-label="نما"] [data-value=${v}]`).click(); assert.deepEqual(await overflow(page), []); }
  await page.locator('[aria-label="نما"] [data-value=month]').click(); await page.screenshot({ path: `${SHOTS}/month.png` });
  await page.locator('[aria-label="نما"] [data-value=all]').click();
  await page.locator('[aria-label="وضعیت زمانی"] [data-value=all]').click();
  await page.locator('.toolbar .btn').click();
  await page.locator('.sheet .field', { hasText: 'وضعیت' }).locator('select').selectOption('done');
  await page.locator('.sheet .btn.primary').click(); await page.waitForTimeout(200);
  assert.equal(await page.locator('.activity').count(), 1);
  await page.locator('.toolbar .btn').click(); await page.locator('.sheet .btn', { hasText: 'حذف فیلترها' }).click();
});
await step('گزارش‌ها', async () => {
  await go(page, '#/reports');
  for (const v of ['week', 'quarter', 'year', 'all', 'month']) await page.locator(`[data-value=${v}]`).click();
  assert.match(await page.locator('main').innerText(), /کل کارها[\s\S]*بر اساس نوع/);
  await page.screenshot({ path: `${SHOTS}/reports.png`, fullPage: true });
});
await step('ماندگاری داده پس از بارگذاری مجدد', async () => {
  await page.reload(); await page.locator('.app-header').waitFor();
  await go(page, '#/contacts'); assert.match(await page.locator('main').innerText(), /علی رضایی/);
});
await step('PWA: سرویس‌ورکر، مانیفست و کار آفلاین', async () => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await page.locator('.app-header').waitFor();
  const cdp = await context.newCDPSession(page);
  const m = await cdp.send('Page.getAppManifest'); assert.deepEqual(m.errors, []);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors.filter((e) => e.errorId !== 'in-incognito'), []);
  server.kill(); await context.setOffline(true);
  await page.reload(); await page.locator('.app-header').waitFor();
  await go(page, '#/activity/new'); await page.fill('[name=title]', 'کار آفلاین'); await save();
  await page.locator('.activity', { hasText: 'کار آفلاین' }).first().waitFor();
  await page.reload(); await page.locator('.activity', { hasText: 'کار آفلاین' }).first().waitFor();
  assert.ok(await page.evaluate(() => document.fonts.check('16px Vazirmatn')));
});
let backupPath;
await step('خروجی پشتیبان و بازیابی (آفلاین)', async () => {
  await go(page, '#/settings');
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('.btn', { hasText: 'دریافت فایل پشتیبان' }).click()]);
  backupPath = `${SHOTS}/backup.json`; await d.saveAs(backupPath);
  const doc = JSON.parse(await readFile(backupPath, 'utf8'));
  assert.equal(doc.data.contacts.length, 1);
  await page.locator('[data-testid=import-file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{bad') });
  await page.locator('.toast.error').waitFor();
  await page.locator('[data-testid=import-file]').setInputFiles(backupPath);
  await page.locator('.sheet .btn', { hasText: 'جایگزینی' }).click();
  await page.locator('.sheet .btn.danger', { hasText: 'جایگزین کن' }).click();
  await page.locator('.toast', { hasText: 'بازیابی شد' }).waitFor();
});
await step('بازیابی در دستگاه تازه و قفل برنامه', async () => {
  await context.setOffline(false);
  const s2 = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT } });
  await new Promise((r) => s2.stdout.once('data', r));
  try {
    const b = await open({ width: 375, height: 812 });
    await go(b.page, '#/settings');
    await b.page.locator('[data-testid=import-file]').setInputFiles(backupPath);
    await b.page.locator('.sheet .btn', { hasText: 'ادغام' }).click();
    await b.page.locator('.toast', { hasText: 'بازیابی شد' }).waitFor();
    await go(b.page, '#/contacts'); assert.match(await b.page.locator('main').innerText(), /علی رضایی/);
    await go(b.page, '#/settings');
    await b.page.locator('.btn', { hasText: 'فعال‌سازی قفل' }).click();
    await b.page.fill('[aria-label="رمز"]', '۱۲۳۴'); await b.page.fill('[aria-label="تکرار رمز"]', '1234');
    await b.page.locator('.sheet .btn.primary').click(); await b.page.locator('.sheet').waitFor({ state: 'detached' });
    await b.page.reload(); await b.page.locator('.lock').waitFor();
    await b.page.screenshot({ path: `${SHOTS}/lock.png` });
    await b.page.fill('.lock input', '0000'); await b.page.locator('.lock button').click();
    await b.page.locator('.lock .error', { hasText: 'نادرست' }).waitFor();
    await b.page.fill('.lock input', '1234'); await b.page.locator('.lock button').click();
    await b.page.locator('.lock').waitFor({ state: 'detached' });
    await b.context.close();

    // اندازه‌ها: همهٔ صفحه‌ها بدون سرریز افقی
    for (const [w, ht, mobile] of [[375, 812, true], [390, 844, true], [412, 915, true], [1366, 768, false], [812, 375, true], [320, 568, true]]) {
      await step(`چیدمان ${w}×${ht}`, async () => {
        const c = await open({ width: w, height: ht }, mobile);
        await go(c.page, '#/settings');
        await c.page.locator('[data-testid=import-file]').setInputFiles(backupPath);
        await c.page.locator('.sheet .btn', { hasText: 'ادغام' }).click();
        await c.page.locator('.toast', { hasText: 'بازیابی شد' }).waitFor();
        await c.page.evaluate(() => document.querySelector('#toasts').replaceChildren());
        const id = JSON.parse(await readFile(backupPath, 'utf8')).data.activities.find((a) => !a.deletedAt).id;
        for (const r of ['home', 'activities', 'activity/new', `activity/${id}`, 'contacts', 'contact/new', 'properties', 'property/new', 'reports', 'settings']) {
          await go(c.page, `#/${r}`);
          assert.deepEqual(await overflow(c.page), [], r);
          if (w === 375 || w === 1366) await c.page.screenshot({ path: `${SHOTS}/${w}-${r.split('/')[0]}${r.includes('/new') ? '-new' : r.includes('/') ? '-detail' : ''}.png` });
        }
        // نوار ذخیره و سربرگ باید هنگام اسکرول ثابت بمانند
        if (ht > 500) {
          await go(c.page, '#/property/new');
          const stuck = () => c.page.evaluate(() => { const b = document.querySelector('.form-actions [type=submit]').getBoundingClientRect(); return [b.bottom <= innerHeight && b.top > 0, Math.round(document.querySelector('.app-header').getBoundingClientRect().top)]; });
          assert.deepEqual(await stuck(), [true, 0]);
          await c.page.evaluate(() => window.scrollTo(0, 300));
          assert.deepEqual(await stuck(), [true, 0]);
        }
        // آخرین دکمه نباید زیر نوار پایین بماند
        await go(c.page, '#/home'); await c.page.evaluate(() => window.scrollTo(0, 1e6));
        const [mb, nb] = await c.page.evaluate(() => [document.querySelector('main').lastElementChild.getBoundingClientRect().bottom, document.querySelector('.tabbar').getBoundingClientRect().top]);
        assert.ok(mb <= nb, 'محتوا زیر نوار پایین است');
        await go(c.page, '#/activity/new'); await c.page.locator('[data-pick=date]').click(); assert.deepEqual(await overflow(c.page), [], 'datepicker');
        await c.page.keyboard.press('Escape'); await c.page.locator('[data-pick=reminder]').click(); await c.page.waitForTimeout(250); assert.deepEqual(await overflow(c.page), [], 'reminder');
        await c.context.close();
      });
    }
  } finally { s2.kill(); }
});
await step('بدون خطای جاوااسکریپت یا فایل گم‌شده', async () => assert.deepEqual(errors, []));
await browser.close(); server.kill();
console.log(`\n${passed} passed${process.exitCode ? ' (with failures)' : ''}`);
