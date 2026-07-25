"""Tests for the Graphiti memory service."""

from types import SimpleNamespace
from typing import Any

from molizane_harness.config import Settings
from molizane_harness.memory import GraphitiMemory


class FakeGraphiti:
    """Small in-memory substitute for Graphiti's external client."""

    def __init__(self) -> None:
        self.search_kwargs: dict[str, Any] | None = None
        self.episode_kwargs: dict[str, Any] | None = None
        self.closed = False

    async def search(self, **kwargs: Any) -> list[SimpleNamespace]:
        self.search_kwargs = kwargs
        return [
            SimpleNamespace(fact="Mol prefers concise answers", name=None),
            SimpleNamespace(fact=None, name="Personal preference"),
            SimpleNamespace(fact=None, name=None),
        ]

    async def add_episode(self, **kwargs: Any) -> SimpleNamespace:
        self.episode_kwargs = kwargs
        return SimpleNamespace(
            episode=SimpleNamespace(uuid="episode-1"),
            nodes=["mol"],
            edges=["prefers concise answers"],
        )

    async def close(self) -> None:
        self.closed = True


def create_memory() -> tuple[GraphitiMemory, FakeGraphiti]:
    settings = Settings.from_env(
        {
            "OPENROUTER_API_KEY": "router-key",
            "NEO4J_PASSWORD": "neo4j-password",
        }
    )
    memory = GraphitiMemory(settings)
    client = FakeGraphiti()
    memory._client = client  # type: ignore[assignment]
    memory._initialized = True
    return memory, client


async def test_search_formats_facts_and_clamps_limit() -> None:
    memory, client = create_memory()

    result = await memory.search("preferences", max_results=100)

    assert result == "- Mol prefers concise answers\n- Personal preference"
    assert client.search_kwargs == {
        "query": "preferences",
        "group_ids": ["molizane-harness"],
        "num_results": 25,
    }


async def test_search_accepts_an_all_groups_request() -> None:
    memory, client = create_memory()

    await memory.search("preferences", group_id="", max_results=0)

    assert client.search_kwargs is not None
    assert client.search_kwargs["group_ids"] is None
    assert client.search_kwargs["num_results"] == 1


async def test_store_uses_the_default_group() -> None:
    memory, client = create_memory()

    result = await memory.store("Mol prefers concise answers.")

    assert result == (
        "Stored memory as episode episode-1. Created or updated 1 entities and 1 facts."
    )
    assert client.episode_kwargs is not None
    assert client.episode_kwargs["episode_body"] == "Mol prefers concise answers."
    assert client.episode_kwargs["group_id"] == "molizane-harness"


async def test_store_rejects_empty_memory_without_calling_graphiti() -> None:
    memory, client = create_memory()

    result = await memory.store("   ")

    assert result == "Memory was not stored because it was empty."
    assert client.episode_kwargs is None


async def test_close_releases_the_client() -> None:
    memory, client = create_memory()

    await memory.close()

    assert client.closed is True
    assert memory._client is None
