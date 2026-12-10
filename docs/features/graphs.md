# Explore: the drill-down

The Explore page (`src/app/graphs/graphs-page.ts`, route `/explore`) shows what the workflows found over time. You
start at 30 days and click down to single records. Everything on the page follows the URL. Old `/graphs` links
redirect to `/explore` with the same parameters (`app.routes.ts`).

## Words

Every screen uses the same words:

| Word          | Means                                                                                                                                                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Events**    | Records a workflow matched. Earlier called "matches".                                                                                                                                                                                                                   |
| **Flows**     | One pass through a rule's steps, such as one request from start to end, with an outcome and a duration. Earlier called "instances", then "transactions".                                                                                                                  |
| **Sources**   | The machines the archives came from (servers, devices, …). The API and the URL call them `terminal` (`t=`); only the words on screen say "source". A workflow's `dataset.source.label` renames it (for example "Workbook"), when every shown workflow has the same label. |
| **Records** | The matched rows themselves. Earlier called "rows".                                                                                                                                                                                                                       |

## What is on the page

From top to bottom:

- **Scope bar.** Explore has no filter bar of its own. Time, workflows, source and conditions are set in the bar under
  the top navigation (see [filters.md](filters.md)). Under the page title a slim line shows where you are (the
  breadcrumb below), a chip for a zoomed range ("10 Dec 08:00 – 09:00 ✕", click it to go back to the time picked in the
  top bar) and Reset. The filters apply to every view.
  - **The workflow picker** (`ui/workflow-picker.ts`, also on Fleet) has a checkbox per workflow and
    "All workflows". Tick any set; "only" next to a name keeps just that one. Unticking one from "all" keeps the
    others; unticking the last one, or ticking every one, is all workflows again (`togglePick`). Unticking "All
    workflows" leaves only the first workflow ticked (`toggleAll`); ticking it again is all workflows. The button says
    "All workflows", the workflow's name, or "3 workflows" (the names are in its tooltip). With more than 8
    workflows it has a search box. The picked set is `wf=a,b` in the URL; picking resets a zoomed range.
  - **Workflow groups** (`core/workflow-groups.ts`, `core/workflow-group-store.ts`). A user can name a set of
    workflows, such as "Hardware errors". The picker lists the groups above the workflows. Ticking a group ticks all
    its workflows (half-ticked when only some are on), and "only" keeps just the group. With 2 to 20 workflows
    picked and no group matching them, "Save these N as a group…" asks for a name; "edit" on a group renames it,
    deletes it, or replaces its workflows with the ones picked now. When the picked workflows are exactly a group,
    the button shows the group's name. A group is only a label for the view: the URL still says `wf=a,b`, so a shared
    link works for someone without the group. Groups are each user's own, saved in fbmcp-c
    (`GET`/`PUT /api/v1/workflow-groups`, fbmcp-c's `docs/features/workflow-groups.md`), and every picker (Explore,
    Fleet, dashboards) shows the same ones. A group's workflow that no longer exists is left out.
- **Filters.** The bar under the top navigation (time, workflows, source, conditions, saved filters) writes the same
  `range`, `from`, `to`, `wf` and `t` keys and a `where` key. See [filters.md](filters.md).
- **Breadcrumb** (`crumbs` in `graphs/view.ts`). Where the drill-down is, one level per crumb: Overview › All
  workflows › workflow › (in Flows: rule › outcome) › source › category › Records › "search". Click a crumb to go
  back up to it: everything below it is dropped, and the time range stays. The last crumb is where you are.
- **Events and Flows.** Events counts how often it happened; Flows tells whether it worked and how fast. You do not
  pick between them up front: a workflow with rules has a **Rules** option in "Break down by" (`tab=rule`) that lists
  its rules worst first, with failure rate and p95 against before, and a click on a rule opens its flows (`view=flows`).
  The "Events | Flows" tab strip only shows while Flows or Slice is open, so you can go back. A workflow that holds a
  dataset has "Summary & Rows | Analyze" instead.
- **Slice** (`view=analyze`, `graphs/query-workbench.ts`). Grouping by two fields, picking a measure and its
  aggregation, linked fields across workflows, insights and pinning a `query` tile. It is not a top-level tab: the
  "Slice by two fields ›" link in the "Break down by" bar opens it with the breakdown on screen as its first field, and
  a "Slice" tab shows beside Events and Flows while it is open.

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
  - Only workflows that hold events get a row. Records and measurements (a subject file, scores) have no usual
    day, so they are not drawn: they show as **Datasets** cards under the heatmap (`graphs/dataset-cards.ts`), with
    their kind and row count, and a click opens the workflow's own analysis. An exported events workflow (incidents)
    keeps its row, and is never called unusual.
  - "Break down by" is hidden: the page says to pick a workflow first.
  - fbmcp-c is asked once for all workflows (`summaries/totals?By=workflow,day` or `rows/histogram?By=workflow&MaxSeries=200`), so no workflow is lumped
    into "Other".
- **Several picked workflows** (`wf=a,b`). **One chart each** (the default) draws one small chart per workflow, each with its
  own scale (`splitChart` in `graphs/view.ts`). Each small chart names its workflow, its events and its change on the
  period before. Click the name to show only that workflow; click a bar to open that workflow at that time. Hovering
  one small chart shows the same time on all of them (uPlot's cursor sync, `syncKey` on `TimeChart`).
- **How they relate** (`graphs/together-panel.ts`, pure parts in `graphs/correlate.ts`). With exactly two workflows
  picked, a panel under the chart says how they are linked; with more, the page asks to pick two. See
  [Linking workflows](#linking-workflows).
- **Stacked in one chart** (`layout=stack`, in the "⋯" menu) puts the picked workflows in one chart, one color per workflow. Linear scale stacks the
  bars, and every non-zero workflow keeps at least 4 px so small ones stay visible (`charts/bars.ts:18`). Log scale
  puts them side by side. A workflow keeps its color in both layouts, and when others are hidden.
- **Break down by** one of Sources, Rules, Categories or a field of the dataset (`lens` options in `drill/lens.ts`; `tab` and
  `dim` in the URL), and a "Records ›" link. Categories only shows when the workflows count categories. A field
  (site, branch…) only shows when exactly one workflow is picked, because a field belongs to one dataset. A field's
  list has each value's rows, a "Before" chip (against the same number of days just before, the Overview's
  thresholds, red when far above) and its share. Click a value to add it as a `where` condition in the top bar and
  open its records. With the records open, the list is replaced by a "Records" heading and the
  breadcrumb leads back.
  - **Sources** (the default). Each source has its events and "× before" (the same length of time just before,
    `compareToUsual`). Sources far above the period before come first, the furthest first (red bar and chip), then
    the rest by events: a list sorted only by size repeats "the busiest source is the busiest". The top 10, "Show
    all", and a search box. Click one to filter by it; its records open. Below 3 days only the biggest 19 are
    listed, the rest as "Other"; a source missing from the period before's top 20 gets no comparison rather than a
    false "new".
  - **Categories.** For workflows that count categories (a `categories` block in the workflow config, see fbmcp-w's
    `docs/features/categories.md`). A stacked bar chart of the top 8 values per UTC day, plus the picked value
    when it is further down; the other values are left out, never added up as "Other". Below it, every value is
    ranked, 50 at a time with "Show more", and a search box finds a value (`category-panel.ts`). A category keeps
    every value it sees, so a ranking of thousands of values (a subject id, say) is normal. Click a value to filter the records by it; click it again to
    keep only the category name. Categories are counted per UTC day and not per terminal: a terminal filter does not
    narrow them, and below 3 days only the ranking shows. With several workflows selected, fbmcp-c ranks them together in one list. When there are none, the choice is hidden; an old link to it says why and
    links to the workflow config.
  - **Records.** A search box (`q`; it filters only the records, not the charts), then the records of the
    current view, see below.

### Records and measurements

Counting rows per day only means something for events. When no picked workflow holds events (`dataset.shape` is
`records` or `measurements`; `records` in `graphs-page.ts`, `noEvents` in `core/dataset.ts`), Explore shows the
workflow's views, then its panel (Breakdown for records, Measures for measurements), then a search box and the rows
table: no Events or Flows tabs and no "Events over time" chart. See fbmcp-w's `docs/features/datasets.md` for the
dataset section.

- **Compare.** With one workflow picked whose `dataset.subject` is shared by another workflow, the Compare panel of
  [subjects.md](subjects.md) opens here too, below the measures and above the rows, so "do subjects with more
  incidents have lower scores?" is asked where the data is.
- **Every row or a range.** Records and exported (snapshot) workflows are read whole (`everyRow`): no time range, and
  the table asks for rows without `From` and `To`, so rows with no time are listed too, with no time column (`untimed`
  in `rows-table.ts`). Appended measurements, such as sensor readings, keep the time range, and the panels and rows
  follow it.
- **Exported events.** A snapshot `events` workflow (such as site incidents) keeps the Events view, but with no range
  picked it opens on every day its data covers (`snapshotSpan`, `dataSpan` in `graphs/view.ts`), not on the last 30
  days: an export holds whatever dates it holds. The line under the title says "Every day of the export".
- **Words.** `dataset.labels` names the rows: "3,132 scores", "Scores over time", "Search incidents…". Without it
  the words are event and events; workflows with different labels together are rows (`rowWords` in `core/dataset.ts`).
- **The heatmap** of all workflows never calls a records, measurements or snapshot workflow unusual: it has no usual
  day (`untimedIds`).

With one snapshot workflow picked (`dataset.mode: snapshot`), the line under the title also says when its data was
last replaced and how many rows it has, from the workflow's `snapshot` (`snapshotLine` in `core/dataset.ts`). A run's
events show `snapshot.ended`: it replaced the earlier runs, or it was aborted and the last snapshot stays.

### Measures and Breakdown

With one workflow picked whose dataset has `measure` or `dimension` fields (`measured` in `graphs-page.ts`,
`hasMeasures` in `graphs/measures.ts`), Explore shows a panel of the numbers fbmcp-w added up per value
(`measures-panel.ts`, from fbmcp-c's `GET /api/v1/measures`; see fbmcp-c's `docs/features/measures.md`).

- **Breakdown** (records workflows, above the rows table). It shows how many rows each value of a field has, and its
  share of all rows. "By" offers every row, each dimension field, and the source (named by the dataset's source label).
- **Breakdown on events.** An `events` workflow whose dataset has `dimension` fields shows the same Breakdown on the
  Events view, over the UTC days of the range (`hasDimensions` in `graphs/measures.ts`). Workflows without dimensions,
  such as the monitoring ones, show nothing new.
- **Measures** (`measurements` workflows, above the rows table). It shows, per value, a measure's count, mean, min,
  median, 90th percentile, max, and the rows whose value is not a number. The panel covers the UTC days of the range.
  Picking a value opens its spread: one bar per value while there are at most 24 values, else equal bins, with the
  10th to 90th percentiles under it (`distributionBars` in `graphs/measures.ts`).
- **Every value** is listed, 50 a page, searchable, and sortable by clicking a column. Nothing is folded into "other".
- **Personal fields** are never offered, and fbmcp-c refuses them too.
- **Pin and Save to workflow.** Each panel can pin what it shows to a dashboard: the ranking as a `measures` tile, and
  for Measures the spread of the measure (of the picked value) as a `measureSpread` tile. "Save to workflow" keeps the
  same as one of the workflow's views.

### Views

A workflow's views are the charts saved in its config (`dataset.views`; fbmcp-c's `docs/features/configs.md`). With
one workflow picked that has views, Explore shows them in a row of tiles (`graphs/views-row.ts`): above the panels on
the Events view, over Explore's range, and first on records and measurements workflows, over every row (or the range,
for appended measurements). A `measures` view can draw `spread`: each value's average (or its agg) as a dot on a bar
from its 10th to its 90th percentile, which reads better than bars from zero for scores or scores.

- **Pin** copies a view onto a dashboard. The dashboard keeps its own copy; changing the view later does not change it. A pinned measure view has no range, so it reads every row and ignores the dashboard's time filter (it shows "Keeps every row"); records have no time, and a range would leave them out.
- **Rename, move left or right, and remove** change the workflow's config. Each change stores a new revision.
- **Save to workflow** adds a view. It is on dashboard tiles (the tile menu), on the assistant's proposed tiles, and on
  the Measures and Breakdown panels. Only charts of one workflow's data can be views; a tile of several workflows, or a
  status tile, says why it cannot be saved. The view drops the tile's workflow, range, terminal and comparison.
- **How a change is saved** (`core/workflow-views.ts`): the portal reads the latest config and its ETag, changes
  `dataset.views`, and stores it with `If-Match`. If someone saved in between (412), it reads it again and tries once
  more, then says the workflow kept changing. A config below `schemaVersion` 4 is refused with a message, at most 20
  views fit, and fbmcp-c's answer to a refused view is shown as it is. Saving needs the operator (or admin) role: viewers do not see Save to workflow, rename, move or remove (`core/me.ts`), and fbmcp-c refuses them anyway.

### Flows

The same shape as Events, with rules as the measure: a sentence, then the list of rules ranked by how much worse
they got than the period before; with a rule open, one chart (Outcomes, or Duration with p95 only by default),
"Break down by Outcomes | Sources", and "Flows ›" for the rule's flows. See [rules.md](rules.md). With no rules,
the view says what a rule is and links to the workflow config.

## Drill-down levels

| Range on screen                             | Source                                         | Request                                                                                                      |
| ------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 3 days or more (presets 7d, 30d, 90d)       | Summaries, one number per workflow and UTC day | `GET /api/v1/summaries/totals?By=workflow,day` (all workflows in one request); `By=terminal` for the ranking |
| Less than 3 days (preset 24h, or zoomed in) | Row histogram                                  | `GET /api/v1/rows/histogram?Buckets=…&By=workflow&MaxSeries=8`                                               |
| The current view                            | Rows, page by page                             | `GET /api/v1/rows?Page=…&PageSize=…`                                                                         |
| One row                                     | The row                                        | `GET /api/v1/rows/{id}`                                                                                      |
| Category ranking                            | Category counts                                | `GET /api/v1/categories?Name=…&Max=20` (the shown workflows in one request, `Workflow=a,b`)                  |
| Categories over time (3 days or more)       | Category counts                                | `GET /api/v1/categories/totals?By=day&MaxSeries=8` (the shown workflows in one request)                      |
| The rows of a category value                | Rows                                           | `GET /api/v1/rows?Attrs={"<name>":"<value>"}`                                                                |
| Rules                                       | Rule summaries and rollups                     | `GET /api/v1/rules`, `rules/totals`, `rules/histogram`, `rules/durations`; see [rules.md](rules.md)          |
| The instances of a rule                     | Rule rows                                      | `GET /api/v1/rows?Rule=…&Attrs={"outcome":"…"}`                                                              |

The 3-day threshold is `DAILY_FROM` (`view.ts:26`). Daily ranges snap to whole UTC days (`view.ts:34`).

## Moving around

| Action                                              | Effect                                                                                                                                                                                                                                       |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Click a bar                                         | Its bucket becomes the range. A day opens its smaller buckets, and so on down to seconds.                                                                                                                                                    |
| Drag across a chart                                 | That range.                                                                                                                                                                                                                                  |
| Zoom out                                            | A range three times as wide around the same middle; 90 days or more ending now becomes the 90d preset (`graphs-page.ts:1068`).                                                                                                               |
| Click a workflow in the legend                      | Hide or show it. Hiding the last one, or showing all, goes back to "all workflows" (`view.ts:138`).                                                                                                                                          |
| Click Events or Flows                               | Switch views. Going to Events drops the picked rule; Back brings it back.                                                                                                                                                                    |
| Click a terminal in the ranking or the drawer       | Filter by that terminal. In Events, its records open.                                                                                                                                                                                      |
| Type a terminal in the filter bar                   | Filter by that terminal.                                                                                                                                                                                                                     |
| Click a category value                              | Filter the records by it (`cat`) and open them.                                                                                                                                                                                            |
| Click a rule in Flows                               | Open that rule (`rule`).                                                                                                                                                                                                                     |
| Click an outcome or a source in Flows, or "Flows ›" | Open the rule's flows (`tab=rows`), of that outcome (`outcome`) or source (`t`), and scroll to them.                                                                                                                                         |
| Click a crumb                                       | Back up to that level: the filters below it go, the time range stays.                                                                                                                                                                        |
| Search records (with the records open)          | Records holding that text (`q`). It does not narrow the charts.                                                                                                                                                                            |
| Custom, then pick dates                             | A custom UTC day range. While one is on (picked, zoomed or pinned), Custom is highlighted and the range shows next to it: the two days, or the exact times after a zoom under a day ("4 Dec 2026 06:00 – 18:00 UTC", click it to pick days). |
| Reset                                               | Events, all workflows, 30 days, no filters. The browser's Back undoes it, and steps through earlier views.                                                                                                                                   |
| Live switch                                         | Shown when the view reaches the present. See [live-updates.md](live-updates.md).                                                                                                                                                             |

The presets (24 hours to 90 days) end at the newest ingested data: now while data comes in, else where the data ends
(`DataClock`, see [overview.md](overview.md#newest-data-not-the-clock)). So an archive of 2025 logs opens on its last
30 days, and the Live switch stays off. Panning and zooming out stop at the same point.

Explore never changes a picked time on its own. When the shown time has no events at all (for example, old logs), a notice
under the views says so and where the newest data is: "No events in the last 90 days. The newest data is from 15 May
2025." Its button shows the same length of time up to that day, as a custom range (`olderWindow` in `graphs-page.ts`,
`latestWindow` in `view.ts`).

## The URL

Example: `/explore?wf=monitoring-errors,printer-faults&t=T-007&from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&row=123&scale=log`

| Parameter    | Meaning                                                                                                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wf`         | Comma-separated workflow ids. Empty means all.                                                                                                                                              |
| `t`          | Terminal filter.                                                                                                                                                                            |
| `from`, `to` | A fixed UTC range (ISO 8601). Without them, `range` decides.                                                                                                                                |
| `range`      | Preset `24h`, `7d`, `90d` (30d is the default and is left out).                                                                                                                             |
| `view`       | `flows` for the Flows view (Events is the default and is left out). An old link with `tab=rules`, or `tab=rows` with a `rule`, opens Flows.                                                 |
| `row`        | The open record or flow.                                                                                                                                                                  |
| `q`          | Record search text.                                                                                                                                                                       |
| `tab`        | What is open under the chart: in Events `categories`, or `rows` for the records (Sources is the default and is left out); in Flows `rows` for the rule's flows. Switching views drops it. |
| `cat`        | The category filter: `name` narrows the Categories panel to one category; `name:value` also filters the records by that value. The first colon splits them (`view.ts:187`).               |
| `rule`       | The open rule in Flows, `<workflow>:<name>`. See [rules.md](rules.md).                                                                                                                      |
| `outcome`    | An outcome of the rule's flows, for the list under the charts.                                                                                                                              |
| `measure`    | `duration` for the Flows chart of durations; outcomes are the default and are left out.                                                                                                     |
| `scale`      | `log` for a log y axis.                                                                                                                                                                     |
| `layout`     | `stack` for one stacked chart of several workflows; one chart per workflow otherwise.                                                                                                       |
| `live`       | `off` to stop live refresh.                                                                                                                                                                 |

## Records table

`rows-table.ts` lists the records of the current view, newest first, in pages of 25, 50 or 100 (default 50). It has
no filters of its own: the filter bar, a picked category value and the search box above it decide what it lists. The
search is sent as `Text`, 250 ms after typing pauses. With several workflows picked, their records are listed
together, in time order (`Workflow=a,b`), so the lines of two workflows on one source can be read side by side. Each line shows its time, terminal, workflow, a
level badge and the message, picked from common keys such as `level`/`severity` and `msg`/`message` (`view.ts`). A
Raw switch shows the original line, and a button copies it. On narrow screens each line is a card, so nothing scrolls
sideways.

In Flows the same table lists the open rule's flows (sent as `Rule`): start, terminal, workflow, outcome
and duration, with the failed step and the captured values as details.

## Drawer

`row-drawer.ts` opens when `row` is in the URL. It shows the raw line, time, terminal, workflow and revision, archive,
file and line, and every attribute. Escape or a click outside closes it. Personal fields (`dataset.fields` role
`personal`) arrive from fbmcp-c already masked as `•••` for users who are not admins. The row's `masked` list names
them, and the drawer tags each one "personal" and says when the whole raw line was hidden. daph never masks or
unmasks anything itself, and masked attributes are not offered for related lines. For a flow it also shows the outcome
and a timeline of its steps ([rules.md](rules.md)).

Under the attributes, **Related lines in all workflows** lists the records of every workflow near this one in time
(±1, ±5 or ±30 minutes; ±5 by default), oldest first, with each line's time from this one. The line itself is marked.
Click a line to open it. The list is made of:

- **Same source** (the default): the lines of the line's source (`Terminal`), whatever their workflow.
- **Same `<attribute>`**: the lines of any source with the same value of one attribute (`Attrs={"txn":"T-77"}`), such
  as a transaction or session id. Only short text values are offered; numbers and long messages rarely name the same
  thing in two workflows (`linkableAttrs`).

fbmcp-c lists rows newest first, so the drawer asks for the window before and the window after the line separately,
and reads the last pages of the "after" window to get the lines nearest the line (`lastPages`). At most the 100
nearest on each side are shown. When the "after" window holds 10,000 lines or more (fbmcp-c's counting limit), it is
not listed, and the drawer asks for a shorter window. A line without a time has no related lines.

## Linking workflows

People often want to know whether two workflows are about the same thing: network timeouts and monitoring errors, say.
Explore answers three questions with the data fbmcp-c already has, without new endpoints:

| Question                                                | Where                                                                |
| ------------------------------------------------------- | -------------------------------------------------------------------- |
| Do they rise and fall together?                         | "How they relate", over time                                         |
| Are they unusually high on the same sources and days?   | "How they relate", source-days                                       |
| Which lines of the other workflow belong with this one? | The drawer's related lines, and the records of `wf=a,b&t=<source>` |

**Over time.** From the chart already on screen (one bucket per day for 3 days or more), the panel gives Spearman's
rank correlation of the two series in words: "strongly" (0.7 or more), "somewhat" (0.4), "hardly", or "in opposite
directions" (−0.4 or less). Ranks, not raw values, so one spike does not decide it. Under 3 days most workflows follow
the time of day, so their raw counts would look linked even when they are not. There the panel reads both workflows
a day earlier on the same buckets (`rows/histogram?By=workflow`, one more request) and correlates each bucket against
the same time the day before, `(now + 1) / (before + 1)` (`againstDayBefore`), like the heatmap. It also tries
shifting one series by up to 3 buckets; when a shift is clearly better (at least 0.1 more, and 0.4 or more), it says
which workflow tends to follow the other and by how much (`bestLag`). A short incident moves only a few buckets, so it
barely moves a correlation over a whole day: the source-days below, or the drawer's related lines, find those.

**Source-days** (3 days or more). The panel reads each workflow's events per source and day
(`summaries/totals?Workflow=…&By=terminal,day`, one request per workflow, with the source when one is picked). A
source-day is unusual for a workflow at 2× or more of its usual day on that source (the median of its days in the
range, a missing day counting 0) and with 10 events or more. Each workflow is measured against itself on each
source, because busy sources and busy days have more of everything: raw counts would make almost any two
workflows look linked. The panel says how often B was unusual when A was, against how often B was unusual on the
other source-days, and lists the source-days both were unusual on, the strongest first (the smaller of the two
lifts). Click one to open that source on that day, with its records.

What this does not do: link lines across workflows by rule (a sequence that starts in one workflow and ends in
another). Rules see one workflow's lines in one run ([rules.md](rules.md)). When both kinds of lines come from the
same archives and parser, one workflow with a sequence rule does that.
