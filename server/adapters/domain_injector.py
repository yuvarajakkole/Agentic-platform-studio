"""
Domain Injector: Register Studio-generated configs into vizuallib's runtime registry.

IMPORTANT: The same `agent_key` MUST be used for:
  1. Injecting into DOMAIN_CONFIGS (here)
  2. Calling Orchestrator(agent_name=agent_key, ...)

Use adapters.config_translator.make_agent_key(agent_name) to produce it.
"""

import logging
from typing import Any

logger = logging.getLogger(__name__)


def register_agent_domain(
    agent_key: str,
    domain_config: dict[str, Any],
) -> None:
    """
    Inject a Studio-generated domain config into vizuallib's DOMAIN_CONFIGS registry.

    Args:
        agent_key:     The sanitized key (from make_agent_key()) used for lookup.
                       Must EXACTLY match what you pass to Orchestrator(agent_name=...)
        domain_config: Full domain config matching the DOMAIN_CONFIGS structure
    """
    try:
        from vizuallib.config.router import DOMAIN_CONFIGS
    except ImportError:
        logger.warning("vizuallib not installed — domain injection skipped")
        return

    DOMAIN_CONFIGS[agent_key] = domain_config
    logger.info(
        f"Registered domain config: key='{agent_key}' → "
        f"domain='{domain_config.get('domain', '?')}' "
        f"name='{domain_config.get('name', '?')}'"
    )


def unregister_agent_domain(agent_key: str) -> None:
    """Remove a previously injected domain config (cleanup)."""
    try:
        from vizuallib.config.router import DOMAIN_CONFIGS
    except ImportError:
        return

    if agent_key in DOMAIN_CONFIGS:
        del DOMAIN_CONFIGS[agent_key]
        logger.info(f"Unregistered domain config: '{agent_key}'")
