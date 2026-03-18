"""
KIRA Feedback Store — two levels of feedback:

1. MESSAGE-LEVEL  (existing): thumbs up/down on the whole response.
   Stored in: data/feedback.jsonl

2. CARD-LEVEL     (new): thumbs up/down on individual citation cards.
   Stored in: data/card_feedback.jsonl

   Card feedback drives live retrieval tuning:
   - 👎 thumbs-down  → doc is suppressed (score multiplied by 0.1, pushed to end)
   - 👍 thumbs-up    → doc is boosted    (score multiplied by 1.5, floated up)
   - Net score per doc_id = sum of all ratings (can cancel out)

   get_doc_adjustments() is called by the retriever on every query to apply
   these personalised boosts/suppressions in real time.
"""

import json
import logging
import uuid
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)

FEEDBACK_FILE      = Path(__file__).parent.parent / "data" / "feedback.jsonl"
CARD_FEEDBACK_FILE = Path(__file__).parent.parent / "data" / "card_feedback.jsonl"

# Score multipliers applied per net rating bucket
SUPPRESS_MULTIPLIER = 0.10   # heavily penalise thumbs-downed docs
BOOST_MULTIPLIER    = 1.50   # lightly boost thumbs-upped docs


# ── Message-level feedback ────────────────────────────────────────────────────

def save_feedback(
    rating: int,
    query: str,
    answer: str,
    source_types: List[str],
    note: Optional[str] = None,
) -> str:
    record = {
        "id":           str(uuid.uuid4()),
        "timestamp":    datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S"),
        "rating":       rating,
        "query":        query,
        "answer":       answer[:500],
        "source_types": source_types,
        "note":         note or "",
        "kind":         "message",
    }
    _append(FEEDBACK_FILE, record)
    logger.info(f"Message feedback saved: rating={rating}")
    return record["id"]


def get_feedback_summary() -> dict:
    records = _load(FEEDBACK_FILE)
    msg_records = [r for r in records if r.get("kind", "message") == "message"]

    total     = len(msg_records)
    thumbs_up = sum(1 for r in msg_records if r.get("rating") == 1)
    thumbs_dn = sum(1 for r in msg_records if r.get("rating") == -1)

    low_rated = sorted(
        [r for r in msg_records if r.get("rating") == -1],
        key=lambda r: r["timestamp"], reverse=True,
    )[:5]

    # Card-level summary
    card_records = _load(CARD_FEEDBACK_FILE)
    suppressed   = _compute_net_scores(card_records)
    suppressed_titles = [
        {"doc_id": doc_id, "net_score": score, "title": _last_title(card_records, doc_id)}
        for doc_id, score in suppressed.items() if score < 0
    ]

    return {
        "total_message_feedback": total,
        "thumbs_up":              thumbs_up,
        "thumbs_down":            thumbs_dn,
        "satisfaction_pct":       round(thumbs_up / total * 100, 1) if total else None,
        "recent_low_rated":       [{"query": r["query"], "ts": r["timestamp"]} for r in low_rated],
        "suppressed_cards":       suppressed_titles,
        "boosted_cards":          [
            {"doc_id": d, "net_score": s, "title": _last_title(card_records, d)}
            for d, s in suppressed.items() if s > 0
        ],
    }


# ── Card-level feedback ───────────────────────────────────────────────────────

def save_card_feedback(
    doc_id: str,
    source_type: str,
    title: str,
    rating: int,        # 1 = 👍   -1 = 👎
    query: str,
) -> str:
    record = {
        "id":          str(uuid.uuid4()),
        "timestamp":   datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S"),
        "kind":        "card",
        "doc_id":      doc_id,
        "source_type": source_type,
        "title":       title,
        "rating":      rating,
        "query":       query[:300],
    }
    _append(CARD_FEEDBACK_FILE, record)
    logger.info(f"Card feedback saved: doc_id={doc_id} rating={rating}")
    return record["id"]


def get_doc_adjustments() -> Dict[str, float]:
    """
    Returns a dict of {doc_id: score_multiplier} for all docs that have
    received card feedback.

    Called by the retriever on every query.  O(n) in number of card feedback
    records — kept fast because JSONL load is sequential and the file is small.

    Multiplier logic:
      net_score < 0  → SUPPRESS_MULTIPLIER (0.10)  — nearly hidden
      net_score > 0  → BOOST_MULTIPLIER    (1.50)  — floated up
      net_score == 0 → 1.0                          — no change (cancelled out)
    """
    records   = _load(CARD_FEEDBACK_FILE)
    net       = _compute_net_scores(records)
    result: Dict[str, float] = {}
    for doc_id, score in net.items():
        if score < 0:
            result[doc_id] = SUPPRESS_MULTIPLIER
        elif score > 0:
            result[doc_id] = BOOST_MULTIPLIER
        # score == 0: leave out (= multiplier 1.0)
    return result


# ── Helpers ───────────────────────────────────────────────────────────────────

def _append(path: Path, record: dict) -> None:
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(record) + "\n")
    except Exception as e:
        logger.warning(f"Failed to append to {path}: {e}")


def _load(path: Path) -> List[dict]:
    if not path.exists():
        return []
    records = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            try:
                records.append(json.loads(line))
            except Exception:
                pass
    return records


def _compute_net_scores(records: List[dict]) -> Dict[str, int]:
    net: Dict[str, int] = defaultdict(int)
    for r in records:
        net[r["doc_id"]] += r.get("rating", 0)
    return dict(net)


def _last_title(records: List[dict], doc_id: str) -> str:
    matches = [r for r in records if r.get("doc_id") == doc_id]
    return matches[-1].get("title", doc_id) if matches else doc_id
