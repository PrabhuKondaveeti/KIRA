"""
KT Session Loader — indexes Knowledge Transfer session recordings.
Each session is split into per-segment chunks (with timestamps) so
citation cards can deep-link to the exact moment in the video.
"""

import json
from typing import List
from ingestion.loaders.base_loader import BaseLoader, KiraDocument


class KTSessionLoader(BaseLoader):

    def load(self, filepath: str) -> List[KiraDocument]:
        with open(filepath, "r") as f:
            sessions = json.load(f)

        documents = []

        for session in sessions:
            sid          = session["session_id"]
            title        = session["session_title"]
            presenter    = session.get("presenter", "Unknown")
            date         = session.get("date", "")
            video_url    = session.get("video_url", "")
            duration     = session.get("duration_minutes", 0)
            topics       = ", ".join(session.get("topics", []))

            base_meta = {
                "session_id":       sid,
                "session_title":    title,
                "presenter":        presenter,
                "date":             date,
                "video_url":        video_url,
                "duration_minutes": duration,
                "source_type":      "kt_session",
            }

            # ── Per-segment chunks (one per topic section) ──────────
            for seg in session.get("segments", []):
                ts    = seg.get("timestamp", "00:00")
                topic = seg.get("topic", "")
                text  = seg.get("text", "")

                chunk_text = (
                    f"KT Session: {title}\n"
                    f"Presenter: {presenter} | Date: {date}\n"
                    f"Timestamp: {ts} — {topic}\n\n"
                    f"{text}"
                )
                documents.append(KiraDocument(
                    doc_id=f"kt_{sid}_{ts.replace(':', '')}",
                    source_type="kt_session",
                    title=f"KT: {title} [{ts}]",
                    text=chunk_text,
                    metadata={
                        **base_meta,
                        "segment_topic":     topic,
                        "segment_timestamp": ts,
                        # Deep-link URL: append timestamp as query param for Teams/Zoom
                        "deep_link": f"{video_url}?t={ts}" if video_url else "",
                    },
                ))

            # ── Key takeaways chunk ─────────────────────────────────
            takeaways = session.get("key_takeaways", [])
            if takeaways:
                takeaway_text = "\n".join(f"- {t}" for t in takeaways)
                documents.append(KiraDocument(
                    doc_id=f"kt_{sid}_takeaways",
                    source_type="kt_session",
                    title=f"KT Takeaways: {title}",
                    text=(
                        f"Key takeaways from KT session: {title} "
                        f"(presented by {presenter} on {date}):\n"
                        f"{takeaway_text}"
                    ),
                    metadata={
                        **base_meta,
                        "segment_topic":     "Key Takeaways",
                        "segment_timestamp": "",
                    },
                ))

        return documents
