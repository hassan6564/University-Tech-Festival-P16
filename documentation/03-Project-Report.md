# CSC336 Web Technologies — University Technology Festival
Profile P16 / Task 1 of 5

Student name: [Your name]
Registration number: [Your registration number]

## Project overview
TechFest is a web application built using MongoDB, Express, React and Node.js. It presents a three-day university festival, allows public event discovery and participant account management, supports organizer-owned event publication, and gives administrators control over the festival calendar and stored clock.

## Objectives
- A responsive, directly accessible catalog and eleven required views.
- Role-separated participant, organizer, administrator and judge accounts.
- Server-side validation of P16 capacity, fee, timing, ownership, and workshop window rules.
- Consistent derived event states using a shared stored clock.
- A MongoDB-backed HTTPS application for final submission.

## Architecture
React and React Router render the UI and route views. A shared API client sends JSON requests and bearer JWTs to Express. Express uses authentication, role checks, validation and an atomic storage interface. Mongoose persists a single festival aggregate in MongoDB. All updates use a revision-based compare-and-set retry, so a rejected or concurrent update cannot partially change event records or counts. A local file adapter is included solely for beginner practice.

## Data design
MongoDB collection: festivaldatabases. It uses one record identified by p16, with revision and embedded festival, users, events and active sessions. The embedded documents have typed Mongoose schemas. IDs are stable strings.

- Festival: title, firstDate, clock (PKT), datesLocked, clockInitialized. Last date is firstDate + 2 calendar days.
- User: ID, name, email, role, passwordHash, university, division. Emails are trimmed and case-insensitively unique.
- Event: ID, immutable unique code, ownerId, title, description, format, capacity, fee, opensAt, closesAt, published. Organizers are linked by ownerId; organizer name and event state are derived.
- Session: ID, user ID, expiry. A signed JWT identifies the user and session. Sign-out removes the session.

## P16 policies
Capacity inclusive 1–26 whole entries and fee inclusive PKR 0–5,000 whole rupees. The event code is uppercase letters/digits. Every event's opening precedes closing, and closing is strictly before first festival date at 00:00. New events are drafts. Owner-only publication/unpublication is allowed only before opening; opened published events permit only title and description edits. The first publication locks festival dates permanently.

For workshops, the server sorts all opening and closing boundary points by PKT time, processing closings before openings at the same minute, and counts active windows. More than two simultaneously open published workshop windows for the same organizer causes rejection. Competitions do not count, and unpublished events release their place.

States are computed rather than stored: Upcoming before opening, Open at opening and before closing, Closed from closing onwards. The administrator may only advance the stored clock. All views use the same computation after refresh. Catalog default grouping is Upcoming, Closed, Open; sort by earliest closing time inside each group and then by textual code. Explicit fee/closing sorts replace state grouping and use ascending code tie-breaks. Search is trimmed and case-insensitive. Pagination is six.

## Main views
Home, Events, Event Details, Sign In, Register; Participant Dashboard, My Profile; Organizer Dashboard, Manage Events; Admin Dashboard, Users. These are the 11 views. A signed-in judge sees account identity on Home, without organizer or administrator privileges. Home and Events remain accessible in navigation for every role.

## Technology choices and scope
React + Vite, React Router, Express, Mongoose, bcryptjs with SHA-256 pre-hashing, jsonwebtoken. Styling is original CSS with responsive layouts and accessible form labels. The brief requires viewing open events and managing participant identity, not actual event entry/payment, scoring or judge evaluation; these are not included. The aggregate model is appropriate for a small festival but would need normalization and additional operational controls at higher scale.

## Verification
Run npm test for server-side tests and npm run build for the frontend. Test the actual MongoDB-backed HTTPS deployment separately. The local automated tests simulate the brief; they do not prove the live deployment is configured. Add screenshots of your own deployed app and your actual environment after running it. Do not fabricate test evidence.

## Submission details
Refer to 06-Submission-Template.md. Keep credentials private.
