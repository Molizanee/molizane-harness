"""Tests for the Deep Agent wrapper."""

from langchain_core.messages import AIMessage

from molizane_harness.agent import SYSTEM_PROMPT, MolAgent


def test_identity_is_mol_agent() -> None:
    assert "MOL AGENT" in SYSTEM_PROMPT
    assert "personal agent" in SYSTEM_PROMPT
    assert "web_search" in SYSTEM_PROMPT


def test_message_text_supports_plain_content() -> None:
    assert MolAgent._message_text(AIMessage(content="Hello")) == "Hello"


def test_message_text_supports_provider_content_blocks() -> None:
    message = AIMessage(
        content=[
            {"type": "text", "text": "First"},
            {"type": "text", "text": "Second"},
        ]
    )

    assert MolAgent._message_text(message) == "First\nSecond"
