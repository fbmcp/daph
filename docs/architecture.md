# daph architecture

daph is an Angular 22 single-page app. It is zoneless, every component is standalone and `OnPush`, and state is
held in signals. It has five screens (Overview, Explore, Dashboards, Runs, Settings) and talks only to fbmcp-c's operator API.
For the whole system see [system.md](system.md).

## Modules

```
src/main.ts               reads config.json, then starts the app
src/app/
  app.config.ts           providers: router, HttpClient (fetch), license, OIDC or mock interceptors, API base URL
  app.routes.ts           lazy routes: / (redirects to /overview), /overview, /explore (/graphs redirects there), /dashboards (/ai redirects there), /fleet, /settings/... (also runs, runs/:workId, sandbox, usage (admins), activity, audit and agents/:id; /runs, /sandbox and /usage redirect there), /license
  app.ts                  the shell: top bar, license banner, theme button, account menu; starts LiveService
  core/                   services shared by every screen
  charts/                 uPlot charts and their pure helpers
  overview/               the landing page: status, what needs attention, workflow cards
  graphs/                 the drill-down page (Explore)
  runs/                   work items and their live runs
  settings/               workflows, agents (and one agent's page with tokens), activity, audit trail, licenses, appearance
  fleet/                  the fleet health map: a pure model, then the page
  core/kiosk.ts           TV mode (`?kiosk=1`)
  usage/                  the admin Usage page: time per user, page and action
  license/                the portal's license check, the license page, guard and banner
  ui/                     small decorative components and directives
  mock/                   an in-browser stand-in for fbmcp-c (only with "mock": true)
  api/generated/          the client generated from api/operator.openapi.json (never edited by hand)
```

### core/

| File                                            | Responsibility                                                                                                                                                                                           |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config.ts`                                     | Loads `config.json` at startup (`apiUrl`, `mock`, `auth`). One build serves every deployment.                                                                                                            |
| `auth.ts`                                       | The `signedIn` route guard: sends the user to Keycloak when not signed in. Does nothing in mock mode.                                                                                                    |
| `data.ts`                                       | `DataService`: reads for the graphs (summaries, rows, categories, rules), with an LRU cache of aggregates and a `version` signal that views watch.                                                       |
| `live.ts`                                       | `LiveService`: the one work stream for the app, plus per-run event streams. Reconnects with backoff.                                                                                                     |
| `sse.ts`                                        | A `text/event-stream` parser and a `fetch`-based reader that can send the `Authorization` header.                                                                                                        |
| `theme.ts`                                      | Light, dark or system theme, saved in `localStorage`; `token()` reads CSS variables for canvas drawing.                                                                                                  |
| `usage.ts`, `usage-model.ts`                    | `UsageTracker`: measures active time per page and section and what the user does, and reports it to fbmcp-c. The model is pure and tested. See [features/usage.md](features/usage.md).                   |
| `data-clock.ts`                                 | `DataClock`: the time the data pages count back from. The real time while data comes in; the end of the newest ingested data when that is over an hour old. The data routes resolve it before they open. |
| `workflow-groups.ts`, `workflow-group-store.ts` | `WorkflowGroupStore`: the user's named workflow groups, read once and saved whole to fbmcp-c with `If-Match`. The pure helpers (matching, ticking, checks) are tested. The workflow picker shows them.   |

### charts/

| File                | Responsibility                                                                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `time-chart.ts`     | Counts over time as bars. Stacked on a linear scale, side by side on a log scale. Emits `bucketClick` and `rangeSelect`.                       |
| `duration-chart.ts` | Rule durations over time: a min–max band and lines for p99, p95, p50 and the average. Same `bucketClick` and `rangeSelect` as `time-chart.ts`. |
| `bars.ts`           | Pure bar geometry: stacked segments with a minimum visible height, grouped bar slots.                                                          |
| `palette.ts`        | Series colors from CSS tokens `--s1` … `--s8` (the Bootstrap palette) and `--s-other`.                                                         |
| `format.ts`         | Axis numbers (`1.5k`) and UTC range labels.                                                                                                    |

### overview/

The landing page. See [features/overview.md](features/overview.md).

| File                  | Responsibility                                                                                                                   |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `overview-page.ts`    | System status, what needs attention, one card per workflow, dashboard shortcuts. Loads the last 24 hours and the 14 days before. |
| `overview-numbers.ts` | `OverviewNumbers`: reads the last 24 hours and the usual day per workflow. Used by the page and the attention tile.              |
| `attention.ts`        | Pure: the signals (events, terminals, flows, runs, agents), their thresholds and wording. Tested.                                |

### graphs/

| File                  | Responsibility                                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `graphs-page.ts`      | The drill-down. Reads its whole state from the URL query, loads aggregates, wires charts, legend, filter bar and tabs.                                                               |
| `view.ts`             | Pure view logic: range resolution, which source to use, building chart data, workflow toggling, row summaries, paging.                                                               |
| `events-chart.ts`     | The data behind the Events chart: per workflow and day (summaries) or per bucket (histogram), the heatmap rows with their day-before comparison, and the usual band of one workflow. |
| `terminals-panel.ts`  | The Sources list of the Events view: search, "Show all", change badges. It draws what the page hands it.                                                                             |
| `terminal-ranking.ts` | Ranks the sources: their events in the range and the period before, from summaries (long ranges) or one histogram bucket (short ones), unusual first.                                |
| `category-panel.ts`   | The Categories tab.                                                                                                                                                                  |
| `rules-panel.ts`      | The Flows view: rule cards, outcomes and durations over time, terminal rankings ([features/rules.md](features/rules.md)).                                                            |
| `rules.ts`            | Pure rule logic: the `rule` URL parameter, rule cards, outcome and duration chart data, rankings, rule row summaries and timelines.                                                  |
| `rows-table.ts`       | The rows of the current view, page by page, as the page's filters say; a rule's instances when a rule is picked.                                                                     |
| `row-drawer.ts`       | One row in full, with links to filter by its terminal or chart one of its numbers; a rule row's step timeline; the related lines of all workflows around it.                         |
| `correlate.ts`        | Pure and tested: the related lines around a row, source-days two workflows were unusual on together, rank correlation and lag.                                                       |
| `together-panel.ts`   | "How they relate" under the chart when two workflows are picked.                                                                                                                     |

### runs/

| File            | Responsibility                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------------- |
| `runs-page.ts`  | The work list (live) and the New run form.                                                          |
| `run-detail.ts` | One work item: its events (past, then live), progress, Cancel and Run again.                        |
| `status.ts`     | How a work item's state reads to people (`Waiting`, `Running`, `Partly succeeded` …) and durations. |

### settings/

| File                                 | Responsibility                                                                                                                               |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `workflows.ts`                       | The list of workflows.                                                                                                                       |
| `workflow-editor.ts`                 | The workflow editor: a Form and a CodeMirror JSON tab over one text, saved as a new revision with `If-Match`; revisions and their diff.      |
| `config-form.ts`, `config-schema.ts` | The Form tab: fields drawn from `workflow.schema.json` (fbmcp-w's schema, copied by `npm run schema`), and the pure schema and path helpers. |
| `workflow-thresholds.ts`             | One workflow's attention thresholds (`PUT /workflows/{id}/thresholds`).                                                                      |
| `agents.ts`                          | Agents with their status; enable and disable.                                                                                                |
| `licenses.ts`                        | daph's, fbmcp-c's and every agent's licenses; admins upload fbmcp-c's and daph's.                                                            |
| `appearance.ts`                      | The theme.                                                                                                                                   |

### license/

See [features/licensing.md](features/licensing.md).

| File                                                                     | Responsibility                                                                                    |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `ed25519.ts`                                                             | Verify-only Ed25519 with its own SHA-512 (works without `crypto.subtle`, so over plain HTTP too). |
| `verifier.ts`                                                            | FBM1 checks in fbmcp-l's order and states. Pure; tested with fbmcp-l's golden vectors.            |
| `license.service.ts`                                                     | `LicenseService`: daph's license (`daph.lic` or fbmcp-c's copy), fbmcp-c's license view, uploads. |
| `license-guard.ts`                                                       | The `licensed` route guard and the interceptor that turns fbmcp-c's 402 into the license page.    |
| `license-page.ts`, `license-upload.ts`, `license-banner.ts`, `status.ts` | The `/license` page, the upload form, the expiry banner, state labels.                            |

### dashboards/

Dashboards. See [features/dashboards.md](features/dashboards.md).

| File                                               | Responsibility                                                                                                               |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `dashboard-page.ts`                                | The `/dashboards` page: the tile grid, the Add tile and New dashboard dialogs, and the chat when an assistant is configured. |
| `dashboard-store.ts`                               | `DashboardStore`: the user's dashboards and the shared ones in fbmcp-c, saved with `If-Match`. Sharing and copies.           |
| `tile.ts`                                          | One tile, drawn from its spec's data. Used on the dashboard, in previews and in answers.                                     |
| `tile-form.ts`                                     | The "Add tile" form, with a live preview.                                                                                    |
| `status-tile.ts`                                   | The status tiles: what needs attention, the newest runs, the agents, a note.                                                 |
| `pin.ts`                                           | Explore's Pin button.                                                                                                        |
| `template-chooser.ts`                              | "New dashboard": the templates to start from.                                                                                |
| `share-dialog.ts`                                  | "Share…": named people with view or edit access, and "everyone can view". Owner only.                                        |
| `filter-bar.ts`                                    | The dashboard's filter bar: one time, workflow and terminal for the tiles.                                                   |
| `spec.ts`                                          | Pure and tested: a tile spec to an Explore link, Explore's view to pin options, the templates, the form to a spec.           |
| `tile-loader.ts`, `tile-data.ts`, `tile-charts.ts` | Read a tile spec's data from fbmcp-c and shape it. `tile-data.ts` and `tile-charts.ts` are pure and tested.                  |

### ai/

The assistant. See [features/ai-mode.md](features/ai-mode.md).

| File             | Responsibility                                                              |
| ---------------- | --------------------------------------------------------------------------- |
| `ai-chat.ts`     | The chat column and `ChatSession`, the conversation.                        |
| `assist.ts`      | The fbmcp-assist client (`/v1/info`, the `/v1/chat` event stream).          |
| `chat-memory.ts` | The history sent with a question, and the follow-up lines. Pure and tested. |
| `mock-assist.ts` | The demo assistant for mock mode.                                           |

### mock/

| File                  | Responsibility                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `mock-interceptor.ts` | Answers `/api/v1/` requests in the browser. Loads `mock-api.ts` on first use.                                          |
| `mock-api.ts`         | Generated workflows, rows, summaries, histograms, revisions, agents and demo licenses from a deterministic rate model. |
| `mock-work.ts`        | Simulated work items and runs that progress with wall-clock time.                                                      |
| `mock-stream.ts`      | The two event streams, checked once a second like the server.                                                          |

## How the parts connect

```
           config.json
               │
            main.ts ──► app.config.ts ──► HttpClient + (OIDC interceptor | mock interceptor)
                                                │
   routes (lazy) ──► GraphsPage ──► DataService ─┤──► generated client ──► fbmcp-c /api/v1
                 ──► RunsPage / RunDetail ───────┤
                 ──► Settings pages ─────────────┤
                 ──► DashboardPage ──► TileLoader ┘   (tiles: DataService; dashboards: Api)
                       └──► AssistService ──► fbmcp-assist /v1/chat (SSE, fetch POST)
   App shell ──► LiveService ──► sse.ts (fetch) ──► /api/v1/stream/...
                     │
                     └─ signals: work, finished ──► GraphsPage (refresh), RunsPage, RunDetail
```

- **The URL is the state.** The graphs page binds its query parameters to inputs (`withComponentInputBinding`,
  `app.config.ts:62`). Every click navigates to a new URL; the page recomputes from it. Back steps up a level and any
  view is a shareable link.
- **Reads go through `DataService`** for the graphs, so they share one cache. Runs and Settings call the generated
  client (`Api.invoke`) directly; their data is small and must be fresh.
- **Live updates go through `LiveService`**, started once by the shell (`app.ts:278`). Pages read its signals.
- **Dashboards and the assistant are their own files.** `dashboards/` and `ai/` share only `DataService` and the
  generated client with the other pages, and Explore uses only `pin.ts` and `spec.ts`. The assistant is optional: the
  model proposes tile specs, and daph reads every number itself.
- **Mock mode swaps one interceptor.** With `"mock": true` the OIDC provider is not installed and every `/api/v1/`
  call is answered in the browser (`app.config.ts:32`). Nothing else in the app knows the difference.

## Rules the code follows

- Charts get aggregates only, never rows. See [performance/aggregates-only.md](performance/aggregates-only.md).
- All times on screen are UTC, like fbmcp-c's summary days and buckets.
- Colors in components come from the tokens in `src/styles.css`, so light and dark both work. Color is for data;
  the interface is black and white.
- The token goes only to fbmcp-c's `/api/`. See [features/sign-in.md](features/sign-in.md).
- `src/app/api/generated/` is regenerated with `npm run api` after fbmcp-c changes its operator API. When an endpoint
  the portal uses changes, `mock/mock-api.ts` changes too.
