# Admin panel

`/dashboard/admin` (sidebar: **Admin Panel**, shown only to admins).

## Who is an admin

Accounts whose email is in the `ADMIN_EMAILS` setting of the backend (comma-separated), for example
`ADMIN_EMAILS=owner@example.com,hr@example.com`. On Render: service **oracy-api** → **Environment** → add
`ADMIN_EMAILS` → save (the service restarts). `GET /auth/me` returns `is_admin`; every `/admin/*` endpoint answers
403 for everyone else.

## Admin accounts see only the admin panel

An admin who signs in gets an admin-only workspace: the sidebar has only **Admin Panel**, candidate pages
(dashboard, practice interview, questionnaire, career, profile, settings) redirect to it, and the notification bell
and candidate profile links are hidden.

## User tracking

| What | How |
|---|---|
| Time | every sign-up, sign-in, failed sign-in and sign-out is stored with the server time |
| Location | city, region and country from Vercel's IP geolocation headers, read by the site's own route `/api/geo` (no browser permission, no third-party API), plus the browser's time zone and language. Approximate, city level; VPNs and mobile networks can show another city |
| IP address | first address in `X-Forwarded-For` |
| Device | browser, operating system and desktop / mobile / tablet parsed from the User-Agent |
| Online now | `last_seen_at` is updated on sign-in, `/auth/me` and every tracked event; active in the last 5 minutes = online |
| Activity | pages opened (one entry per page per 20 s), interviews started / completed / abandoned, proctoring, quizzes finished with score, resume analyses, PDF downloads, sign-out |

The **User tracking** tab shows who is online, the last 100 sign-ins and sign-ups with time, place, IP and device,
top locations, countries, devices, systems and browsers, and sign-ins by hour. Users and the activity log show
location and device too. Tell users about this tracking in your privacy policy.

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
`GET /admin/interviews?status=&flagged=true` · `GET /admin/interviews/{id}` · `GET /admin/logs?type=&q=` ·
`GET /admin/tracking?days=7` · `POST /activity` (signed-in browser reports page views, sign-out, quiz results, PDF downloads)
