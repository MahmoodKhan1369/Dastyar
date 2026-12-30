// صف یادآوری‌های سروری (پیامک/ایمیل). تا وقتی سرور تنظیم نشده، موارد فقط «در انتظار» می‌مانند.
import { SERVER_CHANNELS } from '../domain/constants.js';
import { isOpen } from '../domain/reports.js';
import { reminderDetails } from '../domain/reminderDetails.js';

const MAX_ATTEMPTS = 8;

export function createSyncService({ db, settings, api, now = () => Date.now() }) {
  let running = null;
  let chain = Promise.resolve();

  function desired(a) {
    const channels = SERVER_CHANNELS.filter((c) => a.channels?.[c]);
    if (a.deletedAt || !isOpen(a) || a.reminderMinutes === null || !channels.length) return null;
    const fireAt = Date.parse(a.startAt) - a.reminderMinutes * 60000;
    if (fireAt <= now()) return null;
    return { activityId: a.id, fireAt: new Date(fireAt).toISOString(), startAt: a.startAt, title: a.title, channels };
  }

  // جزئیات فقط برای ایمیل لازم است؛ برای پیامک اطلاعات شخصی به سرور نمی‌رود.
  async function withDetails(a, payload) {
    if (!payload?.channels.includes('email')) return payload;
    const contact = a.contactId ? await db.get('contacts', a.contactId) : null;
    const property = a.propertyId ? await db.get('properties', a.propertyId) : null;
    return { ...payload, details: reminderDetails(a, contact, property) };
  }

  async function doEnqueue(list, refreshOnly) {
    const ops = [];
    for (const a of list) {
      const old = await db.get('outbox', a.id);
      const payload = await withDetails(a, desired(a));
      if (!payload) {
        if (refreshOnly) continue; // تازه‌سازی هرگز یادآوری‌ای را لغو نمی‌کند
        if (old && old.op !== 'cancel') ops.push({ store: 'outbox', put: { ...old, op: 'cancel', state: 'pending', attempts: 0, nextAt: 0 } });
        continue;
      }
      if (old && old.op === 'upsert' && JSON.stringify(old.payload) === JSON.stringify(payload)) continue;
      // کلید یکتایی: سرور درخواست تکراری با همین کلید را دوباره اجرا نمی‌کند.
      const key = `${a.id}@${payload.fireAt}@${payload.channels.join('+')}@${a.updatedAt}${old ? `@${now()}` : ''}`;
      ops.push({ store: 'outbox', put: { id: a.id, op: 'upsert', payload, key, state: 'pending', attempts: 0, nextAt: 0, error: null } });
    }
    await db.batch(ops);
  }

  async function doFlush() {
    const cfg = await settings.get();
    if (!cfg.apiBaseUrl || !api.hasToken()) return { configured: false };
    let sent = 0, failed = 0;
    for (const item of await db.getAll('outbox')) {
      if (item.state !== 'pending' || item.nextAt > now()) continue;
      try {
        if (item.op === 'cancel') {
          // 404 یعنی سرور اصلاً چنین یادآوری‌ای ندارد؛ لغو انجام‌شده حساب می‌شود.
          await api.cancelReminder(cfg.apiBaseUrl, item.id, `cancel:${item.key}`).catch((e) => { if (e.status !== 404) throw e; });
          await db.batch([{ store: 'outbox', delete: item.id }]);
        } else {
          const recipient = { mobile: cfg.userMobile, email: cfg.userEmail };
          const res = await api.putReminder(cfg.apiBaseUrl, item.id, { ...item.payload, recipient }, item.key);
          // «queued» یعنی سرور پذیرفته است؛ نه این‌که پیام تحویل شده.
          await db.batch([{ store: 'outbox', put: { ...item, state: res?.status ?? 'queued', error: null } }]);
        }
        sent++;
      } catch (e) {
        const attempts = item.attempts + 1;
        const permanent = (e.status >= 400 && e.status < 500 && ![408, 429].includes(e.status)) || attempts >= MAX_ATTEMPTS;
        await db.batch([{ store: 'outbox', put: { ...item, attempts, state: permanent ? 'failed' : 'pending', nextAt: now() + Math.min(3600000, 30000 * 2 ** attempts), error: String(e.message).slice(0, 200) } }]);
        failed++;
      }
    }
    return { configured: true, sent, failed };
  }

  return {
    enqueue(list) { chain = chain.then(() => doEnqueue(list, false)).catch((e) => console.warn(e)); return chain; },
    /** جزئیات یادآوری‌های آینده را تازه می‌کند (پس از ویرایش مخاطب یا ملک، یا ارتقای برنامه). */
    refresh(list) { chain = chain.then(() => doEnqueue(list, true)).catch((e) => console.warn(e)); return chain; },
    flush() { running ??= doFlush().finally(() => { running = null; }); return running; },
    /** پس از اصلاح تنظیمات سرور، موارد ناموفق و یادآوری‌های آینده دوباره فرستاده می‌شوند (سرور ارسال‌شده‌ها را تکرار نمی‌کند). */
    async retryFailed() {
      const failed = (await db.getAll('outbox')).filter((o) => o.state === 'failed' || (o.op === 'upsert' && Date.parse(o.payload.fireAt) > now()));
      await db.batch(failed.map((o) => ({ store: 'outbox', put: { ...o, state: 'pending', attempts: 0, nextAt: 0 } })));
    },
    status: (id) => db.get('outbox', id),
    async pendingCount() { return (await db.getAll('outbox')).filter((o) => o.state === 'pending').length; },
  };
}
