from motor.motor_asyncio import AsyncIOMotorClient

from backend.app.config import settings


client = None
database = None


async def connect_db():
    global client, database

    if not settings.mongodb_uri:
        raise RuntimeError("MONGODB_URI is not configured.")

    client = AsyncIOMotorClient(
        settings.mongodb_uri,
        serverSelectionTimeoutMS=30000,
        tz_aware=True,
    )

    try:
        await client.admin.command("ping")
        database = client[settings.mongodb_db_name]
        await database["briefs"].create_index(
        [("session_id", 1), ("created_at", -1)],
        name="session_history_idx",
)

    except Exception:
        client.close()
        client = None
        database = None
        raise


async def close_db():
    global client, database

    if client is not None:
        client.close()

    client = None
    database = None


def get_database():
    if database is None:
        raise RuntimeError("Database connection is not initialized.")

    return database


def get_briefs_collection():
    return get_database()["briefs"]