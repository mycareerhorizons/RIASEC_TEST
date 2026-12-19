/* Shared by the three Career Horizons tests: talk to the Apps Script web app. */
window.CHSubmit = (function () {
  "use strict";
  // text/plain keeps this a "simple" request (no CORS preflight). Throws on network trouble or a non-JSON reply.
  async function post(url, payload, timeoutMs) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs || 25000);
    try {
      const res = await fetch(url, { method: "POST", body: JSON.stringify(payload), signal: ctl.signal });
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }
  return { post };
})();
