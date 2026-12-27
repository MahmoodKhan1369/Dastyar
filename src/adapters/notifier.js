import { formatTime, formatRelativeDay } from '../lib/calendar.js';

export const notifier = {
  state: () => ('Notification' in globalThis ? Notification.permission : 'unsupported'),
  request: async () => ('Notification' in globalThis ? Notification.requestPermission() : 'unsupported'),
  async system(a) {
    if (notifier.state() !== 'granted') return false;
    const options = { body: `${formatRelativeDay(a.startAt)}، ساعت ${formatTime(a.startAt)}`, tag: a.id, lang: 'fa', dir: 'rtl', icon: './assets/icons/icon-192.png' };
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) await reg.showNotification(a.title, options);
      else new Notification(a.title, options);
      return true;
    } catch { return false; }
  },
};
