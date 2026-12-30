// پوسته و مسیریاب. برای جایگزینی کامل رابط کاربری، پوشهٔ ui و styles را عوض کنید.
import { createServices } from '../services/index.js';
import { h, icon } from './components/dom.js';
import { closeAllSheets, toast } from './components/overlay.js';
import { registerPwa, canInstall, install, checkUpdate } from './pwa.js';
import { homeScreen } from './screens/home.js';
import { activitiesScreen } from './screens/activities.js';
import { activityFormScreen } from './screens/activityForm.js';
import { activityDetailScreen } from './screens/activityDetail.js';
import { contactsScreen, contactFormScreen } from './screens/contacts.js';
import { propertiesScreen, propertyFormScreen } from './screens/properties.js';
import { reportsScreen } from './screens/reports.js';
import { settingsScreen } from './screens/settings.js';
import { formatTime, formatRelativeDay } from '../lib/calendar.js';
import { config } from '../config/config.js';

const ROUTES = [
  [/^\/home$/, homeScreen],
  [/^\/activities$/, activitiesScreen],
  [/^\/activity\/new$/, activityFormScreen],
  [/^\/activity\/([^/]+)\/edit$/, activityFormScreen],
  [/^\/activity\/([^/]+)$/, activityDetailScreen],
  [/^\/contacts$/, contactsScreen],
  [/^\/contact\/([^/]+)$/, contactFormScreen],
  [/^\/properties$/, propertiesScreen],
  [/^\/property\/([^/]+)$/, propertyFormScreen],
  [/^\/reports$/, reportsScreen],
  [/^\/settings$/, settingsScreen],
];
const NAV = [['home', 'خانه', 'home'], ['activities', 'کارها', 'list'], ['activity/new', 'ثبت کار', 'plus'], ['contacts', 'مخاطبین', 'users'], ['properties', 'املاک', 'building']];

const root = document.getElementById('app');
let ctx;
let current = null;
let ticket = 0;
let lastHash = '';

async function render() {
  const mine = ++ticket;
  const hash = location.hash || '#/home';
  const [path, qs] = hash.slice(1).split('?');
  const query = Object.fromEntries(new URLSearchParams(qs));
  let screen = homeScreen;
  let id;
  const match = ROUTES.map(([re, s]) => [path.match(re), s]).find(([m]) => m);
  if (match) { screen = match[1]; id = match[0][1] && decodeURIComponent(match[0][1]); }
  let view;
  try {
    view = await screen(ctx, { id, query });
  } catch (e) {
    console.error(e);
    view = { title: 'خطا', el: h('p', { class: 'empty' }, 'نمایش این صفحه ممکن نشد. برنامه را دوباره باز کنید.') };
  }
  if (mine !== ticket) { view.cleanup?.(); return; }
  current?.cleanup?.();
  current = view;
  const keepScroll = hash === lastHash ? window.scrollY : 0;
  lastHash = hash;

  const header = h('header', { class: 'app-header' },
    view.back
      ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'بازگشت', onclick: () => (history.length > 1 ? history.back() : ctx.go('#/home')) }, icon('back'))
      : h('img', { src: './assets/logo.svg', alt: '', width: '36', height: '36' }),
    h('div', null, h('h1', null, view.title), view.nav === 'home' && h('small', null, config.appName)),
    !view.back && h('a', { class: 'icon-btn', href: '#/reports', 'aria-label': 'گزارش‌ها' }, icon('chart')),
    !view.back && h('a', { class: 'icon-btn', href: '#/settings', 'aria-label': 'تنظیمات' }, icon('gear')));
  const nav = view.nav && h('nav', { class: 'tabbar', 'aria-label': 'ناوبری اصلی' }, NAV.map(([route, label, ic]) => h('a', {
    href: `#/${route}`, class: `${route === 'activity/new' ? 'fab' : ''}`, 'aria-current': view.nav === route ? 'page' : null,
  }, h('span', null, icon(ic)), label)));
  root.replaceChildren(...[header, h('main', { class: view.nav ? 'with-nav' : '' }, view.el), nav].filter(Boolean));
  document.title = `${view.title} | ${config.appName}`;
  window.scrollTo(0, keepScroll);
}

function showLock() {
  return new Promise((resolve) => {
    const pin = h('input', { type: 'password', inputmode: 'numeric', maxlength: '8', autocomplete: 'off', 'aria-label': 'رمز ورود', placeholder: 'رمز ورود' });
    const error = h('p', { class: 'error', role: 'alert' });
    const el = h('div', { class: 'lock' }, h('img', { src: './assets/logo.svg', alt: '', width: '96', height: '96' }), h('h1', null, config.appName),
      h('form', { onsubmit: async (e) => {
        e.preventDefault();
        if (await ctx.services.lock.verify(pin.value)) { el.remove(); document.body.classList.remove('locked'); resolve(); }
        else { error.textContent = 'رمز نادرست است.'; pin.value = ''; }
      } }, pin, h('button', { class: 'btn primary block' }, 'ورود'), error));
    document.body.classList.add('locked');
    document.body.append(el);
    pin.focus();
  });
}

async function start() {
  const services = await createServices();
  ctx = {
    services, canInstall, install, checkUpdate,
    refresh: () => render(),
    go(hash, { replace = false } = {}) {
      if (replace) { history.replaceState(null, '', hash); render(); }
      else location.hash = hash;
    },
  };
  if (await services.lock.isEnabled()) await showLock();
  await services.activities.generate();
  window.addEventListener('hashchange', () => { closeAllSheets(); render(); });
  await render();
  registerPwa();

  const tick = () => services.reminders.check((a) => toast(`یادآوری: ${a.title} — ${formatRelativeDay(a.startAt)}، ${formatTime(a.startAt)}`, {
    type: 'reminder', duration: 0, action: { label: 'مشاهده', run: () => ctx.go(`#/activity/${a.id}`) },
  })).catch(console.warn);
  tick();
  setInterval(tick, 15000);
  setInterval(() => services.sync.flush().catch(() => {}), 60000);
  window.addEventListener('online', () => services.sync.flush().catch(() => {}));
  services.refreshReminders().catch(() => {}); // کارهای ثبت‌شده پیش از ارتقا هم جزئیات می‌گیرند

  let hiddenAt = 0;
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 5 * 60000 && !document.body.classList.contains('locked') && (await services.lock.isEnabled())) { closeAllSheets(); await showLock(); }
    await services.activities.generate();
    tick();
    if (current?.nav) render();
  });

  // هنگام باز بودن صفحه‌کلید، نوار پایین پنهان می‌شود
  document.addEventListener('focusin', (e) => {
    if (matchMedia('(pointer: coarse)').matches && e.target.matches('input:not([type=checkbox]):not([type=file]), textarea')) document.body.classList.add('typing');
  });
  document.addEventListener('focusout', () => document.body.classList.remove('typing'));
}

start().catch((e) => {
  console.error(e);
  root.replaceChildren(h('p', { class: 'empty' }, 'برنامه اجرا نشد. ممکن است مرورگر در حالت ناشناس باشد یا اجازهٔ ذخیره‌سازی ندهد.'));
});
