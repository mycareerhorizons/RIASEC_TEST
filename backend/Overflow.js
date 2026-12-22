/**
 * Overflow: when the Sheet is too busy, the test page leaves a finished test in Firestore instead.
 * importWaiting runs every 5 minutes (a trigger the owner adds) and moves those tests into the Sheet.
 * Needs the Script Property FIREBASE_KEY: the whole service account JSON file. Without it, nothing here runs.
 */
const OVERFLOW_BATCH = 300;
const OVERFLOW_MS = 4 * 60 * 1000; // stop well before Google's 6-minute limit; the next run carries on

function firebaseKey_() {
  const raw = props_().getProperty('FIREBASE_KEY');
  if (!raw) return null;
  const key = JSON.parse(raw);
  if (!key.project_id || !key.client_email || !key.private_key) throw new Error('FIREBASE_KEY is not a service account file.');
  return key;
}

function firebaseToken_(key) {
  const b64 = x => Utilities.base64EncodeWebSafe(x).replace(/=+$/, '');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64(JSON.stringify({
    iss: key.client_email, scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', muteHttpExceptions: true,
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: unsigned + '.' + b64(Utilities.computeRsaSha256Signature(unsigned, key.private_key)) } });
  if (res.getResponseCode() !== 200) throw new Error('Firebase sign-in failed (' + res.getResponseCode() + ').');
  return JSON.parse(res.getContentText()).access_token;
}

function firestore_(token, path, body) {
  const opts = { method: body ? 'post' : 'get', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + token } };
  if (body) { opts.contentType = 'application/json'; opts.payload = JSON.stringify(body); }
  const res = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/' + path, opts);
  if (res.getResponseCode() !== 200) throw new Error('Firebase answered ' + res.getResponseCode() + '.');
  return JSON.parse(res.getContentText());
}

/** The 5-minute trigger. Returns how many finished tests it took out of Firestore. */
function importWaiting() {
  const key = firebaseKey_();
  if (!key) return 0;
  const db = 'projects/' + key.project_id + '/databases/(default)';
  const token = firebaseToken_(key), stopAt = Date.now() + OVERFLOW_MS;
  let total = 0;
  while (Date.now() < stopAt) {
    const docs = firestore_(token, db + '/documents/submissions?pageSize=' + OVERFLOW_BATCH).documents || [];
    if (!docs.length) break;
    importDocs_(docs);
    // Deleted only after they are safely in the Sheet. If this fails they come again, and the sid check skips them.
    firestore_(token, db + '/documents:commit', { writes: docs.map(d => ({ delete: d.name })) });
    total += docs.length;
    if (docs.length < OVERFLOW_BATCH) break;
  }
  return total;
}

function importDocs_(docs) {
  const subs = [];
  docs.forEach(d => {
    try {
      const sub = parseSubmission_(JSON.parse(d.fields.body.stringValue));
      if (sub.error) return;
      sub.when = new Date(d.createTime);
      subs.push(sub);
    } catch (e) { console.error('unreadable overflow entry skipped'); }
  });
  subs.sort((a, b) => a.when - b.when);
  if (subs.length) withLock_(() => saveMany_(subs));
}

/** Menu: fetch them now instead of waiting for the next run. */
function importWaitingNow() {
  const ui = SpreadsheetApp.getUi();
  if (!firebaseKey_()) { ui.alert('The Firebase overflow is not set up, so nothing can be waiting there.'); return; }
  ui.alert(importWaiting() + ' waiting result(s) fetched.');
}
