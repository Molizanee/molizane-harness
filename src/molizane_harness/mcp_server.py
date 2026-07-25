"""MCP adapter for MOL AGENT's web search and Graphiti memory tools."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass

from mcp.server.fastmcp import Context, FastMCP
from mcp.server.session import ServerSession
from mcp.types import ToolAnnotations

from molizane_harness.config import Settings
from molizane_harness.memory import GraphitiMemory
from molizane_harness.web_search import SearchDepth, SearchTopic, TavilyWebSearch


@dataclass(slots=True)
class McpContext:
    """Resources shared by MCP tool calls."""

    memory: GraphitiMemory
    web_search: TavilyWebSearch


@asynccontextmanager
async def lifespan(server: FastMCP) -> AsyncIterator[McpContext]:
    """Create lazy external services and close them with the MCP process."""
    del server
    settings = Settings.from_env()
    memory = GraphitiMemory(settings)
    web_search_service = TavilyWebSearch(settings)
    try:
        yield McpContext(
            memory=memory,
            web_search=web_search_service,
        )
    finally:
        try:
            await web_search_service.close()
        finally:
            await memory.close()


server = FastMCP("MOL AGENT Tools", lifespan=lifespan)


@server.tool(
    annotations=ToolAnnotations(
        title="Search the web with Tavily",
        readOnlyHint=True,
        destructiveHint=False,
        idempotentHint=True,
        openWorldHint=True,
    )
)
async def web_search(
    query: str,
    ctx: Context[ServerSession, McpContext],
    max_results: int = 5,
    topic: SearchTopic = "general",
    search_depth: SearchDepth = "basic",
) -> str:
    """Search the public web for current or externally verified information."""
    return await ctx.request_context.lifespan_context.web_search.search(
        query=query,
        max_results=max_results,
        topic=topic,
        search_depth=search_depth,
    )


@server.tool(
    annotations=ToolAnnotations(
        title="Search Graphiti memory",
        readOnlyHint=True,
        destructiveHint=False,
        idempotentHint=True,
        openWorldHint=False,
    )
)
async def query_graphiti_memory(
    query: str,
    ctx: Context[ServerSession, McpContext],
    group_id: str | None = None,
    max_results: int = 10,
) -> str:
    """Search for relevant facts the user previously shared."""
    return await ctx.request_context.lifespan_context.memory.search(
        query=query,
        group_id=group_id,
        max_results=max_results,
    )


@server.tool(
    annotations=ToolAnnotations(
        title="Store a Graphiti memory",
        readOnlyHint=False,
        destructiveHint=False,
        idempotentHint=False,
        openWorldHint=False,
    )
)
async def create_new_graphiti_memory(
    memory: str,
    ctx: Context[ServerSession, McpContext],
    name: str = "Conversation memory",
    group_id: str | None = None,
    source_description: str = "User conversation",
) -> str:
    """Store durable user facts, excluding secrets and credentials."""
    return await ctx.request_context.lifespan_context.memory.store(
        memory=memory,
        name=name,
        group_id=group_id,
        source_description=source_description,
    )


def main() -> None:
    """Run the MCP server over stdio."""
    server.run(transport="stdio")
