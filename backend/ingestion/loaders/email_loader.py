"""
Email Loader — each email is indexed as a KiraDocument including
subject, sender, recipients, and body.
"""

import json
from typing import List
from ingestion.loaders.base_loader import BaseLoader, KiraDocument


class EmailLoader(BaseLoader):

    def load(self, filepath: str) -> List[KiraDocument]:
        with open(filepath, "r") as f:
            emails = json.load(f)

        documents = []
        for email in emails:
            recipients_str = ", ".join(email.get("recipients", []))
            text = (
                f"Email: {email['subject']}\n"
                f"From: {email['sender']}\n"
                f"To: {recipients_str}\n"
                f"Date: {email['date']}\n\n"
                f"{email['body']}"
            )
            documents.append(KiraDocument(
                doc_id=f"email_{email['email_id']}",
                source_type="email",
                title=f"Email: {email['subject']}",
                text=text,
                metadata={
                    "email_id": email["email_id"],
                    "subject": email["subject"],
                    "sender": email["sender"],
                    "recipients": recipients_str,
                    "date": email["date"],
                    "source_type": "email",
                },
            ))

        return documents
