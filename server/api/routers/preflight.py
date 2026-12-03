"""
Preflight: one call that answers "is this deployment actually ready?".

Every failure mode we've hit in practice is silent at runtime — a tool URL that
points at loopback, a missing API key, an MCP server that's up but serving a
stale tool set, an agent referencing a tool the server no longer exposes. Each
one surfaces as the agent politely apologising mid-conversation.

    GET /api/persistence/preflight

Returns a check-by-check report and an overall `ready` flag, so the answer is
known before a demo instead of during one.
"""

import logging
import os
from typing import Any

from fastapi import APIRouter

from core.database import DatabaseManager

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/persistence", tags=["preflight"])

#: Tool types that don't live on the MCP server and so aren't checked against it.
_NON_MCP_TYPES = {"standard", "tmf_api"}


def _check(name: str, ok: bool, detail: str, **extra: Any) -> dict:
    return {"check": name, "ok": ok, "detail": detail, **extra}


def _root_cause(error: BaseException) -> str:
    """Flatten an ExceptionGroup to the cause a human can act on.

    The MCP SDK runs its transports in a TaskGroup, so a plain connection
    refusal surfaces as 'unhandled errors in a TaskGroup (1 sub-exception)' —
    which says nothing. Unwrap to the leaf.
    """
    seen, current = [], error
    while True:
        nested = getattr(current, "exceptions", None)
        if not nested:
            break
        current = nested[0]
    seen.append(f"{type(current).__name__}: {current}")
    return "; ".join(seen)


async def _check_mongo() -> dict:
    try:
        await DatabaseManager.get_db().command("ping")
        return _check("mongodb", True, "reachable")
    except Exception as e:
        return _check("mongodb", False, f"unreachable: {e}")


def _check_vizuallib() -> dict:
    try:
        from vizuallib.agents.orchestrator import Orchestrator  # noqa: F401
        from vizuallib.models import StateModel  # noqa: F401
        return _check("vizuallib", True, "importable")
    except Exception as e:
        return _check("vizuallib", False, f"import failed: {e}")


async def _check_llm_key() -> dict:
    """A key must be present somewhere — env or the encrypted settings store."""
    if os.getenv("GOOGLE_API_KEY") or os.getenv("GEMINI_API_KEY"):
        return _check("llm_key", True, "present in environment")

    try:
        doc = await DatabaseManager.get_collection("llm_settings").find_one(
            {"provider_id": "gemini"}
        )
        if doc and doc.get("api_key_encrypted"):
            return _check("llm_key", True, "present in llm_settings")
    except Exception as e:
        return _check("llm_key", False, f"could not read llm_settings: {e}")

    return _check(
        "llm_key", False,
        "no GOOGLE_API_KEY / GEMINI_API_KEY in the environment and none stored",
    )


async def _live_mcp_tools() -> tuple[set[str], dict]:
    """Tool names the configured MCP server currently exposes."""
    from adapters.tool_resolver import configured_mcp_url
    from api.routers.mcp import _discover_tools_sse, _discover_tools_streamable_http

    url = configured_mcp_url()
    if not url:
        return set(), _check(
            "mcp_server", False,
            "no TELCO_MCP_SERVER_URL / VITE_TELCO_MCP_SERVER_URL configured",
        )

    errors = []
    for transport, discover in (("sse", _discover_tools_sse),
                                ("streamable-http", _discover_tools_streamable_http)):
        try:
            tools = await discover(url)
            names = {t.get("name") for t in tools if t.get("name")}
            return names, _check(
                "mcp_server", True, f"{len(names)} tools via {transport}", url=url,
            )
        except Exception as e:
            errors.append(f"{transport}: {_root_cause(e)}")

    return set(), _check("mcp_server", False, f"unreachable — {'; '.join(errors)}", url=url)


async def _check_agents(live_tools: set[str], mcp_ok: bool) -> dict:
    """Every saved agent's tools must resolve against the live MCP server."""
    from adapters.tool_resolver import resolve_mcp_url

    if not mcp_ok:
        # Reporting "ok" here would be a false green: without the live tool list
        # there is nothing to check the agents against.
        return _check(
            "agents", False,
            "not verified — the MCP server is unreachable, so agent tools "
            "could not be checked",
        )

    try:
        cursor = DatabaseManager.get_collection("agent_documents").find(
            {"documentType": "platform_json"}
        )
        docs = await cursor.to_list(length=200)
    except Exception as e:
        return _check("agents", False, f"could not read agents: {e}")

    from urllib.parse import urlsplit
    from adapters.tool_resolver import configured_mcp_url

    configured_host = urlsplit(configured_mcp_url()).netloc

    agents, problems = [], 0
    for doc in docs:
        payload = doc.get("payload") or {}
        registry = payload.get("toolsRegistry") or []

        rewritten, missing, external = [], [], 0
        for tool in registry:
            name = tool.get("name", "")
            if tool.get("toolType") in _NON_MCP_TYPES:
                continue
            url = tool.get("url", "")
            resolved = resolve_mcp_url(url)
            if resolved != url:
                rewritten.append(name)

            # Only tools served by the configured MCP server can be checked
            # against its tool list. An agent may also use third-party servers
            # (DeepWiki, Composio, ...) whose catalogue we know nothing about.
            if urlsplit(resolved).netloc != configured_host:
                external += 1
                continue
            if name not in live_tools:
                missing.append(name)

        entry = {
            "agentId": doc.get("agentId"),
            "name": payload.get("name"),
            "tools": len(registry),
            "ok": not missing,
        }
        if rewritten:
            # Not a failure — resolve_mcp_url fixes these at call time — but it
            # means the agent was saved against a different environment.
            entry["url_rewritten"] = rewritten
        if external:
            entry["external_mcp_tools"] = external
        if missing:
            entry["missing_from_mcp_server"] = missing
            problems += 1
        agents.append(entry)

    detail = f"{len(agents)} agents, {problems} with tools the MCP server doesn't expose"
    return _check("agents", problems == 0, detail, agents=agents)


async def _check_faq_index() -> dict:
    """Ask the MCP server whether faq_bot has documents to answer from."""
    from adapters.tool_resolver import _invoke_mcp_tool, configured_mcp_url

    url = configured_mcp_url()
    if not url:
        return _check("faq_index", False, "no MCP server configured")

    try:
        raw = await _invoke_mcp_tool("get_faq_index_status", url, {},
                                     preferred_transport="sse")
    except Exception as e:
        return _check("faq_index", False, f"status call failed: {e}")

    data = raw.get("data") if isinstance(raw, dict) else None
    if isinstance(data, str):
        import json
        try:
            data = json.loads(data)
        except json.JSONDecodeError:
            data = None

    if not isinstance(data, dict):
        error = raw.get("error") if isinstance(raw, dict) else None
        return _check("faq_index", False,
                      f"status unavailable: {error or str(raw)[:160]}")

    if data.get("ready"):
        return _check(
            "faq_index", True,
            f"{data.get('chunks')} chunks from {len(data.get('files') or [])} files",
            embedder=data.get("embedder"),
        )

    # Not fatal: faq_bot falls back to the live knowledge base.
    return _check(
        "faq_index", False,
        f"not loaded ({data.get('reason', 'unknown')}) — faq_bot will answer "
        f"from the live knowledge base only",
    )


@router.get("/preflight")
async def preflight() -> dict:
    """Check everything a working demo depends on."""
    checks = [await _check_mongo(), _check_vizuallib(), await _check_llm_key()]

    live_tools, mcp_check = await _live_mcp_tools()
    checks.append(mcp_check)
    checks.append(await _check_agents(live_tools, mcp_check["ok"]))
    checks.append(await _check_faq_index())

    # The FAQ index is optional — everything else must pass.
    blocking = [c for c in checks if not c["ok"] and c["check"] != "faq_index"]

    for c in checks:
        (logger.info if c["ok"] else logger.warning)(
            f"[Preflight] {c['check']}: {'ok' if c['ok'] else 'FAILED'} — {c['detail']}"
        )

    return {
        "ready": not blocking,
        "blocking": [c["check"] for c in blocking],
        "checks": checks,
    }
