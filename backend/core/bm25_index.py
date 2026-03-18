"""
KIRA BM25 Index — keyword-based retrieval to complement semantic search.

BM25 excels where semantic embeddings struggle:
  - Exact ticket/PR IDs:  "AUTH-1042", "PR-201"
  - Technical terms:      "OOMKilled", "jwt.ExpiredSignatureError"
  - Short abbreviations:  "SSO", "TTL", "CORS"

Combined with cosine similarity via Reciprocal Rank Fusion (RRF), this
gives a hybrid search that handles both conceptual and exact-match queries.
"""

import re
import logging
from typing import List, Dict, Any, Optional

logger = logging.getLogger(__name__)

# Singleton cache — rebuilt after each ingestion
_bm25_cache: Optional["BM25Index"] = None


class BM25Index:
    """Wraps rank_bm25.BM25Okapi with a convenient score() interface."""

    def __init__(self, docs: List[Dict[str, Any]]):
        from rank_bm25 import BM25Okapi
        self.docs = docs
        tokenized = [self._tokenize(d["text"]) for d in docs]
        self.index = BM25Okapi(tokenized)
        logger.info(f"BM25 index built with {len(docs)} documents.")

    @staticmethod
    def _tokenize(text: str) -> List[str]:
        """Lowercase, split on non-word chars, preserve hyphenated tokens like AUTH-1042."""
        text = text.lower()
        # Keep hyphenated tokens (ticket IDs, PR IDs) intact
        tokens = re.findall(r"[a-z0-9]+(?:-[a-z0-9]+)*", text)
        return tokens if tokens else [""]

    def score(self, query: str, top_n: int = 30) -> List[Dict[str, Any]]:
        """
        Return up to top_n docs ranked by BM25 score.
        Each result dict includes all original doc fields plus 'bm25_score'.
        """
        tokens = self._tokenize(query)
        scores = self.index.get_scores(tokens)

        results = []
        for i, s in enumerate(scores):
            if s > 0:
                results.append({**self.docs[i], "bm25_score": float(s)})

        results.sort(key=lambda x: x["bm25_score"], reverse=True)
        return results[:top_n]


def get_bm25_index(force_rebuild: bool = False) -> Optional[BM25Index]:
    """
    Return the cached BM25 index, building it from ChromaDB if needed.
    Returns None if ChromaDB is empty or rank_bm25 is not installed.
    """
    global _bm25_cache
    if _bm25_cache is not None and not force_rebuild:
        return _bm25_cache

    try:
        from core.vectorstore import get_vector_store
        store = get_vector_store()
        collection = store._collection

        result = collection.get(include=["documents", "metadatas"])
        if not result["ids"]:
            logger.warning("BM25: ChromaDB is empty, cannot build index.")
            return None

        docs = [
            {
                "id":       id_,
                "text":     doc,
                "metadata": meta,
                "score":    0.0,   # placeholder; semantic score added by retriever
            }
            for id_, doc, meta in zip(
                result["ids"], result["documents"], result["metadatas"]
            )
        ]
        _bm25_cache = BM25Index(docs)
        return _bm25_cache

    except ImportError:
        logger.warning("rank_bm25 not installed — hybrid search disabled. Run: pip install rank-bm25")
        return None
    except Exception as e:
        logger.warning(f"BM25 index build failed: {e}")
        return None


def invalidate_bm25_cache() -> None:
    """Call after re-ingestion so the next query rebuilds the index."""
    global _bm25_cache
    _bm25_cache = None
    logger.info("BM25 cache invalidated.")
