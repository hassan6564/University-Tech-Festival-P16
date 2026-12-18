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
