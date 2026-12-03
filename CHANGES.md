# What was fixed (sign-in and startup)

Full project. Start with `START-HERE.md`.

## Why it did not start
1. **No `requirements.txt`** existed, so packages could not be installed. Added `backend/requirements.txt` (+ `requirements-dev.txt` for tests).
2. **`passlib` was imported but never listed, and it is broken with current `bcrypt`.** Replaced it with the `bcrypt` package directly (`app/core/security.py`). Existing password hashes still work.
3. **`MONGODB_URI` was required with no example file** (`.env.example` was referenced in the README but missing). Added `.env.example`; the URI now defaults to local `mongodb://localhost:27017`.
4. **Startup hung for 30 s and then crashed with a cryptic error when MongoDB was not running.** It now checks MongoDB within 5 s and prints what to do.
5. **Motor (the old async MongoDB driver) is deprecated.** Switched to PyMongo's built-in async client (`app/core/database.py`). Same database, same collections.
6. **README / Makefile said PostgreSQL** but the code uses MongoDB. Makefile `db-up` and a new `docker-compose.yml` now start MongoDB.

## Sign-in
- Login checked the password but returned no token, so the app could not know who was signed in. Signup and login now return a JWT `access_token` (valid 7 days by default), and there is a new `GET /api/v1/auth/me`.
- The response still has `id`, `name`, `email` at the top level, so existing frontend code keeps working; it also has `access_token`, `token_type`, `expires_in` and `user`.
- Login now answers **401 "Incorrect email or password."** for both a wrong password and an unknown email (before: 404 "User not created" / 400 "Incorrect password"), so nobody can probe which emails are registered. Duplicate signup is now **409**. Passwords must be at least 8 characters.
- `GET /api/v1/health` now also reports whether the database is connected.
- Added `backend/tests/test_auth.py` (6 tests, all passing; they need no database).

## Frontend (`frontend/`)
- `src/services/auth.ts`: signup/login now save the JWT (`oracy.session` in localStorage, with expiry). Old demo sessions without a token are ignored, so everyone signs in for real. New `authFetch()` adds `Authorization: Bearer <token>`; `verifySession()` checks the token with `/auth/me` and signs out if it was rejected. Clear message when the backend is not running; FastAPI validation errors are shown as text.
- `DashboardShell.tsx`: checks the token when the dashboard opens.
- Removed the "No online account is created" demo notice and demo wording on the auth screens.
- Added `.eslintrc.json` so `npm run lint` runs without prompting.
- Checked: `npm run typecheck`, `npm run lint`, `npm run build` pass; in a real browser, signup → dashboard, wrong password shows "Incorrect email or password.", login → dashboard, tampered token → signed out. The interview WebSocket works through the Next.js proxy.

## Other
- `docker-compose.yml` now starts MongoDB (it used to start PostgreSQL, which the code does not use).
- Windows helpers: `1-SETUP-ONCE.bat`, `2-START-BACKEND.bat`, `3-START-FRONTEND.bat`, and the guide `START-HERE.md`.
