"""Tests for the Deep Agents Code MCP boundary."""

from molizane_harness.mcp_server import server


async def test_mcp_exposes_web_search_and_memory_tools() -> None:
    tools = await server.list_tools()

    assert [tool.name for tool in tools] == [
        "web_search",
        "query_graphiti_memory",
        "create_new_graphiti_memory",
    ]
    assert all("ctx" not in tool.inputSchema["properties"] for tool in tools)
    assert tools[0].annotations is not None
    assert tools[0].annotations.readOnlyHint is True
    assert tools[0].annotations.openWorldHint is True
    assert tools[2].annotations is not None
    assert tools[2].annotations.readOnlyHint is False
