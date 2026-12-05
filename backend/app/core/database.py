import logging

from pymongo import AsyncMongoClient
from pymongo.errors import PyMongoError

from app.core.config import settings

logger = logging.getLogger(__name__)

client: AsyncMongoClient | None = None
db = None


def get_db():
    return db


async def connect_to_mongo():
    """Connect to MongoDB and fail fast with a readable message if it is not reachable."""
    global client, db
    client = AsyncMongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=settings.mongodb_timeout_ms,
                              tz_aware=True)
    try:
        await client.admin.command("ping")
    except PyMongoError as exc:
        await client.close()
        client = None
        raise RuntimeError(
            f"Could not connect to MongoDB at MONGODB_URI ({_redact(settings.mongodb_uri)}). "
            "Start MongoDB (the 'MongoDB' Windows service, or 'docker compose up -d mongo'), "
            "or for Atlas check the connection string and that your IP is allowed in Network Access."
        ) from exc
    db = client[settings.mongodb_db_name]
    await ensure_indexes(db)
    logger.info("Connected to MongoDB database '%s'", settings.mongodb_db_name)


async def ensure_indexes(database):
    await database["users"].create_index("email", unique=True)
    await database["interview_sessions"].create_index([("user_id", 1), ("started_at", -1)])
    # One-time WebSocket tickets are removed by MongoDB shortly after they expire.
    await database["interview_tickets"].create_index("expires_at", expireAfterSeconds=0)
    await database["activity_log"].create_index([("at", -1)])
    await database["activity_log"].create_index([("user_id", 1), ("at", -1)])
    await database["activity_log"].create_index("expires_at", expireAfterSeconds=0)


async def close_mongo_connection():
    global client, db
    if client is not None:
        await client.close()
    client = None
    db = None


async def ping() -> bool:
    if client is None:
        return False
    try:
        await client.admin.command("ping")
        return True
    except PyMongoError:
        return False


def _redact(uri: str) -> str:
    # Hide the password in mongodb://user:password@host URIs before printing.
    if "@" in uri and "://" in uri:
        scheme, rest = uri.split("://", 1)
        credentials, host = rest.split("@", 1)
        user = credentials.split(":", 1)[0]
        return f"{scheme}://{user}:****@{host}"
    return uri
