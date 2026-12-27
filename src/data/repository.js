// لایهٔ مخزن: مُهر زمان و حذف نرم (برای همگام‌سازی آینده).
export function createRepository(db, store, clock = () => new Date().toISOString()) {
  const stamp = (r) => { const t = clock(); return { ...r, createdAt: r.createdAt || t, updatedAt: t }; };
  const repo = {
    store,
    async get(id) { const r = await db.get(store, id); return r && !r.deletedAt ? r : null; },
    async all() { return (await db.getAll(store)).filter((r) => !r.deletedAt); },
    raw: (id) => db.get(store, id),
    putOp: (r) => ({ store, put: stamp(r) }),
    removeOp: (r) => ({ store, put: stamp({ ...r, deletedAt: clock() }) }),
    async save(r) { const op = repo.putOp(r); await db.batch([op]); return op.put; },
    async remove(id) { const r = await repo.get(id); if (r) await db.batch([repo.removeOp(r)]); return r; },
  };
  return repo;
}
