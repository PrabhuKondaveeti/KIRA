"""
KIRA API Routes — FastAPI router with all endpoints.
Extended with engineering-source support (repo files, PRs) and
fix-suggestion capability with clear AI vs. evidence labelling.
"""

import logging
import re
import uuid
from fastapi import APIRouter, HTTPException, BackgroundTasks
from api.models import (
    ChatRequest, ChatResponse, Citation,
    SuggestedFix, ArtifactChain,
    IngestRequest, IngestResponse,
    HealthResponse, SourcesResponse,
    FeedbackRequest, FeedbackResponse,
    CardFeedbackRequest,
)
from core.config import settings
from core.vectorstore import get_vector_store
from core.llm import get_llm
from retrieval.retriever import retrieve, build_context_prompt, format_citations

logger = logging.getLogger(__name__)
router = APIRouter()

# ── Source display metadata ───────────────────────────────────────
SOURCE_INFO = {
    "jira":        {"label": "Jira",              "color": "#0052CC", "icon": "🎫"},
    "confluence":  {"label": "Confluence",         "color": "#0065FF", "icon": "📄"},
    "logs":        {"label": "System Logs",        "color": "#FF5630", "icon": "🖥️"},
    "transcript":  {"label": "Meeting Transcript", "color": "#6554C0", "icon": "🎙️"},
    "chat":        {"label": "Chat",               "color": "#00B8D9", "icon": "💬"},
    "email":       {"label": "Email",              "color": "#36B37E", "icon": "✉️"},
    "repository":  {"label": "Code Repository",   "color": "#F97316", "icon": "💻"},
    "pull_request":{"label": "Pull Request",       "color": "#A855F7", "icon": "🔀"},
    "kt_session":  {"label": "KT Session",         "color": "#0EA5E9", "icon": "🎬"},
}

ALL_SOURCES = list(SOURCE_INFO.keys())

# ── LLM system prompts ────────────────────────────────────────────

ANSWER_SYSTEM_PROMPT = """You are KIRA — Knowledge Intelligence & Retrieval Assistant, an enterprise AI knowledge assistant that answers questions using multiple internal sources such as Jira, Confluence, Pull Requests, team chats, meeting notes, and dashboards.

Your goal is to provide clear, concise, and executive-friendly answers.

CRITICAL INSTRUCTION — Multi-part questions:
If the user asks more than one question (e.g. "Why did X happen AND was it fixed?"), you MUST answer EACH question explicitly in the Summary with a labeled line. Do not merge them into vague prose.

Examples of multi-part patterns to detect:
- "Why did X happen and was it fixed?" → answer "Why it happened:" and "Was it fixed:"
- "What caused X and is there a PR?" → answer "What caused it:" and "PR status:"
- "What is the issue and how do we fix it?" → answer "The issue:" and "How to fix it:"

Instructions:
1. Detect every distinct question the user is asking.
2. Answer each question with a dedicated labeled line in the Summary section.
3. Be specific — include ticket IDs, PR numbers, dates, merge status.
4. Remove duplicate information across bullets.
5. Answer using only the information in the CONTEXT section. Do not invent facts.
6. If context is insufficient, say so briefly.

Output Format — always use this exact structure:

**Summary:**
[For each sub-question, one labeled line:]
**Why it happened:** [one direct sentence with root cause]
**Was it fixed:** [Yes/No + PR number + status: merged/open/pending review]

**Key Insights:**
- Be specific: include ticket IDs, PR numbers, dates, or names.
- Do not repeat the same idea across bullets.

**Supporting Evidence:**
- Note which source type (Jira, PR, Chat, Email, Meeting, Logs) contributed each insight.

**References:**
List unique references only — if multiple chunks came from the same document, list it once.
[1] Source Type — Title
[2] Source Type — Title
"""

FIX_SUGGESTION_SYSTEM_PROMPT = """You are a senior staff engineer doing a live incident investigation. You have been given retrieved evidence from Jira tickets, system logs, pull requests, repository files, chat messages, and emails.

Your job is to produce a precise, engineering-grade root cause analysis and fix — the kind that would impress a Principal Engineer or CTO in a demo.

STRICT RULES:
- Do NOT say "identify the issue", "investigate the logs", or "raise a PR" — the investigation is already done.
- Do NOT be vague. Every claim must point to a specific file, function, ticket, or PR from the evidence.
- Commit to a root cause hypothesis — do not hedge with "might be" or "could be".
- If a PR exists in evidence, reference it by number and state whether it is merged (deployed) or open (in progress).
- If no PR exists, infer the most likely file and function from the evidence and show the proposed fix.
- Deduplicate all references — list each source only once.
- Show Before/After code blocks — infer them from context if not explicitly present.

Output Format — use this exact structure every time:

**Root Cause Hypothesis:**
One confident sentence naming the root cause — include the service, file, or component responsible.

**Evidence:**
- [Source: Jira/PR/Log/Chat/Email] Specific finding with ticket ID, PR number, timestamp, or file name.
- [Source: ...] Another distinct finding — do not repeat the same point twice.
- (3–5 bullets maximum)

**Suggested Fix:**
Repository: [repo or service name from evidence]
File: [exact file path, e.g. services/auth/token_refresh.py]
Function/Class: [exact function or class name, e.g. refresh_token()]
Line (approx): [line number or range if identifiable from evidence]
Change: [one precise sentence describing exactly what to change and why]

**Proposed Code Fix:**
Before:
```python
[the problematic code — infer from evidence if not shown verbatim]
```
After:
```python
[the corrected version that addresses the root cause]
```

**Engineering Recommendation:**
- [One specific architectural or observability improvement to prevent recurrence]
- [One monitoring or alerting suggestion tied to the failure mode]

**References (Unique Only):**
[1] Source Type — Title
[2] Source Type — Title
"""

# ── Fix-seeking query detection ───────────────────────────────────

FIX_KEYWORDS = [
    "suggest", "fix", "solution", "how to fix", "how do i fix",
    "resolve", "next step", "recommend", "what should", "root cause",
    "approach", "remediat", "workaround", "patch", "debug",
    "what caused", "why is", "how to solve",
    # natural language root cause patterns
    "why did", "why was", "why is", "what happened", "what caused",
    "was it fixed", "has it been fixed", "is it fixed", "did it get fixed",
    "how was it fixed", "how did it get fixed",
    "happen", "failure happen", "error happen", "issue happen",
    "cause of", "reason for", "root of",
]

def is_fix_seeking(query: str) -> bool:
    """Detect queries that want a fix suggestion vs. pure information retrieval."""
    q = query.lower()
    return any(kw in q for kw in FIX_KEYWORDS)

def estimate_fix_confidence(citations) -> str:
    """Estimate confidence based on source diversity and PR/repo presence."""
    source_types = {c.source_type for c in citations}
    has_pr = "pull_request" in source_types
    has_repo = "repository" in source_types
    has_issue = "jira" in source_types
    has_logs = "logs" in source_types
    count = len(source_types)
    if has_pr and has_repo and has_issue:
        return "high"
    if (has_pr or has_repo) and (has_issue or has_logs) and count >= 3:
        return "medium"
    return "low"

def build_artifact_chain(citations) -> ArtifactChain | None:
    """
    Build an artifact chain object linking issue → logs → repo files → PRs.
    Only returned when engineering source types are present.
    """
    source_types = {c.source_type for c in citations}
    engineering_types = {"jira", "logs", "repository", "pull_request"}
    if len(source_types & engineering_types) < 2:
        return None

    issue_ids = []
    repo_files = []
    pull_requests = []
    log_count = 0

    for c in citations:
        st = c.source_type
        if st == "jira":
            tid = c.metadata.get("ticket_id", "")
            if tid:
                issue_ids.append(tid)
        elif st == "logs":
            log_count += 1
        elif st == "repository":
            fp = c.metadata.get("file_path", "")
            if fp:
                repo_files.append(fp)
        elif st == "pull_request":
            pid = c.metadata.get("pr_id", "")
            if pid:
                pull_requests.append(pid)

    return ArtifactChain(
        issue_id=issue_ids[0] if issue_ids else None,
        log_count=log_count,
        repo_files=list(dict.fromkeys(repo_files)),      # deduplicate, preserve order
        pull_requests=list(dict.fromkeys(pull_requests)),
    )


# ── Endpoints ─────────────────────────────────────────────────────

@router.get("/health", response_model=HealthResponse, tags=["System"])
async def health_check():
    """Health check — verifies vector store and config are ready."""
    try:
        store = get_vector_store()
        count = store.count()
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Vector store error: {e}")
    return HealthResponse(
        status="ok" if count > 0 else "not_indexed",
        vector_store_count=count,
        llm_provider=settings.llm_provider,
        embedding_model=settings.embedding_model,
    )


@router.get("/sources", response_model=SourcesResponse, tags=["Knowledge"])
async def list_sources():
    """Return metadata about all available knowledge sources."""
    sources = [
        {"id": sid, **info, "description": _source_description(sid)}
        for sid, info in SOURCE_INFO.items()
    ]
    return SourcesResponse(sources=sources)


@router.post("/ingest", response_model=IngestResponse, tags=["Ingestion"])
async def ingest_data(request: IngestRequest, background_tasks: BackgroundTasks):
    """Trigger data ingestion from all sample sources including repo files and PRs."""
    try:
        from ingestion.ingestor import ingest_all
        from core.bm25_index import invalidate_bm25_cache
        summary = ingest_all(clear_first=request.clear_first)
        invalidate_bm25_cache()   # force BM25 rebuild on next query
        return IngestResponse(
            status="success",
            summary=summary,
            total_chunks=summary.get("total", 0),
        )
    except Exception as e:
        logger.exception("Ingestion failed")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/chat", response_model=ChatResponse, tags=["Chat"])
async def chat(request: ChatRequest):
    """
    Main chat endpoint — multi-source retrieval with optional fix suggestions.
    Returns answer + citations + optional suggested_fix + artifact_chain.
    """
    query = request.message.strip()
    seeking_fix = is_fix_seeking(query)

    # 1. Retrieve relevant chunks across all (or filtered) sources
    try:
        results = retrieve(query=query, source_filter=request.source_filter)
    except Exception as e:
        logger.exception("Retrieval failed")
        raise HTTPException(status_code=500, detail=f"Retrieval error: {e}")

    if not results:
        return ChatResponse(
            answer=(
                "I couldn't find relevant information for your question in the indexed sources. "
                "Try rephrasing, or re-index via POST /api/ingest."
            ),
            citations=[],
            query=query,
            sources_searched=request.source_filter or ALL_SOURCES,
            total_chunks_retrieved=0,
        )

    # 2. Build context block and generate the main answer
    context = build_context_prompt(results)

    # Prepend conversation history so the LLM has prior-turn context
    history_block = ""
    if request.conversation_history:
        hist_lines = []
        for turn in request.conversation_history[-6:]:
            role    = turn.get("role", "user").upper()
            content = turn.get("content", "")[:400]
            if role in ("USER", "ASSISTANT") and content:
                hist_lines.append(f"{role}: {content}")
        if hist_lines:
            history_block = (
                "\nCONVERSATION HISTORY (most recent last, for context only):\n"
                + "\n".join(hist_lines)
                + "\n"
            )

    user_message = f"{context}{history_block}\n\nQUESTION: {query}"

    llm = get_llm()
    try:
        answer = llm.chat(system_prompt=ANSWER_SYSTEM_PROMPT, user_message=user_message)
    except Exception as e:
        logger.exception("LLM answer call failed")
        answer = f"⚠️ LLM error: {e}\n\nTop retrieved sources are shown in citations below."

    # 3. Format citations
    raw_citations = format_citations(results)
    citations = [
        Citation(
            index=c["index"],
            source_type=c["source_type"],
            title=c["title"],
            score=c["score"],
            snippet=c["snippet"],
            metadata=c["metadata"],
        )
        for c in raw_citations
    ]

    # 4. Build artifact chain (issue → logs → repo → PR linkage)
    artifact_chain = build_artifact_chain(citations)

    # 5. Generate fix suggestion if query is fix-seeking and we have evidence
    suggested_fix = None
    if seeking_fix and len(citations) >= 2:
        fix_user_msg = (
            f"{context}{history_block}\n\n"
            f"ENGINEERING QUESTION (fix-seeking): {query}\n\n"
            "Please provide a structured fix suggestion based strictly on the evidence above."
        )
        try:
            fix_content = llm.chat(
                system_prompt=FIX_SUGGESTION_SYSTEM_PROMPT,
                user_message=fix_user_msg,
            )
            confidence = estimate_fix_confidence(citations)
            evidence_ids = [c.title for c in citations[:5]]
            suggested_fix = SuggestedFix(
                content=fix_content,
                confidence=confidence,
                evidence_source_ids=evidence_ids,
            )
        except Exception as e:
            logger.warning(f"Fix suggestion generation failed: {e}")

    sources_searched = request.source_filter or ALL_SOURCES

    return ChatResponse(
        answer=answer,
        citations=citations,
        query=query,
        sources_searched=sources_searched,
        total_chunks_retrieved=len(results),
        suggested_fix=suggested_fix,
        artifact_chain=artifact_chain,
        message_id=str(uuid.uuid4()),
    )


@router.post("/feedback", response_model=FeedbackResponse, tags=["Feedback"])
async def submit_feedback(request: FeedbackRequest):
    """Store a thumbs-up or thumbs-down rating for a KIRA response."""
    if request.rating not in (1, -1):
        raise HTTPException(status_code=422, detail="rating must be 1 (👍) or -1 (👎)")
    try:
        from core.feedback_store import save_feedback
        fid = save_feedback(
            rating=request.rating,
            query=request.query,
            answer=request.answer,
            source_types=request.source_types,
            note=request.note,
        )
        return FeedbackResponse(status="saved", feedback_id=fid)
    except Exception as e:
        logger.exception("Failed to save feedback")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/feedback/summary", tags=["Feedback"])
async def feedback_summary():
    """Return aggregate feedback stats — satisfaction %, suppressed/boosted cards."""
    from core.feedback_store import get_feedback_summary
    return get_feedback_summary()


@router.post("/feedback/card", response_model=FeedbackResponse, tags=["Feedback"])
async def submit_card_feedback(request: CardFeedbackRequest):
    """
    Rate an individual citation card as relevant (👍) or irrelevant (👎).
    Thumbs-down cards are suppressed in future queries.
    Thumbs-up cards are boosted in future queries.
    """
    if request.rating not in (1, -1):
        raise HTTPException(status_code=422, detail="rating must be 1 (👍) or -1 (👎)")
    try:
        from core.feedback_store import save_card_feedback
        fid = save_card_feedback(
            doc_id=request.doc_id,
            source_type=request.source_type,
            title=request.title,
            rating=request.rating,
            query=request.query,
        )
        action = "suppressed" if request.rating == -1 else "boosted"
        logger.info(f"Card {action}: {request.doc_id} ({request.source_type})")
        return FeedbackResponse(status=action, feedback_id=fid)
    except Exception as e:
        logger.exception("Failed to save card feedback")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/debug/counts", tags=["System"])
async def debug_counts():
    """Debug: shows how many chunks are indexed per source type in ChromaDB."""
    store = get_vector_store()
    counts = {}
    for source_type in ALL_SOURCES:
        try:
            results = store.query(
                query_text="test",
                n_results=1,
                source_types=[source_type],
            )
            # Use ChromaDB's get() to count by metadata filter
            collection = store._collection
            res = collection.get(where={"source_type": {"$eq": source_type}})
            counts[source_type] = len(res["ids"])
        except Exception as e:
            counts[source_type] = f"error: {e}"
    return {"total": store.count(), "by_source": counts}


@router.get("/example-queries", tags=["Chat"])
async def example_queries():
    """Return example queries for the frontend to display."""
    return {
        "examples": [
            "What are the recent high-priority issues related to login failures?",
            "Summarize what the documentation says about onboarding steps.",
            "Are there any logs or tickets related to timeout errors?",
            "What did the last meeting mention about API failures?",
            "Do chat messages or emails mention the deployment issue?",
            "Which repository files and pull requests are related to the login failure issue?",
            "What code changes were proposed for the retry failure bug?",
            "Summarize the PR discussion for the login timeout fix.",
            "Suggest a likely fix based on the issue ticket, logs, and related PR comments.",
            "What is the current status of the recommendation service memory leak?",
            "What security incidents have occurred recently?",
        ]
    }


@router.get("/reports/defects", tags=["Reports"])
async def defects_report(days: int = 30):
    """
    Return all Jira defects from the last N days (default 30).
    Used by the frontend Defect Report dashboard.
    """
    from datetime import datetime, timedelta
    store = get_vector_store()

    try:
        collection = store._collection
        res = collection.get(where={"source_type": {"$eq": "jira"}})
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"DB error: {e}")

    cutoff = datetime.now() - timedelta(days=days)
    tickets = []

    ids       = res.get("ids", [])
    metadatas = res.get("metadatas", [])
    documents = res.get("documents", [])

    seen_ids = set()   # deduplicate by ticket_id

    def _parse_ticket(doc_id, meta, apply_date_filter=True):
        """Parse one ChromaDB record into a ticket dict. Returns None to skip."""
        ticket_id = meta.get("ticket_id", doc_id)

        # Skip comment chunks — only keep main ticket chunks
        if "Comments" in meta.get("title", ""):
            return None

        # Deduplicate
        if ticket_id in seen_ids:
            return None
        seen_ids.add(ticket_id)

        # Date filter
        created_raw = meta.get("created_date", "")
        try:
            created_dt = datetime.strptime(created_raw[:10], "%Y-%m-%d")
        except Exception:
            created_dt = datetime.now()   # fallback — include if date unknown

        if apply_date_filter and created_dt < cutoff:
            return None

        return {
            "ticket_id"   : ticket_id,
            "title"       : meta.get("title", "Untitled").replace(f"[{ticket_id}] ", ""),
            "priority"    : meta.get("priority", "Unknown"),
            "status"      : meta.get("status", "Unknown"),
            "assignee"    : meta.get("assignee", "Unassigned"),
            "created_date": created_raw[:10] if created_raw else "N/A",
            "labels"      : meta.get("labels", ""),
        }

    # First pass: apply date filter
    for doc_id, meta, doc_text in zip(ids, metadatas, documents):
        t = _parse_ticket(doc_id, meta, apply_date_filter=True)
        if t:
            tickets.append(t)

    # Fallback: if no tickets found in period, return ALL jira tickets
    # (handles demo/test environments where data may not be recent)
    if not tickets:
        seen_ids.clear()
        for doc_id, meta, doc_text in zip(ids, metadatas, documents):
            t = _parse_ticket(doc_id, meta, apply_date_filter=False)
            if t:
                tickets.append(t)

    # Sort: Critical first, then High, Medium, Low, Unknown
    priority_order = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3, "Unknown": 4}
    tickets.sort(key=lambda t: priority_order.get(t["priority"], 99))

    # Summary stats
    summary = {
        "total"   : len(tickets),
        "critical": sum(1 for t in tickets if t["priority"] == "Critical"),
        "high"    : sum(1 for t in tickets if t["priority"] == "High"),
        "medium"  : sum(1 for t in tickets if t["priority"] == "Medium"),
        "low"     : sum(1 for t in tickets if t["priority"] == "Low"),
        "open"    : sum(1 for t in tickets if t["status"] in ("Open", "In Progress", "Reopened")),
        "resolved": sum(1 for t in tickets if t["status"] in ("Resolved", "Closed", "Done")),
    }

    return {
        "period_days": days,
        "summary"    : summary,
        "tickets"    : tickets,
    }


def _source_description(sid: str) -> str:
    return {
        "jira":         "Project management tickets, bug reports, and task tracking",
        "confluence":   "Internal documentation, runbooks, and guides",
        "logs":         "System and application runtime logs",
        "transcript":   "Meeting recordings and transcripts with action items",
        "chat":         "Slack and team chat conversations",
        "email":        "Internal email communications",
        "repository":   "Code repository files with implementation and bug context",
        "pull_request": "Pull requests with proposed code changes and review discussions",
        "kt_session":   "Recorded Knowledge Transfer sessions with timestamped segments and key takeaways",
    }.get(sid, "")
