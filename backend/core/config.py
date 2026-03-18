"""
KIRA Configuration — loads settings from environment variables.
Uses pydantic-settings for type-safe config.
"""

from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # LLM
    llm_provider: str = "mock"          # "openai" | "mock"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"

    # Embeddings
    embedding_model: str = "all-MiniLM-L6-v2"

    # Vector store
    chroma_persist_dir: str = "./chroma_db"
    chroma_collection_name: str = "kira_knowledge"

    # Retrieval
    top_k: int = 4                      # results per source (8 sources × 4 = 32 candidates)
    max_context_chunks: int = 12        # max chunks passed to LLM (allows code+PR to always appear)

    # Server
    port: int = 8000
    cors_origins: str = "http://localhost:5173,http://localhost:3000"

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",")]


# Singleton — import this throughout the app
settings = Settings()
