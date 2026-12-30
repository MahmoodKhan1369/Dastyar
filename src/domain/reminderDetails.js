// اطلاعات تکمیلی ایمیل یادآوری: فقط آنچه در همین کار و مخاطب و ملکِ متصل به آن ثبت شده است.
// یادداشت‌های خود مخاطب و ملک، و مشخصات مالک ملک عمداً فرستاده نمی‌شوند.
import { typeOf, ACTIVITY_DEALS, CONTACT_TYPES, PRIORITIES } from './constants.js';
import { contactName, propertyKind } from './models.js';

const MONEY = [['price', 'قیمت کل'], ['prepayment', 'پیش‌پرداخت'], ['deposit', 'مبلغ رهن'], ['rent', 'اجاره ماهانه']];
/** حذف مقدارهای خالی */
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)));
const live = (r) => (r && !r.deletedAt ? r : null);

export function reminderDetails(activity, contact, property) {
  const c = live(contact), p = live(property), t = typeOf(activity.type);
  return compact({
    type: activity.type,
    typeLabel: t.label,
    contactName: (c && contactName(c)) || activity.contactName,
    contactRole: c && c.type !== 'other' ? CONTACT_TYPES[c.type] : '',
    phones: c ? [...new Set([c.mobile, c.phone].filter(Boolean))] : [],
    deal: ACTIVITY_DEALS[activity.deal],
    priority: activity.priority === 'normal' ? '' : PRIORITIES[activity.priority],
    // وقتی ملک متصل است، متن «موضوع» همان عنوان ملک است و تکرار نمی‌شود.
    subjectLabel: !p && activity.subject ? t.subject : '',
    subject: p ? '' : activity.subject,
    amount: activity.amount,
    notes: activity.notes,
    property: p && compact({
      code: p.code, title: p.title, kind: propertyKind(p),
      location: [p.city, p.district].filter(Boolean).join('، '),
      district: p.district || p.city,
      address: p.address, area: p.area, landArea: p.landArea, rooms: p.rooms,
      prices: MONEY.filter(([k]) => Number.isFinite(p[k])).map(([k, label]) => [label, p[k]]),
    }),
  });
}
