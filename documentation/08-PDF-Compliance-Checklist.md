# CSC336 P16 PDF compliance checklist

This checklist maps the supplied three-page P16 brief to the implementation.

## Views and navigation

- [x] Exactly 11 views: Home, Events, Event Details, Sign In, Register, Participant Dashboard, My Profile, Organizer Dashboard, Manage Events, Admin Dashboard, Users.
- [x] Judge account identity is shown on Home; no twelfth judge view is provided.
- [x] Home and Events are in every menu.
- [x] Role-specific destinations and Sign Out appear after sign-in.
- [x] Views are directly accessible and preserve the current view on refresh.
- [x] Responsive desktop/mobile navigation and controls are provided.

## Public discovery

- [x] Home shows festival title, all three dates, Profile P16, stored festival clock, total published events, next three deadlines with links, Browse Events, Register and Sign In.
- [x] Events provides title search, format/state filters, sorting, result count, pagination and Clear Filters.
- [x] Event results show code, title, format, entry fee, closing time and state.
- [x] Event Details shows all public fields, organizer name and registration state.

## Accounts

- [x] Sign-in uses email and password.
- [x] Public registration creates participants only and collects name, email, password, university and Academic Division A, B or C.
- [x] Participant Dashboard shows open events and personal details.
- [x] My Profile allows name and university changes only.
- [x] Administrator creates organizer and judge accounts.
- [x] Users search by name/email and filter by role.
- [x] Judge can sign in and view account identity, without organizer or administrator privileges.
- [x] Email addresses are unique across roles after trimming and ignoring case.
- [x] Unauthorized direct access is rejected with a reason and without changing stored data.
- [x] Sign Out revokes the session and ends restricted access.

## Organizer and administrator functions

- [x] Organizer Dashboard counts owned events by Draft, Upcoming, Open and Closed.
- [x] Manage Events searches owned events by title or code.
- [x] Organizer can create, edit, publish and unpublish owned events subject to the rules.
- [x] Admin Dashboard configures festival title, first date and initial clock; Advance Clock moves the stored clock strictly forward.
- [x] Admin Dashboard shows account totals by role and festival-wide event totals by state.
- [x] All dashboards show the stored Pakistan-time clock with one-minute precision.

## Festival and event rules

- [x] Festival spans three consecutive calendar days.
- [x] Opening precedes closing.
- [x] Closing is strictly before 00:00 on the first festival date.
- [x] Changes invalidating existing events are rejected.
- [x] First publication permanently locks festival dates.
- [x] Event code is unique, immutable and contains only uppercase English letters and digits.
- [x] Title and description are nonblank.
- [x] Format is Workshop or Competition.
- [x] Capacity is 1–26 whole entries.
- [x] Fee is PKR 0–5,000 in whole rupees.
- [x] New events are drafts; drafts are visible only to owner and administrator.
- [x] Only the owner may edit, publish or unpublish.
- [x] Publish/unpublish is allowed only before opening.
- [x] After a published event opens, only title and description remain editable.
- [x] Drafts may be rescheduled.

## P16 assigned constraint and ordering

- [x] Among published Workshops with the same organizer, at most two registration windows may be open at any instant across the full calendar.
- [x] Competitions are exempt.
- [x] Unpublishing releases a place immediately.
- [x] Windows meeting exactly at a closing time do not overlap.
- [x] Rejected publication/edit preserves the previous record and counts.
- [x] Published state is Upcoming before opening, Open from opening until immediately before closing, and Closed from closing onward.
- [x] Default catalogue order is Upcoming, Closed, Open; within each state, earliest closing first; equal closing times use ascending textual event code.
- [x] Home deadlines are the next three published events closing strictly after the clock, earliest first with code tie-break.
- [x] Search is trimmed, case-insensitive substring matching; search, format and state apply together.
- [x] Explicit fee/closing sorting in either direction replaces state grouping and uses ascending code for equal values.
- [x] Six results per page; total count is shown; filter/sort changes return to page one; Clear Filters restores the default catalogue; empty state is shown.

## Labels

- [x] Screen headings use Home, Events, Event Details, Sign In, Register, Participant Dashboard, My Profile, Organizer Dashboard, Manage Events, Admin Dashboard and Users.
- [x] Actions use Register, Sign In, Sign Out, Create Event, Save, Publish, Unpublish, Create User and Advance Clock.
- [x] Event records are identified by code.

## Seeded program

- [x] Configured festival.
- [x] Two organizers.
- [x] Eight published events, covering Workshop and Competition.
- [x] Upcoming, Open and Closed states are represented.
- [x] Stored clock is at least seven days before the festival.

## External submission steps still required

These cannot be completed inside the ZIP and must be done with the student's own accounts:

- [ ] Connect a real MongoDB database.
- [ ] Deploy the complete application over HTTPS.
- [ ] Test the live URL from a fresh browser.
- [ ] Push the deployed version to `main` in a private GitHub repository.
- [ ] Privately submit live URL, repository URL, exact commit ID and dedicated administrator/both-organizer test access before the cutoff.
- [ ] Confirm no `.env`, passwords, database credentials or local `data/` files are in GitHub.
