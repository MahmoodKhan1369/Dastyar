// قفل محلی: فقط مانع دیدن برنامه می‌شود؛ رمزنگاری داده یا احراز هویت نیست.
import { toEn } from '../lib/format.js';

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function derive(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(toEn(pin)), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 150000 }, key, 256));
}

export function createLockService({ settings }) {
  return {
    async isEnabled() { return Boolean((await settings.get()).lock); },
    async set(pin) {
      if (!/^\d{4,8}$/.test(toEn(pin))) throw new Error('رمز باید ۴ تا ۸ رقم باشد.');
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      await settings.save({ lock: { salt, hash: await derive(pin, salt) } });
    },
    async verify(pin) { const { lock } = await settings.get(); return !lock || (await derive(pin, lock.salt)) === lock.hash; },
    clear: () => settings.save({ lock: null }),
  };
}
