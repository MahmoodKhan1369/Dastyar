import { makeContact, makeProperty, nextFileCode, ValidationError, contactName } from '../domain/models.js';

export function createContactService({ contacts }) {
  return {
    list: async () => (await contacts.all()).sort((a, b) => contactName(a).localeCompare(contactName(b), 'fa')),
    get: (id) => contacts.get(id),
    async save(input) {
      const old = input.id ? await contacts.get(input.id) : null;
      const c = makeContact({ ...old, ...input });
      const dup = c.mobile && (await contacts.all()).find((x) => x.id !== c.id && x.mobile === c.mobile);
      if (dup) throw new ValidationError({ mobile: `این شماره قبلاً برای «${contactName(dup)}» ثبت شده است.` });
      return contacts.save(c);
    },
    remove: (id) => contacts.remove(id),
  };
}

export function createPropertyService({ properties, db }) {
  // فایل‌های حذف‌شده هم حساب می‌شوند تا کدشان دوباره استفاده نشود.
  const nextCode = async () => nextFileCode((await db.getAll('properties')).map((p) => p.code));
  let chain = Promise.resolve(); // دو ذخیرهٔ هم‌زمان نباید یک کد بگیرند
  const locked = (job) => {
    const run = chain.then(() => (globalThis.navigator?.locks ? navigator.locks.request('mea.property-code', job) : job()));
    chain = run.catch(() => {});
    return run;
  };
  return {
    list: async () => (await properties.all()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    get: (id) => properties.get(id),
    nextCode,
    save: (input) => locked(async () => {
      const old = input.id ? await properties.get(input.id) : null;
      // کد را برنامه می‌دهد و بعداً تغییر نمی‌کند.
      const p = makeProperty({ ...old, ...input, code: old?.code || (await nextCode()) });
      if (!p.title) throw new ValidationError({ title: 'عنوان فایل را بنویسید.' });
      return properties.save(p);
    }),
    remove: (id) => properties.remove(id),
  };
}
