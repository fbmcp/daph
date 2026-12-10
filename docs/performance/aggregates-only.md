# Charts get aggregates, never rows

fbmcp-c can hold millions of matched rows. daph stays fast because the browser never receives them for a chart.
Every chart is drawn from a few hundred numbers that fbmcp-c computes.

## The rule

| Chart                            | Source                                                   | Numbers received                                            |
| -------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------- |
| Matches, range of 3 days or more | `GET /summaries/totals?By=day`, one request per workflow | days × workflows (90 × 3 = 270 for 90 days and 3 workflows) |
| Matches, shorter range           | `GET /rows/histogram`                                    | at most 400 buckets × at most 8 series                      |
| Terminal ranking, shorter range  | `GET /rows/histogram?Buckets=1&By=terminal&MaxSeries=20` | at most 20                                                  |

Rows are read only for the rows table, one page at a time (25, 50 or 100), and for one opened row.

## Why the switch at 3 days

Summaries are written by fbmcp-w per terminal and UTC day (its default `summary.groupBy` is `["terminal", "day"]`), so they cannot split a day. Below 3 days the page switches
to the row histogram, which fbmcp-c counts at any width from 1 second up (`graphs/view.ts`, `workspaces/monitoring/monitoring-dashboard.ts`).
Above it, summaries are cheaper still: fbmcp-c sums summary rows that are already grouped per terminal and day.

## Buckets follow the screen

The page asks for about one bucket per 6 px of chart, with a floor and a ceiling (the bucket choice is in
`graphs/view.ts` and `workspaces/monitoring/monitoring-dashboard.ts`). More numbers than pixels would add nothing to
the picture.

fbmcp-c turns the requested count into a bucket width from a fixed ladder (1 s, 2 s, 5 s, … 1 day, 2 days, 7 days)
aligned to the Unix epoch. So bucket edges do not move when the user pans or returns, and the same request repeats
exactly. See [caching.md](caching.md).

## Small series stay visible

In a stacked bar, a workflow with 3 matches next to one with 30,000 would be less than a pixel. `stackedSegments`
(`charts/bars.ts:18`) gives each non-zero series at least 4 CSS px and shares the rest of the bar by count, keeping the
total height exact. The log scale shows bars side by side instead, so orders of magnitude compare directly.

## Adding a chart

A new chart follows the same rule. If fbmcp-c has no aggregate for it, the aggregate is added to fbmcp-c first, then
`npm run api` regenerates the client.
