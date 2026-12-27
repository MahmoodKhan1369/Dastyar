// همان رابط db.js در حافظه؛ برای آزمون‌ها.
import { STORES } from './db.js';
export function openMemoryDb() {
  const data = Object.fromEntries(STORES.map((s) => [s, new Map()]));
  const copy = (v) => (v === undefined ? v : structuredClone(v));
  return {
    get: async (s, id) => copy(data[s].get(id)),
    getAll: async (s) => [...data[s].values()].map(copy),
    async batch(ops) {
      for (const o of ops) {
        if (o.clear) data[o.store].clear();
        else if (o.put) data[o.store].set(o.put.id, copy(o.put));
        else data[o.store].delete(o.delete);
      }
    },
  };
}
