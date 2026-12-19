/**
 * The original RIASEC page (no `action`) and the original "Download reports" Word tool.
 * The old payload is still written to the original first tab, so the old tool keeps working,
 * and is also saved under client LEGACY once "Set up tabs" has been run.
 */
const TEMPLATE_FILE = '1qgsobhF25oBOYnJFFMkon7ZUvufXG6l4';
const DL_COL = 'Report downloaded';

function legacySheet_() {
  const ours = Object.keys(TAB).map(k => TAB[k]);
  const others = ss_().getSheets().filter(s => ours.indexOf(s.getName()) === -1);
  return others.filter(s => legacyHeaders_(s).indexOf('sid') !== -1)[0] || others[0] || ss_().insertSheet('Legacy RIASEC');
}

function legacyHeaders_(sheet) {
  if (sheet.getLastColumn() === 0) return [];
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
}

function legacySubmit_(data) {
  if (!data.sid || !SID_OK.test(String(data.sid))) return { ok: false, error: 'bad sid' };
  return withLock_(() => {
    const client = clientRecord_('LEGACY');
    if (client && String(client.status).trim() === 'Finished') return { ok: false, error: 'client closed' };
    const dup = legacyAppend_(data);
    if (client) {
      try {
        const answers = readAnswers('RIASEC', data);
        if (answers) {
          saveSubmission_({ test: 'RIASEC', client: 'LEGACY', sid: String(data.sid), answers: answers, pageScores: data,
            details: cleanDetails({ name: data.name, grade: data['class'] }) });
        }
      } catch (err) { console.error('legacy copy to Students failed'); }
    }
    return dup ? { ok: true, dup: true } : { ok: true };
  });
}

/** Same behaviour as the original script. Returns true when the sid was already there. */
function legacyAppend_(data) {
  const sheet = legacySheet_();
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['Timestamp'].concat(Object.keys(data)));
    sheet.setFrozenRows(1);
  }
  const headers = legacyHeaders_(sheet);
  Object.keys(data).forEach(k => {
    if (headers.indexOf(k) === -1) {
      sheet.getRange(1, headers.length + 1).setValue(k);
      headers.push(k);
    }
  });
  const sidCol = headers.indexOf('sid') + 1;
  if (sheet.getLastRow() > 1) {
    const ids = sheet.getRange(2, sidCol, sheet.getLastRow() - 1, 1).getValues().map(r => r[0]);
    if (ids.indexOf(data.sid) !== -1) return true;
  }
  sheet.appendRow(headers.map(h => {
    if (h === 'Timestamp') return new Date();
    let v = data[h] === undefined ? '' : String(data[h]);
    if (/^[=+\-@]/.test(v)) v = "'" + v;
    return v.slice(0, 500);
  }));
  return false;
}

function openDownloader() {
  const html = HtmlService.createHtmlOutputFromFile('Download').setWidth(460).setHeight(400);
  SpreadsheetApp.getUi().showModalDialog(html, 'RIASEC reports');
}

function getRows() {
  const sheet = legacySheet_();
  if (sheet.getLastRow() < 2) return [];
  const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
  const headers = values.shift().map(String);
  const tz = Session.getScriptTimeZone();
  return values.map(v => {
    const o = {};
    headers.forEach((h, i) => {
      if (!h || /^q\d+$/.test(h)) return;
      o[h] = v[i] instanceof Date ? Utilities.formatDate(v[i], tz, 'yyyy-MM-dd HH:mm') : v[i];
    });
    return o;
  }).filter(o => o.sid);
}

function getTemplate() {
  const blob = DriveApp.getFileById(TEMPLATE_FILE).getBlob();
  if (blob.getContentType() !== MimeType.MICROSOFT_WORD)
    throw new Error('TEMPLATE_FILE must be the .docx file itself, not a Google Doc.');
  return Utilities.base64Encode(blob.getBytes());
}

function markDownloaded(sids) {
  withLock_(() => {
    const sheet = legacySheet_();
    const headers = legacyHeaders_(sheet);
    let col = headers.indexOf(DL_COL) + 1;
    if (!col) { col = headers.length + 1; sheet.getRange(1, col).setValue(DL_COL); }
    const n = sheet.getLastRow() - 1;
    if (n < 1) return;
    const ids = sheet.getRange(2, headers.indexOf('sid') + 1, n, 1).getValues().map(r => r[0]);
    const range = sheet.getRange(2, col, n, 1);
    const cur = range.getValues();
    const want = new Set(sids), now = new Date();
    ids.forEach((id, i) => { if (want.has(id)) cur[i][0] = now; });
    range.setValues(cur);
  });
}
