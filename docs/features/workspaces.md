# Workspaces: dashboards and the Workbench

The portal opens on **Workspaces**: one card per workspace. A workspace is a set of workflows that describe the same
domain, grouped by `dataset.dashboard` or inferred from the dataset. Each card opens `/w/{slug}`.

A workspace has two views, switched in its header:

- **Dashboard**: built for the workspace's preset.
- **Workbench**: ad-hoc slicing and dicing, plus the matching records.

## Presets

The preset decides the dashboard: `monitoring`, `schools` (Subjects), `hotels` (Entities), `financial` (Series) or
`real-estate` (Transactions). A workflow's `dataset.dashboard.preset` wins; otherwise daph infers it from the dataset's
fields and shape.

Every dashboard keeps the selected workflows, range, entity and filters in the URL, so a link or a Back step restores
the same view.

## The Monitoring dashboard

For timed event workflows, top to bottom:

- **Breadcrumb and history.** The current workspace, entity and time; back, forward and reset.
- **Workflow filter.** A saved group or the workflow picker narrows every panel.
- **Verdict and KPI ribbon.** A sentence on whether the workflows need a look, then clickable KPI chips.
- **Timeline.** One bar chart over the range; drag to zoom, click a bucket to slice every panel.
- **Entity fleet.** One card per terminal or source with a sparkline, its state and its latest events. Click a card to
  isolate that entity.
- **Facets.** Value and rule facets; a click adds a filter chip.
- **Flows.** Rule cards, outcome counts, durations and the slowest terminals. See [rules.md](rules.md).
- **Matching records.** The rows table and the row drawer, filtered by everything above.

## The Workbench

The Workbench analyzes one workflow at a time:

- **Metric and aggregation.** A measure and an aggregation: average, sum, min, max, p50, p90, first, last or count.
- **Group by.** One dimension for bars, a table or a grid; two dimensions for a grid.
- **Visualization.** Auto picks a line chart for time series, a grid for two dimensions, bars or a table otherwise.
  Click a bar or drag on the line chart to narrow.
- **Filters.** Equality, inequality, contains, numeric range, empty and present tests.
- **URL state.** The metric, aggregation, dimensions and filters live in the URL.
- **Pin.** The current view becomes a dashboard tile.
- **Insights.** Short statements derived from the answer.

Under it, **Matching records** shows the same range and filters, with a text search and the row drawer.

## The other dashboards

- **Schools**: subject-linked records and measurements, cohorts, incidents, factor impact, a watchlist, a subject
  directory and Compare. See [subjects.md](subjects.md).
- **Hotels**: revenue trend, income-statement waterfall, entity performance and snapshots.
- **Financial**: candlesticks, a market screener, a session heatmap and the largest moves.
- **Real estate**: market trend, median price by type and tenure, and the sales registry.

The presets share the charts and the drill controls, and differ in which measures and breakdowns they consider
meaningful.

## Custom boards

`/dashboards` is separate from workspaces: a custom dashboard holds tiles from any workflow and can be shared. See
[dashboards.md](dashboards.md).
