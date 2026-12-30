// از scripts/sw.template.js ساخته می‌شود؛ مستقیم ویرایش نکنید.
const CACHE = 'mea-d9b27b2764bd';
const FILES = ["./","./assets/fonts/vazirmatn.woff2","./assets/icons/app-icon.svg","./assets/icons/apple-touch-icon.png","./assets/icons/favicon-32.png","./assets/icons/favicon.svg","./assets/icons/icon-192.png","./assets/icons/icon-512.png","./assets/icons/maskable-512.png","./assets/logo.svg","./index.html","./manifest.webmanifest","./src/adapters/apiAdapter.js","./src/adapters/ics.js","./src/adapters/notifier.js","./src/config/config.js","./src/data/db.js","./src/data/memory.js","./src/data/repository.js","./src/domain/constants.js","./src/domain/contactPreference.js","./src/domain/models.js","./src/domain/propertySchema.js","./src/domain/recurrence.js","./src/domain/reminderDetails.js","./src/domain/reports.js","./src/lib/calendar.js","./src/lib/format.js","./src/services/activityService.js","./src/services/backupService.js","./src/services/index.js","./src/services/lockService.js","./src/services/recordServices.js","./src/services/reminderService.js","./src/services/settingsService.js","./src/services/syncService.js","./src/ui/actions.js","./src/ui/app.js","./src/ui/components/activityCard.js","./src/ui/components/dom.js","./src/ui/components/fields.js","./src/ui/components/overlay.js","./src/ui/components/pickers.js","./src/ui/pwa.js","./src/ui/screens/activities.js","./src/ui/screens/activityDetail.js","./src/ui/screens/activityForm.js","./src/ui/screens/contacts.js","./src/ui/screens/home.js","./src/ui/screens/properties.js","./src/ui/screens/reports.js","./src/ui/screens/settings.js","./styles/base.css","./styles/components.css","./styles/tokens.css","./vendor/jalaali.js"];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((u) => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('mea-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// فقط فایل‌های خود برنامه از کش پاسخ داده می‌شوند؛ درخواست‌های API و دارای توکن هرگز کش نمی‌شوند.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || e.request.headers.has('Authorization')) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request.mode === 'navigate' ? './index.html' : e.request, { ignoreSearch: true });
    return hit ?? fetch(e.request);
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(`./#/activity/${e.notification.tag}`, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => (list[0] ? list[0].focus().then((w) => w.navigate(url)) : self.clients.openWindow(url))));
});
