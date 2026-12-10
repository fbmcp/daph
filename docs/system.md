# The fbmcp system

fbmcp ingests raw data (files, workbooks, archives) from many machines, finds the events and records in it, and shows them to people.
This page is the architecture of the whole system. Each repository's own `docs/architecture.md` describes its inside.

## The repositories

All repositories are siblings in one folder.

| Repository   | What it is                                                                                                                                                                                                                                                                       | Language                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| fbme         | Fast bare metal extractor. Pulls the files you ask for out of ZIP, CAB and nested ZIP/CAB archives. Reports byte locations, hands bytes to a callback, or writes files to a folder.                                                                                              | C++20 library with a C API and a C# binding     |
| fbmp         | Fast bare metal parser. Reads raw files of any format (lines, pattern, jsonl, syslog, logfmt, csv) into one record shape: a timestamp plus key-value attributes. Reads written dates in any common layout, with a day order and a time zone. Filters with combinable predicates. | C++20 library with a C API and a C# binding     |
| fbmdr        | Fast bare metal data reporter. Turns JSON/NDJSON into typed columns and writes them to CSV, JSON, XLSX, SQLite, DuckDB or any HTTP API.                                                                                                                                          | C++17 library with a C API and a C# binding     |
| fbmcp-w      | The agent. One program, `fbmcp`, that runs workflows: fbme extracts, fbmp parses and filters, fbmdr reports. Plain files and Excel workbooks (each sheet as CSV) skip fbme. It keeps a signed audit trail, and in `serve` mode takes work from fbmcp-c.                          | C# (.NET 10), NativeAOT                         |
| fbmcp-c      | The server. Hands out work to agents, stores workflow configs, run events, matched rows, summaries, dashboards and a copy of every agent's audit trail. Serves the portal's API and a workflow sandbox.                                                                          | ASP.NET Core (.NET 10), PostgreSQL 17 |
| fbmcp-a      | The Keycloak integration. Checks every token, exchanges a caller's token for another service, and reads the realm's users and roles. Every module asks it.                                                                                                                       | ASP.NET Core (.NET 10)                 |
| daph         | The portal (this repository). Charts of the matched rows, dashboards, the fleet, runs and settings.                                                                                                                                                                              | Angular 22 single-page app                      |
| fbmcp-ai     | AI access. fbmcp-assist is the backend of daph's AI mode. Six MCP servers: fbmcp-query (read the data), fbmcp-admin (configure the portal), and fbme-mcp, fbmp-mcp, fbmdr-mcp and fbmcp-w-mcp (run the libraries or a whole workflow on local files).                            | ASP.NET Core and .NET 10, C# MCP SDK            |
| fbmcp-l      | Licensing. The FBM1 license format, one Ed25519 key set per product, golden test vectors, and the `Fbmcp.LicenseTool` that issues licenses.                                                                                                                                      | .NET 10                                         |
| fbmcp-docker | The installation. One `docker-compose.yml` that builds or pulls every service, the Keycloak realm, the portal's nginx, licenses and branding.                                                                                                                                    | Docker Compose                                  |

fbmcp-skills (release and deploy steps for AI agents) and fbm-brand (logos) support the work but are not part of the
running system.

## The whole system

Every running part, what it talks to, over which protocol, and with which credential.

```mermaid
flowchart LR
  subgraph site["Machines with archives (one agent each)"]
    arch[("Raw data<br/>ZIP, CAB, nested;<br/>plain files, XLSX")]
    subgraph agent["fbmcp-w process"]
      w["fbmcp serve"]
      fbme["libfbme"]
      fbmp["libfbmp"]
      fbmdr["libfbmdr"]
      trail[("Audit trail<br/>hash-chained, signed")]
    end
    arch --> w
    w -- "C API, P/Invoke" --> fbme
    w -- "C API, P/Invoke" --> fbmp
    w -- "C API, C# binding" --> fbmdr
    w --> trail
  end

  subgraph server["Server side"]
    c["fbmcp-c<br/>agent API, ingest API,<br/>operator API /api/v1, SSE"]
    pg[("PostgreSQL 17<br/>configs, work, runs,<br/>row segments, summaries,<br/>dashboards, audit copies")]
    kc["Keycloak<br/>realm fbmcp"]
    a["fbmcp-a<br/>token checks, exchanges,<br/>users and roles"]
    sbx["Sandbox fbmcp-w<br/>(inside fbmcp-c's image)"]
    query["fbmcp-query<br/>MCP, read-only"]
    admin["fbmcp-admin<br/>MCP, configure"]
    assist["fbmcp-assist<br/>AI mode chat"]
  end

  subgraph people["People"]
    daph["daph in a browser"]
    mcpc["MCP clients<br/>(Claude, IDEs, ...)"]
  end

  llm["Model<br/>OpenAI-compatible server<br/>or Claude API"]

  w -- "agent API (HTTPS, agent token, outbound only):<br/>config sync, register, work long-poll,<br/>claim + lease, run events, audit batches" --> c
  w -- "/ingest/segments (binary, zstd)" --> c
  fbmdr -- "/ingest/summaries, /ingest/categories,<br/>/ingest/rules, /ingest/rows (JSON)" --> c
  c --> pg
  c -- "runs a config on a sample" --> sbx

  daph -- "OIDC + PKCE sign-in" --> kc
  daph -- "/v1/me, /v1/users<br/>(user token)" --> a
  daph -- "/api/v1 JSON + SSE<br/>(user token, aud fbmcp-c)" --> c
  daph -- "/v1/chat SSE, /v1/settings<br/>(user token, aud fbmcp-assist)" --> assist

  mcpc -- "MCP Streamable HTTP<br/>(token, aud fbmcp-mcp)" --> query
  mcpc -- "MCP Streamable HTTP<br/>(token, aud fbmcp-admin)" --> admin
  query -- "GET /api/v1 (exchanged token)" --> c
  admin -- "/api/v1 (exchanged token)" --> c
  admin -- "/v1/settings (exchanged token)" --> assist
  assist -- "MCP (exchanged token)" --> query
  assist -- "POST /api/v1/tiles/check<br/>(exchanged token)" --> c
  assist -- "chat + tool calls" --> llm
  query -. "RFC 8693 token exchange" .-> kc
  admin -. "token exchange" .-> kc
  assist -. "token exchange" .-> kc
  c -. "/internal/v1<br/>(shared secret)" .-> a
  a -. "JWT validation (JWKS),<br/>token exchange, users" .-> kc
  query -. "/internal/v1" .-> a
  admin -. "/internal/v1" .-> a
  assist -. "/internal/v1" .-> a
```

- **Libraries to agent.** fbmcp-w loads `libfbme`, `libfbmp` and `libfbmdr` and calls their C APIs in the same
  process. There is no network between them, and the libraries never call each other: fbmcp-w passes fbme's bytes to
  fbmp, and fbmp's records to fbmdr or to its own segment encoder.
- **Agent to server, control.** fbmcp-w only makes outbound calls. It syncs workflow configs (with `ETag`/`If-Match`),
  long-polls for work, claims it with a lease, posts run events (`run.started` … `run.result`), and ships its audit
  entries. The contract is fbmcp-w's `docs/api/openapi.yaml`; fbmcp-c keeps a copy in
  `docs/api/agent-contract.yaml` and a test checks the served API against it.
- **Agent to server, data.** When a workflow's reporter is an `http` reporter pointing at `…/ingest/rows`, fbmcp-w
  takes it out of fbmdr and sends compressed segments to `/ingest/segments` instead
  (`fbmcp-w/src/Fbmcp.Pipeline/Segments/SegmentRoute.cs`). Summary, category and rule rows go through fbmdr's `http`
  reporter as JSON.
- **Server to portal.** daph talks to fbmcp-c's operator API under `/api/v1/`. The contract is
  `fbmcp-c/docs/api/operator.openapi.json`; daph keeps a copy in `api/operator.openapi.json` and generates its client
  from it. Live updates are Server-Sent Events from `/api/v1/stream/work` and `/api/v1/stream/runs/{runId}`.
- **Reports.** fbmcp-c's `GET /api/v1/reports` builds a top-down report of a date range from summaries, categories
  and rule summaries. fbmcp-query's `build_report` tool hands it to MCP clients; daph does not use it.
- **AI access.** fbmcp-query, fbmcp-admin and fbmcp-assist keep no data of their own (fbmcp-assist keeps only the model
  settings an admin chose). They act as the signed-in user: fbmcp-a exchanges the user's token for one meant for
  fbmcp-c (or fbmcp-assist), so fbmcp-c and fbmcp-assist still check every role. They never talk to agents.
  fbmcp-admin also lets in only operators and admins, whose MCP client asked for the optional scope `fbmcp-admin`.
- **Config flows one way.** Workflow configs flow from fbmcp-c to agents only. An agent with remote sync on checks
  each pulled config against its own policy (allowed plugins, env vars, output folders, report hosts) before it runs,
  and attaches its own token to reporters that send to fbmcp-c.
- **Local MCP servers.** fbme-mcp, fbmp-mcp, fbmdr-mcp and fbmcp-w-mcp are not part of the running installation. An MCP
  client starts them over stdio on its own machine, and they run the libraries (or fbmcp-w's pipeline) on local files,
  to help write a workflow's `extract`, `parse` and `report` sections. They are not in the diagram.

## The pieces inside each repository

How the system diagram maps onto each repository's own parts. Details are in each repository's `docs/architecture.md`.

```mermaid
flowchart TB
  subgraph W["fbmcp-w"]
    wcli["Fbmcp.Cli"] --> wrem["Fbmcp.Remote<br/>serve loop, sync, events, audit shipping"]
    wrem --> wpipe["Fbmcp.Pipeline<br/>WorkflowRunner, Extraction, ReportSink, Segments"]
    wpipe --> wcfg["Fbmcp.Config"]
    wpipe --> waud["Fbmcp.Audit"]
    wcfg --> wnat["Fbmcp.Native<br/>P/Invoke to fbme, fbmp; fbmdr binding"]
  end
  subgraph C["fbmcp-c"]
    capi["Fbmcp.Api<br/>agent, ingest, operator endpoints, SSE, jobs"] --> ccore["Fbmcp.Api.Core<br/>configs, work, runs, ingest, segments,<br/>search, rules, dashboards, audit"]
    ccore --> cdata["Fbmcp.Api.Data<br/>EF Core + raw SQL"]
  end
  subgraph D["daph"]
    dpages["pages: workspaces, dashboards,<br/>runs, sandbox, settings"] --> dcore["core: DataService, LiveService"]
    dcore --> dgen["api/generated client"]
  end
  subgraph AI["fbmcp-ai"]
    aassist["assist/fbmcp-assist"]
    aquery["mcp/fbmcp-query"]
    aadmin["mcp/fbmcp-admin"]
    alocal["mcp/fbme-mcp, fbmp-mcp,<br/>fbmdr-mcp, fbmcp-w-mcp"]
  end
  subgraph L["fbmcp-l"]
    ltool["Fbmcp.LicenseTool"] --> lkeys["per-product keys, vectors"]
  end
  libs["fbme, fbmp, fbmdr<br/>C APIs + bindings/csharp"]

  wnat --> libs
  wrem -- "agent + ingest API" --> capi
  dgen -- "operator API" --> capi
  aquery --> capi
  aadmin --> capi
  aassist --> aquery
  alocal --> libs
  lkeys -. "public keys compiled in" .-> libs
  lkeys -. "public keys compiled in" .-> wcfg
  lkeys -. "public keys compiled in" .-> capi
  lkeys -. "public keys compiled in" .-> D
```

## How it runs

### An agent's work cycle

```mermaid
sequenceDiagram
  autonumber
  participant W as fbmcp-w (serve)
  participant C as fbmcp-c
  participant DB as PostgreSQL
  participant D as daph

  W->>C: register (agent token)
  loop config sync
    W->>C: GET workflow configs (If-None-Match)
    C-->>W: new revisions or 304
  end
  D->>C: POST /api/v1/work (an operator starts a run)
  C->>DB: work item: waiting
  C-->>D: SSE /stream/work: waiting
  W->>C: long-poll for work
  C-->>W: work item
  W->>C: claim (lease)
  C->>DB: claimed, lease expiry
  par while running
    W->>C: renew lease
    W->>C: run events (run.started, progress, ...)
    C-->>D: SSE /stream/runs/{id}
    W->>C: /ingest/segments, /ingest/summaries, ...
    C->>DB: rows (segments), summaries
  end
  W->>C: run.result
  C->>DB: run finished
  C-->>D: SSE /stream/work: finished
  W->>C: audit batches
  C->>DB: audit copy, chain checked
  Note over C: LeaseExpiryJob (every 10 s) gives a lost claim back to the queue
```

### One record on its way

```mermaid
flowchart LR
  a[("archive on disk")] --> e["fbme<br/>finds the wanted files,<br/>byte ranges or bytes"]
  e --> p["fbmp<br/>parses lines into records,<br/>filters"]
  p --> rs["ReportSink (fbmcp-w)"]
  rs --> seg["SegmentEncoder<br/>binary, zstd"]
  rs --> sum["Summary, Category,<br/>Rule aggregators"]
  rs --> nd["NDJSON → fbmdr<br/>(other reporters)"]
  seg -- "/ingest/segments" --> c["fbmcp-c"]
  sum --> r["fbmdr http reporter"] -- "/ingest/summaries,<br/>categories, rules" --> c
  nd --> files[("CSV, XLSX, SQLite,<br/>DuckDB, HTTP")]
  c --> pg[("PostgreSQL<br/>segments + summaries")]
  pg --> api["/api/v1 aggregates"]
  api --> daph["daph charts"]
  api --> q["fbmcp-query answers"]
```

A workflow's `dataset` section says what its rows are: `events`, `records` (no time axis) or `measurements`, with a role per field. fbmcp-w checks it, fbmcp-c returns it with the workflow and masks `personal` fields for users who are not admins, daph lists records instead of charting them, and fbmcp-query passes it to the model. With `mode: snapshot`, fbmcp-w ends each run with a commit or an abort to `/ingest/snapshots`, and a committed run replaces the workflow's earlier runs in fbmcp-c. See fbmcp-w and fbmcp-c `docs/features/datasets.md`.

fbmcp-w also adds up a dataset's `measure` fields per UTC day and per value of each `dimension` field (count, sum, min, max and a value sketch) and posts them to `/ingest/measures`, before a snapshot commit. fbmcp-c stores them in `run_measures` and serves them, every value paged, at `GET /api/v1/measures`. daph shows them in the Workbench and the dashboards, and fbmcp-query in `measure_stats`. See fbmcp-w and fbmcp-c `docs/features/measures.md`.

A workflow's config can hold views (`dataset.views`): tile specs, in the dashboards' format, of the charts its owners chose. fbmcp-c checks them when the config is stored. daph can save an assistant tile as a view, each change a new config revision; dashboards also keep their own tiles. See fbmcp-c `docs/features/configs.md` and daph `docs/features/ai-mode.md`.

### Sign-in and token exchange

```mermaid
sequenceDiagram
  autonumber
  participant U as Person
  participant D as daph
  participant M as MCP client
  participant K as Keycloak
  participant A as fbmcp-a
  participant C as fbmcp-c
  participant Q as fbmcp-query
  participant AS as fbmcp-assist

  U->>D: open the portal
  D->>K: code flow + PKCE (client fbmcp-portal)
  K-->>D: access token (aud fbmcp-c, fbmcp-assist), refresh token
  D->>A: /v1/me with the token
  A->>A: check JWT, roles viewer / operator / admin
  D->>C: /api/v1 with the token
  C->>A: /internal/v1/introspect
  D->>AS: /v1/chat with the token
  AS->>A: exchange (as fbmcp-a) for aud fbmcp-mcp, fbmcp-c
  AS->>Q: MCP with the exchanged token
  Q->>A: exchange for aud fbmcp-c
  Q->>C: GET /api/v1 as the same user
  U->>M: connect an assistant
  M->>K: sign in (public client fbmcp-mcp-client)
  M->>Q: MCP with token for fbmcp-mcp
  Note over C,AS: A token is never forwarded as is. Agents use their own tokens, issued by fbmcp-c.
```

### AI mode

```mermaid
sequenceDiagram
  autonumber
  participant D as daph
  participant AS as fbmcp-assist
  participant LM as Model
  participant Q as fbmcp-query
  participant C as fbmcp-c

  D->>AS: GET /v1/info
  AS-->>D: enabled, cloud or local
  D->>AS: POST /v1/chat (whole conversation)
  loop up to Llm:MaxToolRounds
    AS->>LM: messages + tools
    LM-->>AS: tool call
    AS->>Q: read tool (counts, rows, rules, ...)
    Q->>C: GET /api/v1/...
    C-->>Q: aggregates
    Q-->>AS: short answer
  end
  LM-->>AS: answer + propose_tile
  AS->>C: POST /api/v1/tiles/check
  C-->>AS: ok, or the wrong fields (back to the model)
  AS-->>D: SSE: text, tile specs
  D->>C: read each tile's data with the user's token
  D->>C: save kept tiles: PUT /api/v1/dashboards/{id}
```

### Licensing

```mermaid
flowchart LR
  subgraph L["fbmcp-l (offline, private keys never leave)"]
    keys["keygen: one Ed25519 key set per product"]
    issue["issue: FBM1.payload.signature"]
  end
  keys -- "export-pubkeys:<br/>pubkeys.generated.* per language" --> builds["each product's build"]
  issue --> lic[("fbme.lic, fbmp.lic, fbmdr.lic,<br/>fbmcp-w.lic, fbmcp-c.lic, daph.lic")]
  lic --> libs["fbme, fbmp, fbmdr: each checks<br/>its own license (passed in by the caller)"]
  lic --> w["fbmcp-w: checks its own,<br/>hands each library its license"]
  w --> libs
  lic --> c["fbmcp-c: checks its own,<br/>keeps daph's copy, answers 402 when unusable"]
  lic --> d["daph: checks daph.lic in the browser"]
  w -- "reports its licenses" --> c
  c -- "license view, daph's copy" --> d
```

Every product checks its own license offline, in the order fbmcp-l specifies (missing, format, key, signature,
revoked, dates, major version). Nothing calls home.

### Trying a workflow in the sandbox

daph's Sandbox (and fbmcp-admin's `test_workflow_config`) sends a config and a sample file to fbmcp-c. fbmcp-c runs it
through the fbmcp-w that ships inside its image, with the agent's and the libraries' licenses, and returns what
matched. Nothing is stored.

## Deployment

fbmcp-docker runs the server side as two deployments: the auth deployment (Keycloak, its PostgreSQL and fbmcp-a) and
one or more application deployments (daph, fbmcp-c, the MCP servers and the agent). They can be on different hosts;
the applications reach fbmcp-a only through its public URL, and the app stack's Caddy forwards the auth host names to
it. Agents run on the machines with the archives; one more agent can run beside fbmcp-c, with a token an admin created
in the portal. Only the application stack's Caddy reverse proxy (profile `proxy`) is reachable from the network: it
serves every public URL over HTTPS (`DAPH_URL`, `KEYCLOAK_URL`, …) and keeps Keycloak's admin console off the network.
The auth deployment publishes only Keycloak's and fbmcp-a's ports, firewalled to the app hosts. The databases are not
published.

```mermaid
flowchart TB
  subgraph authhost["Auth host (fbmcp-docker/docker-compose.auth.yml)"]
    kc["keycloak 26.4 :8080<br/>production mode, realm import + keycloak-sync"]
    a["fbmcp-a :5120<br/>token checks, users, roles"]
    kpg["keycloak-postgres (not published)<br/>volume kcdata"]
  end
  subgraph host["App host (fbmcp-docker/docker-compose.yml)"]
    px["proxy (caddy) :80 :443<br/>HTTPS, security headers, size limits"]
    d["daph (unprivileged nginx) :4200<br/>config.json, CSP, daph.lic, brand/"]
    c["fbmcp-c :5080<br/>/licenses, sandbox fbmcp-w"]
    q["fbmcp-query :5090"]
    adm["fbmcp-admin :5110"]
    as["fbmcp-assist :5100<br/>volume assist_data"]
    w["fbmcp-w (bundled agent)<br/>shares fbmcp-c's network<br/>volumes agent_data, input"]
    pg["postgres:17 (not published)<br/>volume pgdata, network data"]
  end
  llm["Model server<br/>(host.docker.internal or cloud;<br/>LLM_ALLOWED_HOSTS)"]
  c -- "depends on, healthy" --> pg
  kc -- "depends on, healthy" --> kpg
  d --> c
  q --> c
  adm --> c
  as --> q
  w --> c
  as --> llm
  px -.-> d & c & q & adm & as
  px -- "KEYCLOAK_UPSTREAM,<br/>FBMCP_AUTH_UPSTREAM" --> kc & a
  c & q & adm & as -- "FBMCP_AUTH_URL" --> a
```

Every container drops all Linux capabilities, the application images run as non-root users, and fbmcp-c uses a
database role that is not a superuser. The two deployments share no Docker network; the app proxy reaches the auth
host over the network, and the auth host allows only the app hosts in. A one-shot `preflight` refuses default secrets and non-https
URLs. Details are in fbmcp-docker's `docs/architecture.md`.

| Keycloak client    | Used by      | Kind                                                         |
| ------------------ | ------------ | ------------------------------------------------------------ |
| `fbmcp-portal`     | daph         | Public, code flow + PKCE                                     |
| `fbmcp-c`          | fbmcp-c      | The audience of the portal's tokens                          |
| `fbmcp-a`          | fbmcp-a      | Confidential, service account; the roles (`viewer`, `operator`, `admin`) |
| `fbmcp-mcp`        | fbmcp-query  | Confidential, token exchange                                 |
| `fbmcp-admin`      | fbmcp-admin  | Confidential, token exchange                                 |
| `fbmcp-assist`     | fbmcp-assist | Confidential, token exchange                                 |
| `fbmcp-mcp-client` | MCP clients  | Public, sign-in for assistants; optional scope `fbmcp-admin` |

fbmcp-c can also serve daph's built files itself: set `Portal:Path` to daph's `dist/daph/browser`. Then the portal and
the API share one origin. If daph is hosted elsewhere, fbmcp-c's `Cors:Origins` must list the portal's origin.

## Where daph fits

daph is the only graphical user interface. It never talks to agents, libraries or the database. Everything it shows or
changes goes through fbmcp-c, except the AI mode chat and the AI model settings, which go to fbmcp-assist.

| daph screen    | What it calls                                                                                                                                                                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspaces     | `GET /workflows`, `GET /summaries/totals`, `GET /rows/histogram`, `GET /rows`, `GET /rows/{id}`, `GET /categories…`, `GET /rules`, `GET /rules/totals`, `GET /rules/histogram`, `GET /rules/durations`, `GET /overview`, `GET /agents`, `GET /work`, `GET /measures`, `POST /measures/join` |
| Workbench      | `POST /query`, `GET /rows`, `GET /rows/{id}`, `GET /workflows`, `GET /rows/attrs`                                                                                                                                                                                                           |
| Dashboards     | `GET/POST /dashboards`, `GET/PUT/DELETE /dashboards/{id}`, dashboard shares, `POST /tiles/check`, and the workspaces' reads for the tiles' data (plus `GET /rows/attrs` for "Add tile"); fbmcp-assist `/v1/info` and `/v1/chat` in AI mode                                                  |
| Runs           | `GET/POST /work`, `GET /work/{id}`, `POST /work/{id}/cancel`, `POST /work/{id}/retry`, `GET /runs/{id}/events`, `GET /stream/runs/{id}`                                                                                                                                                     |
| Sandbox        | `GET /sandbox`, the sandbox run                                                                                                                                                                                                                                                             |
| Settings       | `GET /workflows…`, `PUT /workflows/{id}/config`, `PUT /workflows/{id}/thresholds`, `GET /workflows/{id}/diff`, `GET /agents`, agent credentials, `POST /agents/{id}/enable` and `/disable`, licenses, activity, audit chains; fbmcp-assist `/v1/settings` for the AI model                  |
| Usage (admins) | `GET /usage`                                                                                                                                                                                                                                                                                |
| Whole app      | `GET /v1/me` (fbmcp-a), `GET /stream/work`, `POST /usage` (the tracker)                                                                                                                                                                                                                                  |

See [architecture.md](architecture.md) for daph's inside, and [data-flow.md](data-flow.md) for one request end to end.
