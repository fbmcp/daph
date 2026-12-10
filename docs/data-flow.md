# Data flow: one click, end to end

This follows one action through daph: on the Monitoring dashboard (all workflows, 30 days), the user clicks the bar
for 1 December 2026. The browser window is 1440 px wide. The portal talks to a real fbmcp-c.

## What comes in, what goes out

- **In:** a click on a canvas, the URL, and JSON answers from fbmcp-c's `/api/v1/`.
- **Out:** a new URL, HTTP GET requests with a bearer token, and pixels on canvases and in the DOM.

```
click ─► TimeChart ─► MonitoringDashboard ─► DrillContext (URL) ─► range
                                                                  │
                        ┌─────────────────────────────────────────┤
                        ▼                                         ▼
              summaries / histogram resources                 RowsTable
                        │                                         │
                  DataService (LRU cache) ──miss──► generated client ──► HttpClient(fetch) ──► OIDC interceptor ──► fbmcp-c
                        │                                         │
                 typed arrays ─► chart data ─► chart signal ─► uPlot   rows ─► table
```

## Stages

**1. The click becomes a bucket.** The 30-day chart has one bar per UTC day. uPlot's overlay click handler
(`src/app/charts/time-chart.ts`) turns the click position into a bucket index and emits `bucketClick` with
`{ from: 1796083200, to: 1796169600 }` (the start and end of 2026-12-01 in epoch seconds). A move of more than 3 px
between mouse down and up counts as a drag instead.

**2. The bucket becomes a URL.** The dashboard narrows the drill state
(`workspaces/shared/drill-context.ts`) and writes it to the URL, merging the other parameters:

```
/w/monitoring?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z
```

The range, the selected workflows (`wf`), the entity (`t`), the facet filters (`f`) and the search (`q`) all live in
the URL. Each step is a browser history entry, so Back returns to 30 days.

**3. The URL becomes signals.** The router updates the drill state, and the dashboard derives the range and the
workflow set from it. The range is one day, under `DAILY_FROM` (3 days), so the daily summaries stay idle and the
histogram resource loads.

**4. The page asks for aggregates.** No workflow is picked, so one request splits by workflow. `Buckets` is chosen by
`bucketsFor(1440)` in `graphs/view.ts`.

```
GET /api/v1/rows/histogram?From=2026-12-01T00:00:00Z&To=2026-12-02T00:00:00Z&Buckets=144&By=workflow&MaxSeries=8
Authorization: Bearer eyJ…
```

`DataService.histogram` (`core/data.ts`) looks up the key in its cache. On a miss it calls the generated client. The
OIDC interceptor adds the token because the URL is under `secureRoutes`.

**5. fbmcp-c counts.** It picks the narrowest width from its fixed ladder that fits 86,400 s into at most 144 buckets,
then counts from its per-minute rollups and does not read the rows
(`fbmcp-c/src/Fbmcp.Api.Core/Search/RowHistogramService.cs`). The answer is a few hundred numbers:

```json
{
  "start": "2026-12-01T00:00:00Z",
  "bucketSeconds": 600,
  "buckets": 144,
  "total": 51234,
  "series": [
    { "key": "network-timeouts", "total": 22410, "counts": [118, 121, 97, …] },
    { "key": "monitoring-errors", "total": 18960, "counts": [95, 88, 102, …] },
    { "key": "printer-faults", "total": 9864, "counts": [41, 39, 44, …] }
  ]
}
```

**6. JSON becomes typed arrays.** `histogramChart` (`graphs/view.ts`) builds `x` (bucket starts) and each series'
`counts` as `Float64Array`. The dashboard gives each workflow its stable color token.

**7. Data becomes pixels.** `TimeChart`'s effect compares a structure key (labels, colors, scale, bucket width). The
width changed from 1 day to 10 minutes, so it builds a new uPlot; otherwise it would only call `setData`. The verdict,
KPI ribbon, fleet cards, facets and the "10 min buckets" label update from the same signals.

**8. The records follow.** `RowsTable` gets the new `from`, `to` and filters, goes back to page 1 and loads:

```
GET /api/v1/rows?From=2026-12-01T00:00:00Z&To=2026-12-02T00:00:00Z&Page=1&PageSize=50
```

It shows 50 rows.

## The next steps down

- Click a 10-minute bar: the range becomes 10 minutes, fbmcp-c answers with 5-second buckets, and so on.
- Click a fleet card: `t=<terminal>` is added and every panel narrows to that entity.
- Click a facet: `f=...` is added and the records reload with that filter.
- Click a rule or outcome: the Flows section opens those instances and the records switch to rule rows.
- Click a row: `row=<id>` is added to the URL and `GET /api/v1/rows/{id}` fills the drawer.

## The Workbench

The Workbench (`/w/{slug}/workbench`) does the same kind of reads but asks for a query instead of a dashboard slice:
`QueryWorkbench` builds a `QueryRequestDto` (metric, aggregation, one or two dimensions, filters) in
`graphs/query-model.ts`, calls `queryAnalytics` (`GET /api/v1/query`) directly, and shapes the answer into a line
chart, a grid, a ranking or a table. The matching records under it use `searchRows` and `getRow`, one page at a time.
