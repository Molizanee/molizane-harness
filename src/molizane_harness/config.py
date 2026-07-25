"""Application configuration."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass

from dotenv import load_dotenv

OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
DEFAULT_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free"
DEFAULT_EMBEDDING_MODEL = "nvidia/nemotron-3-embed-1b:free"
DEFAULT_GROUP_ID = "neo4j"
DEFAULT_LANGFUSE_HOST = "http://localhost:3000"


@dataclass(frozen=True, slots=True)
class Settings:
    """Runtime settings shared by the agent and MCP server."""

    openrouter_api_key: str
    neo4j_password: str
    tavily_api_key: str | None = None
    openrouter_model: str = DEFAULT_MODEL
    openrouter_embedding_model: str = DEFAULT_EMBEDDING_MODEL
    openrouter_base_url: str = OPENROUTER_BASE_URL
    embedding_dimension: int = 1536
    neo4j_uri: str = "bolt://localhost:7687"
    neo4j_user: str = "neo4j"
    neo4j_database: str = DEFAULT_GROUP_ID
    memory_group_id: str = DEFAULT_GROUP_ID
    langfuse_host: str = DEFAULT_LANGFUSE_HOST
    langfuse_public_key: str | None = None
    langfuse_secret_key: str | None = None

    @property
    def tracing_configured(self) -> bool:
        """Whether Langfuse credentials are present."""
        return bool(self.langfuse_public_key and self.langfuse_secret_key)

    @classmethod
    def from_env(cls, environ: Mapping[str, str] | None = None) -> Settings:
        """Build settings from environment variables.

        The nearest `.env` file is loaded only when an explicit mapping is not
        supplied. Passing a mapping keeps tests and embedded callers isolated
        from process-global state.

        Args:
            environ: Optional environment mapping.

        Returns:
            Validated application settings.

        Raises:
            RuntimeError: If a required value is missing.
            ValueError: If the embedding dimension is not a positive integer.
        """
        if environ is None:
            load_dotenv()
            environ = os.environ

        required = ("OPENROUTER_API_KEY", "NEO4J_PASSWORD")
        missing = [name for name in required if not environ.get(name)]
        if missing:
            names = ", ".join(missing)
            raise RuntimeError(
                f"{names} must be set in the environment or the project .env file."
            )

        dimension_text = environ.get("OPENROUTER_EMBEDDING_DIMENSION", "1536")
        try:
            dimension = int(dimension_text)
        except ValueError as error:
            raise ValueError(
                "OPENROUTER_EMBEDDING_DIMENSION must be a positive integer."
            ) from error
        if dimension <= 0:
            raise ValueError(
                "OPENROUTER_EMBEDDING_DIMENSION must be a positive integer."
            )

        return cls(
            openrouter_api_key=environ["OPENROUTER_API_KEY"],
            neo4j_password=environ["NEO4J_PASSWORD"],
            tavily_api_key=environ.get("TAVILY_API_KEY") or None,
            openrouter_model=environ.get("OPENROUTER_MODEL", DEFAULT_MODEL),
            openrouter_embedding_model=environ.get(
                "OPENROUTER_EMBEDDING_MODEL", DEFAULT_EMBEDDING_MODEL
            ),
            openrouter_base_url=environ.get("OPENROUTER_BASE_URL", OPENROUTER_BASE_URL),
            embedding_dimension=dimension,
            neo4j_uri=environ.get("NEO4J_URI", "bolt://localhost:7687"),
            neo4j_user=environ.get("NEO4J_USER", "neo4j"),
            neo4j_database=environ.get("NEO4J_DATABASE", DEFAULT_GROUP_ID),
            memory_group_id=environ.get("GRAPHITI_GROUP_ID", DEFAULT_GROUP_ID),
            langfuse_host=(
                environ.get("LANGFUSE_HOST") or DEFAULT_LANGFUSE_HOST
            ).rstrip("/"),
            langfuse_public_key=environ.get("LANGFUSE_PUBLIC_KEY") or None,
            langfuse_secret_key=environ.get("LANGFUSE_SECRET_KEY") or None,
        )
