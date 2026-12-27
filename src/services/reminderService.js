// یادآوری محلی: فقط هنگامی که برنامه باز است (یا تازه باز می‌شود) کار می‌کند.
import { isOpen } from '../domain/reports.js';

const GRACE = 12 * 3600000; // یادآوری‌های ازدست‌رفتهٔ تازه هم نشان داده می‌شوند

export function dueReminders(list, now = Date.now()) {
  return list.filter((a) => {
    if (!isOpen(a) || a.reminderMinutes === null || a.remindedFor === a.startAt) return false;
    if (!a.channels.inApp && !a.channels.system) return false;
    const start = Date.parse(a.startAt);
    return now >= start - a.reminderMinutes * 60000 && now <= start + GRACE;
  });
}

export function createReminderService({ activities, notifier, now = () => Date.now() }) {
  let busy = false;
  return {
    async check(showInApp) {
      if (busy) return;
      busy = true;
      try {
        for (const a of dueReminders(await activities.list(), now())) {
          await activities.markReminded(a);
          if (a.channels.system) await notifier.system(a);
          if (a.channels.inApp) showInApp(a);
        }
      } finally { busy = false; }
    },
  };
}
