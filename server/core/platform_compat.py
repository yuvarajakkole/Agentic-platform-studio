"""
Work around a Windows stall in `platform`'s WMI queries.

Since Python 3.12, several `platform` functions ask WMI for system details. On a
machine whose WMI repository is degraded, those queries block for many minutes
instead of milliseconds. Both `pymongo` and `aiohttp` call into `platform` at
*import* time:

    pymongo/pool_options.py   platform.system(), platform.win32_ver(), machine()
    aiohttp/helpers.py        platform.system()

so anything reaching motor/pymongo, langchain, google-genai or vizuallib hangs on
import and the process never finishes starting.

The fix: make `platform._wmi_query` raise `OSError` immediately. Every call site
in the standard library already catches `OSError` and falls back to a non-WMI
source — `sys.getwindowsversion()`, the registry, or `PROCESSOR_IDENTIFIER`. The
values you get back are still correct; they just don't come from WMI.

Patching the single query function rather than each caller means `win32_ver()`,
`uname()`, `system()`, `machine()` and `processor()` are all covered, including
the direct `win32_ver()` call that bypasses platform's uname cache.

This is a workaround, not a repair. The underlying fix is to restore WMI:

    winmgmt /verifyrepository                  (elevated)
    winmgmt /salvagerepository                 (if the above reports damage)
    net stop winmgmt && net start winmgmt

Set SKIP_WIN_PLATFORM_FIX=true to opt out.

Must be imported before anything pulls in pymongo or aiohttp — i.e. first thing
in main.
"""

import logging
import os
import platform
import sys

logger = logging.getLogger(__name__)

_applied = False


def _unavailable(table, *keys):
    """Stand in for platform._wmi_query, taking every caller's OSError path."""
    raise OSError("WMI disabled by platform_compat (see SKIP_WIN_PLATFORM_FIX)")


def apply() -> bool:
    """Disable platform's WMI queries on Windows. Returns True if applied."""
    global _applied

    if _applied or sys.platform != "win32":
        return False
    if os.getenv("SKIP_WIN_PLATFORM_FIX", "").lower() == "true":
        return False
    if not hasattr(platform, "_wmi_query"):
        # Python 3.11 and earlier never used WMI here.
        return False

    platform._wmi_query = _unavailable
    _applied = True

    try:
        logger.info(
            f"Disabled platform's WMI lookups; using registry/environment "
            f"fallbacks instead (Windows {platform.release()}, "
            f"{platform.machine()}). Avoids a multi-minute stall on hosts with a "
            f"degraded WMI repository."
        )
    except Exception:
        logger.info("Disabled platform's WMI lookups; using non-WMI fallbacks.")

    return True
