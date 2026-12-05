# Admin panel

`/dashboard/admin` (sidebar: **Admin Panel**, shown only to admins).

## Who is an admin

Accounts whose email is in the `ADMIN_EMAILS` setting of the backend (comma-separated), for example
`ADMIN_EMAILS=owner@example.com,hr@example.com`. On Render: service **oracy-api** → **Environment** → add
`ADMIN_EMAILS` → save (the service restarts). `GET /auth/me` returns `is_admin`; every `/admin/*` endpoint answers
403 for everyone else.

## Sections

| Tab | Shows |
|---|---|
| Overview | users (new and active this week), interviews (completed, abandoned), average interview, speech and body scores, average integrity, terminated interviews; charts of interviews and sign-ups per day, score distribution, most practised roles, integrity bands, most broken proctoring rules; period 7 / 30 / 90 / 365 days |
| Users | search by name or email, join date, last sign-in, interviews, average score and integrity; click a user for their interviews and activity; CSV export |
| Interviews | every interview with candidate, role, status, length, score, integrity and warnings; filter by status or only flagged ones; click for proctoring warnings with times and the transcript; CSV export |
| Activity log | sign-ups, sign-ins, failed sign-ins, interviews started / completed / abandoned, proctoring logs, resume analyses; filter by event or email; CSV export |

## Data

- New MongoDB collection `activity_log` (`type`, `user_id`, `email`, `meta`, `at`), removed automatically after
  `ACTIVITY_LOG_DAYS` (default 180) by a TTL index. Writing a log entry never blocks the user's request.
- Resume analyses are logged without the user (the endpoint does not need sign-in): target role, match score,
  predicted role and number of skills only, never the resume text.
- Lists never return password hashes or interview evidence.
- Statistics read up to 5,000 documents per collection, enough for a class or a small company.

## API

`GET /api/v1/admin/overview?days=30` · `GET /admin/users?q=&skip=&limit=` · `GET /admin/users/{id}` ·
`GET /admin/interviews?status=&flagged=true` · `GET /admin/interviews/{id}` · `GET /admin/logs?type=&q=`
