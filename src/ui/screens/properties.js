import { h, icon } from '../components/dom.js';
import { field, select, showErrors, moneyInput, options, segmented } from '../components/fields.js';
import { confirmDialog, toast } from '../components/overlay.js';
import { fail } from '../actions.js';
import { PROPERTY_TYPES, PROPERTY_USAGES, PROPERTY_STATUSES, PROVINCES } from '../../domain/constants.js';
import { propertyTitle, propertyKind, codeLabel, makeProperty } from '../../domain/models.js';
import { DEAL_TYPES, FIELDS, PROPERTY_SCHEMA, fieldsFor, amenitiesFor, ownerLabel, ownerContactTypes } from '../../domain/propertySchema.js';
import { contactSelect } from '../components/pickers.js';
import { formatMoney, formatNumber, normalizeSearch, toFa } from '../../lib/format.js';

const state = { q: '', status: 'active', deal: '', type: '' };
const MONEY = [['price', 'قیمت'], ['prepayment', 'پیش‌پرداخت'], ['deposit', 'مبلغ رهن'], ['rent', 'اجاره ماهانه']];

export async function propertiesScreen(ctx) {
  const list = await ctx.services.properties.list();
  const results = h('div');
  const draw = () => {
    const q = normalizeSearch(state.q);
    const found = list.filter((p) => (!state.status || p.status === state.status) && (!state.deal || p.dealType === state.deal) && (!state.type || p.type === state.type) && normalizeSearch(`${p.code} ${p.title} ${propertyTitle(p)} ${p.city} ${p.address} ${p.notes}`).includes(q));
    results.replaceChildren(h('p', { class: 'hint' }, `${toFa(found.length)} فایل`), ...found.map((p) => h('div', { class: 'card' },
      h('a', { href: `#/property/${p.id}`, class: 'card-link' },
        h('div', { class: 'card-top' }, h('h3', null, p.title || propertyKind(p)), h('span', { class: 'badge' }, PROPERTY_STATUSES[p.status])),
        h('p', { class: 'meta' }, [codeLabel(p.code), propertyKind(p), p.district].filter(Boolean).join(' · ')),
        h('p', { class: 'meta' }, [p.area && `${formatNumber(p.area)} متر بنا`, p.landArea && `${formatNumber(p.landArea)} متر زمین`, p.rooms && `${formatNumber(p.rooms)} خواب`, p.city, p.address].filter(Boolean).join(' · ')),
        MONEY.map(([k, label]) => p[k] !== null && p[k] !== undefined && h('p', { class: 'money-line' }, `${label}: ${formatMoney(p[k])}`))))),
    ...(found.length ? [] : [h('div', { class: 'empty' }, h('p', null, list.length ? 'فایلی با این مشخصات نیست.' : 'هنوز فایلی ثبت نشده است.'))]));
  };
  const el = h('div', null,
    h('a', { class: 'btn primary block', href: '#/property/new' }, icon('plus'), 'افزودن فایل ملک'),
    h('div', { class: 'toolbar' },
      h('input', { type: 'search', placeholder: 'کد، عنوان، منطقه، آدرس…', 'aria-label': 'جستجو', value: state.q, oninput: (e) => { state.q = e.target.value; draw(); } }),
      select(PROPERTY_STATUSES, state.status, { 'aria-label': 'وضعیت فایل', onchange: (e) => { state.status = e.target.value; draw(); } }, 'همه')),
    h('div', { class: 'two quick' },
      select(DEAL_TYPES, state.deal, { 'aria-label': 'نوع معامله', onchange: (e) => { state.deal = e.target.value; draw(); } }, 'فروش و اجاره'),
      select(PROPERTY_TYPES, state.type, { 'aria-label': 'نوع ملک', onchange: (e) => { state.type = e.target.value; draw(); } }, 'همهٔ ملک‌ها')),
    results);
  draw();
  return { title: 'فایل‌های املاک', el, nav: 'properties' };
}

export async function propertyFormScreen(ctx, { id }) {
  const existing = id === 'new' ? null : await ctx.services.properties.get(id);
  if (id !== 'new' && !existing) return { title: 'فایل پیدا نشد', el: h('p', { class: 'empty' }, 'این فایل حذف شده است.'), back: '#/properties' };
  const people = await ctx.services.contacts.list();
  // مقادیر همهٔ فیلدها نگه داشته می‌شوند تا با عوض‌کردن نوع، چیزی از دست نرود
  const values = existing ? makeProperty(existing) : { type: 'apartment', dealType: 'sale', status: 'active', amenities: [] };
  const amenities = new Set(values.amenities);
  const code = existing?.code || (await ctx.services.properties.nextCode());
  const set = (k) => (e) => (values[k] = e.target.value);
  const text = (name, attrs) => h('input', { type: 'text', name, value: values[name] ?? '', autocomplete: 'off', oninput: set(name), ...attrs });

  function control(key) {
    const f = FIELDS[key];
    if (f.kind === 'money') {
      const el = moneyInput(values[key], { name: key });
      el.addEventListener('input', set(key));
      return el;
    }
    if (f.kind === 'number') {
      const el = text(key, { inputmode: 'numeric' });
      el.value = values[key] === null || values[key] === undefined ? '' : toFa(values[key]);
      return el;
    }
    if (f.kind === 'choice') return select(options(f.options), values[key], { name: key, onchange: set(key) }, 'انتخاب کنید');
    return text(key);
  }

  const dynamic = h('div');
  const usageBox = h('div');
  const ownerField = field('مالک', h('span'), { name: 'ownerId' });
  const owner = contactSelect(people, values.ownerId, () => ownerContactTypes(values.dealType), 'انتخاب از مخاطبین');
  ownerField.querySelector('span:not(.label)').replaceWith(owner.el);

  function draw() {
    const usages = PROPERTY_SCHEMA[values.type].usages;
    if (!usages.includes(values.usage)) values.usage = usages[0];
    usageBox.replaceChildren(field('کاربری', select(Object.fromEntries(usages.map((u) => [u, PROPERTY_USAGES[u]])), values.usage, { name: 'usage', onchange: set('usage') })));
    ownerField.querySelector('.label').textContent = ownerLabel(values.dealType);
    dynamic.replaceChildren(
      h('h2', null, 'مشخصات'),
      ...fieldsFor(values.type, values.dealType).map((k) => field(FIELDS[k].label, control(k), { name: k })),
      h('h2', null, 'امکانات و ویژگی‌ها'),
      h('div', { class: 'checks', 'data-field': 'amenities' }, amenitiesFor(values.type, values.dealType).map((a) => h('label', { class: 'check' },
        h('input', { type: 'checkbox', value: a, checked: amenities.has(a), onchange: (e) => (e.target.checked ? amenities.add(a) : amenities.delete(a)) }), h('span', null, a)))));
  }

  let saving = false;
  const form = h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    if (saving) return;
    saving = true;
    try {
      await ctx.services.properties.save({ ...values, id: existing?.id, ownerId: owner.value || null, amenities: [...amenities] });
      toast(existing ? 'فایل ذخیره شد.' : 'فایل ثبت شد.');
      ctx.go('#/properties', { replace: true });
    } catch (err) {
      saving = false;
      if (!(err.errors && showErrors(form, err.errors))) fail(err);
    }
  } },
    field('نوع معامله', segmented(DEAL_TYPES, values.dealType, (v) => { values.dealType = v; draw(); }, 'نوع معامله'), { name: 'dealType' }),
    field('نوع ملک', select(PROPERTY_TYPES, values.type, { name: 'type', onchange: (e) => { values.type = e.target.value; draw(); } })),
    usageBox,
    field('کد فایل (خودکار)', h('input', { type: 'text', name: 'code', dir: 'ltr', readonly: true, value: toFa(code) }), { name: 'code' }),
    field('عنوان فایل', text('title', { maxlength: '120', placeholder: 'مثلاً آپارتمان دو خوابه نوساز پردیسان' }), { name: 'title' }),
    dynamic,
    h('h2', null, 'موقعیت و مالک'),
    field('استان', select(options(PROVINCES), values.province, { name: 'province', onchange: set('province') }, 'انتخاب استان')),
    field('شهر', text('city')), field('منطقه', text('district')),
    field('آدرس', h('textarea', { rows: '2', name: 'address', value: values.address ?? '', oninput: set('address') })),
    ownerField,
    field('وضعیت فایل', select(PROPERTY_STATUSES, values.status, { name: 'status', onchange: set('status') })),
    field('توضیحات', h('textarea', { rows: '3', name: 'notes', value: values.notes ?? '', oninput: set('notes') })),
    existing && h('div', { class: 'stack' },
      h('a', { class: 'btn', href: `#/activity/new?property=${existing.id}` }, 'ثبت کار برای این ملک'),
      h('button', { type: 'button', class: 'btn danger', onclick: async () => {
        if (!(await confirmDialog('حذف فایل', 'این فایل ملک حذف شود؟', { ok: 'حذف', danger: true }))) return;
        await ctx.services.properties.remove(existing.id); toast('فایل حذف شد.'); ctx.go('#/properties', { replace: true });
      } }, 'حذف فایل')),
    h('div', { class: 'form-actions' }, h('button', { type: 'submit', class: 'btn primary' }, 'ذخیره'), h('button', { type: 'button', class: 'btn', onclick: () => history.back() }, 'انصراف')));
  draw();
  return { title: existing ? 'ویرایش فایل' : 'فایل ملک جدید', el: form, back: true };
}
