/* Shared by the three Career Horizons tests: talk to the Apps Script web app, and never lose a finished test.
   A finished test waits on this device (the "outbox") until the web app confirms it, then it is deleted.
   All three tests share one site address, so opening any of them sends whatever is still waiting. */
window.CHSubmit = (function () {
  "use strict";
  const BOX = "ch_outbox_";
  const KEEP_MS = 14 * 24 * 3600 * 1000;

  // text/plain keeps this a "simple" request (no CORS preflight). Throws on network trouble or a non-JSON reply.
  async function post(url, payload, timeoutMs) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs || 60000);
    try {
      const res = await fetch(url, { method: "POST", body: JSON.stringify(payload), signal: ctl.signal });
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function hold(payload) {
    try { localStorage.setItem(BOX + payload.sid, JSON.stringify({ at: Date.now(), payload })); } catch (e) {}
  }
  function drop(sid) { try { localStorage.removeItem(BOX + sid); } catch (e) {} }
  function waiting() {
    const out = [];
    try {
      Object.keys(localStorage).filter(k => k.indexOf(BOX) === 0).forEach(k => {
        let d = null;
        try { d = JSON.parse(localStorage.getItem(k)); } catch (e) {}
        if (!d || !d.payload || !(Date.now() - d.at < KEEP_MS)) localStorage.removeItem(k);
        else out.push(d.payload);
      });
    } catch (e) {}
    return out;
  }

  // The sid makes repeats safe: the web app ignores one it already has.
  async function send(url, payload) {
    const j = await post(url, payload);
    if (j.ok || j.error === "client closed") drop(payload.sid);
    return j;
  }

  // Tests left over from an earlier visit. exceptSid: the one the open page is already sending itself.
  async function flush(url, exceptSid) {
    for (const p of waiting()) {
      if (p.sid === exceptSid) continue;
      try { await send(url, p); } catch (e) { return; }
    }
  }

  // Seconds before the next try: 5, 10, 20, 40, then every 60, spread out so a whole class does not retry together.
  function delay(tries) { return Math.min(60, 5 * Math.pow(2, tries - 1)) * 1000 * (0.75 + Math.random() * 0.5); }

  return { post, hold, send, flush, delay };
})();
