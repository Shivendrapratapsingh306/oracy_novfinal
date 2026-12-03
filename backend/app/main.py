import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.core.config import DEFAULT_JWT_SECRET, settings
from app.core.database import connect_to_mongo, close_mongo_connection
from app.api.v1.router import api_router
from app.services.interview_audio import models


logging.basicConfig(level=settings.log_level.upper(), format="%(levelname)s %(name)s: %(message)s")


async def warm_interview_models():
    await asyncio.to_thread(models.warm, "speech")
    if settings.interview_tone_enabled:
        await asyncio.to_thread(models.warm, "tone")


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.jwt_secret == DEFAULT_JWT_SECRET:
        logging.getLogger("app").warning("JWT_SECRET is not set in backend/.env; using an insecure development secret.")
    await connect_to_mongo()
    warmup = asyncio.create_task(warm_interview_models()) if settings.interview_prewarm_models else None
    try:
        yield
    finally:
        if warmup is not None:
            warmup.cancel()
            await asyncio.gather(warmup, return_exceptions=True)
        await close_mongo_connection()


app = FastAPI(title="Oracy API", version="0.1.0", lifespan=lifespan)

app.add_middleware(GZipMiddleware, minimum_size=800)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.cors_allowed_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api/v1")
