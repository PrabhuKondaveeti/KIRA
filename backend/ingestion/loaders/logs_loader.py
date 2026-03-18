"""
System Logs Loader — each log entry becomes its own KiraDocument.
Groups nearby log entries by correlation_id for richer context.
"""

import json
from typing import List, Dict
from ingestion.loaders.base_loader import BaseLoader, KiraDocument


class LogsLoader(BaseLoader):

    def load(self, filepath: str) -> List[KiraDocument]:
        with open(filepath, "r") as f:
            logs = json.load(f)

        documents = []

        # Individual log chunks
        for log in logs:
            text = (
                f"System Log [{log['severity']}] — {log['service']}\n"
                f"Timestamp: {log['timestamp']}\n"
                f"Correlation ID: {log.get('correlation_id', 'n/a')}\n"
                f"Message: {log['message']}"
            )
            documents.append(KiraDocument(
                doc_id=f"log_{log['log_id']}",
                source_type="logs",
                title=f"[{log['severity']}] {log['service']}: {log['message'][:80]}...",
                text=text,
                metadata={
                    "log_id": log["log_id"],
                    "timestamp": log["timestamp"],
                    "service": log["service"],
                    "severity": log["severity"],
                    "correlation_id": log.get("correlation_id", ""),
                    "source_type": "logs",
                },
            ))

        # Correlation-grouped chunks for multi-event analysis
        groups: Dict[str, List] = {}
        for log in logs:
            cid = log.get("correlation_id", "")
            if cid:
                groups.setdefault(cid, []).append(log)

        for cid, group_logs in groups.items():
            if len(group_logs) > 1:
                lines = "\n".join(
                    f"  [{l['timestamp']}] [{l['severity']}] {l['service']}: {l['message']}"
                    for l in group_logs
                )
                text = f"Correlated log events (correlation_id={cid}):\n{lines}"
                documents.append(KiraDocument(
                    doc_id=f"log_group_{cid}",
                    source_type="logs",
                    title=f"Log group: {cid} ({len(group_logs)} events)",
                    text=text,
                    metadata={
                        "correlation_id": cid,
                        "event_count": len(group_logs),
                        "services": ", ".join(set(l["service"] for l in group_logs)),
                        "source_type": "logs",
                    },
                ))

        return documents
