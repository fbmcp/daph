# Data flow: one click, end to end

This follows one action through daph: on the Monitoring dashboard (all workflows, 30 days), the user clicks the bar
for 1 December.

```
click ─► time chart ─► dashboard ─► URL drill state ─► range
                                                        │
                          ┌─────────────────────────────┴──────────────┐
                          ▼                                            ▼
                 summary / histogram reads                     records table
                          │                                            │
                 aggregate cache ──miss──► API client ──► fbmcp-c      │
                          │                                            │
                 typed arrays ─► chart data ─► uPlot                  rows
```

## Stages

1. **The click becomes a bucket.** The chart turns the click position into a bucket, here one UTC day.
2. **The bucket becomes a URL.** The dashboard narrows its scope and writes the range to the URL, keeping the selected
   workflows, entity and filters. Back returns to 30 days.
3. **The URL becomes signals.** The dashboard derives the range and workflow set from the URL. A one-day range uses
   the row histogram; longer ranges use daily summaries.
4. **The page asks for aggregates.** With no workflow picked, one request splits by workflow. fbmcp-c returns a few
   hundred numbers per series, never rows.
5. **JSON becomes typed arrays.** The chart data is built as typed arrays in the workflows' stable colors.
6. **Data becomes pixels.** If only the values changed, the chart updates in place. A changed shape builds a new
   chart.
7. **The records follow.** The records table reloads at page 1 with the same range and filters.

## Going further down

- Click a bar in a narrower range: the range narrows again and fbmcp-c answers with smaller buckets.
- Click a fleet card: every panel narrows to that entity.
- Click a facet: the records reload with that filter.
- Click a rule or an outcome: the Flows section opens those instances.
- Click a row: the drawer loads that row in full.

## The Workbench

The Workbench asks for a query instead of a dashboard slice: metric, aggregation, one or two dimensions and filters.
It reads the answer directly and shapes it into a line chart, a grid, a ranking or a table. The matching records under
it load one page at a time.
