/** Report jobs: create, hand to the GitHub renderer, receive the finished files. */
function props_() { return PropertiesService.getScriptProperties(); }
function stamp_(fmt) { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), fmt); }

/** null only when the folder is in the bin. No access is an error: never silently start a second folder. */
function openFolder_(id) {
  let folder;
  try { folder = DriveApp.getFolderById(id); }
  catch (e) { throw new Error('Cannot open a Career Horizons Drive folder. Ask the Sheet owner to share the Reports and Jobs folders with you.'); }
  return folder.isTrashed() ? null : folder;
}

function folder_(propKey, name) {
  const id = props_().getProperty(propKey);
  const found = id ? openFolder_(id) : null;
  if (found) return found;
  const made = DriveApp.createFolder(name);
  props_().setProperty(propKey, made.getId());
  return made;
}

function clientFolder_(client) {
  const found = client['Drive folder ID'] ? openFolder_(String(client['Drive folder ID'])) : null;
  if (found) return found;
  const name = String(client['client name'] || '').trim() || normCode(client.code);
  const made = folder_('REPORTS_FOLDER_ID', 'Reports').createFolder(name);
  table_(TAB.CLIENTS).set(client._row, { 'Drive folder ID': made.getId() });
  return made;
}

/** The current Interpretations and CareerMap tabs travel with every job. */
function content_() {
  const read = name => ss_().getSheetByName(name) ? table_(name).rows() : [];
  return {
    interpretations: read(TAB.INTERP).map(r => ({ test: String(r.test), dimension: String(r.dimension),
      band: String(r.band), heading: String(r.heading), text: String(r.text) })),
    careermap: read(TAB.CAREERS).map(r => ({ type: String(r.type), key: String(r.key),
      careers: String(r.careers).split('\n').map(s => s.trim()).filter(Boolean) }))
  };
}

/** items: [{id: row id, tests: ['RIASEC', ...]}]. Makes one job per client. */
function createJobs(items) {
  const made = [], skipped = [];
  withLock_(() => {
    const students = table_(TAB.STUDENTS).rows();
    const byClient = {};
    (items || []).forEach(it => {
      const row = students.filter(s => String(s['row id']) === String(it.id))[0];
      if (!row) return;
      if (!cleanTests(row, it.tests).length) { skipped.push(String(row.name)); return; }
      const code = normCode(row.client);
      (byClient[code] = byClient[code] || []).push(jobStudent(row, it.tests));
    });
    Object.keys(byClient).forEach(code => {
      const client = activeClient_(code);
      if (!client) { byClient[code].forEach(s => skipped.push(s.name + ' (client not active)')); return; }
      const jobId = Utilities.getUuid();
      const parent = clientFolder_(client);
      let name = stamp_('yyyy-MM-dd HHmm'), n = 2;
      while (parent.getFoldersByName(name).hasNext()) name = stamp_('yyyy-MM-dd HHmm') + ' (' + (n++) + ')';
      const job = Object.assign({ job_id: jobId, client: { code: code, name: String(client['client name']) },
        date: stamp_('d MMMM yyyy'), students: byClient[code], folderId: parent.createFolder(name).getId() }, content_());
      const file = folder_('JOBS_FOLDER_ID', 'Jobs').createFile('job-' + jobId + '.json', JSON.stringify(job), 'application/json');
      props_().setProperty('JOB_' + jobId, file.getId());
      table_(TAB.JOBS).append({ job_id: jobId, client: code, students: job.students.length, status: 'Queued' });
      made.push({ job_id: jobId, client: code, count: job.students.length });
    });
  });
  made.forEach(j => dispatch_(j.job_id));
  return { jobs: made, skipped: skipped };
}

function dispatch_(jobId) {
  const repo = props_().getProperty('RENDERER_REPO'), token = props_().getProperty('GITHUB_TOKEN');
  let problem = !repo || !token ? 'Set GITHUB_TOKEN and RENDERER_REPO (Admin > Check settings).' : '';
  if (!problem) {
    try {
      const res = UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/actions/workflows/render.yml/dispatches', {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
        payload: JSON.stringify({ ref: 'main', inputs: { job_id: jobId } })
      });
      if (res.getResponseCode() >= 300) problem = 'GitHub refused to start the run (HTTP ' + res.getResponseCode() + ').';
    } catch (e) { problem = 'Could not reach GitHub.'; }
  }
  if (problem) withLock_(() => finishJob_(jobId, 'Failed', problem));
}

function jobRow_(jobId) { return table_(TAB.JOBS).rows().filter(r => String(r.job_id) === String(jobId))[0] || null; }

function jobFile_(jobId) {
  const id = props_().getProperty('JOB_' + jobId);
  return id ? DriveApp.getFileById(id) : null;
}

/** Empties the job file before trashing it, so no student data is left in the Drive bin. */
function deleteJobFile_(jobId) {
  const file = jobFile_(jobId);
  if (file) {
    file.setContent('{}'); // the data goes even if this account is not allowed to bin the file
    try { file.setTrashed(true); } catch (e) { console.error('empty job file left in Drive'); }
  }
  props_().deleteProperty('JOB_' + jobId);
  props_().deleteProperty('JOBN_' + jobId);
}

function finishJob_(jobId, status, message) {
  const row = jobRow_(jobId);
  if (row) table_(TAB.JOBS).set(row._row, { status: status, finished: new Date(), message: String(message || '').slice(0, 300) });
  deleteJobFile_(jobId);
}

function keyOk_(given) {
  const want = props_().getProperty('RENDER_KEY');
  if (!want || typeof given !== 'string' || given.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

function renderer_(data) {
  if (!keyOk_(data.key)) return { ok: false, error: 'not allowed' }; // checked before anything else
  return withLock_(() => {
    const row = jobRow_(data.job_id);
    if (!row) return { ok: false, error: 'unknown job' };
    if (row.status === 'Done' || row.status === 'Failed') return { ok: false, error: 'job closed' };
    if (data.action === 'failed') { finishJob_(data.job_id, 'Failed', data.message || 'Rendering failed.'); return { ok: true }; }
    const file = jobFile_(data.job_id);
    if (!file) return { ok: false, error: 'job data gone' };
    const job = JSON.parse(file.getBlob().getDataAsString());
    if (data.action === 'job') {
      table_(TAB.JOBS).set(row._row, { status: 'Rendering', started: new Date() });
      delete job.folderId;
      return { ok: true, job: job };
    }
    if (data.action === 'done') { finishJob_(data.job_id, 'Done', row.message); return { ok: true }; }
    return upload_(data, job, row);
  });
}

function upload_(data, job, row) {
  const kinds = { pdf: 'application/pdf', merged: 'application/pdf', zip: 'application/zip' };
  const name = String(data.name || '').replace(/[\/\\]/g, ' ').slice(0, 200);
  if (!kinds[data.kind] || !name || !data.b64) return { ok: false, error: 'bad upload' };
  const student = data.kind === 'pdf' ? job.students.filter(s => s.ref === data.ref)[0] : null;
  if (data.kind === 'pdf' && !student) return { ok: false, error: 'unknown student' };
  const folder = DriveApp.getFolderById(job.folderId);
  const old = folder.getFilesByName(name); // a retried upload replaces the first copy
  const replaced = [];
  while (old.hasNext()) { const f = old.next(); replaced.push(f.getId()); f.setTrashed(true); }
  const file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(data.b64), kinds[data.kind], name));
  const link = 'https://drive.google.com/uc?export=download&id=' + file.getId();
  const jobs = table_(TAB.JOBS);
  if (student) {
    const students = table_(TAB.STUDENTS);
    const s = students.rows().filter(r => String(r['row id']) === student.ref)[0];
    if (s) students.set(s._row, { 'tests included': student.tests.join(', '), 'PDF link': link, 'made on': new Date() });
    const n = Number(props_().getProperty('JOBN_' + data.job_id) || 0) + (replaced.length ? 0 : 1);
    props_().setProperty('JOBN_' + data.job_id, String(n));
    jobs.set(row._row, { message: n + ' of ' + job.students.length + ' PDFs saved' });
  } else {
    const col = data.kind === 'zip' ? 'ZIP link' : 'merged-PDF link';
    const have = String(row[col] || '').split('\n')
      .filter(u => u && !replaced.some(id => u.indexOf(id) !== -1));
    jobs.set(row._row, { [col]: have.concat(link).join('\n') });
  }
  return { ok: true };
}

/** Polled by the Make reports dialog. */
function getJobStatus(ids) {
  return table_(TAB.JOBS).rows().filter(r => (ids || []).indexOf(String(r.job_id)) !== -1).map(r => ({
    job_id: String(r.job_id), client: String(r.client), count: Number(r.students), status: String(r.status),
    message: String(r.message), zip: String(r['ZIP link']).split('\n').filter(Boolean),
    merged: String(r['merged-PDF link']).split('\n').filter(Boolean)
  }));
}
