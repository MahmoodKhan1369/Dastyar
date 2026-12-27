// فیلدهای هر نوع ملک و هر نوع معامله، طبق عرف بازار. افزودن فیلد یا نوع تازه فقط همین فایل است.
export const DEAL_TYPES = Object.freeze({ sale: 'فروش', rent: 'رهن و اجاره', presale: 'پیش‌فروش' });

const num = (label, unit) => ({ kind: 'number', label: unit ? `${label} (${unit})` : label });
const money = (label) => ({ kind: 'money', label: `${label} (تومان)` });
const text = (label) => ({ kind: 'text', label });
const choice = (label, list) => ({ kind: 'choice', label, options: list });

export const FIELDS = {
  area: num('متراژ بنا', 'متر'),
  landArea: num('متراژ زمین', 'متر'),
  rooms: num('تعداد خواب'),
  floor: num('طبقه'),
  totalFloors: num('تعداد طبقات'),
  unitsPerFloor: num('تعداد واحد در طبقه'),
  buildYear: num('سال ساخت', 'شمسی'),
  frontage: num('بَر', 'متر'),
  passageWidth: num('عرض گذر', 'متر'),
  height: num('ارتفاع سقف', 'متر'),
  density: text('تراکم / مجوز ساخت'),
  trees: text('نوع درختان و محصول'),
  water: text('حق‌آبه / منبع آب'),
  direction: choice('جهت ساختمان', ['شمالی', 'جنوبی', 'شرقی', 'غربی', 'دو نبش']),
  deed: choice('نوع سند', ['شش‌دانگ', 'تک‌برگ', 'منگوله‌دار', 'قولنامه‌ای', 'وکالتی', 'اوقافی', 'تعاونی', 'در دست اقدام']),
  ownership: choice('نوع مالکیت', ['ملکیت', 'سرقفلی']),
  price: money('قیمت کل'),
  deposit: money('مبلغ رهن'),
  rent: money('اجاره ماهانه'),
  prepayment: money('پیش‌پرداخت'),
  delivery: text('زمان تحویل'),
  progress: text('پیشرفت ساخت'),
  tenantTerms: text('شرایط مستأجر'),
  availableFrom: text('زمان تخلیه'),
};

const R = 'residential', C = 'commercial', A = 'administrative', I = 'industrial', G = 'agricultural', O = 'other';
const UTIL = ['آب', 'برق', 'گاز'];
const type = (label, usages, fields, amenities) => ({ label, usages, fields, amenities });

export const PROPERTY_SCHEMA = {
  apartment: type('آپارتمان', [R, A], ['area', 'rooms', 'floor', 'totalFloors', 'unitsPerFloor', 'buildYear', 'direction'],
    ['آسانسور', 'پارکینگ', 'انباری', 'بالکن', 'کولر', 'پکیج', 'کابینت', 'کمد دیواری', 'بازسازی‌شده']),
  house: type('خانه', [R, C], ['landArea', 'area', 'rooms', 'totalFloors', 'buildYear', 'frontage', 'passageWidth'],
    ['پارکینگ', 'حیاط', 'زیرزمین', 'انباری', 'کلنگی', 'بازسازی‌شده', ...UTIL]),
  villa: type('ویلا', [R], ['landArea', 'area', 'rooms', 'totalFloors', 'buildYear'],
    ['استخر', 'محوطه‌سازی', 'پارکینگ', 'شهرکی', 'نگهبانی', 'مبله', 'شومینه', ...UTIL]),
  land: type('زمین', [R, C, A, I, O], ['landArea', 'frontage', 'passageWidth', 'density'],
    ['دیوارکشی', 'پروانهٔ ساخت', 'داخل بافت', ...UTIL]),
  garden: type('باغ / باغچه', [G, R], ['landArea', 'area', 'trees', 'water'],
    ['دیوارکشی', 'اتاقک یا ویلا', 'چاه آب', 'استخر ذخیرهٔ آب', 'جادهٔ دسترسی', ...UTIL]),
  farm: type('زمین کشاورزی', [G], ['landArea', 'trees', 'water'],
    ['چاه آب', 'برق کشاورزی', 'جادهٔ دسترسی', 'حصارکشی']),
  shop: type('مغازه', [C], ['area', 'frontage', 'height', 'floor', 'buildYear'],
    ['بالکن', 'انباری', 'سرویس بهداشتی', 'پارکینگ', 'کرکرهٔ برقی', ...UTIL]),
  office: type('دفتر کار', [A, C], ['area', 'rooms', 'floor', 'totalFloors', 'buildYear'],
    ['آسانسور', 'پارکینگ', 'انباری', 'آبدارخانه', 'سرویس بهداشتی', 'مبله']),
  industrial: type('سوله / کارگاه / انبار', [I, C], ['landArea', 'area', 'height'],
    ['برق سه‌فاز', 'جرثقیل سقفی', 'محوطه', 'دفتر اداری', 'نگهبانی', 'آب', 'گاز']),
  other: type('سایر', [R, C, A, I, G, O], ['area', 'landArea'], ['پارکینگ', ...UTIL]),
};

// اصطلاحات «سند» برای اجاره بی‌معنی است؛ مغازه نوع مالکیت دارد.
export function fieldsFor(typeId, deal) {
  const t = PROPERTY_SCHEMA[typeId] ?? PROPERTY_SCHEMA.other;
  const forRent = deal === 'rent';
  const dealFields = {
    sale: ['price', 'deed'],
    presale: ['price', 'prepayment', 'delivery', 'progress', 'deed'],
    rent: ['deposit', 'rent', 'availableFrom', 'tenantTerms'],
  }[deal] ?? [];
  return [...t.fields, ...(typeId === 'shop' && !forRent ? ['ownership'] : []), ...dealFields];
}
export const amenitiesFor = (typeId, deal) => [
  ...(PROPERTY_SCHEMA[typeId] ?? PROPERTY_SCHEMA.other).amenities,
  ...(deal === 'rent' ? ['قابل تبدیل رهن و اجاره'] : ['قابل معاوضه']),
];
export const ownerLabel = (deal) => (deal === 'rent' ? 'موجر / مالک' : deal === 'presale' ? 'سازنده / فروشنده' : 'مالک / فروشنده');
export const ownerContactTypes = (deal) => (deal === 'rent' ? ['landlord', 'owner'] : deal === 'presale' ? ['builder', 'seller', 'owner'] : ['owner', 'seller']);
