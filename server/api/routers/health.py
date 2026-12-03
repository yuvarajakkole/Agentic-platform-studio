import sys
from fastapi import APIRouter
from core.database import DatabaseManager

router = APIRouter()


@router.get("/health")
async def health():
    vizuallib_ok = False
    try:
        from vizuallib.agents.orchestrator import Orchestrator  # noqa: F401
        vizuallib_ok = True
    except ImportError:
        pass

    return {
        "status": "ok",
        "vizuallib": vizuallib_ok,
        "mongodb": DatabaseManager.client is not None,
        "python": sys.executable,
    }
