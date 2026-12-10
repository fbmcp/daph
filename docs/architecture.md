# daph architecture

daph is an Angular 22 single-page app. It is zoneless, every component is standalone and `OnPush`, and state is
held in signals. Its screens are Workspaces (domain dashboards and the Workbench), Dashboards and Settings (with Runs,
Sandbox and Usage under Settings). It talks to fbmcp-c's operator API, and to fbmcp-assist when AI mode is set up.
For the whole system see [system.md](system.md).

## Context

What daph talks to, how, and with which credentials.

```mermaid
flowchart LR
  user(["Person in a browser"])
  subgraph browser["Browser"]
    daph["daph (this repo)<br/>Angular SPA"]
  end
  host["Web server<br/>nginx or fbmcp-c Portal:Path<br/>serves index.html, config.json, daph.lic, brand/"]
  kc["Keycloak<br/>realm fbmcp, client fbmcp-portal"]
  a["fbmcp-a<br/>/v1/me, /v1/users"]
  c["fbmcp-c<br/>operator API /api/v1/"]
  assist["fbmcp-assist<br/>/v1/info, /v1/chat, /v1/settings"]

  user --> daph
  host -- "static files (GET)" --> daph
  daph -- "OIDC code flow + PKCE,<br/>silent refresh" --> kc
  daph -- "GET /v1/me, /v1/users<br/>Bearer user token" --> a
  daph -- "HTTPS JSON + Bearer user token<br/>(only to apiUrl/api/)" --> c
  c -- "Server-Sent Events<br/>/api/v1/stream/work, /stream/runs/{id}" --> daph
  daph -- "POST /v1/chat (SSE answer)<br/>Bearer user token" --> assist
```

- daph never talks to agents, the libraries or the database. Data goes through fbmcp-c; the signed-in user's roles
  and the realm's users come from fbmcp-a.
- fbmcp-assist is optional. Without `assistUrl` in `config.json` the chat and Settings > AI model do not exist.

## Modules

```
src/main.ts               reads config.json, then starts the app
src/app/
  app.config.ts           providers: router, HttpClient (fetch), license and OIDC interceptors, API base URL
  app.routes.ts           lazy routes: / (redirects to /workspaces), /workspaces, /w/:workspace[/workbench],
                          /dashboards[/:id], /settings/... (workflows, groups, agents, activity, audit, licenses,
                          ai-model, runs, sandbox, usage, appearance), /license
  app.ts                  the shell: top bar, license banner, theme button, account menu; starts LiveService
  core/                   services shared by every screen
  charts/                 uPlot charts, SVG pie and histogram shapes, and their pure helpers
  workspaces/             the hub, the workspace shell, the preset dashboards and the shared drill controls
  overview/               the attention signals and the numbers behind them
  drill/                  pure breakdown model: lens options and the scan budget
  graphs/                 the Workbench analyzer, records table, drawer, rules, measures and Compare
  dashboards/             dashboards, tiles, sharing, folders, pinning from the Workbench
  ai/                     the AI mode chat and the fbmcp-assist client
  runs/                   work items and their live runs
  sandbox/                try a workflow config on a sample file, through fbmcp-c's sandbox
  settings/               workflows, groups, agents, activity, audit trail, licenses, AI model, appearance
  usage/                  the admin Usage page: time per user, page and action
  license/                the portal's license check, the license page, guard and banner
  filters/                the condition model and the cohort for the subject join
  ui/                     small shared components and directives (workflow picker, sparkline, brand logo)
  api/generated/          the client generated from api/operator.openapi.json (never edited by hand)
  auth-api/               AuthApi: fbmcp-a's client, generated from api/auth.openapi.json, and its wrapper
```

## Components and how they depend on each other

Arrows point from the user of a part to the part it uses. Pages never call each other; they share services and the URL.

```mermaid
flowchart TB
  subgraph boot["Start-up"]
    main["main.ts<br/>fetch config.json"] --> appcfg["app.config.ts<br/>providers + interceptors"]
    appcfg --> routes["app.routes.ts<br/>guards: signedIn, licensed, adminOnly<br/>resolver: dataClockReady"]
  end

  subgraph pages["Pages (lazy)"]
    workspaces["workspaces/<br/>hub, shell, presets, Workbench"]
    dash["dashboards/"]
    runs["settings/runs"]
    sandbox["settings/sandbox"]
    settings["settings/"]
    usagep["settings/usage"]
    licp["license/ pages"]
  end

  shell["app.ts shell"]
  ai["ai/<br/>ChatSession, AssistService"]

  subgraph core["core/"]
    data["DataService<br/>LRU cache + version signal"]
    live["LiveService<br/>work + run streams"]
    sse["sse.ts<br/>fetch SSE reader"]
    clock["DataClock"]
    groups["WorkflowGroupStore"]
    tracker["UsageTracker"]
    theme["theme, brand, kiosk"]
    totals["totals.ts"]
  end

  charts["charts/<br/>uPlot + SVG shapes"]
  ui["ui/<br/>workflow picker, sparkline"]
  lic["license/<br/>LicenseService, verifier, ed25519"]
  gen["api/generated<br/>Api.invoke(fn)"]
  authgen["auth-api/generated<br/>AuthApi.invoke(fn)"]
  oidc["angular-auth-oidc-client<br/>authInterceptor"]
  licint["licenseInterceptor<br/>402 → /license"]

  routes --> pages
  shell --> live
  shell --> lic
  shell --> tracker

  workspaces --> data
  workspaces --> clock
  workspaces --> groups
  workspaces -- "pin.ts, spec.ts" --> dash
  workspaces --> live
  dash --> data
  dash --> clock
  dash --> ai
  runs --> live

  pages --> charts
  pages --> ui
  runs --> gen
  sandbox --> gen
  settings --> gen
  usagep --> gen
  data --> gen
  ai -- "fetch + sse.ts" --> sse

  gen --> licint
  licint --> oidc
  oidc --> net(["fbmcp-c /api/v1/"])
```

### core/

| File                                            | Responsibility                                                                                                                                                                                           |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config.ts`                                     | Loads `config.json` at startup (`apiUrl`, `assistUrl`, `auth`, `brand`). One build serves every deployment.                                                                                              |
| `auth.ts`                                       | The `signedIn` and `adminOnly` route guards: send the user to Keycloak when not signed in.                                                                                                               |
| `data.ts`                                       | `DataService`: reads for the workspaces (summaries, rows, categories, rules), with an LRU cache of aggregates and a `version` signal that views watch.                                                   |
| `totals.ts`                                     | Summary totals of several workflows, asked one workflow at a time and added up per group.                                                                                                                |
| `live.ts`                                       | `LiveService`: the one work stream for the app, plus per-run event streams. Reconnects with backoff.                                                                                                     |
| `sse.ts`                                        | A `text/event-stream` parser and a `fetch`-based reader that can send the `Authorization` header.                                                                                                        |
| `theme.ts`                                      | Light, dark or system theme, saved in `localStorage`; `token()` reads CSS variables for canvas drawing.                                                                                                  |
| `brand.ts`, `brand-title.ts`                    | Customer branding from `config.json` (name, logos, accent, font), and route titles that end in the brand name. See [features/branding.md](features/branding.md).                                         |
| `kiosk.ts`                                      | TV mode (`?kiosk=1`).                                                                                                                                                                                    |
| `usage.ts`, `usage-model.ts`                    | `UsageTracker`: measures active time per page and section and what the user does, and reports it to fbmcp-c. The model is pure and tested. See [features/usage.md](features/usage.md).                   |
| `data-clock.ts`                                 | `DataClock`: the time the data pages count back from. The real time while data comes in; the end of the newest ingested data when that is over an hour old. The data routes resolve it before they open. |
| `dataset.ts`                                    | Reads a workflow's `dataset` section: shape, mode, field roles, source label and views.                                                                                                                  |
| `workflow-views.ts`                             | `WorkflowViews`: saves a workflow's views (`dataset.views`) as a new config revision with `If-Match`, reading again and retrying once on 412. The pure edits (add, rename, move, remove) are tested.     |
| `workflow-groups.ts`, `workflow-group-store.ts` | `WorkflowGroupStore`: the user's named workflow groups, read once and saved whole to fbmcp-c with `If-Match`. The pure helpers (matching, ticking, checks) are tested. The workflow picker shows them.   |

### charts/

| File                           | Responsibility                                                                                                                                 |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `time-chart.ts`                | Counts over time as bars. Stacked on a linear scale, side by side on a log scale. Emits `bucketClick` and `rangeSelect`.                       |
| `duration-chart.ts`            | Rule durations over time: a min–max band and lines for p99, p95, p50 and the average. Same `bucketClick` and `rangeSelect` as `time-chart.ts`. |
| `shapes.ts`, `shape-charts.ts` | Pie and donut slices and histogram bands as SVG; pure geometry in `shapes.ts`, the components in `shape-charts.ts`.                            |
| `usual.ts`                     | The usual bucket: the middle half of the buckets and their median, for the "usual" band.                                                       |
| `bars.ts`                      | Pure bar geometry: stacked segments with a minimum visible height, grouped bar slots.                                                          |
| `palette.ts`                   | Series colors from CSS tokens `--s1` … `--s8` (the Bootstrap palette) and `--s-other`.                                                         |
| `format.ts`                    | Axis numbers (`1.5k`) and UTC range labels.                                                                                                    |

### workspaces/

The Workspaces hub and the preset dashboards. See [features/workspaces.md](features/workspaces.md).

| File                                    | Responsibility                                                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `workspace-hub.ts`                      | `/workspaces`: one card per workspace, with the presets and the setup link.                                           |
| `workspace-shell.ts`                    | `/w/{slug}` and `/w/{slug}/workbench`: the header, the preset pill, Dashboard/Workbench tabs and the upload dialog.   |
| `workspace-workbench.ts`                | The Workbench: the workflow selector, `QueryWorkbench`, the matching records and the drawer.                          |
| `shared/workspace-resolver.ts`          | Resolves workflows into workspaces and presets; the preset labels and defaults. Pure and tested.                      |
| `shared/drill-context.ts`               | The dashboard scope in the URL: range, workflows, entity, facet filters, focus and search; history and reset. Tested. |
| `shared/drill-breadcrumb-bar.ts`        | The breadcrumb, back/forward and reset controls.                                                                      |
| `shared/kpi-ribbon.ts`                  | The clickable KPI chips.                                                                                              |
| `shared/facet-panel.ts`                 | The value and rule facets; a click adds a filter chip.                                                                |
| `shared/group-filter.ts`                | The saved workflow groups.                                                                                            |
| `shared/schema-introspect.ts`           | Reads a dataset's fields for the presets.                                                                             |
| `shared/selection-history.ts`           | Back and forward through drill states.                                                                                |
| `monitoring/`                           | The Monitoring dashboard: verdict, KPI ribbon, timeline, fleet, facets, flows and records.                            |
| `schools/`                              | The Subjects dashboard: performance, incidents, factor impact, watchlist, directory and Compare.                      |
| `hotels/`, `financial/`, `real-estate/` | The other presets.                                                                                                    |

### overview/

The attention signals and the numbers behind them. See [features/attention.md](features/attention.md).

| File                  | Responsibility                                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `attention.ts`        | Pure: the signals (events, terminals, flows, runs, agents), their thresholds and wording. Tested.                 |
| `overview-numbers.ts` | `OverviewNumbers`: reads the last 24 hours and the usual day per workflow, for the attention tile and dashboards. |

### drill/

Pure code behind the dashboard breakdowns (tested in `drill.spec.ts`): `lens.ts` names the breakdown kinds (source,
category, rule, outcome, dimension), and `scan-budget.ts` chooses the cheapest endpoint for a scope and refuses a raw
scan over a wide one.

### graphs/

The Workbench analyzer and the pieces the dashboards share. See [features/workspaces.md](features/workspaces.md).

| File                  | Responsibility                                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `query-workbench.ts`  | The analyzer: metric, aggregation, one or two dimensions, filters, chart/table switch, Pin and insights.                                                     |
| `query-model.ts`      | Pure: the query request, URL filters, grid and time-chart shaping, insights and the scan budget. Tested.                                                     |
| `view.ts`             | Pure view logic: range resolution, chart data from summaries and histograms, row summaries and paging.                                                       |
| `heatmap.ts`          | Pure heatmap cells: each bucket against its usual or the same time the day before.                                                                           |
| `workflow-heatmap.ts` | One thin row per workflow, one cell per bucket; a click opens that workflow or time.                                                                         |
| `rules.ts`            | Pure rule logic: cards, outcome and duration chart data, rule row summaries and timelines.                                                                   |
| `rows-table.ts`       | The rows of the current view, page by page, as the view's filters say; a rule's instances when a rule is picked.                                             |
| `row-drawer.ts`       | One row in full, with links to filter by its terminal or chart one of its numbers; a rule row's step timeline; the related lines of all workflows around it. |
| `correlate.ts`        | Pure and tested: the related lines around a row.                                                                                                             |
| `measures.ts`         | Pure: the dimensions and measures a dataset offers, value labels and distribution bars.                                                                      |
| `compare-panel.ts`    | The Compare panel of the Subjects dashboard: one question across linked workflows, joined by subject in fbmcp-c.                                             |
| `compare.ts`          | Pure: the columns a workflow offers, bands, groups and Pearson's r of the joined rows. Tested.                                                               |
| `save-view.ts`        | The "Save to workflow" button: keeps a chart as a view of its workflow.                                                                                      |

### dashboards/

Dashboards. See [features/dashboards.md](features/dashboards.md).

| File                                               | Responsibility                                                                                                               |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `dashboard-page.ts`                                | The `/dashboards` page: the tile grid, the Add tile and New dashboard dialogs, and the chat when an assistant is configured. |
| `dashboard-store.ts`                               | `DashboardStore`: the user's dashboards and the shared ones in fbmcp-c, saved with `If-Match`. Sharing and copies.           |
| `folders.ts`                                       | Pure: dashboard folder names and the grouping of the dashboard list by folder.                                               |
| `tile.ts`                                          | One tile, drawn from its spec's data. Used on the dashboard, in previews, in answers and in the Workbench's pinned views.    |
| `tile-measures.ts`                                 | Pure: the `measures` and `measureSpread` tiles' value, ranking, labels and UTC days. Tested.                                 |
| `tile-form.ts`                                     | The "Add tile" form, with a live preview.                                                                                    |
| `status-tile.ts`                                   | The status tiles: what needs attention, the newest runs, the agents, a note.                                                 |
| `pin.ts`                                           | The Workbench's Pin button.                                                                                                  |
| `template-chooser.ts`                              | "New dashboard": the templates to start from.                                                                                |
| `share-dialog.ts`                                  | "Share…": named people with view or edit access, and "everyone can view". Owner only.                                        |
| `filter-bar.ts`                                    | The dashboard's filter bar: one time, workflow and terminal for the tiles.                                                   |
| `spec.ts`                                          | Pure and tested: the pin options, the templates, the form to a spec.                                                         |
| `tile-loader.ts`, `tile-data.ts`, `tile-charts.ts` | Read a tile spec's data from fbmcp-c and shape it. `tile-data.ts` and `tile-charts.ts` are pure and tested.                  |

### ai/

The assistant. See [features/ai-mode.md](features/ai-mode.md).

| File             | Responsibility                                                              |
| ---------------- | --------------------------------------------------------------------------- |
| `ai-chat.ts`     | The chat column and `ChatSession`, the conversation.                        |
| `assist.ts`      | The fbmcp-assist client (`/v1/info`, the `/v1/chat` event stream).          |
| `chat-memory.ts` | The history sent with a question, and the follow-up lines. Pure and tested. |

### filters/

The condition model and the subject join. See [features/filters.md](features/filters.md).

| File               | Responsibility                                                                                             |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `global-filter.ts` | The pure model: the fields of the workflows in view, matching values and ranges, the join request. Tested. |
| `cohort.ts`        | `Cohort.narrow()`: puts the time and the conditions into a subject join (`from`, `to`, `where`).           |

### fleet/

| File             | Responsibility                                                  |
| ---------------- | --------------------------------------------------------------- |
| `fleet-model.ts` | The `FleetState` type used by the monitoring fleet cards.       |
| `fleet-spark.ts` | A terminal's recent days as small bars, the last 24 hours last. |

### runs/

| File            | Responsibility                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------------- |
| `runs-page.ts`  | The work list (live) and the New run form.                                                          |
| `run-detail.ts` | One work item: its events (past, then live), progress, Cancel and Run again.                        |
| `run-stats.ts`  | A run's statistics, read from the free-form JSON the agent reports. Tested.                         |
| `status.ts`     | How a work item's state reads to people (`Waiting`, `Running`, `Partly succeeded` …) and durations. |

### sandbox/

Operators try a workflow config on a pasted sample or an uploaded file. Nothing is stored. See [features/sandbox.md](features/sandbox.md).

| File                 | Responsibility                                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `sandbox-page.ts`    | The page: the config editor, the sample, the result rows. Warns before a navigation would lose edits.                |
| `sandbox-service.ts` | Whether the sandbox is on and the user may use it (`GET /sandbox`), the hand-off from Settings, runs (`runSandbox`). |
| `sandbox-model.ts`   | Pure and tested: the engine's result read into rows, columns and times.                                              |

### settings/

See [features/settings.md](features/settings.md).

| File                                 | Responsibility                                                                                                                               |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings-page.ts`                   | The Settings frame and its links; shows Sandbox, Audit, Usage and AI model only to the roles that may use them.                              |
| `workflows.ts`                       | The list of workflows.                                                                                                                       |
| `workflow-editor.ts`                 | The workflow editor: saved as a new revision with `If-Match`; revisions and their diff.                                                      |
| `config-editor.ts`                   | A config as a Form tab and a CodeMirror JSON tab over one text. Used by the workflow editor and the sandbox.                                 |
| `config-form.ts`, `config-schema.ts` | The Form tab: fields drawn from `workflow.schema.json` (fbmcp-w's schema, copied by `npm run schema`), and the pure schema and path helpers. |
| `workflow-thresholds.ts`             | One workflow's attention thresholds (`PUT /workflows/{id}/thresholds`).                                                                      |
| `agents.ts`, `agent-detail.ts`       | Agents with their status; enable and disable; one agent's page with its credentials (create, revoke) and licenses.                           |
| `activity.ts`                        | Who changed what in the portal, newest first.                                                                                                |
| `audit.ts`, `admin-model.ts`         | Each agent's signed audit chain, read and checked; broken chains first (admins).                                                             |
| `licenses.ts`                        | daph's, fbmcp-c's and every agent's licenses; admins upload fbmcp-c's and daph's.                                                            |
| `ai-model.ts`                        | The model AI mode uses and whether AI mode is on, kept by fbmcp-assist (`/v1/settings`, `/v1/settings/models`, `/v1/settings/test`).         |
| `appearance.ts`                      | The theme.                                                                                                                                   |

### usage/

| File                         | Responsibility                                                             |
| ---------------------------- | -------------------------------------------------------------------------- |
| `usage-page.ts`              | The admin Usage page (`GET /usage`).                                       |
| `usage-days.ts`, `labels.ts` | Pure: every UTC day of the range, and readable names of pages and actions. |

### license/

See [features/licensing.md](features/licensing.md).

| File                                                                     | Responsibility                                                                                    |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `ed25519.ts`                                                             | Verify-only Ed25519 with its own SHA-512 (works without `crypto.subtle`, so over plain HTTP too). |
| `verifier.ts`                                                            | FBM1 checks in fbmcp-l's order and states. Pure; tested with fbmcp-l's golden vectors.            |
| `pubkeys.generated.ts`                                                   | daph's public keys, generated from fbmcp-l.                                                       |
| `license.service.ts`                                                     | `LicenseService`: daph's license (`daph.lic` or fbmcp-c's copy), fbmcp-c's license view, uploads. |
| `license-guard.ts`                                                       | The `licensed` route guard and the interceptor that turns fbmcp-c's 402 into the license page.    |
| `license-page.ts`, `license-upload.ts`, `license-banner.ts`, `status.ts` | The `/license` page, the upload form, the expiry banner, state labels.                            |

### ui/

| File                           | Responsibility                                                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `workflow-picker.ts`           | The workflow picker: all, some, or a saved workflow group. Tested.                            |
| `tip.ts`                       | `appTip`: the instant tooltip of the plain charts (bars, cells, slices), fixed to the window. |
| `sparkline.ts`                 | A small line of values.                                                                       |
| `brand-logo.ts`                | The top bar mark: daph's or the customer's logo.                                              |
| `live-scope.ts`, `seg-pill.ts` | Decoration: the Live badge's line, the sliding pill of segmented buttons.                     |

## How it runs

### Start-up, sign-in and the license check

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant W as Web server
  participant M as main.ts / app.config.ts
  participant G as Route guards
  participant K as Keycloak
  participant L as LicenseService
  participant C as fbmcp-c

  B->>W: GET index.html, bundles
  M->>W: GET config.json
  W-->>M: apiUrl, assistUrl, auth, brand
  M->>M: install authInterceptor (token only for apiUrl/api/)
  M->>K: check session (withAppInitializerAuthCheck)
  B->>G: open /workspaces
  G->>K: signedIn: not signed in? redirect (code flow + PKCE)
  K-->>B: back with code, tokens kept, silent refresh
  G->>L: licensed?
  L->>W: GET daph.lic (next to the portal)
  L->>C: GET daph's license copy (getDaphLicenseToken)
  L->>L: verify each FBM1 offline (Ed25519, fbmcp-l order)<br/>keep the usable one that runs longest
  alt usable
    G-->>B: open the page (after dataClockReady)
  else missing, invalid or expired past grace
    G-->>B: /license
  end
  Note over C,B: Any later 402 from fbmcp-c is turned into /license by licenseInterceptor
```

### Reading data in the Workbench (the URL is the state)

```mermaid
sequenceDiagram
  autonumber
  participant U as User
  participant R as Router
  participant P as QueryWorkbench
  participant Q as query-model.ts (pure)
  participant A as Api (generated)
  participant C as fbmcp-c

  U->>R: pick a metric, an aggregation, dimensions or a filter
  R->>P: new query parameters bound to inputs
  P->>Q: build the query request and the scan budget
  Q-->>P: the request to make
  P->>A: queryAnalytics
  A->>C: GET /api/v1/query
  C-->>A: aggregates (never raw rows for charts)
  A-->>P: DTOs
  P->>P: chart or table redraws from signals
  U->>P: open the matching records or a row
  P->>A: searchRows / getRow (one page at a time)
```

The Monitoring dashboard follows the same shape, but its range, workflows, entity, facet, rule and outcome live in
the drill state (`workspaces/shared/drill-context.ts`) and it reads through `DataService`, so repeats hit its cache.

### Live updates

```mermaid
sequenceDiagram
  autonumber
  participant S as App shell
  participant L as LiveService
  participant E as sse.ts (fetch reader)
  participant C as fbmcp-c
  participant P as Pages

  S->>L: start once
  L->>E: open /api/v1/stream/work (Authorization header)
  E->>C: GET text/event-stream
  loop while open
    C-->>E: work events
    E-->>L: parsed events
    L-->>P: signals work, finished
    P->>P: RunsPage lists, dashboards and the Workbench refresh on finished work
  end
  Note over L,C: On a drop: reconnect with backoff
  P->>L: RunDetail follows one run
  L->>C: GET /api/v1/stream/runs/{runId}
```

### Dashboards and AI mode

```mermaid
sequenceDiagram
  autonumber
  participant U as User
  participant DP as DashboardPage
  participant DS as DashboardStore
  participant T as TileLoader
  participant CH as ChatSession
  participant AS as fbmcp-assist
  participant C as fbmcp-c

  DP->>DS: load dashboards
  DS->>C: GET /dashboards, /dashboards/{id}
  loop each tile
    DP->>T: spec
    T->>C: the same reads as the workbench (through DataService)
    T-->>DP: shaped data (tile-data.ts)
  end
  U->>DP: pin from the Workbench or Add tile
  DP->>C: POST /tiles/check
  DP->>DS: save
  DS->>C: PUT /dashboards/{id} with If-Match
  opt AI mode on (assistUrl set and model configured)
    U->>CH: ask a question
    CH->>AS: POST /v1/chat (history from chat-memory.ts)
    AS-->>CH: SSE: text, proposed tile specs
    CH->>T: draw proposed tiles from fbmcp-c data
    Note over CH,T: The model never supplies numbers, daph reads every number itself
  end
```

## Rules the code follows

- **The URL is the state.** The data pages bind their query parameters to inputs (`withComponentInputBinding`,
  `src/app/app.config.ts:71`). Every pick navigates to a new URL; the page recomputes from it. Back returns to the
  previous scope and any view is a shareable link.
- **Reads go through `DataService`** for the workspaces and tiles, so they share one cache. The Workbench's analyzer,
  Runs, Sandbox, Settings and Usage call the generated client (`Api.invoke`) directly.
- **Live updates go through `LiveService`**, started once by the shell. Pages read its signals.
- **Dashboards and the assistant are their own folders.** `dashboards/` and `ai/` share only `DataService` and the
  generated client with the other pages, and the Workbench uses only `pin.ts` and `spec.ts` from `dashboards/`.
- Charts get aggregates only, never rows. See [performance/aggregates-only.md](performance/aggregates-only.md).
- All times on screen are UTC, like fbmcp-c's summary days and buckets.
- Colors in components come from the tokens in `src/styles.css`, so light and dark both work. Color is for data;
  the interface is black and white.
- The token goes only to fbmcp-c's `/api/` and to fbmcp-assist. See [features/sign-in.md](features/sign-in.md).
- `src/app/api/generated/` and `src/app/auth-api/generated/` are regenerated with `npm run api` after fbmcp-c or fbmcp-a changes its API.
