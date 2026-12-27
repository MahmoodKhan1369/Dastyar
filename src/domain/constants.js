import { PROPERTY_SCHEMA } from './propertySchema.js';
const type = (id, label, contact, subject, suggestions) => ({ id, label, contact, subject, suggestions });

export const ACTIVITY_TYPES = [
  type('call', 'تماس', 'تماس با', 'در خصوص', ['تماس با مالک برای دریافت فایل', 'تماس با خریدار برای اعلام فایل جدید']),
  type('followup', 'پیگیری', 'پیگیری برای', 'بابت', ['پیگیری خریدار متقاضی آپارتمان', 'پیگیری پاسخ مالک به پیشنهاد قیمت']),
  type('visit', 'بازدید', 'همراه با / بازدید با', 'ملک مورد بازدید', ['بازدید ملک در پردیسان', 'بازدید فایل جدید']),
  type('meeting', 'جلسه', 'جلسه با', 'موضوع جلسه', ['جلسه مذاکره با فروشنده', 'جلسه هماهنگی با همکاران']),
  type('appointment', 'قرار ملاقات', 'ملاقات با', 'در خصوص', ['قرار ملاقات با متقاضی', 'قرار ملاقات با سازنده']),
  type('negotiation', 'مذاکره', 'مذاکره با', 'در خصوص', ['مذاکره قیمت با مالک', 'مذاکره شرایط پرداخت']),
  type('contract_draft', 'تنظیم قرارداد', 'قرارداد با', 'ملک موضوع قرارداد', ['تنظیم قرارداد اجاره', 'تنظیم مبایعه‌نامه']),
  type('contract_sign', 'امضای قرارداد', 'امضای قرارداد با', 'ملک موضوع قرارداد', ['امضای قرارداد فروش', 'امضای قرارداد رهن و اجاره']),
  type('admin', 'امور اداری', 'مربوط به', 'در خصوص', ['مراجعه به دفتر اسناد رسمی', 'استعلام سند', 'پیگیری کد رهگیری']),
  type('payment', 'دریافت / پرداخت', 'طرف حساب', 'بابت', ['دریافت حق کمیسیون', 'پرداخت اجاره دفتر']),
  type('other', 'سایر', 'مرتبط با', 'در خصوص / بابت', []),
];
export const typeOf = (id) => ACTIVITY_TYPES.find((t) => t.id === id) ?? ACTIVITY_TYPES.at(-1);

const map = (o) => Object.freeze(o);
export const STATUSES = map({ planned: 'برنامه‌ریزی‌شده', in_progress: 'در حال انجام', done: 'انجام‌شده', postponed: 'به تعویق افتاده', cancelled: 'لغوشده' });
export const OPEN_STATUSES = ['planned', 'in_progress', 'postponed'];
export const PRIORITIES = map({ low: 'کم', normal: 'معمولی', high: 'زیاد', urgent: 'فوری' });
export const CHANNELS = map({ inApp: 'اعلان داخل برنامه', system: 'اعلان سیستم', sms: 'پیامک', email: 'ایمیل' });
export const SERVER_CHANNELS = ['sms', 'email'];
export const RECURRENCES = map({ none: 'بدون تکرار', daily: 'روزانه', weekly: 'هفتگی', monthly: 'ماهانه', quarterly: 'فصلی', yearly: 'سالانه' });
export const CONTACT_TYPES = map({ owner: 'مالک', buyer: 'خریدار', tenant: 'مستأجر', seller: 'فروشنده', landlord: 'موجر', colleague: 'همکار', builder: 'سازنده', other: 'سایر' });
export const PROPERTY_TYPES = map(Object.fromEntries(Object.entries(PROPERTY_SCHEMA).map(([k, v]) => [k, v.label])));
export const ACTIVITY_DEALS = map({ buy: 'خرید', sell: 'فروش', rent: 'رهن و اجاره', presale: 'پیش‌فروش' });
export const PROPERTY_USAGES = map({ residential: 'مسکونی', commercial: 'تجاری', administrative: 'اداری', industrial: 'صنعتی', agricultural: 'کشاورزی', other: 'سایر' });
export const PROPERTY_STATUSES = map({ active: 'فعال', sold: 'فروخته‌شده', rented: 'اجاره‌رفته', inactive: 'غیرفعال', archived: 'بایگانی‌شده' });
export const PROVINCES = 'آذربایجان شرقی,آذربایجان غربی,اردبیل,اصفهان,البرز,ایلام,بوشهر,تهران,چهارمحال و بختیاری,خراسان جنوبی,خراسان رضوی,خراسان شمالی,خوزستان,زنجان,سمنان,سیستان و بلوچستان,فارس,قزوین,قم,کردستان,کرمان,کرمانشاه,کهگیلویه و بویراحمد,گلستان,گیلان,لرستان,مازندران,مرکزی,هرمزگان,همدان,یزد'.split(',');
