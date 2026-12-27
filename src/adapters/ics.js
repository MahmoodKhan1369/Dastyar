// خروجی تقویم گوشی: تنها راه یادآوری مطمئن وقتی برنامه بسته است و سروری تنظیم نشده.
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

export function toICS(a, description = '') {
  const start = Date.parse(a.startAt);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mahmoud Estate Assistant//FA', 'BEGIN:VEVENT',
    `UID:${a.id}@mahmoud-estate`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(start + 30 * 60000)}`,
    `SUMMARY:${esc(a.title)}`, `DESCRIPTION:${esc(description)}`,
  ];
  if (a.reminderMinutes) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(a.title)}`, `TRIGGER:-PT${a.reminderMinutes}M`, 'END:VALARM');
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
