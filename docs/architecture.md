# daph architecture

daph is an Angular 22 single-page app. It is zoneless, every component is standalone and `OnPush`, and state is
held in signals. It has three screens (Graphs, Runs, Settings) and talks only to fbmcp-c's operator API.
For the whole system see [system.md](system.md).

## Modules

```
src/main.ts               reads config.json, then starts the app
src/app/
  app.config.ts           providers: router, HttpClient (fetch), license, OIDC or mock interceptors, API base URL
  app.routes.ts           lazy routes: /graphs, /runs, /runs/:workId, /settings/..., /license
  app.ts                  the shell: top bar, license banner, theme button, account menu; starts LiveService
  core/                   services shared by every screen
  charts/                 uPlot charts and their pure helpers
  graphs/                 the drill-down page
  runs/                   work items and their live runs
  settings/               workflows, agents, licenses, appearance
  license/                the portal's license check, the license page, guard and banner
  ui/                     small decorative components and directives
  mock/                   an in-browser stand-in for fbmcp-c (only with "mock": true)
  api/generated/          the client generated from api/operator.openapi.json (never edited by hand)
```

### core/

| File | Responsibility |
|---|---|
| `config.ts` | Loads `config.json` at startup (`apiUrl`, `mock`, `auth`). One build serves every deployment. |
| `auth.ts` | The `signedIn` route guard: sends the user to Keycloak when not signed in. Does nothing in mock mode. |
| `data.ts` | `DataService`: reads for the graphs, with an LRU cache of aggregates and a `version` signal that views watch. |
| `live.ts` | `LiveService`: the one work stream for the app, plus per-run event streams. Reconnects with backoff. |
| `sse.ts` | A `text/event-stream` parser and a `fetch`-based reader that can send the `Authorization` header. |
| `theme.ts` | Light, dark or system theme, saved in `localStorage`; `token()` reads CSS variables for canvas drawing. |

### charts/

| File | Responsibility |
|---|---|
| `time-chart.ts` | Counts over time as bars. Stacked on a linear scale, side by side on a log scale. Emits `bucketClick` and `rangeSelect`. |
| `bars.ts` | Pure bar geometry: stacked segments with a minimum visible height, grouped bar slots. |
| `palette.ts` | Series colors from CSS tokens `--s1` … `--s8` and `--s-other`. |
| `format.ts` | Axis numbers (`1.5k`) and UTC range labels. |

### graphs/

| File | Responsibility |
|---|---|
| `graphs-page.ts` | The drill-down. Reads its whole state from the URL query, loads aggregates, wires charts, legend, filter bar and tabs. |
| `view.ts` | Pure view logic: range resolution, which source to use, building chart data, workflow toggling, row summaries, paging. |
| `rows-table.ts` | The rows of the current view, page by page, as the page's filters say. |
| `row-drawer.ts` | One row in full, with links to filter by its terminal or chart one of its numbers. |

### runs/

| File | Responsibility |
|---|---|
| `runs-page.ts` | The work list (live) and the New run form. |
| `run-detail.ts` | One work item: its events (past, then live), progress, Cancel and Run again. |
| `status.ts` | How a work item's state reads to people (`Waiting`, `Running`, `Partly succeeded` …) and durations. |

### settings/

| File | Responsibility |
|---|---|
| `workflows.ts` | The list of workflows. |
| `workflow-editor.ts` | A CodeMirror JSON editor that saves a new revision with `If-Match`; revisions and their diff. |
| `agents.ts` | Agents with their status; enable and disable. |
| `licenses.ts` | daph's, fbmcp-c's and every agent's licenses; admins upload fbmcp-c's and daph's. |
| `appearance.ts` | The theme choice. |

### license/

See [features/licensing.md](features/licensing.md).

| File | Responsibility |
|---|---|
| `ed25519.ts` | Verify-only Ed25519 with its own SHA-512 (works without `crypto.subtle`, so over plain HTTP too). |
| `verifier.ts` | FBM1 checks in fbmcp-l's order and states. Pure; tested with fbmcp-l's golden vectors. |
| `license.service.ts` | `LicenseService`: daph's license (`daph.lic` or fbmcp-c's copy), fbmcp-c's license view, uploads. |
| `license-guard.ts` | The `licensed` route guard and the interceptor that turns fbmcp-c's 402 into the license page. |
| `license-page.ts`, `license-upload.ts`, `license-banner.ts`, `status.ts` | The `/license` page, the upload form, the expiry banner, state labels. |

### ai/

AI mode. See [features/ai-mode.md](features/ai-mode.md).

| File | Responsibility |
|---|---|
| `ai-page.ts` | The `/ai` page: the dashboard grid and the chat. |
| `ai-chat.ts` | The chat column and `ChatSession`, the conversation. |
| `ai-tile.ts` | One tile, drawn from its spec's data. |
| `tile-loader.ts`, `tile-data.ts` | Read a tile spec's data from fbmcp-c and shape it. `tile-data.ts` is pure and tested. |
| `assist.ts` | The fbmcp-assist client (`/v1/info`, the `/v1/chat` event stream). |
| `dashboards.ts` | `DashboardStore`: the user's dashboards in fbmcp-c, saved with `If-Match`. |
| `mock-assist.ts` | The demo assistant for mock mode. |

### mock/

| File | Responsibility |
|---|---|
| `mock-interceptor.ts` | Answers `/api/v1/` requests in the browser. Loads `mock-api.ts` on first use. |
| `mock-api.ts` | Generated workflows, rows, summaries, histograms, revisions, agents and demo licenses from a deterministic rate model. |
| `mock-work.ts` | Simulated work items and runs that progress with wall-clock time. |
| `mock-stream.ts` | The two event streams, checked once a second like the server. |

## How the parts connect

```
           config.json
               │
            main.ts ──► app.config.ts ──► HttpClient + (OIDC interceptor | mock interceptor)
                                                │
   routes (lazy) ──► GraphsPage ──► DataService ─┤──► generated client ──► fbmcp-c /api/v1
                 ──► RunsPage / RunDetail ───────┤
                 ──► Settings pages ─────────────┤
                 ──► AiPage ──► TileLoader ──────┘   (tiles: DataService; dashboards: Api)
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
- **AI mode is its own page set.** `/ai` and the files in `ai/` share only `DataService` and the generated client with
  the classic pages. The model proposes tile specs; daph reads every number itself.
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
