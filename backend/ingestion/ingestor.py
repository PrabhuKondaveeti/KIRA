"""
KIRA Ingestion Pipeline — orchestrates all source loaders and
pushes normalized documents into the ChromaDB vector store.
Run this script once before starting the API server, or call
POST /api/ingest to trigger it from the API.
"""

import os
import logging
from typing import List
from pathlib import Path

from ingestion.loaders.base_loader import KiraDocument
from ingestion.zip_handler import extract_zip_sources
from ingestion.loaders.jira_loader import JiraLoader
from ingestion.loaders.confluence_loader import ConfluenceLoader
from ingestion.loaders.logs_loader import LogsLoader
from ingestion.loaders.transcript_loader import TranscriptLoader
from ingestion.loaders.chat_loader import ChatLoader
from ingestion.loaders.email_loader import EmailLoader
from ingestion.loaders.repo_loader import RepoLoader
from ingestion.loaders.pr_loader import PRLoader
from ingestion.loaders.kt_session_loader import KTSessionLoader
from core.vectorstore import get_vector_store

logger = logging.getLogger(__name__)

# Map source name → (Loader class, data filename)
SOURCE_REGISTRY = {
    "jira":        (JiraLoader,       "jira_tickets.json"),
    "confluence":  (ConfluenceLoader, "confluence_docs.json"),
    "logs":        (LogsLoader,       "system_logs.json"),
    "transcript":  (TranscriptLoader, "meeting_transcripts.json"),
    "chat":        (ChatLoader,       "chat_messages.json"),
    "email":       (EmailLoader,      "emails.json"),
    "repository":  (RepoLoader,       "code_repository.json"),
    "pull_request":(PRLoader,         "pull_requests.json"),
    "kt_session":  (KTSessionLoader,  "kt_sessions.json"),
}


def ingest_all(data_dir: str = None, clear_first: bool = False, source_filter: list = None) -> dict:
    """
    Load all (or selected) sources, normalize to KiraDocuments, and upsert into ChromaDB.

    Args:
        data_dir: Path to JSON data files. Defaults to ./data.
        clear_first: Wipe the entire vector store before indexing.
        source_filter: List of source names to index (e.g. ['repository', 'pull_request']).
                       If None, indexes all registered sources.

    Returns a summary dict of counts per source.
    """
    if data_dir is None:
        data_dir = str(Path(__file__).parent.parent / "data")

    store = get_vector_store()

    if clear_first:
        logger.info("Clearing existing vector store before re-ingestion.")
        store.clear()

    sources_to_run = source_filter if source_filter else list(SOURCE_REGISTRY.keys())
    logger.info(f"Indexing sources: {sources_to_run}")

    summary = {}
    total_indexed = 0

    for source_name, (LoaderClass, filename) in SOURCE_REGISTRY.items():
        if source_name not in sources_to_run:
            continue
        filepath = os.path.join(data_dir, filename)
        if not os.path.exists(filepath):
            logger.warning(f"Data file not found, skipping: {filepath}")
            summary[source_name] = 0
            continue

        try:
            loader = LoaderClass()
            docs = loader.load(filepath)

            if not docs:
                summary[source_name] = 0
                continue

            ids       = [d.doc_id for d in docs]
            texts     = [d.text   for d in docs]
            metadatas = []
            for d in docs:
                meta = {}
                for k, v in d.metadata.items():
                    # ChromaDB only accepts str/int/float/bool metadata values.
                    # Truncate very long strings to avoid silent upsert failures.
                    if isinstance(v, str) and len(v) > 8000:
                        v = v[:8000]
                    elif not isinstance(v, (str, int, float, bool)):
                        v = str(v)
                    meta[k] = v
                meta["title"]       = d.title
                meta["source_type"] = d.source_type
                metadatas.append(meta)

            store.add_documents(ids=ids, texts=texts, metadatas=metadatas)
            summary[source_name] = len(docs)
            total_indexed += len(docs)
            logger.info(f"Indexed {len(docs)} chunks from {source_name} ({filename})")

        except Exception as e:
            logger.error(f"Failed to index {source_name}: {e}", exc_info=True)
            summary[source_name] = 0

    # ── ZIP HANDLING ─────────────────────────────────────────────────
    # Scan data_dir for any .zip files and ingest their contents.
    # Supports any zip containing KIRA-compatible JSON files.
    try:
        zip_docs = extract_zip_sources(data_dir)
        for source_name, docs in zip_docs.items():
            if not docs:
                continue

            ids       = [d.doc_id for d in docs]
            texts     = [d.text   for d in docs]
            metadatas = []
            for d in docs:
                meta = {}
                for k, v in d.metadata.items():
                    if isinstance(v, str) and len(v) > 8000:
                        v = v[:8000]
                    elif not isinstance(v, (str, int, float, bool)):
                        v = str(v)
                    meta[k] = v
                meta["title"]       = d.title
                meta["source_type"] = d.source_type
                meta["from_zip"]    = True   # mark zip-originated docs
                metadatas.append(meta)

            store.add_documents(ids=ids, texts=texts, metadatas=metadatas)
            zip_count = len(docs)
            summary[f"{source_name}_zip"] = zip_count
            total_indexed += zip_count
            logger.info(f"Indexed {zip_count} chunks from ZIP → source '{source_name}'")

    except Exception as e:
        logger.error(f"ZIP ingestion failed: {e}", exc_info=True)

    if total_indexed == 0:
        logger.warning("No documents were indexed from any source.")

    summary["total"] = total_indexed
    return summary


if __name__ == "__main__":
    import sys
    logging.basicConfig(level=logging.INFO, format="%(levelname)s | %(name)s | %(message)s")

    # Allow running: python -m ingestion.ingestor --clear
    clear = "--clear" in sys.argv
    result = ingest_all(clear_first=clear)
    print("\n=== Ingestion Complete ===")
    for source, count in result.items():
        print(f"  {source}: {count} chunks")
