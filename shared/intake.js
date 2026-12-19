/* Shared details form. Screen 1: name + email, then lookup. Screen 2: only for new students.
   CHIntake.start({ el, scriptUrl, onReady(info) }) */
window.CHIntake = (function () {
  "use strict";
  const BAD_LINK = "This link isn’t complete. Please ask your counsellor for your test link.";
  const NOT_OPEN = "This test isn’t open yet. Please ask your counsellor when to try again.";
  const CONSENT = "Your details and answers are saved so Career Horizons can prepare your report. " +
    "They are deleted once your school’s or counsellor’s programme is complete.";
  const GRADES = ["Year 7", "Year 8", "Year 9", "Year 10", "Year 11", "Year 12", "Year 13",
    "Grade 6", "Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12", "University", "Other"];

  const clientCode = () => (new URLSearchParams(location.search).get("client") || "").trim().toUpperCase().slice(0, 40);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const key = client => "ch_profile_" + client;
  // The device keeps name, email and client code only.
  function remember(client, name, email) {
    try { localStorage.setItem(key(client), JSON.stringify({ name, email, client })); } catch (e) {}
  }
  function recall(client) {
    try { return JSON.parse(localStorage.getItem(key(client)) || "null"); } catch (e) { return null; }
  }
  function forget(client) { try { localStorage.removeItem(key(client)); } catch (e) {} }

  function start(opts) {
    const el = opts.el, client = clientCode();
    el.hidden = false;

    function stop(message) {
      el.innerHTML = `<h2>Please check your link</h2><p class="stop" role="alert">${esc(message)}</p>`;
      el.onsubmit = e => e.preventDefault();
    }
    if (!/^[A-Z0-9_-]+$/.test(client)) return stop(BAD_LINK);

    const fail = msg => { el.querySelector(".err").textContent = msg; };
    const done = info => { remember(client, info.name, info.email); el.onsubmit = null; opts.onReady(info); };

    function screen1(prefill) {
      el.innerHTML =
        "<h2>Before you start</h2><p>Tell us who you are.</p>" +
        `<label>Full name<input name="name" type="text" maxlength="80" autocomplete="off" value="${esc(prefill.name || "")}"></label>` +
        `<label>Email<input name="email" type="email" maxlength="120" autocomplete="off" value="${esc(prefill.email || "")}"></label>` +
        '<div class="err" aria-live="polite"></div><button type="submit" class="restart">Continue</button>';
      el.onsubmit = async e => {
        e.preventDefault();
        const name = el.elements.name.value.trim(), email = el.elements.email.value.trim().toLowerCase();
        if (!name) return fail("Please fill in: Full name");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Please enter a valid email address.");
        const button = el.querySelector("button");
        button.disabled = true; fail("");
        button.textContent = "Checking…";
        let res = null;
        try { res = await CHSubmit.post(opts.scriptUrl, { action: "lookup", client, email }, 15000); } catch (err) {}
        // The script deployed before this one has no lookup and answers "bad sid".
        if (res && (res.error === "bad sid" || (res.ok && typeof res.clientValid !== "boolean"))) return stop(NOT_OPEN);
        if (res && res.ok && !res.clientValid) { forget(client); return stop(BAD_LINK); }
        if (res && res.ok && res.found) return welcome(name, email, res.firstName || name.split(/\s+/)[0]);
        screen2(name, email); // new student, or the lookup failed: never block them
      };
    }

    function welcome(name, email, firstName) {
      remember(client, name, email);
      el.innerHTML = `<h2>Welcome back, ${esc(firstName)}</h2><p>We already have your details.</p>` +
        `<p class="fine">${CONSENT}</p>` +
        '<button type="submit" class="restart">Start the test</button><button type="button" class="linkish">Not you?</button>';
      el.onsubmit = e => { e.preventDefault(); done({ client, name, email, isNew: false }); };
      el.querySelector(".linkish").onclick = () => { forget(client); screen1({}); };
    }

    function screen2(name, email) {
      el.innerHTML =
        "<h2>A little about you</h2>" +
        '<label>Phone (optional)<input name="phone" type="tel" maxlength="20" autocomplete="off"></label>' +
        '<label>Age<input name="age" type="number" min="10" max="25" inputmode="numeric"></label>' +
        '<label>Year / grade<select name="grade"><option value="">Choose…</option>' +
        GRADES.map(g => `<option>${g}</option>`).join("") + "</select></label>" +
        '<label>Hobbies<input name="hobbies" type="text" maxlength="200" autocomplete="off"><span class="count" data-for="hobbies">0 / 200</span></label>' +
        '<label>Your impossible dream<textarea name="dream" rows="4" maxlength="600" placeholder="If nothing could stop you, what would you do?"></textarea>' +
        '<span class="count" data-for="dream">0 / 600</span></label>' +
        `<p class="fine">${CONSENT}</p><div class="err" aria-live="polite"></div>` +
        '<button type="submit" class="restart">Begin the test</button>';
      el.oninput = e => {
        const c = el.querySelector(`.count[data-for="${e.target.name}"]`);
        if (c) c.textContent = `${e.target.value.length} / ${e.target.maxLength}`;
      };
      el.onsubmit = e => {
        e.preventDefault();
        const v = n => el.elements[n].value.trim();
        const age = v("age");
        if (!/^\d+$/.test(age) || +age < 10 || +age > 25) return fail("Please enter your age (10 to 25).");
        if (!v("grade")) return fail("Please choose your year or grade.");
        if (!v("hobbies")) return fail("Please fill in: Hobbies");
        if (!v("dream")) return fail("Please fill in: Your impossible dream");
        done({ client, name, email, isNew: true, phone: v("phone"), age, grade: v("grade"),
          hobbies: v("hobbies").slice(0, 200), dream: v("dream").slice(0, 600) });
      };
    }

    const saved = recall(client);
    screen1(saved || {});
    if (saved && saved.name && saved.email) el.requestSubmit(); // same device: go straight to the lookup
  }

  return { start, clientCode, forget, BAD_LINK };
})();
