# frontend

Next.js 14 (App Router) + React 18 + TypeScript + Tailwind CSS for ORACY.

**Status:** landing page, real sign-in / sign-up (backend + JWT), dashboard (sample data), resume analysis and the live interview room.

## Run

```bash
cd frontend
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run lint
npm run build && npm start
```

Optional: create `frontend/.env.local` with `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1` (this is also the default).

## Routes

| Route | Purpose |
|---|---|
| `/` | Landing page |
| `/login`, `/signup`, `/forgot-password` | Auth screens. Old `/sign-in` and `/sign-up` redirect here. |
| `/dashboard` | Dashboard preview (needs the demo session) |
| `/interview` | Interview setup (validated locally, nothing uploaded) |

## Sign-in

Sign-up and sign-in call the FastAPI backend (`/auth/signup`, `/auth/login`). The returned JWT is stored in `localStorage` (`oracy.session`) and checked with `GET /auth/me` when the dashboard opens. Use `authFetch()` from `src/services/auth.ts` for any API call that needs the signed-in user. Forgot-password is still a placeholder (no backend endpoint yet). Dashboard scores and history still come from `src/lib/demo-data.ts`.

## Design tokens

Future Minimal palette: `paper` #F7F9FC, `ink` #151C2C, `line` #E5EBF4, `card` #FFFFFF, `cobalt` #285FE8 (plus `cobalt-deep`, `cobalt-tint`, `mute`);, fonts (Instrument Serif, Inter, JetBrains Mono via `next/font/google`) and type scale are defined in `tailwind.config.ts`. Motion lives in `src/styles/globals.css` and respects `prefers-reduced-motion`.
