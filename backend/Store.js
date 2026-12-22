/** Sheet access and the submit / merge rules. Columns are always found by header name. */
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function sheetByName_(name) {
  const s = ss_().getSheetByName(name);
  if (!s) throw new Error('Missing tab "' + name + '". Run Career Reports > Admin > Set up tabs.');
  return s;
}

/** Text is written with a leading apostrophe so Sheets never treats it as a formula, number or date. */
function cell_(v) {
  if (v === undefined || v === null) return '';
  return typeof v === 'string' && v !== '' ? "'" + v : v;
}

function table_(name) {
  const sheet = sheetByName_(name);
  const width = Math.max(sheet.getLastColumn(), 1);
  const headers = sheet.getRange(1, 1, 1, width).getValues()[0].map(String);
  return {
    sheet: sheet,
    headers: headers,
    rows: function () {
      const n = sheet.getLastRow() - 1;
      if (n < 1) return [];
      return sheet.getRange(2, 1, n, headers.length).getValues().map((v, i) => {
        const o = { _row: i + 2 };
        headers.forEach((h, j) => { o[h] = v[j]; });
        return o;
      });
    },
    append: function (obj) {
      sheet.appendRow(headers.map(h => cell_(obj[h])));
      return sheet.getLastRow();
    },
    /** One row as an object. */
    get: function (row) {
      const v = sheet.getRange(row, 1, 1, headers.length).getValues()[0];
      const o = { _row: row };
      headers.forEach((h, j) => { o[h] = v[j]; });
      return o;
    },
    /** Every row, but only the named columns, which must sit side by side. Much less to read than rows(). */
    slim: function (names) {
      const n = sheet.getLastRow() - 1;
      const cols = names.map(k => headers.indexOf(k));
      const first = Math.min.apply(null, cols), last = Math.max.apply(null, cols);
      if (first < 0) throw new Error('Missing column in "' + name + '": ' + names[cols.indexOf(-1)]);
      if (n < 1) return [];
      return sheet.getRange(2, first + 1, n, last - first + 1).getValues().map((v, i) => {
        const o = { _row: i + 2 };
        names.forEach((k, j) => { o[k] = v[cols[j] - first]; });
        return o;
      });
    },
    /** Writes only the given columns; neighbouring columns go in one call. */
    set: function (row, obj) {
      const cols = Object.keys(obj).filter(k => headers.indexOf(k) !== -1)
        .map(k => ({ c: headers.indexOf(k) + 1, v: cell_(obj[k]) })).sort((a, b) => a.c - b.c);
      for (let i = 0; i < cols.length;) {
        let j = i + 1;
        while (j < cols.length && cols[j].c === cols[j - 1].c + 1) j++;
        sheet.getRange(row, cols[i].c, 1, j - i).setValues([cols.slice(i, j).map(x => x.v)]);
        i = j;
      }
    },
    /** Deletes matching rows (bottom up) and returns how many. */
    remove: function (pred) {
      const hit = this.rows().filter(pred);
      // Sheets refuses to delete every unfrozen row, so keep a spare one.
      if (hit.length && sheet.getMaxRows() - 1 <= hit.length) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
      for (let i = hit.length - 1; i >= 0; i--) sheet.deleteRow(hit[i]._row);
      return hit.length;
    }
  };
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}

function clientRecord_(code) {
  if (!ss_().getSheetByName(TAB.CLIENTS)) return null;
  const want = normCode(code);
  return table_(TAB.CLIENTS).rows().filter(r => want && normCode(r.code) === want)[0] || null;
}

function activeClient_(code) {
  const c = clientRecord_(code);
  return c && String(c.status).trim() !== 'Finished' ? c : null;
}

function findStudent_(client, email) {
  if (!email) return null;
  const t = table_(TAB.STUDENTS);
  const hit = t.slim(['client', 'email'])
    .filter(r => normEmail(r.email) === email && normCode(r.client) === client)[0];
  return hit ? t.get(hit._row) : null;
}

/** Reads only the sid column of this test's log, to keep the lock short when a whole class finishes. */
function seenSid_(test, sid) {
  const sheet = sheetByName_(TESTS[test].log);
  const n = sheet.getLastRow() - 1;
  if (n < 1) return false;
  const col = headers_(TESTS[test].log).indexOf('sid') + 1;
  return sheet.getRange(2, col, n, 1).getValues().some(r => String(r[0]) === sid);
}

function addReview_(client, a, b, reason) {
  const t = table_(TAB.REVIEW);
  const dup = t.rows().some(r => !r['resolved on'] && r.reason === reason &&
    String(r['row A id']) === String(a['row id']) && String(r['row B id']) === String(b ? b['row id'] : ''));
  if (dup) return;
  t.append({ client: client, 'row A email': a.email, 'row A name': a.name, 'row B email': b ? b.email : '',
    'row B name': b ? b.name : '', reason: reason, 'row A id': String(a['row id']), 'row B id': b ? String(b['row id']) : '' });
  const row = t.sheet.getLastRow();
  ['Merge', 'Keep apart'].forEach(h => {
    t.sheet.getRange(row, t.headers.indexOf(h) + 1)
      .setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
  });
}

/**
 * Store one validated submission. Call inside a lock.
 * sub: { test, client, sid, details, answers, pageScores, when }
 */
function saveSubmission_(sub) {
  const cfg = TESTS[sub.test], d = sub.details;
  if (seenSid_(sub.test, sub.sid)) return { ok: true, dup: true };
  const scores = scoreTest(sub.test, sub.answers);
  const mismatch = !!sub.pageScores && cfg.order.some(k =>
    sub.pageScores[k] !== undefined && sub.pageScores[k] !== '' && Number(sub.pageScores[k]) !== scores[k]);
  const now = sub.when || new Date();

  const log = { timestamp: now, sid: sub.sid, client: sub.client, email: d.email, name: d.name };
  sub.answers.forEach((a, i) => { log['q' + (i + 1)] = a; });
  cfg.order.forEach(k => { log[cfg.column(k)] = scores[k]; });
  table_(cfg.log).append(log);

  const block = {};
  cfg.order.forEach(k => { block[cfg.column(k)] = scores[k]; });
  block[cfg.date] = now;
  Object.assign(block, sub.extra || {});
  if (sub.test === 'RIASEC') Object.assign(block, riasecCode(scores));

  const students = table_(TAB.STUDENTS);
  let row = findStudent_(sub.client, d.email);
  if (row) {
    const patch = Object.assign({ 'last updated': now }, block);
    ['name'].concat(DETAIL_FIELDS).forEach(k => { if (row[k] === '' && d[k]) patch[k] = d[k]; });
    students.set(row._row, patch);
  } else {
    row = Object.assign({ client: sub.client, 'first seen': now, 'last updated': now, 'row id': Utilities.getUuid() }, d, block);
    // Imported rows have no email, so there is nothing to tell them apart by: only flag real email clashes.
    const alike = d.email ? students.slim(['client', 'email', 'name'])
      .filter(r => normCode(r.client) === sub.client && normEmail(r.email) && similarName(r.name, d.name)) : [];
    students.append(row);
    alike.forEach(r => addReview_(sub.client, students.get(r._row), row, 'Similar name, different email'));
  }
  if (mismatch) addReview_(sub.client, row, null, sub.test + ' score mismatch (backend score stored)');
  return { ok: true };
}

/** Act on a ticked Merge / Keep apart box in Review. */
function resolveReview_(rowNumber) {
  const review = table_(TAB.REVIEW);
  const r = review.rows().filter(x => x._row === rowNumber)[0];
  if (!r || r['resolved on']) return;
  const merge = r.Merge === true, keep = r['Keep apart'] === true;
  if (merge === keep) return; // neither, or both: wait for a clear choice
  if (merge && r['row B id']) {
    const students = table_(TAB.STUDENTS);
    const ids = [String(r['row A id']), String(r['row B id'])];
    const pair = students.rows().filter(s => ids.indexOf(String(s['row id'])) !== -1);
    if (pair.length === 2) {
      pair.sort((a, b) => time_(a['first seen']) - time_(b['first seen']) || a._row - b._row);
      const older = pair[0], newer = pair[1], patch = {};
      Object.keys(TESTS).forEach(t => {
        const date = TESTS[t].date;
        if (!hasScores(newer, t) || (hasScores(older, t) && time_(older[date]) > time_(newer[date]))) return;
        testColumns_(t).concat(date, t === 'RIASEC' ? ['code', 'tie'] : []).forEach(c => { patch[c] = newer[c]; });
      });
      ['name', 'email'].concat(DETAIL_FIELDS).forEach(k => { if (older[k] === '' && newer[k] !== '') patch[k] = newer[k]; });
      patch['last updated'] = new Date();
      students.set(older._row, patch);
      students.remove(s => String(s['row id']) === String(newer['row id']));
    }
  }
  review.set(rowNumber, { 'resolved on': new Date() });
}

function time_(v) { const t = v ? new Date(v).getTime() : 0; return isNaN(t) ? 0 : t; }

function onEdit(e) {
  if (!e || !e.range) return;
  const sheet = e.range.getSheet();
  if (sheet.getName() !== TAB.REVIEW) return;
  const first = e.range.getRow(), last = first + e.range.getNumRows() - 1;
  withLock_(() => {
    for (let r = last; r >= Math.max(first, 2); r--) resolveReview_(r);
  });
}
