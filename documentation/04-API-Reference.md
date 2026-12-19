# API reference

All routes are under /api. JSON request bodies are used. Protected routes accept Authorization: Bearer JWT. The frontend handles the header. Passwords and hashes are never returned by the API. Judge identity is returned by `/auth/me` and shown on Home.

| Method | Path | Who | Description |
|---|---|---|---|
| GET | /health | All | Health check |
| GET | /home | All | Festival + next three deadlines |
| GET | /events | All | Search, filters, sort, page |
| GET | /events/:code | All | Published event; draft owner/admin only |
| POST | /auth/register | All | Participant only |
| POST | /auth/login | All | Email and password |
| GET | /auth/me | Signed in | Current identity |
| POST | /auth/logout | Signed in | Revoke current session |
| GET | /participant/dashboard | Participant | Open events + identity + clock |
| PATCH | /participant/profile | Participant | Name and university only |
| GET | /organizer/dashboard | Organizer | Owned event totals and clock |
| GET | /organizer/events | Organizer | Owned event list and search |
| POST | /organizer/events | Organizer | Create draft |
| PATCH | /organizer/events/:id | Owner | Edit |
| POST | /organizer/events/:id/publish | Owner | Publish upcoming draft |
| POST | /organizer/events/:id/unpublish | Owner | Unpublish upcoming event |
| GET | /admin/dashboard | Administrator | Global counts, events and clock |
| PATCH | /admin/festival | Administrator | Title, firstDate; initialClock only on blank setup |
| POST | /admin/clock | Administrator | Strict forward advance after initial clock configuration |
| GET | /admin/users | Administrator | Search by name/email, role filter |
| POST | /admin/users | Administrator | Create organizer or judge; university/division optional |

## Example event creation body
```json
{
  "code": "TECH101",
  "title": "Tech Innovation Lab",
  "description": "Explore practical innovation.",
  "format": "Workshop",
  "capacity": 20,
  "fee": 500,
  "opensAt": "2027-01-17T10:00",
  "closesAt": "2027-01-18T12:00"
}
```
The API assigns ownership from the authenticated organizer, and creates a draft. All date-time strings represent Pakistan time (UTC+05:00) with minute precision.

## Catalog query example
GET /api/events?search=design&format=Workshop&state=Upcoming&sort=fee-asc&page=1

Sort keys: default, fee-asc, fee-desc, close-asc, close-desc. Response contains total match count, pages, current page, rows and festival.

## Errors
400: invalid data/rule; 401: authentication required or incorrect credentials; 403: forbidden; 404: not found/private draft; 409: unique email or code conflict; 500: unexpected server problem. The API returns a JSON message and rejects invalid writes without changing state.

## Task 2 operations

| Method | Path | Who | Description |
|---|---|---|---|
| GET | /participant/entries | Participant | Own entries + allowance |
| POST | /participant/events/:code/enter | Participant | Workshop entry or team entry (`teamId`) |
| POST | /participant/entries/:id/withdraw | Participant | Withdraw own/captained entry |
| GET/POST | /participant/teams | Participant | List teams / form team (`eventCode`, `name`) |
| POST | /participant/teams/:id/invite | Captain | Invite by email |
| POST | /participant/teams/:id/invitations/:invitationId/revoke | Captain | Revoke invitation |
| POST | /participant/teams/:id/leave | Participant | Leave team |
| POST | /participant/teams/:id/transfer | Captain | Transfer leadership (`memberId`) |
| GET | /participant/invitations | Participant | Received + sent invitations |
| POST | /participant/invitations/:id/accept | Recipient | Accept invitation |
| POST | /participant/invitations/:id/decline | Recipient | Decline invitation |
| GET | /participant/notices | Participant | Notices + unread count |
| POST | /participant/notices/:id/read | Participant | Mark one read |
| POST | /participant/notices/read-all | Participant | Mark all read |
| GET | /organizer/events/:id/entries | Owner | Ordered claims, rosters, blocking members |
| POST | /organizer/entries/:id/withdraw | Owner | Withdraw with required `reason` |

## Task 3 operations

Errors return `{message}`; scheduling conflicts also return `conflicts` and
`currentAllocation` with HTTP 409.

| Method | Path | Who | Description |
|---|---|---|---|
| GET | /program?day=&venue= | All | Scheduled sessions, unscheduled, canceled, venues, days |
| GET | /results | All | Competitions with published versions |
| GET | /results/:code?version= | All | Ranking version, excluded teams, appeal deadline |
| GET | /participant/schedule | Participant | Confirmed sessions in time order, waiting, unscheduled |
| GET | /participant/statements | Participant | Invoices: fee, discount, charge, verified, balance, refunds |
| POST | /participant/entries/:id/payments | Entrant/captain | Simulated payment of full balance (`reference`, unique) |
| POST | /participant/appeals | Ranked captain | Challenge one criterion (`eventCode`, `criterion`, `grounds`) |
| GET | /participant/appeals | Participant | Own appeals |
| GET | /organizer/venues | Organizer | Venues + festival days |
| GET | /organizer/events/:id/allocation | Owner | Current allocation, venues, judges, attendance |
| POST | /organizer/events/:id/schedule | Owner | Assign/move session (`venueId`, `day`, `start`, `end`, `expectedVersion`) |
| POST | /organizer/events/:id/judges | Owner | Assign exactly 3 distinct judges (`judgeIds`) |
| POST | /organizer/events/:id/attendance/open | Owner | Open attendance after registration closes |
| GET | /organizer/events/:id/attendance | Owner | Fixed roster with marks and settled flags |
| POST | /organizer/events/:id/attendance/mark | Owner | Mark present/absent (`entryId`, `userId`, `mark`) |
| POST | /organizer/events/:id/attendance/finalize | Owner | Finalize attendance (irreversible) |
| GET | /organizer/events/:id/results | Owner | Eligibility, evaluations submitted, publications, canPublish |
| POST | /organizer/events/:id/publish-results | Owner | Publish first ranking |
| GET/POST | /admin/venues | Administrator | List / create venue (`code`, `name`, `seats`) |
| PATCH | /admin/venues/:id | Administrator | Update venue; reductions preserve allocations |
| GET | /admin/payments?status= | Administrator | Payments incl. cancellation flags |
| POST | /admin/payments/:id/verify | Administrator | Verify pending payment |
| POST | /admin/payments/:id/reject | Administrator | Reject with required `reason` |
| POST | /admin/entries/:id/refunds | Administrator | Refund installment (`amount`, distinct `transactionId`) |
| GET | /admin/statement?entryId= or ?reference= | Administrator | Statement lookup |
| GET | /admin/reports?organizerId=&eventId= | Administrator | Counts by status, receipts, refunds, net cash |
| POST | /admin/events/:id/cancel | Administrator | Cancel published event (`reason`) |
| GET | /admin/appeals | Administrator | Appeals with current ranking version |
| POST | /admin/appeals/:id/rule | Administrator | Rule (`decision`, `reasons`, `certifiedScore`, `reviewedVersion`) |
| GET | /admin/audit?eventCode=&action= | Administrator | Audit trail with actor, time, before/after |
| GET | /judge/competitions | Judge | Assigned competitions, teams, own progress |
| POST | /judge/competitions/:code/draft | Judge | Save private partial draft (`entryId`, `scores`) |
| POST | /judge/competitions/:code/submit | Judge | Submit whole 0-100 Design/Execution/Impact scores |

Seed judge accounts: `judge@festival.test`, `judge2@festival.test`,
`judge3@festival.test` (passwords from `JUDGE_PASSWORD`, `JUDGE2_PASSWORD`,
`JUDGE3_PASSWORD` deployment variables; if the judge 2/3 variables are unset at
first migration, those accounts fall back to the `JUDGE_PASSWORD` value).
API base URL: the deployed site origin + `/api`.
