// آداپتور IndexedDB. تنها فایلی که با IndexedDB کار می‌کند.
export const STORES = ['activities', 'series', 'contacts', 'properties', 'settings', 'outbox'];

// برای تغییر ساختار، تابع جدیدی به انتهای آرایه اضافه کنید (هرگز قبلی‌ها را تغییر ندهید).
const MIGRATIONS = [
  (db) => { for (const s of STORES) db.createObjectStore(s, { keyPath: 'id' }); },
];
export const SCHEMA_VERSION = MIGRATIONS.length;

const done = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export async function openIndexedDb(name) {
  const req = indexedDB.open(name, SCHEMA_VERSION);
  req.onupgradeneeded = (e) => { for (let v = e.oldVersion; v < MIGRATIONS.length; v++) MIGRATIONS[v](req.result, req.transaction); };
  const db = await done(req);
  db.onversionchange = () => db.close();

  return {
    get: (store, id) => done(db.transaction(store).objectStore(store).get(id)),
    getAll: (store) => done(db.transaction(store).objectStore(store).getAll()),
    /** ops: [{store, put}] | [{store, delete: id}] | [{store, clear: true}] — همه یا هیچ */
    batch(ops) {
      if (!ops.length) return Promise.resolve();
      return new Promise((res, rej) => {
        const tx = db.transaction([...new Set(ops.map((o) => o.store))], 'readwrite');
        tx.oncomplete = () => res();
        tx.onabort = tx.onerror = () => rej(tx.error ?? new Error('ذخیره‌سازی ناموفق بود'));
        try {
          for (const o of ops) {
            const s = tx.objectStore(o.store);
            if (o.clear) s.clear();
            else if (o.put) s.put(o.put);
            else s.delete(o.delete);
          }
        } catch (e) { tx.abort(); rej(e); }
      });
    },
  };
}
