// آداپتور سرور (قرارداد در docs/API.md). توکن کاربر فقط در همین دستگاه می‌ماند.
const TOKEN_KEY = 'mea.apiToken';

export function createApiAdapter({ fetchFn = (...a) => fetch(...a), storage = globalThis.localStorage } = {}) {
  const token = () => { try { return storage?.getItem(TOKEN_KEY) ?? ''; } catch { return ''; } };
  async function call(base, method, path, key, body) {
    if (!/^https:\/\//i.test(base)) throw Object.assign(new Error('نشانی سرور باید با https آغاز شود.'), { status: 400 });
    const res = await fetchFn(base.replace(/\/+$/, '') + path, {
      method, cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}`, 'Idempotency-Key': encodeURIComponent(key) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const detail = (await res.json?.().catch(() => null))?.error;
      throw Object.assign(new Error(detail ?? `خطای سرور (${res.status})`), { status: res.status });
    }
    return res.status === 204 ? null : res.json();
  }
  return {
    hasToken: () => Boolean(token()),
    setToken(v) { try { v ? storage.setItem(TOKEN_KEY, v) : storage.removeItem(TOKEN_KEY); } catch { /* حالت خصوصی */ } },
    putReminder: (base, id, body, key) => call(base, 'PUT', `/v1/reminders/${encodeURIComponent(id)}`, key, body),
    testSms: (base) => call(base, 'POST', '/v1/test', `test:${Date.now()}`),
    testEmail: (base) => call(base, 'POST', '/v1/test-email', `test-email:${Date.now()}`),
    cancelReminder: (base, id, key) => call(base, 'DELETE', `/v1/reminders/${encodeURIComponent(id)}`, key),
  };
}
