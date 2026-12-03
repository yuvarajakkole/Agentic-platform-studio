"""
Agentic Studio ↔ vizuallib Framework Adapters

- config_translator: Studio platformJson → vizuallib agent_config / domain_config / llm_config
- domain_injector:   Registers domain config into vizuallib's runtime DOMAIN_CONFIGS registry
- tool_resolver:     URL-based tool descriptors → Python callable functions
- tools_map_bridge:  Makes resolved tools importable as 'tools.tools_map' for generated workflow code
- session_manager:   MongoDB-backed conversation state, message history, workflow cache
"""

from .config_translator import translate_platform_to_vizuallib, make_agent_key
from .domain_injector import register_agent_domain, unregister_agent_domain
from .tool_resolver import resolve_tools, resolve_tools_as_dict
from .tools_map_bridge import inject_tools_into_namespace, inject_tool, get_injected_tools
from .session_manager import SessionManager

__all__ = [
    "translate_platform_to_vizuallib",
    "make_agent_key",
    "register_agent_domain",
    "unregister_agent_domain",
    "resolve_tools",
    "resolve_tools_as_dict",
    "inject_tools_into_namespace",
    "inject_tool",
    "get_injected_tools",
    "SessionManager",
]
