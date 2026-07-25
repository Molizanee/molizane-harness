"""Tavily-backed web search."""

from __future__ import annotations

import json
from typing import Any, Literal, Protocol

from tavily import AsyncTavilyClient

from molizane_harness.config import Settings

SearchTopic = Literal["general", "news", "finance"]
SearchDepth = Literal["basic", "advanced"]


class TavilyClient(Protocol):
    """Subset of the Tavily async client used by the application."""

    async def search(self, query: str, **kwargs: object) -> dict[str, Any]:
        """Search Tavily."""
        ...

    async def close(self) -> None:
        """Release the client's network resources."""
        ...


class TavilyWebSearch:
    """Run bounded web searches through Tavily."""

    def __init__(
        self,
        settings: Settings,
        *,
        client: TavilyClient | None = None,
    ) -> None:
        """Create a lazy Tavily search service.

        Args:
            settings: Runtime settings containing the optional Tavily API key.
            client: Optional client override, primarily for tests.
        """
        self._api_key = settings.tavily_api_key
        self._client = client

    async def search(
        self,
        query: str,
        max_results: int = 5,
        topic: SearchTopic = "general",
        search_depth: SearchDepth = "basic",
    ) -> str:
        """Search the public web and return LLM-ready results as JSON.

        Args:
            query: Natural-language search query.
            max_results: Number of results to return, from 1 through 20.
            topic: Search category.
            search_depth: Tavily's speed/relevance tradeoff.

        Returns:
            JSON containing source titles, URLs, and relevant snippets.

        Raises:
            ValueError: If the query or result limit is invalid.
            RuntimeError: If Tavily is not configured.
        """
        query = query.strip()
        if not query:
            raise ValueError("Search query cannot be empty.")
        if not 1 <= max_results <= 20:
            raise ValueError("max_results must be between 1 and 20.")

        response = await self._get_client().search(
            query=query,
            max_results=max_results,
            topic=topic,
            search_depth=search_depth,
            include_answer=False,
            include_raw_content=False,
        )
        return json.dumps(response, ensure_ascii=False)

    async def close(self) -> None:
        """Release Tavily's HTTP connection pool if it was created."""
        if self._client is not None:
            await self._client.close()
            self._client = None

    def _get_client(self) -> TavilyClient:
        if self._client is None:
            if not self._api_key:
                raise RuntimeError(
                    "TAVILY_API_KEY must be set to use web search."
                )
            self._client = AsyncTavilyClient(api_key=self._api_key)
        return self._client
