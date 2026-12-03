import logging
from typing import Optional
from motor.motor_asyncio import AsyncIOMotorClient
from core.config import settings

logger = logging.getLogger(__name__)


class DatabaseManager:
    client: Optional[AsyncIOMotorClient] = None

    @classmethod
    async def connect(cls):
        """Initialize MongoDB connection."""
        if cls.client is None:
            logger.info("Connecting to MongoDB...")
            cls.client = AsyncIOMotorClient(settings.mongo_uri)
            await cls.client.admin.command("ping")
            logger.info("MongoDB connected ✓")
            await cls._ensure_indexes()

    # Every field these name is one an existing query filters on. Kept here
    # rather than in a migration because create_index is idempotent and this
    # runs once per process.
    _INDEXES = {
        "agent_documents": [
            ([("agentId", 1), ("documentType", 1)], {"name": "agentId_documentType"}),
            ([("documentType", 1)], {"name": "documentType"}),
        ],
        "conversations": [([("agentId", 1), ("updatedAt", -1)], {"name": "agentId_updatedAt"})],
        "messages": [([("conversationId", 1), ("createdAt", 1)], {"name": "conversationId_createdAt"})],
        "turn_logs": [([("conversationId", 1)], {"name": "conversationId"})],
        "workflow_cache": [([("agentId", 1), ("use_case", 1)], {"name": "agentId_useCase"})],
        "mcp_connectors": [([("url", 1)], {"name": "url"})],
    }

    @classmethod
    async def _ensure_indexes(cls):
        """Create the indexes the app's queries need.

        Never fatal: an index that cannot be built is a performance problem,
        not a reason to refuse to start. A read-only or restricted database
        user is the usual cause and the app still works without them.
        """
        db = cls.client[settings.mongo_db]
        created = 0
        for collection, specs in cls._INDEXES.items():
            for keys, options in specs:
                try:
                    await db[collection].create_index(keys, background=True, **options)
                    created += 1
                except Exception as e:
                    logger.warning(f"Could not create index {options['name']} on {collection}: {e}")
        logger.info(f"MongoDB indexes ensured ({created})")

    @classmethod
    def disconnect(cls):
        """Close MongoDB connection."""
        if cls.client is not None:
            cls.client.close()
            cls.client = None
            logger.info("MongoDB connection closed")

    @classmethod
    def get_db(cls):
        """Return the database instance."""
        if cls.client is None:
            raise RuntimeError("Database not initialized")
        return cls.client[settings.mongo_db]

    @classmethod
    def get_collection(cls, name: str):
        """Return a specific collection."""
        return cls.get_db()[name]


# Helper functions for backward compatibility in refactoring
def get_db():
    return DatabaseManager.get_db()


def get_collection():
    return DatabaseManager.get_collection("agent_documents")


def get_llm_settings_collection():
    return DatabaseManager.get_collection("llm_settings")
