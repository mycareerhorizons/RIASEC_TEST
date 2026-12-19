/** Tab names, column headers and test definitions. */
const TAB = {
  CLIENTS: 'Clients', STUDENTS: 'Students', LOG_RIASEC: 'Log_RIASEC', LOG_OCEAN: 'Log_OCEAN', LOG_WV: 'Log_WV',
  REVIEW: 'Review', INTERP: 'Interpretations', CAREERS: 'CareerMap', JOBS: 'Jobs', LOG: 'Log'
};

const WV_NAMES = { PUR: 'Purpose', AUT: 'Autonomy', GRO: 'Growth', STA: 'Stability', REC: 'Recognition',
  COL: 'Collaboration', LIF: 'Lifestyle', ENT: 'Entrepreneurship' };
const WV_ORDER = ['PUR', 'AUT', 'GRO', 'STA', 'REC', 'COL', 'LIF', 'ENT'];

function everyNth_(first, step, count) { const a = []; for (let i = 0; i < count; i++) a.push(first + i * step); return a; }

const TESTS = {
  RIASEC: {
    items: 42, order: ['R', 'I', 'A', 'S', 'E', 'C'], log: TAB.LOG_RIASEC, date: 'RIASEC date',
    key: {
      R: [1, 7, 14, 22, 30, 32, 37], I: [2, 11, 18, 21, 26, 33, 39], A: [3, 8, 17, 23, 27, 31, 41],
      S: [4, 12, 13, 20, 28, 34, 40], E: [5, 10, 16, 19, 29, 36, 42], C: [6, 9, 15, 24, 25, 35, 38]
    },
    column: k => k
  },
  OCEAN: {
    items: 25, order: ['O', 'C', 'E', 'A', 'ES'], log: TAB.LOG_OCEAN, date: 'OCEAN date',
    key: { O: everyNth_(4, 5, 5), C: everyNth_(2, 5, 5), E: everyNth_(1, 5, 5), A: everyNth_(5, 5, 5), ES: everyNth_(3, 5, 5) },
    column: k => 'OCEAN ' + k
  },
  WV: {
    items: 32, order: WV_ORDER, log: TAB.LOG_WV, date: 'WV date',
    // Items are interleaved: 1 = Purpose, 2 = Autonomy, ... 9 = Purpose again.
    key: WV_ORDER.reduce((o, k, i) => { o[k] = everyNth_(i + 1, 8, 4); return o; }, {}),
    column: k => WV_NAMES[k]
  }
};

const DETAIL_FIELDS = ['phone', 'age', 'grade', 'hobbies', 'dream'];
const LIMITS = { name: 80, email: 120, phone: 20, age: 2, grade: 30, hobbies: 200, dream: 600 };

function testColumns_(t) { const c = TESTS[t]; return c.order.map(c.column); }

function headers_(tab) {
  const log = t => ['timestamp', 'sid', 'client', 'email', 'name']
    .concat(everyNth_(1, 1, TESTS[t].items).map(i => 'q' + i), testColumns_(t));
  if (tab === TAB.LOG_RIASEC) return log('RIASEC');
  if (tab === TAB.LOG_OCEAN) return log('OCEAN');
  if (tab === TAB.LOG_WV) return log('WV');
  return {
    Clients: ['code', 'client name', 'RIASEC', 'OCEAN', 'WV', 'Drive folder ID', 'status', 'created'],
    Students: ['client', 'email', 'name', 'phone', 'age', 'grade', 'hobbies', 'dream', 'first seen', 'last updated']
      .concat(testColumns_('RIASEC'), ['code', 'tie', 'RIASEC date'], testColumns_('OCEAN'), ['OCEAN date'],
        testColumns_('WV'), ['WV date', 'tests included', 'PDF link', 'made on', 'row id', 'student ID', 'Report downloaded']),
    Review: ['client', 'row A email', 'row A name', 'row B email', 'row B name', 'reason', 'Merge', 'Keep apart',
      'resolved on', 'row A id', 'row B id'],
    Interpretations: ['test', 'dimension', 'band', 'heading', 'text'],
    CareerMap: ['type', 'key', 'careers'],
    Jobs: ['job_id', 'client', 'students', 'status', 'started', 'finished', 'ZIP link', 'merged-PDF link', 'message'],
    Log: ['date', 'action', 'client', 'rows affected', 'by']
  }[tab];
}
