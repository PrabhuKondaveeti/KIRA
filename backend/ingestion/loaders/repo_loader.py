"""
Code Repository Loader — indexes repository files as KiraDocuments.
Each file gets a metadata-rich chunk including code content, author,
language, commit ID, and linked issue ID for cross-source tracing.
"""

import json
from typing import List
from ingestion.loaders.base_loader import BaseLoader, KiraDocument


class RepoLoader(BaseLoader):

    def load(self, filepath: str) -> List[KiraDocument]:
        with open(filepath, "r") as f:
            files = json.load(f)

        documents = []
        for repo_file in files:
            rid = repo_file["repo_id"]
            linked = repo_file.get("linked_issue_id", "")

            text = (
                f"Repository File: {repo_file['file_path']}\n"
                f"Repo: {repo_file['repo_name']} | Language: {repo_file['language']}\n"
                f"Author: {repo_file.get('author', 'unknown')} | "
                f"Commit: {repo_file.get('commit_id', 'n/a')} | "
                f"Last Modified: {repo_file.get('last_modified', 'unknown')}\n"
                f"Linked Issue: {linked}\n"
                f"Description: {repo_file.get('description', '')}\n\n"
                f"Code:\n{repo_file.get('code_content', '')}"
            )

            documents.append(KiraDocument(
                doc_id=f"repo_{rid}",
                source_type="repository",
                title=f"{repo_file['repo_name']}: {repo_file['file_path']}",
                text=text,
                metadata={
                    "repo_id": rid,
                    "repo_name": repo_file["repo_name"],
                    "file_path": repo_file["file_path"],
                    "language": repo_file["language"],
                    "author": repo_file.get("author", ""),
                    "commit_id": repo_file.get("commit_id", ""),
                    "last_modified": repo_file.get("last_modified", ""),
                    "linked_issue_id": linked,
                    "description": repo_file.get("description", ""),
                    "code_content": repo_file.get("code_content", ""),  # full code for modal display
                    "source_type": "repository",
                },
            ))

        return documents
