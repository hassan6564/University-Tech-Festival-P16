# Start here — complete beginner instructions

## 1. What to install

- Node.js: https://nodejs.org/en/download (choose LTS Windows installer). Enable Add to PATH.
- Visual Studio Code: https://code.visualstudio.com/download (install the Windows version).
- Git: https://git-scm.com/download/win.
- A modern browser: use Edge or Chrome.

You do not need Flutter, Dart, XAMPP, PHP or Python to run this app.

## 2. Extract and open

1. Right-click the project ZIP in Downloads and select Extract All.
2. Open VS Code. Select File > Open Folder, choose the folder containing package.json, backend and frontend.
3. Open Terminal > New Terminal.
4. Type dir and press Enter. You should see package.json, backend, frontend, documentation and tests.

## 3. Install and launch

Execute one command at a time:

```powershell
node --version
npm --version
git --version
npm ci
npm run dev
```

Wait for the message showing localhost:5173. Open http://localhost:5173. Backend at http://localhost:5000. The first launch automatically seeds demo data; this may take a few seconds. Keep the terminal open.

If PowerShell reports "running scripts is disabled", use npm.cmd instead:
```powershell
npm.cmd ci
npm.cmd run dev
```

If a command is not recognized, reopen VS Code after installing Node.js/Git. If port 5000 or 5173 is occupied, close the other instance and restart. If you see package.json not found, use File > Open Folder again. If npm ci fails because of internet, reconnect and retry.

## 4. Explore the application

1. Home shows title, dates, profile, frozen clock, event count and three next deadlines.
2. Events: search title, filter format/state, sort by fee or closing time. Click Next to see six-per-page pagination. Clear Filters restores default.
3. Open an event and refresh; it should remain on Event Details.
4. Register with your own test name, unused email, password, university and division. Only participants can register publicly.
5. Participant Dashboard shows open events and your identity. My Profile changes only name and university.
6. Sign Out, then sign in using the sample organizer email. View dashboard counts; Manage Events lets you create drafts and publish them.
7. Sign Out, then sign in as administrator. Admin Dashboard shows totals, date lock and clock. Users allows organizer/judge creation and filtering.
8. Sign Out, then use the judge account. Home shows the judge account identity; there is no extra judge view beyond the required 11 views.

Local account emails are in README. On first launch, the generated local-only password is saved in `data/LOCAL-DEMO-PASSWORD.txt`; do not commit that gitignored file.

## 5. Stop or reset

Press Ctrl+C in the VS Code terminal. If asked to terminate batch job, enter Y.
To restart later: open the same folder, run npm run dev.
To reset local sample data (deletes local edits): stop the server, delete `data/festival.json` and `data/LOCAL-DEMO-PASSWORD.txt`, then start again.
Do not delete your MongoDB production database.

## 6. Completion

Do not submit the local demo as the deployed MERN app. Follow the MongoDB and deployment guide. Verify the actual deployed link with a fresh browser. Do not share real passwords in a public repo or screenshot.
