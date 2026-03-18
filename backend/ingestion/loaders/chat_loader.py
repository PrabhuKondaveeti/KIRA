"""
Chat Messages Loader — indexes messages individually and also groups
them by channel for channel-level context retrieval.
"""

import json
from typing import List, Dict
from ingestion.loaders.base_loader import BaseLoader, KiraDocument


class ChatLoader(BaseLoader):

    def load(self, filepath: str) -> List[KiraDocument]:
        with open(filepath, "r") as f:
            messages = json.load(f)

        documents = []

        # Individual message chunks
        for msg in messages:
            text = (
                f"Chat message in #{msg['channel']}\n"
                f"From: {msg['sender']} at {msg['timestamp']}\n"
                f"Message: {msg['message_text']}"
            )
            documents.append(KiraDocument(
                doc_id=f"chat_{msg['message_id']}",
                source_type="chat",
                title=f"#{msg['channel']} — {msg['sender']}: {msg['message_text'][:60]}...",
                text=text,
                metadata={
                    "message_id": msg["message_id"],
                    "channel": msg["channel"],
                    "sender": msg["sender"],
                    "timestamp": msg["timestamp"],
                    "source_type": "chat",
                },
            ))

        # Channel-grouped chunks for thread-like context
        channels: Dict[str, List] = {}
        for msg in messages:
            channels.setdefault(msg["channel"], []).append(msg)

        for channel, msgs in channels.items():
            thread = "\n".join(
                f"  [{m['timestamp']}] {m['sender']}: {m['message_text']}"
                for m in sorted(msgs, key=lambda x: x["timestamp"])
            )
            documents.append(KiraDocument(
                doc_id=f"chat_channel_{channel.replace('#', '')}",
                source_type="chat",
                title=f"Channel thread: #{channel}",
                text=f"Slack channel #{channel} — conversation thread:\n{thread}",
                metadata={
                    "channel": channel,
                    "message_count": len(msgs),
                    "source_type": "chat",
                },
            ))

        return documents
