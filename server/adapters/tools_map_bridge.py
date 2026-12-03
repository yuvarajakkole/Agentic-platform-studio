"""
Tools Map Bridge: Make dynamically resolved tools importable by vizuallib's generated workflow code.

The vizuallib ToolRegistry generates Python code (generated_workflow.py) that does:
    from tools.tools_map import *

This means every tool referenced in a workflow must be importable from that
module path. Since our tools are dynamically created at runtime, we inject
them into Python's module system so the import succeeds.
"""

import sys
import types
import logging
from typing import Callable

logger = logging.getLogger(__name__)

# Track what we've injected for cleanup
_injected_tool_names: list[str] = []


def inject_tools_into_namespace(tool_callables: list[Callable]) -> None:
    """
    Create a virtual 'tools.tools_map' module containing our resolved tools.

    After calling this, `from tools.tools_map import get_subscriber_data`
    (or `import *`) will work in vizuallib's generated workflow code.

    Args:
        tool_callables: List of Python callables with __name__ set
    """
    global _injected_tool_names

    # Ensure the 'tools' package exists in sys.modules
    if "tools" not in sys.modules:
        tools_pkg = types.ModuleType("tools")
        tools_pkg.__path__ = []  # type: ignore[attr-defined]
        tools_pkg.__package__ = "tools"
        sys.modules["tools"] = tools_pkg

    # Create or update the 'tools.tools_map' module
    if "tools.tools_map" in sys.modules:
        tools_map = sys.modules["tools.tools_map"]
    else:
        tools_map = types.ModuleType("tools.tools_map")
        tools_map.__package__ = "tools"
        sys.modules["tools.tools_map"] = tools_map

    # Also set it as an attribute of the tools package
    sys.modules["tools"].tools_map = tools_map  # type: ignore[attr-defined]

    # Inject each callable
    all_names: list[str] = []
    for fn in tool_callables:
        name = fn.__name__
        setattr(tools_map, name, fn)
        all_names.append(name)

    tools_map.__all__ = all_names  # type: ignore[attr-defined]
    _injected_tool_names = all_names

    logger.info(f"Injected {len(all_names)} tools into tools.tools_map: {all_names}")


def inject_tool(name: str, callable_fn: Callable) -> None:
    """Inject a single additional tool into the namespace."""
    if "tools.tools_map" not in sys.modules:
        inject_tools_into_namespace([callable_fn])
        return

    tools_map = sys.modules["tools.tools_map"]
    setattr(tools_map, name, callable_fn)

    current_all = getattr(tools_map, "__all__", [])
    if name not in current_all:
        current_all.append(name)
        tools_map.__all__ = current_all  # type: ignore[attr-defined]

    logger.info(f"Injected additional tool: {name}")


def get_injected_tools() -> dict[str, Callable]:
    """Return all currently injected tools as a name→callable dict."""
    if "tools.tools_map" not in sys.modules:
        return {}

    tools_map = sys.modules["tools.tools_map"]
    names = getattr(tools_map, "__all__", [])
    return {name: getattr(tools_map, name) for name in names if hasattr(tools_map, name)}


def clear_injected_tools() -> None:
    """Remove all previously injected tools (useful for testing)."""
    global _injected_tool_names
    if "tools.tools_map" in sys.modules:
        tools_map = sys.modules["tools.tools_map"]
        for name in _injected_tool_names:
            if hasattr(tools_map, name):
                delattr(tools_map, name)
        tools_map.__all__ = []  # type: ignore[attr-defined]
    _injected_tool_names = []
    logger.info("Cleared all injected tools")
