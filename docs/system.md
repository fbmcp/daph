# The fbmcp system

fbmcp finds events in log files that sit inside archives on many machines, and shows them to people.
It is six repositories. Three are native libraries, one is the agent that runs them, one is the server, and one
is the portal (this repository, daph).

## The six repositories

| Repository | What it is | Language |
|---|---|---|
| fbme | Fast bare metal extractor. Pulls the files you ask for out of ZIP, CAB and nested ZIP/CAB archives. Reports byte locations, hands bytes to a callback, or writes files to a folder. | C++20 library with a C API |
| fbmp | Fast bare metal parser. Reads log files of any format (lines, pattern, jsonl, syslog, logfmt, csv) into one record shape: a timestamp plus key-value attributes. Filters with combinable predicates. | C++20 library with a C API |
| fbmdr | Fast bare metal data reporter. Turns JSON/NDJSON into typed columns and writes them to CSV, JSON, XLSX, SQLite, DuckDB or any HTTP API. | C++17 library with a C API |
| fbmcp-w | The agent. A .NET 10 program that runs workflows: fbme extracts, fbmp parses and filters, fbmdr reports. It keeps a signed audit trail, and in `serve` mode takes work from fbmcp-c. | C# (.NET 10), calls the three libraries through P/Invoke (`fbmcp-w/src/Fbmcp.Native/`) |
| fbmcp-c | The server. Hands out work to agents, stores workflow configs, run events, matched rows, summaries and a copy of every agent's audit trail. Serves the portal's API. | ASP.NET Core (.NET 10), PostgreSQL, Keycloak |
| daph | The portal. Charts of the matched rows, the runs, and the settings. | Angular 22 single-page app |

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
                         │
                       daph (browser)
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
- **Sign-in.** People sign in to Keycloak. daph sends the access token to fbmcp-c only. Agents use their own tokens.

## Where daph fits

daph is the only user interface. It never talks to agents, libraries or the database. Everything it shows or changes
goes through fbmcp-c:

| daph screen | fbmcp-c endpoints it uses |
|---|---|
| Graphs | `GET /summaries/totals`, `GET /rows/histogram`, `GET /rows/series`, `GET /rows`, `GET /rows/{id}`, `GET /workflows` |
| Runs | `GET/POST /work`, `GET /work/{id}`, `POST /work/{id}/cancel`, `POST /work/{id}/retry`, `GET /runs/{id}/events`, `GET /stream/runs/{id}` |
| Settings | `GET /workflows…`, `PUT /workflows/{id}/config`, `GET /workflows/{id}/diff`, `GET /agents`, `POST /agents/{id}/enable` and `/disable` |
| Whole app | `GET /me`, `GET /stream/work` |

fbmcp-c can serve daph's built files itself: set `Portal:Path` to daph's `dist/daph/browser`
(`fbmcp-c/src/Fbmcp.Api/Program.cs:114`). Then the portal and the API share one origin. If daph is hosted elsewhere,
fbmcp-c's `Cors:Origins` must list the portal's origin.

See [architecture.md](architecture.md) for daph's inside, and [data-flow.md](data-flow.md) for one request end to end.
