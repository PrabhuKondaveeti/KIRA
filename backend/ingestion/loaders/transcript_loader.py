"""
Meeting Transcript Loader — each meeting's transcript and action items
are indexed as separate chunks for targeted retrieval.
"""

import json
from typing import List
from ingestion.loaders.base_loader import BaseLoader, KiraDocument


class TranscriptLoader(BaseLoader):

    def load(self, filepath: str) -> List[KiraDocument]:
        with open(filepath, "r") as f:
            meetings = json.load(f)

        documents = []
        for meeting in meetings:
            mid = meeting["transcript_id"]
            participants = ", ".join(meeting.get("participants", []))

            # Full transcript chunk
            transcript_text = (
                f"Meeting Transcript: {meeting['meeting_title']}\n"
                f"Date: {meeting['date']}\n"
                f"Participants: {participants}\n\n"
                f"{meeting['transcript_text']}"
            )
            documents.append(KiraDocument(
                doc_id=f"transcript_{mid}_full",
                source_type="transcript",
                title=f"Meeting: {meeting['meeting_title']} ({meeting['date']})",
                text=transcript_text,
                metadata={
                    "transcript_id": mid,
                    "meeting_title": meeting["meeting_title"],
                    "date": meeting["date"],
                    "participants": participants,
                    "source_type": "transcript",
                },
            ))

            # Action items chunk — often what people actually search for
            action_items = meeting.get("action_items", [])
            if action_items:
                actions_text = "\n".join(f"- {a}" for a in action_items)
                documents.append(KiraDocument(
                    doc_id=f"transcript_{mid}_actions",
                    source_type="transcript",
                    title=f"Action Items: {meeting['meeting_title']}",
                    text=(
                        f"Action items from meeting: {meeting['meeting_title']} ({meeting['date']}):\n"
                        f"{actions_text}"
                    ),
                    metadata={
                        "transcript_id": mid,
                        "meeting_title": meeting["meeting_title"],
                        "date": meeting["date"],
                        "source_type": "transcript",
                    },
                ))

        return documents
