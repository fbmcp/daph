# Data flow: one click, end to end

This follows one action through daph: on the default Graphs view (all workflows, 30 days), the user clicks the bar for
1 December 2026. The browser window is 1440 px wide. The portal talks to a real fbmcp-c.

## What comes in, what goes out

- **In:** a click on a canvas, the URL, and JSON answers from fbmcp-c's `/api/v1/`.
- **Out:** a new URL, HTTP GET requests with a bearer token, and pixels on canvases and in the DOM.

```
click ─► TimeChart ─► GraphsPage.drill ─► Router (URL) ─► input signals ─► range / daily
                                                                         │
                        ┌────────────────────────────────────────────────┤
                        ▼                                                ▼
           histogram + ranking resources                           RowsTable
                        │                                                │
                  DataService (LRU cache) ──miss──► generated client ──► HttpClient(fetch) ─► OIDC interceptor ─► fbmcp-c
                        │                                                │
                 typed arrays ─► histogramChart ─► chart signal ─► uPlot  rows ─► table; /rows/attrs ─► attribute chips
```

## Stages

**1. The click becomes a bucket.** The 30-day chart has one bar per UTC day. uPlot's overlay click handler
(`src/app/charts/time-chart.ts:250`) turns the click position into a bucket index and emits
`bucketClick` with `{ from: 1796083200, to: 1796169600 }` (the start and end of 2026-12-01 in epoch seconds).
A move of more than 3 px between mouse down and up counts as a drag instead.

**2. The bucket becomes a URL.** `GraphsPage.drill` → `zoom` (`graphs-page.ts:1244`) clamps the range to the current
view and navigates, merging into the query:

```
/graphs?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z
```

The view state lives only here. `NavHistory` records the step, so Back returns to 30 days.

**3. The URL becomes signals.** The router binds `from` and `to` to the page's inputs. `range` becomes
`{ from: 1796083200, to: 1796169600 }` (`view.ts:29`). The range is one day, under `DAILY_FROM` (3 days), so `daily`
turns false. The summary resources (`totals`, `terminalTotals`) get `undefined` params and stay idle. The `histogram`
and `ranking` resources get new params and load.

**4. The page asks for aggregates.** No workflow is picked, so one request splits by workflow
(`graphs-page.ts:910`). `Buckets` is `bucketsFor(1440)` = round((1440 − 420) / 6) = 170 (`graphs-page.ts:1313`).

```
GET /api/v1/rows/histogram?From=2026-12-01T00:00:00Z&To=2026-12-02T00:00:00Z&Buckets=170&By=workflow&MaxSeries=8
Authorization: Bearer eyJ…
```

`DataService.histogram` (`core/data.ts:78`) looks up the key `hist:{"From":…,"Buckets":170,…}` in its cache.
On a miss it calls the generated client. The OIDC interceptor adds the token because the URL is under
`secureRoutes`. At the same time the ranking asks for one bucket split by terminal:
`…&Buckets=1&By=terminal&MaxSeries=20`.

**5. fbmcp-c counts.** It picks the narrowest width from its fixed ladder that fits 86,400 s into at most 170 buckets:
600 s, so 144 buckets of 10 minutes. It counts from its per-minute rollups and does not read the rows
(`fbmcp-c/src/Fbmcp.Api.Core/Search/RowHistogramService.cs`). The answer is a few hundred numbers:

```json
{
  "start": "2026-12-01T00:00:00Z",
  "bucketSeconds": 600,
  "buckets": 144,
  "total": 51234,
  "series": [
    { "key": "network-timeouts", "total": 22410, "counts": [118, 121, 97, …] },
    { "key": "atm-errors",       "total": 18960, "counts": [95, 88, 102, …] },
    { "key": "printer-faults",   "total": 9864,  "counts": [41, 39, 44, …] }
  ]
}
```

**6. JSON becomes typed arrays.** `toHistogram` (`data.ts:116`) builds `x` (144 bucket starts) and each series'
`counts` as `Float64Array`. `histogramChart` (`view.ts:71`) turns it into chart data. The page gives each workflow
its stable color token (`graphs-page.ts:995`).

**7. Data becomes pixels.** `TimeChart`'s effect (`time-chart.ts:103`) compares a structure key (labels, colors,
scale, bucket width). The width changed from 1 day to 10 minutes, so it builds a new uPlot; otherwise it would only
call `setData`. The bars are drawn on one canvas. The headline numbers, legend, ranking and the "10 min buckets" label
update from the same signals.

**8. The rows follow.** `RowsTable` gets the new `from` and `to`, goes back to page 1 and loads:

```
GET /api/v1/rows?From=2026-12-01T00:00:00Z&To=2026-12-02T00:00:00Z&Page=1&PageSize=50
```

It shows 50 rows. The value chart's attribute chips come from elsewhere: `GET /api/v1/rows/attrs?From=…&To=…`
(per shown workflow) lists the numeric attributes of the whole range with their counts and spans, from fbmcp-c's
per-minute rollups. The page merges the lists into one chip per attribute.

## The next steps down

- Click a 10-minute bar: the range becomes 10 minutes, fbmcp-c answers with 5-second buckets, and so on.
- Click a row: `row=<id>` is added to the URL and `GET /api/v1/rows/{id}` fills the drawer.
- Click Chart next to a number: `attr=<name>` is added and `GET /api/v1/rows/series?Attr=<name>&Buckets=…`
  draws an average line in a min–max band.
- Click a category value: `cat=<name>:<value>` is added, and the rows reload with `Attrs={"<name>":"<value>"}`.
  The Categories panel itself reads `GET /api/v1/categories` (the ranking) and, for 3 days or more,
  `GET /api/v1/categories/totals?By=day` (the daily bars). Both count per UTC day, so a one-day view ranks the
  whole of 1 December.

## What came before the click

The 30-day view came from summaries, not rows: one `GET /api/v1/summaries/totals?Workflow=<id>&From=…&To=…&By=day`
per workflow, plus `By=terminal` for the ranking. `dailyChart` (`view.ts:49`) puts each workflow's daily `matched`
into 30 buckets. Summary rows with no `day` ("checked, nothing found") are skipped.
