# Explore: the drill-down

The Explore page (`src/app/graphs/graphs-page.ts`, route `/explore`) shows what the workflows found over time. You
start at 30 days and click down to single log lines. Everything on the page follows the URL. Old `/graphs` links
redirect to `/explore` with the same parameters (`app.routes.ts`).

## Words

Every screen uses the same words:

| Word | Means |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Events** | Log lines a workflow matched. Earlier called "matches". |
| **Flows** | One pass through a rule's steps, such as one request from start to end, with an outcome and a duration. Earlier called "instances", then "transactions". |
| **Sources** | The machines the archives came from (servers, devices, …). The API and the URL call them `terminal` (`t=`); only the words on screen say "source". |
| **Log lines** | The matched rows themselves. Earlier called "rows". |

## What is on the page

From top to bottom:

- **Filter bar.** Workflow, terminal, time range (24h, 7d, 30d, 90d or Custom UTC dates) and Reset. It stays at the
  top while you scroll (not on phones). The filters apply to both views.
- **Breadcrumb** (`crumbs` in `graphs/view.ts`). Where the drill-down is, one level per crumb: Overview › All
  workflows › workflow › (in Flows: rule › outcome) › source › category › Log lines › "search". Click a crumb to go
  back up to it: everything below it is dropped, and the time range stays. The last crumb is where you are.
- **Events | Flows.** Two views of the same filters. Each says what it answers ("How often it happened",
  "Did it work, and how fast"). Flows is dimmed when the shown workflows have no rules.

### Events (the default)

- **One sentence** instead of number cards: "5,448,547 events from 38 sources, 1.0× the 30 days before." (the exact
  percent is in the tooltip). With all workflows it says how many had times far above their usual, or names the one
  that did. A line under the chart says what one bar (or cell) is. The comparison is grey unless it passes the Overview's events thresholds (`compareToUsual`, `overview/attention.ts`):
  red at 2× or more, green at half or less, both by 100 events or more. The dashboard tiles and the Overview use the
  same rule, so color always means "look here".
- **The usual band** (`charts/usual.ts`). Behind one workflow's chart of days, a faint band marks the usual day: the
  middle half of the days shown (25th to 75th percentile), with a dashed line at their median drawn over the bars.
  A day far above the line is unusual at a glance; the tooltip says "Usually 171,680 (169,091–173,168)". The empty
  days before the first and after the last day with data are left out, and with fewer than 5 days there is no band.
  Percentiles, not the mean, so one spike in the range does not move it. Each small chart has its own band. There is
  none on a stack of workflows.
  Under 3 days the band follows the time of day: each bucket's band is the middle half of the same bucket on the 7
  days before (`usualOfEarlierDays`, one request per earlier day, same buckets as the chart), so the daily rhythm sits
  inside it. A day with no data at all is left out, and with fewer than 3 days of data there is no band. The Flows tab
  draws the same band behind the outcomes, for the total number of flows (per day on long ranges, per time of day on
  short ones). The band does not know weekdays: a Monday is compared with the 7 days before it.
- **The "⋯" menu** on the chart holds what is used less: zoom in, zoom out, move earlier or later, Linear | Log, and
  for several workflows "One chart each" | "Stacked in one chart". Click a bar to drill in and drag to zoom stay on the
  chart itself.
- **All workflows: a heatmap** (`graphs/heatmap.ts`, `graphs/workflow-heatmap.ts`). With no workflow picked (and
  more than one configured), Explore shows one thin row per workflow and one cell per bucket, instead of a chart per
  workflow. There is no "Events" number added across workflows, and the "⋯" menu has no Linear | Log or layout, because
  adding up different workflows means nothing.
  - A cell is that workflow's events against its own usual, never against the other workflows. For 3 days or more
    (one cell per day), the usual is the median day of the row, from its first to its last day with events (empty
    days before and after are time without data, not quiet days). Under 3 days, it is the same bucket the day before
    (or its busier neighbour), read with one more request for all workflows, so the daily rhythm does not look unusual.
  - Grey is as usual, darker with more events. Red is at least 2× the usual and 100 events more per day (scaled to
    the bucket, at least 5 under a day): the Overview's events thresholds. Empty is no events.
  - The most unusual rows come first, then by name. Each row ends with its events and "× before" (the period
    before, `compareToUsual`). With more than 8 workflows, a search box finds one.
  - Click a name to show only that workflow; click a cell to open that workflow at that time.
  - "Break down by" is hidden: the page says to pick a workflow first.
  - fbmcp-c is asked once for all workflows (`summaries/totals?By=workflow,day` or `rows/histogram?By=workflow&MaxSeries=200`), so no workflow is lumped
    into "Other".
- **Several picked workflows** (`wf=a,b`). **One chart each** (the default) draws one small chart per workflow, each with its
  own scale (`splitChart` in `graphs/view.ts`). Each small chart names its workflow, its events and its change on the
  period before. Click the name to show only that workflow; click a bar to open that workflow at that time.
- **Stacked in one chart** (`layout=stack`, in the "⋯" menu) puts the picked workflows in one chart, one color per workflow. Linear scale stacks the
  bars, and every non-zero workflow keeps at least 4 px so small ones stay visible (`charts/bars.ts:18`). Log scale
  puts them side by side. A workflow keeps its color in both layouts, and when others are hidden.
- **Break down by Sources | Categories**, and a "Log lines ›" link (`tab` in the URL). Categories only shows when
  the workflows count categories. With the log lines open, the list is replaced by a "Log lines" heading and the
  breadcrumb leads back.
  - **Sources** (the default). Each source has its events and "× before" (the same length of time just before,
    `compareToUsual`). Sources far above the period before come first, the furthest first (red bar and chip), then
    the rest by events: a list sorted only by size repeats "the busiest source is the busiest". The top 10, "Show
    all", and a search box. Click one to filter by it; its log lines open. Below 3 days only the biggest 19 are
    listed, the rest as "Other"; a source missing from the period before's top 20 gets no comparison rather than a
    false "new".
  - **Categories.** For workflows that count categories (a `categories` block in the workflow config, see fbmcp-w's
    `docs/features/categories.md`). A stacked bar chart of the top 8 values per UTC day, everything else as "Other",
    and the top 20 values ranked (`category-panel.ts`). Click a value to filter the log lines by it; click it again to
    keep only the category name. Categories are counted per UTC day and not per terminal: a terminal filter does not
    narrow them, and below 3 days only the ranking shows. With several workflows selected, fbmcp-c ranks them together in one list. When there are none, the choice is hidden; an old link to it says why and
    links to the workflow config.
  - **Log lines.** A search box (`q`; it filters only the log lines, not the charts), then the log lines of the
    current view, see below.

### Flows

The same shape as Events, with rules as the measure: a sentence, then the list of rules ranked by how much worse
they got than the period before; with a rule open, one chart (Outcomes, or Duration with p95 only by default),
"Break down by Outcomes | Sources", and "Flows ›" for the rule's flows. See [rules.md](rules.md). With no rules,
the view says what a rule is and links to the workflow config.

## Drill-down levels

| Range on screen | Source | Request |
| ------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 3 days or more (presets 7d, 30d, 90d) | Summaries, one number per workflow and UTC day | `GET /api/v1/summaries/totals?By=workflow,day` (all workflows in one request); `By=terminal` for the ranking |
| Less than 3 days (preset 24h, or zoomed in) | Row histogram | `GET /api/v1/rows/histogram?Buckets=…&By=workflow&MaxSeries=8` |
| The current view | Rows, page by page | `GET /api/v1/rows?Page=…&PageSize=…` |
| One row | The row | `GET /api/v1/rows/{id}` |
| Category ranking | Category counts | `GET /api/v1/categories?Name=…&Max=20` (the shown workflows in one request, `Workflow=a,b`) |
| Categories over time (3 days or more) | Category counts | `GET /api/v1/categories/totals?By=day&MaxSeries=8` (the shown workflows in one request) |
| The rows of a category value | Rows | `GET /api/v1/rows?Attrs={"<name>":"<value>"}` |
| Rules | Rule summaries and rollups | `GET /api/v1/rules`, `rules/totals`, `rules/histogram`, `rules/durations`; see [rules.md](rules.md) |
| The instances of a rule | Rule rows | `GET /api/v1/rows?Rule=…&Attrs={"outcome":"…"}` |

The 3-day threshold is `DAILY_FROM` (`view.ts:26`). Daily ranges snap to whole UTC days (`view.ts:34`).

## Moving around

| Action | Effect |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Click a bar | Its bucket becomes the range. A day opens its smaller buckets, and so on down to seconds. |
| Drag across a chart | That range. |
| Zoom out | A range three times as wide around the same middle; 90 days or more ending now becomes the 90d preset (`graphs-page.ts:1068`). |
| Click a workflow in the legend | Hide or show it. Hiding the last one, or showing all, goes back to "all workflows" (`view.ts:138`). |
| Click Events or Flows | Switch views. Going to Events drops the picked rule; Back brings it back. |
| Click a terminal in the ranking or the drawer | Filter by that terminal. In Events, its log lines open. |
| Type a terminal in the filter bar | Filter by that terminal. |
| Click a category value | Filter the log lines by it (`cat`) and open them. |
| Click a rule in Flows | Open that rule (`rule`). |
| Click an outcome or a source in Flows, or "Flows ›" | Open the rule's flows (`tab=rows`), of that outcome (`outcome`) or source (`t`), and scroll to them. |
| Click a crumb | Back up to that level: the filters below it go, the time range stays. |
| Search log lines (with the log lines open) | Log lines holding that text (`q`). It does not narrow the charts. |
| Custom, then pick dates | A custom UTC day range. While one is on (picked, zoomed or pinned), Custom is highlighted and the range shows next to it: the two days, or the exact times after a zoom under a day ("4 Dec 2026 06:00 – 18:00 UTC", click it to pick days). |
| Reset | Events, all workflows, 30 days, no filters. The browser's Back undoes it, and steps through earlier views. |
| Live switch | Shown when the view reaches the present. See [live-updates.md](live-updates.md). |

Explore never changes the time on its own. When the shown time has no events at all (for example, old logs), a notice
under the views says so and where the newest data is: "No events in the last 90 days. The newest data is from 15 May
2025." Its button shows the same length of time up to that day, as a custom range (`olderWindow` in `graphs-page.ts`,
`latestWindow` in `view.ts`).

## The URL

Example: `/explore?wf=atm-errors,printer-faults&t=T-007&from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&row=123&scale=log`

| Parameter | Meaning |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wf` | Comma-separated workflow ids. Empty means all. |
| `t` | Terminal filter. |
| `from`, `to` | A fixed UTC range (ISO 8601). Without them, `range` decides. |
| `range` | Preset `24h`, `7d`, `90d` (30d is the default and is left out). |
| `view` | `flows` for the Flows view (Events is the default and is left out). An old link with `tab=rules`, or `tab=rows` with a `rule`, opens Flows. |
| `row` | The open log line or flow. |
| `q` | Log line search text. |
| `tab` | What is open under the chart: in Events `categories`, or `rows` for the log lines (Sources is the default and is left out); in Flows `rows` for the rule's flows. Switching views drops it. |
| `cat` | The category filter: `name` narrows the Categories panel to one category; `name:value` also filters the log lines by that value. The first colon splits them (`view.ts:187`). |
| `rule` | The open rule in Flows, `<workflow>:<name>`. See [rules.md](rules.md). |
| `outcome` | An outcome of the rule's flows, for the list under the charts. |
| `measure` | `duration` for the Flows chart of durations; outcomes are the default and are left out. |
| `scale` | `log` for a log y axis. |
| `layout` | `stack` for one stacked chart of several workflows; one chart per workflow otherwise. |
| `live` | `off` to stop live refresh. |

## Log lines table

`rows-table.ts` lists the log lines of the current view, newest first, in pages of 25, 50 or 100 (default 50). It has
no filters of its own: the filter bar, a picked category value and the search box above it decide what it lists. The
search is sent as `Text`, 250 ms after typing pauses. fbmcp-c filters rows by one workflow at a time, so with several
picked the log lines come from all workflows, and the tab says so. Each line shows its time, terminal, workflow, a
level badge and the message, picked from common keys such as `level`/`severity` and `msg`/`message` (`view.ts`). A
Raw switch shows the original line, and a button copies it. On narrow screens each line is a card, so nothing scrolls
sideways.

In Flows the same table lists the open rule's flows (sent as `Rule`): start, terminal, workflow, outcome
and duration, with the failed step and the captured values as details.

## Drawer

`row-drawer.ts` opens when `row` is in the URL. It shows the raw line, time, terminal, workflow and revision, archive,
file and line, and every attribute. Escape or a click outside closes it. For a flow it also shows the outcome
and a timeline of its steps ([rules.md](rules.md)).
