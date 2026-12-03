"""
Tool Resolver: Convert Studio tool descriptors into Python callable functions.

The Studio's toolsRegistry contains tool metadata (name, url, type, description).
The vizuallib Orchestrator needs actual Python callables that tools_map can reference.

This module creates wrapper functions for:
  - Standard HTTP tools (POST to url)
  - TMF API tools (GET/POST to TMF endpoints)
  - MCP tools (connect to MCP server and invoke tool)
"""

import asyncio
import json
import logging
import os
import threading
from typing import Any, Callable
from urllib.parse import urlsplit, urlunsplit

import httpx

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Environment-aware MCP URLs
# ---------------------------------------------------------------------------
# A tool's server URL is frozen into platformJson when the agent is saved, taken
# from whatever the browser was configured with. An agent saved from a local dev
# session therefore carries http://localhost:8002/sse forever — and inside a
# container that points at the container itself, so every call fails instantly
# and the refiner turns the error into a polite apology.
#
# Resolve the host at call time instead: any loopback MCP URL is redirected to
# the server this deployment is actually configured to use. Existing agents keep
# working without being re-saved.

# Hosts that are meaningful only inside one particular environment, so a URL
# saved against them is portable nowhere else:
#   - loopback: correct on a laptop, points at the container itself in Docker
#   - our compose service names: resolvable only on the compose network
# Anything else (a real hostname, a third-party MCP server) is left alone.
_REWRITABLE_HOSTS = {
    "localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]",
    "telco-mcp", "telco_mcp_server", "telco-mcp-server",
}

#: Remembered so the rewrite is logged once per URL, not once per tool call.
_rewrite_logged: set[str] = set()


def configured_mcp_url() -> str:
    """The MCP server this deployment should talk to, if one is configured."""
    return (
        os.getenv("TELCO_MCP_SERVER_URL")
        or os.getenv("VITE_TELCO_MCP_SERVER_URL")
        or ""
    ).strip()


def resolve_mcp_url(url: str) -> str:
    """Redirect a loopback MCP URL to the configured server, keeping its path."""
    if not url:
        return url

    configured = configured_mcp_url()
    if not configured:
        return url

    try:
        parts = urlsplit(url)
        target = urlsplit(configured)
    except ValueError:
        return url

    host = (parts.hostname or "").lower()
    if host not in _REWRITABLE_HOSTS or not target.netloc:
        return url
    if parts.netloc == target.netloc:
        return url

    # Keep the saved path — a server may expose /sse and /mcp on the same host.
    resolved = urlunsplit((target.scheme or parts.scheme, target.netloc,
                           parts.path, parts.query, parts.fragment))
    if url not in _rewrite_logged:
        _rewrite_logged.add(url)
        logger.warning(
            f"Rewrote MCP URL {url} -> {resolved} (the saved agent points at a "
            f"host that isn't reachable from here). Re-save the agent to make "
            f"this permanent."
        )
    return resolved


# ---------------------------------------------------------------------------
# Per-turn tool failure tracking
# ---------------------------------------------------------------------------
# Tool wrappers return their errors as ordinary strings, so a failure is
# indistinguishable from real data by the time it reaches the state: the analyst
# never learns the call failed, and the refiner politely rewrites it. Recording
# failures here gives the caller something to check — to log the real cause, and
# to avoid caching a workflow that didn't actually work.
#
# Chat turns are serialised process-wide by _workflow_lock, so a module-level
# list is sufficient; the lock guards against tool threads writing concurrently.

_failures: list[dict] = []
_failures_lock = threading.Lock()


def begin_turn() -> None:
    """Clear the failure log. Call once before running a turn."""
    with _failures_lock:
        _failures.clear()


def record_failure(tool: str, url: str, error: str) -> None:
    with _failures_lock:
        _failures.append({"tool": tool, "url": url, "error": error})
    logger.error(f"[Tool] '{tool}' failed against {url}: {error}")

    # These tools return "Error: ..." as an ordinary string rather than raising,
    # so the framework sees a successful call and the refiner politely writes the
    # failure up as an answer. vizuallib cannot tell the difference -- but this
    # function is the host's own code and knows exactly what happened, so say so.
    # The url is worth carrying: it is the part the library never sees.
    try:
        from vizuallib import events
        events.emit(
            events.ERROR,
            message=f"{tool} failed: {error}",
            data={"tool": tool, "url": url},
        )
    except Exception:
        pass


def turn_failures() -> list[dict]:
    """Failures recorded since the last begin_turn()."""
    with _failures_lock:
        return list(_failures)


def resolve_tools(tools_registry: list[dict]) -> list[Callable]:
    """
    Convert a list of Studio tool descriptors into Python callables.

    Each returned callable has:
      - __name__  = sanitized tool name (used by tools_map to reference it)
      - __doc__   = tool description
      - Signature: (**kwargs) -> dict

    Args:
        tools_registry: List of tool dicts from platformJson.toolsRegistry

    Returns:
        List of Python callable functions
    """
    callables: list[Callable] = []

    for tool in tools_registry:
        tool_type = tool.get("toolType", "standard")
        tool_name = _sanitize_name(tool.get("name", "unknown_tool"))
        tool_url = tool.get("url", "")
        description = tool.get("description", "")
        transport = tool.get("transportType")  # 'sse' | 'streamable-http' | None
        input_schema = tool.get("inputSchema")  # JSON Schema from MCP discovery
        headers = tool.get("headers")  # Auth headers (e.g., Bearer token)


        try:
            if tool_type in ("standard", "tmf_api"):
                fn = _create_http_tool(tool_name, tool_url, description, tool_type)
                callables.append(fn)
                logger.info(f"Resolved HTTP tool: {tool_name} → {tool_url}")

            elif tool_type == "mcp":
                resolved_url = resolve_mcp_url(tool_url)
                fn = _create_mcp_tool(tool_name, resolved_url, description,
                                     transport_type=transport,
                                     input_schema=input_schema,
                                     headers=headers)
                callables.append(fn)
                logger.info(f"Resolved MCP tool: {tool_name} → {resolved_url} (transport={transport or 'auto'})")

            else:
                logger.warning(f"Unknown tool type '{tool_type}' for '{tool_name}', skipping")

        except Exception as e:
            logger.error(f"Failed to resolve tool '{tool_name}': {e}")

    logger.info(f"Resolved {len(callables)} tools from {len(tools_registry)} descriptors")
    return callables


def resolve_tools_as_dict(tools_registry: list[dict]) -> dict[str, Callable]:
    """Same as resolve_tools but returns a name→callable dict."""
    callables = resolve_tools(tools_registry)
    return {fn.__name__: fn for fn in callables}


# ---------------------------------------------------------------------------
# HTTP / TMF Tool Factory
# ---------------------------------------------------------------------------

def _create_http_tool(name: str, url: str, description: str, tool_type: str) -> Callable:
    """
    Create a callable that makes an HTTP request to the given URL.

    For TMF APIs: GET request with query params
    For Standard tools: POST request with JSON body
    """

    def tool_fn(**kwargs) -> str:
        """Dynamically generated HTTP tool wrapper."""
        try:
            timeout = httpx.Timeout(30.0, connect=10.0)

            with httpx.Client(timeout=timeout) as client:
                if tool_type == "tmf_api":
                    resp = client.get(url, params=kwargs)
                else:
                    resp = client.post(url, json=kwargs)

                resp.raise_for_status()

                try:
                    return _stringify_result(resp.json())
                except json.JSONDecodeError:
                    return resp.text

        except httpx.HTTPStatusError as e:
            message = f"HTTP {e.response.status_code}: {e.response.text[:500]}"
            record_failure(name, url, message)
            return f"Error: {message}"
        except httpx.ConnectError:
            message = f"Connection failed — could not reach {url}"
            record_failure(name, url, message)
            return f"Error: {message}"
        except Exception as e:
            record_failure(name, url, str(e))
            return f"Error: {e}"

    tool_fn.__name__ = name
    tool_fn.__doc__ = description
    tool_fn.__qualname__ = name
    # Store metadata for introspection
    tool_fn._tool_meta = {  # type: ignore[attr-defined]
        "url": url,
        "type": tool_type,
        "description": description,
    }
    return tool_fn


# ---------------------------------------------------------------------------
# MCP Tool Factory
# ---------------------------------------------------------------------------

def _create_mcp_tool(
    name: str,
    server_url: str,
    description: str,
    transport_type: str | None = None,
    input_schema: dict | None = None,
    headers: dict | None = None,
) -> Callable:
    """
    Create a callable that invokes a tool on an MCP server.

    Args:
        name: Tool name (used as the Python function name)
        server_url: MCP server URL
        description: Human-readable description
        transport_type: 'sse' or 'streamable-http'. If None, tries both.
        input_schema: JSON Schema for the tool's parameters (for logging)
    """

    def tool_fn(**kwargs) -> str:
        """Dynamically generated MCP tool wrapper."""
        logger.info(f"[MCP] Invoking '{name}' on {server_url} with args: {list(kwargs.keys())}")
        try:
            # Run the async MCP call in a new event loop
            # (vizuallib calls tools synchronously from generated workflow code)
            try:
                loop = asyncio.get_running_loop()
                import concurrent.futures
                with concurrent.futures.ThreadPoolExecutor() as pool:
                    raw = pool.submit(
                        asyncio.run,
                        _invoke_mcp_tool(name, server_url, kwargs,
                                         preferred_transport=transport_type,
                                         headers=headers)
                    ).result(timeout=60)
            except RuntimeError:
                raw = asyncio.run(
                    _invoke_mcp_tool(name, server_url, kwargs,
                                     preferred_transport=transport_type,
                                     headers=headers)
                )

            # A transport-level failure comes back as a dict, not an exception,
            # so it has to be caught here or it looks like ordinary tool output.
            if isinstance(raw, dict) and raw.get("error"):
                record_failure(name, server_url, str(raw["error"]))
            return _stringify_result(raw)

        except Exception as e:
            record_failure(name, server_url, str(e))
            logger.error(f"MCP tool '{name}' failed: {e}", exc_info=True)
            return f"Error: {e}"

    tool_fn.__name__ = name
    tool_fn.__doc__ = description
    tool_fn.__qualname__ = name
    tool_fn._tool_meta = {  # type: ignore[attr-defined]
        "url": server_url,
        "type": "mcp",
        "description": description,
        "transport_type": transport_type,
        "input_schema": input_schema,
        "headers": headers,
    }
    return tool_fn


async def _invoke_mcp_tool(
    tool_name: str,
    server_url: str,
    arguments: dict,
    preferred_transport: str | None = None,
    headers: dict | None = None,
) -> dict:
    """
    Connect to the MCP server and invoke the tool.

    If preferred_transport is set ('sse' or 'streamable-http'), uses that
    directly. Otherwise tries SSE first, then Streamable HTTP.
    """
    try:
        from mcp import ClientSession
        from mcp.client.sse import sse_client
    except ImportError:
        return {
            "success": False,
            "error": "MCP SDK not installed. Run: pip install mcp",
            "tool": tool_name,
        }

    errors = []

    # If user specified transport during scan, use it directly
    if preferred_transport == "sse":
        try:
            return await _invoke_via_sse(tool_name, server_url, arguments, headers=headers)
        except Exception as e:
            return {"success": False, "error": f"SSE invocation failed: {e}", "tool": tool_name}

    if preferred_transport == "streamable-http":
        try:
            return await _invoke_via_streamable_http(tool_name, server_url, arguments, headers=headers)
        except Exception as e:
            return {"success": False, "error": f"Streamable HTTP invocation failed: {e}", "tool": tool_name}

    # No preferred transport — try both (SSE first)
    try:
        result = await _invoke_via_sse(tool_name, server_url, arguments, headers=headers)
        return result
    except Exception as e:
        errors.append(f"SSE: {e}")
        logger.debug(f"SSE transport failed for {server_url}: {e}")

    try:
        result = await _invoke_via_streamable_http(tool_name, server_url, arguments, headers=headers)
        return result
    except Exception as e:
        errors.append(f"Streamable HTTP: {e}")
        logger.debug(f"Streamable HTTP transport failed for {server_url}: {e}")

    return {
        "success": False,
        "error": f"All MCP transports failed: {'; '.join(errors)}",
        "tool": tool_name,
    }


async def _invoke_via_sse(tool_name: str, server_url: str, arguments: dict, headers: dict | None = None) -> dict:
    """Invoke an MCP tool via SSE transport."""
    from mcp import ClientSession
    from mcp.client.sse import sse_client

    async with sse_client(server_url, headers=headers) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            result = await session.call_tool(tool_name, arguments=arguments)

            # Extract content from result
            content = _extract_mcp_content(result)
            return {
                "success": True,
                "data": content,
                "tool": tool_name,
            }


async def _invoke_via_streamable_http(tool_name: str, server_url: str, arguments: dict, headers: dict | None = None) -> dict:
    """Invoke an MCP tool via Streamable HTTP transport."""
    from mcp import ClientSession
    from mcp.client.streamable_http import streamablehttp_client

    async with streamablehttp_client(server_url, headers=headers) as (read_stream, write_stream, _):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            result = await session.call_tool(tool_name, arguments=arguments)

            content = _extract_mcp_content(result)
            return {
                "success": True,
                "data": content,
                "tool": tool_name,
            }


def _extract_mcp_content(result) -> Any:
    """Extract usable content from an MCP CallToolResult."""
    if not result or not hasattr(result, "content"):
        return str(result)

    contents = result.content
    if not contents:
        return ""

    # MCP returns a list of content items (text, image, etc.)
    extracted = []
    for item in contents:
        if hasattr(item, "text"):
            try:
                extracted.append(json.loads(item.text))
            except (json.JSONDecodeError, TypeError):
                extracted.append(item.text)
        elif hasattr(item, "data"):
            extracted.append({"type": "binary", "mimeType": getattr(item, "mimeType", ""), "size": len(item.data)})
        else:
            extracted.append(str(item))

    # Return single item directly, multiple as list
    if len(extracted) == 1:
        return extracted[0]
    return extracted


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _stringify_result(result: Any) -> str:
    """
    Convert a tool result to a string for state.reply.

    The vizuallib framework assigns tool results to StateModel fields (strings).
    Our wrappers return dicts like {"success": True, "data": ...}, so we
    extract the useful content and return it as a string.
    """
    if isinstance(result, str):
        return result

    if isinstance(result, dict):
        # If it has a "data" key, extract it
        if "data" in result:
            data = result["data"]
            if isinstance(data, str):
                return data
            return json.dumps(data, indent=2, default=str)
        # If it has an "error" key, return the error
        if "error" in result:
            return f"Error: {result['error']}"
        # Otherwise stringify the whole dict
        return json.dumps(result, indent=2, default=str)

    if isinstance(result, (list, tuple)):
        return json.dumps(result, indent=2, default=str)

    return str(result)


def _sanitize_name(name: str) -> str:
    """Convert a display name to a valid Python function name."""
    sanitized = name.lower().strip()
    sanitized = sanitized.replace(" ", "_").replace("-", "_")
    # Remove non-alphanumeric chars (except _)
    sanitized = "".join(c for c in sanitized if c.isalnum() or c == "_")
    # Ensure it doesn't start with a number
    if sanitized and sanitized[0].isdigit():
        sanitized = f"tool_{sanitized}"
    return sanitized or "unnamed_tool"
