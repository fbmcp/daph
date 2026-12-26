# The fbmcp system

fbmcp ingests raw data (files, workbooks, archives, web APIs, databases) from many machines, finds the events and
records in it, and shows them to people.

## The repositories

All repositories are siblings in one folder.

| Repository   | What it is                                                                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fbme         | Fast bare metal extractor. Pulls the wanted files out of ZIP, CAB and nested ZIP/CAB archives.                                                                                                                                  |
| fbmp         | Fast bare metal parser. Reads raw files of any format into one record shape: a timestamp plus key-value attributes.                                                                                                             |
| fbma         | Fast bare metal API reader. Reads JSON from web APIs page by page into the same record shape.                                                                                                                                   |
| fbmq         | Fast bare metal query reader. Reads PostgreSQL, MySQL, MariaDB, SQL Server, SQLite and DuckDB into the same record shape.                                                                                                       |
| fbmcp-plugs  | Programs that each fetch one website's data as CSV files: Dubai Land Department, ADREC, estate agencies. fbmcp-w starts them.                                                                                                   |
| fbmdr        | Fast bare metal data reporter. Turns JSON/NDJSON into typed columns and writes them to CSV, JSON, XLSX, SQLite, DuckDB or an HTTP API.                                                                                          |
| fbmcp-w      | The agent. Runs workflows: fbme and fbmp read files, fbma APIs, fbmq databases; fbmdr reports. Signed audit trail; work from fbmcp-c.                                                                                           |
| fbmcp-c      | The server. Hands out work, stores configs, run events, matched rows, summaries, dashboards, reports and audit copies. Serves the operator API.                                                                                 |
| fbmcp-a      | The Keycloak integration. Checks tokens, exchanges them, and reads the realm's users and roles.                                                                                                                                 |
| daph         | The portal (this repository). Charts, dashboards, reports, the fleet, runs and settings.                                                                                                                                        |
| fbmcp-crud   | CRUD APIs per vertical (.NET 10, EF Core). Real estate: each user's houses, bookings, tenancies, prices, maintenance and money. Hotels and schools are skeletons.                                                               |
| fbmcp-ml     | Optional statistics and machine learning engine (Python). fbmcp-c asks it to compare the adverts of agencies; only fbmcp-c calls it.                                                                                            |
| fbmcp-ai     | AI access per domain: fbmcp-assist (AI mode), the fbmcp-query, fbmcp-admin and local MCP servers, and one plugin per domain (`domains/`). Its `platform/fbmcp-onboarding` plugin holds the skills for bringing in a new client. |
| fbmcp-l      | Licensing. The FBM1 license format, one Ed25519 key set per product, and the license tool.                                                                                                                                      |
| fbmcp-docker | The installation. Docker Compose for every service, Keycloak, the portal's nginx, licenses and branding.                                                                                                                        |

## Where daph fits

daph is the only graphical user interface. It never talks to agents, libraries or the database.

- **fbmcp-c**: the operator API under `/api/v1/`, over JSON and Server-Sent Events, with the signed-in user's token.
- **fbmcp-a**: the user's roles and the realm's users.
- **fbmcp-assist**: the AI mode chat, report drafting, the AI model settings and the assistant's usage. It reads each
  vertical's notes from fbmcp-c; daph edits them there. fbmcp-c calls it too, for the AI summary of an automatic report,
  with a secret of its own.
- **fbmcp-c** also compares a house with its market: daph sends where it is and what it is, never whose it is.
- **fbmcp-crud**: the real-estate API for the user's own houses, with the same token (it carries the `fbmcp-crud` audience). It also
  syncs houses with Airbnb and Booking.com through Channex. daph never calls Channex; it only shows, in a frame, the page
  where an owner links an account, whose one-time address fbmcp-crud gives.
- **Keycloak**: sign-in, through the public client `fbmcp-portal`.

| Screen     | What it does                                                                                                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Own houses | Home, Houses, Calendar, Money and Tasks, in a portal with the houses API. The workspaces are then the cities of its separate Market part.                                    |
| Workspaces | The hub of domain dashboards, with charts, rules, records and Look closer.                                                                                                   |
| Dashboards | Personal and shared dashboards of tiles.                                                                                                                                     |
| Reports    | Written reports of headings, text, charts and figures, drafted by hand or by the assistant, exported as PDF or DOCX. fbmcp-c makes daily, weekly and monthly ones by itself. |
| Settings   | Workflows, groups, agents, runs, sandbox, activity, audit trail, licenses, AI model, AI prompts, usage and appearance.                                                       |
| License    | daph's license state and the upload form.                                                                                                                                    |

## How work flows

fbmcp-c hands work to agents. An operator starts a run from daph; the run becomes a work item that an agent claims with
a lease. The agent reports progress, sends matched rows as compressed segments, and finishes with a result. daph
follows the run live through a Server-Sent Events stream.

A workflow reads one of four things: files and archives, a web API, a database, or a website through a plug.

```mermaid
flowchart LR
  f[("Files, archives")] --> me["fbme, fbmp"]
  api["Web APIs"] --> ma["fbma"]
  db[("Databases")] --> mq["fbmq"]
  web["Websites"] --> pl["fbmcp-plugs"] -- "CSV files" --> me
  subgraph w["fbmcp-w (agent)"]
    me --> s["filter, summaries, rules"]
    ma --> s
    mq --> s
  end
  s -- "segments, fbmdr" --> c["fbmcp-c"]
  c -- "cursor, read lease" --> w
  c --> d["daph"]
```

- Only the agent and its plugs connect to APIs, databases and websites, and only to the hosts its own config lists. Passwords stay in the
  agent's environment; a workflow holds just their names.
- fbmcp-c keeps how far each source was read (the cursor), so the next run reads only newer records. A read lease lets
  one run read a source at a time.
- Sources are read on a schedule or when an operator starts a run.
- **Exports read again.** A workflow with `dataset.dedupe` stores each row once in fbmcp-c, however often an export
  repeats it. With `dataset.key`, a newer version of the same thing (a booking, a student) replaces the old one, and
  the old one is kept, so numbers can be read as they stood at an earlier date (pace, `GET /api/v1/measures/asof`).
  fbmcp-c counts the totals from the rows it keeps. The setup wizard sets both under "Rows read again".
- **Exports as they are.** fbmp reads CSV, Excel and XML exports in UTF-8, UTF-16 or a Windows or ISO code page.

Thresholds decide what "needs a look". Operators set them for everyone in Settings › Detection, and fbmcp-c stores
them (reports and the usual-day length use them on the server too). A workflow can override them, and fbmcp-c stores that with the workflow. A
dashboard tile can override them again; fbmcp-c checks the names, and fbmcp-assist may set them on a tile it proposes.
daph applies them in the browser.

Workflow configs flow from fbmcp-c to agents only. Config edits in daph are new revisions, saved with a revision check.

## Domains

fbmcp serves five domains: monitoring, hotels, real-estate, schools and financial. A workflow's domain is its
dashboard preset. fbmcp-c works it out the same way as daph, and returns it as `preset` on every workflow.

```mermaid
flowchart LR
  c["fbmcp-c<br/>workflow.preset"]
  q["fbmcp-query<br/>/mcp (all) · /mcp/{domain}"]
  as["fbmcp-assist<br/>one vertical per domain"]
  h["fbmcp-houses-mcp<br/>(real-estate)"]
  cr["fbmcp-crud"]
  p["Claude Code plugins<br/>fbmcp-ai/domains/{domain}"]
  d["daph<br/>domain dashboards"]
  d -- "AI mode on a domain's dashboard" --> as
  as -- "MCP, that domain only" --> q
  q -- "GET /api/v1/workflows?preset=" --> c
  p -- MCP --> q
  p -- "MCP (real-estate)" --> h
  as -- "MCP, questions about own houses" --> h
  h --> cr
```

- **One endpoint per domain.** fbmcp-query's `/mcp/{domain}` has the same tools as `/mcp`, over that domain's
  workflows only. It narrows what the user sees; fbmcp-c still checks every call.
- **One pack per domain.** `fbmcp-ai/domains/<id>/` holds what the chat is told about the domain, its skills, its own
  MCP servers and its Claude Code plugin. fbmcp-assist compiles the texts in.
- **Own houses apart.** A question on the houses' pages reads only fbmcp-houses-mcp, with rules of its own. A question on
  the market's pages reads only fbmcp-query.
- **Same ids everywhere.** The domain id is daph's preset, fbmcp-c's `preset`, fbmcp-query's path and fbmcp-assist's
  vertical.

## Sign-in and tokens

The browser signs in to Keycloak with the authorization code flow and PKCE. fbmcp-a checks the token and resolves the
user's roles: viewer, operator or admin.

daph sends the token only to the operator API, fbmcp-a, fbmcp-assist and fbmcp-crud. A token is never put in a URL or forwarded as
is. Agents use their own tokens, issued by fbmcp-c.

## Licensing

Every product checks its own FBM1 license offline: missing, format, key, signature, revoked, dates, major version.
Nothing calls home.

daph checks `daph.lic` in the browser and also reads fbmcp-c's copy. fbmcp-c answers 402 while its own license or
daph's is unusable. Settings shows the licenses of the whole installation.

## Deployment

fbmcp-docker runs the server side as two deployments:

- the **auth deployment**: Keycloak, its PostgreSQL and fbmcp-a;
- the **application deployment**: daph, fbmcp-c, the MCP servers, an agent and PostgreSQL.

A Caddy reverse proxy is the only part reachable from the network and serves every public URL over HTTPS. The auth
deployment publishes only Keycloak's and fbmcp-a's ports, firewalled to the application hosts. Containers drop
capabilities, run as non-root users, and the databases are not published.

fbmcp-c can also serve daph's built files itself. Then the portal and the API share one origin.
