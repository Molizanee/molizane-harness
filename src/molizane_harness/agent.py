"""Deep Agents SDK orchestration."""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import uuid4

from deepagents import create_deep_agent
from langchain_core.messages import BaseMessage
from langchain_core.tools import BaseTool, StructuredTool
from langfuse.langchain import CallbackHandler
from langgraph.checkpoint.memory import InMemorySaver

from molizane_harness.config import Settings
from molizane_harness.memory import GraphitiMemory
from molizane_harness.observability import create_langfuse_handler, flush_langfuse
from molizane_harness.web_search import TavilyWebSearch

AGENT_USER_ID = "molizane"

SYSTEM_PROMPT = f"""\
Current date: {date.isoformat}

You are MOL AGENT, Molizane's personal agent.

Use `query_graphiti_memory` when previously shared user information may be
relevant. Use `create_new_graphiti_memory` to retain durable facts that are
likely to help in a future conversation. Never store API keys, passwords,
private credentials, or other secrets.

When the user explict asks for record some memory use the graphiti tools, don't edit the Agents.md file

Use `web_search` for current events, changing information, or facts that need
external verification. Base answers on the returned sources and include their
URLs when citing them.
"""


class MolAgent:
    """Manage one Deep Agent graph and its Graphiti memory lifecycle."""

    def __init__(
        self,
        settings: Settings,
        *,
        memory: GraphitiMemory | None = None,
        web_search: TavilyWebSearch | None = None,
        observability: CallbackHandler | None = None,
    ) -> None:
        """Create the agent service.

        Args:
            settings: Validated runtime settings.
            memory: Optional memory service, primarily for composition or tests.
            web_search: Optional search service, primarily for composition or tests.
            observability: Optional Langfuse callback handler. Defaults to a
                handler built from the environment, or `None` when Langfuse is
                unavailable.
        """
        self._settings = settings
        self._memory = memory or GraphitiMemory(settings)
        self._web_search = web_search or TavilyWebSearch(settings)
        self._observability = observability or create_langfuse_handler(settings)
        self._graph: Any | None = None

    async def __aenter__(self) -> MolAgent:
        """Start the service for an async context."""
        await self.start()
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: object | None,
    ) -> None:
        """Close the service when leaving an async context."""
        await self.close()

    async def start(self) -> None:
        """Compile the Deep Agent graph.

        Graphiti connects lazily on the first memory tool call, allowing the
        agent to start even when its external memory database is unavailable.
        """
        if self._graph is not None:
            return

        self._graph = create_deep_agent(
            name="mol-agent",
            model=f"openrouter:{self._settings.openrouter_model}",
            system_prompt=SYSTEM_PROMPT,
            tools=self._tools(),
            checkpointer=InMemorySaver(),
        )

    async def close(self) -> None:
        """Release external service connections and flush buffered traces."""
        self._graph = None
        try:
            if self._observability is not None:
                flush_langfuse()
        finally:
            try:
                await self._web_search.close()
            finally:
                await self._memory.close()

    async def ask(self, prompt: str, *, thread_id: str | None = None) -> str:
        """Send one message while retaining prior turns for the same thread.

        Args:
            prompt: User message.
            thread_id: Conversation identifier. A new identifier is generated
                when omitted.

        Returns:
            The assistant's final text response.

        Raises:
            ValueError: If the prompt is empty.
        """
        prompt = prompt.strip()
        if not prompt:
            raise ValueError("Prompt cannot be empty.")
        if self._graph is None:
            await self.start()

        thread = thread_id or uuid4().hex
        response = await self._graph.ainvoke(
            {"messages": [{"role": "user", "content": prompt}]},
            config={
                "configurable": {"thread_id": thread},
                "recursion_limit": 1_000,
                "callbacks": [self._observability] if self._observability else [],
                "metadata": {
                    "langfuse_session_id": thread,
                    "langfuse_user_id": AGENT_USER_ID,
                    "langfuse_tags": ["mol-agent", self._settings.openrouter_model],
                },
            },
        )
        return self._message_text(response["messages"][-1])

    def _tools(self) -> list[BaseTool]:
        return [
            StructuredTool.from_function(
                coroutine=self._web_search.search,
                name="web_search",
                description=(
                    "Search the public web with Tavily. Returns source titles, "
                    "URLs, and relevant snippets as JSON."
                ),
            ),
            StructuredTool.from_function(
                coroutine=self._memory.search,
                name="query_graphiti_memory",
                description=(
                    "Search Graphiti for relevant facts the user previously "
                    "shared. Use an empty group_id only to search every group."
                ),
            ),
            StructuredTool.from_function(
                coroutine=self._memory.store,
                name="create_new_graphiti_memory",
                description=(
                    "Extract and store durable user facts for future "
                    "conversations. Never store secrets or credentials."
                ),
            ),
        ]

    @staticmethod
    def _message_text(message: BaseMessage) -> str:
        content = message.content
        if isinstance(content, str):
            return content
        if isinstance(content, list):
            parts: list[str] = []
            for item in content:
                if isinstance(item, str):
                    parts.append(item)
                elif isinstance(item, dict) and isinstance(item.get("text"), str):
                    parts.append(item["text"])
            return "\n".join(parts)
        return str(content)
