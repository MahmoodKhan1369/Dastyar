import { h, icon } from '../components/dom.js';
import { field, select, showErrors, segmented } from '../components/fields.js';
import { confirmDialog, toast } from '../components/overlay.js';
import { fail } from '../actions.js';
import { CONTACT_TYPES } from '../../domain/constants.js';
import { contactName } from '../../domain/models.js';
import { formatPhone, normalizeSearch, toFa } from '../../lib/format.js';
import { formatShort } from '../../lib/calendar.js';

const state = { q: '', type: '' };

export async function contactsScreen(ctx) {
  const list = await ctx.services.contacts.list();
  const results = h('div');
  const draw = () => {
    const q = normalizeSearch(state.q);
    const found = list.filter((c) => (!state.type || c.type === state.type) && normalizeSearch(`${contactName(c)} ${c.mobile} ${c.phone} ${c.notes}`).includes(q));
    results.replaceChildren(h('p', { class: 'hint' }, `${toFa(found.length)} مخاطب`), ...found.map((c) => h('div', { class: 'card person' },
      h('a', { href: `#/contact/${c.id}`, class: 'card-link' }, h('h3', null, contactName(c)), h('p', { class: 'meta' }, [CONTACT_TYPES[c.type], formatPhone(c.mobile || c.phone)].filter(Boolean).join(' · '))),
      (c.mobile || c.phone) && h('a', { class: 'icon-btn', href: `tel:${c.mobile || c.phone}`, 'aria-label': `تماس با ${contactName(c)}` }, icon('phone')))),
    ...(found.length ? [] : [h('div', { class: 'empty' }, h('p', null, list.length ? 'مخاطبی پیدا نشد.' : 'هنوز مخاطبی ثبت نشده است.'))]));
  };
  const el = h('div', null,
    h('a', { class: 'btn primary block', href: '#/contact/new' }, icon('plus'), 'افزودن مخاطب'),
    h('div', { class: 'toolbar' },
      h('input', { type: 'search', placeholder: 'نام یا شماره…', 'aria-label': 'جستجو', value: state.q, oninput: (e) => { state.q = e.target.value; draw(); } }),
      select(CONTACT_TYPES, state.type, { 'aria-label': 'نوع ارتباط', onchange: (e) => { state.type = e.target.value; draw(); } }, 'همه')),
    results);
  draw();
  return { title: 'مخاطبین', el, nav: 'contacts' };
}

export async function contactFormScreen(ctx, { id }) {
  const existing = id === 'new' ? null : await ctx.services.contacts.get(id);
  if (id !== 'new' && !existing) return { title: 'مخاطب پیدا نشد', el: h('p', { class: 'empty' }, 'این مخاطب حذف شده است.'), back: '#/contacts' };
  const c = existing ?? { type: 'buyer' };
  const input = (name, attrs) => h('input', { type: 'text', name, value: c[name] ?? '', autocomplete: 'off', ...attrs });
  const els = {
    firstName: input('firstName'), lastName: input('lastName'),
    mobile: input('mobile', { type: 'tel', inputmode: 'tel', dir: 'ltr', placeholder: '۰۹۱۲ ۰۰۰ ۰۰۰۰' }),
    phone: input('phone', { type: 'tel', inputmode: 'tel', dir: 'ltr' }),
    type: select(CONTACT_TYPES, c.type, { name: 'type' }),
    notes: h('textarea', { rows: '3', value: c.notes ?? '' }),
  };
  const form = h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    try {
      await ctx.services.contacts.save({ id: existing?.id, ...Object.fromEntries(Object.entries(els).map(([k, el]) => [k, el.value])) });
      toast('مخاطب ذخیره شد.');
      ctx.go('#/contacts', { replace: true });
    } catch (err) { if (!(err.errors && showErrors(form, err.errors))) fail(err); }
  } },
    field('نام', els.firstName, { name: 'firstName' }), field('نام خانوادگی', els.lastName, { name: 'lastName' }),
    field('شماره موبایل', els.mobile, { name: 'mobile' }), field('شماره تلفن', els.phone, { name: 'phone' }),
    field('نوع ارتباط', els.type), field('توضیحات', els.notes),
    existing && h('p', { class: 'hint' }, `تاریخ ایجاد: ${formatShort(existing.createdAt)}`),
    existing && h('div', { class: 'stack' },
      h('a', { class: 'btn', href: `#/activity/new?contact=${existing.id}` }, 'ثبت کار برای این مخاطب'),
      h('button', { type: 'button', class: 'btn danger', onclick: async () => {
        if (!(await confirmDialog('حذف مخاطب', 'مخاطب حذف شود؟ نام او در کارهای ثبت‌شده باقی می‌ماند.', { ok: 'حذف', danger: true }))) return;
        await ctx.services.contacts.remove(existing.id); toast('مخاطب حذف شد.'); ctx.go('#/contacts', { replace: true });
      } }, 'حذف مخاطب')),
    h('div', { class: 'form-actions' }, h('button', { type: 'submit', class: 'btn primary' }, 'ذخیره'), h('button', { type: 'button', class: 'btn', onclick: () => history.back() }, 'انصراف')));
  return { title: existing ? 'ویرایش مخاطب' : 'مخاطب جدید', el: form, back: true };
}
