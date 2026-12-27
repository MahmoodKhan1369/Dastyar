// ریشهٔ ترکیب: رابط کاربری فقط از شیء برگشتی این تابع استفاده می‌کند.
import { openIndexedDb } from '../data/db.js';
import { createRepository } from '../data/repository.js';
import { createActivityService } from './activityService.js';
import { createContactService, createPropertyService } from './recordServices.js';
import { createSettingsService } from './settingsService.js';
import { createBackupService } from './backupService.js';
import { createSyncService } from './syncService.js';
import { createReminderService } from './reminderService.js';
import { createLockService } from './lockService.js';
import { createApiAdapter } from '../adapters/apiAdapter.js';
import { notifier } from '../adapters/notifier.js';
import { config } from '../config/config.js';

export async function createServices({ db, api = createApiAdapter(), now } = {}) {
  db ??= await openIndexedDb(config.dbName);
  const repo = (s) => createRepository(db, s);
  const settings = createSettingsService({ db });
  const sync = createSyncService({ db, settings, api, now });
  const activities = createActivityService({
    db, activities: repo('activities'), series: repo('series'), now,
    onChange: async (rows) => { await sync.enqueue(rows); sync.flush().catch(() => {}); },
  });
  return {
    activities, settings, sync, api, notifier,
    contacts: createContactService({ contacts: repo('contacts') }),
    properties: createPropertyService({ properties: repo('properties'), db }),
    backup: createBackupService({ db, settings }),
    reminders: createReminderService({ activities, notifier, now }),
    lock: createLockService({ settings }),
  };
}
