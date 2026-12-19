# Handoff

Setup steps for a person are in [SETUP.md](SETUP.md).

## Not done, or not verified

| Item | Why | Where it is picked up |
| --- | --- | --- |
| Renderer pushed to `REPORT_RENDERER` | GitHub answers "Repository not found" for the account used. It was not put in this public repo instead | SETUP 1 |
| Workflow run on GitHub (`gh workflow run`, test mode) | Needs the line above; `gh` is also not installed. **Rendering has only been tested on Windows, not Linux** | SETUP 2 |
| Pull request for `v2` | No `gh`, and the browser connection failed | SETUP 12 |
| Staff menu in the Sheet | Already changed by `clasp push` (menus run the latest code, not the deployed version) | SETUP, top |
| Redeploy of the web app | The new code needs new Google permissions; deploying before the owner approves them would break live submissions | SETUP 4 and 9 |
| Anything inside real Google (Sheet, dialogs, checkboxes, `onEdit`, Drive, GitHub dispatch) | Needs the Authorize click. Tested only against in-memory stand-ins (`backend/test/fake_gas.js`) | SETUP 11 |
| GitHub Pages on `OCEAN_TEST`, `Work_Values_TEST` | Off; only the owner can turn it on | SETUP 3 |

## What was built

- **Renderer** (local `REPORT_RENDERER`): approved builder with bundled fonts, one Chrome call per batch, per-student PDFs, ZIP and merged PDF, numbered parts over 35 MB, `render.yml`, test mode.
- **Backend** (`backend/`): `lookup`, `submit`, old RIASEC payload, `job` / `upload` / `done` / `failed`, all tabs, Make reports, Finish client, Review merge, Admin menu, import of old rows. The old Word download is kept.
- **Pages**: `shared/` intake, new `index.html` (on `v2`), OCEAN and Work Values pages. All three come from `tools/engine.js` and `tools/build_pages.py`.

## How it was tested (fictional data only)

| Command | Covers | Result |
| --- | --- | --- |
| `npm.cmd test` | Backend rules against in-memory Google services | 28 pass |
| `python tests/e2e.py <OCEAN_TEST> <Work_Values_TEST>` | Three pages in Chrome against the real backend code | 26 pass |
| `python tests/render_e2e.py <renderer>` | 60 students: submit, Make reports, fetch, render, upload | pass: 415 pages, about 18 s of rendering and local upload |
| renderer: `python tests/test_render.py` | Sheet text overrides, missing scores, long text, split parts | pass |
| renderer: `python tests/check_layout.py` | 63 reports, 441 pages, all 7 combinations, 600-character dream | 0 overflows |
| renderer: `python render.py --test` | All 7 combinations from `sample.json` | page counts 5,5,5,8,8,8,10 |
| Side by side with `reference/` (RIASEC + OCEAN, Work Values) | Design unchanged; Inter and Lora embedded | checked by eye |

## Plan test plan

| Case | Built in | Tested by | |
| --- | --- | --- | --- |
| RIASEC then OCEAN, same email: one row | `Store.js` `saveSubmission_` | backend test "same student" | ✅ |
| Email in capitals: same row | `Logic.js` `normEmail` | backend test "capitals" | ✅ |
| Same email under two clients: two rows | `findStudent_` | backend test "two clients" | ✅ |
| Same name, different email: two rows + Review | `similarName` | backend test "near-identical name" | ✅ |
| Retake replaces only that block | `saveSubmission_` | backend test "retake" | ✅ |
| Returning student on a new device | `shared/intake.js` | e2e "returning student" | ✅ |
| Missing or unknown client: stop, nothing saved | intake, `submit_` | e2e "client codes", backend "bad input" | ✅ |
| 600-character dream fits the cover | `build.py` fit, `style.css` `.tight` | `check_layout.py`, viewed | ✅ |
| Blank phone removed from cover | `build.py` `cover` | `check_layout.py` assertion | ✅ |
| RIASEC tie for third | `riasecCode` | backend test "tie" | ✅ |
| Page and backend scores differ | `saveSubmission_` | backend test "scores that differ" | ✅ |
| 7 combinations: right sections, contents, pages | `build.py` | `render_e2e.py`, `render.py --test` | ✅ |
| Test not taken is greyed out | `getSelection`, `Selector.html` | backend test "selector" (data only; dialog not opened in real Sheets) | ⚠️ |
| 40 students in one run | GitHub renderer, so no 5-minute resume is needed | `render_e2e.py` with 60, locally; not yet through Apps Script | ⚠️ |
| Finish `TEST-A`, `TEST-B` untouched | `finishClient` | backend test "Finish client" | ✅ (real Drive untested) |
| Old payload saved under `LEGACY` | `Legacy.js` | backend tests "old RIASEC payload" | ✅ |

## Brief checklist

| Brief item | Where | |
| --- | --- | --- |
| Renderer in private repo | local only | ❌ SETUP 1 |
| `@font-face` from `fonts/` | `build.py` `font_css` | ✅ |
| Batch JSON in; PDFs, `batch.zip`, `batch-merged.pdf` out | `render.py` | ✅ |
| One HTML, one Chrome call, split with pypdf | `render.py` `render_batch` | ✅ |
| `render.yml`, fetch / upload / done / failed, 35 MB parts | renderer | ✅ written, ❌ never run on GitHub |
| No student data in logs; no artifacts for real jobs | `render.py`, `render.yml` | ✅ log checked in `render_e2e.py` |
| Test mode triggered and compared with `reference/` | run locally only | ⚠️ SETUP 2 |
| All 7 combinations + 60-student batch, overflow check | renderer tests | ✅ |
| Backend, clasp-ready, key check first | `backend/` | ✅ pushed with clasp |
| Jobs tab, job file in private folder, deleted when finished | `Render.js` | ✅ |
| Make reports dialog, 5 s polling, two links, row links | `Selector.html`, `Render.js` | ✅ written, not run in Sheets |
| Finish client, Admin menu (set up, import, check settings) | `Menu.js`, `Migrate.js` | ✅ |
| `npm test`, `.clasp.json.example`, `appsscript.json` scopes | `backend/` | ✅ |
| Shared intake, `?client=` required, device stores name/email/code only | `shared/` | ✅ |
| RIASEC page on `v2` with `action`, `test`, `client` | `index.html` | ✅ pushed, ❌ PR not opened |
| OCEAN and Work Values pages on `main`, with local copy of shared files | their repos | ✅ pushed, Pages off |
| Playwright: new, returning, bad code, lookup failure, retry | `tests/e2e.py` | ✅ |
| Interpretations and CareerMap editable from the Sheet | `Content_seed.js`, `render.py` `overrides` | ✅ |
| SETUP.md, HANDOFF.md | here | ✅ |

## Assumptions and choices

- OCEAN and Work Values use 1–5 answers (confirmed by Parth).
- The fifth OCEAN trait is keyed `ES` everywhere (the plan's payload table said `N`).
- Where the plan and the approved builder differ on recommendations, the builder wins: two RIASEC pairs (1st+2nd, 1st+3rd) and no single-letter rows in `CareerMap`. Each career box holds at most 6 entries.
- "Near-identical name" means edit distance 2 or less, only when both names have 5 or more characters.
- `Students` and `Review` have extra id columns so a merge or upload always finds the right row. Do not edit them.
- The `LEGACY` client has no client name, so its reports print no School line.
- The old RIASEC payload is written to the original first tab **and** to `Students`, so the old Word download keeps working. Finishing `LEGACY` clears both and stops the old page saving.
- Imported old rows have no email, so they never auto-merge and are never flagged.
- Ticking both Merge and Keep apart does nothing until one is unticked.
- PDF names look like `Name - Career Assessment Report (OCEAN, Work Values, RIASEC).pdf`.
- Over 35 MB, the ZIP and merged PDF are split into separate files that each open on their own.
- Small changes to the builder: a "your profile is broad" line when every score in a test is high (plan appendix); "a, b and c" wording on three-test covers; long values wrap; pages that would overflow are tightened or scaled down.
- Time zone stays `Asia/Dubai`, as in the old script.
- The build plan itself was not copied into `docs/`: this repository is public.

## Worth knowing

- This public repo contains the report wording (`backend/Content_seed.js`), because Set up tabs seeds the Sheet from it.
- Saving a large upload holds the script lock for a few seconds. A student submitting at that moment waits, and can press "Try again" if it times out.
- Drive may show a "can't scan for viruses" page before downloading a very large ZIP.
- Work Values items 26 and 32 overlap with another value (kept as supplied; review later).
