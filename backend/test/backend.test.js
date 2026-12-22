/* The plan's test-plan cases, run against the real backend files. Fictional data only. */
const test = require('node:test');
const assert = require('node:assert');
const { makeEnv } = require('./fake_gas');

const KEY = 'k'.repeat(64);
const N = { RIASEC: 42, OCEAN: 25, WV: 32 };
let n = 0;
const sid = () => 'sid-test-' + String(++n).padStart(6, '0');

function setup() {
  const env = makeEnv({ properties: { RENDER_KEY: KEY, GITHUB_TOKEN: 'placeholder', RENDERER_REPO: 'example/renderer' } });
  env.call('setUpTabs');
  ['TEST-A', 'TEST-B'].forEach(code => env.sheet('Clients').appendRow([code, 'Demo School ' + code.slice(-1), true, true, true, '', 'Active', '']));
  return env;
}
function payload(testName, extra = {}, value = 3) {
  const p = { action: 'submit', test: testName, client: 'TEST-A', sid: sid(), name: 'Sam Example', email: 'sam@example.com', ...extra };
  for (let i = 1; i <= N[testName]; i++) if (p['q' + i] === undefined) p['q' + i] = value;
  return p;
}
const students = env => env.sheet('Students').objects();
const reviews = env => env.sheet('Review').objects();

test('set up tabs creates every tab, LEGACY client and the content seed; running twice adds nothing', () => {
  const env = setup();
  env.call('setUpTabs');
  ['Clients', 'Students', 'Log_RIASEC', 'Log_OCEAN', 'Log_WV', 'Review', 'Interpretations', 'CareerMap', 'Jobs', 'Log']
    .forEach(t => assert.ok(env.sheet(t), t));
  assert.strictEqual(env.sheet('Interpretations').objects().length, 57);
  assert.strictEqual(env.sheet('CareerMap').objects().length, 28);
  assert.strictEqual(env.sheet('Clients').objects().filter(c => c.code === 'LEGACY').length, 1);
  assert.strictEqual(env.sheets[0].name, 'Sheet1', 'the original first tab stays first');
});

test('same student, RIASEC then OCEAN, fills one row', () => {
  const env = setup();
  assert.ok(env.post(payload('RIASEC', { phone: '+971 50 000 0000', age: '16', grade: 'Year 11', hobbies: 'Chess', dream: 'Fly' })).ok);
  assert.ok(env.post(payload('OCEAN')).ok);
  const rows = students(env);
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].R, 21);
  assert.strictEqual(rows[0]['OCEAN O'], 15);
  assert.strictEqual(rows[0].phone, '+971 50 000 0000', 'phone stays text');
});

test('email in capitals with spaces matches the same row, and blank details never erase filled ones', () => {
  const env = setup();
  env.post(payload('RIASEC', { dream: 'Fly' }));
  env.post(payload('OCEAN', { email: '  SAM@Example.COM ', dream: '' }));
  assert.strictEqual(students(env).length, 1);
  assert.strictEqual(students(env)[0].dream, 'Fly');
});

test('same email under two clients gives two rows', () => {
  const env = setup();
  env.post(payload('RIASEC'));
  env.post(payload('RIASEC', { client: 'test-b' }));
  assert.deepStrictEqual(students(env).map(s => s.client), ['TEST-A', 'TEST-B']);
  assert.strictEqual(reviews(env).length, 0);
});

test('same or near-identical name with a different email: two rows and one Review entry', () => {
  for (const second of ['Sam Example', '  sam   EXAMPLE ', 'Sam Exampel']) {
    const env = setup();
    env.post(payload('RIASEC'));
    env.post(payload('OCEAN', { name: second, email: 'sam.other@example.com' }));
    assert.strictEqual(students(env).length, 2, second);
    assert.strictEqual(reviews(env).length, 1, second);
  }
  const env = setup();
  env.post(payload('RIASEC'));
  env.post(payload('OCEAN', { name: 'Priya Testwell', email: 'priya@example.com' }));
  assert.strictEqual(reviews(env).length, 0);
});

test('retake replaces that block only', () => {
  const env = setup();
  env.post(payload('RIASEC', {}, 2));
  env.post(payload('OCEAN', {}, 4));
  env.post(payload('RIASEC', {}, 5));
  const [row] = students(env);
  assert.strictEqual(row.R, 35);
  assert.strictEqual(row['OCEAN O'], 20);
});

test('same sid twice saves once', () => {
  const env = setup();
  const p = payload('WV');
  assert.ok(env.post(p).ok);
  assert.deepStrictEqual(env.post(p), { ok: true, dup: true });
  assert.strictEqual(env.sheet('Log_WV').objects().length, 1);
});

test('Work Values items are interleaved: item i belongs to value (i-1) mod 8', () => {
  const env = setup();
  const answers = {};
  for (let i = 1; i <= 32; i++) answers['q' + i] = (i - 1) % 8 === 0 ? 5 : 1;
  env.post(payload('WV', answers));
  const [row] = students(env);
  assert.strictEqual(row.Purpose, 20);
  assert.strictEqual(row.Autonomy, 4);
  assert.strictEqual(row.Entrepreneurship, 4);
});

test('RIASEC tie for third uses the fixed order and fills tie', () => {
  const env = setup();
  env.post(payload('RIASEC'));
  const [row] = students(env);
  assert.strictEqual(row.code, 'RIA');
  assert.strictEqual(row.tie, 'R/I/A/S/E/C');
});

test('page scores that differ are replaced by backend scores and noted in Review', () => {
  const env = setup();
  env.post(payload('RIASEC', { R: 35, I: 21 }));
  assert.strictEqual(students(env)[0].R, 21);
  assert.match(reviews(env)[0].reason, /score mismatch/);
});

test('bad input is refused and nothing is saved', () => {
  const env = setup();
  const bad = [
    payload('RIASEC', { client: 'NOPE' }), payload('RIASEC', { client: '' }), payload('RIASEC', { q3: 6 }),
    payload('RIASEC', { q3: '' }), payload('OCEAN', { q26: 3 }), payload('RIASEC', { email: 'not-an-email' }),
    payload('RIASEC', { sid: 'x' }), { ...payload('RIASEC'), test: 'constructor' }
  ];
  bad.forEach(p => assert.strictEqual(env.post(p).ok, false));
  assert.strictEqual(env.post('not json').ok, false);
  assert.strictEqual(students(env).length, 0);
});

test('lookup returns only clientValid, found and first name', () => {
  const env = setup();
  env.post(payload('RIASEC', { phone: '123', dream: 'secret', age: '16' }));
  assert.deepStrictEqual(env.post({ action: 'lookup', client: 'test-a', email: 'SAM@example.com' }),
    { ok: true, clientValid: true, found: true, firstName: 'Sam' });
  assert.deepStrictEqual(env.post({ action: 'lookup', client: 'TEST-B', email: 'sam@example.com' }),
    { ok: true, clientValid: true, found: false, firstName: '' });
  assert.strictEqual(env.post({ action: 'lookup', client: 'NOPE', email: 'sam@example.com' }).clientValid, false);
});

test('detail limits are enforced', () => {
  const env = setup();
  env.post(payload('RIASEC', { dream: 'x'.repeat(900), age: '99', hobbies: 'y'.repeat(300), name: '=HYPERLINK("x")' }));
  const [row] = students(env);
  assert.strictEqual(row.dream.length, 600);
  assert.strictEqual(row.hobbies.length, 200);
  assert.strictEqual(row.age, '');
  assert.strictEqual(row.name, '=HYPERLINK("x")', 'stored as text, not a formula');
});

function legacyPayload(extra = {}) {
  const p = { sid: sid(), name: 'Lee Sample', class: '11B', studentId: 'S-1', R: 21, I: 21, A: 21, S: 21, E: 21, C: 21, code: 'RIA', tie: '', ...extra };
  for (let i = 1; i <= 42; i++) p['q' + i] = 3;
  return p;
}

test('old RIASEC payload saves to Students under LEGACY and nowhere else', () => {
  const env = setup();
  const p = legacyPayload();
  assert.ok(env.post(p).ok);
  assert.ok(env.post(p).dup);
  const [row] = students(env);
  assert.strictEqual(students(env).length, 1);
  assert.strictEqual(row.client, 'LEGACY');
  assert.strictEqual(row.grade, '11B');
  assert.strictEqual(row['student ID'], 'S-1');
  assert.strictEqual(env.sheets[0].objects().length, 0, 'the original tab is not written');
});

test('the Sheet works with Sheet1 deleted: submit, Word download, mark downloaded', () => {
  const env = setup();
  env.sheets.shift();
  const tabs = env.sheets.length;
  env.post(payload('RIASEC'));
  assert.ok(env.post(legacyPayload()).ok);
  const rows = env.call('getRows');
  assert.strictEqual(rows.length, 1, 'only LEGACY students');
  assert.strictEqual(rows[0].name, 'Lee Sample');
  assert.strictEqual(rows[0]['class'], '11B');
  assert.strictEqual(rows[0].studentId, 'S-1');
  assert.strictEqual(rows[0].R, 21);
  env.call('markDownloaded', [rows[0].sid]);
  assert.ok(env.call('getRows')[0]['Report downloaded']);
  assert.strictEqual(env.sheets.length, tabs, 'no tab is created');
});

test('old Sheets without the new Students columns get them on demand', () => {
  const env = setup();
  const sheet = env.sheet('Students');
  sheet.cells[0] = sheet.cells[0].filter(h => h !== 'student ID' && h !== 'Report downloaded');
  assert.ok(env.post(legacyPayload()).ok);
  env.call('markDownloaded', [env.call('getRows')[0].sid]);
  assert.strictEqual(env.call('getRows')[0].studentId, 'S-1');
  assert.ok(env.call('getRows')[0]['Report downloaded']);
});

test('old payload is refused, not lost silently, when LEGACY is missing', () => {
  const env = makeEnv();
  assert.strictEqual(env.post(legacyPayload()).ok, false);
});

function tick(env, column) {
  const sheet = env.sheet('Review');
  sheet.getRange(2, sheet.cells[0].indexOf(column) + 1).setValue(true);
  env.run(`onEdit({ range: ss_().getSheetByName('Review').getRange(2, 7) })`);
}

test('Merge moves the newer test blocks into the older row and keeps its email', () => {
  const env = setup();
  env.post(payload('RIASEC'));
  env.post(payload('OCEAN', { email: 'sam2@example.com', dream: 'Fly' }));
  tick(env, 'Merge');
  const rows = students(env);
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].email, 'sam@example.com');
  assert.strictEqual(rows[0]['OCEAN O'], 15);
  assert.strictEqual(rows[0].R, 21);
  assert.strictEqual(rows[0].dream, 'Fly');
  assert.ok(reviews(env)[0]['resolved on']);
});

test('Keep apart leaves both rows and marks it resolved', () => {
  const env = setup();
  env.post(payload('RIASEC'));
  env.post(payload('OCEAN', { email: 'sam2@example.com' }));
  tick(env, 'Keep apart');
  assert.strictEqual(students(env).length, 2);
  assert.ok(reviews(env)[0]['resolved on']);
});

function job(env) {
  env.post(payload('RIASEC'));
  env.post(payload('OCEAN'));
  env.post(payload('RIASEC', { name: 'Priya Testwell', email: 'priya@example.com' }));
  const ids = students(env).map(s => s['row id']);
  return env.call('createJobs', ids.map(id => ({ id, tests: ['RIASEC', 'OCEAN', 'WV'] })));
}

test('selector greys out missing tests and pre-ticks bought ones', () => {
  const env = setup();
  env.post(payload('RIASEC'));
  const sel = env.call('getSelection', 'TEST-A');
  assert.deepStrictEqual(sel.students[0].has, { RIASEC: true, OCEAN: false, WV: false });
  assert.deepStrictEqual(sel.students[0].ticked, { RIASEC: true, OCEAN: false, WV: false });
});

test('a job carries only scored tests, the Sheet content, and dispatches the workflow', () => {
  const env = setup();
  const made = job(env);
  assert.strictEqual(made.jobs.length, 1);
  assert.match(env.fetched[0].url, /repos\/example\/renderer\/actions\/workflows\/render\.yml\/dispatches$/);
  assert.deepStrictEqual(JSON.parse(env.fetched[0].opts.payload), { ref: 'main', inputs: { job_id: made.jobs[0].job_id } });
  const got = env.post({ action: 'job', job_id: made.jobs[0].job_id, key: KEY });
  assert.ok(got.ok);
  assert.deepStrictEqual(got.job.students.map(s => s.tests), [['RIASEC', 'OCEAN'], ['RIASEC']]);
  assert.strictEqual(got.job.students[1].scores.OCEAN, undefined);
  assert.strictEqual(got.job.interpretations.length, 57);
  assert.strictEqual(got.job.folderId, undefined);
  assert.strictEqual(env.sheet('Jobs').objects()[0].status, 'Rendering');
});

test('students with nothing ticked are skipped', () => {
  const env = setup();
  env.post(payload('RIASEC'));
  const made = env.call('createJobs', [{ id: students(env)[0]['row id'], tests: ['WV'] }]);
  assert.deepStrictEqual(made, { jobs: [], skipped: ['Sam Example'] });
});

test('renderer actions need the right key', () => {
  const env = setup();
  const id = job(env).jobs[0].job_id;
  for (const key of [undefined, '', 'wrong', 'k'.repeat(63) + 'x']) {
    for (const action of ['job', 'upload', 'done', 'failed']) {
      assert.deepStrictEqual(env.post({ action, job_id: id, key }), { ok: false, error: 'not allowed' });
    }
  }
  assert.strictEqual(env.sheet('Jobs').objects()[0].status, 'Queued');
});

test('uploads fill the row and job links; done deletes the job file', () => {
  const env = setup();
  const id = job(env).jobs[0].job_id;
  const got = env.post({ action: 'job', job_id: id, key: KEY }).job;
  const up = (kind, name, ref) => env.post({ action: 'upload', job_id: id, key: KEY, kind, name, ref,
    b64: Buffer.from('%PDF').toString('base64') });
  assert.ok(up('pdf', 'a.pdf', got.students[0].ref).ok);
  assert.ok(up('pdf', 'a.pdf', got.students[0].ref).ok, 'retry replaces');
  assert.ok(up('pdf', 'b.pdf', got.students[1].ref).ok);
  assert.strictEqual(up('pdf', 'c.pdf', 'someone-else').ok, false);
  assert.ok(up('zip', 'batch.zip').ok);
  assert.ok(up('zip', 'batch.zip').ok);
  assert.ok(up('merged', 'batch-merged.pdf').ok);
  assert.ok(env.post({ action: 'done', job_id: id, key: KEY }).ok);
  const [j] = env.call('getJobStatus', [id]);
  assert.strictEqual(j.status, 'Done');
  assert.strictEqual(j.message, '2 of 2 PDFs saved');
  assert.strictEqual(j.zip.length, 1);
  assert.strictEqual(j.merged.length, 1);
  assert.ok(students(env).every(s => s['PDF link'] && s['made on']));
  assert.strictEqual(students(env)[0]['tests included'], 'RIASEC, OCEAN');
  const jobFile = [...env.files.values()].find(f => f.name.startsWith('job-'));
  assert.ok(jobFile.trashed);
  assert.strictEqual(jobFile.bytes.toString(), '{}');
  const pdf = [...env.files.values()].find(f => f.name === 'batch.zip' && !f.trashed);
  assert.match(pdf.parent.path(), /^Reports\/Demo School A\/\d{4}-\d\d-\d\d \d{4}$/);
  assert.strictEqual(env.post({ action: 'job', job_id: id, key: KEY }).ok, false, 'closed job cannot be re-read');
  assert.ok(!JSON.stringify(env.sheet('Jobs').objects()).match(/Sam|Priya|@/), 'Jobs tab has no personal data');
});

test('failed run and refused dispatch mark the job Failed and delete the job file', () => {
  const env = setup();
  const id = job(env).jobs[0].job_id;
  env.post({ action: 'failed', job_id: id, key: KEY, message: 'render: ValueError' });
  assert.strictEqual(env.sheet('Jobs').objects()[0].status, 'Failed');
  env.githubStatus = 401;
  env.call('createJobs', [{ id: students(env)[0]['row id'], tests: ['RIASEC'] }]);
  assert.strictEqual(env.sheet('Jobs').objects()[1].status, 'Failed');
  assert.match(env.sheet('Jobs').objects()[1].message, /HTTP 401/);
  assert.ok([...env.files.values()].filter(f => f.name.startsWith('job-')).every(f => f.trashed));
});

test('Finish client removes TEST-A everywhere, leaves TEST-B, and blocks the old link', () => {
  const env = setup();
  env.post(payload('RIASEC', { client: 'TEST-B', email: 'bee@example.com', name: 'Bee Keeper' }));
  env.post(payload('OCEAN', { email: 'sam2@example.com' }));
  const id = job(env).jobs.find(j => j.client === 'TEST-A').job_id;
  const got = env.post({ action: 'job', job_id: id, key: KEY }).job;
  assert.ok(env.post({ action: 'upload', job_id: id, key: KEY, kind: 'pdf', name: 'a.pdf', ref: got.students[0].ref, b64: 'JVBERg==' }).ok);
  assert.strictEqual(env.call('getClientSummary', 'TEST-A').reports, 1);
  assert.throws(() => env.call('finishClient', 'TEST-A', 'TEST-B', true), /does not match/);
  const res = env.call('finishClient', 'TEST-A', 'test-a', true);
  assert.ok(res.students >= 2);
  for (const tab of ['Students', 'Log_RIASEC', 'Log_OCEAN', 'Log_WV', 'Review']) {
    assert.ok(env.sheet(tab).objects().every(r => r.client !== 'TEST-A'), tab);
  }
  assert.strictEqual(students(env).length, 1);
  assert.ok([...env.files.values()].filter(f => f.name === 'a.pdf').every(f => f.isTrashed()));
  const live = [...env.files.values()].filter(f => f.name.startsWith('job-') && !f.trashed);
  assert.deepStrictEqual(live.map(f => JSON.parse(f.bytes).client.code), ['TEST-B'], 'only TEST-B still has a job file');
  assert.strictEqual(env.post(payload('RIASEC')).ok, false);
  assert.strictEqual(env.post({ action: 'lookup', client: 'TEST-A', email: 'sam@example.com' }).clientValid, false);
  assert.strictEqual(env.post({ action: 'upload', job_id: id, key: KEY, kind: 'zip', name: 'z', b64: 'AA==' }).ok, false);
  const log = env.sheet('Log').objects().pop();
  assert.strictEqual(log.client, 'TEST-A');
  assert.ok(!JSON.stringify(log).match(/Sam|Priya/));
});

test('Finish client can keep the PDFs; finishing LEGACY removes the old-page students', () => {
  const env = setup();
  env.post(legacyPayload());
  env.call('finishClient', 'LEGACY', 'LEGACY', false);
  assert.strictEqual(students(env).length, 0);
  assert.strictEqual(env.post(legacyPayload()).ok, false);
});

test('a folder that cannot be opened is an error, not a silent second folder', () => {
  const env = setup();
  env.post(payload('RIASEC'));
  env.properties.set('JOBS_FOLDER_ID', 'not-shared-with-me');
  const before = env.folders.size;
  assert.throws(() => env.call('createJobs', [{ id: students(env)[0]['row id'], tests: ['RIASEC'] }]), /share the Reports and Jobs/);
  assert.strictEqual(env.properties.get('JOBS_FOLDER_ID'), 'not-shared-with-me');
  assert.ok(env.folders.size <= before + 2);
});

test('check settings and authorize', () => {
  const env = makeEnv();
  assert.match(env.call('settingsReport_'), /RENDER_KEY, GITHUB_TOKEN, RENDERER_REPO/);
  env.call('authorize');
});

test('a save stays cheap with 3,000 students in the Sheet, and touches only its own columns', () => {
  const env = setup();
  const sheet = env.sheet('Students'), head = sheet.cells[0];
  for (let i = 0; i < 3000; i++) {
    const o = { client: 'TEST-A', email: 's' + i + '@example.com', name: 'Zed' + i + ' Q' + i * 7, 'row id': 'r' + i, 'PDF link': 'keep' };
    sheet.cells.push(head.map(h => (o[h] === undefined ? '' : o[h])));
  }
  sheet.maxRows = 5000;
  let cells = 0, calls = 0;
  const real = sheet.getRange.bind(sheet);
  sheet.getRange = (r, c, nr = 1, nc = 1) => { calls++; cells += nr * nc; return real(r, c, nr, nc); };
  assert.ok(env.post(payload('OCEAN', { email: 's2999@example.com' })).ok);
  assert.ok(calls <= 12, 'calls: ' + calls);
  assert.ok(cells <= 7000, 'cells: ' + cells);
  const row = sheet.objects()[2999];
  assert.strictEqual(row['OCEAN O'], 15);
  assert.strictEqual(row['PDF link'], 'keep');
  assert.strictEqual(sheet.objects().length, 3000);
});

const asDoc = (p, at) => ({ name: 'projects/demo/databases/(default)/documents/submissions/' + p.sid, createTime: at || '2026-12-22T10:00:00Z',
  fields: { body: { stringValue: JSON.stringify(p) } } });

test('importing many at once gives the same Sheet as saving one by one', () => {
  const list = [payload('RIASEC', { dream: 'Fly' }, 2), payload('OCEAN', { email: 'SAM@example.com' }),
    payload('WV', { email: 'sam.other@example.com' }), payload('RIASEC', { client: 'TEST-B', R: 1 }),
    payload('RIASEC', {}, 5), payload('OCEAN', { name: 'Priya Testwell', email: 'priya@example.com', client: 'NOPE' })];
  const plain = env => ['Students', 'Review', 'Log_RIASEC', 'Log_OCEAN', 'Log_WV'].map(t => env.sheet(t).objects().map(o => {
    ['row id', 'row A id', 'row B id', 'timestamp', 'first seen', 'last updated', 'RIASEC date', 'OCEAN date', 'WV date'].forEach(k => delete o[k]);
    return o;
  }));
  const one = setup(), many = setup();
  // one student is already in the Sheet, the rest arrive together
  [one, many].forEach(env => env.post({ ...payload('WV'), sid: 'sid-already-there' }));
  list.forEach(p => one.post(p));
  many.call('importDocs_', list.map((p, i) => asDoc(p, '2026-12-22T10:00:0' + i + 'Z')));
  assert.deepStrictEqual(plain(many), plain(one));
  assert.strictEqual(plain(many)[0].length, 3);
  many.call('importDocs_', list.map(p => asDoc(p)));
  assert.deepStrictEqual(plain(many), plain(one), 'a second import changes nothing');
});

test('importWaiting: signs in, empties Firestore in batches, skips junk, and keeps entries if the Sheet fails', () => {
  const { privateKey, publicKey } = require('crypto').generateKeyPairSync('rsa', { modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const env = setup();
  assert.strictEqual(env.call('importWaiting'), 0, 'off without a key');
  env.properties.set('FIREBASE_KEY', JSON.stringify({ project_id: 'demo', client_email: 'x@example.com', private_key: privateKey }));
  let db = [];
  for (let i = 0; i < 700; i++) db.push(asDoc(payload('OCEAN', { name: 'Zed' + i * 7919 + 'Q', email: 's' + i + '@example.com' })));
  db.push({ name: 'junk', createTime: '2026-12-22T10:00:00Z', fields: { body: { stringValue: '{oops' } } });
  const reply = (code, o) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(o) });
  env.fetchHandler = (url, opts) => {
    if (url.includes('oauth2')) {
      const [h, b, sig] = opts.payload.assertion.split('.');
      assert.ok(require('crypto').verify('sha256', Buffer.from(h + '.' + b), publicKey, Buffer.from(sig, 'base64url')));
      return reply(200, { access_token: 't' });
    }
    assert.strictEqual(opts.headers.Authorization, 'Bearer t');
    if (url.includes(':commit')) {
      const gone = new Set(JSON.parse(opts.payload).writes.map(w => w.delete));
      db = db.filter(d => !gone.has(d.name));
      return reply(200, {});
    }
    return reply(200, db.length ? { documents: db.slice(0, 300) } : {});
  };
  const sheet = env.sheet('Students'), name = sheet.name;
  sheet.name = 'Gone';
  assert.throws(() => env.call('importWaiting'));
  assert.strictEqual(db.length, 701, 'nothing deleted when the Sheet could not be written');
  sheet.name = name;
  assert.strictEqual(env.call('importWaiting'), 701);
  assert.strictEqual(db.length, 0);
  assert.strictEqual(students(env).length, 700);
  assert.strictEqual(env.sheet('Log_OCEAN').objects().length, 700);
});
