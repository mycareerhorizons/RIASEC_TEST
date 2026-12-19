# Setup checklist

Do these in order. Until step 9, students see the live RIASEC test behave exactly as before.

**Staff menu already changed.** Pushing the code updated the Sheet's menu at once: "RIASEC" is now **Career Reports**.
The old Word download is under Career Reports > Admin > Old Word reports (RIASEC), and it will ask for the new
permissions (step 4) before it runs.

**Where things stand**

| Part | State |
| --- | --- |
| Renderer (private `REPORT_RENDERER`) | **Not on GitHub yet.** Committed on the Windows PC in `C:\Users\chapp\ch\REPORT_RENDERER` (step 1) |
| Apps Script code | Pushed to the project's editor copy. **Not deployed**: the live web app is still version 1 |
| `v2` branch (new RIASEC page) | Pushed. **Pull request not opened** (step 12) |
| OCEAN and Work Values pages | Pushed to `main`. **GitHub Pages is off** (step 3) |

## A. GitHub

1. **Put the renderer on GitHub.** The account `parthchapper` gets "Repository not found" for `REPORT_RENDERER`.
   - Sign in as `parthchapper` and look at https://github.com/mycareerhorizons/REPORT_RENDERER/invitations. Accept the invitation if there is one.
   - If there is none, the owner adds it: `REPORT_RENDERER` > Settings > Collaborators > Add people > `parthchapper`.
   - A backup of the same commits is `REPORT_RENDERER.bundle` in the `MOM tests` folder
     (`git clone REPORT_RENDERER.bundle REPORT_RENDERER` restores it).
   - Then, in PowerShell: `git -C C:\Users\chapp\ch\REPORT_RENDERER push -u origin main`
   - Check the repository is **Private**.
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
   - Take one test on the current RIASEC page and check a row appears in the first tab and in `Students` (client `LEGACY`).
   - If anything is wrong: Manage deployments > pencil > Version **1** > Deploy. That restores the old behaviour.
10. **Career Reports > Admin > Import current RIASEC rows.** Safe to run twice. These students have no email.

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
cd C:\Users\chapp\ch\RIASEC_TEST\backend
clasp.cmd login                # as the Sheet owner
# .clasp.json already exists here; on another PC copy .clasp.json.example and paste the Script ID
# (Extensions > Apps Script > Project Settings)
clasp.cmd push -f
```

Then repeat step 9 (new version of the existing deployment). The script as it was before this work is in `backend/legacy/`.
