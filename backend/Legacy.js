/**
 * The original RIASEC page (no `action`) and the original "Download reports" Word tool.
 * Both use the Students tab, client LEGACY. No other tab is found by position or name.
 */
const TEMPLATE_FILE = '1qgsobhF25oBOYnJFFMkon7ZUvufXG6l4';
const DL_COL = 'Report downloaded';
const ID_COL = 'student ID';

/** Adds a Students column that a Sheet set up earlier does not have yet. */
function ensureStudentColumn_(header) {
  const t = table_(TAB.STUDENTS);
  if (t.headers.indexOf(header) !== -1) return;
  const col = t.sheet.getLastColumn() + 1;
  if (col > t.sheet.getMaxColumns()) t.sheet.insertColumnsAfter(t.sheet.getMaxColumns(), 1);
  t.sheet.getRange(1, col).setValue(header);
}

function legacySubmit_(data) {
  if (!data.sid || !SID_OK.test(String(data.sid))) return { ok: false, error: 'bad sid' };
  const answers = readAnswers('RIASEC', data);
  if (!answers) return { ok: false, error: 'bad answers' };
  return withLock_(() => {
    if (!activeClient_('LEGACY')) return { ok: false, error: 'client closed' };
    ensureStudentColumn_(ID_COL);
    return saveSubmission_({ test: 'RIASEC', client: 'LEGACY', sid: String(data.sid), answers: answers, pageScores: data,
      details: cleanDetails({ name: data.name, grade: data['class'] }),
      extra: { 'student ID': String(data.studentId || '').trim().slice(0, 40) } });
  });
}

function openDownloader() {
  const html = HtmlService.createHtmlOutputFromFile('Download').setWidth(460).setHeight(400);
  SpreadsheetApp.getUi().showModalDialog(html, 'RIASEC reports');
}

function getRows() {
  if (!ss_().getSheetByName(TAB.STUDENTS)) return [];
  const tz = Session.getScriptTimeZone();
  const text = v => v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm') : (v === undefined ? '' : v);
  return table_(TAB.STUDENTS).rows()
    .filter(r => normCode(r.client) === 'LEGACY' && hasScores(r, 'RIASEC'))
    .map(r => {
      const o = { Timestamp: text(r['RIASEC date']), sid: String(r['row id']), name: String(r.name),
        'class': String(r.grade), studentId: String(r[ID_COL] || '') };
      testColumns_('RIASEC').concat('code', 'tie').forEach(c => { o[c] = r[c]; });
      o[DL_COL] = text(r[DL_COL]);
      return o;
    });
}

function getTemplate() {
  const blob = DriveApp.getFileById(TEMPLATE_FILE).getBlob();
  if (blob.getContentType() !== MimeType.MICROSOFT_WORD)
    throw new Error('TEMPLATE_FILE must be the .docx file itself, not a Google Doc.');
  return Utilities.base64Encode(blob.getBytes());
}

function markDownloaded(ids) {
  withLock_(() => {
    ensureStudentColumn_(DL_COL);
    const students = table_(TAB.STUDENTS);
    const want = new Set(ids.map(String)), now = new Date();
    students.rows().filter(r => want.has(String(r['row id'])))
      .forEach(r => students.set(r._row, { 'Report downloaded': now }));
  });
}
