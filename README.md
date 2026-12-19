# University Technology Festival — CSC336 P16

A student-friendly MERN web application based on the three-page P16 Task 1 brief. It includes exactly the 11 requested views, with judge account identity shown on Home, backend-enforced festival rules, searchable event catalog, role-based access, and a seeded three-day festival.

## Live website and testing accounts

Live website: https://university-tech-festival-p16.vercel.app/

| Role | Username / Email | Password |
|---|---|---|
| Administrator | admin@festival.test | Fest2027 |
| Organizer 1 | organizer1@festival.test | Fest2027 |
| Organizer 2 | organizer2@festival.test | Fest2027 |
| Judge 1 | judge@festival.test | Fest2027 |
| Judge 2 | judge2@festival.test | Fest2027 |
| Judge 3 | judge3@festival.test | Fest2027 |
| Participant | participant@festival.test | Fest2027 |

## Start here (Windows)

1. Install **Node.js LTS (20.19+ or 22+)**, **VS Code**, and **Git**.
2. Extract this ZIP to a normal folder, such as `Downloads\University-Tech-Festival`.
3. Open the extracted **University-Tech-Festival** folder in VS Code: File > Open Folder.
4. Open Terminal > New Terminal. Check you are beside `package.json` using `dir`.
5. Run the following commands, one at a time:

```powershell
node --version
npm --version
npm ci
npm run dev
```

6. Open **http://localhost:5173** in your browser. Keep the terminal running. The API runs on port 5000.
7. Use Ctrl+C in the terminal to stop both servers.

If PowerShell blocks npm.ps1, use `npm.cmd ci` and `npm.cmd run dev` or select Command Prompt as your VS Code terminal. If `node` is not recognized, reinstall Node.js with PATH enabled and reopen VS Code.

Alternatively, after installing Node.js, double-click `START-WINDOWS.bat` in the extracted folder. It installs missing dependencies and starts both servers. Open http://localhost:5173 when ready.

## Local demo accounts

Local demo mode uses a file in `data/festival.json` for easy learning without a MongoDB account. The following are **local-only** example credentials (not production credentials):

| Role | Email |
|---|---|
| Admin | admin@festival.test |
| Organizer 1 | organizer1@festival.test |
| Organizer 2 | organizer2@festival.test |
| Judge | judge@festival.test |
| Participant | participant@festival.test |

On first local launch, a random local-only password for all five seeded accounts is generated and saved in `data/LOCAL-DEMO-PASSWORD.txt`. The `data/` folder is gitignored; do not commit or share that file. No local demo password is stored in the source code or documentation.

The demo has eight published events, one draft, two organizers, both formats, and all three public states. First festival date: 2027-01-20. Clock: 2027-01-12 10:00 PKT (more than seven days before start). Dates are already permanently locked because there are published events.

**Important:** Local demo mode is for practice only. The exam requires MongoDB and a live HTTPS deployment. Follow `documentation/02-MongoDB-and-Deployment.md` to connect a real database. No demo passwords are used in a fresh MongoDB database.

## Build and test

```powershell
npm test
npm run build
npm start
```

Open http://localhost:5000 for the production-style built frontend. To reset local demo data, stop the servers and remove the local `data/festival.json` and `data/LOCAL-DEMO-PASSWORD.txt` files; restart to generate fresh sample data and a fresh local password. This deletes your local changes and regenerates sample data. Never delete your production database to reset a demo.

## Project map

- `frontend/src/main.jsx`: React views, navigation, forms, route protection.
- `frontend/src/styles.css`: responsive website styling.
- `frontend/src/api.js`: frontend API client and session handling.
- `backend/server.js`: starts Express and connects to storage.
- `backend/app.js`: API routes, permissions, authentication and writes.
- `backend/rules.js`: P16 validation, dates, overlap sweep and sorting.
- `backend/password.js`: password hashing and verification.
- `backend/store.js`: Mongoose schema and atomic MongoDB persistence; optional local file store.
- `backend/seed.js`: sample festival and accounts.
- `tests/`: automated API and P16 rule tests.
- `documentation/`: installation, MongoDB, deployment, project report, API, testing and submission.

Never commit `.env`, actual passwords, local data or database connection strings. The repository should remain private.

## Scope and verification
The code was built and unit/API tests were run against the in-memory implementation. MongoDB Atlas/remote hosting must still be configured with your account and verified after deployment. Registration refers to participant account creation and viewing open events; the brief does not require event enrollment, payment or judging workflows. The chosen design uses a single MongoDB festival aggregate for atomic cross-event validation. It is designed for a small festival, not high-volume production.

## Final Task 3

- Live site: https://university-tech-festival-p16.vercel.app/
- API base URL: https://university-tech-festival-p16.vercel.app/api
- API operations are documented in `documentation/04-API-Reference.md`.
- All testing credentials for every role (administrator, both organizers, three judges and participant) are in the testing accounts table above.
