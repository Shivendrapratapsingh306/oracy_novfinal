# Backend image for Hugging Face Spaces (Docker SDK) or any container host.
FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user PATH=/home/user/.local/bin:$PATH PYTHONUNBUFFERED=1 \
    CORS_ALLOWED_ORIGIN_REGEX="https://oracy[a-z0-9-]*\\.vercel\\.app" \
    INTERVIEW_MODEL_CACHE=/home/user/models_cache
WORKDIR /home/user/app

COPY --chown=user requirements.txt .
# CPU-only PyTorch keeps the image small enough for free hardware.
RUN pip install --no-cache-dir --user torch --index-url https://download.pytorch.org/whl/cpu \
 && pip install --no-cache-dir --user -r requirements.txt

COPY --chown=user app ./app
# Download the speech models at build time so the first interview starts quickly.
RUN python -c "from app.services.interview_audio import models; models.warm('speech'); models.warm('tone')" || true

EXPOSE 7860
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860} --proxy-headers --forwarded-allow-ips='*'"]
