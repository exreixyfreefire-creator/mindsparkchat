/**
 * Lumina Edu LK v2 — Google Sheets REST API (Apps Script)
 * Deploy as Web App (Execute as: Me, Who has access: Anyone)
 * Paste the generated Web App URL directly inside Lumina Admin Panel -> Sheets, Links & Info.
 */

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || "ping";
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  if (action === "ping") {
    return jsonOut({ status: "connected", sheetName: ss.getName(), ts: Date.now() });
  }

  if (action === "list") {
    const tab = (e.parameter && e.parameter.tab) || "Resources";
    const sheet = ss.getSheetByName(tab) || ss.insertSheet(tab);
    const values = sheet.getDataRange().getValues();
    if (values.length < 2) return jsonOut({ rows: [] });
    const headers = values[0];
    const rows = values.slice(1).map((r) => {
      const obj = {};
      headers.forEach((h, i) => (obj[h] = r[i]));
      return obj;
    });
    return jsonOut({ rows });
  }

  return jsonOut({ status: "unknown_action" });
}

function doPost(e) {
  const payload = JSON.parse(e.postData.contents || "{}");
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tab = payload.tab || "Resources";
  const sheet = ss.getSheetByName(tab) || ss.insertSheet(tab);

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(["Timestamp", "Year", "Category", "Teacher", "Title", "PDF_URL", "Video_URL"]);
  }

  sheet.appendRow([
    new Date().toISOString(),
    payload.year || "",
    payload.category || "",
    payload.teacher || "",
    payload.title || "",
    payload.pdfUrl || "",
    payload.videoUrl || ""
  ]);

  return jsonOut({ status: "saved" });
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
