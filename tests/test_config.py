"""Tests for environment-backed settings."""

import pytest

from molizane_harness.config import (
    DEFAULT_EMBEDDING_MODEL,
    DEFAULT_GROUP_ID,
    DEFAULT_MODEL,
    Settings,
)


def test_settings_from_env_uses_defaults() -> None:
    settings = Settings.from_env(
        {
            "OPENROUTER_API_KEY": "router-key",
            "NEO4J_PASSWORD": "neo4j-password",
        }
    )

    assert settings.openrouter_model == DEFAULT_MODEL
    assert settings.openrouter_embedding_model == DEFAULT_EMBEDDING_MODEL
    assert settings.memory_group_id == DEFAULT_GROUP_ID
    assert settings.embedding_dimension == 1536
    assert settings.tavily_api_key is None


def test_settings_from_env_applies_overrides() -> None:
    settings = Settings.from_env(
        {
            "OPENROUTER_API_KEY": "router-key",
            "NEO4J_PASSWORD": "neo4j-password",
            "OPENROUTER_MODEL": "vendor/chat-model",
            "OPENROUTER_EMBEDDING_MODEL": "vendor/embed-model",
            "OPENROUTER_EMBEDDING_DIMENSION": "768",
            "TAVILY_API_KEY": "tavily-key",
            "NEO4J_DATABASE": "neo4j",
            "GRAPHITI_GROUP_ID": "personal",
        }
    )

    assert settings.openrouter_model == "vendor/chat-model"
    assert settings.openrouter_embedding_model == "vendor/embed-model"
    assert settings.embedding_dimension == 768
    assert settings.tavily_api_key == "tavily-key"
    assert settings.neo4j_database == "neo4j"
    assert settings.memory_group_id == "personal"


def test_settings_reports_all_missing_required_values() -> None:
    with pytest.raises(RuntimeError, match="OPENROUTER_API_KEY, NEO4J_PASSWORD"):
        Settings.from_env({})


@pytest.mark.parametrize("dimension", ["zero", "0", "-1"])
def test_settings_rejects_invalid_embedding_dimension(dimension: str) -> None:
    with pytest.raises(ValueError, match="positive integer"):
        Settings.from_env(
            {
                "OPENROUTER_API_KEY": "router-key",
                "NEO4J_PASSWORD": "neo4j-password",
                "OPENROUTER_EMBEDDING_DIMENSION": dimension,
            }
        )
