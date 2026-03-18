"""
Pull Request Loader — indexes PR descriptions and review comments as KiraDocuments.
Each PR generates two chunks: (1) the PR overview and (2) the review discussion,
enabling targeted retrieval of either proposed changes or reviewer feedback.
"""

import json
from typing import List
from ingestion.loaders.base_loader import BaseLoader, KiraDocument


class PRLoader(BaseLoader):

    def load(self, filepath: str) -> List[KiraDocument]:
        with open(filepath, "r") as f:
            prs = json.load(f)

        documents = []
        for pr in prs:
            pid = pr["pr_id"]
            linked = pr.get("linked_issue_id", "")
            changed_files = ", ".join(pr.get("changed_files", []))
            reviewers = ", ".join(pr.get("reviewers", []))

            # Chunk 1: PR overview (title + description + metadata)
            overview_text = (
                f"Pull Request {pid}: {pr['title']}\n"
                f"Repo: {pr['repo_name']} | Status: {pr['status']} | "
                f"Author: {pr['author']}\n"
                f"Reviewers: {reviewers}\n"
                f"Created: {pr.get('created_date', '')} | "
                f"Linked Issue: {linked}\n"
                f"Changed Files: {changed_files}\n\n"
                f"Description:\n{pr['description']}"
            )
            # Serialize review comments for modal display
            raw_comments = pr.get("review_comments", [])
            comments_for_display = [
                {
                    "reviewer": c.get("reviewer", ""),
                    "file": c.get("file", ""),
                    "line": c.get("line", ""),
                    "comment": c.get("comment", ""),
                    "resolved": c.get("resolved", False),
                }
                for c in raw_comments
            ]

            documents.append(KiraDocument(
                doc_id=f"pr_{pid}_overview",
                source_type="pull_request",
                title=f"[{pid}] {pr['title']}",
                text=overview_text,
                metadata={
                    "pr_id": pid,
                    "repo_name": pr["repo_name"],
                    "title": pr["title"],
                    "author": pr["author"],
                    "reviewers": reviewers,
                    "status": pr["status"],
                    "created_date": pr.get("created_date", ""),
                    "linked_issue_id": linked,
                    "changed_files": changed_files,
                    "pr_description": pr.get("description", ""),       # full description for modal
                    "pr_review_comments": str(comments_for_display),   # serialized for modal
                    "source_type": "pull_request",
                },
            ))

            # Chunk 2: Review discussion (all review comments threaded together)
            if raw_comments:
                comment_lines = []
                for c in raw_comments:
                    resolved = "✓ Resolved" if c.get("resolved") else "○ Open"
                    comment_lines.append(
                        f"  [{resolved}] {c['reviewer']} on {c.get('file', 'unknown')} "
                        f"(line {c.get('line', '?')}): {c['comment']}"
                    )
                review_text = (
                    f"PR Review Discussion for {pid} — {pr['title']}\n"
                    f"Linked Issue: {linked} | Repo: {pr['repo_name']}\n\n"
                    f"Review Comments:\n" + "\n".join(comment_lines)
                )
                documents.append(KiraDocument(
                    doc_id=f"pr_{pid}_reviews",
                    source_type="pull_request",
                    title=f"[{pid}] Review Comments: {pr['title']}",
                    text=review_text,
                    metadata={
                        "pr_id": pid,
                        "repo_name": pr["repo_name"],
                        "title": pr["title"],
                        "author": pr["author"],
                        "reviewers": reviewers,
                        "status": pr["status"],
                        "linked_issue_id": linked,
                        "changed_files": changed_files,
                        "comment_count": len(raw_comments),
                        "pr_description": pr.get("description", ""),
                        "pr_review_comments": str(comments_for_display),
                        "source_type": "pull_request",
                    },
                ))

        return documents
