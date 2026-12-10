# Dashboards

A dashboard is a page of tiles (small charts) that a user arranges for themselves: the numbers they look at every
day, without setting up Explore each time. Dashboards work with or without an assistant
([ai-mode.md](ai-mode.md)); the assistant is one more way to make tiles.

The page is `/dashboards` (and `/dashboards/<id>`), in the header for everyone signed in with a usable license. The
files are in `src/app/dashboards/`.

## Three ways to make a tile

1. **Add tile** (the button on the dashboard, an empty place in the grid, or `/dashboards?add=1`). A form asks, in
   plain words:
   - what to show, in groups (`TILE_KINDS`, `dashboards/spec.ts`), with one line under the list that says what it
     shows: Events (one number, over time, every workflow against its usual), Sources (top sources, ranked),
     Categories (values ranked, or per day), Numbers (a number from the records over time), Measures (a value by group), Flows (a rule's
     outcomes or duration) and Status (what needs attention, newest runs, agents, a note);
   - the workflows: for events, top sources, the workflows heatmap and the status tiles, a workflow picker (all, one
     or a set of 2 to 20; `takesWorkflowSet`, `formPicked`, `pickedFields`); for a rule, category or number, one
     workflow, and then the rule, category or number it needs, read from fbmcp-c for that workflow;
   - for **a value by group** (`measures`): the workflow, the value (a measure field, or "Count the rows"), what to take
     of it (average, median, highest, lowest, total, 90th percentile, rows with a value), and the field to group by.
     The fields come from the workflow's dataset. When another workflow is about the same subjects (the same subject
     field), "Group by a field of" offers it, so scores can be grouped by the subject's mother's education; then only
     average, median, highest, lowest or the number of subjects are offered. The time starts at "Every row (no time)";
     a range can still be set. Measure tiles have no source or text;
   - an optional source (one terminal), suggested from the workflow's sources of the last 30 days, most events first;
   - for events over time, **Split by**: nothing (one line), workflow (over all workflows or a set), source, archive
     or file (`by`; `splitChoices` and `formSplit`). Over several workflows it starts split by workflow;
   - **how many** sources, values, workflows or lines to keep (3 to 20; `limit`), where the tile shows a list or
     several lines (`formLimited`);
   - for events over time and numbers from the records, an optional text: only the records that contain it
     (`text`);
   - the time (last 24 hours, today, yesterday, last 7, 30 or 90 days, or **Custom dates**: a first and a last UTC
     day, both included, at most 366 days apart, saved as a fixed from–to). Once both days are set, the time list
     shows them ("29 Nov – 5 Dec"), not "Custom dates…"; the dashboard's filter bar does the same. Then the chart,
     and whether to compare with the period before (one number and top sources only);
   - a title, made from the choices until the user types their own.

   A preview draws the tile with real data while the user picks. "Add tile" has fbmcp-c check the tile
   (`POST /tiles/check`), then adds it to the open dashboard, or makes a first dashboard for it
   (`dashboards/tile-form.ts`; the form-to-spec rules are `formSpec` and `formReady` in `dashboards/spec.ts`).

2. **Pin from Explore.** Explore's **Pin** button (beside the view's explanation) keeps what the view shows. In
   Events it offers the events number, the chart over time and the top terminals, plus the picked category's
   ranking and trend. In Flows it offers the open rule's outcomes and duration; with no rule open, Pin is
   off. The pinned tile keeps the workflows, terminal and range; a zoomed range stays fixed. A view of a set of
   workflows pins that set. A category belongs to one workflow, so with a set picked Pin offers the category's
   ranking and trend once per workflow ("monitoring-errors: fault values, ranked"). Pick a dashboard or
   "New dashboard…" (`dashboards/pin.ts`, `pinOptions` in `dashboards/spec.ts`).
3. **Ask** the assistant, and keep a tile from the answer ([ai-mode.md](ai-mode.md)).

A tile holds all workflows, one, or a set of 2 to 20 (`workflow` for one, `workflows` for a set; never both). A
rule, category or number tile holds exactly one, because those belong to one workflow's config. Several workflows over
time are split by workflow, so each keeps its own line; the one-number tile and top sources add the
workflows' events together. The tile's subtitle names the set ("monitoring-errors, network-timeouts", or "4 workflows").
Summaries of a set are read one workflow at a time and added up (`DataService.totalsOf`), because older fbmcp-c
releases read `Workflow=a,b` on summaries as one id and return nothing.

## Workflow groups

A workflow may carry `dataset.group`, a label shown as group pills above a workspace dashboard and on the Overview.
Picking a pill filters the dashboard to that group's workflows; All clears it, and Other covers workflows without a
group. The URL keeps the workflow ids, never the group name. Groups are managed in [Settings > Groups](settings.md),
which writes `dataset.group` as a new revision of each changed workflow. A group is not a workspace: workspaces are
formed by `dataset.dashboard.title` (`workspaces/shared/workspace-resolver.ts`).

## New dashboard

The ⋯ menu's **New dashboard** offers templates (`dashboards/template-chooser.ts`, `templates` in `dashboards/spec.ts`), all over the last 7 days:

| Template         | Tiles                                                                                                                              |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Blank            | None.                                                                                                                              |
| Operations       | What needs attention, the agents, the newest runs, and a note for the team.                                                        |
| All workflows    | One `workflows` heatmap tile for every workflow, what needs attention, and the agents. One tile, however many workflows there are. |
| One per workflow | The events number, the events over time, the top terminals, and each rule's outcomes and duration.                                 |

Every tile can be changed or removed afterwards.

## Tiles

| Kind            | Shows                                                                                                                  | Read from                                                                                            |
| --------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `total`         | One number, "× the period before", a daily sparkline                                                                   | `/summaries/totals?By=day`                                                                           |
| `timeline`      | Matches over time, split by workflow, terminal, archive or file                                                        | `/rows/histogram`                                                                                    |
| `terminals`     | Terminals ranked by matches, with each one's change (colored only when far off)                                        | `/summaries/totals?By=terminal`                                                                      |
| `categories`    | Values of one category, ranked                                                                                         | `/categories`                                                                                        |
| `categoryTrend` | Values of one category per day                                                                                         | `/categories/totals?By=day`                                                                          |
| `attribute`     | An attribute's avg, min, max or last value over time                                                                   | `/rows/series`                                                                                       |
| `ruleOutcomes`  | A rule's instances per outcome over time, in the outcome colors                                                        | `/rules/totals?By=day,outcome` (3 days or more), else `/rules/histogram?By=outcome`                  |
| `ruleDurations` | A rule's p50, p95 and p99 over time, in seconds                                                                        | `/rules/durations`                                                                                   |
| `workflows`     | Every workflow (or a set) against its own usual, the most unusual first (Explore's heatmap), at most `limit` rows (10) | Per workflow: `/summaries/totals?By=day` (3 days or more), else `/rows/histogram` and the day before |
| `attention`     | The Overview's "Needs attention" list, for all workflows, one or a set                                                 | The Overview's requests (`overview/overview-numbers.ts`), `/work`, `/agents`                         |
| `runs`          | The newest runs (8 by default), for all workflows, one or a set                                                        | `/work`                                                                                              |
| `agents`        | Every enabled agent: online, or when it was last seen                                                                  | `/agents`                                                                                            |
| `note`          | A text note, up to 2000 characters                                                                                     | Nothing: the text is in the tile                                                                     |

- **Status tiles** (`attention`, `runs`, `agents`, `note`) show the present, so they have no range, terminal or chart
  (`dashboards/status-tile.ts`). Attention compares the last 24 hours against the usual day, like the Overview.
  Agents and notes belong to no workflow. Each line opens its page: the Overview's link, the run, or Settings >
  Agents. The tile menu's "Open" goes to the Overview, Runs or Agents; a note has none.

- **The `workflows` tile** is Explore's view of all workflows as a tile (`graphs/workflow-heatmap.ts`): one row per
  workflow, one cell per day (or per half hour under 3 days), red where a workflow is far above its own usual, and
  each row's "× before". It keeps the `limit` most unusual rows and says how many more look less unusual. It shows
  every workflow, or a set (`workflows`). The dashboard's workflow filter narrows it to a set of 2 or more, and
  leaves it alone for one workflow, which would leave one row. Click a name to open that workflow in Explore; click a
  cell to open it at that time. Explore with all workflows pins it first.

- Rule tiles name a workflow and a rule (`workflow`, `rule`), because rule names are unique per workflow only. See
  [rules.md](rules.md).

- Ranges are resolved like fbmcp-query does: `last_7d` is the 7 most recent UTC calendar days including today;
  `last_24h` is the last 24 hours. "The period before" is the same number of days just before (`dashboards/tile-data.ts`).
- Tiles read again when new data arrives (`DataService.version`).
- Changes on the period before follow the Overview's rule (`compareToUsual`, `overview/attention.ts`): "2.7×", grey
  unless at least 2× or at most half, by 100 events or more. "Top sources" shows each terminal's change the same way,
  as "2.7×" (the exact count change is in its tooltip).

## Working with the dashboard

- **Move**: drag a tile by its header. Tiles fill gaps on their own. The tile menu (⋯) also has "Move to the start"
  and "Move to the end".
- **Layout**: the dashboard is a grid of 12 columns and rows of 40 px.
  - Side by side: two half-width tiles (or three thirds) share a row.
  - Full row: a tile of width "Full row" takes the whole row.
  - Stacked (up and down): tiles span as many rows as they are tall, like a masonry wall. Make one tile tall, and
    shorter tiles beside it stack under each other next to it. Two tiles of 5 rows stacked are as tall as one of 10.
  - Tiles fill gaps on their own (`dashboard-page.ts`, `.grid.packed`). A tile with no set height spans the rows its content
    needs (`rowSpan` in `tile-data.ts`) and stretches to fill them, so tiles of a row line up.
- **Width**: drag the tile's right edge. It snaps to ¼, ⅓, ½, ⅔, ¾ or full row. The tile menu has the same widths.
- **Height**: drag the bottom edge (or the corner, for both). Height goes in rows of 40 px, from 4 to 24 rows.
  Charts fill the tile. "Fit height to content" in the tile menu makes it as tall as its content again.
- A badge shows the size while you drag; Esc cancels. Below 1100 px of width, tiles stack in one column.
- **Chart** (tile menu): draws the same data another way. Over time: bars, line, area, pie, donut, histogram,
  heatmap or table. A ranking (terminals, categories): bars, pie, donut, histogram or table. Attribute values: no
  pie or donut, since averages do not add up. Rule outcomes: bars, line, area, pie, donut, heatmap or table. Rule
  durations: line, area, bars or table, since percentiles do not add up. Measures of a value (an average, a
  percentile): bars, "Average and range" (`spread`: each value's number as a dot on a bar from its 10th to its 90th
  percentile, `spreadAxis` in `tile-measures.ts`) or table; counts and sums: bars, pie, donut or table.
- **Reading averages.** Values that do not add up (an average, median, lowest, highest or percentile) are drawn as dots
  on an axis that fits the values (`rankChart` in `dashboards/tile.ts`), also when the chart is "bar": bars from zero
  would make 18 and 18.5 look the same. A dashed line marks the same value over every row ("all together"; the
  join's `overall` for a grouped tile), and each row shows `n`, the rows (or subjects) behind it, so a small group
  is visible. Groups whose names start with a number ("< 2 h", "2-5 h", "5-10 h", "> 10 h") are shown in the order of
  that scale, not by value, so a trend reads top to bottom (`topInNaturalOrder`, `ordinalKey` in
  `dashboards/tile-measures.ts`); other names stay highest first. Counts and sums stay bars.
- **Two factors at once** (`dimension2`, with `dimension2Workflow` when it is another workflow's field): a measures tile
  as a grid, one row per value of `dimension` and one column per value of `dimension2` (study time by mother's
  education). Each cell is the average (or median, lowest, highest, or the number of subjects) of the subjects' own
  averages with that pair, from `POST /measures/join` with `groupBy` and `groupBy2` (`crossJoin`, `crossGrid` in
  `dashboards/tile-measures.ts`). The grid shades each cell on a scale that fits the values and writes the number in
  it (`charts/grid-chart.ts`); hover says how many subjects are behind it, and the caption gives the overall value.
  Rows and columns follow a number scale in the names, else go from the lowest average to the highest. Chart: heatmap
  or table. The tile form's "Then by" picks the second factor; the assistant proposes these for "combined" questions.
  It cannot be saved as a workflow view when it needs another workflow.
- **Who the best are** (`top`): a measures tile with `measure` and `dimension` shows the N subjects with the highest
  average of the measure (each subject's own average) against everyone, by the values of the factor. Each value has two
  bars on one 0-100% scale: the share of everyone that has it, and the share of the top group that has it ("27% of all
  subjects have a mother with higher education, 70% of the top 10"). Hover gives the counts. From `POST /measures/join`
  with `groupBy`, `sort` and `top` (`topJoin`, `cohortData` in `dashboards/tile-measures.ts`, `charts/cohort-chart.ts`).
  The form's "Who the best are" turns it on (not together with a second factor); chart bars or table.
- **Value order.** A workflow can say how a dimension's values rank, lowest first (`dataset.order`, for example mother's
  education from "None" to "Higher education"). Rankings, grids and "who the best are" list the values in that order
  (`orderOf` in `dashboards/tile-loader.ts`); values it does not list go last. Without it, names that start with a number
  follow the number, and the rest go by size.
- **Empty measure tiles** say what they read ("Nothing to show: subject-directory has no “score” grouped by “Medu”")
  instead of "No rows in this period", because a measure tile has no period unless it has a range.
- **Grouped by a linked workflow**: a measures tile with `dimensionWorkflow` groups a measure by a dimension that only
  another workflow has, joined by the subject both share (the average score per site, when scores have no site
  field but subjects do). fbmcp-c does the join (`POST /measures/join` with `groupBy`, `groupedJoin` in
  `tile-measures.ts`). Each value is the `agg` (average, median, lowest, highest, or the number of subjects) of the
  subjects' own averages, so a subject with more scores does not weigh more. Bars or table, and pie or donut for the
  subjects' count; no spread. The assistant proposes these tiles, and the tile form edits them. It cannot be saved as a
  workflow view.
- **Expand** (⤢): shows the tile large. ← and → go to the other tiles; Esc closes.
- **Open in Explore** (tile menu, and in the expanded view): opens Explore on the tile's workflow, terminal, range
  and view (`specToExplore`, `dashboards/spec.ts`). A rule tile opens its Flows; a category tile the Categories
  tab.
- **Ask about this tile**: only with an assistant ([ai-mode.md](ai-mode.md)).
- **Edit tile…** (tile menu): opens the same form, filled from the tile (`specToForm`, `dashboards/spec.ts`), to
  change anything the form has: the kind, workflow, source, split, how many, text, time or chart. "Save tile" puts
  it in place of the old one, at the same place and size. A title the user typed stays; a made one follows the
  choices.
- **Remove** (tile menu): the tile goes at once, and "Undo" (or ⌘Z / Ctrl+Z) puts it back for 6 seconds.
- Empty places at the end of the grid open "Add tile".
- Changes show at once and save one after the other (`dashboard-store.ts`). A failed save puts the dashboard back.

## The filter bar

Under the dashboard's name: **Time**, **Workflows** and **Source**, each "Each tile's own" until set
(`dashboards/filter-bar.ts`). "Show this dashboard for T-013, last 24 hours" is one change, not one per tile.

- A tile follows a filter unless it has its own (`applyFilters` in `dashboards/spec.ts`, tested):
  - **Time**: every tile follows, except one with a fixed from–to (a zoomed range pinned from Explore).
  - **Workflows** (the workflow picker: one or a set): a tile of all workflows takes the pick. With one workflow a
    split by workflow goes away; with a set it stays. A tile of other workflows keeps its own, because a rule,
    category or number belongs to one workflow. Sets compare without order: a tile of `a,b` under a filter of `b,a`
    follows the filter with no lock.
  - **Source**: a tile without a terminal takes it; one with another terminal keeps its own. "Top sources"
    ignores it, since one terminal is not a ranking, and so do category tiles, which fbmcp-c reads without a
    terminal.
- A tile that keeps something of its own shows a small lock beside its title; hovering it says what it keeps.
- The filters change only what is shown, never the saved tiles. "Open in Explore" and "Ask about this tile" use the
  tile as shown.
- The filters are saved with the dashboard (`filters` on fbmcp-c's dashboard: `range`, `workflow` for one or
  `workflows` for a set, `terminal`; `filtersFromSaved`, `savedFilters`, `DashboardStore.setFilters`). Each dashboard
  keeps its own, and every save sends them again, because a `PUT` replaces the whole dashboard.
- A link can set filters in the URL (`range`, `wf` with one id or `a,b`, `t` on `/dashboards/<id>`). Those win over
  the saved ones until the bar is changed; then the bar's choice is saved and the URL drops them.
- **Custom dates** in the Time list sets a first and a last UTC day (both included, at most 366 days apart). The bar
  saves them as a fixed `from` and `to` (`from`, `to` in the URL), and tiles of a range name take them.

## Old data

Archives can hold logs that are months old. Tile ranges such as "Last 7 days" or "Today" count back from the newest
ingested data (`DataClock`, see [overview.md](overview.md#newest-data-not-the-clock)), so the tiles show those days,
and the "Numbers to …" pill names that time with its year. A single workflow's data can still end earlier than the
newest data of all workflows, so a range can be empty.

- The filter bar reads where the newest data ends (`GET /summaries/totals?By=day`, for the bar's workflow or for all;
  `newestDataEnd` in `dashboards/filter-bar.ts`). When the bar's time (or, with "Each tile's own", the last 24 hours)
  has no data at all, it says "No data in this time. The newest data is from 2 Nov." with a button that shows the 7
  days up to that day (`olderData` in `dashboards/spec.ts`).
- "Add tile" does the same for the picked workflow: "Use the 7 days up to 2 Nov" fills in Custom dates.
- "Add tile" lists a workflow's categories from the 90 days up to its newest data, not up to today, so a workflow of
  old logs still offers them.

## Sharing

A dashboard is private until its owner shares it. **Share…** in the ⋯ menu (owner only) opens `share-dialog.ts`:

- **Named people**, each **can view** or **can edit**. Type a name to find people: the list is everyone who has signed in
  to the portal (fbmcp-c remembers a user when the portal asks `GET /me` at sign-in), so someone who never opened the
  portal cannot be added yet. Change the access in the list, or **Remove** them. **Save** sends the whole list
  (`PUT /dashboards/{id}/shares`).
- **Everyone who signs in can view it**: `visibility: everyone`, read-only for every signed-in user. It can be combined
  with named people; a person's own **can edit** beats it.
- The owner's pill says who it is shared with ("Shared with 2 people", "Shared with everyone"), and opens the dialog.

What each access can do (`access` on the dashboard, `canEdit` in `dashboard-store.ts`):

| Access   | Sees                                    | Changes tiles, title, filters                                                                 | Shares, deletes |
| -------- | --------------------------------------- | --------------------------------------------------------------------------------------------- | --------------- |
| owner    | yes                                     | yes                                                                                           | yes             |
| can edit | yes ("Shared by <name> · you can edit") | yes: Add tile, moving, resizing, tile edits, Rename, the saved filter bar                     | no (403)        |
| can view | yes ("Shared by <name> · read-only")    | no: fbmcp-c answers a `PUT` with 403; the filter bar still works, its choice stays in the URL | no (403)        |

- An editor's save never changes the visibility or the owner's name. Two people saving at once is the usual 412, and daph
  applies the change again to the newer copy.
- **Make a copy** (⋯ menu, or the button on a read-only dashboard) makes a private copy with the same tiles and filters,
  which the user can change.
- Pin and the assistant's "Keep" add to dashboards the user owns. Pin's list shows only those.
- The Overview's shortcuts show the owner of a shared dashboard.

## TV mode

For a NOC screen, open a dashboard with `?kiosk=1` (⋯ menu: "TV mode"). The header, the license banner, the filter bar, the
chat and every edit control are hidden; the title and "Numbers to …" stay, and tiles read again when new data arrives.
Add `&rotate=60` (⋯ menu: "TV mode, rotate every minute") to show each dashboard you can see in turn, wrapping around;
the shortest interval is 10 seconds. The flag lives in the URL, so a reload keeps it. `core/kiosk.ts` holds the parsing,
so the Fleet page honors `kiosk=1` too.

## Folders

A dashboard may sit in a folder: ⋯ menu > "Move to folder…" (an existing name, or a new one; empty takes it out). The
dashboard picker and Settings > Appearance group by folder. The folder is `folder` on the dashboard (`GET/PUT
/dashboards`), at most 40 characters; every save sends it, because `PUT` replaces the whole dashboard. fbmcp-c stores it (migration `DashboardFolders`); the owner's folder is kept when a user with edit access saves.

## Where dashboards are kept

- Dashboards are saved in fbmcp-c (`/api/v1/dashboards`), one owner each. Others see one only once it is shared with them.
- The URL holds the open dashboard (`/dashboards/<id>`), so a reload or a link opens it again.
- Double-click the title, or use Rename (⋯ menu), to rename. Delete asks first.
- Every change is a `PUT` with `If-Match`. When another tab saved first (412), daph reads the dashboard again and
  applies the change once more (`dashboard-store.ts`).
