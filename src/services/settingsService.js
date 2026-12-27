const DEFAULTS = {
  id: 'main', userName: 'محمود', userMobile: '', userEmail: '', defaultReminder: 30,
  defaultChannels: { inApp: true, system: false, sms: false, email: false },
  apiBaseUrl: '', titles: [], lock: null, lastBackupAt: null,
};
// توکن و قفل در پشتیبان قرار نمی‌گیرند.
export function createSettingsService({ db }) {
  const get = async () => ({ ...DEFAULTS, ...(await db.get('settings', 'main')) });
  return {
    get,
    async save(patch) {
      const next = { ...(await get()), ...patch, id: 'main', updatedAt: new Date().toISOString() };
      await db.batch([{ store: 'settings', put: next }]);
      return next;
    },
  };
}
