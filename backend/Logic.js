/** Pure functions: normalising, scoring, matching, job building. No Google services here. */
const SID_OK = /^[A-Za-z0-9-]{8,64}$/;
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normEmail(s) { return String(s || '').trim().toLowerCase(); }
function normName(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function normCode(s) { return String(s || '').trim().toUpperCase(); }

function editDistance(a, b) {
  let prev = [];
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Same name, or within two edits (only for names long enough that two edits still means something). */
function similarName(a, b) {
  const x = normName(a), y = normName(b);
  if (!x || !y) return false;
  if (x === y) return true;
  return Math.min(x.length, y.length) >= 5 && editDistance(x, y) <= 2;
}

/** Returns the answers as numbers, or null unless there are exactly the right count, each 1-5. */
function readAnswers(test, data) {
  const n = TESTS[test].items, out = [];
  for (let i = 1; i <= n; i++) {
    const v = Number(data['q' + i]);
    if (!Number.isInteger(v) || v < 1 || v > 5) return null;
    out.push(v);
  }
  return data['q' + (n + 1)] === undefined ? out : null;
}

function scoreTest(test, answers) {
  const cfg = TESTS[test], scores = {};
  cfg.order.forEach(k => { scores[k] = cfg.key[k].reduce((s, q) => s + answers[q - 1], 0); });
  return scores;
}

/** Top three letters; ties keep the fixed R I A S E C order, and `tie` lists the letters level with third. */
function riasecCode(scores) {
  const sorted = TESTS.RIASEC.order.slice().sort((a, b) => scores[b] - scores[a]);
  const third = scores[sorted[2]];
  const tie = scores[sorted[3]] === third ? sorted.filter(k => scores[k] === third).join('/') : '';
  return { code: sorted.slice(0, 3).join(''), tie: tie };
}

function cleanDetails(data) {
  const out = {};
  Object.keys(LIMITS).forEach(k => {
    out[k] = String(data[k] === undefined || data[k] === null ? '' : data[k]).trim().slice(0, LIMITS[k]);
  });
  out.email = normEmail(out.email);
  if (out.age && !(/^\d+$/.test(out.age) && +out.age >= 10 && +out.age <= 25)) out.age = '';
  return out;
}

function hasScores(row, test) {
  return testColumns_(test).every(c => row[c] !== '' && row[c] !== undefined && row[c] !== null);
}

function cleanTests(row, tests) {
  return Object.keys(TESTS).filter(t => (tests || []).indexOf(t) !== -1 && hasScores(row, t));
}

/** One student entry in the job JSON the renderer receives. */
function jobStudent(row, tests) {
  const st = { ref: String(row['row id']), tests: cleanTests(row, tests), scores: {} };
  ['name', 'email', 'phone', 'age', 'grade', 'hobbies', 'dream'].forEach(k => {
    st[k] = String(row[k] === undefined ? '' : row[k]);
  });
  st.tests.forEach(t => {
    st.scores[t] = {};
    TESTS[t].order.forEach(k => { st.scores[t][k] = Number(row[TESTS[t].column(k)]); });
  });
  return st;
}
