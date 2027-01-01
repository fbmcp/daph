# Custom Boards (`/dashboards`)

Custom Boards allow users to assemble, filter, share, and display collections of analytical tiles sourced from `fbmcp-c` workflows.

## Routes

- `/dashboards` and `/dashboards/:dashboardId` (`DashboardPage`, `src/app/dashboards/dashboard-page.ts`). Protected by `signedIn`, `licensed`, and resolved with `dataClockReady`.

## Core Components and BLoCs

| File | Responsibility |
| --- | --- |
| `dashboard-page.ts` / `dashboard-page.bloc.ts` | Main board workspace: board switcher menu, inline title renaming, drag-and-drop tile grid (`@angular/cdk/drag-drop`), resizable AI chat side panel (`--chat-w`), and keyboard shortcuts. |
| `dashboard-store.ts` | Coordinates board list, active board selection, and mutations through `DashboardsRepository`. |
| `tile.ts` / `tile.bloc.ts` / `tile-loader.ts` / `tile-data.ts` | Loads and renders individual tiles (KPI figures, time-series charts, bar/grid/shape/candlestick/cohort/waterfall/duration charts via `tile-charts.ts` and `tile-measures.ts`). |
| `tile-form.ts` / `tile-form.bloc.ts` | Modal editor for adding or modifying a tile's workflow, metric, aggregation, grouping dimensions, time range, and visualization spec (`spec.ts`). |
| `status-tile.ts` / `status-tile.bloc.ts` | Status tiles: attention, runs, agents and a note. Without `operations.read` nothing is asked about runs and agents, and the tile form does not offer them. |
| `filter-bar.ts` / `filter-bar.bloc.ts` | Board-wide interactive filter bar applied across tiles. |
| `folders.ts` | Organizes boards into folders in the switcher. |
| `template-chooser.ts` / `template-chooser.bloc.ts` | Starts a new board from built-in templates. |
| `pin.ts` / `pin.bloc.ts` | Reusable "Pin to board" control used from `QueryWorkbench` and `AiChat` to save a chart or AI-proposed tile onto a chosen board. |
| `share-dialog.ts` / `share-dialog.bloc.ts` | Shares a board with other Keycloak realm users (fetched via `UsersRepository` from `fbmcp-a`) with read or edit permissions. |

## AI Integration on Boards

When `AssistService` is enabled, `DashboardPage` shows `AiChat` alongside the tile grid. Tiles proposed by `fbmcp-assist` appear inline in the chat transcript with a keep action (`KeepEvent`) that adds the validated tile spec directly to the active board.

## Kiosk / TV Rotation Mode

`DashboardPage` integrates with `Kiosk` (`src/app/core/kiosk.ts`):
- `?kiosk=1` (or `kiosk=true` / bare `kiosk`) hides the app header, board switcher, edit buttons, and AI chat, showing only the board title and a live data timestamp pill.
- `?rotate=<seconds>` cycles automatically through boards using `nextDashboard()`, enforcing `MIN_ROTATE_SECONDS = 10` to prevent rapid flickering.

## Data Layer

- `DashboardsRepository` (`src/app/data/dashboards.repository.ts`) persists boards and tiles via `fbmcp-c`.
- `AnalyticsRepository` (`src/app/data/analytics.repository.ts`) executes tile queries with `RequestCache` deduplication.
- `UsersRepository` (`src/app/data/users.repository.ts`) lists realm users from `fbmcp-a` for sharing.

With `separateUsers` in `config.json`, the dashboard menu has no "Share…" entry.
