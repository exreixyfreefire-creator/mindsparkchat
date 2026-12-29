/**
 * Lumina Edu LK — Free HTTPS OTP Email Relay (Google Apps Script)
 * 1. Go to https://script.google.com -> New Project -> paste this code.
 * 2. Click Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 3. Copy the Web App URL and add it to Render Environment Variables as:
 *    OTP_MAIL_WEBHOOK_URL = <your web app url>
 */
function doPost(e) {
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!data.to || !data.subject) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "Missing to/subject" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    MailApp.sendEmail({
      to: String(data.to).trim(),
      subject: String(data.subject),
      body: String(data.text || ""),
      htmlBody: String(data.html || data.text || ""),
      name: String(data.senderName || "Lumina Edu LK")
    });
    return ContentService.createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, service: "Lumina OTP Mailer" }))
    .setMimeType(ContentService.MimeType.JSON);
}
