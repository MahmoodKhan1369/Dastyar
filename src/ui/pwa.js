import { toast } from './components/overlay.js';

let installEvent = null;
let registration = null;

export const canInstall = () => Boolean(installEvent);
export async function install() {
  await installEvent?.prompt();
  installEvent = null;
}

const offerUpdate = (worker) => toast('نسخهٔ تازه آماده است.', { duration: 0, action: { label: 'به‌روزرسانی', run: () => worker.postMessage('activate') } });

export async function registerPwa() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; });
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloading) { reloading = true; location.reload(); }
  });
  try {
    registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    if (registration.waiting && hadController) offerUpdate(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker.addEventListener('statechange', () => { if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker); });
    });
  } catch (e) { console.warn('service worker', e); }
  // درخواست نگهداری پایدار داده‌ها
  navigator.storage?.persist?.().catch(() => {});
}

export async function checkUpdate() {
  try {
    await registration?.update();
    if (registration?.waiting) offerUpdate(registration.waiting);
    else if (!registration?.installing) toast('برنامه به‌روز است.');
  } catch { toast('برای بررسی به‌روزرسانی به اینترنت نیاز است.', { type: 'error' }); }
}
