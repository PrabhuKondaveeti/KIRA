"""
KIRA Zip Handler
================
Extracts .zip archives found in the data directory and routes each
extracted file to the correct KIRA loader based on its filename.

Supports:
  - Single-source zips  : e.g. logs_archive.zip  →  contains system_logs.json
  - Multi-source zips   : e.g. export.zip         →  contains multiple known files
  - Nested zips         : zips inside zips (one level deep)
  - Unknown files       : logged and skipped gracefully

Usage (called automatically by ingestor.py):
    from ingestion.zip_handler import extract_zip_sources
    extra_docs = extract_zip_sources("/path/to/data_dir")
"""

import os
import json
import zipfile
import tempfile
import logging
import shutil
from pathlib import Path
from typing import List, Tuple, Dict

from ingestion.loaders.base_loader import KiraDocument
from ingestion.loaders.jira_loader import JiraLoader
from ingestion.loaders.confluence_loader import ConfluenceLoader
from ingestion.loaders.logs_loader import LogsLoader
from ingestion.loaders.transcript_loader import TranscriptLoader
from ingestion.loaders.chat_loader import ChatLoader
from ingestion.loaders.email_loader import EmailLoader
from ingestion.loaders.repo_loader import RepoLoader
from ingestion.loaders.pr_loader import PRLoader

logger = logging.getLogger(__name__)

# ── Filename → (source_name, LoaderClass) ────────────────────────────
# Any file inside a zip whose name matches a key here will be ingested
# using the corresponding loader. Matching is case-insensitive.
FILENAME_TO_LOADER: Dict[str, Tuple[str, object]] = {
    "jira_tickets.json":         ("jira",         JiraLoader),
    "confluence_docs.json":      ("confluence",   ConfluenceLoader),
    "system_logs.json":          ("logs",         LogsLoader),
    "meeting_transcripts.json":  ("transcript",   TranscriptLoader),
    "chat_messages.json":        ("chat",         ChatLoader),
    "emails.json":               ("email",        EmailLoader),
    "code_repository.json":      ("repository",   RepoLoader),
    "pull_requests.json":        ("pull_request", PRLoader),
}

# Fuzzy keyword fallbacks — if filename doesn't match exactly,
# we try to guess the loader from keywords in the filename.
KEYWORD_HINTS: List[Tuple[List[str], str, object]] = [
    (["jira", "ticket", "issue"],           "jira",         JiraLoader),
    (["confluence", "wiki", "page", "doc"], "confluence",   ConfluenceLoader),
    (["log", "syslog", "event"],            "logs",         LogsLoader),
    (["transcript", "meeting", "call"],     "transcript",   TranscriptLoader),
    (["chat", "slack", "message"],          "chat",         ChatLoader),
    (["email", "mail", "inbox"],            "email",        EmailLoader),
    (["repo", "code", "source", "git"],     "repository",   RepoLoader),
    (["pr", "pull", "request", "review"],   "pull_request", PRLoader),
]


def _guess_loader(filename: str):
    """
    Try to match a filename to a loader.
    Returns (source_name, LoaderClass) or (None, None) if unknown.
    """
    name_lower = filename.lower()

    # Exact match first
    for known_name, pair in FILENAME_TO_LOADER.items():
        if name_lower == known_name.lower():
            return pair

    # Keyword fuzzy match
    for keywords, source_name, LoaderClass in KEYWORD_HINTS:
        if any(kw in name_lower for kw in keywords):
            return source_name, LoaderClass

    return None, None


def _load_from_file(filepath: str, source_name: str, LoaderClass) -> List[KiraDocument]:
    """Run a loader against an extracted file and return KiraDocuments."""
    try:
        loader = LoaderClass()
        docs = loader.load(filepath)
        logger.info(f"[ZIP] Loaded {len(docs)} docs from '{os.path.basename(filepath)}' as source '{source_name}'")
        return docs
    except Exception as e:
        logger.error(f"[ZIP] Failed to load '{filepath}' with {LoaderClass.__name__}: {e}")
        return []


def _process_zip(zip_path: str, tmpdir: str) -> List[Tuple[str, List[KiraDocument]]]:
    """
    Extract a single zip file into tmpdir and load all recognisable files.
    Returns list of (source_name, [KiraDocument, ...]) tuples.
    """
    results = []
    zip_name = os.path.basename(zip_path)

    if not zipfile.is_zipfile(zip_path):
        logger.warning(f"[ZIP] '{zip_name}' is not a valid zip file — skipping.")
        return results

    extract_dir = os.path.join(tmpdir, Path(zip_path).stem)
    os.makedirs(extract_dir, exist_ok=True)

    try:
        with zipfile.ZipFile(zip_path, 'r') as zf:
            # Safety check: prevent zip-slip attacks
            for member in zf.namelist():
                member_path = os.path.realpath(os.path.join(extract_dir, member))
                if not member_path.startswith(os.path.realpath(extract_dir)):
                    logger.warning(f"[ZIP] Skipping unsafe path in zip: {member}")
                    continue
            zf.extractall(extract_dir)
            logger.info(f"[ZIP] Extracted '{zip_name}' → {extract_dir} ({len(zf.namelist())} entries)")
    except zipfile.BadZipFile as e:
        logger.error(f"[ZIP] Corrupt zip '{zip_name}': {e}")
        return results

    # Walk extracted files
    for root, dirs, files in os.walk(extract_dir):
        for fname in files:
            fpath = os.path.join(root, fname)

            # Recurse into nested zips (one level only)
            if fname.lower().endswith('.zip'):
                logger.info(f"[ZIP] Found nested zip: {fname} — extracting recursively")
                nested_results = _process_zip(fpath, tmpdir)
                results.extend(nested_results)
                continue

            # Only handle JSON files (KIRA's data format)
            if not fname.lower().endswith('.json'):
                logger.debug(f"[ZIP] Skipping non-JSON file: {fname}")
                continue

            source_name, LoaderClass = _guess_loader(fname)
            if LoaderClass is None:
                logger.warning(f"[ZIP] Could not determine loader for '{fname}' — skipping.")
                continue

            docs = _load_from_file(fpath, source_name, LoaderClass)
            if docs:
                results.append((source_name, docs))

    return results


def extract_zip_sources(data_dir: str) -> Dict[str, List[KiraDocument]]:
    """
    Scan data_dir for .zip files, extract and load all recognisable sources.

    Returns a dict mapping source_name → list of KiraDocuments.
    Multiple zips contributing to the same source_name are merged.

    Called by ingestor.py after the standard per-source loading loop.
    """
    zip_files = [
        os.path.join(data_dir, f)
        for f in os.listdir(data_dir)
        if f.lower().endswith('.zip') and os.path.isfile(os.path.join(data_dir, f))
    ]

    if not zip_files:
        return {}

    logger.info(f"[ZIP] Found {len(zip_files)} zip file(s) in data_dir: {[os.path.basename(z) for z in zip_files]}")

    # Use a single shared temp directory (auto-cleaned up)
    tmpdir = tempfile.mkdtemp(prefix="kira_zip_")
    merged: Dict[str, List[KiraDocument]] = {}

    try:
        for zip_path in zip_files:
            results = _process_zip(zip_path, tmpdir)
            for source_name, docs in results:
                if source_name not in merged:
                    merged[source_name] = []
                merged[source_name].extend(docs)
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)
        logger.info(f"[ZIP] Temp directory cleaned up.")

    total = sum(len(d) for d in merged.values())
    logger.info(f"[ZIP] Total docs extracted from zips: {total} across {list(merged.keys())}")
    return merged
