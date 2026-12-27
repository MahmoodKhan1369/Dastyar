import { makeActivity, newId, ValidationError } from '../domain/models.js';
import { dueOccurrences, MAX_COUNT } from '../domain/recurrence.js';
import { isOpen } from '../domain/reports.js';
import { RECURRENCES } from '../domain/constants.js';
import { toParts, today } from '../lib/calendar.js';
import { toFa } from '../lib/format.js';
import { config } from '../config/config.js';

const SHARED = ['type', 'title', 'contactId', 'contactName', 'propertyId', 'deal', 'subject', 'priority', 'reminderMinutes', 'channels', 'notes', 'amount'];
const shared = (a) => Object.fromEntries(SHARED.map((k) => [k, a[k]]));

export function createActivityService({ db, activities, series, now = () => Date.now(), onChange = async () => {} }) {
  const iso = () => new Date(now()).toISOString();

  async function commit(ops) {
    await db.batch(ops);
    await onChange(ops.filter((o) => o.store === 'activities').map((o) => o.put));
  }

  function toCount(value, rule) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > MAX_COUNT[rule]) {
      throw new ValidationError({ count: `عددی بین ۱ تا ${toFa(MAX_COUNT[rule])} وارد کنید.` });
    }
    return n;
  }

  function newSeries(activity, rule, count) {
    const p = toParts(activity.startAt);
    return {
      id: newId(), rule, anchor: { jy: p.jy, jm: p.jm, jd: p.jd }, hour: p.hour, minute: p.minute,
      until: count === undefined ? null : toCount(count, rule) - 1, skip: [], stopped: false, template: shared(activity),
    };
  }

  /** شناسهٔ قطعی seriesId:n مانع ساخت تکراری می‌شود (حتی پس از حذف). */
  async function occurrencesOps(s, pending = new Set()) {
    if (s.stopped) return [];
    const ops = [];
    for (const o of dueOccurrences(s, today(now()), config.recurrence)) {
      // حذفِ کاربر در skip ثبت است؛ نوبتی که با کم‌کردن تعداد حذف شده دوباره ساخته می‌شود.
      const existing = pending.has(o.id) || (await activities.raw(o.id));
      if (existing && !existing.deletedAt) continue;
      ops.push(activities.putOp(makeActivity({ ...s.template, id: o.id, seriesId: s.id, occurrence: o.n, startAt: o.startAt, status: 'planned' })));
    }
    return ops;
  }

  let generating = null;
  const api = {
    list: () => activities.all(),
    get: (id) => activities.get(id),
    getSeries: (id) => series.get(id),

    /** ساخت نوبت‌های آینده؛ فراخوانی هم‌زمان، یک اجرا می‌شود. */
    generate() {
      generating ??= (async () => {
        const ops = [];
        for (const s of await series.all()) ops.push(...(await occurrencesOps(s)));
        if (ops.length) await commit(ops);
        return ops.length;
      })().finally(() => { generating = null; });
      return generating;
    },

    async create(input, rule = 'none', count) {
      const a = makeActivity({ ...input, id: newId() });
      if (rule === 'none' || !RECURRENCES[rule]) { await commit([activities.putOp(a)]); return a; }
      const s = newSeries(a, rule, count);
      const first = { ...a, id: `${s.id}:0`, seriesId: s.id, occurrence: 0 };
      await commit([series.putOp(s), activities.putOp(first), ...(await occurrencesOps(s, new Set([first.id])))]);
      return first;
    },

    /** scope: 'one' یا 'series' (همهٔ نوبت‌های انجام‌نشده) */
    async update(id, input, { scope = 'one', rule, count } = {}) {
      const old = await activities.get(id);
      if (!old) throw new ValidationError({ title: 'این کار پیدا نشد.' });
      const next = makeActivity({ ...old, ...input, id });
      trackStatus(old, next);

      if (!old.seriesId) {
        if (rule && rule !== 'none') {
          // تبدیل کار تکی به تکرارشونده
          const s = newSeries(next, rule, count);
          s.skip = [0];
          const head = { ...next, seriesId: s.id, occurrence: 0 };
          const more = await occurrencesOps(s);
          await commit([series.putOp(s), activities.putOp(head), ...more]);
          return head;
        }
        await commit([activities.putOp(next)]);
        return next;
      }

      if (scope !== 'series') { await commit([activities.putOp(next)]); return next; }

      const s = await series.get(old.seriesId);
      const siblings = (await activities.all()).filter((a) => a.seriesId === s.id);
      const scheduleChanged = next.startAt !== old.startAt || (rule && rule !== s.rule);

      if (!scheduleChanged) {
        // count = تعداد نوبت‌ها از همین نوبت به بعد
        const until = count === undefined ? s.until : old.occurrence + toCount(count, s.rule) - 1;
        const updated = { ...s, until, template: shared(next) };
        const ops = [series.putOp(updated), activities.putOp(next)];
        for (const a of siblings) {
          if (a.id === id || !isOpen(a)) continue;
          if (until !== null && a.occurrence > until) ops.push(activities.removeOp(a));
          else ops.push(activities.putOp({ ...a, ...shared(next) }));
        }
        if (until !== s.until) ops.push(...(await occurrencesOps(updated)));
        await commit(ops);
        return next;
      }

      // تغییر زمان‌بندی: سری قبلی پیش از این نوبت بسته و سری تازه ساخته می‌شود.
      const ops = [series.putOp({ ...s, until: old.occurrence - 1 })];
      for (const a of siblings) if (a.id !== id && a.occurrence > old.occurrence && isOpen(a)) ops.push(activities.removeOp(a));
      if (rule === 'none') {
        const single = { ...next, seriesId: null, occurrence: null };
        ops.push(activities.putOp(single));
        await commit(ops);
        return single;
      }
      const remaining = s.until === null ? undefined : Math.max(1, s.until - old.occurrence + 1);
      const ns = newSeries(next, rule || s.rule, count ?? remaining);
      ns.skip = [0];
      const head = { ...next, seriesId: ns.id, occurrence: 0 };
      ops.push(series.putOp(ns), activities.putOp(head), ...(await occurrencesOps(ns)));
      await commit(ops);
      return head;
    },

    async setStatus(id, status) {
      const old = await activities.get(id);
      const next = makeActivity({ ...old, status });
      trackStatus(old, next);
      await commit([activities.putOp(next)]);
      return next;
    },

    async postpone(id, startAt) {
      const old = await activities.get(id);
      if (!(Date.parse(startAt) > now())) throw new ValidationError({ startAt: 'زمان جدید باید در آینده باشد.' });
      const next = makeActivity({ ...old, startAt, status: 'postponed', completedAt: null });
      next.history = [...old.history, { kind: 'postpone', at: iso(), from: old.startAt, to: next.startAt }];
      await commit([activities.putOp(next)]);
      return next;
    },

    async remove(id, { scope = 'one' } = {}) {
      const a = await activities.get(id);
      if (!a) return;
      const ops = [activities.removeOp(a)];
      const s = a.seriesId && (await series.get(a.seriesId));
      if (s && scope === 'series') {
        ops.push(series.putOp({ ...s, stopped: true }));
        for (const b of await activities.all()) if (b.seriesId === s.id && b.id !== id && isOpen(b)) ops.push(activities.removeOp(b));
      } else if (s && a.occurrence !== null) {
        ops.push(series.putOp({ ...s, skip: [...new Set([...s.skip, a.occurrence])] }));
      }
      await commit(ops);
    },

    /** توقف تکرار: نوبت‌های آیندهٔ انجام‌نشده پس از این نوبت حذف می‌شوند. */
    async stopSeries(id) {
      const a = await activities.get(id);
      const s = await series.get(a.seriesId);
      const ops = [series.putOp({ ...s, stopped: true })];
      for (const b of await activities.all()) {
        if (b.seriesId === s.id && b.id !== id && b.occurrence > a.occurrence && isOpen(b)) ops.push(activities.removeOp(b));
      }
      await commit(ops);
    },

    markReminded: async (a) => db.batch([activities.putOp({ ...a, remindedFor: a.startAt })]),
  };

  function trackStatus(old, next) {
    if (old.status !== next.status) next.history = [...next.history, { kind: 'status', at: iso(), from: old.status, to: next.status }];
    if (old.startAt !== next.startAt) next.history = [...next.history, { kind: 'reschedule', at: iso(), from: old.startAt, to: next.startAt }];
    next.completedAt = next.status === 'done' ? old.completedAt || iso() : null;
  }
  return api;
}
