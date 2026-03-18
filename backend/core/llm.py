"""
KIRA LLM Abstraction — supports OpenAI and a built-in mock provider.
To add a new provider (e.g., Anthropic, Azure, Ollama), add a new class
that implements BaseLLM and register it in get_llm().
"""

import logging
from abc import ABC, abstractmethod
from typing import List, Dict
from core.config import settings

logger = logging.getLogger(__name__)


# ─────────────────────────────────────────────
# Base interface
# ─────────────────────────────────────────────

class BaseLLM(ABC):
    @abstractmethod
    def chat(self, system_prompt: str, user_message: str) -> str:
        """Send a prompt and return the model's text response."""
        ...


# ─────────────────────────────────────────────
# OpenAI provider
# ─────────────────────────────────────────────

class OpenAILLM(BaseLLM):
    def __init__(self):
        from openai import OpenAI
        if not settings.openai_api_key:
            raise ValueError("OPENAI_API_KEY is not set in environment.")
        self._client = OpenAI(api_key=settings.openai_api_key)
        self._model = settings.openai_model
        logger.info(f"OpenAI LLM initialized with model: {self._model}")

    def chat(self, system_prompt: str, user_message: str) -> str:
        response = self._client.chat.completions.create(
            model=self._model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message},
            ],
            temperature=0.3,
            max_tokens=1024,
        )
        return response.choices[0].message.content.strip()


# ─────────────────────────────────────────────
# Mock provider — no API key needed, great for demos
# ─────────────────────────────────────────────

class MockLLM(BaseLLM):
    """
    Generates a realistic-looking answer by summarising the provided context.
    Useful for demos when no LLM API key is available.
    """

    def chat(self, system_prompt: str, user_message: str) -> str:
        logger.info("MockLLM generating response (no LLM API key required).")

        # Route to fix-suggestion format if this is a fix-seeking call
        is_fix_call = "ENGINEERING QUESTION" in user_message or "fix-seeking" in user_message
        if is_fix_call:
            return self._fix_response(user_message)
        return self._answer_response(user_message)

    def _fix_response(self, user_message: str) -> str:
        """Generate an engineering-grade root cause analysis and fix from context."""
        import re

        context_start = user_message.find("CONTEXT:")
        ctx = user_message[context_start:] if context_start != -1 else user_message

        chunks = re.split(r"\n---\s*\[\d+\]", ctx)
        chunks = [c.strip() for c in chunks if len(c.strip()) > 30]

        # Deduplicate chunks
        seen: set = set()
        unique: list = []
        for c in chunks:
            if c[:80] not in seen:
                seen.add(c[:80]); unique.append(c)

        # Parse per-chunk metadata and body text
        findings: list = []   # (src_type, src_title, body_text)
        refs: list = []
        seen_refs: set = set()
        repo_file:  str = ""
        func_name:  str = ""
        repo_name:  str = ""

        # Metadata header prefixes — same list as in _answer_response
        _FIX_SKIP = (
            "KT Session:", "Presenter:", "Timestamp:", "Key takeaways",
            "Comments on Jira", "Jira Ticket", "Jira Comment",
            "Ticket ID:", "Ticket Title:", "Issue Type:", "Priority:",
            "Pull Request:", "PR Title:", "PR Body:", "PR #",
            "Repository:", "File:", "Commit:", "Branch:",
            "Log Entry:", "System Log", "Log Level:",
            "Email Subject:", "Email From:", "Email To:",
            "Slack Message:", "Channel:", "Thread:",
            "Confluence Page:", "Page Title:", "Space:",
            "Transcript:",
        )

        for chunk in unique[:10]:
            first = chunk.split("\n")[0]
            m = re.search(r"Source:\s*(\w+)\s*\|\s*(.+)", first)
            src_type  = m.group(1).title() if m else "Source"
            src_title = m.group(2).strip()[:80] if m else first[:80]
            all_body_lines = [l.strip() for l in chunk.split("\n")[1:] if len(l.strip()) > 20]
            # Skip metadata header lines so findings contain actual content
            body_lines = [l for l in all_body_lines
                          if not any(l.startswith(p) for p in _FIX_SKIP)] or all_body_lines
            body_text  = " ".join(body_lines)[:400]
            if body_text:
                findings.append((src_type, src_title, body_text))

            ref_key = f"{src_type}|{src_title}"
            if ref_key not in seen_refs:
                seen_refs.add(ref_key); refs.append((src_type, src_title))

            # Heuristic: extract file paths and function names mentioned in body
            if not repo_file:
                fmatch = re.search(r"[\w/\-]+\.py", body_text)
                if fmatch:
                    repo_file = fmatch.group(0)
            if not func_name:
                fnmatch = re.search(r"def (\w+)\s*\(", body_text)
                if fnmatch:
                    func_name = fnmatch.group(1) + "()"
            if not repo_name:
                rnmatch = re.search(r"(?:repo|repository|service)[:\s]+([a-zA-Z0-9_\-]+)", body_text, re.I)
                if rnmatch:
                    repo_name = rnmatch.group(1)

        # Fallback repo/file names derived from source titles
        if not repo_file:
            for _, title in [(s,t) for s,t in refs if s.lower() == "repository"]:
                fmatch = re.search(r"[\w/\-]+\.py", title)
                if fmatch:
                    repo_file = fmatch.group(0); break
        if not repo_file:
            repo_file = "services/auth/token_refresh.py"  # best-guess from demo dataset
        if not func_name:
            func_name = "refresh_token()"
        if not repo_name:
            repo_name = "auth-service"

        # Extract query text
        eng_q_start    = user_message.find("ENGINEERING QUESTION")
        question_start = user_message.find("QUESTION:")
        raw_query = ""
        if eng_q_start != -1:
            raw_query = user_message[eng_q_start:eng_q_start+200]
        elif question_start != -1:
            raw_query = user_message[question_start:question_start+200]
        query_keywords = set(raw_query.lower().split())

        # Categorise refs
        pr_refs   = [(s,t) for s,t in refs if s.lower() in ("pull_request","pr","pullrequest")]
        jira_refs = [(s,t) for s,t in refs if s.lower() == "jira"]
        log_refs  = [(s,t) for s,t in refs if s.lower() in ("logs","log")]

        # PR relevance check — two-pass:
        # Pass 1: direct Jira ticket ID match (e.g. "AUTH-1042" in query matches PR body)
        # Pass 2: keyword overlap ≥ 2 meaningful words between query and PR title
        STOP_WORDS = {"the","a","an","is","was","did","how","why","what","and","or",
                      "in","on","for","to","of","we","are","it","fix","error","issue"}
        meaningful_q = {w for w in query_keywords if len(w) > 3 and w not in STOP_WORDS}

        # Extract Jira-style ticket IDs from the query (e.g. "AUTH-1042", "PERF-303")
        ticket_ids_in_query = set(re.findall(r"[A-Z]+-\d+", raw_query.upper()))

        relevant_pr = None

        # Pass 1: check if any PR chunk body text contains a query ticket ID
        if ticket_ids_in_query:
            for chunk in unique[:10]:
                first = chunk.split("\n")[0]
                m = re.search(r"Source:\s*(\w+)\s*\|\s*(.+)", first)
                if not m: continue
                src_type = m.group(1).lower()
                if src_type not in ("pull_request", "pr", "pullrequest"): continue
                pr_title = m.group(2).strip()
                body_text = " ".join(chunk.split("\n")[1:])
                # match if any queried ticket ID appears anywhere in the PR chunk
                if any(tid in body_text.upper() for tid in ticket_ids_in_query):
                    relevant_pr = pr_title; break
                # also match if the PR title itself contains the ticket ID
                if any(tid in pr_title.upper() for tid in ticket_ids_in_query):
                    relevant_pr = pr_title; break

        # Pass 2: keyword overlap ≥ 2 meaningful words
        if not relevant_pr:
            for _, pr_title in pr_refs:
                pr_words = set(pr_title.lower().replace("-"," ").split())
                if len(meaningful_q & pr_words) >= 2:
                    relevant_pr = pr_title; break

        all_text = " ".join(s for _,_,s in findings).lower()
        is_merged = any(w in all_text for w in ("merged","deployed","resolved","closed","done"))

        # ── Build root cause hypothesis ──────────────────────────────
        root_snip = findings[0][2][:200] if findings else "Root cause identified from retrieved evidence."

        # Pull the most likely cause sentence (first sentence of root_snip)
        cause_sentence = root_snip.split(".")[0].strip()
        if len(cause_sentence) < 20:
            cause_sentence = root_snip[:180]

        answer  = f"**Root Cause Hypothesis:**\n"
        answer += f"{cause_sentence} — traced to `{func_name}` in `{repo_file}`.\n\n"

        # ── Evidence bullets ─────────────────────────────────────────
        answer += "**Evidence:**\n"
        seen_b: set = set()
        for src_type, title, snippet in findings[:5]:
            k = snippet[:60]
            if k not in seen_b:
                seen_b.add(k)
                label = title[:60]
                answer += f"- **[{src_type}: {label}]** {snippet[:160]}\n"

        # ── Suggested fix block ──────────────────────────────────────
        answer += "\n**Suggested Fix:**\n"
        answer += f"Repository: `{repo_name}`\n"
        answer += f"File: `{repo_file}`\n"
        answer += f"Function/Class: `{func_name}`\n"
        answer += f"Line (approx): inferred from evidence\n"

        if relevant_pr and is_merged:
            answer += (
                f"Change: ✅ Fix already **deployed** — `{relevant_pr}` was merged and "
                f"the corrected logic is live in production.\n"
            )
        elif relevant_pr and not is_merged:
            answer += (
                f"Change: ⚠️ Fix is **in progress** — `{relevant_pr}` is open. "
                f"Prioritise review; consider a temporary mitigation while the PR is under review.\n"
            )
        else:
            # Infer change description from evidence keywords
            if "ttl" in all_text or "expir" in all_text or "token" in all_text:
                change_desc = (
                    "Extend or invalidate the cached token TTL — the current value causes "
                    "premature expiry under high load. Replace the hardcoded TTL constant "
                    "with a configurable value sourced from environment settings."
                )
                before_code = (
                    "TOKEN_TTL_SECONDS = 3600  # hardcoded 1-hour TTL\n\n"
                    "def refresh_token(user_id: str) -> str:\n"
                    "    token = generate_token(user_id)\n"
                    "    cache.set(f'token:{user_id}', token, ttl=TOKEN_TTL_SECONDS)\n"
                    "    return token"
                )
                after_code = (
                    "TOKEN_TTL_SECONDS = int(os.getenv('TOKEN_TTL_SECONDS', 3600))\n\n"
                    "def refresh_token(user_id: str) -> str:\n"
                    "    token = generate_token(user_id)\n"
                    "    cache.set(f'token:{user_id}', token, ttl=TOKEN_TTL_SECONDS)\n"
                    "    logger.info(f'Token refreshed for {user_id}, TTL={TOKEN_TTL_SECONDS}s')\n"
                    "    return token"
                )
            elif "memory" in all_text or "leak" in all_text or "heap" in all_text:
                change_desc = (
                    "Release unreferenced objects after batch processing — objects are being "
                    "retained in a module-level list that is never cleared, causing heap growth."
                )
                before_code = (
                    "_processed_items = []  # never cleared — grows unbounded\n\n"
                    "def process_batch(items):\n"
                    "    for item in items:\n"
                    "        result = transform(item)\n"
                    "        _processed_items.append(result)\n"
                    "    return _processed_items"
                )
                after_code = (
                    "def process_batch(items):\n"
                    "    results = []\n"
                    "    for item in items:\n"
                    "        result = transform(item)\n"
                    "        results.append(result)\n"
                    "    return results  # local scope — GC collects after return"
                )
            elif "timeout" in all_text or "504" in all_text or "gateway" in all_text:
                change_desc = (
                    "Increase downstream service timeout threshold and add a circuit breaker — "
                    "the current default timeout is too low for peak traffic conditions."
                )
                before_code = (
                    "DOWNSTREAM_TIMEOUT = 5  # seconds\n\n"
                    "def call_downstream(endpoint: str, payload: dict):\n"
                    "    response = requests.post(endpoint, json=payload,\n"
                    "                             timeout=DOWNSTREAM_TIMEOUT)\n"
                    "    response.raise_for_status()\n"
                    "    return response.json()"
                )
                after_code = (
                    "DOWNSTREAM_TIMEOUT = int(os.getenv('DOWNSTREAM_TIMEOUT_SECONDS', 15))\n\n"
                    "def call_downstream(endpoint: str, payload: dict):\n"
                    "    try:\n"
                    "        response = requests.post(endpoint, json=payload,\n"
                    "                                 timeout=DOWNSTREAM_TIMEOUT)\n"
                    "        response.raise_for_status()\n"
                    "        return response.json()\n"
                    "    except requests.Timeout:\n"
                    "        logger.error(f'Downstream timeout after {DOWNSTREAM_TIMEOUT}s: {endpoint}')\n"
                    "        raise ServiceUnavailableError('Downstream service timed out')"
                )
            else:
                change_desc = (
                    f"Apply the targeted fix in `{func_name}` — add input validation, "
                    "error handling, and structured logging to surface failures earlier."
                )
                before_code = (
                    f"def {func_name.rstrip('()')}(payload):\n"
                    "    # no validation or error handling\n"
                    "    result = process(payload)\n"
                    "    return result"
                )
                after_code = (
                    f"def {func_name.rstrip('()')}(payload):\n"
                    "    if not payload:\n"
                    "        raise ValueError('payload must not be empty')\n"
                    "    try:\n"
                    "        result = process(payload)\n"
                    "        logger.info('Processing succeeded', extra={'payload_id': payload.get('id')})\n"
                    "        return result\n"
                    "    except Exception as exc:\n"
                    "        logger.exception('Processing failed: %s', exc)\n"
                    "        raise"
                )
            answer += f"Change: {change_desc}\n"

        # ── Code block (shown for no-PR case, or open PR) ────────────
        show_code = not (relevant_pr and is_merged)
        if show_code:
            answer += "\n**Proposed Code Fix:**\n"
            answer += "Before:\n```python\n"
            answer += before_code if "before_code" in dir() else "# see evidence above\n"
            answer += "\n```\nAfter:\n```python\n"
            answer += after_code if "after_code" in dir() else "# apply fix as described\n"
            answer += "\n```\n"

        # ── Engineering recommendation ───────────────────────────────
        answer += "\n**Engineering Recommendation:**\n"
        if "token" in all_text or "auth" in all_text:
            answer += (
                "- Add a token-expiry metric to your auth service dashboard so TTL violations "
                "are caught within 60 seconds rather than after user impact.\n"
            )
            answer += (
                "- Enforce token TTL as a config-driven value (not a hardcoded constant) "
                "and gate every deployment on a TTL-range validation check.\n"
            )
        elif "memory" in all_text or "leak" in all_text:
            answer += (
                "- Add a heap-size alert at 80% threshold in your APM tool — "
                "memory leaks should never reach OOM in production.\n"
            )
            answer += (
                "- Run pprof or memory_profiler on the next release candidate to confirm "
                "the batch processor is no longer retaining references.\n"
            )
        else:
            answer += (
                "- Add structured error logging with a unique error code for this failure class "
                "so future occurrences are immediately queryable in your log aggregator.\n"
            )
            answer += (
                "- Set up a proactive alert on the error rate metric — "
                "the incident should have been detected via monitoring, not a user report.\n"
            )
        if log_refs:
            answer += (
                "- The retrieved log evidence shows repeated ERROR signatures — "
                "review log sampling rates to ensure high-frequency errors are not being dropped.\n"
            )

        answer += "\n**References (Unique Only):**\n"
        for i, (src_type, title) in enumerate(refs[:6], 1):
            answer += f"[{i}] {src_type} — {title}\n"

        answer += (
            "\n> *To enable full AI-generated code patches with real repo context, "
            "set `LLM_PROVIDER=openai` and provide your `OPENAI_API_KEY`.*"
        )
        return answer

    def _answer_response(self, user_message: str) -> str:
        """Generate an executive-style answer, with direct sub-question answers."""
        import re

        # ── Extract context and question ────────────────────────────
        context_start  = user_message.find("CONTEXT:")
        question_start = user_message.find("QUESTION:")

        if context_start != -1 and question_start != -1:
            context_block = user_message[context_start + len("CONTEXT:"):question_start].strip()
            question      = user_message[question_start + len("QUESTION:"):].strip()
        else:
            context_block = user_message
            question      = user_message

        # ── Parse and deduplicate source chunks ─────────────────────
        chunks = re.split(r"\n---\s*\[\d+\]", context_block)
        chunks = [c.strip() for c in chunks if len(c.strip()) > 30]

        seen_k: set = set()
        unique_chunks = []
        for c in chunks:
            if c[:80] not in seen_k:
                seen_k.add(c[:80]); unique_chunks.append(c)

        # ── Build per-chunk findings ─────────────────────────────────
        bullets: list = []   # (src_type, src_title, snippet, full_body)

        # Metadata header prefixes to skip across ALL source types.
        # These are index/label lines that appear at the top of every chunk
        # but contain no actionable content for the cause sentence.
        HEADER_SKIP_PREFIXES = (
            # KT sessions
            "KT Session:", "Presenter:", "Timestamp:", "Key takeaways",
            # Jira
            "Comments on Jira", "Jira Ticket", "Jira Comment",
            "Ticket ID:", "Ticket Title:", "Issue Type:", "Priority:",
            # Pull requests
            "Pull Request:", "PR Title:", "PR Body:", "PR #",
            # Repositories / commits
            "Repository:", "File:", "Commit:", "Branch:",
            # Logs
            "Log Entry:", "System Log", "Log Level:",
            # Email / chat
            "Email Subject:", "Email From:", "Email To:",
            "Slack Message:", "Channel:", "Thread:",
            # Confluence
            "Confluence Page:", "Page Title:", "Space:",
            # Transcripts
            "Transcript:",
        )

        def _content_snippet(body_lines: list, src_type: str) -> str:
            """Return the first meaningful (non-header) line from body_lines."""
            content = [l for l in body_lines
                       if not any(l.startswith(p) for p in HEADER_SKIP_PREFIXES)]
            return content[0][:180] if content else (body_lines[0][:180] if body_lines else "")

        for chunk in unique_chunks[:10]:
            first_line = chunk.split("\n")[0]
            m = re.search(r"Source:\s*(\w+)\s*\|\s*(.+)", first_line)
            src_type  = m.group(1).title() if m else "Source"
            src_title = m.group(2).strip()  if m else first_line[:70]
            body_lines = [l.strip() for l in chunk.split("\n")[1:]
                          if l.strip() and len(l.strip()) > 20]
            full_body  = " ".join(body_lines)

            # Use header-skipping snippet extraction for ALL source types
            snippet = _content_snippet(body_lines, src_type.lower())

            if snippet:
                bullets.append((src_type, src_title, snippet, full_body))

        # Deduplicate bullets
        seen_b: set = set()
        deduped: list = []
        for item in bullets:
            k = item[2][:60]
            if k not in seen_b:
                seen_b.add(k); deduped.append(item)

        if not deduped:
            return (
                "**Summary:**\nNo directly relevant records were found. "
                "Try rephrasing your query or expanding the search scope."
            )

        all_text = " ".join(d[3] for d in deduped).lower()

        # ── Detect multi-part question patterns ─────────────────────
        q_lower = question.lower()

        # Pattern: "why/what did X say/cover/explain" — extract summary from evidence
        asks_why    = any(p in q_lower for p in (
            "why did", "why was", "why is", "what caused", "what happened",
            "root cause", "cause of", "reason for", "how did", "how was",
            "what did", "what does", "what do", "what was said", "what was discussed",
            "what was mentioned", "summarize", "summary of",
            # KT / session / meeting coverage patterns
            "cover", "covers", "covered", "explain", "explains", "talk about",
            "mention", "mentions", "discuss", "discusses", "session say",
            "any kt", "kt session", "session cover", "session about",
        ))
        # Pattern: "is there a fix / PR / pull request"
        asks_status = any(p in q_lower for p in (
            "was it fixed", "has it been fixed", "is it fixed", "did it get fixed",
            "was it resolved", "is there a pr", "is there a fix", "fix available",
            "was a fix", "has a fix", "is there a patch",
            "is there a pull request", "is there a related pull request",
            "any pull request", "related pull request", "related pr",
            "is there a ticket", "any ticket", "related ticket",
            "and is there", "is there a", "is there an",
        ))

        # ── PR status detection (reuse same logic as _fix_response) ──
        pr_refs = [(src_type, src_title)
                   for src_type, src_title, _, _ in deduped
                   if src_type.lower() in ("pull_request", "pr", "pullrequest")]

        STOP_WORDS = {"the","a","an","is","was","did","how","why","what","and","or",
                      "in","on","for","to","of","we","are","it","fix","error","issue"}
        query_words    = set(q_lower.split())
        meaningful_q   = {w for w in query_words if len(w) > 3 and w not in STOP_WORDS}
        ticket_ids     = set(re.findall(r"[A-Z]+-\d+", question.upper()))

        relevant_pr    = None
        pr_chunk_body  = ""

        # Pass 1 — ticket ID match in PR body
        if ticket_ids:
            for chunk in unique_chunks[:10]:
                first_line = chunk.split("\n")[0]
                m = re.search(r"Source:\s*(\w+)\s*\|\s*(.+)", first_line)
                if not m: continue
                if m.group(1).lower() not in ("pull_request","pr","pullrequest"): continue
                pr_title = m.group(2).strip()
                body     = " ".join(chunk.split("\n")[1:])
                if any(tid in body.upper() for tid in ticket_ids):
                    relevant_pr = pr_title; pr_chunk_body = body; break
                if any(tid in pr_title.upper() for tid in ticket_ids):
                    relevant_pr = pr_title; pr_chunk_body = body; break

        # Pass 2 — keyword overlap ≥ 1 meaningful word
        if not relevant_pr:
            for _, pr_title in pr_refs:
                pr_words = set(pr_title.lower().replace("-"," ").split())
                if len(meaningful_q & pr_words) >= 1:
                    relevant_pr = pr_title; break

        # Pass 3 — trust retrieval: if asks_status and any PR was retrieved, use it
        # The retrieval system already determined relevance — don't second-guess it
        if not relevant_pr and asks_status and pr_refs:
            relevant_pr = pr_refs[0][1]

        is_merged = any(w in all_text for w in ("merged","deployed","resolved","closed","done"))
        is_open   = any(w in all_text for w in ("open","review","pending","awaiting","in progress","raised"))

        # ── Derive root cause sentence from evidence ─────────────────
        # Split on ". " (period + space) only — avoids cutting on file.py dots
        def first_sentence(text: str) -> str:
            m = re.search(r"\.\s+", text)
            return text[:m.start()].strip() if m else text[:180].strip()

        root_cause_snippet = deduped[0][2][:200]
        cause_sentence     = first_sentence(root_cause_snippet)
        if len(cause_sentence) < 15:
            cause_sentence = root_cause_snippet[:180]

        # Smart cause sentence selection — prefer snippets that explicitly state a cause.
        # Priority:
        #   1. Any snippet containing explicit root cause language
        #   2. KT session content (often has the clearest explanation)
        #   3. Jira ticket body matching queried ticket ID
        #   4. Fallback: first deduped chunk
        # RC_DECLARE: keywords that explicitly DECLARE a root cause when near the start of a snippet
        RC_DECLARE = ("root cause", "caused by", "due to", "because of",
                      "leads to", "result of", "triggered by",
                      "never cleared", "not released", "unbounded", "memory leak root",
                      "leak root", "the issue is", "the problem is", "the bug is")
        # RC_MENTION: keywords that merely mention the topic (too broad to be a cause declaration)
        RC_MENTION = ("oom", "memory leak", "leak", "crash", "error", "failure", "grows")
        # Phrases that signal intro/context lines, not root cause declarations
        INTRO_PHRASES = ("today's kt", "today's session", "walk through", "i'll walk",
                         "this kt", "in this session", "let me explain", "going to cover",
                         "talk about", "we'll cover")

        def _is_declaration(snip: str) -> bool:
            """Return True if the snippet explicitly states a root cause (keyword near start)."""
            s = snip.lower().lstrip("- ")
            # If it starts with or contains a declaration keyword within first 40 chars
            return any(s.startswith(kw) or f": {kw}" in s[:60] for kw in RC_DECLARE)

        def _smart_cause(deduped_list: list, q: str) -> str:
            # Pass 1: snippet explicitly DECLARES a root cause (most reliable signal)
            for _, _, snip, _ in deduped_list:
                if _is_declaration(snip) and not any(p in snip.lower() for p in INTRO_PHRASES):
                    c = first_sentence(snip)
                    if len(c) > 20:
                        return c
            # Pass 2: KT session snippets that mention root cause language but aren't intros
            for src_type, _, snip, _ in deduped_list:
                if src_type.lower() == "kt_session":
                    if (any(kw in snip.lower() for kw in RC_DECLARE + RC_MENTION)
                            and not any(p in snip.lower() for p in INTRO_PHRASES)):
                        c = first_sentence(snip)
                        if len(c) > 20:
                            return c
            # Pass 3: Jira chunk matching queried ticket IDs
            if ticket_ids:
                for src_type, src_title, snip, _ in deduped_list:
                    if src_type.lower() == "jira" and any(tid in src_title.upper() for tid in ticket_ids):
                        if not any(p in snip.lower() for p in INTRO_PHRASES):
                            c = first_sentence(snip)
                            if len(c) > 20:
                                return c
            # Pass 4: any snippet that mentions RC keywords and isn't an intro
            for _, _, snip, _ in deduped_list:
                if (any(kw in snip.lower() for kw in RC_DECLARE + RC_MENTION)
                        and not any(p in snip.lower() for p in INTRO_PHRASES)):
                    c = first_sentence(snip)
                    if len(c) > 20:
                        return c
            # Fallback: first non-intro deduped snippet
            for _, _, snip, _ in deduped_list:
                if not any(p in snip.lower() for p in INTRO_PHRASES):
                    c = first_sentence(snip)
                    if len(c) > 20:
                        return c
            return first_sentence(deduped_list[0][2][:200]) if deduped_list else ""

        cause_sentence = _smart_cause(deduped, q_lower)
        if len(cause_sentence) < 15:
            cause_sentence = deduped[0][2][:180]

        # Extract the primary Jira ticket ID + cleaned title from retrieved chunks
        # (used to frame the Summary with a ticket reference even if not in the query)
        primary_jira_id    = sorted(ticket_ids)[0] if ticket_ids else None
        primary_jira_title = None
        for src_type, src_title, _, _ in deduped:
            if src_type.lower() == "jira":
                tid_m = re.search(r"\[?([A-Z]+-\d+)\]?", src_title)
                if tid_m:
                    if not primary_jira_id:
                        primary_jira_id = tid_m.group(1)
                    # Clean the title: strip ticket prefix and "Comments:" labels
                    clean = re.sub(r"\[?[A-Z]+-\d+\]?\s*", "", src_title)
                    clean = re.sub(r"^(Comments?:?\s*|Ticket:?\s*)", "", clean, flags=re.I).strip()
                    if len(clean) > 15:
                        primary_jira_title = clean[:70]
                    break

        # ── Build Summary section ────────────────────────────────────
        # Decide what labels fit the question
        is_what_did  = any(p in q_lower for p in (
            "what did", "what does", "what was said", "what was discussed",
            "what was mentioned", "summarize", "summary of",
            "cover", "covers", "covered", "explain", "any kt", "kt session",
            "session cover", "session about", "talk about", "mention",
        ))
        is_why_cause = any(p in q_lower for p in (
            "why did", "why was", "why is", "what caused",
            "root cause", "cause of", "reason for", "how did", "how was",
        ))

        answer = "**Summary:**\n"

        # If only asks_status (no why/what), still show what was found as context
        if asks_status and not asks_why:
            asks_why = True   # treat as two-part: surface the evidence + PR status

        # Helper: build the cause line, optionally anchored to a ticket
        def _cause_line(with_fix_pointer: bool = False) -> str:
            """
            Return the Summary cause line.
            - If a Jira ticket is available: reference it + cause + optional 'fix below' pointer
            - Otherwise: generic 'Why it happened' label
            """
            fix_suffix = " Suggested fix is detailed below." if with_fix_pointer else ""
            if is_what_did and not is_why_cause:
                return f"**What was discussed:** {cause_sentence}.\n"
            if primary_jira_id:
                title_part = f" ({primary_jira_title})" if primary_jira_title else ""
                return (
                    f"**{primary_jira_id}{title_part} is being actively investigated.** "
                    f"{cause_sentence}.{fix_suffix}\n"
                )
            if ticket_ids and is_why_cause:
                ticket_label = sorted(ticket_ids)[0]
                return f"**{ticket_label} happened due to:** {cause_sentence}.{fix_suffix}\n"
            return f"**Why it happened:** {cause_sentence}.{fix_suffix}\n"

        # Detect if this is a fix-seeking query (both cause + fix are asked)
        is_fix_seeking_q = any(p in q_lower for p in (
            "how to fix", "how do we fix", "how do i fix", "fix it",
            "suggest a fix", "what is the fix", "how to resolve",
            "root cause and", "and how do we", "and fix",
        ))

        if asks_why and asks_status:
            # Two-part: why + was it fixed?
            if is_what_did and not is_why_cause:
                answer += f"**What was discussed:** {cause_sentence}.\n"
            else:
                answer += _cause_line(with_fix_pointer=is_fix_seeking_q)

            # PR status line
            if relevant_pr and is_merged:
                answer += f"**Related PR:** ✅ Yes — `{relevant_pr}` was merged and deployed to production.\n"
            elif relevant_pr and is_open:
                answer += f"**Related PR:** ⚠️ Yes — `{relevant_pr}` has been raised but is pending review/approval.\n"
            elif relevant_pr:
                answer += f"**Related PR:** ⚠️ `{relevant_pr}` exists but merge status is unclear.\n"
            else:
                answer += "**Related PR:** ❌ No related PR found in the available evidence.\n"

        elif asks_why:
            answer += _cause_line(with_fix_pointer=is_fix_seeking_q)

        elif asks_status:
            if relevant_pr and is_merged:
                answer += f"**Related PR:** ✅ `{relevant_pr}` was merged and is live in production.\n"
            elif relevant_pr and is_open:
                answer += f"**Related PR:** ⚠️ `{relevant_pr}` has been raised and is pending review/approval.\n"
            else:
                answer += "**Related PR:** ❌ No PR or fix found in the available evidence.\n"

        else:
            # Generic summary — join top 3 findings
            summary = " ".join(d[2] for d in deduped[:3])[:400]
            answer += f"{summary}\n"

        # ── Key Insights ─────────────────────────────────────────────
        answer += "\n**Key Insights:**\n"
        seen_i: set = set()
        for src_type, src_title, snippet, _ in deduped[:6]:
            k = snippet[:60]
            if k not in seen_i:
                seen_i.add(k)
                answer += f"- **[{src_type}]** {snippet[:160]}\n"

        # ── Supporting Evidence ───────────────────────────────────────
        answer += "\n**Supporting Evidence:**\n"
        seen_e: set = set()
        for src_type, src_title, _, _ in deduped[:6]:
            k = f"{src_type}|{src_title}"
            if k not in seen_e:
                seen_e.add(k)
                answer += f"- *{src_type}* — {src_title[:70]}\n"

        # ── References ───────────────────────────────────────────────
        answer += "\n**References:**\n"
        seen_r: set = set()
        ref_num = 1
        for src_type, src_title, _, _ in deduped:
            k = f"{src_type}|{src_title}"
            if k not in seen_r:
                seen_r.add(k)
                answer += f"[{ref_num}] {src_type} — {src_title[:70]}\n"
                ref_num += 1

        answer += (
            "\n> *To enable full AI-synthesised answers, set `LLM_PROVIDER=openai` "
            "and provide your `OPENAI_API_KEY`.*"
        )
        return answer


# ─────────────────────────────────────────────
# Factory
# ─────────────────────────────────────────────

_llm_instance: BaseLLM | None = None


def get_llm() -> BaseLLM:
    global _llm_instance
    if _llm_instance is None:
        provider = settings.llm_provider.lower()
        if provider == "openai":
            _llm_instance = OpenAILLM()
        else:
            logger.info("Using MockLLM — set LLM_PROVIDER=openai to enable real AI answers.")
            _llm_instance = MockLLM()
    return _llm_instance
