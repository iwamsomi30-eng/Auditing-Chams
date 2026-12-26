// Google Apps Script: emails a one-time code (OTP) that works for 10 minutes.
function doPost(e) {
  const reply = (o) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const req = JSON.parse(e.postData.contents);
    const email = String(req.email || '').trim().toLowerCase();
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email)) return reply({ error: 'Enter a valid email.' });
    const cache = CacheService.getScriptCache(), key = 'otp:' + email;
    if (req.action === 'send') {
      if (cache.get('wait:' + email)) return reply({ error: 'Wait one minute before asking again.' });
      const hex = Utilities.getUuid().replace(/-/g, '').slice(0, 10);
      const otp = ('00000' + (parseInt(hex, 16) % 1000000)).slice(-6);
      MailApp.sendEmail(email, 'Auditing Chams: password reset code',
        'Your code is ' + otp + '. It works for 10 minutes. If you did not ask for it, ignore this email.');
      cache.put(key, JSON.stringify({ otp: otp, tries: 0, until: Date.now() + 600000 }), 600);
      cache.put('wait:' + email, '1', 60);
      return reply({ ok: true });
    }
    if (req.action === 'verify') {
      const s = JSON.parse(cache.get(key) || 'null');
      if (!s || s.until < Date.now()) return reply({ error: 'The code has expired. Ask for a new one.' });
      if (s.otp !== String(req.otp).trim()) {
        s.tries++;
        if (s.tries >= 5) cache.remove(key);
        else cache.put(key, JSON.stringify(s), Math.max(1, Math.round((s.until - Date.now()) / 1000)));
        return reply({ error: 'Wrong code.' });
      }
      cache.remove(key);
      return reply({ ok: true });
    }
    return reply({ error: 'Unknown request.' });
  } catch (err) {
    return reply({ error: 'The email could not be sent. Try again later.' });
  } finally {
    lock.releaseLock();
  }
}
