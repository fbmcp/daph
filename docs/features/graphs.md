# Graphs: the drill-down

The Graphs page (`src/app/graphs/graphs-page.ts`) shows how many rows the workflows matched over time. You start at
30 days and click down to single rows. Everything on the page follows the URL.

## What is on the page

- **Matches over time.** Bars, one color per workflow. The color of a workflow stays the same when others are hidden
  (`graphs-page.ts:814`). Linear scale stacks the bars, and every non-zero workflow keeps at least 4 px so small ones stay
  visible (`charts/bars.ts:18`). Log scale puts them side by side.
- **Headline numbers.** Total matches, peak per bucket (and when), terminals with matches, and the data source in use
  (summaries or row histogram).
- **Terminals ranked by matches.** Click one to filter by it.
- **Values.** A numeric attribute over time, as an average line in a min–max band. Numeric attributes found in the
  first page of rows are offered as chips (`view.ts:227`); any name can be typed.
- **Rows.** The matched rows of the current view, see below.

## Drill-down levels

| Range on screen | Source | Request |
|---|---|---|
| 3 days or more (presets 7d, 30d, 90d) | Summaries, one number per workflow and UTC day | `GET /api/v1/summaries/totals?Workflow=…&By=day` per workflow; `By=terminal` for the ranking |
| Less than 3 days (preset 24h, or zoomed in) | Row histogram | `GET /api/v1/rows/histogram?Buckets=…&By=workflow&MaxSeries=8` |
| The current view | Rows, page by page | `GET /api/v1/rows?Page=…&PageSize=…` |
| One row | The row | `GET /api/v1/rows/{id}` |
| A numeric attribute | Value series | `GET /api/v1/rows/series?Attr=…&Buckets=…` |

The 3-day threshold is `DAILY_FROM` (`view.ts:21`). Daily ranges snap to whole UTC days (`view.ts:41`).

## Moving around

| Action | Effect |
|---|---|
| Click a bar | Its bucket becomes the range. A day opens its smaller buckets, and so on down to seconds. |
| Drag across a chart | That range. |
| Zoom out | A range three times as wide around the same middle; 90 days or more ending now becomes the 90d preset (`graphs-page.ts:1257`). |
| Click a workflow in the legend | Hide or show it. Hiding the last one, or showing all, goes back to "all workflows" (`view.ts:133`). |
| Click a terminal in the ranking or the row drawer | Filter by that terminal. |
| Pick dates | A custom UTC day range. |
| Back, Forward, Reset | Step through views; Reset goes to all workflows and 30 days, and can be undone with Back. |
| Live switch | Shown when the view reaches the present. See [live-updates.md](live-updates.md). |

When a preset ending now has no data (for example, old logs), the page jumps once to the latest days that have data
(`graphs-page.ts:1104`, `view.ts:181`).

## The URL

Example: `/graphs?wf=atm-errors,printer-faults&t=T-007&from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&row=123&attr=duration_ms&scale=log`

| Parameter | Meaning |
|---|---|
| `wf` | Comma-separated workflow ids. Empty means all. |
| `t` | Terminal filter. |
| `from`, `to` | A fixed UTC range (ISO 8601). Without them, `range` decides. |
| `range` | Preset `24h`, `7d`, `90d` (30d is the default and is left out). |
| `row` | The open row. |
| `attr` | The numeric attribute being charted. |
| `scale` | `log` for a log y axis. |
| `live` | `off` to stop live refresh. |

## Rows table

`rows-table.ts` lists the rows of the current view, newest first, in pages of 25, 50 or 100 (default 50). It has its own
filters on top of the page's: workflow, terminal, one UTC date, and free text (sent as `Text`). Text and terminal input
wait 250 ms before they reload. Each row shows its time, terminal, workflow, a level badge and the message, picked from
common keys such as `level`/`severity` and `msg`/`message` (`view.ts:308`). A Raw switch shows the original line, and a
button copies it.

## Row drawer

`row-drawer.ts` opens when `row` is in the URL. It shows the raw line, time, terminal, workflow and revision, archive,
file and line, and every attribute. Numbers, and text that reads as a number, get a Chart button that sets `attr`.
Escape or a click outside closes it.
