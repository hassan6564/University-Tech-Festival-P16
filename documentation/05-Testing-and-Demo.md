# Testing and demonstration checklist

Run npm test and npm run build first. Use a separate demo or test database for irreversible clock changes.

| Test | Action | Expected |
|---|---|---|
| Landing | Open Home | Title, three-day dates, P16, clock, 8 published events, 3 next deadlines |
| Catalog | Open Events | Default Upcoming, Closed, Open grouping; 6 rows first page, 2 second |
| Search | Search "  AI  " | Trimmed, case-insensitive matches |
| Combined filters | Format Workshop + State Open | Matches both filters |
| Sort | Fee low to high | Ascending fee; codes break ties |
| Clear | Click Clear Filters | Default order, page 1 |
| Deep link | Open event, reload | Same page persists |
| Registration | Register an unused email | Participant account |
| Uniqueness | Register same email with different case/spaces | Rejected |
| Profile | Edit name and university | Saved; email and division locked |
| Authorization | As participant, visit /admin | Access denied |
| Draft | Organizer creates valid record | Draft only; not listed publicly |
| Capacity | Try 27 | Rejected |
| Fee | Try 5001 | Rejected |
| Minutes | Closing equals opening | Rejected |
| Deadline | Closing at first day midnight | Rejected |
| Workshop overlap | Organizer 1 creates workshop overlapping AI101 and SEC404, then Publish | Rejected with reason, unchanged counts |
| Release | Unpublish AI101 (upcoming), publish above draft | Succeeds |
| Ownership | Organizer 2 attempts to access owner-only update | API rejects |
| Clock | Admin advances beyond opening/closing | Correct state changes across dashboards |
| Clock rewind | Set earlier/equal clock | Rejected |
| First date | Try changing seeded festival first date | Permanently locked |
| Judge | Sign in as judge | Account identity on Home only; administrator/organizer routes denied |
| Sign Out | Sign out and open restricted route | No access |
| Mobile | Resize to 390px | Mobile navigation and controls usable |

## Suggested live demo / viva sequence (about 5–7 minutes)
1. Introduce the app and show Home + P16.
2. Open Events, apply a combined filter; clear and paginate; open and refresh details.
3. Create participant, update profile, sign out.
4. Organizer dashboard: create a draft and demonstrate validation.
5. Admin dashboard: show totals and clock. On a separate test database, advance clock to demonstrate changes.
6. Create judge and sign in to see account identity on Home. Show that administrator URLs remain forbidden.
7. Explain the backend rule sweep in backend/rules.js, auth checks in backend/app.js, and MongoDB schema in backend/store.js.
8. Confirm deployed HTTPS URL and private repo commit.

## Example overlap trial (local demo only)
Sign in as organizer1@festival.test, create code OVERLAP1, title Test Workshop, format Workshop, capacity 10, fee 0, opening 2027-01-13 10:00 and closing 2027-01-14 13:00 PKT. The draft is allowed. Publishing must be rejected because AI101 and SEC404 already overlap this interval. Unpublish AI101 before its opening and retry. This changes your local program; reset the local demo if desired.

## Recording
The supplied exam brief does not explicitly request a recording or report. If your instructor separately asks for a recording, record your working app and key tests, then submit through the instructed channel. Avoid showing passwords or .env. Do not present local demo as a deployed version.
