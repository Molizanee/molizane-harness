"""Graphiti-backed long-term memory."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime

from graphiti_core import Graphiti
from graphiti_core.driver.neo4j_driver import Neo4jDriver
from graphiti_core.embedder import OpenAIEmbedder, OpenAIEmbedderConfig
from graphiti_core.llm_client import LLMConfig, OpenAIClient
from openai import AsyncOpenAI

from molizane_harness.config import Settings


class GraphitiMemory:
    """Own the Graphiti client and expose memory-focused operations."""

    def __init__(self, settings: Settings) -> None:
        """Create an uninitialized memory service.

        Args:
            settings: Validated application settings.
        """
        self._settings = settings
        self._client: Graphiti | None = None
        self._initialized = False
        self._start_lock = asyncio.Lock()

    @property
    def default_group_id(self) -> str:
        """Return the default namespace for memories."""
        return self._settings.memory_group_id

    async def start(self) -> None:
        """Connect to Graphiti and ensure its schema exists."""
        if self._initialized:
            return
        async with self._start_lock:
            if self._initialized:
                return
            created = self._client is None
            client = self._client or self._create_client()
            self._client = client
            try:
                await client.build_indices_and_constraints()
            except BaseException:
                if created:
                    await client.close()
                    self._client = None
                raise
            self._initialized = True

    async def close(self) -> None:
        """Close the Graphiti driver if it was created."""
        if self._client is not None:
            await self._client.close()
        self._client = None
        self._initialized = False

    async def search(
        self,
        query: str,
        group_id: str | None = None,
        max_results: int = 10,
    ) -> str:
        """Search for facts relevant to a user query.

        Args:
            query: Natural-language memory query.
            group_id: Memory namespace. Defaults to the configured namespace.
                Pass an empty string to search all groups.
            max_results: Maximum number of facts, clamped to 1 through 25.

        Returns:
            A readable bullet list or a no-results message.
        """
        client = await self._ready_client()
        selected_group = self.default_group_id if group_id is None else group_id
        group_ids = [selected_group] if selected_group else None
        results = await client.search(
            query=query,
            group_ids=group_ids,
            num_results=max(1, min(max_results, 25)),
        )

        facts = [fact for result in results if (fact := result.fact or result.name)]
        if not facts:
            return "No relevant memories were found."
        return "\n".join(f"- {fact}" for fact in facts)

    async def store(
        self,
        memory: str,
        name: str = "Conversation memory",
        group_id: str | None = None,
        source_description: str = "User conversation",
    ) -> str:
        """Extract durable facts from text and store them in Graphiti.

        Args:
            memory: Text containing facts worth retaining.
            name: Human-readable episode name.
            group_id: Memory namespace. Defaults to the configured namespace.
            source_description: Description of the episode's origin.

        Returns:
            A summary of the stored episode.
        """
        memory = memory.strip()
        if not memory:
            return "Memory was not stored because it was empty."

        client = await self._ready_client()
        selected_group = self.default_group_id if group_id is None else group_id
        result = await client.add_episode(
            name=name,
            episode_body=memory,
            source_description=source_description,
            reference_time=datetime.now(UTC),
            group_id=selected_group or None,
        )
        return (
            f"Stored memory as episode {result.episode.uuid}. "
            f"Created or updated {len(result.nodes)} entities and "
            f"{len(result.edges)} facts."
        )

    async def _ready_client(self) -> Graphiti:
        if not self._initialized:
            await self.start()
        if self._client is None:
            raise RuntimeError("Graphiti failed to initialize.")
        return self._client

    def _create_client(self) -> Graphiti:
        settings = self._settings
        openrouter = AsyncOpenAI(
            api_key=settings.openrouter_api_key,
            base_url=settings.openrouter_base_url,
        )
        llm = OpenAIClient(
            config=LLMConfig(
                api_key=settings.openrouter_api_key,
                base_url=settings.openrouter_base_url,
                model=settings.openrouter_model,
            ),
            client=openrouter,
        )
        embedder = OpenAIEmbedder(
            config=OpenAIEmbedderConfig(
                embedding_dim=settings.embedding_dimension,
                api_key=settings.openrouter_api_key,
                base_url=settings.openrouter_base_url,
                embedding_model=settings.openrouter_embedding_model,
            ),
            client=openrouter,
        )
        driver = Neo4jDriver(
            uri=settings.neo4j_uri,
            user=settings.neo4j_user,
            password=settings.neo4j_password,
            database=settings.neo4j_database,
        )
        return Graphiti(graph_driver=driver, llm_client=llm, embedder=embedder)
