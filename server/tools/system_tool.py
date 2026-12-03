"""
Stub system_tool for vizuallib framework compatibility.

vizuallib/config/router.py does:
    from tools.system_tool import tools

This package satisfies that import when running Agenticstudio.
Actual runtime tools are resolved dynamically and metadata is 
extracted from the Studio's platformJson.

IMPORTANT: Before each chat turn, main.py calls
    tools.inject(tool_name, metadata_dict)
to populate real MCP tool schemas so the Analyst LLM sees
accurate parameter info instead of generic stubs.
"""

import logging

logger = logging.getLogger(__name__)


class ToolsDict(dict):
    """
    A dictionary that returns tool metadata for vizuallib's Analyst and Router.

    Supports two modes:
    1. **Injected metadata** (preferred): main.py calls `tools.inject(name, meta)`
       before the Orchestrator runs. The Analyst then sees real parameter schemas.
    2. **Fallback stub**: For any tool name not injected, returns a generic
       metadata structure so the framework doesn't crash.
    """

    def inject(self, tool_name: str, metadata: dict) -> None:
        """
        Inject real tool metadata (from MCP inputSchema or platformJson).

        Args:
            tool_name: The tool's function name (e.g., 'echo_tool')
            metadata: Dict with keys like description, input_params,
                      routing_rule, output_data, save_to_state_as
        """
        self[tool_name] = metadata
        logger.debug(f"[ToolsDict] Injected metadata for '{tool_name}'")

    def inject_from_mcp_schema(self, tool_name: str, description: str,
                                input_schema: dict | None = None) -> None:
        """
        Convert an MCP inputSchema (JSON Schema) into the metadata format
        that vizuallib's Analyst._format_tools() expects.

        Args:
            tool_name: The tool's function name
            description: Human-readable description
            input_schema: JSON Schema from MCP server's tool listing
        """
        # Convert JSON Schema properties → input_params list
        input_params = []
        if input_schema and isinstance(input_schema, dict):
            properties = input_schema.get("properties", {})
            required = set(input_schema.get("required", []))
            for param_name, param_def in properties.items():
                param_type = param_def.get("type", "string")
                param_desc = param_def.get("description", "")
                input_params.append({
                    "key": param_name,
                    "type": param_type,
                    "description": param_desc,
                    "required": param_name in required,
                })

        self[tool_name] = {
            "tool_name": tool_name,
            "description": description,
            "routing_rule": f"Use this tool when the request requires: {description}",
            "input_params": input_params,
            "output_data": "result",
            "save_to_state_as": "reply",
        }
        logger.info(
            f"[ToolsDict] Injected MCP schema for '{tool_name}' "
            f"({len(input_params)} params)"
        )

    def clear_injected(self) -> None:
        """Remove all injected metadata (called between chat turns if needed)."""
        self.clear()

    def __missing__(self, key):
        """Fallback: return generic metadata for unknown tools."""
        return {
            "tool_name": key,
            "description": f"Executable tool: {key}",
            "routing_rule": "Use this tool when specifically required by the use case.",
            "input_params": [],
            "output_data": "result",
            "save_to_state_as": "reply"
        }

    def __contains__(self, key):
        # Always return True so 'if tool_name in TOOLS_CONFIG' passes
        return True


# 'tools' is what gets imported: `from tools.system_tool import tools`
# In router.py, this becomes TOOLS_CONFIG.
tools = ToolsDict()
