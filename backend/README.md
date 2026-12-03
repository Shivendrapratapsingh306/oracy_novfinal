# backend

FastAPI application: REST endpoints under `/api/v1`, validation, database access, orchestration, and application business logic.

The API provides `GET /api/v1/health`, MongoDB-backed sign-up/sign-in with JWT tokens, and `POST /api/v1/resumes/analyze` for PDF/DOCX resume analysis. Set `MONGODB_URI` (defaults to local `mongodb://localhost:27017`) and `MONGODB_DB_NAME` (defaults to `oracy_db`) in `backend\.env`. Resume analysis uses the rules-based analyzer unless an OpenAI API key is configured; to enable AI analysis, set `LLM_API_KEY` (or `OPENAI_API_KEY`) and optionally `LLM_MODEL` in `backend\.env`. The default model is `gpt-4o-mini`.

## Run on Windows (step by step)

1. **Install MongoDB** (one time). Either:
   - Install *MongoDB Community Server* for Windows from mongodb.com (keep "Install MongoD as a Service" ticked). It then runs automatically on `mongodb://localhost:27017`; or
   - With Docker Desktop, run `docker compose up -d mongo` from the project root; or
   - Use a free MongoDB Atlas cluster and paste its `mongodb+srv://...` string into `MONGODB_URI` (allow your IP under Network Access).

2. **Create the virtual environment and install packages** (PowerShell, from the `backend` folder, Python 3.11 to 3.13):

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1          # if blocked: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
Copy-Item ..\.env.example .env
```

3. **Edit `backend\.env`**: set `MONGODB_URI` if you are not using local MongoDB, and set `JWT_SECRET` to the output of
   `python -c "import secrets; print(secrets.token_urlsafe(48))"`.

4. **Start the API:**

```powershell
python dev.py
```

   Open http://127.0.0.1:8000/docs to try every endpoint in the browser. `GET /api/v1/health` shows `"database": "ok"` when MongoDB is connected. If MongoDB is not reachable the API stops at startup with a message saying so.

5. **Run the tests** (they need no database): `python -m pip install -r requirements-dev.txt` then `python -m pytest`.

## Sign-up and sign-in API

| Method | Path | Body / header | Returns |
|---|---|---|---|
| POST | `/api/v1/auth/signup` | `{"name", "email", "password"}` (password 8+ characters) | 201 with `access_token`, `user`, and `id`/`name`/`email` |
| POST | `/api/v1/auth/login` | `{"email", "password"}` | 200 with the same shape, or 401 "Incorrect email or password." |
| GET | `/api/v1/auth/me` | `Authorization: Bearer <access_token>` | the signed-in user, or 401 |

The frontend should save `access_token` after signup or login (for example in `localStorage`) and send it as `Authorization: Bearer <token>` on later requests. To protect any route, add `user: dict = Depends(get_current_user)` from `app.core.security`.

## Live interview development

Open the frontend at `http://localhost:3000/interview`, enter a target role, and choose **Start practice**. The room uses a secure browser context such as localhost or HTTPS. The frontend origin must be listed in `CORS_ALLOWED_ORIGINS`. The Next.js server forwards the interview WebSocket to the local API by default. Set `ORACY_API_BASE_URL` on the frontend server if the API runs at a different address, or set `NEXT_PUBLIC_API_BASE_URL` for a direct browser connection.

The browser reads each question aloud using system speech synthesis and mutes microphone analysis during playback. It sends mono 16 kHz PCM in packets of up to 100 ms over `/api/v1/interviews/live`. During each answer, the backend processes about three seconds of audio at a time. Faster-Whisper supplies the transcript, pace, pauses, and fillers. Local English rules flag common grammar patterns in the transcript. Wav2Vec 2.0 sends vocal tone separately so its inference can finish independently.

The API warms both models in the background by default. The first run downloads the checkpoints into `backend/models_cache`. To disable startup warm-up, set `INTERVIEW_PREWARM_MODELS=false`. Run the following command from `backend` to download and verify the models before opening the room.

```powershell
.\.venv\Scripts\python.exe -c "from app.services.interview_audio import models; print(type(models.whisper).__name__); print(type(models.tone_classifier[1]).__name__)"
```

Set `INTERVIEW_WHISPER_MODEL`, `INTERVIEW_TONE_MODEL`, or `INTERVIEW_MODEL_CACHE` to use alternate or pre-provisioned checkpoints. The default transcription model is English. MediaPipe runs in a browser worker, targets 30 fps, and sends one numerical summary per second. The UI displays the measured frame rate, which depends on the device and browser. The client and server keep active data in memory for the session.

When the participant enables AI coaching, the backend submits the aligned transcript, question text, and numerical telemetry to the configured provider. `INTERVIEW_LLM_MODEL` can select a model that supports structured outputs. The practice room can generate a measurement-based report when AI coaching is disabled or the provider is unavailable. The delivery-confidence score is a rolling coaching heuristic for practice.
