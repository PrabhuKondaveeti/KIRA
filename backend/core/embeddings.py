"""
KIRA Embeddings — wraps sentence-transformers for local, API-key-free embeddings.
Swap this class to use OpenAI embeddings or any other provider.
"""

from typing import List
from sentence_transformers import SentenceTransformer
from core.config import settings
import logging

logger = logging.getLogger(__name__)


class EmbeddingModel:
    """
    Thin wrapper around a sentence-transformers model.
    Produces dense vector embeddings for text chunks.
    """

    def __init__(self):
        logger.info(f"Loading embedding model: {settings.embedding_model}")
        self._model = SentenceTransformer(settings.embedding_model)
        logger.info("Embedding model loaded.")

    def embed(self, texts: List[str]) -> List[List[float]]:
        """Embed a list of text strings, returning a list of float vectors."""
        vectors = self._model.encode(texts, show_progress_bar=False)
        return [v.tolist() for v in vectors]

    def embed_query(self, text: str) -> List[float]:
        """Embed a single query string."""
        return self.embed([text])[0]


# Module-level singleton (lazy-loaded on first import)
_embedding_model: EmbeddingModel | None = None


def get_embedding_model() -> EmbeddingModel:
    global _embedding_model
    if _embedding_model is None:
        _embedding_model = EmbeddingModel()
    return _embedding_model
