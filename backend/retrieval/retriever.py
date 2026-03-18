"""
KIRA Retrieval Pipeline — hybrid semantic + BM25 search with cross-source injection.

Pipeline:
  1. Semantic search  — per-source cosine similarity via ChromaDB
  2. BM25 search      — keyword matching across all docs (rank_bm25)
  3. RRF fusion       — Reciprocal Rank Fusion combines both rankings
  4. Ticket injection — force-include Code/PR linked to Jira tickets in top-N
  5. Engineering guarantee — always surface ≥2 repo + ≥2 PR results
"""

import logging
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import List, Optional, Dict, Any, Set
from core.vectorstore import get_vector_store
from core.config import settings

logger = logging.getLogger(__name__)

SOURCE_TYPES = [
    "jira", "confluence", "logs", "transcript",
    "chat", "email", "repository", "pull_request", "kt_session",
]

ENGINEERING_SOURCES = ("repository", "pull_request")
SOURCE_MAX = {
    "repository":   6,
    "pull_request": 12,
}

INJECTED_SCORE_FLOOR = 0.28
RRF_K = 60               # standard RRF constant
SEMANTIC_WEIGHT = 0.65   # slightly favour semantic similarity
BM25_WEIGHT     = 0.35   # BM25 boosts exact-match queries (ticket IDs, error codes)


def _doc_key(r: Dict[str, Any]) -> str:
    meta = r["metadata"]
    return (
        meta.get("doc_id")
        or meta.get("log_id")
        or r["text"][:60]
    )


def _reciprocal_rank_fusion(
    semantic_ranked: List[Dict],
    bm25_ranked: List[Dict],
) -> List[Dict]:
    """
    Combine semantic and BM25 result lists using Reciprocal Rank Fusion.

    RRF score = SEMANTIC_WEIGHT * 1/(RRF_K + sem_rank)
              + BM25_WEIGHT     * 1/(RRF_K + bm25_rank)

    Returns a merged, re-ranked list preserving all original doc fields.
    Both inputs are keyed by _doc_key(r) for semantic results and r["id"]
    for BM25 results (which come directly from ChromaDB's stored doc IDs).
    """
    # Build rank maps  {doc_key: rank (1-indexed)}
    sem_ranks:  Dict[str, int] = {}
    for i, r in enumerate(semantic_ranked):
        sem_ranks[_doc_key(r)] = i + 1

    bm25_ranks: Dict[str, int] = {}
    bm25_by_key: Dict[str, Dict] = {}
    for i, r in enumerate(bm25_ranked):
        key = r["id"]          # ChromaDB doc ID == doc_key for BM25 results
        bm25_ranks[key]  = i + 1
        bm25_by_key[key] = r

    # Collect all unique docs
    all_docs: Dict[str, Dict] = {_doc_key(r): r for r in semantic_ranked}
    for key, r in bm25_by_key.items():
        if key not in all_docs:
            # Doc appeared in BM25 but not in semantic results — add it
            all_docs[key] = {
                "text":     r["text"],
                "metadata": r["metadata"],
                "score":    0.0,
            }

    # Compute RRF scores
    total_sem  = len(semantic_ranked)
    total_bm25 = len(bm25_ranked)

    scored: List[Dict] = []
    for key, doc in all_docs.items():
        sem_rank  = sem_ranks.get(key,  total_sem  + 100)
        bm25_rank = bm25_ranks.get(key, total_bm25 + 100)
        rrf = (
            SEMANTIC_WEIGHT * (1.0 / (RRF_K + sem_rank))
            + BM25_WEIGHT   * (1.0 / (RRF_K + bm25_rank))
        )
        # Keep original semantic score for frontend display (%match)
        # but attach rrf_score for internal ranking
        entry = {**doc, "rrf_score": round(rrf, 6)}
        scored.append(entry)

    scored.sort(key=lambda x: x["rrf_score"], reverse=True)
    return scored


def retrieve(
    query: str,
    source_filter: Optional[List[str]] = None,
    top_k_per_source: int = None,
    max_total: int = None,
) -> List[Dict[str, Any]]:
    top_k      = top_k_per_source or settings.top_k
    max_chunks = max_total        or settings.max_context_chunks

    store = get_vector_store()
    sources_to_search = source_filter if source_filter else SOURCE_TYPES

    logger.info(f"Hybrid retrieve | query='{query[:80]}' | sources={sources_to_search}")

    # ── Step 1: Semantic search (parallel per-source) ─────────────────────
    def _query_one_source(source_type: str) -> List[Dict]:
        k = min(top_k * 2, SOURCE_MAX.get(source_type, top_k * 2)) \
            if source_type in ENGINEERING_SOURCES else top_k
        try:
            results = store.query(query_text=query, n_results=k, source_types=[source_type])
        except Exception as e:
            logger.warning(f"  Semantic query failed for {source_type} k={k}: {e}")
            try:
                results = store.query(query_text=query, n_results=1, source_types=[source_type])
            except Exception:
                results = []
        logger.debug(f"  semantic {source_type}: {len(results)} results")
        return results

    all_semantic: List[Dict] = []
    max_workers = min(len(sources_to_search), 9)
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = {executor.submit(_query_one_source, src): src for src in sources_to_search}
        for future in as_completed(futures):
            all_semantic.extend(future.result())

    # ── Step 2: BM25 keyword search ───────────────────────────────────────
    bm25_results: List[Dict] = []
    try:
        from core.bm25_index import get_bm25_index
        bm25_idx = get_bm25_index()
        if bm25_idx:
            raw = bm25_idx.score(query, top_n=max_chunks * 3)
            # Filter to requested source types if a filter was applied
            if source_filter:
                raw = [r for r in raw if r["metadata"].get("source_type") in source_filter]
            bm25_results = raw
            logger.debug(f"  BM25: {len(bm25_results)} results")
    except Exception as e:
        logger.warning(f"  BM25 search failed: {e}")

    # ── Step 3: Deduplicate semantic results ──────────────────────────────
    seen: Dict[str, Dict] = {}
    for r in all_semantic:
        key = _doc_key(r)
        if key not in seen or r["score"] > seen[key]["score"]:
            seen[key] = r
    semantic_ranked = sorted(seen.values(), key=lambda x: x["score"], reverse=True)

    # ── Step 4: RRF fusion ────────────────────────────────────────────────
    if bm25_results:
        all_ranked = _reciprocal_rank_fusion(semantic_ranked, bm25_results)
        # Restore display score: use semantic score where available, else floor
        for r in all_ranked:
            key = _doc_key(r)
            if key in seen:
                r["score"] = seen[key]["score"]
            else:
                r["score"] = INJECTED_SCORE_FLOOR
    else:
        all_ranked = semantic_ranked

    # ── Step 4b: Apply card-level feedback adjustments ────────────────────
    # Suppressed docs (net 👎) get score × 0.1 → sink to bottom
    # Boosted docs   (net 👍) get score × 1.5 → float to top
    try:
        from core.feedback_store import get_doc_adjustments
        adjustments = get_doc_adjustments()
        if adjustments:
            for r in all_ranked:
                key = _doc_key(r)
                if key in adjustments:
                    r["score"] = round(r["score"] * adjustments[key], 4)
                    r["metadata"] = {
                        **r["metadata"],
                        "feedback_adjusted": True,
                        "suppressed": adjustments[key] < 1.0,
                        "boosted":    adjustments[key] > 1.0,
                    }
            # Re-sort after score adjustment
            all_ranked = sorted(all_ranked, key=lambda x: x["score"], reverse=True)
    except Exception as e:
        logger.warning(f"Card feedback adjustment failed (non-fatal): {e}")

    # ── Step 5: Take initial top-N ────────────────────────────────────────
    top_n: List[Dict] = list(all_ranked[:max_chunks])
    top_n_keys: Set[str] = {_doc_key(r) for r in top_n}

    # ── Step 6: Ticket-linked injection ───────────────────────────────────
    linked_ticket_ids: Set[str] = set()
    for r in top_n:
        meta = r["metadata"]
        if meta.get("source_type") == "jira":
            tid = meta.get("ticket_id", "")
            if tid:
                linked_ticket_ids.add(tid)
        extra = meta.get("linked_issue_id", "") or meta.get("related_ticket", "")
        if extra:
            linked_ticket_ids.add(extra)

    engineering_by_ticket: Dict[str, List[Dict]] = {}
    for r in all_ranked:
        if r["metadata"].get("source_type") in ENGINEERING_SOURCES:
            linked = r["metadata"].get("linked_issue_id", "")
            if linked:
                engineering_by_ticket.setdefault(linked, []).append(r)

    injected: List[Dict] = []
    for ticket_id in linked_ticket_ids:
        for r in engineering_by_ticket.get(ticket_id, []):
            key = _doc_key(r)
            if key not in top_n_keys:
                inj = {**r, "score": max(r["score"], INJECTED_SCORE_FLOOR)}
                inj["metadata"] = {**r["metadata"], "injected": True}
                injected.append(inj)
                top_n_keys.add(key)
                logger.info(
                    f"  ✦ Ticket-inject [{r['metadata'].get('source_type')}] "
                    f"→ {ticket_id}: {r['metadata'].get('title','')[:50]}"
                )

    # ── Step 7: Engineering guarantee ────────────────────────────────────
    for eng_type in ENGINEERING_SOURCES:
        eng_items = [r for r in all_ranked if r["metadata"].get("source_type") == eng_type]
        for item in eng_items[:2]:
            key = _doc_key(item)
            if key not in top_n_keys:
                guaranteed = {**item, "score": max(item["score"], INJECTED_SCORE_FLOOR)}
                guaranteed["metadata"] = {**item["metadata"], "injected": True}
                injected.append(guaranteed)
                top_n_keys.add(key)
                logger.info(
                    f"  ✦ Guarantee [{eng_type}]: {item['metadata'].get('title','')[:50]}"
                )

    # ── Step 8: Merge, final dedup, and return ────────────────────────────
    merged = sorted(top_n + injected, key=lambda x: x["score"], reverse=True)

    # Final deduplication — catches near-duplicate chunks that slipped through
    # (e.g. same Jira ticket ingested as both main + comment chunk with same text)
    final: List[Dict] = []
    seen_final: Set[str] = set()
    for r in merged:
        meta = r["metadata"]
        # Build a strong dedup key: source_type + title + first 120 chars of text
        source_type = meta.get("source_type", "")
        title       = meta.get("title", "")
        text_prefix = r["text"].strip()[:120]
        strong_key  = f"{source_type}|{title}|{text_prefix}"
        if strong_key not in seen_final:
            seen_final.add(strong_key)
            final.append(r)
        else:
            logger.debug(f"  Final dedup removed duplicate: [{source_type}] {title[:50]}")

    logger.info(
        f"Returning {len(final)} chunks "
        f"(top_n={len(top_n)}, injected={len(injected)}, "
        f"dupes_removed={len(merged)-len(final)}, "
        f"bm25={'on' if bm25_results else 'off'})"
    )
    return final


def build_context_prompt(results: List[Dict[str, Any]]) -> str:
    if not results:
        return "No relevant context found in the knowledge base."
    lines = ["CONTEXT:"]
    for i, r in enumerate(results, 1):
        meta   = r["metadata"]
        source = meta.get("source_type", "unknown").upper()
        title  = meta.get("title", "Untitled")
        lines.append(f"\n--- [{i}] Source: {source} | {title} ---")
        lines.append(r["text"])
    return "\n".join(lines)


def format_citations(results: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    citations = []
    for i, r in enumerate(results, 1):
        meta = r["metadata"]
        citations.append({
            "index":       i,
            "source_type": meta.get("source_type", "unknown"),
            "title":       meta.get("title", "Untitled"),
            "score":       r["score"],
            "snippet":     r["text"][:300] + ("..." if len(r["text"]) > 300 else ""),
            "metadata":    meta,
        })
    return citations
