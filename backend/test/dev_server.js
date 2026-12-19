/* Mock web app for browser and renderer tests: the real backend files on in-memory Google services.
   node backend/test/dev_server.js <port>
   POST /exec behaves like Apps Script (302 to the JSON). /__call and /__state are for tests only. */
const http = require('http');
const { makeEnv } = require('./fake_gas');

const KEY = 'test-render-key-not-a-secret-0123456789abcdef';
let env;
function reset() {
  env = makeEnv({ properties: { RENDER_KEY: KEY, GITHUB_TOKEN: 'placeholder', RENDERER_REPO: 'example/renderer' } });
  env.call('setUpTabs');
  env.sheet('Clients').appendRow(['TEST-A', 'Demo International School', true, true, true, '', 'Active', '']);
  env.sheet('Clients').appendRow(['TEST-B', 'Sample Academy', true, false, false, '', 'Active', '']);
}
reset();

const results = new Map();
let seq = 0;

http.createServer((req, res) => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('utf8');
    const send = (code, data, headers = {}) => {
      res.writeHead(code, { 'Content-Type': 'application/json', ...headers });
      res.end(data === undefined ? '' : JSON.stringify(data));
    };
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname === '/exec' && req.method === 'POST') {
        const id = String(++seq);
        results.set(id, env.post(body));
        return send(302, undefined, { Location: '/echo?id=' + id });
      }
      if (url.pathname === '/echo') {
        const out = results.get(url.searchParams.get('id'));
        results.delete(url.searchParams.get('id'));
        return send(200, out);
      }
      if (url.pathname === '/__reset') { reset(); return send(200, { ok: true }); }
      if (url.pathname === '/__call') {
        const { fn, args } = JSON.parse(body);
        return send(200, { value: env.call(fn, ...(args || [])) });
      }
      if (url.pathname === '/__state') {
        const tabs = {};
        env.sheets.forEach(s => { tabs[s.getName()] = s.getLastRow() ? s.objects() : []; });
        const files = [...env.files.values()].map(f => ({
          id: f.id, path: (f.parent ? f.parent.path() + '/' : '') + f.name, size: f.bytes.length, trashed: f.isTrashed(),
          b64: url.searchParams.get('files') && !f.isTrashed() ? f.bytes.toString('base64') : undefined
        }));
        return send(200, { tabs, files, fetched: env.fetched.length });
      }
      send(404, { ok: false });
    } catch (err) {
      send(500, { ok: false, error: String(err && err.stack || err) });
    }
  });
}).listen(Number(process.argv[2] || 8765), '127.0.0.1', function () {
  console.log('listening ' + this.address().port);
});

module.exports = { KEY };
