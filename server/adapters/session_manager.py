"""
Session Manager: Persist conversation state and messages across chat turns.

MongoDB collections:
  - conversations:  {_id: conv_id, agentId, title, createdAt, updatedAt, state: {...}}
  - messages:       {conversationId, messageId, role, content, createdAt}
  - turn_logs:      {_id: messageId, conversationId, logs: [...], createdAt}
  - workflow_cache: {agentId, use_case, workflow_json, hit_count, createdAt, updatedAt}

Design principle: conversation_history is NEVER stored in the `state` snapshot —
it is always reloaded fresh from the `messages` collection. This prevents stale
or duplicate messages in the LLM context.
"""

import logging
from datetime import datetime, timezone
from typing import Any, Optional

from motor.motor_asyncio import AsyncIOMotorDatabase

logger = logging.getLogger(__name__)


class SessionManager:
    """Manages conversation state persistence in MongoDB."""

    def __init__(self, db: AsyncIOMotorDatabase):
        self.conversations = db["conversations"]
        self.messages = db["messages"]
        self.turn_logs = db["turn_logs"]
        self.workflow_cache = db["workflow_cache"]

    # ------------------------------------------------------------------
    # Conversation State
    # ------------------------------------------------------------------

    async def get_or_create_state(
        self, conversation_id: str, agent_id: str
    ) -> tuple[dict, str]:
        """
        Load existing conversation state or create a new one.

        For existing conversations:
          - Loads state snapshot from `conversations` collection
          - Reloads conversation_history fresh from `messages` collection

        For new conversations:
          - Creates a new document in `conversations`
          - Returns empty state dict (fresh StateModel will be created)

        Returns:
            (state_dict, conversation_id)
            where state_dict contains 'conversation_history' key with message list
        """
        if conversation_id:
            doc = await self.conversations.find_one({"_id": conversation_id})
            if doc:
                # Start with the saved state snapshot (without history)
                state = dict(doc.get("state", {}))
                # Always reload history fresh from messages collection
                history = await self.get_history(conversation_id, limit=50)
                state["conversation_history"] = history
                logger.info(
                    f"Loaded state for conv '{conversation_id}' | "
                    f"history_len={len(history)}"
                )
                return state, conversation_id

        # New conversation — generate ID
        now = datetime.now(timezone.utc)
        conv_id = f"{agent_id}_{int(now.timestamp() * 1000)}"

        await self.conversations.insert_one({
            "_id": conv_id,
            "agentId": agent_id,
            "title": "",
            "createdAt": now,
            "updatedAt": now,
            "state": {},
        })

        logger.info(f"Created new conversation: '{conv_id}'")
        # Return empty dict — _make_state will create a fresh StateModel
        return {"conversation_history": []}, conv_id

    async def save_state(
        self,
        conversation_id: str,
        state_dict: dict,
        title: str = "",
    ) -> None:
        """
        Persist the current StateModel snapshot.
        Strips conversation_history (always reloaded from messages).
        Also strips None values to keep the doc clean.
        """
        now = datetime.now(timezone.utc)

        # Remove history (reloaded each turn) and None values
        skip_keys = {"conversation_history"}
        clean_state: dict[str, Any] = {}
        for k, v in state_dict.items():
            if k in skip_keys:
                continue
            if v is None:
                continue
            # Only store serializable primitives / simple containers
            if isinstance(v, (str, int, float, bool, list, dict)):
                clean_state[k] = v

        update_doc: dict[str, Any] = {
            "state": clean_state,
            "updatedAt": now,
        }
        if title:
            update_doc["title"] = title

        await self.conversations.update_one(
            {"_id": conversation_id},
            {"$set": update_doc},
        )
        logger.debug(f"Saved state for conv '{conversation_id}' | title='{title}'")

    # ------------------------------------------------------------------
    # Messages
    # ------------------------------------------------------------------

    async def save_message(
        self, conversation_id: str, role: str, content: str,
        message_id: str = "",
    ) -> None:
        """Save a single chat message (role = 'user' | 'assistant').

        `message_id` is the client-generated id for the turn. It is what ties a
        message to the execution log recorded while it was being answered, so
        the log pane can be repopulated when an old conversation is reopened.
        Messages saved without one simply have no replayable log.
        """
        if not content or not content.strip():
            return
        doc: dict[str, Any] = {
            "conversationId": conversation_id,
            "role": role,
            "content": content.strip(),
            "createdAt": datetime.now(timezone.utc),
        }
        if message_id:
            doc["messageId"] = message_id
        await self.messages.insert_one(doc)

    async def get_history(
        self, conversation_id: str, limit: int = 50
    ) -> list[dict]:
        """
        Retrieve recent messages in chronological order (oldest first).
        Each message is a plain dict: {"role": "user"|"assistant", "content": "..."}
        This format matches what vizuallib StateModel.conversation_history expects.
        """
        # `userId` is the tell for rows written by vizuallib's own Recorder,
        # which used to persist every turn alongside this one -- so a
        # conversation from before that was turned off holds each message
        # twice, once from each writer. Ours never sets userId, so excluding it
        # shows each turn once without having to migrate the old data.
        cursor = (
            self.messages
            .find(
                {"conversationId": conversation_id, "userId": {"$exists": False}},
                {"_id": 0, "role": 1, "content": 1, "messageId": 1}
            )
            .sort("createdAt", 1)
            .limit(limit)
        )
        messages: list[dict] = []
        async for doc in cursor:
            message = {
                "role": doc.get("role", "user"),
                "content": doc.get("content", ""),
            }
            # Only present on turns recorded since execution logs existed. The
            # key is omitted rather than blank so it stays absent from the
            # conversation_history dicts handed to vizuallib.
            if doc.get("messageId"):
                message["messageId"] = doc["messageId"]
            messages.append(message)
        return messages

    # ------------------------------------------------------------------
    # Conversations List
    # ------------------------------------------------------------------

    async def list_conversations(self, agent_id: str) -> list[dict]:
        """List all conversations for a specific agent (newest first)."""
        cursor = (
            self.conversations
            .find({"agentId": agent_id}, {"state": 0})   # exclude large state
            .sort("updatedAt", -1)
            .limit(100)
        )
        results: list[dict] = []
        async for doc in cursor:
            results.append({
                "conversationId": doc["_id"],
                "agentId": doc.get("agentId", ""),
                "title": doc.get("title") or "New Chat",
                "createdAt": doc.get("createdAt"),
                "updatedAt": doc.get("updatedAt"),
            })
        return results

    async def delete_conversation(self, conversation_id: str) -> None:
        """Delete a conversation, its messages and their execution logs."""
        await self.conversations.delete_one({"_id": conversation_id})
        await self.messages.delete_many({"conversationId": conversation_id})
        await self.turn_logs.delete_many({"conversationId": conversation_id})
        logger.info(f"Deleted conversation: '{conversation_id}'")

    # ------------------------------------------------------------------
    # Execution Logs
    # ------------------------------------------------------------------

    async def save_turn_logs(
        self, conversation_id: str, message_id: str, logs: list[dict]
    ) -> None:
        """Store the execution events emitted while answering one turn.

        Written once, after the stream drains, rather than appended per event:
        a turn produces hundreds of token events and one write beats hundreds.
        Keyed by message_id so reopening a conversation can restore the log
        alongside the reply it explains.
        """
        if not message_id or not logs:
            return
        try:
            await self.turn_logs.update_one(
                {"_id": message_id},
                {"$set": {
                    "conversationId": conversation_id,
                    "logs": logs,
                    "createdAt": datetime.now(timezone.utc),
                }},
                upsert=True,
            )
        except Exception as e:
            # A turn that answered correctly must not fail because its log
            # could not be filed.
            logger.error(f"Could not save turn logs for '{message_id}': {e}")

    async def get_turn_logs(
        self, conversation_id: str, message_id: str
    ) -> list[dict]:
        """Replay the execution log for one turn. Empty when none was stored."""
        doc = await self.turn_logs.find_one(
            {"_id": message_id, "conversationId": conversation_id}
        )
        return list(doc.get("logs", [])) if doc else []

    # ------------------------------------------------------------------
    # Workflow Cache
    # ------------------------------------------------------------------

    async def get_cached_workflow(
        self, agent_id: str, use_case: str
    ) -> Optional[dict]:
        """
        Return cached workflow JSON for this agent + use_case, or None.
        Allows the Analyst to skip re-generating identical workflows.
        """
        doc = await self.workflow_cache.find_one({
            "agentId": agent_id,
            "use_case": use_case,
        })
        if doc:
            logger.info(f"Workflow cache hit: {agent_id}/{use_case}")
            return doc.get("workflow_json")
        return None

    async def cache_workflow(
        self, agent_id: str, use_case: str, workflow_json: dict
    ) -> None:
        """Upsert a workflow JSON for future reuse."""
        now = datetime.now(timezone.utc)
        await self.workflow_cache.update_one(
            {"agentId": agent_id, "use_case": use_case},
            {
                "$set": {
                    "workflow_json": workflow_json,
                    "updatedAt": now,
                },
                "$inc": {"hit_count": 1},
                "$setOnInsert": {"createdAt": now},
            },
            upsert=True,
        )
        logger.info(f"Cached workflow: {agent_id}/{use_case}")
