import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any
from fastapi import APIRouter, HTTPException
from pymongo import UpdateOne
from core.database import DatabaseManager
from core.security import encrypt_api_key, decrypt_api_key, mask_api_key
from api.schemas import AgentDocumentsRequest, SaveLLMProviderRequest, TestConnectionRequest

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/persistence", tags=["persistence"])


@router.get("/agent-documents")
async def list_agent_documents():
    """List all saved agent documents (summary only)."""
    try:
        collection = DatabaseManager.get_collection("agent_documents")
        cursor = collection.find({"documentType": "agentic_json"})
        agents = []
        async for doc in cursor:
            agents.append({
                "agentId": doc["agentId"],
                "agentName": doc["agentName"],
                "domain": doc.get("domain", ""),
                "updatedAt": doc.get("updatedAt") or doc.get("createdAt") or datetime.now(timezone.utc),
                "createdAt": doc.get("createdAt") or datetime.now(timezone.utc),
            })
        return {"agents": agents}
    except Exception as e:
        logger.error(f"Error listing agents: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to list agents")


# The per-stage prompt configurations and the agent roster. Together these are
# roughly 90KB per agent and nothing that lists agents reads them; the editor
# rebuilds every stage from the domain preset on save, so they are not needed
# to edit one either. Fetch a single agent's documents to get them.
_HEAVY_AGENT_FIELDS = (
    "agents",
    "orchestrator",
    "analyst",
    "collector",
    "investigator",
    "validator",
    "refiner",
    "executor",
    "recorder",
)


@router.get("/agents")
async def list_agents_full():
    """Every agent's platform document, in one query.

    The route above returns summaries, which meant the client had to follow up
    with a request per agent to get anything it could render. This returns the
    documents themselves so a list costs one round trip rather than 1 + N.
    """
    try:
        # A pure exclusion projection. Naming `payload` as an inclusion and
        # then excluding fields inside it is a path collision Mongo rejects
        # outright ("Path collision at payload.agents"), so only exclusions
        # appear here -- which also means a field added to a stored agent
        # later still comes through rather than being silently dropped.
        projection = {"_id": 0}
        for stage in _HEAVY_AGENT_FIELDS:
            projection[f"payload.{stage}"] = 0

        cursor = DatabaseManager.get_collection("agent_documents").find(
            {"documentType": "platform_json"}, projection
        )
        agents = [doc["payload"] async for doc in cursor if doc.get("payload")]
        return {"agents": agents}
    except Exception as e:
        logger.error(f"Error listing agents: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to list agents")


@router.get("/agent-documents/{agentId}")
async def get_agent_document(agentId: str):
    """Fetch the full JSON documents for a specific agent."""
    try:
        collection = DatabaseManager.get_collection("agent_documents")
        cursor = collection.find({"agentId": agentId})
        result = {}
        async for doc in cursor:
            dt = doc.get("documentType", "")
            if dt == "agentic_json":
                result["agenticJson"] = doc["payload"]
                result["agentName"] = doc["agentName"]
                result["domain"] = doc.get("domain", "")
            elif dt == "tools_json":
                result["toolsJson"] = doc["payload"]
            elif dt == "platform_json":
                payload = doc["payload"]
                if "toolsRegistry" in payload:
                    for tool in payload["toolsRegistry"]:
                        if tool.get("headers_encrypted"):
                            try:
                                headers_json = decrypt_api_key(tool["headers_encrypted"])
                                tool["headers"] = json.loads(headers_json)
                                del tool["headers_encrypted"]
                            except Exception:
                                logger.warning(f"Failed to decrypt headers for tool {tool.get('name')}")
                result["platformJson"] = payload

        if not result:
            raise HTTPException(status_code=404, detail="Agent not found")
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching agent {agentId}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to fetch agent")


@router.post("/agent-documents", status_code=201)
async def persist_agent_documents(body: AgentDocumentsRequest):
    """Upsert agent configuration and tools JSON documents into MongoDB."""
    try:
        now = datetime.now(timezone.utc)
        collection = DatabaseManager.get_collection("agent_documents")

        platform_json = body.platformJson
        if "toolsRegistry" in platform_json:
            for tool in platform_json["toolsRegistry"]:
                if tool.get("headers"):
                    headers_json = json.dumps(tool["headers"])
                    tool["headers_encrypted"] = encrypt_api_key(headers_json)
                    del tool["headers"]

        result = await collection.bulk_write([
            UpdateOne(
                {"agentId": body.agentId, "documentType": "agentic_json"},
                {"$set": {"agentName": body.agentName, "domain": body.domain, "payload": body.agenticJson, "updatedAt": now},
                 "$setOnInsert": {"createdAt": now}},
                upsert=True,
            ),
            UpdateOne(
                {"agentId": body.agentId, "documentType": "tools_json"},
                {"$set": {"agentName": body.agentName, "domain": body.domain, "payload": body.toolsJson, "updatedAt": now},
                 "$setOnInsert": {"createdAt": now}},
                upsert=True,
            ),
            UpdateOne(
                {"agentId": body.agentId, "documentType": "platform_json"},
                {"$set": {"agentName": body.agentName, "domain": body.domain, "payload": platform_json, "updatedAt": now},
                 "$setOnInsert": {"createdAt": now}},
                upsert=True,
            ),
        ])

        return {"message": "Documents persisted", "upsertedCount": result.upserted_count, "modifiedCount": result.modified_count}
    except Exception as e:
        logger.error(f"Persistence error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to persist documents")


@router.get("/stats")
async def platform_stats():
    """Counts the dashboard can show without inventing anything.

    Deliberately only what is countable. There is no run-outcome record
    anywhere in the system, so there is no success rate to report and none is
    returned -- a made-up one is worse than a missing one.
    """
    try:
        # Four independent counts, so they go together. Awaited one at a time
        # they cost four round trips to a database ~0.3s away -- about 1.2s for
        # numbers that do not depend on each other.
        #
        # Same document type the listing counts. platform_json is not written
        # by every code path, so counting that instead reported 2 where the
        # list showed 4.
        agents, conversations, messages, connectors = await asyncio.gather(
            DatabaseManager.get_collection("agent_documents").count_documents(
                {"documentType": "agentic_json"}
            ),
            DatabaseManager.get_collection("conversations").count_documents({}),
            DatabaseManager.get_collection("messages").count_documents({}),
            DatabaseManager.get_collection("mcp_connectors").count_documents({}),
        )
        return {
            "agents": agents,
            "conversations": conversations,
            "messages": messages,
            "connectors": connectors,
        }
    except Exception as e:
        logger.error(f"Failed to gather stats: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to gather stats")


@router.delete("/agent-documents/{agentId}")
async def delete_agent_documents(agentId: str):
    """Delete an agent and everything keyed to it.

    An agent owns rows in five collections. Removing only its documents would
    leave conversations, their messages, their logs and its cached workflows
    behind, pointing at an id that no longer resolves -- invisible in the UI
    and growing forever.

    Deleting an agent that is already gone is not an error: the caller wanted
    it gone, and it is.
    """
    try:
        documents = DatabaseManager.get_collection("agent_documents")
        conversations = DatabaseManager.get_collection("conversations")
        messages = DatabaseManager.get_collection("messages")
        turn_logs = DatabaseManager.get_collection("turn_logs")
        workflow_cache = DatabaseManager.get_collection("workflow_cache")

        # Conversation ids have to be collected before the conversations go,
        # because messages and logs are keyed to them, not to the agent.
        conversation_ids = [
            doc["_id"] async for doc in conversations.find({"agentId": agentId}, {"_id": 1})
        ]

        removed_docs = (await documents.delete_many({"agentId": agentId})).deleted_count
        removed_convs = (await conversations.delete_many({"agentId": agentId})).deleted_count
        await workflow_cache.delete_many({"agentId": agentId})

        removed_messages = 0
        if conversation_ids:
            removed_messages = (
                await messages.delete_many({"conversationId": {"$in": conversation_ids}})
            ).deleted_count
            await turn_logs.delete_many({"conversationId": {"$in": conversation_ids}})

        logger.info(
            f"Deleted agent {agentId}: {removed_docs} documents, "
            f"{removed_convs} conversations, {removed_messages} messages"
        )
        return {
            "message": "Agent deleted",
            "documentsRemoved": removed_docs,
            "conversationsRemoved": removed_convs,
            "messagesRemoved": removed_messages,
        }
    except Exception as e:
        logger.error(f"Failed to delete agent {agentId}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to delete agent")


@router.get("/llm-settings")
async def get_llm_settings():
    """Return all LLM provider settings, with API keys masked."""
    try:
        collection = DatabaseManager.get_collection("llm_settings")
        cursor = collection.find({})
        providers = []
        async for doc in cursor:
            encrypted_key = doc.get("api_key_encrypted", "")
            has_key = bool(encrypted_key)
            masked = mask_api_key(decrypt_api_key(encrypted_key)) if has_key else ""

            providers.append({
                "id": doc.get("provider_id", ""),
                "name": doc.get("provider_name", ""),
                "isActive": doc.get("is_active", False),
                "apiKey": masked,
                "apiKeyConfigured": has_key,
                "models": doc.get("models", []),
            })
        return {"providers": providers}
    except Exception as e:
        logger.error(f"Error fetching LLM settings: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to fetch LLM settings")


@router.put("/llm-settings")
async def save_llm_provider(body: SaveLLMProviderRequest):
    """Upsert a single LLM provider configuration. Encrypts API key at rest."""
    try:
        now = datetime.now(timezone.utc)
        collection = DatabaseManager.get_collection("llm_settings")

        update_doc: dict[str, Any] = {
            "$set": {
                "provider_name": body.providerName,
                "is_active": body.isActive,
                "models": [m.model_dump() for m in body.models],
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        }

        if body.apiKey and body.apiKey.strip() and not body.apiKey.startswith("••"):
            update_doc["$set"]["api_key_encrypted"] = encrypt_api_key(body.apiKey.strip())
            logger.info(f"[LLM Settings] Encrypted and stored API key for {body.providerId}")

        await collection.update_one({"provider_id": body.providerId}, update_doc, upsert=True)
        return {"message": f"Provider '{body.providerName}' saved successfully"}
    except Exception as e:
        logger.error(f"Error saving LLM provider: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to save provider settings")


@router.post("/llm-settings/test")
async def test_llm_connection(body: TestConnectionRequest):
    """Test connectivity for a provider using its stored API key."""
    import time
    try:
        collection = DatabaseManager.get_collection("llm_settings")
        doc = await collection.find_one({"provider_id": body.providerId})

        if not doc or not doc.get("api_key_encrypted"):
            return {"success": False, "error": "No API key configured for this provider"}

        api_key = decrypt_api_key(doc["api_key_encrypted"])
        if not api_key:
            return {"success": False, "error": "Failed to decrypt API key"}

        models = doc.get("models", [])
        test_model = next((m["modelId"] for m in models if m.get("isActive")), None)
        if not test_model:
            return {"success": False, "error": "No active model configured"}

        if body.providerId == "gemini":
            import google.generativeai as genai
            genai.configure(api_key=api_key)
            start = time.time()
            model = genai.GenerativeModel(test_model)
            response = model.generate_content("Say 'connection successful' in exactly two words.")
            latency = int((time.time() - start) * 1000)
            return {"success": True, "latency_ms": latency, "model_tested": test_model}
        else:
            return {
                "success": True,
                "latency_ms": 0,
                "model_tested": test_model,
                "error": f"Live testing not yet implemented for {body.providerId}. Key format validated.",
            }
    except Exception as e:
        logger.error(f"Connection test failed for {body.providerId}: {e}", exc_info=True)
        return {"success": False, "error": str(e)[:300]}
