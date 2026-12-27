import { h, icon } from '../components/dom.js';
import { field, select, segmented, moneyInput, showErrors } from '../components/fields.js';
import { pickDate, pickTime, pickReminder, pickRecord, pickContact, matchContact } from '../components/pickers.js';
import { choose, toast } from '../components/overlay.js';
import { fail } from '../actions.js';
import { ACTIVITY_TYPES, typeOf, PRIORITIES, STATUSES, CHANNELS, SERVER_CHANNELS, RECURRENCES, CONTACT_TYPES, ACTIVITY_DEALS } from '../../domain/constants.js';
import { contactName, propertyTitle } from '../../domain/models.js';
import { preferredContactTypes } from '../../domain/contactPreference.js';
import { MAX_COUNT } from '../../domain/recurrence.js';
import * as cal from '../../lib/calendar.js';
import { formatOffset, formatPhone, parseAmount, toFa, toEn } from '../../lib/format.js';

const MONEY_TYPES = ['payment', 'contract_draft', 'contract_sign', 'negotiation'];

export async function activityFormScreen(ctx, { id, query }) {
  const { activities, contacts, properties, settings, notifier } = ctx.services;
  const [existing, people, files, prefs] = await Promise.all([id ? activities.get(id) : null, contacts.list(), properties.list(), settings.get()]);
  if (id && !existing) return { title: 'کار پیدا نشد', el: h('p', { class: 'empty' }, 'این کار وجود ندارد یا حذف شده است.'), back: '#/activities' };
  const series = existing?.seriesId ? await activities.getSeries(existing.seriesId) : null;

  // پیش‌فرض: ساعت رُندِ بعدی
  const soon = cal.toParts(Date.now() + 3600000);
  const d = existing ?? {
    type: 'call', priority: 'normal', status: 'planned', reminderMinutes: prefs.defaultReminder, channels: prefs.defaultChannels,
    startAt: cal.toISO({ ...soon, minute: 0 }),
    contactId: query.contact ?? null, propertyId: query.property ?? null,
    contactName: contactName(people.find((c) => c.id === query.contact)),
    subject: files.find((p) => p.id === query.property) ? propertyTitle(files.find((p) => p.id === query.property)) : '',
  };
  const parts = cal.toParts(d.startAt);
  const v = {
    type: d.type, priority: d.priority, contactId: d.contactId, propertyId: d.propertyId, reminderMinutes: d.reminderMinutes,
    date: { jy: parts.jy, jm: parts.jm, jd: parts.jd }, time: { hour: parts.hour, minute: parts.minute },
    channels: { ...d.channels }, rule: series && !series.stopped ? series.rule : 'none',
  };
  const originalRule = v.rule;
  const originalCount = series && !series.stopped && series.until !== null ? String(Math.max(1, series.until - existing.occurrence + 1)) : '';
  const COUNT_LABELS = { daily: 'چند روز؟', weekly: 'چند هفته؟', monthly: 'چند ماه؟', quarterly: 'چند فصل؟', yearly: 'چند سال؟' };
  const count = h('input', { type: 'text', inputmode: 'numeric', name: 'count', autocomplete: 'off', value: originalCount ? toFa(originalCount) : '', oninput: (e) => (e.target.value = toFa(toEn(e.target.value).replace(/\D/g, '').slice(0, 3))) });
  const countField = field('تعداد تکرار', count, { name: 'count' });
  function drawCount() {
    countField.hidden = v.rule === 'none';
    if (v.rule !== 'none') {
      countField.querySelector('.label').textContent = COUNT_LABELS[v.rule];
      count.placeholder = `مثلاً ۵ (حداکثر ${toFa(MAX_COUNT[v.rule])})`;
    }
  }
  const deal = select(ACTIVITY_DEALS, d.deal, { name: 'deal' }, 'مشخص نشده');

  const title = h('input', { type: 'text', name: 'title', value: d.title ?? '', maxlength: '200', autocomplete: 'off', enterkeyhint: 'next' });
  const contact = h('input', { type: 'text', name: 'contact', value: d.contactName ?? '', autocomplete: 'off', oninput: () => (v.contactId = null) });
  const subject = h('input', { type: 'text', name: 'subject', value: d.subject ?? '', autocomplete: 'off', oninput: () => (v.propertyId = null) });
  const notes = h('textarea', { rows: '3', name: 'notes', value: d.notes ?? '' });
  const amount = moneyInput(d.amount, { name: 'amount' });
  const status = select(STATUSES, d.status, { name: 'status' });

  // عنوان‌های ذخیره‌شدهٔ کاربر
  let titles = prefs.titles;
  const saved = h('div', { class: 'chips' });
  function drawTitles() {
    saved.hidden = !titles.length;
    saved.replaceChildren(...titles.map((t) => h('span', { class: 'chip saved' },
      h('button', { type: 'button', class: 'pick', onclick: () => (title.value = t) }, t),
      h('button', { type: 'button', class: 'del', 'aria-label': `حذف عنوان ${t}`, onclick: () => storeTitles(titles.filter((x) => x !== t)) }, '×'))));
  }
  async function storeTitles(next) { titles = next; await settings.save({ titles }); drawTitles(); }
  const addTitle = h('button', { type: 'button', class: 'btn add', 'aria-label': 'ذخیرهٔ این عنوان برای دفعات بعد', onclick: async () => {
    const t = title.value.trim();
    if (!t) return toast('اول عنوان را بنویسید.', { type: 'error' });
    if (titles.includes(t)) return toast('این عنوان قبلاً ذخیره شده است.');
    await storeTitles([t, ...titles].slice(0, 50));
    toast('عنوان ذخیره شد.');
  } }, icon('plus'));

  const preferred = () => preferredContactTypes(v.type, deal.value);
  const useContact = (c) => { contact.value = contactName(c); v.contactId = c.id; matches.replaceChildren(); };
  const contactField = field('', h('div', { class: 'with-btn' }, contact, h('button', {
    type: 'button', class: 'btn', onclick: async () => { const c = await pickContact(people, preferred()); if (c) useContact(c); },
  }, 'انتخاب')), { name: 'contact' });
  // پیشنهاد هنگام تایپ نام در خود فیلد
  const matches = h('div', { class: 'matches' });
  contact.addEventListener('input', () => {
    const q = contact.value.trim();
    const rank = (c) => (preferred().includes(c.type) ? 0 : 1);
    matches.replaceChildren(...(q ? people.filter((c) => matchContact(c, q)).sort((a, b) => rank(a) - rank(b)).slice(0, 5) : [])
      .map((c) => h('button', { type: 'button', class: 'row', onclick: () => useContact(c) }, h('strong', null, contactName(c)), h('small', null, `${CONTACT_TYPES[c.type]} ${formatPhone(c.mobile)}`))));
  });
  contactField.querySelector('.with-btn').after(matches);
  const subjectField = field('', h('div', { class: 'with-btn' }, subject, h('button', {
    type: 'button', class: 'btn', onclick: async () => {
      const pick = await pickRecord('انتخاب از فایل‌های املاک', files.map((p) => ({ id: p.id, title: propertyTitle(p), sub: p.address })), 'هنوز فایلی ثبت نشده است.');
      if (pick) { subject.value = pick.title; v.propertyId = pick.id; }
    },
  }, 'از فایل‌ها')), { name: 'subject' });
  const amountField = field('مبلغ (تومان)', amount, { name: 'amount' });

  function applyType() {
    const t = typeOf(v.type);
    contactField.querySelector('.label').textContent = t.contact;
    subjectField.querySelector('.label').textContent = t.subject;
    amountField.hidden = !MONEY_TYPES.includes(v.type) && !amount.value;
  }
  const type = select(Object.fromEntries(ACTIVITY_TYPES.map((t) => [t.id, t.label])), v.type, { name: 'type', onchange: (e) => { v.type = e.target.value; applyType(); } });

  const dateBtn = h('button', { type: 'button', class: 'btn picker', 'data-pick': 'date', onclick: async () => { v.date = (await pickDate(v.date)) ?? v.date; drawWhen(); } });
  const timeBtn = h('button', { type: 'button', class: 'btn picker', 'data-pick': 'time', onclick: async () => { v.time = (await pickTime(v.time.hour, v.time.minute)) ?? v.time; drawWhen(); } });
  const reminderBtn = h('button', { type: 'button', class: 'btn picker', 'data-pick': 'reminder', onclick: async () => {
    const r = await pickReminder(v.reminderMinutes);
    if (r !== undefined) { v.reminderMinutes = r; drawWhen(); }
  } });
  function drawWhen() {
    dateBtn.replaceChildren(icon('calendar'), cal.formatDay(v.date));
    timeBtn.replaceChildren(icon('clock'), cal.formatTime(cal.toISO({ ...v.date, ...v.time })));
    reminderBtn.replaceChildren(icon('bell'), formatOffset(v.reminderMinutes));
  }

  const channelNote = h('small', { class: 'hint' });
  function drawChannelNote() {
    const notes_ = [];
    if (v.channels.inApp || v.channels.system) notes_.push('اعلان‌های داخل برنامه و سیستم فقط وقتی برنامه باز است کار می‌کنند.');
    if (SERVER_CHANNELS.some((c) => v.channels[c])) {
      notes_.push(prefs.apiBaseUrl && ctx.services.api.hasToken()
        ? 'پیامک و ایمیل به سرور شما سپرده می‌شود.'
        : 'سرور تنظیم نشده است؛ پیامک و ایمیل ارسال نمی‌شود و فقط در صف می‌ماند.');
    }
    channelNote.textContent = notes_.join(' ');
  }
  const channels = h('div', { class: 'checks' }, Object.entries(CHANNELS).map(([key, label]) => h('label', { class: 'check' },
    h('input', {
      type: 'checkbox', name: `ch-${key}`, checked: v.channels[key], onchange: async (e) => {
        v.channels[key] = e.target.checked;
        drawChannelNote();
        if (key === 'system' && e.target.checked && (await notifier.request()) !== 'granted') toast('اجازهٔ اعلان سیستم داده نشده یا در این دستگاه پشتیبانی نمی‌شود.', { type: 'error' });
      },
    }), h('span', null, label))));

  const save = h('button', { type: 'submit', class: 'btn primary' }, existing ? 'ذخیرهٔ تغییرات' : 'ثبت کار');
  const form = h('form', { novalidate: true, onsubmit: submit },
    field('نوع فعالیت', type, { name: 'type' }),
    field('عنوان کار', h('div', { class: 'with-btn' }, title, addTitle), { name: 'title', hint: 'با دکمهٔ + عنوان را برای دفعات بعد ذخیره کنید.' }), saved,
    field('موضوع معامله', deal),
    contactField, subjectField,
    h('div', { class: 'two', 'data-field': 'startAt' }, field('تاریخ', dateBtn), field('ساعت', timeBtn), h('small', { class: 'error' })),
    field('اولویت', segmented(PRIORITIES, v.priority, (x) => (v.priority = x), 'اولویت')),
    field('یادآوری', reminderBtn),
    field('روش اطلاع‌رسانی', channels), channelNote,
    amountField,
    field('توضیحات', notes),
    field('وضعیت', status),
    field('تکرار', select(RECURRENCES, v.rule, { name: 'rule', onchange: (e) => { v.rule = e.target.value; drawCount(); } })),
    countField,
    h('div', { class: 'form-actions' }, save, h('button', { type: 'button', class: 'btn', onclick: () => history.back() }, 'انصراف')));

  async function submit(e) {
    e.preventDefault();
    const input = {
      type: v.type, deal: deal.value, title: title.value, contactName: contact.value, contactId: v.contactId, subject: subject.value, propertyId: v.propertyId,
      startAt: cal.toISO({ ...v.date, ...v.time }), priority: v.priority, reminderMinutes: v.reminderMinutes,
      channels: v.channels, notes: notes.value, status: status.value, amount: parseAmount(amount.value),
    };
    const countValue = toEn(count.value);
    const countChanged = v.rule !== 'none' && countValue !== originalCount;
    // تعداد برای کار تکرارشوندهٔ تازه الزامی است
    if (v.rule !== 'none' && (countChanged || v.rule !== originalRule)) {
      const n = Number(countValue);
      if (!(n >= 1 && n <= MAX_COUNT[v.rule])) return showErrors(form, { count: `عددی بین ۱ تا ${toFa(MAX_COUNT[v.rule])} وارد کنید.` });
    }
    let scope = 'one';
    if (existing?.seriesId && title.value.trim()) {
      const ruleChanged = v.rule !== originalRule || countChanged;
      scope = await choose('ذخیرهٔ کار تکرارشونده', [
        !ruleChanged && { value: 'one', label: 'فقط همین نوبت' },
        { value: 'series', label: ruleChanged ? 'اعمال بر این نوبت و نوبت‌های بعد' : 'همهٔ نوبت‌های انجام‌نشده' },
      ].filter(Boolean));
      if (!scope) return;
    }
    save.disabled = true;
    try {
      const saved = existing
        ? await activities.update(existing.id, input, { scope, rule: v.rule === originalRule ? undefined : v.rule, count: v.rule !== 'none' && (countChanged || v.rule !== originalRule) ? Number(countValue) : undefined })
        : await activities.create(input, v.rule, v.rule === 'none' ? undefined : Number(countValue));
      toast(existing ? 'تغییرات ذخیره شد.' : 'کار ثبت شد.');
      ctx.go(existing ? `#/activity/${saved.id}` : '#/home', { replace: true });
    } catch (err) {
      save.disabled = false;
      if (!(err.errors && showErrors(form, err.errors))) fail(err);
    }
  }

  applyType(); drawWhen(); drawChannelNote(); drawCount(); drawTitles();
  return { title: existing ? 'ویرایش کار' : 'ثبت کار', el: form, back: true };
}
