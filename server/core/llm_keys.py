"""
Provider API keys, stored encrypted and shared by everything that calls an LLM.

Lived inside the chat router until a second caller needed it. Kept deliberately
small: one lookup, and a failure to find a key is not an error here — the caller
decides whether it can proceed without one.
"""

import logging
import os
from typing import Optional

from core.database import DatabaseManager
from core.security import decrypt_api_key

logger = logging.getLogger(__name__)

#: Model used when a caller has no opinion. Cheap and fast, which suits the
#: short structured generations this is used for.
DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"


async def get_provider_api_key(provider_id: str) -> Optional[str]:
    """The decrypted key for a provider, or None if none is configured."""
    try:
        collection = DatabaseManager.get_collection("llm_settings")
        doc = await collection.find_one({"provider_id": provider_id})
        if doc and doc.get("api_key_encrypted"):
            return decrypt_api_key(doc["api_key_encrypted"])
    except Exception as e:
        logger.error(f"Failed to retrieve API key for {provider_id}: {e}")
    return None


async def get_active_model(provider_id: str, fallback: str = DEFAULT_GEMINI_MODEL) -> str:
    """The provider's active model id, falling back when none is marked active."""
    try:
        collection = DatabaseManager.get_collection("llm_settings")
        doc = await collection.find_one({"provider_id": provider_id})
        for model in (doc or {}).get("models", []):
            if model.get("isActive") and model.get("modelId"):
                return model["modelId"]
    except Exception as e:
        logger.error(f"Failed to read active model for {provider_id}: {e}")
    return fallback


async def get_gemini_api_key() -> Optional[str]:
    """A usable Gemini key, from the database or failing that the environment.

    The Settings screen is the intended source, but most deployments have only
    ever set GOOGLE_API_KEY in .env -- which is where the chat path picks it up
    from. Anything that can run a conversation should also be able to draft an
    agent, so look in both places rather than demanding the key be re-entered.
    """
    key = await get_provider_api_key("gemini")
    if key:
        return key

    from dotenv import load_dotenv
    load_dotenv()
    return os.environ.get("GOOGLE_API_KEY") or os.environ.get("GEMINI_API_KEY") or None
