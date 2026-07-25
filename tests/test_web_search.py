"""Tests for Tavily-backed web search."""

from __future__ import annotations

import json
from typing import Any

import pytest

from molizane_harness.config import Settings
from molizane_harness.web_search import TavilyWebSearch


class FakeTavilyClient:
    """Capture Tavily requests without accessing the network."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, dict[str, object]]] = []
        self.closed = False

    async def search(self, query: str, **kwargs: object) -> dict[str, Any]:
        self.calls.append((query, kwargs))
        return {
            "query": query,
            "results": [
                {
                    "title": "Example",
                    "url": "https://example.com",
                    "content": "A relevant result.",
                    "score": 0.9,
                }
            ],
        }

    async def close(self) -> None:
        self.closed = True


def settings(*, tavily_api_key: str | None = None) -> Settings:
    return Settings(
        openrouter_api_key="router-key",
        neo4j_password="neo4j-password",
        tavily_api_key=tavily_api_key,
    )


async def test_search_returns_json_and_forwards_options() -> None:
    client = FakeTavilyClient()
    search = TavilyWebSearch(settings(), client=client)

    result = await search.search(
        "  current Python release  ",
        max_results=3,
        topic="news",
        search_depth="advanced",
    )

    assert json.loads(result)["results"][0]["url"] == "https://example.com"
    assert client.calls == [
        (
            "current Python release",
            {
                "max_results": 3,
                "topic": "news",
                "search_depth": "advanced",
                "include_answer": False,
                "include_raw_content": False,
            },
        )
    ]


@pytest.mark.parametrize("query", ["", "   "])
async def test_search_rejects_empty_queries(query: str) -> None:
    search = TavilyWebSearch(settings(), client=FakeTavilyClient())

    with pytest.raises(ValueError, match="cannot be empty"):
        await search.search(query)


@pytest.mark.parametrize("max_results", [0, 21])
async def test_search_rejects_invalid_result_limits(max_results: int) -> None:
    search = TavilyWebSearch(settings(), client=FakeTavilyClient())

    with pytest.raises(ValueError, match="between 1 and 20"):
        await search.search("query", max_results=max_results)


async def test_missing_api_key_is_reported_when_search_runs() -> None:
    search = TavilyWebSearch(settings())

    with pytest.raises(RuntimeError, match="TAVILY_API_KEY"):
        await search.search("query")


async def test_close_releases_client() -> None:
    client = FakeTavilyClient()
    search = TavilyWebSearch(settings(), client=client)

    await search.close()

    assert client.closed is True
