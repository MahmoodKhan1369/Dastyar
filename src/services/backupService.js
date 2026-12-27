import { makeActivity, makeContact, makeProperty } from '../domain/models.js';
import { SCHEMA_VERSION } from '../data/db.js';
import { config } from '../config/config.js';
import { RECURRENCES } from '../domain/constants.js';

const APP = 'mahmoud-estate-assistant';
const DATA = ['activities', 'series', 'contacts', 'properties'];
const SETTING_KEYS = ['userName', 'userMobile', 'userEmail', 'defaultReminder', 'defaultChannels', 'titles'];
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTime = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const idOk = (v) => typeof v === 'string' && v.length > 0 && v.length < 120;

function cleanSeries(s) {
  const a = s.anchor;
  if (!isObj(a) || ![a.jy, a.jm, a.jd, s.hour, s.minute].every(Number.isInteger) || !RECURRENCES[s.rule] || s.rule === 'none' || !isObj(s.template)) {
    throw new Error('سری تکرار نامعتبر');
  }
  return { ...s, skip: Array.isArray(s.skip) ? s.skip.filter(Number.isInteger) : [], until: Number.isInteger(s.until) ? s.until : null, stopped: Boolean(s.stopped) };
}
// رکوردهای حذف‌شده فقط به‌عنوان «نشانهٔ حذف» نگه داشته می‌شوند.
const CLEANERS = { activities: makeActivity, contacts: makeContact, properties: makeProperty, series: cleanSeries };

export function parseBackup(text) {
  let doc;
  try { doc = JSON.parse(text); } catch { throw new Error('فایل انتخاب‌شده JSON معتبر نیست.'); }
  if (!isObj(doc) || doc.app !== APP || !isObj(doc.data)) throw new Error('این فایل، پشتیبان این برنامه نیست.');
  if (!Number.isInteger(doc.schemaVersion) || doc.schemaVersion > SCHEMA_VERSION) throw new Error('این پشتیبان با نسخهٔ جدیدتری ساخته شده است. ابتدا برنامه را به‌روزرسانی کنید.');
  const data = {};
  for (const store of DATA) {
    const rows = doc.data[store];
    if (!Array.isArray(rows)) throw new Error('ساختار فایل پشتیبان ناقص است.');
    data[store] = rows.map((r, i) => {
      try {
        if (!isObj(r) || !idOk(r.id) || !isTime(r.updatedAt) || !isTime(r.createdAt)) throw new Error('فیلد پایه');
        return r.deletedAt ? r : CLEANERS[store](r);
      } catch {
        throw new Error(`فایل آسیب دیده است (ردیف ${i + 1} از ${store}). هیچ داده‌ای تغییر نکرد.`);
      }
    });
  }
  const settings = isObj(doc.data.settings)
    ? Object.fromEntries(SETTING_KEYS.filter((k) => k in doc.data.settings).map((k) => [k, doc.data.settings[k]])) : {};
  const count = (s) => data[s].filter((r) => !r.deletedAt).length;
  return { data, settings, exportedAt: doc.exportedAt, counts: { activities: count('activities'), contacts: count('contacts'), properties: count('properties') } };
}

export function createBackupService({ db, settings }) {
  return {
    async exportText() {
      const data = {};
      for (const s of DATA) data[s] = await db.getAll(s);
      const all = await settings.get();
      data.settings = Object.fromEntries(SETTING_KEYS.map((k) => [k, all[k]]));
      return JSON.stringify({ app: APP, appVersion: config.version, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data }, null, 1);
    },
    parse: parseBackup,
    /** mode: 'merge' (رکورد تازه‌تر می‌ماند) یا 'replace'. در یک تراکنش. */
    async restore(backup, mode) {
      const ops = [];
      let applied = 0;
      for (const store of DATA) {
        if (mode === 'replace') ops.push({ store, clear: true });
        const current = new Map((mode === 'replace' ? [] : await db.getAll(store)).map((r) => [r.id, r]));
        for (const r of backup.data[store]) {
          const c = current.get(r.id);
          if (c && c.updatedAt >= r.updatedAt) continue;
          ops.push({ store, put: r });
          applied++;
        }
      }
      // صف ارسال باید با دادهٔ جدید از نو ساخته شود
      if (mode === 'replace') {
        for (const o of await db.getAll('outbox')) ops.push({ store: 'outbox', put: { ...o, op: 'cancel', state: 'pending' } });
      }
      await db.batch(ops);
      const titles = (Array.isArray(backup.settings.titles) ? backup.settings.titles : []).filter((t) => typeof t === 'string');
      if (mode === 'replace') await settings.save({ ...backup.settings, titles });
      else if (titles.length) await settings.save({ titles: [...new Set([...(await settings.get()).titles, ...titles])] });
      return applied;
    },
  };
}
