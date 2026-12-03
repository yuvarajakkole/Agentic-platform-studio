import os
import sys
import logging
from dotenv import load_dotenv
load_dotenv()

# Setup logging early so the platform workaround below can report itself.
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")

# Ensure the server directory is in sys.path for framework compatibility
_SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
if _SERVER_DIR not in sys.path:
    sys.path.insert(0, _SERVER_DIR)

# MUST run before anything imports aiohttp (langchain → google-genai → aiohttp).
# See core/platform_compat for why.
from core import platform_compat
platform_compat.apply()

import threading
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

logger = logging.getLogger(__name__)

from core.config import settings
from core.database import DatabaseManager
from api.routers import health, mcp, persistence, chat, preflight, agents

# We assume the frontend dist is copied to server/wwwroot
build_dir = os.path.join(_SERVER_DIR, "wwwroot")


def _check_vizuallib():
    """Test that vizuallib is installed AND the full import chain works.

    Runs off the startup path: importing vizuallib pulls in langgraph, chromadb
    and faiss, and its `utils.db` module auto-connects to localhost:27017 at
    import time — costing ~30s of pymongo server-selection timeout when no local
    MongoDB is running. None of that should delay the API from accepting
    requests; the tool catalogue and persistence endpoints don't touch vizuallib,
    and /api/chat imports it lazily per request.

    Doing it here in the background also warms the import, so the first chat turn
    isn't the one that pays the cost.
    """
    try:
        from vizuallib.agents.orchestrator import Orchestrator  # noqa: F401
        from vizuallib.models import StateModel  # noqa: F401
        logger.info("vizuallib Orchestrator loaded ✓")
    except ImportError as e:
        logger.error(
            f"vizuallib import failed: {e}\n"
            f"  → Ensure vizuallib wheel is installed in THIS Python: {sys.executable}\n"
            f"  → Run: {sys.executable} -m pip install server/packages/win/vizuallib-1.1.0-py3-none-any.whl"
        )
    except Exception as e:
        logger.error(f"vizuallib import raised {type(e).__name__}: {e}")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    await DatabaseManager.connect()
    threading.Thread(
        target=_check_vizuallib, name="vizuallib-warmup", daemon=True
    ).start()
    logger.info("Startup complete — warming vizuallib in the background")
    yield
    # Shutdown
    DatabaseManager.disconnect()

app = FastAPI(
    title="Agentic Studio Unified API",
    version="3.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API Routers
app.include_router(health.router)
app.include_router(preflight.router)
app.include_router(mcp.router)
app.include_router(persistence.router)
app.include_router(chat.router)
app.include_router(agents.router)

# Mount static files (CSS, JS, images, etc.) from wwwroot
if os.path.exists(build_dir):
    app.mount("/assets", StaticFiles(directory=os.path.join(build_dir, "assets")), name="static")

    @app.get("/favicon.ico")
    async def favicon():
        favicon_path = os.path.join(build_dir, "favicon.ico")
        if os.path.exists(favicon_path):
            return FileResponse(favicon_path)
        # Fallback to favicon.png
        png_path = os.path.join(build_dir, "favicon.png")
        if os.path.exists(png_path):
            return FileResponse(png_path)
        raise HTTPException(status_code=404)

    @app.get("/favicon.png")
    async def favicon_png():
        favicon_path = os.path.join(build_dir, "favicon.png")
        if os.path.exists(favicon_path):
            return FileResponse(favicon_path)
        raise HTTPException(status_code=404)

    @app.get("/robots.txt")
    async def robots():
        robots_path = os.path.join(build_dir, "robots.txt")
        if os.path.exists(robots_path):
            return FileResponse(robots_path)
        raise HTTPException(status_code=404)

    @app.get("/env.js")
    async def env_js():
        """Serve runtime config — must not be cached by the browser."""
        env_path = os.path.join(build_dir, "env.js")
        if os.path.exists(env_path):
            return FileResponse(
                env_path,
                media_type="application/javascript",
                headers={"Cache-Control": "no-store, no-cache, must-revalidate"},
            )
        raise HTTPException(status_code=404)


@app.api_route("/{full_path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
def serve_spa(full_path: str):
    """
    Serve the React SPA. This catches all routes that don't match API endpoints
    and serves the index.html file, allowing React Router to handle client-side routing.
    """
    # Don't serve SPA for API routes or docs
    if full_path.startswith("api") or full_path.startswith("docs") or full_path.startswith("redoc") or full_path.startswith("openapi.json"):
        raise HTTPException(status_code=404)
    
    # Check if wwwroot exists and has index.html
    if os.path.exists(build_dir):
        index_path = os.path.join(build_dir, "index.html")
        if os.path.exists(index_path):
            return FileResponse(index_path)
    
    raise HTTPException(status_code=404, detail="Frontend build not found")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=settings.port,
        reload=True,
        reload_excludes=["tools/generated_workflow.py"],
    )
