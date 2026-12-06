# The fbmcp system

fbmcp finds events in log files that sit inside archives on many machines, and shows them to people.
It is seven repositories. Three are native libraries, one is the agent that runs them, one is the server, one
is the portal (this repository, daph), and one gives AI assistants access (fbmcp-ai).

## The seven repositories

| Repository | What it is | Language |
|---|---|---|
| fbme | Fast bare metal extractor. Pulls the files you ask for out of ZIP, CAB and nested ZIP/CAB archives. Reports byte locations, hands bytes to a callback, or writes files to a folder. | C++20 library with a C API |
| fbmp | Fast bare metal parser. Reads log files of any format (lines, pattern, jsonl, syslog, logfmt, csv) into one record shape: a timestamp plus key-value attributes. Filters with combinable predicates. | C++20 library with a C API |
| fbmdr | Fast bare metal data reporter. Turns JSON/NDJSON into typed columns and writes them to CSV, JSON, XLSX, SQLite, DuckDB or any HTTP API. | C++17 library with a C API |
| fbmcp-w | The agent. A .NET 10 program that runs workflows: fbme extracts, fbmp parses and filters, fbmdr reports. It keeps a signed audit trail, and in `serve` mode takes work from fbmcp-c. | C# (.NET 10), calls the three libraries through their C# bindings (`bindings/csharp` in each library's repo), loaded by `fbmcp-w/src/Fbmcp.Native/` |
| fbmcp-c | The server. Hands out work to agents, stores workflow configs, run events, matched rows, summaries and a copy of every agent's audit trail. Serves the portal's API. | ASP.NET Core (.NET 10), PostgreSQL, Keycloak |
| daph | The portal. Charts of the matched rows, the runs, and the settings. | Angular 22 single-page app |
| fbmcp-ai | AI access. fbmcp-assist is the backend of daph's AI mode: a model answers questions through fbmcp-query and proposes dashboard tiles. Its MCP servers: fbmcp-query answers questions such as "errors per terminal last week" from fbmcp-c's data (read-only, keeps no data); fbmcp-admin configures the portal (workflows and rules, agents, licenses, AI mode) as the signed-in user; fbme-mcp, fbmp-mcp and fbmdr-mcp run fbme, fbmp and fbmdr on local archives, log files and JSON, so agents can write and test a workflow's `extract`, `parse` and `report` sections. | ASP.NET Core and .NET 10, C# MCP SDK |

## How they talk

```
                 C API (in-process)
  fbme ─┐
  fbmp ─┼──────────── fbmcp-w (agent, one per machine)
  fbmdr ┘                │
                         │ HTTPS, agent token
                         │  agent API: config sync, work long-poll, claim/lease,
                         │             run events, audit batches
                         │  ingest API: /ingest/segments, /ingest/rows, /ingest/summaries
                         ▼
                    fbmcp-c ──── PostgreSQL
                         ▲
                         │ HTTPS, Keycloak user token
                         │  operator API /api/v1/... (JSON)
                         │  live updates /api/v1/stream/... (Server-Sent Events)
               ┌─────────┴─────────┐
               │                   │ (exchanged user token, read-only)
         daph (browser)    fbmcp-query (fbmcp-ai) ◄── MCP ── AI assistants
               │                   ▲
               │ SSE, user token   │ MCP (exchanged token)
               └──────────► fbmcp-assist (fbmcp-ai) ──► model (local server or cloud)
                                   └──► fbmcp-c /api/v1/tiles/check (exchanged token)
```

- **Libraries to agent.** fbmcp-w loads `libfbme`, `libfbmp` and `libfbmdr` and calls their C APIs in the same process.
  There is no network between them.
- **Agent to server, control.** fbmcp-w only makes outbound calls. It syncs workflow configs (with `ETag`/`If-Match`),
  long-polls for work, claims it with a lease, posts run events (`run.started` … `run.result`), and ships its audit
  entries. The contract is `fbmcp-c/docs/api/agent-contract.yaml`.
- **Agent to server, data.** Matched rows go to fbmcp-c's ingest API. When a workflow's report reporter is an `http`
  reporter pointing at `…/ingest/rows`, fbmcp-w sends compressed segments to `/ingest/segments` instead
  (`fbmcp-w/src/Fbmcp.Pipeline/Segments/SegmentRoute.cs`). Summary rows (matches per terminal and day) go through
  fbmdr's `http` reporter to `/ingest/summaries`.
- **Server to portal.** daph talks only to fbmcp-c's operator API under `/api/v1/`. The contract is
  `fbmcp-c/docs/api/operator.openapi.json`; daph keeps a copy in `api/operator.openapi.json` and generates its client
  from it. Live updates are Server-Sent Events from `/api/v1/stream/work` and `/api/v1/stream/runs/{runId}`.
- **AI access.** fbmcp-query, the MCP server in fbmcp-ai, reads the same operator API under `/api/v1/` for AI assistants.
  It keeps no data, never talks to agents, and calls fbmcp-c as the signed-in user: Keycloak exchanges the user's token for one meant for fbmcp-c, so fbmcp-c still decides what each user may read. See [fbmcp-query](../../fbmcp-ai/mcp/fbmcp-query).
- **Configuring by AI.** fbmcp-admin, another MCP server in fbmcp-ai, changes what daph's Settings change (workflow
  configs and rules, agents and credentials, licenses) through the same operator API, and AI mode through
  fbmcp-assist. It signs in the same way, so fbmcp-c and fbmcp-assist check the user's roles. See
  [fbmcp-admin](../../fbmcp-ai/mcp/fbmcp-admin).
  fbme-mcp, fbmp-mcp and fbmdr-mcp, also in fbmcp-ai, are separate from the running system: an MCP client starts them
  on its own machine, and they call libfbme, libfbmp or libfbmdr in the same process on local files. Each is standalone:
  it builds from its own library's repo only, not from fbmcp-w. See
  [fbme-mcp](../../fbmcp-ai/mcp/fbme-mcp), [fbmp-mcp](../../fbmcp-ai/mcp/fbmp-mcp) and [fbmdr-mcp](../../fbmcp-ai/mcp/fbmdr-mcp).
- **AI mode.** daph's AI mode asks fbmcp-assist (fbmcp-ai) over Server-Sent Events. fbmcp-assist lets a model read data
  through fbmcp-query and propose tiles; fbmcp-c checks each tile and stores the dashboards. The model never supplies
  numbers: daph reads every tile's data from fbmcp-c itself. The model is an OpenAI-compatible server (llama.cpp,
  Ollama, vLLM) or the Claude API. It is off until a model is set up, and admins can switch it off. See
  [features/ai-mode.md](features/ai-mode.md) and
  [fbmcp-assist](../../fbmcp-ai/assist/fbmcp-assist).
- **Sign-in.** People sign in to Keycloak. daph sends the access token to fbmcp-c, and to fbmcp-assist in AI mode. Agents use their own tokens.

## Where daph fits

daph is the only graphical user interface. (AI assistants ask questions through fbmcp-ai's MCP server, which also reads
fbmcp-c.) daph never talks to agents, libraries or the database. Everything it shows or changes goes through fbmcp-c:

| daph screen | fbmcp-c endpoints it uses |
|---|---|
| Overview | `GET /summaries/totals`, `GET /rows/histogram`, `GET /rules/totals`, `GET /agents`, `GET /work`, `GET /dashboards` |
| Explore | `GET /summaries/totals`, `GET /rows/histogram`, `GET /rows`, `GET /rows/{id}`, `GET /workflows`, `GET /categories…`, `GET /rules`, `GET /rules/totals`, `GET /rules/histogram`, `GET /rules/durations` |
| Dashboards | `GET/POST /dashboards`, `GET/PUT/DELETE /dashboards/{id}`, `POST /tiles/check`, and the reads of Explore for the tiles' data (plus `GET /rows/attrs` for "Add tile") |
| Runs | `GET/POST /work`, `GET /work/{id}`, `POST /work/{id}/cancel`, `POST /work/{id}/retry`, `GET /runs/{id}/events`, `GET /stream/runs/{id}` |
| Settings | `GET /workflows…`, `PUT /workflows/{id}/config`, `GET /workflows/{id}/diff`, `GET /agents`, `POST /agents/{id}/enable` and `/disable` |
| Usage (admins) | `GET /usage` |
| Whole app | `GET /me`, `GET /stream/work`, `POST /usage` (the tracker) |

fbmcp-c can serve daph's built files itself: set `Portal:Path` to daph's `dist/daph/browser`
(`fbmcp-c/src/Fbmcp.Api/Program.cs:114`). Then the portal and the API share one origin. If daph is hosted elsewhere,
fbmcp-c's `Cors:Origins` must list the portal's origin.

See [architecture.md](architecture.md) for daph's inside, and [data-flow.md](data-flow.md) for one request end to end.
