/** Copy the rows the old page saved into Students under client LEGACY. Safe to run again. */
function importLegacyRows() {
  const n = withLock_(() => {
    if (!activeClient_('LEGACY')) throw new Error('Run Set up tabs first (the LEGACY client must be Active).');
    const sheet = legacySheet_();
    if (sheet.getLastRow() < 2) return 0;
    const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
    const headers = values.shift().map(String);
    let count = 0;
    values.forEach(v => {
      const o = {};
      headers.forEach((h, i) => { o[h] = v[i]; });
      const answers = readAnswers('RIASEC', o);
      if (!SID_OK.test(String(o.sid)) || !answers) return;
      const res = saveSubmission_({ test: 'RIASEC', client: 'LEGACY', sid: String(o.sid), answers: answers,
        details: cleanDetails({ name: o.name, grade: o['class'] }), when: o.Timestamp || new Date() });
      if (!res.dup) count++;
    });
    table_(TAB.LOG).append({ date: new Date(), action: 'Import RIASEC rows', client: 'LEGACY', 'rows affected': count,
      by: Session.getActiveUser().getEmail() });
    return count;
  });
  ss_().toast('Imported ' + n + ' row(s).');
  return n;
}
