# Setup checklist

Do these in order. Until step 9, students see the live RIASEC test behave exactly as before.

**Staff menu already changed.** Pushing the code updated the Sheet's menu at once: "RIASEC" is now **Career Reports**.
The old Word download is under Career Reports > Admin > Old Word reports (RIASEC), and it will ask for the new
permissions (step 4) before it runs.

**Where things stand**

| Part | State |
| --- | --- |
| Renderer (private `REPORT_RENDERER`) | Pushed to `main`. **Never run on GitHub yet** (step 2) |
| Apps Script code | Pushed to the project's editor copy. **Not deployed**: the live web app is still version 1 |
| `v2` branch (new RIASEC page) | Pushed. **Pull request not opened** (step 12) |
| OCEAN and Work Values pages | Pushed to `main`. **GitHub Pages is off** (step 3) |

## A. GitHub

1. **Renderer on GitHub: done.** Check that `REPORT_RENDERER` is set to **Private**. It also holds an empty file, `REAME.md`,
   which you can delete.
2. **Test the renderer on GitHub** (it has only run on Windows so far): `REPORT_RENDERER` > Actions > render > Run workflow > tick **test_mode** > Run.
   When it finishes, download the `sample-reports` artifact and compare the PDFs with the `reference` folder. They use made-up data.
3. **Turn on Pages** (owner): in `OCEAN_TEST`, then in `Work_Values_TEST`: Settings > Pages > Source "Deploy from a branch" > Branch `main`, folder `/ (root)` > Save.

## B. Google (sign in as the account that owns the "RIASEC Responses" Sheet)

Do the whole of sections B and C from that account.

4. **Authorize.** Reload the Sheet. The old "RIASEC" menu is now **Career Reports**; the old Word download is at
   Career Reports > Admin > Old Word reports (RIASEC). Choose **Career Reports > Admin > Authorize** and click through
   Google's permission screens. Choose it a second time if it only asked for permission and did not show "Permissions are granted."
   **Do this before step 9.** A web app deployed with unapproved permissions rejects every student.
5. **Career Reports > Admin > Set up tabs.** This creates the tabs, the `LEGACY` client, the `Reports` and `Jobs` Drive folders,
   and fills `Interpretations` and `CareerMap`.
6. **Render key.** Career Reports > Admin > **Create a new render key**. Copy the key it shows; you need it in step 8.
7. **GitHub token.** This must be done by the **owner of the `mycareerhorizons` GitHub account**
   (a collaborator cannot make a fine-grained token for someone else's repository).
   - GitHub > profile picture > Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token.
   - Repository access: **Only select repositories** > `REPORT_RENDERER`.
   - Permissions > Repository permissions > **Actions: Read and write**. Nothing else.
   - Pick an expiry date and put a reminder in your calendar to replace it.
   - In the Sheet: Extensions > Apps Script > Project Settings (gear) > Script Properties > add
     `GITHUB_TOKEN` = the token, and `RENDERER_REPO` = `mycareerhorizons/REPORT_RENDERER`.
   - Career Reports > Admin > **Check settings** should report nothing missing.
8. **Repository secrets.** `REPORT_RENDERER` > Settings > Secrets and variables > Actions > New repository secret:
   - `RENDER_KEY` = the key from step 6
   - `APPS_SCRIPT_URL` = `https://script.google.com/macros/s/AKfycbwoubPiyloR-kra6xk09upjhHqp6WT3ieZ32r3A9Dih5NVh_d3J1P9ylU--5NW2r61Uww/exec`
9. **Deploy a new version of the existing web app.** Extensions > Apps Script > Deploy > **Manage deployments** >
   pencil on the existing web app > Version: **New version** > Deploy. **Never choose "New deployment"**: that changes the URL.
   - Open the URL above in a browser. It should say `Career Horizons endpoint is live`.
   - Take one test on the current RIASEC page and check a row appears in `Students` (client `LEGACY`).
   - To undo a bad update, pick the previous version there. **Never go back to version 1**: it writes into whichever tab is first.
10. **The old `Sheet1` tab is no longer used** and can be deleted. The old RIASEC page and the old Word download use `Students`.

## C. Try it, then go live

11. **Full trial with made-up students.**
    - In `Clients`, add a row: code `TEST-A`, a client name, tick the three tests, status `Active`.
    - OCEAN: https://mycareerhorizons.github.io/OCEAN_TEST/?client=TEST-A
    - Work Values: https://mycareerhorizons.github.io/Work_Values_TEST/?client=TEST-A
    - RIASEC (not merged yet): on the PC, `git -C C:\Users\chapp\ch\RIASEC_TEST checkout v2`, then
      `python -m http.server 8000 --directory C:\Users\chapp\ch\RIASEC_TEST`, then open http://localhost:8000/?client=TEST-A
    - Use the same made-up `@example.com` address each time.
    - In `Students`, select the row > **Career Reports > Make reports** > **Make PDFs**. Wait for **Done**.
    - Download the ZIP and the merged PDF and read them.
    - **Career Reports > Finish client** > `TEST-A`. Check the rows are gone and the old link now says it isn't complete.
12. **Merge the new RIASEC page.**
    - Open the pull request: https://github.com/mycareerhorizons/RIASEC_TEST/compare/main...v2?expand=1 > Create pull request.
    - **Before merging**, add each school to `Clients` and send it its new link, `.../RIASEC_TEST/?client=CODE`.
      After the merge, the old link without `?client=` shows "This link isn't complete".
    - Merge when nobody is mid-test (a half-finished test on the old page is not carried over).

## D. Sharing

- Share the Sheet, the `Reports` folder and the `Jobs` folder only with Career Horizons staff.
- A staff member who will use **Make reports** needs Editor access to all three, and runs **Admin > Authorize** once.
- Run **Finish client** from the owning account: other accounts may not be able to bin the folders.

## Updating the Apps Script later

```
cd C:\Users\chapp\ch\RIASEC_TEST
git checkout main
git pull
cd backend
clasp.cmd login                # as the Sheet owner
# .clasp.json already exists here; on another PC copy .clasp.json.example and paste the Script ID
# (Extensions > Apps Script > Project Settings)
clasp.cmd push -f
```

Then repeat step 9 (new version of the existing deployment). The script as it was before this work is in `backend/legacy/`.

## How busy it can get

- Saves go into the Sheet one at a time. If too many students finish together, the page keeps retrying by itself.
- A finished test stays on the student's device until the Sheet confirms it. If the tab was closed, opening any of the
  three tests on that device and browser sends it. It is deleted once saved, or after 14 days.
- After changing a file in `shared/`, raise `?v=` in `tools/build_pages.py` and rebuild all three pages.

## Firebase overflow (optional, for 1,000+ students finishing together)

After the last question the page shows a timer and keeps trying the Sheet. If the Sheet has not answered after 5 minutes,
the page leaves the test in Firebase and tells the student it is submitted. The Sheet collects it within about 5 minutes
and deletes it from Firebase. Until steps 1 to 5 are done, the page only shows the timer and keeps trying the Sheet.

1. https://console.firebase.google.com as the Sheet owner > Create a project (free Spark plan, Analytics off).
2. Build > Firestore Database > Create database > Standard edition, ID `(default)`, a region near the UAE, **production mode**.
3. Firestore > Rules: replace everything with the contents of `firestore.rules` in this repo > Publish.
4. Project settings > Service accounts > Generate new private key. In Apps Script > Project Settings > Script Properties add
   `FIREBASE_KEY` = the whole contents of that file. Then delete the file. Never put it in GitHub, email or chat.
5. `clasp.cmd push -f`, deploy a new version (step 9), then Apps Script > Triggers (clock icon) > Add trigger:
   function `importWaiting`, Head, Time-driven, Minutes timer, Every 5 minutes.
6. Put the project ID in `FIREBASE_PROJECT` in `shared/submit.js`, raise `?v=` in `tools/build_pages.py`, rebuild, push.
   **Do this last**, so nothing lands in Firebase before the Sheet can collect it.
7. Career Reports > Admin > Check settings should say `Firebase overflow: on.`

Before **Finish client**, use Admin > Fetch waiting results now. Anything collected after a client is finished is deleted.
