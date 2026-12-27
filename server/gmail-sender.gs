// فرستندهٔ ایمیل با Gmail خود شما. این کد را در script.google.com بچسبانید (راهنما: docs/EMAIL.md).
// SECRET را در Project Settings ← Script Properties بسازید؛ همان GMAIL_WEBHOOK_SECRET در Cloudflare است.

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!secret || data.secret !== secret) return reply({ ok: false, error: 'رمز نادرست است' });
    MailApp.sendEmail({ to: data.to, subject: data.subject, body: data.text, name: 'دستیار املاک محمود' });
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err.message).slice(0, 200) });
  }
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

// یک بار دستی اجرا کنید تا اجازهٔ ارسال ایمیل داده شود.
function authorize() {
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'آزمایش', 'اجازهٔ ارسال فعال شد.');
}
