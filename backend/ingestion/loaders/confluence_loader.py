"""
Confluence Loader — converts Confluence doc JSON into KiraDocuments.
Long documents are split into ~500-word chunks to improve retrieval precision.
"""

import json
from typing import List
from ingestion.loaders.base_loader import BaseLoader, KiraDocument


class ConfluenceLoader(BaseLoader):

    CHUNK_SIZE = 500  # words per chunk

    def load(self, filepath: str) -> List[KiraDocument]:
        with open(filepath, "r") as f:
            docs = json.load(f)

        documents = []
        for doc in docs:
            did = doc["doc_id"]
            words = doc["content"].split()

            # Split into chunks of ~CHUNK_SIZE words
            chunks = []
            for i in range(0, len(words), self.CHUNK_SIZE):
                chunks.append(" ".join(words[i : i + self.CHUNK_SIZE]))

            for idx, chunk in enumerate(chunks):
                chunk_id = f"confluence_{did}_chunk{idx}"
                text = (
                    f"Confluence Doc: {doc['title']}\n"
                    f"Owner: {doc.get('owner', 'unknown')} | "
                    f"Tags: {', '.join(doc.get('tags', []))}\n\n"
                    f"{chunk}"
                )
                documents.append(KiraDocument(
                    doc_id=chunk_id,
                    source_type="confluence",
                    title=doc["title"],
                    text=text,
                    metadata={
                        "doc_id": did,
                        "title": doc["title"],
                        "owner": doc.get("owner", ""),
                        "created_date": doc.get("created_date", ""),
                        "tags": ", ".join(doc.get("tags", [])),
                        "chunk_index": idx,
                        "source_type": "confluence",
                    },
                ))

        return documents
