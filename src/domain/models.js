import * as C from './constants.js';
import { DEAL_TYPES, PROPERTY_SCHEMA, FIELDS, fieldsFor, amenitiesFor } from './propertySchema.js';
import { normalizePhone, isMobile, isLandline, parseAmount, toFa, toEn } from '../lib/format.js';
import { config } from '../config/config.js';

export class ValidationError extends Error {
  constructor(errors) { super(Object.values(errors)[0]); this.name = 'ValidationError'; this.errors = errors; }
}
export const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const pick = (v, dict, fallback) => (Object.hasOwn(dict, v) ? v : fallback);
const validISO = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const check = (errors) => { if (Object.keys(errors).length) throw new ValidationError(errors); };

export function reminderOffset(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return null;
  return Math.min(config.reminder.max, Math.max(config.reminder.min, n));
}

export function makeActivity(input) {
  const a = {
    id: input.id || newId(),
    type: C.ACTIVITY_TYPES.some((t) => t.id === input.type) ? input.type : 'other',
    title: str(input.title),
    contactId: input.contactId || null,
    contactName: str(input.contactName),
    propertyId: input.propertyId || null,
    deal: pick(input.deal, C.ACTIVITY_DEALS, ''),
    subject: str(input.subject),
    startAt: input.startAt,
    priority: pick(input.priority, C.PRIORITIES, 'normal'),
    status: pick(input.status, C.STATUSES, 'planned'),
    reminderMinutes: reminderOffset(input.reminderMinutes),
    channels: Object.fromEntries(Object.keys(C.CHANNELS).map((k) => [k, Boolean(input.channels?.[k])])),
    notes: str(input.notes, 4000),
    amount: parseAmount(input.amount ?? ''),
    seriesId: input.seriesId || null,
    occurrence: Number.isInteger(input.occurrence) ? input.occurrence : null,
    completedAt: input.completedAt || null,
    remindedFor: input.remindedFor || null,
    history: Array.isArray(input.history) ? input.history.slice(-100) : [],
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
    deletedAt: input.deletedAt || null,
  };
  const errors = {};
  if (!a.title) errors.title = 'عنوان کار را بنویسید.';
  if (!validISO(a.startAt)) errors.startAt = 'تاریخ و ساعت را انتخاب کنید.';
  check(errors);
  return a;
}

export function makeContact(input) {
  const c = {
    id: input.id || newId(),
    firstName: str(input.firstName, 80),
    lastName: str(input.lastName, 80),
    mobile: normalizePhone(input.mobile),
    phone: normalizePhone(input.phone),
    type: pick(input.type, C.CONTACT_TYPES, 'other'),
    notes: str(input.notes, 4000),
    createdAt: input.createdAt, updatedAt: input.updatedAt, deletedAt: input.deletedAt || null,
  };
  const errors = {};
  if (!c.firstName && !c.lastName) errors.firstName = 'نام یا نام خانوادگی را وارد کنید.';
  if (c.mobile && !isMobile(c.mobile)) errors.mobile = 'شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.';
  if (c.phone && !isLandline(c.phone) && !isMobile(c.phone)) errors.phone = 'شماره تلفن معتبر نیست.';
  check(errors);
  return c;
}
export const contactName = (c) => [c?.firstName, c?.lastName].filter(Boolean).join(' ');

export function makeProperty(input) {
  const type = pick(input.type, C.PROPERTY_TYPES, 'apartment');
  // رکوردهای قدیمی نوع معامله ندارند: اگر رهن یا اجاره دارند اجاره‌اند.
  const dealType = pick(input.dealType, DEAL_TYPES, parseAmount(input.deposit ?? '') || parseAmount(input.rent ?? '') ? 'rent' : 'sale');
  const usages = PROPERTY_SCHEMA[type].usages;
  const p = {
    id: input.id || newId(),
    code: toEn(str(input.code, 40)),
    title: str(input.title, 120),
    type, dealType,
    usage: usages.includes(input.usage) ? input.usage : usages[0],
    province: str(input.province, 60),
    city: str(input.city, 60),
    district: str(input.district, 60),
    address: str(input.address, 500),
    status: pick(input.status, C.PROPERTY_STATUSES, 'active'),
    ownerId: input.ownerId || null,
    notes: str(input.notes, 4000),
    createdAt: input.createdAt, updatedAt: input.updatedAt, deletedAt: input.deletedAt || null,
  };
  // فقط فیلدهای مربوط به این نوع ملک و معامله نگه داشته می‌شوند
  for (const key of fieldsFor(type, dealType)) {
    const f = FIELDS[key];
    if (f.kind === 'number' || f.kind === 'money') p[key] = parseAmount(input[key] ?? '');
    else if (f.kind === 'choice') p[key] = f.options.includes(input[key]) ? input[key] : '';
    else p[key] = str(input[key]);
  }
  const allowed = amenitiesFor(type, dealType);
  p.amenities = Array.isArray(input.amenities) ? allowed.filter((a) => input.amenities.includes(a)) : [];
  return p;
}
// کد داخل «جداکنندهٔ جهت» قرار می‌گیرد تا در متن فارسی وارونه (۰۴-۲۶) دیده نشود.
export const codeLabel = (code) => (code ? `کد \u2066${toFa(code)}\u2069` : '');
export const propertyKind = (p) => `${DEAL_TYPES[p.dealType] ?? ''} ${C.PROPERTY_TYPES[p.type]}`.trim();
export const propertyTitle = (p) =>
  [codeLabel(p.code), p.title || propertyKind(p), p.district || p.city].filter(Boolean).join(' · ');

export const FILE_CODE = Object.freeze({ prefix: '26-', first: 4 });
/** کد بعدی: یکی بیشتر از بزرگ‌ترین کدی که تا امروز استفاده شده. */
export function nextFileCode(codes) {
  const used = codes.map((c) => new RegExp(`^${FILE_CODE.prefix}(\\d+)$`).exec(c ?? '')?.[1]).filter(Boolean).map(Number);
  const n = Math.max(FILE_CODE.first - 1, ...used) + 1;
  return FILE_CODE.prefix + String(n).padStart(2, '0');
}
