import os
import asyncio
import json
import logging
import threading
from dataclasses import dataclass
from typing import Any, Optional
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse

from core.database import DatabaseManager
from core.security import decrypt_api_key
from api.schemas import ChatRequest, ChatResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/chat", tags=["chat"])

_workflow_lock = threading.Lock()


async def _load_platform_json(agent_id: str) -> dict:
    """Load agent's platformJson from MongoDB. Raises 404 if not found."""
    collection = DatabaseManager.get_collection("agent_documents")
    doc = await collection.find_one({"agentId": agent_id, "documentType": "platform_json"})
    if not doc or not doc.get("payload"):
        raise HTTPException(
            status_code=404,
            detail=f"Agent '{agent_id}' not found. Please save the agent in the Studio first."
        )
    return doc["payload"]


# Fields carried from the previous turn: what the user has already told us.
#
# Everything else is per-turn and must start clean — the analyst recomputes
# use_case and tool_workflow each turn, and stale tool_results would let a new
# workflow read the previous turn's data. Without this the agent forgets a
# MSISDN the moment it is given and re-elicits it on the next message.
_CARRIED_STATE_FIELDS = (
    "collected_info",
    "use_case_params",
    "missing_param_help",
    "next_slot",
    "slot_required",
    "user_sentiment",
)


def _make_state(state_dict: dict, user_message: str, conv_id: str, context: dict | None = None) -> Any:
    from vizuallib.models import StateModel

    state = StateModel()

    # Carry forward facts from the persisted state, then layer this request's
    # context on top (campaign deep-links, pre-identified subscriber, etc.).
    data = dict(state_dict.get("data") or {})
    if context:
        data.update({k: v for k, v in context.items() if v not in (None, "")})
    if data:
        state.data = data

    carried = []
    for field in _CARRIED_STATE_FIELDS:
        value = state_dict.get(field)
        if value in (None, "", {}, []):
            continue
        try:
            setattr(state, field, value)
            carried.append(field)
        except Exception as e:  # a shape the model won't accept
            logger.warning(f"[Chat] Could not restore '{field}': {e}")
    if carried:
        logger.info(f"[Chat] Restored from previous turn: {', '.join(carried)}")
    history = state_dict.get("conversation_history", [])
    if history:
        clean_history = []
        for msg in history:
            if isinstance(msg, dict):
                clean_history.append({
                    "role": str(msg.get("role", "user")),
                    "content": str(msg.get("content", "")),
                })
        state.conversation_history = clean_history

    state.reply = ""
    state.user_message = user_message
    state.user_id = "studio_user@agenticstudio.ai"

    if conv_id:
        state.conversation_id = conv_id

    return state


def _run_orchestrator(
    agent_key: str,
    agent_config: dict,
    tool_callables: list,
    llm_config: dict,
    state_dict: dict,
    user_message: str,
    conv_id: str,
    context: dict | None = None,
    event_sink: Any = None,
) -> dict:
    """Run one turn to completion. Blocking — always call via asyncio.to_thread.

    `event_sink`, when given, receives the framework's progress as it happens.
    It is the only difference between this and the non-streaming path.
    """
    if llm_config:
        model = llm_config.get("model")
        if model:
            os.environ["AI_AGENT_MODEL_NAME"] = model
            logger.info(f"[Chat] Injected AI_AGENT_MODEL_NAME='{model}'")

        studio_key = llm_config.get("apiKey")
        if studio_key and studio_key != "YOUR_GOOGLE_API_KEY_HERE":
            os.environ["GOOGLE_API_KEY"] = studio_key
            os.environ["GEMINI_API_KEY"] = studio_key
            logger.info("[Chat] Injected GOOGLE_API_KEY from Studio config")

    from dotenv import load_dotenv
    load_dotenv()

    import vizuallib.llmservices.geminillm as _gllm
    _gllm.AI_AGENT_MODEL_NAME = os.environ.get("AI_AGENT_MODEL_NAME", "gemini-2.5-flash")
    
    api_key = os.environ.get("GOOGLE_API_KEY") or os.environ.get("GEMINI_API_KEY")
    _gllm.GOOGLE_API_KEY = api_key if api_key else None
    logger.info(
        f"[Chat] Patched GeminiLLM module: model='{_gllm.AI_AGENT_MODEL_NAME}', "
        f"key_set={'yes' if _gllm.GOOGLE_API_KEY else 'no'}"
    )

    from vizuallib.agents.orchestrator import Orchestrator
    from vizuallib.models import StateModel

    # adapters/state_compat used to be applied here, monkeypatching four defects
    # into the obfuscated wheel at runtime. All four are now fixed in vizuallib
    # itself (the workflow code generator's read/write asymmetry, the empty
    # workflow guard, the analyst's duplicated tool list and its replace-instead
    # -of-merge memory), so the patches — and the module — are gone.

    state = _make_state(state_dict, user_message, conv_id, context)
    logger.info(f"[Orchestrator] Starting | agent='{agent_key}' | conv='{conv_id}' | msg='{user_message[:60]}...'")

    from adapters import tool_resolver

    # Turns are serialised process-wide. A second caller waits here with its
    # response already open, so say so rather than looking hung.
    if event_sink is not None and _workflow_lock.locked():
        event_sink.emit_raw(
            "status", agent="system",
            message="Waiting for the previous run to finish...",
        )

    with _workflow_lock:
        tool_resolver.begin_turn()
        orchestrator = Orchestrator(
            agent_key, agent_config, tool_callables, llm_config,
            event_sink=event_sink,
            # SessionManager owns the conversation store. Left enabled, the
            # framework's Recorder writes the same turn to the same collections
            # a second time -- and its update_conversation_state overwrites the
            # title and state we just saved.
            persist_messages=False,
        )
        result_state = orchestrator.process(state)
        failures = tool_resolver.turn_failures()

    if isinstance(result_state, dict):
        result_state = StateModel(**result_state)

    reply = result_state.reply or ""
    if not reply.strip():
        logger.warning("[Orchestrator] Empty reply returned from framework")
        reply = "I processed your request but couldn't generate a response. Please try again."

    logger.info(
        f"[Orchestrator] Done | use_case='{result_state.use_case}' | "
        f"reply_len={len(reply)} | tool_failures={len(failures)}"
    )

    payload = result_state.model_dump()
    # Carried out under a private key so the caller can gate the workflow cache;
    # popped there so it never reaches the persisted state.
    payload["_tool_failures"] = failures
    return payload


async def _get_provider_api_key(provider_id: str) -> Optional[str]:
    # Moved to core.llm_keys when the agent drafter needed the same lookup.
    from core.llm_keys import get_provider_api_key
    return await get_provider_api_key(provider_id)


def _require_vizuallib() -> None:
    import sys
    try:
        from vizuallib.agents.orchestrator import Orchestrator  # noqa: F401
    except ImportError as e:
        raise HTTPException(
            status_code=503,
            detail=f"vizuallib not available: {e}. Run: {sys.executable} -m pip install server/packages/win/vizuallib-1.1.0-py3-none-any.whl"
        )


@dataclass
class _Turn:
    """Everything needed to run one turn, resolved once."""
    agent_key: str
    agent_config: dict
    tool_callables: list
    llm_config: dict
    state_dict: dict
    conv_id: str
    session: Any


async def _prepare_turn(body: ChatRequest) -> _Turn:
    """Load the agent, wire its tools, and open its conversation.

    Shared by the blocking and streaming endpoints so the two cannot drift —
    a difference in how tools are injected between them would be invisible
    until an agent behaved differently depending on which screen called it.
    """
    from adapters.config_translator import translate_platform_to_vizuallib, make_agent_key
    from adapters.domain_injector import register_agent_domain
    from adapters.tool_resolver import resolve_tools
    from adapters.tools_map_bridge import inject_tools_into_namespace
    from adapters.session_manager import SessionManager

    platform_json = await _load_platform_json(body.agentId)
    agent_config, domain_config, llm_config = translate_platform_to_vizuallib(platform_json)

    provider = llm_config.get("provider", "google")
    provider_id = "gemini" if provider == "google" else provider
    db_api_key = await _get_provider_api_key(provider_id)
    if db_api_key:
        llm_config["apiKey"] = db_api_key
        logger.info(f"[Chat] Loaded encrypted API key from DB for provider '{provider_id}'")

    agent_name = platform_json.get("name", body.agentId)
    agent_key = make_agent_key(agent_name)

    tools_registry = platform_json.get("toolsRegistry", [])
    tool_callables = resolve_tools(tools_registry)

    from tools.system_tool import tools as _tools_config
    _tools_config.clear_injected()
    for tool_desc in tools_registry:
        t_name = tool_desc.get("name", "").lower().strip()
        t_name = t_name.replace(" ", "_").replace("-", "_")
        t_name = "".join(c for c in t_name if c.isalnum() or c == "_")
        if not t_name:
            continue

        if tool_desc.get("inputSchema"):
            _tools_config.inject_from_mcp_schema(t_name, tool_desc.get("description", ""), tool_desc.get("inputSchema"))
        else:
            _tools_config.inject(t_name, {
                "tool_name": t_name,
                "description": tool_desc.get("description", f"Tool: {t_name}"),
                "routing_rule": f"Use when the request requires: {tool_desc.get('description', '')}",
                "input_params": [],
                "output_data": "result",
                "save_to_state_as": "reply",
            })

    inject_tools_into_namespace(tool_callables)
    register_agent_domain(agent_key, domain_config)

    session = SessionManager(DatabaseManager.get_db())
    state_dict, conv_id = await session.get_or_create_state(body.conversationId, body.agentId)

    return _Turn(
        agent_key=agent_key,
        agent_config=agent_config,
        tool_callables=tool_callables,
        llm_config=llm_config,
        state_dict=state_dict,
        conv_id=conv_id,
        session=session,
    )


def _derive_title(result_dict: dict, use_case: str) -> str:
    title = use_case
    input_analysis = result_dict.get("input_analysis")
    if isinstance(input_analysis, dict):
        title = input_analysis.get("title", use_case) or use_case
    return str(title)


def _log_tool_failures(failures: list, use_case: str) -> None:
    if not failures:
        return
    names = ", ".join(f"{f['tool']} ({f['error'][:80]})" for f in failures)
    logger.error(
        f"[Chat] {len(failures)} tool failure(s) this turn "
        f"(use_case='{use_case}'): {names}"
    )


@router.post("", response_model=ChatResponse)
async def chat_endpoint(body: ChatRequest):
    _require_vizuallib()

    try:
        turn = await _prepare_turn(body)
        session, conv_id = turn.session, turn.conv_id
        await session.save_message(conv_id, "user", body.message, message_id=body.messageId)

        result_dict = await asyncio.to_thread(
            _run_orchestrator, turn.agent_key, turn.agent_config, turn.tool_callables,
            turn.llm_config, turn.state_dict, body.message, conv_id, body.context,
        )

        reply = result_dict.get("reply", "")
        if not reply.strip():
            reply = "I processed your request. Please try asking again if you need more help."

        use_case = result_dict.get("use_case", "")
        status = result_dict.get("status", "")

        _log_tool_failures(result_dict.pop("_tool_failures", []), use_case)

        # The workflow cache is not written: SessionManager.get_cached_workflow
        # has no callers, so every turn was paying a Mongo write for a document
        # nothing ever read — and a cached workflow from a turn whose tools
        # failed would have been the thing replayed. Restore the write here if
        # the read path is ever wired up.

        await session.save_message(conv_id, "assistant", reply)
        await session.save_state(conv_id, result_dict, title=_derive_title(result_dict, use_case))

        return ChatResponse(reply=reply, conversationId=conv_id, useCase=use_case, status=status)

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Chat error for agent '{body.agentId}': {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Chat processing failed: {str(e)}")


@router.post("/stream")
async def chat_stream_endpoint(body: ChatRequest, request: Request):
    """Same turn as POST /api/chat, reported as it happens.

    Server-sent events, one JSON object per `data:` line, terminated by a
    literal `[DONE]`. Event types come from vizuallib (`status`, `thought`,
    `plan`, `token`, `tool_call`, `tool_result`, `error`) plus a final
    `complete` carrying the conversation id, which the client needs because a
    new conversation is only assigned one here.

    Tokens attributed to the reply agent are the answer being written; every
    other event describes how the answer is being arrived at. Splitting on that
    is the client's job -- see `vizuallib.events.REPLY_AGENT`.

    Setup runs before the response opens so a missing agent or a bad API key is
    still an ordinary HTTP error rather than a 200 with an error event inside.
    """
    _require_vizuallib()

    from adapters.event_bus import QueueSink

    turn = await _prepare_turn(body)
    session, conv_id = turn.session, turn.conv_id
    await session.save_message(conv_id, "user", body.message, message_id=body.messageId)

    sink = QueueSink()

    async def run_turn() -> dict:
        """Run the turn and persist it, whether or not anyone is still reading.

        Deliberately independent of the response generator: if the browser goes
        away mid-turn, the work is already paid for and the customer may reopen
        the conversation, so the reply and its log are still written.
        """
        try:
            result_dict = await asyncio.to_thread(
                _run_orchestrator, turn.agent_key, turn.agent_config,
                turn.tool_callables, turn.llm_config, turn.state_dict,
                body.message, conv_id, body.context, sink,
            )
        finally:
            # Unblocks the drain loop on both the success and failure paths.
            sink.close()

        reply = result_dict.get("reply", "")
        if not reply.strip():
            reply = "I processed your request. Please try asking again if you need more help."

        use_case = result_dict.get("use_case", "")
        _log_tool_failures(result_dict.pop("_tool_failures", []), use_case)

        await session.save_message(conv_id, "assistant", reply)
        await session.save_state(conv_id, result_dict, title=_derive_title(result_dict, use_case))
        await session.save_turn_logs(conv_id, body.messageId, sink.entries)

        return {"reply": reply, "useCase": use_case, "status": result_dict.get("status", "")}

    async def event_stream():
        task = asyncio.create_task(run_turn())
        try:
            async for event in sink.drain():
                if await request.is_disconnected():
                    logger.info(f"[Chat] Client disconnected from stream for '{conv_id}'")
                    break
                yield f"data: {json.dumps(event, default=str)}\n\n"

            try:
                outcome = await task
                yield f"data: {json.dumps({'type': 'complete', 'conversationId': conv_id, **outcome}, default=str)}\n\n"
            except Exception as e:
                logger.error(f"[Chat] Stream turn failed for '{conv_id}': {e}", exc_info=True)
                yield f"data: {json.dumps({'type': 'error', 'agent': 'system', 'message': str(e)})}\n\n"
                yield f"data: {json.dumps({'type': 'complete', 'conversationId': conv_id})}\n\n"

            yield "data: [DONE]\n\n"
        finally:
            # A client that vanished still leaves a turn running; make sure it
            # is not awaited by nobody and its failure is not swallowed.
            if not task.done():
                task.add_done_callback(
                    lambda t: t.exception() and logger.error(
                        f"[Chat] Detached turn '{conv_id}' failed: {t.exception()}"
                    )
                )
            sink.close()

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            # nginx buffers proxied responses by default, which would hold every
            # token until the turn ended and make streaming look broken.
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/logs/{conversationId}/{messageId}")
async def get_turn_logs(conversationId: str, messageId: str):
    """Replay the execution log recorded while one turn was answered.

    Returns an empty list rather than 404 for a turn that predates execution
    logs, or one whose client never sent a messageId -- absent history is a
    normal state here, not an error.
    """
    from adapters.session_manager import SessionManager
    try:
        session = SessionManager(DatabaseManager.get_db())
        return {"logs": await session.get_turn_logs(conversationId, messageId)}
    except Exception as e:
        logger.error(f"Error getting turn logs: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to get turn logs")


@router.get("/conversations/{agentId}")
async def list_conversations(agentId: str):
    from adapters.session_manager import SessionManager
    try:
        session = SessionManager(DatabaseManager.get_db())
        conversations = await session.list_conversations(agentId)
        return {"conversations": conversations}
    except Exception as e:
        logger.error(f"Error listing conversations: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to list conversations")


@router.get("/history/{conversationId}")
async def get_chat_history(conversationId: str):
    from adapters.session_manager import SessionManager
    try:
        session = SessionManager(DatabaseManager.get_db())
        messages = await session.get_history(conversationId, limit=100)
        return {"messages": messages}
    except Exception as e:
        logger.error(f"Error getting history: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to get chat history")


@router.delete("/conversations/{conversationId}")
async def delete_conversation(conversationId: str):
    from adapters.session_manager import SessionManager
    try:
        session = SessionManager(DatabaseManager.get_db())
        await session.delete_conversation(conversationId)
        return {"message": "Conversation deleted"}
    except Exception as e:
        logger.error(f"Error deleting conversation: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to delete conversation")
