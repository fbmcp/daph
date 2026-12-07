# Overview: the landing page

The Overview (`src/app/overview/overview-page.ts`, route `/overview`) is where the portal opens. `/`, the logo and
unknown addresses lead to it. It is the top of the drill-down, and answers two questions, in this order:

1. Is the system working?
2. Which workflow looks unusual, and why?

Every number compares **the last 24 hours** with **the usual day**: the average of the 14 whole UTC days before
today (`BASELINE_DAYS`, `overview/attention.ts`).

## Newest data, not the clock

Every number counts back from the newest ingested data, not from today (`DataClock`, `core/data-clock.ts`). While data
comes in, that is the real time. When the newest event is more than an hour old (a feed that stopped, or an archive of
2025 logs), "the last 24 hours" are the 24 hours up to that event, and the usual day is the average of the 14 days
before them. The page then says so: "The 24 hours up to 31 Dec 2025, compared with the usual day…". Agents online,
failed runs and how old the newest data is stay on the real time, so a stopped feed still shows as stale.

Explore, Fleet and the dashboards use the same time, so a link from one page opens the same days on the next.

## What is on the page

From top to bottom. The page uses the same look as Fleet: one summary panel, then cards with three numbers and a row of
daily bars (`fleet/fleet-spark.ts`: the usual days in grey, the last 24 hours as the last bar, a dashed line at the
usual day).

- **The summary panel.** On top, the verdict: one sentence in a colored row, so the answer comes before any number:
  "2 of 3 workflows look unusual in the last 24 hours" (red), or "All 3 workflows look as usual…" (green). Beside it, a
  bar splits the workflows into unusual and as usual. Old logs still get a verdict, because the numbers count back from
  the newest data (see above). The grey verdict ("No data in the last 15 days…", with a link to Explore on the 7 days up
  to the newest data) is left for when the newest data could not be read. Under the verdict, four numbers side by side:
  - Events in the last 24 hours, for all workflows, with "× usual", the daily bars of every workflow added up
    (`sumByDay`, `overview/attention.ts`) and the usual day. Opens Explore on 24 hours.
  - Agents online, out of the enabled ones, with one square per agent (red when offline, offline first) and the
    offline ones by name in red. Opens Settings > Agents.
  - Runs that failed or were abandoned in the last 24 hours, a bar of the runs that finished then by outcome, and how
    many run now. Opens Runs.
  - How old the newest data is, with a pulsing dot while data arrives. It turns amber after an hour without new data.
    System problems are only here, not in the workflow lists below, which are about the data.
- **Needs a look.** One card per unusual workflow (`workflowRows`, `overview/attention.ts`), the most unusual first
  (by the worst signal's score), with a red top edge and how many signals it has. A card shows the events of the last
  24 hours, the usual day and "× usual" (the exact percent in the tooltip), then the daily bars, with how old its newest
  data is. The last bar is red when the events are far above usual. Under it, one line per signal,
  worst first, with a tag that says its kind (Events, Source, Failures, Slow): "21% failed or timed out (usually
  7.0%)", "2.9× the usual events, mostly T-031". Each opens Explore already filtered, as in the table below. The
  card's head opens Explore on that workflow's last 24 hours.
- **As usual.** The other workflows. Up to 4 show as tiles, like the cards above without the signals. More show as a
  table with named columns: workflow, events in 24 hours, usual day, against usual, and the last 15 days as bars. The
  first 8 show; "Show N more" shows the rest. With nothing unusual, it is called "Workflows". With more than 8
  workflows, a search box beside the title finds one by name, in both lists.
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

## Mock mode

The demo data has two incidents that start a few hours before the page loads, so the Overview has something to show
([mock.md](mock.md)): T-031's printer keeps faulting (printer-faults more than doubles), and payments fail and card
reads slow down on every terminal. One demo agent is offline, and some demo runs failed.
