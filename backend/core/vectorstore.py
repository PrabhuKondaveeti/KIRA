"""
KIRA Vector Store — ChromaDB wrapper.
All knowledge chunks are stored here with source-type metadata for filtered retrieval.
"""

import logging
import chromadb
from chromadb.config import Settings as ChromaSettings
from typing import List, Dict, Any, Optional
from core.config import settings
from core.embeddings import get_embedding_model

logger = logging.getLogger(__name__)


class KiraVectorStore:
    """
    Manages the ChromaDB collection for KIRA.
    Supports adding documents and querying with optional source-type filters.
    """

    def __init__(self):
        # Persistent client stores embeddings to disk between runs
        self._client = chromadb.PersistentClient(
            path=settings.chroma_persist_dir,
            settings=ChromaSettings(anonymized_telemetry=False),
        )
        self._collection = self._client.get_or_create_collection(
            name=settings.chroma_collection_name,
            metadata={"hnsw:space": "cosine"},
        )
        logger.info(
            f"ChromaDB ready. Collection '{settings.chroma_collection_name}' "
            f"has {self._collection.count()} documents."
        )

    # ── Write ─────────────────────────────────

    def add_documents(
        self,
        ids: List[str],
        texts: List[str],
        metadatas: List[Dict[str, Any]],
    ) -> None:
        """Add (or overwrite) document chunks to the collection."""
        embedder = get_embedding_model()
        embeddings = embedder.embed(texts)

        # ChromaDB upsert avoids duplicates on re-indexing
        self._collection.upsert(
            ids=ids,
            embeddings=embeddings,
            documents=texts,
            metadatas=metadatas,
        )
        logger.info(f"Upserted {len(ids)} chunks into ChromaDB.")

    def clear(self) -> None:
        """Delete all documents. Useful for re-ingestion."""
        self._client.delete_collection(settings.chroma_collection_name)
        self._collection = self._client.get_or_create_collection(
            name=settings.chroma_collection_name,
            metadata={"hnsw:space": "cosine"},
        )
        logger.info("Vector store cleared.")

    # ── Read ──────────────────────────────────

    def query(
        self,
        query_text: str,
        n_results: int = 5,
        source_types: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Semantic search across all indexed chunks.
        Optionally filter by source_type (e.g., ['jira', 'confluence']).
        Returns a list of result dicts with text + metadata + distance score.
        """
        embedder = get_embedding_model()
        query_vector = embedder.embed_query(query_text)

        where_filter = None
        if source_types and len(source_types) > 0:
            if len(source_types) == 1:
                where_filter = {"source_type": {"$eq": source_types[0]}}
            else:
                where_filter = {"source_type": {"$in": source_types}}

        results = self._collection.query(
            query_embeddings=[query_vector],
            n_results=n_results,
            where=where_filter,
            include=["documents", "metadatas", "distances"],
        )

        hits = []
        for doc, meta, dist in zip(
            results["documents"][0],
            results["metadatas"][0],
            results["distances"][0],
        ):
            hits.append(
                {
                    "text": doc,
                    "metadata": meta,
                    "score": round(1 - dist, 4),  # cosine similarity
                }
            )

        return hits

    def count(self) -> int:
        return self._collection.count()


# Singleton
_store: KiraVectorStore | None = None


def get_vector_store() -> KiraVectorStore:
    global _store
    if _store is None:
        _store = KiraVectorStore()
    return _store
