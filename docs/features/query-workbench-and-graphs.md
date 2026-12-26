# Query Workbench, Graphs, Look Closer, and File Upload

`daph` provides interactive ad-hoc querying, record inspection, visual charting, and direct multipart file ingestion across workspaces.

## Look Closer Overlay (`src/app/look/`)

`LookPanel` (`look-panel.ts`, `look-panel.bloc.ts`) is an accessible modal drawer (`cdkTrapFocus`, closed on `Escape` or backdrop click) opened from charts and metrics inside `WorkspaceShell`. It contains:
- `DrillBreadcrumbBar` showing active workspace filters and time range.
- Dataset selector when a workspace spans multiple workflows.
- Starter question chips (`look-closer.ts`, `words.ts`).
- `Copy API curl` button generating a ready-to-run `curl` command via `buildQueryCurl` (`src/app/core/headless-snippets.ts`).
- Embedded `QueryWorkbench` and synchronized `RowsTable` + `RowDrawer` so underlying records always reflect the workbench's current filters.

## Query Workbench and Graphs (`src/app/graphs/`)

- **`QueryWorkbench` (`query-workbench.ts`, `query-workbench.bloc.ts`, `query-model.ts`)**: Sentence-style query builder ("Show `<metric>` as `<avg|sum|min|max|p50|p90|first|last|count>` by `<dim1>` and `<dim2>`") with interactive filters, chart (`TimeChart`, `GridChart`) and tabular views, click-to-narrow filtering, and `Pin` integration to save the query onto a Custom Board.
- **`RowsTable` & `RowDrawer` (`rows-table.ts`, `row-drawer.ts`)**: Paginated raw record table (`PAGE_SIZE`) and slide-out detail drawer displaying full field payloads for a single record. Also reused in `SandboxPage`.
- **`ComparePanel` (`compare-panel.ts`, `compare.ts`, `correlate.ts`)**: Compares metrics across time windows or cohorts and computes correlation series.
- **`SaveView` (`save-view.ts`, `save-view.bloc.ts`, `view.ts`)**: Saves and manages named workflow views (`core/workflow-views.ts`).
- **Heatmaps and Rules Formatting (`heatmap.ts`, `workflow-heatmap.ts`, `measures.ts`, `rules.ts`)**: Computes calendar/workflow heatmaps and maps rule outcomes to display labels and color tokens.

## Chart Library (`src/app/charts/`)

All chart components are presentational (`presentational-ui` architecture rule) and built on `uplot`, HTML5 Canvas, or SVG, reacting to `ThemeService.revision` for light/dark token redraws:
- `time-chart.ts` — uPlot time-series chart with zoom/range selection and usual-day baselines (`usual.ts`).
- `bars.ts`, `range-bar.ts` — Bar and range-bar charts.
- `grid-chart.ts` — Multi-dimensional matrix/grid chart.
- `candlestick-chart.ts` — OHLC financial candlestick chart.
- `cohort-chart.ts` — Cohort retention/progression grid.
- `duration-chart.ts` — Latency/duration distribution chart.
- `waterfall-chart.ts` — Step/waterfall breakdown chart.
- `bubble-map.ts`, `geo.ts` — Geographic bubble map.
- `shape-charts.ts`, `shapes.ts` — Distribution and shape charts.
- `format.ts`, `palette.ts` — Compact number formatting and CSS-token palette helpers.

## Multipart File Upload (`src/app/upload/`)

`UploadDialog` (`upload-dialog.ts`, `upload-dialog.bloc.ts`, `upload-model.ts`) is a native `<dialog>` modal accessible from `WorkspaceShell` and `IngestionWizard`:
- Filters available workflows to file-based ingestion workflows.
- Accepts drag-and-drop or file-picker selection of multiple files or archives (`.zip`, `.cab`, nested archives, `.xlsx`, `.csv`, raw logs) with an optional `Source / Terminal override`.
- Streams multipart uploads directly to `fbmcp-c` and tracks the resulting background ingestion run status until completion.
