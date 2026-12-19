/** Web app entry point. Public actions: lookup, submit (and the old no-action RIASEC payload). */
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    switch (data.action) {
      case 'lookup': return json_(lookup_(data));
      case 'submit': return json_(submit_(data));
      case 'job': case 'upload': case 'done': case 'failed': return json_(renderer_(data));
      case undefined: return json_(legacySubmit_(data));
      default: return json_({ ok: false, error: 'unknown action' });
    }
  } catch (err) {
    console.error(err && err.name ? String(err.name) : 'error'); // never log the payload
    return json_({ ok: false, error: 'server error' });
  }
}

// Opening the web app URL only confirms it's live. It never returns any student data.
function doGet() { return json_({ ok: true, msg: 'Career Horizons endpoint is live' }); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Returns found + first name only. Never anything else about the student. */
function lookup_(data) {
  if (!activeClient_(data.client)) return { ok: true, clientValid: false, found: false, firstName: '' };
  const row = findStudent_(normCode(data.client), normEmail(data.email));
  return { ok: true, clientValid: true, found: !!row, firstName: row ? String(row.name).trim().split(/\s+/)[0] : '' };
}

function submit_(data) {
  const test = String(data.test || '');
  if (!Object.prototype.hasOwnProperty.call(TESTS, test)) return { ok: false, error: 'unknown test' };
  if (!SID_OK.test(String(data.sid || ''))) return { ok: false, error: 'bad sid' };
  const details = cleanDetails(data);
  if (!EMAIL_OK.test(details.email)) return { ok: false, error: 'bad email' };
  const answers = readAnswers(test, data);
  if (!answers) return { ok: false, error: 'answers incomplete' };
  return withLock_(() => {
    if (!activeClient_(data.client)) return { ok: false, error: 'client closed' };
    if (!details.name && !findStudent_(normCode(data.client), details.email)) return { ok: false, error: 'name missing' };
    return saveSubmission_({ test: test, client: normCode(data.client), sid: String(data.sid), details: details,
      answers: answers, pageScores: data });
  });
}
