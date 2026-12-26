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
  daph -- "Own houses<br/>Bearer token" --> crud["fbmcp-crud<br/>real-estate &amp; monitoring APIs"]
```

daph never talks to agents, the libraries or the database. Data goes through fbmcp-c; the user's roles and the realm's
users come from fbmcp-a. fbmcp-assist is optional: without `assistUrl` there is no AI mode.
fbmcp-crud is optional too: without `crudUrl` the portal has no houses, and without `incidentsUrl`
Monitoring workspaces have no opt-in Incident management.

## Screens

| Route                                      | Screen                                                                                                                            |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `/home`                                    | With `crudUrl`, the user's own houses ([houses.md](features/houses.md)). Otherwise the hub: one card per workspace.               |
| `/w/{workspace}`                           | A workspace dashboard, shaped by its preset.                                                                                      |
| `/houses`, `/calendar`, `/money`, `/tasks` | Only with `crudUrl`: the user's own houses, with one calendar, one money page and one task list. `/houses/{id}` is one house.     |
| `/market`                                  | Only with `crudUrl`: goes on to the city looked at last, or to the first one with a map.                                          |
| `/w/{workspace}/homes`                     | Asking prices (real estate with agencies' listings): homes counted once, and what they ask.                                       |
| `/w/{workspace}/map`                       | Map (real estate with registered sales by area): prices, changes, rents and yields by area, with the user's houses.               |
| `/w/{workspace}/incidents`                 | Incidents (monitoring, opt-in): unified incident queue and `/incidents/{id}` detail with optional Jira/ITSM bridges.              |
| `/dashboards[/{id}]`                       | Custom dashboards and the AI chat.                                                                                                |
| `/reports[/{id}]`                          | Reports: the list with templates, and the editor with PDF and DOCX export.                                                        |
| `/settings/...`                            | Workflows, groups, agents, runs, sandbox, activity, audit trail, licenses, automatic reports, AI model, AI prompts, usage, theme. |
| `/license`                                 | License state and upload.                                                                                                         |

Every data route needs a usable daph license; `/license` needs only sign-in.

## Layers

```mermaid
flowchart LR
  view["View<br/>component template"] -- events --> bloc["BLoC (view model)<br/>core/bloc"]
  bloc -- state --> view
  bloc --> repo["Repositories<br/>data/"]
  repo --> service["Services<br/>generated clients, HttpClient, SSE"]
  service --> backend(["fbmcp-c, fbmcp-a, fbmcp-assist, fbmcp-crud"])
```

- **View**: draws its state and sends events.
- **BLoC**: holds a view's state. An event goes to a pure `reduce`, then to `handle`, which may load or navigate.
  A component that loads data or holds the user's choices provides its own BLoC.
- **Charts and widgets** (`charts/`, `ui/`, the workflow heatmap) take inputs and send outputs. They have no BLoC, and
  keep only passing view state such as the hovered point or a search box.
- **Repository**: one per domain (analytics, rules, workflows, records, runs and so on). They share one request cache.
- **Service**: talks to the backends and holds no state. `AssistService` also keeps whether AI mode is on.

Views and `core/` stores call the APIs of fbmcp-c and fbmcp-a through a repository. Two things reach a backend another
way: the live streams (`core/live.ts`), and the AI mode switch, which the header, the dashboard page and the settings
menu read from `AssistService`.

`data/models/` holds the portal's own data types. The compiler checks the backends' shapes against them where `data/`
hands them over, so a change in a backend shows up as a type error. Only dashboards and tiles keep fbmcp-c's shapes
(`data/dashboard-types.ts`), because they are stored as they are.

`scripts/check-architecture.mjs` runs with `npm test` and fails when these layers are broken. It checks imports only.
`scripts/architecture-exceptions.json` is empty and should stay so.

## A dashboard with a BLoC

```mermaid
flowchart LR
  url["URL<br/>range, entity, filters, search, row"] --> sel["BLoC selectors"]
  picks["BLoC state<br/>view picks, config"] --> sel
  sel -- queries --> repo["Repositories"]
  repo -- answers --> sel
  sel --> view["Dashboard and its widgets"]
  view -- events --> bloc["reduce / handle"]
  bloc -- own picks --> picks
  bloc -- scope picks --> url
```

- The queries and the shaping of their answers are pure functions in each dashboard's `*-model.ts`.
- Tunable values are the dashboard's `config` input (`MonitoringConfig`, `HotelsConfig`, `FinancialConfig`,
  `RealEstateConfig`, `SchoolsConfig`). Nothing sets these inputs yet, so each dashboard runs on its defaults.
- A BLoC reads analytics through `queryRead` (`workspaces/shared/query-read.ts`): it reads again only when the
  request or the data changes.
- A tile stores its thresholds in its spec (`TileSpec.thresholds`, checked by fbmcp-c).
- Attention thresholds come from one place, `resolveThresholds`: the defaults, then the portal-wide settings, then
  the workflow's own, then the component's config. The Subjects pass mark resolves in the same order.
- The portal-wide detection settings live in fbmcp-c (`/settings/detection`). `DetectionSettings`
  (`core/detection-settings.ts`) reads them once and exposes `values()`; the data routes wait for it
  (`dataClockReady`). The pure functions in `overview/attention.ts` take the values as parameters and default to the
  built-in ones, so only the BLoCs and services that call them read the service. The Detection page is
  `settings/detection.ts` with `DetectionBloc`; a save reloads the service and invalidates the request cache.
- Monitoring keeps an undo history of its own picks in its state (`core/bloc/history.ts`). The browser's back and
  forward move through the URL; the dashboard's own buttons move through those picks.
- Every preset dashboard shows its rules through one shared component (`workspaces/shared/rule-sections.ts`), one
  `rule-section.ts` with its own BLoC per rule. The layouts read `GET /rules/results` and know no domain.
- `LookCloser` (`look/look-closer.ts`) and `RuleEditor` (`rules/rule-editor.ts`) are root services: any chart can open
  the "Look closer" panel or the rule form, and the workspace shell renders both. The panel's query lives in the URL
  (`look`, `m`, `agg`, `dim`, `dim2`, `flt`), so Back closes it and a link opens it.
- A workflow that only runs rules (`dataset.dashboard.role` `rules`, see `isRulesOnly` in `core/dataset.ts`) is split
  from the workspace's `workflows` into `ruleSets` once, in `resolveWorkspaces`. Everything that counts, picks or
  charts events reads `workflows` and so never sees it; everything that shows rules reads `ruleWorkflowIds(ws)`, which
  holds both. The lists that read the whole workflow list (filter bar, heatmap, templates, tile form) use `withRows`.
- Shared widgets in `ui/widgets/` take inputs and send outputs: verdict banner, fleet grid, rule trend, KPI ribbon
  and facet panel. Charts are in `charts/`.

## Custom dashboards

```mermaid
flowchart LR
  page["DashboardPage<br/>+ DashboardPageBloc"] --> store["DashboardStore<br/>the open dashboard"]
  form["TileForm, share, pin"] --> store
  store --> repo["DashboardsRepository"]
  tile["TileCard<br/>+ TileBloc"] --> loader["TileLoader"]
  loader --> data["Repositories"]
```

- `DashboardStore` is the one copy of the user's dashboards. The page, the tile form, sharing and pinning change
  it, and each view reads it through its BLoC.
- A tile reads its own numbers: `TileBloc` follows the tile's spec and new data.
- `data/dashboard-types.ts` names the dashboard and tile shapes. They are fbmcp-c's DTOs unchanged, because a
  tile's spec is stored as it is.

## Reports

```mermaid
flowchart LR
  list["ReportsPage<br/>+ ReportsPageBloc"] --> rrepo["ReportDocumentsRepository"]
  editor["ReportEditor<br/>+ ReportEditorBloc"] --> rrepo
  editor -- "make it again" --> srepo["ReportSchedulesRepository"]
  sched["ReportSchedulesSettings<br/>+ ReportSchedulesBloc"] --> srepo
  editor --> loader["TileLoader"]
  editor --> arepo["AssistRepository<br/>outline, section, rewrite"]
  editor --> model["export-model.ts<br/>one document"]
  model --> pdf["export-pdf.ts<br/>pdfmake + Roboto"]
  model --> docx["export-docx.ts<br/>docx"]
  model --> img["chart-image.ts<br/>canvas → PNG"]
```

- A report is a list of blocks. `ReportEditorBloc` saves it 1.2 seconds after the last edit, on top of the version it
  read; a 412 stops saving and says so.
- A draft's charts are tiles that read live numbers (`TileCard`). Finalising reads every chart once
  (`report-snapshot.ts`) and keeps the numbers in the report, so a final report never changes.
- fbmcp-c writes the automatic reports (`automatic` on the document). `automatic.ts` groups them for the list and makes the
  copy; the editor reads one again every 10 seconds while its AI summary is being written, for 5 minutes at most.
- Both exports are built in the browser from one neutral document (`export-model.ts`), so the PDF and the DOCX have
  the same content. pdfmake (with its Roboto font, which has Greek letters) and docx load only on export.
- Charts in the exports are drawn on a canvas from the snapshot, light theme, three times the size for print
  (`chart-image.ts`).

## Settings, runs and license pages

```mermaid
flowchart LR
  page["Page<br/>+ its BLoC"] --> repo["Repositories"]
  page --> stores["Me, LicenseService,<br/>SandboxService"]
  stores --> repo
  repo --> api["fbmcp-c and fbmcp-a"]
```

- `Me` is the one place that says who may do what. It reads the roles through `SessionRepository`.
- A write drops the cached answer it changes, also when it is refused, so the next read asks fbmcp-c again.
- The pages that edit workflows always read them fresh.
- `data/problem.ts` turns a refused call into a status and a text.

## Tools, uploads, setup and the chat

```mermaid
flowchart LR
  page["Compare, look closer, upload,<br/>setup wizard, workspace pages<br/>+ their BLoCs"] --> repo["Repositories"]
  page --> workspaces["WorkspaceStore"]
  workspaces --> repo
  column["AiChat<br/>(workspaces, custom boards,<br/>the houses' pages)"] -- events --> chat["ChatBloc (one for the app)"]
  bar["CommandBar + CommandBarBloc"] -- questions --> askp["AskPanel"]
  explain["Home, Monitoring<br/>Explain"] -- questions --> askp
  askp --> chat
  hq["HouseQuestions<br/>the houses' pages"] -- questions --> askp
  bar --> hq
  chat --> ratings["AssistantRepository<br/>ratings"]
  chat --> reportsrepo["ReportDocumentsRepository<br/>Add to report"]
  bar --> workspaces
  chat --> assist["AssistRepository"]
  assist --> service["AssistService"]
  repo --> api["fbmcp-c"]
  service --> ai["fbmcp-assist"]
```

- `WorkspaceStore` reads the workflows once for the header and every workspace page.
- `core/words.ts` holds what each kind of portal calls its parts (`WORDS`): a portal for own houses says "data source",
  "update" and "connection" where the others say workflow, run and agent. Titles and pages take the names from there.
- `workspaces/shared/market.ts` decides which tabs a city has. Adverts are never shown as sales, so a city with adverts
  alone has no "Sold prices".
- `settings/settings-menu.ts` lists the settings pages for a user. The menu and the command bar both read it.
- The app shell has its own BLoC (`app.bloc.ts`): the account menu, the current address, and starting what runs for as
  long as the app does.
- The command bar (`shell/command-bar.ts`) has a root-provided BLoC, so its top-bar button and the Cmd-K shortcut open
  the same bar. With own houses it also reads the houses, guests and tenants each time it opens, and matches names in the
  browser, so no name is ever in an address. Its dialog sits at the app's root, outside the top bar: the bar's blur would otherwise be the box its
  fixed dialog is placed in. A question goes to `AskPanel` (`ai/ask-panel.ts`): in a workspace it opens that
  workspace's chat; elsewhere the chat beside the custom boards.
- With own houses, `HouseQuestions` (`ai/house-questions.ts`) says whether the assistant can read them, and which house
  the page is about. The app shell then shows **Ask** and the chat beside every page of the houses; its code loads when
  it first opens. A question from the search goes there, except on the market's pages.
- Home (`workspace-hub.bloc.ts`) builds every workspace card from one overview answer (`home-model.ts`), never one
  request per workspace.
- The workflow picker (`workflow-picker/`), the license upload, the pin button and the save-view button load or save
  data, so each has its own BLoC and they are not in `ui/`.
- `ChatBloc` is provided for the whole app, so switching pages keeps the conversation and a running answer. It sends
  the page's scope with each question (`ai/scope.ts`); the workspace shell's BLoC builds it from the workspace and
  `DrillContext`. Another workspace starts a new conversation.
- The query keeps a pick until the URL input it was made over changes. Picks go out to the page, which writes
  them to the URL.
- The query and the comparison depend only on what they ask for, so typing a filter or opening a row reads nothing.
- A config change that someone else saved over is applied again to the newer config, once
  (`WorkflowsRepository.editConfig`). Groups and saved views both use it.

## Services

The app shares these services, and pages never call each other:

- **Repositories**: read and upload data. Their request cache has a version signal that views watch.
- **Live**: one work stream for the app, and a stream per open run. Reconnects on errors.
- **Active runs**: asks which runs are ingesting, for the header and the Runs page.
- **License**: daph's license, fbmcp-c's license view and uploads.
- **Usage**: active time per page and section, and the actions behind it.
- **Assistant**: whether AI mode is on, and the transport to fbmcp-assist (`AssistRepository` reads through it).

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
5. The shell starts the live stream, the check for active runs and the usage tracker.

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
token, so every number is real and scoped to what the user may read. A report section the assistant writes keeps only
its own tiles, as charts on the report's period.
