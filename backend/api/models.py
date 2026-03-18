"""
KIRA API Pydantic models — request/response schemas.
"""

from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000, description="User question")
    source_filter: Optional[List[str]] = Field(
        default=None,
        description="Restrict search to specific source types. E.g., ['jira', 'logs']",
    )
    conversation_history: Optional[List[Dict[str, str]]] = Field(
        default=None,
        description="Prior turns for context: [{role: 'user'|'assistant', content: '...'}]",
    )


class Citation(BaseModel):
    index: int
    source_type: str
    title: str
    score: float
    snippet: str
    metadata: Dict[str, Any]


class SuggestedFix(BaseModel):
    """
    AI-generated fix suggestion — always clearly labelled as AI-generated
    so it is never confused with retrieved factual evidence.
    """
    content: str                         # The suggested fix text
    confidence: str                      # "high" | "medium" | "low"
    evidence_source_ids: List[str]       # Titles of citations used to generate it
    disclaimer: str = (
        "⚠️ AI-Generated Suggestion — based on retrieved evidence. "
        "Validate before applying to production."
    )


class ArtifactChain(BaseModel):
    """
    Traces a cross-source evidence chain: Issue → Logs → Repo File → PR.
    Shown when multiple engineering artifact types are present in citations.
    """
    issue_id: Optional[str] = None
    log_count: int = 0
    repo_files: List[str] = []
    pull_requests: List[str] = []


class ChatResponse(BaseModel):
    answer: str
    citations: List[Citation]
    query: str
    sources_searched: List[str]
    total_chunks_retrieved: int
    suggested_fix: Optional[SuggestedFix] = None
    artifact_chain: Optional[ArtifactChain] = None
    message_id: Optional[str] = None  # ties feedback to a specific response


class FeedbackRequest(BaseModel):
    rating: int = Field(..., description="1 = 👍  -1 = 👎")
    query: str
    answer: str
    source_types: List[str] = Field(default_factory=list)
    note: Optional[str] = None


class FeedbackResponse(BaseModel):
    status: str
    feedback_id: str


class CardFeedbackRequest(BaseModel):
    doc_id: str      = Field(..., description="Unique doc ID from citation metadata")
    source_type: str = Field(..., description="e.g. 'jira', 'pull_request'")
    title: str       = Field(..., description="Citation title for readability in logs")
    rating: int      = Field(..., description="1 = 👍 relevant   -1 = 👎 irrelevant")
    query: str       = Field(..., description="The query that surfaced this card")


class IngestRequest(BaseModel):
    clear_first: bool = Field(default=False, description="Clear existing index before re-ingesting")


class IngestResponse(BaseModel):
    status: str
    summary: Dict[str, int]
    total_chunks: int


class HealthResponse(BaseModel):
    status: str
    vector_store_count: int
    llm_provider: str
    embedding_model: str


class SourcesResponse(BaseModel):
    sources: List[Dict[str, Any]]
