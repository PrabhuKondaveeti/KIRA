"""
KIRA — Knowledge Intelligence & Retrieval Assistant
FastAPI application entry point.

Run with:
    uvicorn main:app --reload --port 8000
"""

import json
import logging
import os
import sys
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from core.config import settings
from api.routes import router

# ── Logging ─────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
    stream=sys.stdout,
)
logger = logging.getLogger("kira")


# ── Startup / Shutdown ───────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Smart startup ingestion:
    - Compares each data file's modification time against a stored manifest.
    - Re-indexes ONLY sources whose files changed since the last run.
    - On first run (empty store), indexes everything.
    This eliminates the need to manually clear ChromaDB when data changes.
    """
    logger.info("═══════════════════════════════════════")
    logger.info("  KIRA — Knowledge Intelligence &")
    logger.info("         Retrieval Assistant")
    logger.info("═══════════════════════════════════════")
    logger.info(f"LLM Provider   : {settings.llm_provider}")
    logger.info(f"Embedding Model: {settings.embedding_model}")
    logger.info(f"Vector Store   : {settings.chroma_persist_dir}")

    try:
        from core.vectorstore import get_vector_store
        from ingestion.ingestor import ingest_all, SOURCE_REGISTRY

        store = get_vector_store()
        data_dir = Path(__file__).parent / "data"
        manifest_path = Path(settings.chroma_persist_dir) / ".index_manifest.json"

        # ── Load manifest ──────────────────────────────────────────────────
        manifest: dict = {}
        if manifest_path.exists():
            try:
                manifest = json.loads(manifest_path.read_text())
            except Exception:
                manifest = {}

        # ── Detect stale sources ───────────────────────────────────────────
        stale: list = []
        for source_name, (_, filename) in SOURCE_REGISTRY.items():
            filepath = data_dir / filename
            if not filepath.exists():
                continue
            current_mtime = round(filepath.stat().st_mtime, 2)
            last_mtime    = manifest.get(source_name, {}).get("mtime", 0)
            if current_mtime != last_mtime:
                stale.append(source_name)
                logger.info(f"  ↻  '{source_name}' has changed — will re-index")

        # ── Ingest ────────────────────────────────────────────────────────
        if store.count() == 0:
            logger.info("Vector store empty — full ingestion starting...")
            summary = ingest_all(clear_first=False)
            stale = list(SOURCE_REGISTRY.keys())
        elif stale:
            logger.info(f"Re-indexing {len(stale)} changed source(s): {stale}")
            summary = ingest_all(source_filter=stale)
        else:
            logger.info(f"✓ All sources up-to-date ({store.count()} chunks indexed).")
            summary = {}

        # ── Update manifest ────────────────────────────────────────────────
        if stale:
            manifest_path.parent.mkdir(parents=True, exist_ok=True)
            for source_name in stale:
                _, filename = SOURCE_REGISTRY[source_name]
                filepath = data_dir / filename
                if filepath.exists():
                    manifest[source_name] = {
                        "mtime":      round(filepath.stat().st_mtime, 2),
                        "count":      summary.get(source_name, 0),
                        "indexed_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                    }
            manifest_path.write_text(json.dumps(manifest, indent=2))
            logger.info(f"Manifest saved → {manifest_path}")

    except Exception as e:
        logger.warning(f"Startup ingestion check failed (non-fatal): {e}", exc_info=True)

    yield
    logger.info("KIRA shutting down.")


# ── FastAPI App ──────────────────────────────
app = FastAPI(
    title="KIRA — Knowledge Intelligence & Retrieval Assistant",
    description=(
        "Multi-source enterprise knowledge retrieval API. "
        "Ask questions in natural language and get unified answers "
        "with citations from Jira, Confluence, Logs, Transcripts, Chat, Email, "
        "Code Repositories, and Pull Requests."
    ),
    version="2.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# ── CORS ─────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routes ───────────────────────────────────
app.include_router(router, prefix="/api")


@app.get("/", include_in_schema=False)
async def root():
    return JSONResponse({
        "name": "KIRA",
        "description": "Knowledge Intelligence & Retrieval Assistant",
        "version": "2.0.0",
        "docs": "/docs",
        "health": "/api/health",
        "chat": "POST /api/chat",
    })
