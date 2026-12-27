import { makeContact, makeProperty, ValidationError, contactName } from '../domain/models.js';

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

export function createPropertyService({ properties }) {
  return {
    list: async () => (await properties.all()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    get: (id) => properties.get(id),
    async save(input) {
      const old = input.id ? await properties.get(input.id) : null;
      const p = makeProperty({ ...old, ...input });
      if (p.code && (await properties.all()).some((x) => x.id !== p.id && x.code === p.code)) {
        throw new ValidationError({ code: 'این کد فایل قبلاً ثبت شده است.' });
      }
      return properties.save(p);
    },
    remove: (id) => properties.remove(id),
  };
}
