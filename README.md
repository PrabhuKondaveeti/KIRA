# 🤖 KIRA — Knowledge Intelligence & Retrieval Assistant

> An enterprise-grade AI chatbot prototype that answers natural language questions by searching across multiple disconnected knowledge sources — Jira, Confluence, System Logs, Meeting Transcripts, Chat, and Email — and returns a unified answer with full source citations.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                        KIRA Architecture                            │
├──────────────┬──────────────────────────────────────────────────────┤
│   Frontend   │  React (Vite) · Professional dark enterprise UI      │
│              │  · Chat interface with message history               │
│              │  · Citation cards with source-type badges            │
│              │  · Source filter sidebar (Jira, Confluence, etc.)    │
│              │  · Click-to-expand source detail modal               │
├──────────────┼──────────────────────────────────────────────────────┤
│   Backend    │  FastAPI (Python)                                    │
│              │  · POST /api/chat — multi-source RAG chat            │
│              │  · POST /api/ingest — re-index knowledge sources     │
│              │  · GET  /api/health — system status                  │
│              │  · GET  /api/sources — list knowledge sources        │
├──────────────┼──────────────────────────────────────────────────────┤
│  RAG Pipeline│  1. Query → Embedding (sentence-transformers)        │
│              │  2. Search all sources in ChromaDB                   │
│              │  3. Re-rank results by cosine similarity             │
│              │  4. Build context block for LLM                      │
│              │  5. LLM generates answer + citations returned        │
├──────────────┼──────────────────────────────────────────────────────┤
│  Vector DB   │  ChromaDB (local, persistent) with cosine similarity │
├──────────────┼──────────────────────────────────────────────────────┤
│  LLM         │  OpenAI (GPT-4o-mini) OR built-in Mock LLM          │
│              │  Modular: easily swap to Anthropic, Ollama, Azure    │
├──────────────┼──────────────────────────────────────────────────────┤
│  Data Sources│  Jira · Confluence · Logs · Transcripts · Chat · Email│
└──────────────┴──────────────────────────────────────────────────────┘
```

---

## Project Structure

```
KIRA/
├── backend/
│   ├── main.py                        # FastAPI app entry point
│   ├── requirements.txt
│   ├── .env.example                   # Copy to .env and configure
│   ├── core/
│   │   ├── config.py                  # Settings from env variables
│   │   ├── embeddings.py              # sentence-transformers wrapper
│   │   ├── llm.py                     # LLM abstraction (OpenAI/Mock)
│   │   └── vectorstore.py             # ChromaDB wrapper
│   ├── ingestion/
│   │   ├── ingestor.py                # Orchestrates all loaders
│   │   └── loaders/
│   │       ├── base_loader.py         # KiraDocument dataclass + interface
│   │       ├── jira_loader.py
│   │       ├── confluence_loader.py
│   │       ├── logs_loader.py
│   │       ├── transcript_loader.py
│   │       ├── chat_loader.py
│   │       └── email_loader.py
│   ├── retrieval/
│   │   └── retriever.py               # Multi-source semantic search + ranking
│   ├── api/
│   │   ├── models.py                  # Pydantic request/response schemas
│   │   └── routes.py                  # All API endpoints
│   └── data/
│       ├── jira_tickets.json          # 8 realistic Jira tickets
│       ├── confluence_docs.json       # 5 internal docs/runbooks
│       ├── system_logs.json           # 14 log entries across 6 services
│       ├── meeting_transcripts.json   # 3 meeting transcripts with action items
│       ├── chat_messages.json         # 12 Slack-style messages
│       └── emails.json                # 6 internal email threads
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── main.jsx
        ├── App.jsx
        ├── index.css
        ├── components/
        │   ├── Sidebar.jsx             # Source filters + system status
        │   ├── ChatInterface.jsx       # Main chat panel + welcome screen
        │   ├── MessageBubble.jsx       # User/assistant message rendering
        │   ├── CitationCard.jsx        # Compact source citation badge
        │   └── SourceDetailModal.jsx   # Click-to-expand source details
        ├── hooks/
        │   └── useChat.js              # Chat state management hook
        └── utils/
            └── api.js                  # Backend API client
```

---

## Quick Start

### Prerequisites

- Python 3.10+
- Node.js 18+
- (Optional) OpenAI API key for real LLM answers

---

### Backend Setup

```bash
cd KIRA/backend

# 1. Create and activate a virtual environment
python -m venv .venv
source .venv/bin/activate          # macOS/Linux
# .venv\Scripts\activate           # Windows

# 2. Install dependencies
pip install -r requirements.txt

# 3. Configure environment
cp .env.example .env
# Edit .env — at minimum set:
#   LLM_PROVIDER=mock         (no API key needed for demo)
#   LLM_PROVIDER=openai       (set OPENAI_API_KEY for real AI answers)

# 4. Start the API server
uvicorn main:app --reload --port 8000
```

On first launch, KIRA **automatically ingests all sample data** into ChromaDB.
You'll see log output confirming each source is indexed.

> API docs available at: http://localhost:8000/docs

---

### Frontend Setup

```bash
cd KIRA/frontend

# 1. Install dependencies
npm install

# 2. Start the dev server
npm run dev
```

Open: **http://localhost:5173**

---

### Re-indexing Data

If you modify the sample JSON files, re-index via:

```bash
# Option A: API call
curl -X POST http://localhost:8000/api/ingest \
  -H "Content-Type: application/json" \
  -d '{"clear_first": true}'

# Option B: Direct script
cd KIRA/backend
python -m ingestion.ingestor --clear
```

---

## Configuration

All settings are in `backend/.env`:

| Variable | Default | Description |
|---|---|---|
| `LLM_PROVIDER` | `mock` | `mock` or `openai` |
| `OPENAI_API_KEY` | — | Required if `LLM_PROVIDER=openai` |
| `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI model name |
| `EMBEDDING_MODEL` | `all-MiniLM-L6-v2` | sentence-transformers model |
| `TOP_K` | `3` | Results retrieved per source |
| `MAX_CONTEXT_CHUNKS` | `10` | Max chunks sent to LLM |
| `CHROMA_PERSIST_DIR` | `./chroma_db` | ChromaDB storage path |

---

## API Reference

### `POST /api/chat`

Send a question and receive an answer with citations.

**Request:**
```json
{
  "message": "What are the recent login failures?",
  "source_filter": ["jira", "logs"],
  "conversation_history": []
}
```

**Response:**
```json
{
  "answer": "There are currently two active issues related to login failures...",
  "citations": [
    {
      "index": 1,
      "source_type": "jira",
      "title": "[AUTH-1042] Login failure for SSO users after OAuth token expiry",
      "score": 0.87,
      "snippet": "Multiple enterprise SSO users are unable to log in...",
      "metadata": { "ticket_id": "AUTH-1042", "priority": "Critical", ... }
    }
  ],
  "query": "What are the recent login failures?",
  "sources_searched": ["jira", "confluence", "logs", "transcript", "chat", "email"],
  "total_chunks_retrieved": 6
}
```

### `POST /api/ingest`
Re-index all data sources. Pass `{"clear_first": true}` to wipe and re-build.

### `GET /api/health`
Returns vector store count, LLM provider, and system status.

### `GET /api/sources`
Returns metadata for all registered knowledge sources.

---

## Example Queries to Try

1. **"What are the recent high-priority issues related to login failures?"**
   → Finds AUTH-1042 (Jira), related logs, and chat alerts

2. **"Summarize what the documentation says about onboarding steps."**
   → Pulls the Confluence onboarding guide (CONF-001)

3. **"Are there any logs or tickets related to timeout errors?"**
   → Finds INFRA-872, multiple 504 log entries, and retrospective meeting

4. **"What did the last meeting mention about API failures?"**
   → Searches meeting transcripts for API failure discussion

5. **"Do chat messages or emails mention the deployment issue?"**
   → Finds chat alerts in #deployments and the pipeline failure email

6. **"What is the status of the recommendation service memory leak?"**
   → INFRA-901 (Jira) + OOMKill log entries + standup mention

7. **"What security incidents have occurred recently?"**
   → SEC-118 (Jira) + security alert email + post-mortem meeting

---

## UI Layout Overview

```
┌──────────────────────────────────────────────────────────────────┐
│  KIRA Sidebar (260px)    │   Chat Panel (flex-grow)              │
│ ─────────────────────── │ ─────────────────────────────────────  │
│  🤖 KIRA                │  ┌─ Header: KIRA · Ready ──────────┐  │
│  Knowledge Assistant    │  │  [Active filter badge if set]    │  │
│ ─────────────────────── │  └─────────────────────────────────┘  │
│  Knowledge Sources      │                                        │
│  □ 🎫 Jira             │  [Welcome screen with example queries] │
│  ✓ 📄 Confluence       │         ─── or ───                     │
│  □ 🖥️ System Logs      │  [User bubble ────────────────────▶]  │
│  □ 🎙️ Meetings         │  [◀ KIRA answer bubble              ]  │
│  □ 💬 Chat             │  [  📎 Citations row:                ]  │
│  □ ✉️ Email            │  [  [🎫 Jira] [📄 Docs] [🖥️ Logs] ]  │
│ ─────────────────────── │                                        │
│  System Status          │  ┌─ Input bar ────────────────────┐   │
│  Status: ● Online       │  │ Ask a question...      [Send▶] │   │
│  Chunks: 94             │  └────────────────────────────────┘   │
│  LLM: mock              │                                        │
│ ─────────────────────── │                                        │
│  🔄 Re-Index Data       │                                        │
│  🗑️  Clear Chat         │                                        │
└─────────────────────────┴────────────────────────────────────────┘
```

---

## Adding New Knowledge Sources

To connect a new source (e.g., Notion, Confluence Cloud, ServiceNow):

1. **Create a loader** in `backend/ingestion/loaders/your_source_loader.py` extending `BaseLoader`
2. **Register it** in `backend/ingestion/ingestor.py` in the `SOURCE_REGISTRY` dict
3. **Add display config** in `backend/api/routes.py` (`SOURCE_INFO`) and `frontend/src/components/Sidebar.jsx`
4. **Add a data file** to `backend/data/` (or fetch from real API)
5. Re-ingest: `POST /api/ingest` with `{"clear_first": true}`

---

## Swapping the LLM

The LLM is abstracted via `BaseLLM` in `backend/core/llm.py`. To add a provider:

```python
class AnthropicLLM(BaseLLM):
    def chat(self, system_prompt: str, user_message: str) -> str:
        # your implementation
        ...
```

Then register it in `get_llm()` by checking `settings.llm_provider`.

---

## Future Expansion Ideas

- **Real connectors**: Jira REST API, Confluence Cloud API, Slack API, Gmail API
- **Multi-turn context**: Pass conversation history to the LLM for follow-up questions
- **User authentication**: Role-based access to knowledge sources (HR-only docs, etc.)
- **Document uploads**: Let users upload PDFs/DOCX and index them on-the-fly
- **Feedback loop**: Thumbs up/down on answers to fine-tune retrieval ranking
- **Advanced reranking**: Cross-encoder reranker for better precision
- **Streaming responses**: Server-sent events for real-time answer streaming
- **Audit log**: Track which users asked what, and which sources were cited
- **Image/document metadata**: Index metadata from SharePoint, Google Drive, S3
- **Multi-language support**: Embed in multiple languages for global enterprise use

---

## Tech Stack

| Component | Technology |
|---|---|
| Backend API | FastAPI + Uvicorn |
| Vector Store | ChromaDB (local, persistent) |
| Embeddings | sentence-transformers (all-MiniLM-L6-v2) |
| LLM | OpenAI GPT-4o-mini or built-in MockLLM |
| Frontend | React 18 + Vite |
| Markdown | react-markdown + remark-gfm |
| HTTP Client | Axios |

---

*Built as a proof-of-concept for enterprise AI knowledge retrieval. Uses mocked sample data only.*
