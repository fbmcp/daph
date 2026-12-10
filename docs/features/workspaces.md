# Workspaces: dashboards and the Workbench

The portal opens on **Workspaces** (`/workspaces`, `src/app/workspaces/workspace-hub.ts`). A workspace is a set of
workflows that describe the same domain, grouped by `dataset.dashboard` or inferred from the dataset
(`workspaces/shared/workspace-resolver.ts`). Each card opens `/w/{slug}`.

A workspace has two views, switched in its header:

- **Dashboard** (`/w/{slug}`): a dashboard built for the workspace's preset.
- **Workbench** (`/w/{slug}/workbench`): ad-hoc slicing and dicing, plus the matching records.

`/` redirects to `/workspaces`. The old `/overview`, `/explore`, `/fleet` and `/subject` pages no longer exist.

## Presets

The preset decides the dashboard: `monitoring`, `schools` (Subjects), `hotels` (Entities), `financial` (Series) or
`real-estate` (Transactions). A workflow's `dataset.dashboard.preset` wins; otherwise daph infers it from the dataset's
fields and shape. The dashboard header shows the preset and, when it was inferred, a link to lock it in in the workflow
settings.

Every dashboard gets the same drill context: the selected workflows, range, entity and other filters live in the URL
(`workspaces/shared/drill-context.ts`), so a link or a Back step restores the same view.

## The Monitoring dashboard

`workspaces/monitoring/monitoring-dashboard.ts` is the dashboard for timed event workflows. Top to bottom:

- **Breadcrumb and history.** The current workspace, entity and time; back, forward and reset.
- **Workflow filter.** A saved group or the workflow picker narrows every panel below.
- **Verdict and KPI ribbon.** A sentence on whether the selected workflows need a look, then clickable KPI chips
  (events against their usual day, sources, flows and runs). The signals and their thresholds are in
  [attention.md](attention.md).
- **Multi-signal timeline.** One bar chart over the range; drag to zoom, click a bucket to slice every panel. A
  linear/log switch changes the scale.
- **Entity fleet.** One card per terminal/source with a sparkline, its state (alert, watch, quiet, normal) and the
  latest events. Search and the state pills narrow it; clicking a card isolates that entity.
- **Facets.** Adaptive value and rule facets for the workflows, so a click adds a filter chip.
- **Flows.** Rule cards, outcome counts and durations over time, and the slowest terminals
  ([rules.md](rules.md)).
- **Matching records.** The rows table and the row drawer, filtered by everything above.

## The Workbench

`workspaces/workspace-workbench.ts` hosts `graphs/query-workbench.ts` for one workflow at a time (a selector appears
when the workspace has several). The analyzer is deliberately small and direct:

- **Metric and aggregation.** Pick a measure (`graphs/measures.ts` lists the dataset's fields) and an aggregation:
  average, sum, min, max, p50, p90, first, last or count.
- **Group by.** Nothing for one KPI, one dimension for bars/table/grid, or two dimensions for the grid.
- **Visualization.** Auto picks a line chart for time series, a grid for two dimensions, bars or a table otherwise.
  Table is always available. Click a bar (or drag a range on the line chart) to narrow to that value or window.
- **Filters.** A chip strip with equality, inequality, contains, numeric range, empty and present tests. Clear all
  removes them together.
- **URL state.** The metric, aggregation, dimensions and filters live in the URL, so Back, Forward and a shared link
  restore the same view; the matching records below follow the same range and equality filters.
- **Pin.** The current view becomes a dashboard tile (`dashboards/pin.ts`).
- **Insights.** A short list of statements derived from the answer (`deriveInsights` in `graphs/query-model.ts`).

Under it, **Matching records** is the `RowsTable` for the same range and filters, with a raw-text search and the row
drawer. A row opens in the drawer; its attributes can filter the table or the analyzer.

## The other dashboards

- **Schools** (`workspaces/schools/`): subject-linked records and measurements. Performance and cohort distribution,
  safety and incidents, factor impact, the priority watchlist, the subject directory, and the Compare panel
  ([subjects.md](subjects.md)).
- **Hotels** (`workspaces/hotels/`): revenue trend, income-statement waterfall, entity performance and snapshots.
- **Financial** (`workspaces/financial/`): candlesticks, a market screener, session heatmap and the largest moves.
- **Real estate** (`workspaces/real-estate/`): market trend, median price by type and tenure, and the sales registry.

The presets share `charts/`, `workspaces/shared/` (breadcrumb, KPI ribbon, facet panel, group filter, drills) and the
same URL state. They differ in which measures and breakdowns they consider meaningful.

## Custom boards

`/dashboards` is separate from workspaces: a custom dashboard holds tiles from any workflow, shared with other users.
See [dashboards.md](dashboards.md).
