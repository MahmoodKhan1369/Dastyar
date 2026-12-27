// تنها محل تنظیمات برنامه. هیچ کلید محرمانه‌ای اینجا قرار نگیرد.
export const config = Object.freeze({
  appName: 'دستیار املاک محمود',
  version: '2.1.0',
  timeZone: 'Asia/Tehran',
  dbName: 'mahmoud-estate',
  currency: { code: 'IRT', label: 'تومان' },
  reminder: { min: 1, max: 480, presets: [1, 5, 10, 15, 30, 60, 120, 240, 480], default: 30 },
  recurrence: { horizonDays: 120, minUpcoming: 3 },
});
