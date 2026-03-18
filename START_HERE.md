# 🚀 KIRA — How to Run It

You need two terminal windows open. The backend runs on **port 8000**, the frontend on **port 5173**.

---

## ✅ Prerequisites

- **Python 3.10+** — check with `python3 --version`
- **Node.js 18+** — check with `node --version`
- (Optional) OpenAI API key for real AI answers — works without one using Mock mode

---

## Step 1 — Set Up the Backend

Open **Terminal 1** and run:

```bash
# Navigate to the backend folder
cd "KIRA/backend"

# Create a virtual environment
python3 -m venv .venv

# Activate it
source .venv/bin/activate          # macOS / Linux
# .venv\Scripts\activate.bat       # Windows CMD
# .venv\Scripts\Activate.ps1       # Windows PowerShell

# Install all dependencies (~2-3 minutes first time)
pip install -r requirements.txt

# Copy the example config
cp .env.example .env

# Start the server
uvicorn main:app --reload --port 8000
```

**You'll see this when it's ready:**
```
INFO | kira | ═══════════════════════════════════════
INFO | kira |   KIRA — Knowledge Intelligence &
INFO | kira |          Retrieval Assistant
INFO | kira | ═══════════════════════════════════════
INFO | kira | LLM Provider   : mock
INFO | kira | Vector store is empty — running initial ingestion...
INFO | kira | Ingestion complete: {'jira': 16, 'confluence': 10, ...}
INFO | kira | Total chunks indexed: 94
INFO:     Uvicorn running on http://0.0.0.0:8000
```

---

## Step 2 — Set Up the Frontend

Open **Terminal 2** and run:

```bash
# Navigate to the frontend folder
cd "KIRA/frontend"

# Install Node dependencies (~1 minute)
npm install

# Start the dev server
npm run dev
```

**You'll see:**
```
  VITE v5.x  ready in 300ms
  ➜  Local:   http://localhost:5173/
```

---

## Step 3 — Open the App

Go to: **http://localhost:5173**

You'll see the KIRA chat interface. Try typing:

> **"What are the recent high-priority issues related to login failures?"**

KIRA will search Jira tickets, logs, chat messages, emails, and meeting transcripts,
then return a unified answer with clickable source citations.

---

## Optional: Enable Real OpenAI Answers

Edit `backend/.env`:
```
LLM_PROVIDER=openai
OPENAI_API_KEY=sk-your-key-here
OPENAI_MODEL=gpt-4o-mini
```
Then restart the backend server.

---

## Useful URLs

| URL | What it does |
|---|---|
| http://localhost:5173 | The KIRA chat UI |
| http://localhost:8000/docs | Interactive API docs (Swagger) |
| http://localhost:8000/api/health | Check system status |

---

## Troubleshooting

**Port already in use?**
```bash
uvicorn main:app --reload --port 8001   # change port
```
And update the proxy in `frontend/vite.config.js` to match.

**Re-index data after changes:**
```bash
curl -X POST http://localhost:8000/api/ingest \
  -H "Content-Type: application/json" \
  -d '{"clear_first": true}'
```

**Windows users:** Use `python` instead of `python3`, and use backslashes in paths.
