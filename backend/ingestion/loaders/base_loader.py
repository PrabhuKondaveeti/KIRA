"""
Base loader interface. All source loaders extend this class.
Each loader is responsible for reading a data file and converting it
into a list of normalized KiraDocument objects ready for indexing.
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import List, Dict, Any


@dataclass
class KiraDocument:
    """
    Normalized representation of any knowledge source chunk.
    This is the common format stored in ChromaDB.
    """
    doc_id: str                          # Unique ID for this chunk
    source_type: str                     # e.g., 'jira', 'confluence', 'logs'
    title: str                           # Human-readable title for citations
    text: str                            # The actual text content to embed
    metadata: Dict[str, Any] = field(default_factory=dict)  # Extra fields for display


class BaseLoader(ABC):
    """Abstract loader. Implement load() to return a list of KiraDocuments."""

    @abstractmethod
    def load(self, filepath: str) -> List[KiraDocument]:
        ...
