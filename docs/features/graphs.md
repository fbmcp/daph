# Graphs: the drill-down

The Graphs page (`src/app/graphs/graphs-page.ts`) shows how many rows the workflows matched over time. You start at
30 days and click down to single rows. Everything on the page follows the URL.

## What is on the page

From top to bottom:

- **Filter bar.** Workflow, terminal, time range (24h, 7d, 30d, 90d or Custom UTC dates), row search and Reset. It
  stays at the top while you scroll (not on phones). Every active filter also shows as a chip that can be removed.
- **Headline numbers.** One row: total matches, terminals with matches, and the peak per bucket (and when).
- **Matches over time.** Bars, one color per workflow. The color of a workflow stays the same when others are hidden
  (`graphs-page.ts:628`). Linear scale stacks the bars, and every non-zero workflow keeps at least 4 px so small ones stay
  visible (`charts/bars.ts:18`). Log scale puts them side by side.

Below the chart, three tabs (`tab` in the URL):

- **Terminals** (the default). Ranked by matches: the top 10, "Show all", and a search box. Click one to filter by it;
  its rows open. Below 3 days only the biggest 19 are listed, the rest as "Other".
- **Categories.** The tab is offered only for workflows that count categories (a `categories` block in the workflow config,
  see fbmcp-w's `docs/features/categories.md`), or while a category is picked. A stacked bar chart of the top 8 values
  per UTC day, everything else as "Other", and the top 20 values ranked (`category-panel.ts`). Click a value to filter
  the rows by it; click it again to keep only the category name. Categories are counted per UTC day and not per
  terminal: a terminal filter does not narrow them, and below 3 days only the ranking shows (for the whole days the
  view touches). With several workflows selected, one list per workflow is merged and ranked again
  (`view.ts:209`, `view.ts:238`).
- **Rows.** The matched rows of the current view, see below.

## Drill-down levels

| Range on screen | Source | Request |
|---|---|---|
| 3 days or more (presets 7d, 30d, 90d) | Summaries, one number per workflow and UTC day | `GET /api/v1/summaries/totals?Workflow=…&By=day` per workflow; `By=terminal` for the ranking |
| Less than 3 days (preset 24h, or zoomed in) | Row histogram | `GET /api/v1/rows/histogram?Buckets=…&By=workflow&MaxSeries=8` |
| The current view | Rows, page by page | `GET /api/v1/rows?Page=…&PageSize=…` |
| One row | The row | `GET /api/v1/rows/{id}` |
| Category ranking | Category counts | `GET /api/v1/categories?Name=…&Max=20` per shown workflow |
| Categories over time (3 days or more) | Category counts | `GET /api/v1/categories/totals?By=day&MaxSeries=8` per shown workflow |
| The rows of a category value | Rows | `GET /api/v1/rows?Attrs={"<name>":"<value>"}` |

The 3-day threshold is `DAILY_FROM` (`view.ts:26`). Daily ranges snap to whole UTC days (`view.ts:34`).

## Moving around

| Action | Effect |
|---|---|
| Click a bar | Its bucket becomes the range. A day opens its smaller buckets, and so on down to seconds. |
| Drag across a chart | That range. |
| Zoom out | A range three times as wide around the same middle; 90 days or more ending now becomes the 90d preset (`graphs-page.ts:1068`). |
| Click a workflow in the legend | Hide or show it. Hiding the last one, or showing all, goes back to "all workflows" (`view.ts:138`). |
| Click a terminal in the ranking or the row drawer | Filter by that terminal and open its rows. |
| Type a terminal in the filter bar | Filter by that terminal. |
| Click a category value | Filter the rows by it (`cat`) and open them. |
| Search rows | Rows holding that text (`q`). It does not narrow the charts. |
| Custom, then pick dates | A custom UTC day range. |
| Reset | All workflows, 30 days, no filters. The browser's Back undoes it, and steps through earlier views. |
| Live switch | Shown when the view reaches the present. See [live-updates.md](live-updates.md). |

When a preset ending now has no data (for example, old logs), the page jumps once to the latest days that have data
(`graphs-page.ts:903`, `view.ts:299`).

## The URL

Example: `/graphs?wf=atm-errors,printer-faults&t=T-007&from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&row=123&scale=log`

| Parameter | Meaning |
|---|---|
| `wf` | Comma-separated workflow ids. Empty means all. |
| `t` | Terminal filter. |
| `from`, `to` | A fixed UTC range (ISO 8601). Without them, `range` decides. |
| `range` | Preset `24h`, `7d`, `90d` (30d is the default and is left out). |
| `row` | The open row. |
| `q` | Row search text. |
| `tab` | The open tab: `categories` or `rows` (Terminals is the default and is left out). |
| `cat` | The category filter: `name` narrows the Categories panel to one category; `name:value` also filters the rows by that value. The first colon splits them (`view.ts:187`). |
| `scale` | `log` for a log y axis. |
| `live` | `off` to stop live refresh. |

## Rows table

`rows-table.ts` lists the rows of the current view, newest first, in pages of 25, 50 or 100 (default 50). It has no
filters of its own: the filter bar and a picked category value decide what it lists. The row search is sent as `Text`,
250 ms after typing pauses. fbmcp-c filters rows by one workflow at a time, so with several picked the rows come from
all workflows, and the tab says so. Each row shows its time, terminal, workflow, a level badge and the message, picked
from common keys such as `level`/`severity` and `msg`/`message` (`view.ts:384`). A Raw switch shows the original line,
and a button copies it. On narrow screens each row is a card, so nothing scrolls sideways.

## Row drawer

`row-drawer.ts` opens when `row` is in the URL. It shows the raw line, time, terminal, workflow and revision, archive,
file and line, and every attribute. Escape or a click outside closes it.
