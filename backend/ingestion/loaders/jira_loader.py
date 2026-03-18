"""
Jira Loader — converts Jira ticket JSON into KiraDocuments.
Each ticket is chunked into: title+description chunk + comments chunk.
"""

import json
from typing import List
from ingestion.loaders.base_loader import BaseLoader, KiraDocument


class JiraLoader(BaseLoader):

    def load(self, filepath: str) -> List[KiraDocument]:
        with open(filepath, "r") as f:
            tickets = json.load(f)

        documents = []
        for ticket in tickets:
            tid = ticket["ticket_id"]

            # Primary chunk: title + description + key fields
            text = (
                f"Jira Ticket {tid}: {ticket['title']}\n"
                f"Priority: {ticket['priority']} | Status: {ticket['status']} | "
                f"Assignee: {ticket.get('assignee', 'Unassigned')}\n"
                f"Labels: {', '.join(ticket.get('labels', []))}\n"
                f"Description: {ticket['description']}"
            )
            if ticket.get("resolution"):
                text += f"\nResolution: {ticket['resolution']}"

            documents.append(KiraDocument(
                doc_id=f"jira_{tid}_main",
                source_type="jira",
                title=f"[{tid}] {ticket['title']}",
                text=text,
                metadata={
                    "ticket_id": tid,
                    "title": ticket["title"],
                    "priority": ticket["priority"],
                    "status": ticket["status"],
                    "assignee": ticket.get("assignee", ""),
                    "created_date": ticket.get("created_date", ""),
                    "labels": ", ".join(ticket.get("labels", [])),
                    "source_type": "jira",
                },
            ))

            # Secondary chunk: comments (if any)
            comments = ticket.get("comments", [])
            if comments:
                comments_text = "\n".join(f"- {c}" for c in comments)
                documents.append(KiraDocument(
                    doc_id=f"jira_{tid}_comments",
                    source_type="jira",
                    title=f"[{tid}] Comments: {ticket['title']}",
                    text=f"Comments on Jira {tid} ({ticket['title']}):\n{comments_text}",
                    metadata={
                        "ticket_id": tid,
                        "title": ticket["title"],
                        "priority": ticket["priority"],
                        "status": ticket["status"],
                        "source_type": "jira",
                    },
                ))

        return documents
