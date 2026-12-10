from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_JWT_SECRET = "dev-only-insecure-secret-set-JWT_SECRET-in-backend-env"
_BACKEND_ENV = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    app_env: str = "development"
    log_level: str = "INFO"
    cors_allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    # Optional pattern for deployed frontends, e.g. https://oracy[a-z0-9-]*\.vercel\.app
    cors_allowed_origin_regex: str | None = None
    # Local MongoDB by default. For MongoDB Atlas, paste the mongodb+srv:// string in backend/.env.
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db_name: str = "oracy_db"
    mongodb_timeout_ms: int = 5000

    # Sign-in tokens (JWT). Always set your own long random JWT_SECRET in backend/.env.
    jwt_secret: str = DEFAULT_JWT_SECRET
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 7

    interview_whisper_model: str = "tiny.en"
    interview_tone_model: str = "superb/wav2vec2-base-superb-er"
    interview_model_cache: Path = _BACKEND_ENV.parent / "models_cache"
    interview_llm_model: str | None = None
    interview_prewarm_models: bool = True
    # Off by default: the wav2vec2 tone model (torch) needs more memory than the free 512 MB server has; loading it
    # mid-interview could restart the server and the report never arrived. Set INTERVIEW_TONE_ENABLED=true on a bigger server.
    interview_tone_enabled: bool = False
    interview_max_minutes: int = 20
    interview_target_minutes: int = 15

    # Comma-separated emails that can open the admin panel (/dashboard/admin), e.g. ADMIN_EMAILS=me@example.com
    admin_emails: str = ""
    # Activity log entries are deleted automatically after this many days.
    activity_log_days: int = 180

    # Real-time AI interviewer (OpenAI Realtime API over WebRTC). Empty key = offline interviewer.
    realtime_api_key: str | None = None
    realtime_model: str = "gpt-realtime-2.1"
    realtime_voice: str = "marin"
    realtime_transcribe_model: str = "gpt-4o-transcribe"

    model_config = SettingsConfigDict(
        env_file=(".env", str(_BACKEND_ENV)),
        extra="ignore",
    )

    def origin_allowed(self, origin: str | None) -> bool:
        import re

        if not origin:
            return False
        if origin in self.cors_origins:
            return True
        return bool(self.cors_allowed_origin_regex and re.fullmatch(self.cors_allowed_origin_regex, origin))

    def is_admin_email(self, email: str | None) -> bool:
        admins = {item.strip().lower() for item in self.admin_emails.split(",") if item.strip()}
        return bool(email) and email.strip().lower() in admins

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_allowed_origins.split(",") if origin.strip()]


settings = Settings()
