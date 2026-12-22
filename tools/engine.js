/* Book engine, taken from the original RIASEC page. build_pages.py puts CONFIG in front of it. */
(function () {
  const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwoubPiyloR-kra6xk09upjhHqp6WT3ieZ32r3A9Dih5NVh_d3J1P9ylU--5NW2r61Uww/exec";
  const ALLOW_RESTART = false;   // true = show a 'Start again' button (each finish adds a new Sheet row)
  const { TEST, TITLE, QUESTIONS, KEY, NAMES, MAX } = CONFIG;
  const LABELS = ["", "Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"];
  const N = QUESTIONS.length;
  const TURN_MS = 900;
  const CLIENT = CHIntake.clientCode();
  const STORE_KEY = TEST.toLowerCase() + "_v2_" + CLIENT;

  let answers = new Array(N).fill(0);
  let idx = 0;
  let busy = false;
  let started = false;
  let info = {};
  let sid = newSid();
  let saveState = "idle";   // idle | saving | waiting (will retry) | saved | error (still retrying) | closed
  let tries = 0, retryTimer = 0, tick = 0;
  let since = 0, overflowAt = 0, overflowing = false;   // since: when this student finished

  const top = document.getElementById("top");
  const under = document.getElementById("under");
  const topContent = top.querySelector(".front .content");
  const underContent = under.querySelector(".content");
  const backBtn = document.getElementById("back");
  const status = document.getElementById("status");

  const ORNAMENT = '<svg class="ornament" viewBox="0 0 72 12" aria-hidden="true"><path d="M2 6h24M46 6h24" stroke="currentColor" stroke-width="1"/><path d="M36 1l5 5-5 5-5-5z" fill="currentColor"/><circle cx="28" cy="6" r="1.5" fill="currentColor"/><circle cx="44" cy="6" r="1.5" fill="currentColor"/></svg>';

  function newSid() {
    try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    return "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function store() { try { return window.sessionStorage; } catch (e) { return null; } }
  function persist() {
    const st = store(); if (!st) return;
    try { st.setItem(STORE_KEY, JSON.stringify({ info, answers, idx, sid, since, saved: saveState === "saved" })); } catch (e) {}
  }
  function loadSaved() {
    const st = store(); if (!st || !CLIENT) return false;
    try {
      const d = JSON.parse(st.getItem(STORE_KEY) || "null");
      if (!d || !Array.isArray(d.answers) || d.answers.length !== N || !d.info) return false;
      info = d.info; answers = d.answers.map(x => +x || 0);
      idx = Math.min(Math.max(+d.idx || 0, 0), N);
      sid = d.sid || sid; since = +d.since || 0; saveState = d.saved ? "saved" : "idle";
      return !!info.email;
    } catch (e) { return false; }
  }
  function scores() {
    const totals = Object.keys(KEY).map(k => ({ k, t: KEY[k].reduce((s, q) => s + answers[q - 1], 0) }));
    const sorted = totals.slice().sort((a, b) => b.t - a.t);   // stable: ties keep the fixed order
    const code = sorted.slice(0, 3).map(x => x.k).join("");
    const third = sorted[2].t;
    const tie = sorted[3].t === third ? sorted.filter(x => x.t === third).map(x => x.k) : [];
    return { totals, sorted, code, tie };
  }
  function payload() {
    const sc = scores();
    const p = { action: "submit", test: TEST, client: info.client, sid, email: info.email, name: info.name };
    ["phone", "age", "grade", "hobbies", "dream"].forEach(f => { p[f] = info.isNew ? info[f] || "" : ""; });
    sc.totals.forEach(x => { p[x.k] = x.t; });
    if (TEST === "RIASEC") { p.code = sc.code; p.tie = sc.tie.join("/"); }
    answers.forEach((a, i) => { p["q" + (i + 1)] = a; });
    return p;
  }
  const unsaved = () => ["saving", "waiting", "error"].includes(saveState);
  function clock() {
    const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }
  function saveHTML() {
    if (saveState === "saved")  return '<span class="ok">✓ Your answers have been submitted. You can close this page.</span>';
    if (saveState === "closed") return '<span class="bad">This programme has closed, so your answers could not be saved. Please tell your counsellor.</span>';
    if (!unsaved()) return "";
    return `<div class="saving"><b>Saving your answers. Do not close this page.</b>
      <span class="timer" role="timer" aria-live="off">${clock()}</span>` + (saveState === "error"
      ? '<span class="bad">Couldn’t save yet. We’ll keep trying.</span><button class="restart retry" type="button">Try again</button>'
      : "<span>This can take a few minutes when many students finish together.</span>") + "</div>";
  }
  function updateSaveUI() { document.querySelectorAll(".savebox").forEach(el => { el.innerHTML = saveHTML(); }); }

  function finishSave(state) {
    if (!unsaved()) return;   // the Sheet and Firebase may both answer: the first one counts
    saveState = state; tries = 0;
    clearTimeout(retryTimer); clearInterval(tick);
    persist(); updateSaveUI();
  }
  // Every second while unsaved: move the timer, and once the Sheet has had its 5 minutes, use Firebase.
  async function onTick() {
    document.querySelectorAll(".timer").forEach(el => { el.textContent = clock(); });
    if (overflowing || Date.now() < overflowAt) return;
    overflowing = true;
    const ok = await CHSubmit.overflow(payload());
    overflowing = false;
    if (ok) return finishSave("saved");
    overflowAt = Date.now() + 20000;
    if (saveState === "waiting") { saveState = "error"; updateSaveUI(); }
  }
  async function submitResult() {
    if (saveState === "saving" || saveState === "saved") return;
    clearTimeout(retryTimer);
    if (!since) since = Date.now();
    if (!tick) {
      // a few seconds' spread, so a whole hall does not reach Firebase in the same instant
      overflowAt = since + CHSubmit.OVERFLOW_MS + Math.random() * 15000;
      tick = setInterval(onTick, 1000);
    }
    const late = saveState === "error";
    saveState = "saving"; persist(); updateSaveUI();
    const p = payload();
    CHSubmit.hold(p);   // kept on this device until it is safely saved
    try {
      const j = await CHSubmit.send(SCRIPT_URL, p);
      if (j.ok) return finishSave("saved");
      if (j.error === "client closed") { CHIntake.forget(info.client); return finishSave("closed"); }
    } catch (err) {}
    if (!unsaved()) return;
    tries += 1;
    saveState = late || Date.now() > since + CHSubmit.OVERFLOW_MS + 20000 ? "error" : "waiting";
    retryTimer = setTimeout(submitResult, CHSubmit.delay(tries));
    updateSaveUI();
  }
  window.addEventListener("beforeunload", e => {
    if (idx >= N && unsaved()) { e.preventDefault(); e.returnValue = ""; }
  });
  window.addEventListener("online", () => { if (["waiting", "error"].includes(saveState)) submitResult(); });

  function pageHTML(i) {
    if (i >= N) return resultsHTML();
    const a = answers[i];
    const pct = ((i + 1) / N * 100).toFixed(1);
    return `<div class="page">
      <div class="running"><span>${TITLE}</span><span>Folio ${i + 1}</span></div>
      <div class="body">
        <p class="qnum">Statement ${i + 1}</p>
        <p class="qtext">${QUESTIONS[i]}.</p>
        ${ORNAMENT}
        <div class="scale" role="group" aria-label="Rate this statement">
          <div class="scale-ends"><span>Not like me</span><span>Very like me</span></div>
          <div class="scale-buttons">${[1,2,3,4,5].map(v => `<button class="rate" data-v="${v}" aria-pressed="${a === v}"><span class="n">${v}</span><span class="l">${LABELS[v]}</span></button>`).join("")}</div>
        </div>
      </div>
      <div class="foot"><span>${i + 1} / ${N}</span><div class="progress"><span style="width:${pct}%"></span></div></div>
    </div>`;
  }

  function headline(sc) {
    if (TEST === "RIASEC") return `<h2>Your interest code</h2><p class="code">${sc.code}</p>`;
    const count = TEST === "OCEAN" ? 2 : 3;
    return `<h2>${TEST === "OCEAN" ? "Your strongest traits" : "Your top values"}</h2>
      <ol class="tops">${sc.sorted.slice(0, count).map(x => `<li>${NAMES[x.k]}</li>`).join("")}</ol>`;
  }

  function resultsHTML() {
    const sc = scores();
    const tieNote = TEST === "RIASEC" && sc.tie.length
      ? `<p class="tienote">Tie for 3rd place between ${sc.tie.map(k => NAMES[k]).join(", ")}. The code lists tied letters in a fixed order.</p>` : "";
    return `<div class="page">
      <div class="running"><span>${TITLE}</span><span>Final folio</span></div>
      <div class="body results compact">
        <p class="qnum">All ${N} statements answered</p>
        <div class="savebox" aria-live="polite">${saveHTML()}</div>
        ${headline(sc)}
        <ul class="tally">${sc.totals.map(x => `<li><span>${NAMES[x.k]}</span><b>${x.t}</b></li>`).join("")}</ul>
        ${tieNote}
        ${ALLOW_RESTART ? '<button class="restart" id="restart">Start again</button>' : ""}
      </div>
      <div class="foot"><span>Totals out of ${MAX}</span><div class="progress"><span style="width:100%"></span></div></div>
    </div>`;
  }

  function syncUI() {
    const onResults = idx >= N;
    backBtn.disabled = idx === 0 || idx >= N;   // answers are locked once submitted
    status.textContent = onResults ? "Complete" : `Statement ${idx + 1} of ${N}`;
  }

  function render() {
    topContent.innerHTML = pageHTML(idx);
    underContent.innerHTML = "";
    syncUI();
  }

  function clearAnim() {
    top.classList.remove("fwd", "bwd");
    under.classList.remove("dim", "dim-rev");
  }

  function turnForward() {
    if (busy || idx >= N) return;
    busy = true;
    underContent.innerHTML = pageHTML(idx + 1);
    top.classList.add("fwd");
    under.classList.add("dim");
    setTimeout(() => {
      idx += 1;
      clearAnim();
      render();
      busy = false;
      persist();
      if (idx >= N) submitResult();
    }, TURN_MS);
  }

  function turnBack() {
    if (busy || idx === 0 || idx >= N) return;
    busy = true;
    underContent.innerHTML = pageHTML(idx);
    idx -= 1;
    topContent.innerHTML = pageHTML(idx);
    top.classList.add("bwd");
    under.classList.add("dim-rev");
    syncUI();
    setTimeout(() => {
      clearAnim();
      render();
      busy = false;
    }, TURN_MS);
  }

  function answer(v) {
    if (!started || busy || idx >= N) return;
    answers[idx] = v;
    persist();
    // show the choice on the page before it turns
    topContent.innerHTML = pageHTML(idx);
    syncUI();
    busy = true;
    setTimeout(() => { busy = false; turnForward(); }, 260);
  }

  function restart() {
    answers.fill(0);
    idx = 0;
    sid = newSid();
    saveState = "idle";
    persist();
    clearAnim();
    render();
  }

  topContent.addEventListener("click", e => {
    const b = e.target.closest(".rate");
    if (b && b.dataset.v) { answer(+b.dataset.v); return; }
    if (e.target.closest(".retry")) { submitResult(); return; }
    if (e.target.closest("#restart")) restart();
  });
  backBtn.addEventListener("click", turnBack);
  document.addEventListener("keydown", e => {
    if (!started) return;
    if (e.target.closest && e.target.closest("input, textarea, select")) return;
    if (/^[1-5]$/.test(e.key)) { answer(+e.key); }
    else if (e.key === "ArrowLeft" || e.key === "Backspace") { e.preventDefault(); turnBack(); }
  });

  const introEl = document.getElementById("intro");
  const stageEl = document.getElementById("stage");
  const controlsEl = document.getElementById("controls");

  function showTest() {
    started = true;
    introEl.hidden = true; introEl.innerHTML = ""; stageEl.hidden = false; controlsEl.hidden = false;
    render();
  }

  if (loadSaved()) {
    showTest();
    CHSubmit.flush(SCRIPT_URL, sid);
    if (idx >= N && saveState !== "saved") submitResult();
  } else {
    CHSubmit.flush(SCRIPT_URL);
    CHIntake.start({ el: introEl, scriptUrl: SCRIPT_URL, onReady: who => {
      info = who; sid = newSid(); since = 0; saveState = "idle";
      persist(); showTest();
    } });
  }
})();
