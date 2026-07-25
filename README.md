# MOL AGENT

MOL AGENT is Molizane's personal Deep Agent. It uses OpenRouter for chat and
embedding models, Neo4j-backed Graphiti for durable memory, and Tavily for web
search. The `mol-agent` command opens the full Deep Agents Code TUI as
**MOL AGENT**.

Deep Agents Code builds its own graph and does not accept an arbitrary compiled
SDK graph. MCP is its supported custom-tool boundary, so the TUI uses the
project's `GraphitiMemory` service through a local MCP adapter.

## Setup

Install the project and copy the environment template:

```bash
uv sync
cp .env.example .env
```

Set at least `OPENROUTER_API_KEY`, `NEO4J_PASSWORD`, and `TAVILY_API_KEY` in
`.env`. MOL AGENT can start without a Tavily key, but `web_search` reports a
configuration error until the key is set.

## Start the local infrastructure

```bash
docker compose up -d
```

This starts Neo4j for Graphiti memory and a self-hosted Langfuse v3 stack
(web, worker, Postgres, ClickHouse, Redis, MinIO). Every compose value has a
development default, so the stack comes up on a clean clone without editing
`.env`.

| Service | URL | Credentials |
| --- | --- | --- |
| Neo4j Browser | <http://localhost:7475> | `neo4j` / `NEO4J_PASSWORD` |
| Langfuse | <http://localhost:3000> | `LANGFUSE_INIT_USER_EMAIL` / `LANGFUSE_INIT_USER_PASSWORD` |
| MinIO console | <http://localhost:9091> | `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` |

Neo4j is published on `7475` and `bolt://localhost:7688`, offset from the
Neo4j defaults so this stack coexists with other local Neo4j instances. Set
`NEO4J_URI=bolt://localhost:7688` in `.env`, or override `NEO4J_HTTP_PORT` and
`NEO4J_BOLT_PORT` to move it. Community Edition provides only the `neo4j`
database, so `NEO4J_DATABASE` must stay `neo4j`; memories are namespaced by
`GRAPHITI_GROUP_ID`.

Langfuse provisions the `molizane-harness` project and the API key pair from
`LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` on first boot, so no keys need
to be copied out of the dashboard. Nothing is traced to it yet; the Langfuse
SDK is not wired into the agent.

Data lives in named volumes. `docker compose down` keeps it, `docker compose
down -v` deletes it.

Install Deep Agents Code as an isolated CLI application:

```bash
curl -LsSf https://langch.in/dcode | bash
```

The `deepagents` command is a separate deployment-management CLI. Interactive
chat is provided by `dcode`.

## Open the full MOL AGENT interface

Start the interactive terminal UI shown in the Deep Agents CLI announcement:

```bash
uv run mol-agent
```

This launches `dcode` with the display profile `MOL AGENT`, the configured
OpenRouter model, and the project's MCP tools. Arguments are forwarded,
so commands such as these also work:

```bash
uv run mol-agent --help
uv run mol-agent -r
uv run mol-agent -n "What do you remember about me?"
```

The repository-level `main.py` launches the same full TUI:

```bash
uv run python main.py
```

## Launch dcode directly

Run this from the project root:

```bash
dcode \
  --agent "MOL AGENT" \
  --model openrouter:nvidia/nemotron-3-ultra-550b-a55b:free \
  --trust-project-mcp
```

The named profile identifies the terminal and conversation as **MOL AGENT —
your personal agent**. The trust flag enables the checked-in local MCP command
for this run. You can instead omit the flag and approve the server
interactively.

Use `/mcp` inside `dcode` to confirm that `web_search`,
`query_graphiti_memory`, and `create_new_graphiti_memory` loaded from the
`molizane-memory` server. Graphiti and Tavily connect lazily when their tools
are first called, so unavailable external services do not prevent the CLI
itself from starting.

## Structure

```text
docker-compose.yml                   Neo4j and self-hosted Langfuse stack
main.py                              thin repository entrypoint
src/molizane_harness/config.py       validated environment settings
src/molizane_harness/memory.py       Graphiti lifecycle and operations
src/molizane_harness/web_search.py   Tavily web search lifecycle and operation
src/molizane_harness/agent.py        custom Deep Agent lifecycle
src/molizane_harness/deepagents_cli.py  full TUI launcher
src/molizane_harness/mcp_server.py   Deep Agents Code adapter
.deepagents/AGENTS.md                MOL AGENT identity for dcode
.deepagents/.mcp.json                local memory-server discovery
```

## Test

```bash
uv run pytest
```
