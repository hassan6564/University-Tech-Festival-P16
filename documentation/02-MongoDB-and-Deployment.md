# MongoDB Atlas + HTTPS deployment

The local demo works immediately, but a real MERN submission must use MongoDB. This guide assumes a hosting service such as Render and a MongoDB Atlas account. Dashboard menu names and free plan availability can change; choose the equivalent option shown in your account.

## A. Create the actual database

1. Open https://www.mongodb.com/atlas and sign up/sign in.
2. Create a project and a MongoDB database cluster. Choose a development plan available to you.
3. Under Database Access, create a database user and a strong unique password. Give access only to the festival database as practical. Do not use your Atlas website password.
4. Under Network Access, allow your current IP for local tests. For production allow the hosting service's outbound IP range. Avoid broad network access where possible.
5. Open Connect > Drivers / Node.js. Copy the connection URI. Replace the placeholder password with your database user password (URL-encode special characters). Use a database name such as techfestival in the URI, e.g. mongodb+srv://USER:PASSWORD@HOST/techfestival?retryWrites=true&w=majority.
6. Copy .env.example to .env in the root directory on Windows:
```powershell
Copy-Item .env.example .env
```
7. Open .env in VS Code. Set MONGO_URI to the actual URI. Set JWT_SECRET to a long random secret (32+ characters). Generate one using:
```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```
8. Set ADMIN_PASSWORD, ORGANIZER1_PASSWORD, ORGANIZER2_PASSWORD, JUDGE_PASSWORD, PARTICIPANT_PASSWORD to different private passwords. These initial seed credentials are used only when MongoDB has no p16 aggregate. Keep them out of GitHub and submit only the required administrator/organizer test access through the private submission channel.
9. Stop your demo server, run npm run dev, and confirm Terminal reports MongoDB (not local demo file). Check your database in Atlas. Sign in using the same emails in README but the passwords you set. Sample data seeds automatically the first time.

Important: do not enable SEED_EMPTY for normal submission. SEED_EMPTY=true is an optional learning choice for a new empty database; it creates the accounts but no events, with unlocked dates and an initial-clock configuration. The default seeds the required program. Existing data is never overwritten by seed values.

## B. Create your private GitHub repository

1. Sign in at https://github.com. Choose New repository.
2. Set repository name to University-Tech-Festival-P16; choose **Private**.
3. Do not initialize it with README because the project already includes one.
4. Copy the HTTPS Git URL.
5. In VS Code terminal, in the root folder:
```powershell
git init
git status
git add .
git status
git commit -m "CSC336 P16 festival application"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/University-Tech-Festival-P16.git
git push -u origin main
git rev-parse HEAD
```
If Git requests your name/email, run:
```powershell
git config --global user.name "Your Name"
git config --global user.email "your-github-email@example.com"
```
Then repeat the commit and push. Use GitHub authentication when requested. Confirm .env, data and node_modules are NOT in git status/staged files. Copy the exact commit hash after your final push. Never paste secrets into GitHub.

## C. Deploy on Render (one web service for frontend and API)

1. Sign in at https://render.com and connect GitHub.
2. Create a Web Service from your private project repository; grant access only to the intended repo. Select branch main.
3. Runtime: Node. Root directory: repository root (leave blank).
4. Build Command: npm ci --include=dev && npm run build
5. Start Command: npm start
6. Set environment variables in the service settings (NOT in source code):
   - NODE_ENV=production
   - MONGO_URI=your real Atlas connection URI
   - JWT_SECRET=your strong random secret
   - ADMIN_PASSWORD=your dedicated admin test password
   - ORGANIZER1_PASSWORD=your dedicated organizer 1 test password
   - ORGANIZER2_PASSWORD=your dedicated organizer 2 test password
   - JUDGE_PASSWORD=your dedicated judge test password
   - PARTICIPANT_PASSWORD=your dedicated participant test password
7. Set health check path /api/health if available. Choose the plan permitted by your course and account. Deploy.
8. Once the service is live, open the assigned HTTPS URL. Confirm /api/health responds {"status":"ok"}.
9. If the database is new, the passwords initialized above are the test credentials. If it already contains the festival, use credentials from the original seed; changing environment variables does not change existing passwords.
10. If deployment fails, inspect service logs. Typical issues: Atlas IP allowlist, wrong URI/password, absent env vars, insufficient JWT secret, wrong repo branch or missing build step.

The supplied render.yaml defines comparable settings for Blueprint deployment, but manual web service setup works as well. No separate frontend deployment or CORS setup is required because Express serves the built React app and its API from one origin.

## D. Final verification

- Use the HTTPS URL, not localhost.
- Use a private/incognito browser to check Home, Events, Registration, Sign In, route refresh and all role-specific views.
- Keep the clock at the seeded date (at least seven days before the festival); test forward clock changes in a separate local or test database so you do not permanently advance the final submission database.
- Confirm two organizers, eight published events, both formats and all three states.
- Invite your instructor to the private repo if required and submit privately using the template.
- Copy the actual deploy URL, repository URL and commit hash of the version deployed. Do not claim deployment until verified.

## Official references
- MongoDB Atlas connection guide: https://www.mongodb.com/docs/atlas/connect-to-database-deployment/
- Atlas IP access list: https://www.mongodb.com/docs/atlas/security/ip-access-list/
- Render Express deployment: https://render.com/docs/deploy-node-express-app
- Render build and start commands: https://render.com/docs/deploys
