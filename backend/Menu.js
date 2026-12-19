/** Sheet menu, dialogs, Finish client and the Admin helpers. */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('Career Reports')
    .addItem('Make reports', 'openSelector')
    .addItem('Finish client', 'openFinishClient')
    .addItem('Review matches', 'openReview')
    .addSeparator()
    .addSubMenu(ui.createMenu('Admin')
      .addItem('Authorize', 'authorize')
      .addItem('Set up tabs', 'setUpTabs')
      .addItem('Import current RIASEC rows', 'importLegacyRows')
      .addItem('Check settings', 'checkSettings')
      .addItem('Create a new render key', 'createRenderKey')
      .addItem('Old Word reports (RIASEC)', 'openDownloader'))
    .addToUi();
}

/** Run once: touching each service makes Google ask for every permission. */
function authorize() {
  ss_().getName();
  DriveApp.getRootFolder().getName();
  UrlFetchApp.getRequest('https://api.github.com');
  Session.getActiveUser().getEmail();
  ss_().toast('Permissions are granted.');
}

function dialog_(file, title, w, h) {
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutputFromFile(file).setWidth(w).setHeight(h), title);
}
function openSelector() { dialog_('Selector', 'Make reports', 720, 560); }
function openFinishClient() { dialog_('FinishClient', 'Finish client', 480, 500); }

function selectedRowNumbers_() {
  const sheet = ss_().getActiveSheet();
  if (sheet.getName() !== TAB.STUDENTS) return {};
  const list = sheet.getActiveRangeList();
  const rows = {};
  (list ? list.getRanges() : []).forEach(r => {
    for (let i = 0; i < r.getNumRows(); i++) rows[r.getRow() + i] = true;
  });
  return rows;
}

/** Data for the selector. With no client code: the rows selected in Students. */
function getSelection(code) {
  const picked = code ? {} : selectedRowNumbers_();
  const clients = table_(TAB.CLIENTS).rows().filter(c => c.code && String(c.status) !== 'Finished');
  const rows = table_(TAB.STUDENTS).rows().filter(r => code ? normCode(r.client) === normCode(code) : picked[r._row]);
  return {
    clients: clients.map(c => normCode(c.code)),
    students: rows.map(r => {
      const client = clients.filter(c => normCode(c.code) === normCode(r.client))[0] || {};
      const has = {}, ticked = {};
      Object.keys(TESTS).forEach(t => { has[t] = hasScores(r, t); ticked[t] = has[t] && client[t] === true; });
      return { id: String(r['row id']), name: String(r.name), client: normCode(r.client), has: has, ticked: ticked };
    })
  };
}

function openReview() {
  const sheet = sheetByName_(TAB.REVIEW);
  if (sheet.getFilter()) sheet.getFilter().remove();
  const col = headers_(TAB.REVIEW).indexOf('resolved on') + 1;
  if (sheet.getLastRow() > 1) {
    sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).createFilter()
      .setColumnFilterCriteria(col, SpreadsheetApp.newFilterCriteria().whenCellEmpty().build());
  }
  ss_().setActiveSheet(sheet);
}

function getFinishClients() {
  return table_(TAB.CLIENTS).rows().filter(c => c.code && String(c.status) !== 'Finished')
    .map(c => ({ code: normCode(c.code), name: String(c['client name']) }));
}

function getClientSummary(code) {
  const rows = table_(TAB.STUDENTS).rows().filter(r => normCode(r.client) === normCode(code));
  return {
    students: rows.length,
    reports: rows.filter(r => r['PDF link']).length,
    missing: rows.filter(r => !r['PDF link']).map(r => String(r.name) || '(no name)')
  };
}

function finishClient(code, typed, deletePdfs) {
  const want = normCode(code);
  if (!want || normCode(typed) !== want) throw new Error('The code you typed does not match.');
  return withLock_(() => {
    const client = activeClient_(want);
    if (!client) throw new Error('That client is not active.');
    const mine = r => normCode(r.client) === want;
    // Close the client first, so nothing new arrives even if a later step fails.
    table_(TAB.CLIENTS).set(client._row, { status: 'Finished' });
    const students = table_(TAB.STUDENTS).remove(mine);
    Object.keys(TESTS).forEach(t => table_(TESTS[t].log).remove(mine));
    table_(TAB.REVIEW).remove(mine);
    table_(TAB.JOBS).rows().filter(mine).forEach(j => {
      if (j.status === 'Queued' || j.status === 'Rendering') finishJob_(j.job_id, 'Failed', 'Client finished.');
      else deleteJobFile_(j.job_id);
    });
    if (want === 'LEGACY') {
      const sheet = legacySheet_();
      const n = sheet.getLastRow() - 1;
      if (n > 0) {
        if (sheet.getMaxRows() - 1 <= n) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
        sheet.deleteRows(2, n);
      }
    }
    table_(TAB.LOG).append({ date: new Date(), action: 'Finish client', client: want, 'rows affected': students,
      by: Session.getActiveUser().getEmail() });
    if (deletePdfs && client['Drive folder ID']) {
      try {
        DriveApp.getFolderById(String(client['Drive folder ID'])).setTrashed(true);
        table_(TAB.CLIENTS).set(client._row, { 'Drive folder ID': '' });
      } catch (e) {
        throw new Error('Rows were deleted but the PDF folder could not be moved to the bin. Remove it in Drive.');
      }
    }
    return { students: students, pdfsDeleted: !!deletePdfs };
  });
}

function setUpTabs() {
  withLock_(() => {
    Object.keys(TAB).forEach(k => ensureTab_(TAB[k]));
    const clients = table_(TAB.CLIENTS);
    const max = clients.sheet.getMaxRows() - 1;
    const box = SpreadsheetApp.newDataValidation().requireCheckbox().build();
    ['RIASEC', 'OCEAN', 'WV'].forEach(h =>
      clients.sheet.getRange(2, clients.headers.indexOf(h) + 1, max).setDataValidation(box));
    clients.sheet.getRange(2, clients.headers.indexOf('status') + 1, max).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(['Active', 'Finished'], true).build());
    if (!clientRecord_('LEGACY')) {
      // No client name, so no "School" line is printed on these reports.
      clients.append({ code: 'LEGACY', 'client name': '', RIASEC: true, OCEAN: false, WV: false, status: 'Active',
        created: new Date() });
    }
    const interp = table_(TAB.INTERP);
    if (interp.sheet.getLastRow() < 2) CONTENT_SEED.interpretations.forEach(r => interp.append(r));
    const careers = table_(TAB.CAREERS);
    if (careers.sheet.getLastRow() < 2) {
      CONTENT_SEED.careermap.forEach(r => careers.append({ type: r.type, key: r.key, careers: r.careers.join('\n') }));
    }
    folder_('REPORTS_FOLDER_ID', 'Reports');
    folder_('JOBS_FOLDER_ID', 'Jobs');
  });
  ss_().toast('Tabs are ready.');
}

function ensureTab_(name) {
  let sheet = ss_().getSheetByName(name);
  if (!sheet) sheet = ss_().insertSheet(name, ss_().getSheets().length); // after the original first tab
  const want = headers_(name);
  const have = sheet.getLastColumn() ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String) : [];
  const missing = want.filter(h => have.indexOf(h) === -1);
  if (missing.length) {
    const need = have.length + missing.length - sheet.getMaxColumns();
    if (need > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), need);
    sheet.getRange(1, have.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
  }
  sheet.setFrozenRows(1);
}

function settingsReport_() {
  const missing = ['RENDER_KEY', 'GITHUB_TOKEN', 'RENDERER_REPO'].filter(k => !props_().getProperty(k));
  const tabs = Object.keys(TAB).map(k => TAB[k]).filter(n => !ss_().getSheetByName(n));
  return [
    missing.length ? 'Missing Script Properties: ' + missing.join(', ') : 'All Script Properties are set.',
    tabs.length ? 'Missing tabs: ' + tabs.join(', ') : 'All tabs are present.'
  ].join('\n');
}
function checkSettings() { SpreadsheetApp.getUi().alert(settingsReport_()); }

function createRenderKey() {
  const ui = SpreadsheetApp.getUi();
  if (props_().getProperty('RENDER_KEY') &&
      ui.alert('A render key already exists. Replace it? You must then update the GitHub secret too.',
        ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  props_().setProperty('RENDER_KEY', key);
  ui.alert('Saved as the RENDER_KEY Script Property. Copy it into the GitHub secret RENDER_KEY now:\n\n' + key);
}
