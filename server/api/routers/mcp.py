import logging
from typing import Any
import httpx
from fastapi import APIRouter, HTTPException
from mcp import ClientSession
from mcp.client.sse import sse_client
from mcp.client.streamable_http import streamablehttp_client
import time
import uuid
from datetime import datetime, timezone
from core.database import DatabaseManager
from api.schemas import McpListToolsRequest, SaveConnectorRequest

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/persistence/mcp", tags=["mcp"])


def _serialize_tools(tools) -> list[dict]:
    result = []
    for t in tools:
        tool_dict = {
            "name": t.name,
            "description": t.description or "",
        }
        schema = getattr(t, "inputSchema", None)
        if schema is not None:
            tool_dict["inputSchema"] = (
                schema if isinstance(schema, dict) else schema.model_dump()
            )
        else:
            tool_dict["inputSchema"] = {}
        result.append(tool_dict)
    return result


async def _discover_tools_sse(server_url: str, headers: dict[str, str] = None) -> list[dict]:
    """Discover tools from an MCP server using SSE transport."""
    async with sse_client(server_url, headers=headers) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            logger.info(f"[MCP] Connected to {server_url} (sse)")
            result = await session.list_tools()
            tools = _serialize_tools(result.tools)
            logger.info(f"[MCP] Discovered {len(tools)} tools")
            return tools


async def _discover_tools_streamable_http(server_url: str, headers: dict[str, str] = None) -> list[dict]:
    async with streamablehttp_client(server_url, headers=headers) as (read_stream, write_stream, _):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            logger.info(f"[MCP] Connected to {server_url} (streamable-http)")
            result = await session.list_tools()
            tools = _serialize_tools(result.tools)
            logger.info(f"[MCP] Discovered {len(tools)} tools")
            return tools


def _extract_mcp_error(e: Exception) -> dict:
    """Safely extract categorized error info and hints from MCP exceptions."""
    details = str(e)[:300]
    error_type = "unknown"
    hint = "Check the server URL and ensure it's running."

    base_e = e
    if hasattr(e, "exceptions") and isinstance(e, BaseExceptionGroup):
        base_e = e.exceptions[0]

    if isinstance(base_e, httpx.HTTPStatusError):
        status = base_e.response.status_code
        details = f"HTTP {status}: {base_e.response.text[:200]}"
        if status in (401, 403):
            error_type = "auth_required"
            hint = "Authentication required. Add an 'Authorization' header with your token in 'Advanced Settings'."
        elif status == 404:
            error_type = "not_found"
            hint = "Server returned 404 Not Found. Verify the path is correct (e.g., ends in /sse or /mcp)."
        else:
            error_type = "http_error"
            hint = f"Server returned an error status ({status})."
    
    elif "Connection refused" in details or "ConnectError" in details:
        error_type = "connection_refused"
        hint = "Connection refused. Ensure the MCP server is running on the specified host/port."
    
    elif "timeout" in details.lower():
        error_type = "timeout"
        hint = "Connection timed out. The server may be overloaded or slow to start."

    elif "SSL" in details or "CERTIFICATE" in details:
        error_type = "ssl_error"
        hint = "SSL handshake failed. If using a local server, try 'http://' instead of 'https://'."

    return {
        "errorType": error_type,
        "details": details,
        "hint": hint
    }


# url -> (expires_at, result). Short-lived on purpose: see module note on
# why this is not minutes.
_TOOL_CACHE: dict[str, tuple[float, dict]] = {}
_TOOL_CACHE_TTL_SECONDS = 30.0


def _invalidate_tool_cache(url: str | None = None) -> None:
    """Drop a cached tool list, or all of them."""
    if url is None:
        _TOOL_CACHE.clear()
        return
    for key in [k for k in _TOOL_CACHE if k.startswith(url.rstrip("/"))]:
        _TOOL_CACHE.pop(key, None)


async def discover_tools(
    server_url: str,
    transport_type: str = "sse",
    headers: dict[str, str] | None = None,
) -> dict:
    """Connect to an MCP server and return {tools, transport, url}.

    Tries the requested transport first and the other one as a fallback, since
    a server's URL suffix is not a reliable indicator of which it speaks.
    Raises HTTPException(502) with a categorised reason when neither works.
    """
    url = server_url.rstrip("/")
    cache_key = f"{url}|{transport_type}"

    cached = _TOOL_CACHE.get(cache_key)
    if cached and cached[0] > time.monotonic():
        logger.info(f"[MCP] Tool list for {url} served from cache")
        return cached[1]

    logger.info(f"[MCP] Listing tools for: {server_url} using {transport_type}")
    attempts: list[tuple[str, Any, str]] = []

    if transport_type == "streamable-http":
        attempts.append(("streamable-http", _discover_tools_streamable_http, url))
        sse_url = url.removesuffix("/mcp") + "/sse" if url.endswith("/mcp") else url
        attempts.append(("sse", _discover_tools_sse, sse_url))
    else:
        attempts.append(("sse", _discover_tools_sse, url))
        http_url = url.removesuffix("/sse") + "/mcp" if url.endswith("/sse") else url
        attempts.append(("streamable-http", _discover_tools_streamable_http, http_url))

    errors: list[str] = []

    for transport_name, discover_fn, attempt_url in attempts:
        try:
            logger.info(f"[MCP] Trying {transport_name} at {attempt_url}")
            tools = await discover_fn(attempt_url, headers or {})
            result = {"tools": tools, "transport": transport_name, "url": attempt_url}
            # Only a success is cached. A failure has to be retried, or a
            # server that came back up would look down for another half minute.
            _TOOL_CACHE[cache_key] = (time.monotonic() + _TOOL_CACHE_TTL_SECONDS, result)
            return result
        except HTTPException:
            raise
        except Exception as e:
            error_info = _extract_mcp_error(e)
            error_info["transport"] = transport_name
            error_info["url"] = attempt_url
            errors.append(error_info)
            logger.warning(f"[MCP] {transport_name} failed at {attempt_url}: {error_info['details']}")
            continue

    logger.error(f"[MCP] All transports failed for {server_url}: {errors}")
    
    first_error = errors[0] if errors else {}
    error_msg = first_error.get("details", "Failed to connect to MCP server") if isinstance(first_error, dict) else str(first_error)
    hint = first_error.get("hint", "Verify the server URL is correct and the server is running.") if isinstance(first_error, dict) else "Check URL and server status."
    error_type = first_error.get("errorType", "unknown") if isinstance(first_error, dict) else "unknown"

    raise HTTPException(
        status_code=502,
        detail={
            "error": "Failed to connect to MCP server",
            "details": error_msg,
            "errorType": error_type,
            "hint": hint,
            "all_errors": errors if isinstance(errors[0], dict) else " | ".join(map(str, errors))
        },
    )


@router.post("/list-tools")
async def mcp_list_tools(body: McpListToolsRequest):
    """Connect to an MCP server, list available tools, and return them."""
    return await discover_tools(body.serverUrl, body.transportType, body.headers)


# --- Saved connectors ----------------------------------------------------
#
# One store, read by both the Live Connections page and the agent builder, so
# a server connected in either place is available in the other.

CONNECTORS = "mcp_connectors"


def _public(doc: dict) -> dict:
    """A connector as the UI sees it. Headers may carry secrets; never sent."""
    return {
        "id": doc["id"],
        "name": doc.get("name", ""),
        "url": doc.get("url", ""),
        "transportType": doc.get("transportType", "sse"),
        "description": doc.get("description", ""),
        "toolCount": doc.get("toolCount", 0),
        "createdAt": doc.get("createdAt"),
    }


@router.get("/connectors")
async def list_connectors():
    """Every saved connector, without their tools."""
    try:
        cursor = DatabaseManager.get_collection(CONNECTORS).find({})
        return {"connectors": [_public(d) async for d in cursor]}
    except Exception as e:
        logger.error(f"[MCP] Failed to list connectors: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to list connectors")


@router.post("/connectors", status_code=201)
async def save_connector(body: SaveConnectorRequest):
    """Connect to a server, then store it only if the handshake succeeded.

    Discovery runs first on purpose. A connector that is saved before anyone
    has reached it is exactly the failure this store exists to prevent: it
    would let an agent be built on tools that do not exist.
    """
    result = await discover_tools(body.url, body.transportType, body.headers)
    tools = result.get("tools", [])

    collection = DatabaseManager.get_collection(CONNECTORS)
    resolved = result.get("url", body.url)

    existing = await collection.find_one({"url": resolved})
    now = datetime.now(timezone.utc)
    doc = {
        "name": body.name.strip() or resolved,
        "url": resolved,
        "transportType": result.get("transport", body.transportType),
        "description": body.description,
        "toolCount": len(tools),
        "updatedAt": now,
    }

    if existing:
        # Reconnecting a known server refreshes it rather than duplicating it.
        await collection.update_one({"id": existing["id"]}, {"$set": doc})
        doc["id"] = existing["id"]
        doc["createdAt"] = existing.get("createdAt", now)
    else:
        doc["id"] = str(uuid.uuid4())
        doc["createdAt"] = now
        await collection.insert_one(dict(doc))

    _invalidate_tool_cache(resolved)
    logger.info(f"[MCP] Saved connector {doc['name']} ({len(tools)} tools)")
    return {"connector": _public(doc), "tools": tools}


@router.delete("/connectors/{connector_id}")
async def delete_connector(connector_id: str):
    """Forget a connector. Agents already built keep their tool list."""
    collection = DatabaseManager.get_collection(CONNECTORS)
    doomed = await collection.find_one({"id": connector_id}, {"url": 1})
    result = await collection.delete_one({"id": connector_id})
    if not result.deleted_count:
        raise HTTPException(status_code=404, detail="Connector not found")
    if doomed:
        _invalidate_tool_cache(doomed.get("url"))
    return {"message": "Connector removed"}
