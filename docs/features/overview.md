# Overview: the landing page

The Overview (`src/app/overview/overview-page.ts`, route `/overview`) is where the portal opens. `/`, the logo and
unknown addresses lead to it. It is the top of the drill-down, and answers two questions, in this order:

1. Is the system working?
2. Which workflow looks unusual, and why?

Every number compares **the last 24 hours** with **the usual day**: the average of the 14 whole UTC days before
today (`BASELINE_DAYS`, `overview/attention.ts`). That only holds for events that are added run after run
(`isTimed` in `core/dataset.ts`). Records, measurements and exported (snapshot) workflows have no usual day, so they
get no event or source signal, and show as a dataset entry with its own signals (below).

## Newest data, not the clock

Every number counts back from the newest ingested data, not from today (`DataClock`, `core/data-clock.ts`). While data
comes in, that is the real time. When the newest event is more than an hour old (a feed that stopped, or an archive of
2025 logs), "the last 24 hours" are the 24 hours up to that event, and the usual day is the average of the 14 days
before them. The page then says so: "The 24 hours up to 31 Dec 2025, compared with the usual day…". Agents online,
failed runs and how old the newest data is stay on the real time, so a stopped feed still shows as stale.

Explore, Fleet and the dashboards use the same time, so a link from one page opens the same days on the next.

## What is on the page

From top to bottom. Every workflow is one entry, whether it holds events or a dataset (`Entry` in
`overview/overview-page.ts`), so the page has four parts and no separate block per kind of data.

- **The status panel.** On top, the verdict: one sentence in a colored row, so the answer comes before any number:
  "2 of 5 workflows need a look in the last 24 hours" (red), or "All 5 workflows look as usual…" (green). Datasets
  count too, through their own signals. The grey verdict ("No data in the last 15 days…", with a link to Explore on the
  7 days up to the newest data) is left for when the newest data could not be read. Under it, one row of four chips,
  each opening where to act:
  - Events in the last 24 hours, for all workflows, with "× usual". Opens Explore on 24 hours.
  - Agents online, out of the enabled ones, and the offline ones by name in red. Opens Settings > Agents.
  - Runs that failed or were abandoned in the last 24 hours, out of the runs that finished. Opens Runs.
  - How old the newest data is, with a pulsing dot while data arrives. It turns amber after an hour without new data.
    System problems are only here, not in the lists below, which are about the data.
- **Where** (`overview/problem-map.ts`, model in `overview/problem-map-model.ts`). The problem map shows where the
  problems are, not only that they exist. Each workflow with events is one row: its name, its size ("24.4k · ×1.2")
  and a strip of cells, one per source, sorted so the worst come first. A cell is red when the source is far above its
  own usual (`terminalRatio`), dashed amber when a source that is usually busy went quiet, and grey otherwise, darker
  the bigger it is. The right of the row names the worst source ("ATM-007 ×7.2"). Click a cell to open Explore on that
  workflow and source; click the name to open the workflow. A **Sources | Rules** switch changes the cells to the
  workflow's rules (failure rate and p95 against before). fbmcp-c returns at most 20 sources per workflow, so a
  source outside that list is never drawn as quiet, and unusual sources that do not fit in the strip show as "+N". The map is built from
  the same `GET /overview` answer as the rest of the page, with no extra request, and uses the thresholds below.
- **Top problems.** One flat list of the signals, worst first, at most 8, then "N more in Explore". Each line has a tag
  that says its kind (Events, Source, Failures, Slow, Since last export, Against the others), names its workflow and
  opens Explore already filtered, as in the table below. Workflows with events come first, the most unusual first (by
  the worst signal's score), then the datasets (scores of different kinds are not comparable).
- **Datasets** (or **Workflows** when no workflow has timed events, so there is no map). One table for what the map does not show, with the same columns for events and datasets:
  workflow, kind, how big it is now ("12,400 in 24 h", "3,132 grades"), against usual, and a trend. For events the
  trend is the last 15 days as bars; for a dataset it is its main measure ("Average grade 10.4"), and it has no
  "against usual". The first 8 show; "Show N more" shows the rest. With nothing flagged, it is called "Workflows".
  With more than 8 workflows, a search box beside the title finds one by name, in both parts.
- **Datasets** (`overview/datasets.ts`) have a headline: how many rows it has in its own words (`dataset.labels`, e.g.
  "Grades 3,132"), and for measurements the main measure's average and the middle 80% of its values (10th to 90th
  percentile, from fbmcp-c's `GET /api/v1/measures` over every row). They have no "against the usual day". Two kinds of
  signal instead:
  - **Since last export** (snapshots; `exportSignals`). fbmcp-c's `GET /api/v1/measures/changes` compares the current
    export with the one it replaced. A line is shown when the row count moved by 20% or more (`EXPORT_ROWS`: "34
    students fewer than the last export (686 → 652)"), a value's rows did ("Art (subject): new, 30 grades"), or an
    average moved by 10% or more (`EXPORT_MEAN`: "Average grade of Math (subject) fell from 10.4 to 9.1 (−13%)").
    Values with fewer than 10 rows are left out by fbmcp-c.
  - **Against the others** (measurements; `peerSignals`). For each of the first 3 dimension fields, the 50 largest
    values: one whose average of the main measure is at least half the middle 80% of all values (`PEER_SPREAD`) away
    from the average of all, over 20 rows or more (`PEER_MIN`): "Math (subject): average grade 6.5, far below the 11.2
    of all". Row counts are not compared across values: a smaller school has fewer students, and that is not news.
- The signals also make the dashboards' `attention` tile ([dashboards.md](dashboards.md)): a list of at most 8,
  worst first, including offline agents and failed runs. Both read their numbers through
  `overview/overview-numbers.ts`.

## What needs attention

The rules are pure functions in `overview/attention.ts`, tested in `attention.spec.ts`. The defaults are constants at the
top of that file. A workflow can override any of them: an operator sets them in the workflow editor (**Attention
thresholds**), fbmcp-c stores them on the workflow (`PUT /workflows/{id}/thresholds`) and returns them as `thresholds` on
`GET /overview` and `GET /workflows`. Keys: `eventsRatio`, `eventsMinExtra`, `terminalRatio`, `terminalMinExtra`,
`failRatio`, `failMin`, `slowRatio`, `slowMin`. A missing key uses the default. The Overview list, each workflow's change
badge and the workflows tile use them; the heatmap colors, the Explore pages and the all-workflows total keep the defaults.

| Signal        | Listed when                                                                                                                                                                                             | Score (sort order)                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Events spike  | The last 24 hours have at least 2× the usual day, and at least 100 events more. When one terminal holds more than half of the extra events, the item names it ("mostly T-031") and opens Explore on it. | the ratio                            |
| Terminal      | A terminal has at least 4× its own usual day, and at least 200 events more (or 200 where it usually has none). Not repeated when the spike already names it.                                            | the ratio                            |
| Flows fail    | The failed and timed-out share is at least 2× the usual share, with at least 20 of them. It says "failed", "timed out" or both, and opens the bigger of the two outcomes.                               | the ratio                            |
| Flows slow    | p95 is at least 1.5× the usual p95, over at least 20 timed flows.                                                                                                                                       | the ratio                            |
| Agent offline | An enabled agent is offline, or unseen for 15 minutes.                                                                                                                                                  | first: its workflows get no new data |
| Run failed    | A run failed or was abandoned in the last 24 hours; three or more become one item.                                                                                                                      | after the data signals               |

## Where the numbers come from

One request, through `DataService` (so its cache and `version` apply): `GET /api/v1/overview?at=…`, read by
`OverviewNumbers.load` (`overview/overview-numbers.ts`). fbmcp-c answers for every workflow at once (or one, with
`workflow=`), from the same data as `/summaries/totals`, `/rows/histogram` and `/rules/totals`
(`OverviewQueries.cs` in fbmcp-c):

| What, per workflow                                                             | Field                                  |
| ------------------------------------------------------------------------------ | -------------------------------------- |
| The baseline days (whole UTC days before today)                                | `days`                                 |
| The newest data                                                                | `lastTs`                               |
| The last 24 hours, and its terminals                                           | `last24h`, `terminals24h` (20 at most) |
| Each terminal's baseline                                                       | `terminalBaseline`                     |
| Rules in the config: the last 24 hours and the baseline, with outcomes and p95 | `rules[].last24h`, `rules[].baseline`  |

The server only gathers the numbers, and each workflow's threshold overrides. The rules that turn them into "needs a look" stay in
`overview/attention.ts`. Agents, runs and dashboards are read separately: `GET /agents`, `GET /work?PageSize=200`,
`GET /dashboards`.

The page reads again when a run finishes, and every minute while it shows.

When every workflow is a dataset read as it is (none adds events over time), the "Events" and "Newest data" tiles are left out: they would only show zeros and an old date.

A workflow's saved views are not drawn here: they open on its Explore page and can be pinned to a dashboard.
