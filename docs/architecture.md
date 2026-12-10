# daph architecture

daph is an Angular 22 single-page app. It is zoneless, every component is standalone and `OnPush`, and state is held
in signals.

## Context

```mermaid
flowchart LR
  user(["Person in a browser"]) --> daph["daph<br/>Angular SPA"]
  daph -- "OIDC code flow + PKCE" --> kc["Keycloak<br/>realm fbmcp"]
  daph -- "roles, users<br/>Bearer token" --> a["fbmcp-a"]
  daph -- "JSON + SSE<br/>Bearer token" --> c["fbmcp-c<br/>operator API /api/v1/"]
  daph -- "chat, model settings<br/>Bearer token" --> assist["fbmcp-assist"]
```

daph never talks to agents, the libraries or the database. Data goes through fbmcp-c; the user's roles and the realm's
users come from fbmcp-a. fbmcp-assist is optional: without `assistUrl` there is no AI mode.

## Screens

| Route                     | Screen                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| `/workspaces`             | The hub: one card per workspace.                                                                    |
| `/w/{workspace}`          | A workspace dashboard, shaped by its preset.                                                       |
| `/w/{workspace}/workbench`| The Workbench: ad-hoc queries and the matching records.                                            |
| `/dashboards[/{id}]`      | Custom dashboards and the AI chat.                                                                  |
| `/settings/...`           | Workflows, groups, agents, runs, sandbox, activity, audit trail, licenses, AI model, usage, theme.  |
| `/license`                | License state and upload.                                                                           |

Every data route needs a usable daph license; `/license` needs only sign-in.

## Services

The app shares these services, and pages never call each other:

- **Data**: reads the workspaces' aggregates and keeps a small cache, with a version signal that views watch.
- **Live**: one work stream for the app, and a stream per open run. Reconnects on errors.
- **License**: daph's license, fbmcp-c's license view and uploads.
- **Usage**: active time per page and section, and the actions behind it.
- **Assistant**: whether AI mode is on, and the chat client.

The generated client is the only way to fbmcp-c. The client for fbmcp-a is separate.

## Data rules

- **The URL is the state.** The data pages bind their query parameters to inputs. Every pick navigates to a new URL,
  and the page recomputes from it. Back returns to the previous scope, and any view is a shareable link.
- **Charts get aggregates, never rows.** Rows are read only for the records table, one page at a time, and for one
  opened row.
- **Live updates go through one service.** The app shell starts it once; pages read its signals.
- **All times are UTC**, like fbmcp-c's summary days and buckets.
- **Color is for data.** The interface is black and white; chart series take their colors from the theme tokens.
- **The token goes only to fbmcp-c's API and to fbmcp-assist.**

## Start-up

1. The browser loads the app, and the app loads `config.json` from its own origin.
2. The OIDC client checks the session; a signed-out user goes to Keycloak (code flow with PKCE).
3. The license check reads `daph.lic` and fbmcp-c's copy, verifies each token and keeps the usable one that runs
   longest. No usable license opens `/license`.
4. The data routes resolve the data clock, which is the time the pages count back from.
5. The shell starts the live stream and the usage tracker.

Any later 402 from fbmcp-c opens the license page.

## Reading data

A data page keeps its scope in the URL: workflow set, range, entity and filters. Its resources derive the chart data
from that scope, send aggregate requests through the cache, and redraw from signals. Repeats hit the cache; new data
invalidates it and bumps the version signal.

## Live updates

One work stream reports changed work items; a run detail opens its own run stream while the run is going. A dropped
stream reconnects with backoff and resumes from the last event id. The header shows the stream's state.

## Dashboards and AI mode

A dashboard loads its tiles, and each tile reads its data with the same aggregates as the workspaces. Tiles save with
a revision check, so a change only lands on the version the user opened.

In AI mode the assistant proposes tiles as specs, never numbers. daph reads each tile's data itself with the user's
token, so every number is real and scoped to what the user may read.
