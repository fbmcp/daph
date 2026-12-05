# Overview: the landing page

The Overview (`src/app/overview/overview-page.ts`, route `/overview`) is where the portal opens. `/`, the logo and
unknown addresses lead to it, unless the user picked a dashboard as their start page in Settings > Appearance
([settings.md](settings.md)). It is the top of the drill-down, and answers two questions, in this order:

1. Is the system working?
2. Which workflow looks unusual, and why?

Every number compares **the last 24 hours** with **the usual day**: the average of the 14 whole UTC days before
today (`BASELINE_DAYS`, `overview/attention.ts`).

## What is on the page

- **System status.** Enabled agents online, runs running, runs that failed or were abandoned in the last 24 hours,
  and how old the newest data is. Each links to Settings > Agents or Runs. The agents' tooltip names the offline
  ones. The newest-data dot turns amber after an hour without new data. System problems are only here, not in the
  list below, which is about the data.
- **One sentence.** "2 of 3 workflows look unusual in the last 24 hours", or "All 3 workflows look as usual…", so
  the answer comes before any number.
  When no workflow has any data in the last 15 days (archives of old logs), "as usual" would be wrong: the sentence
  says "No data in the last 15 days. The newest data is from 15 May 2025." and links to Explore on the 7 days up to
  that day. The newest data is read once for all workflows, however old (`newestDataEnd`, `graphs/view.ts`); the
  status strip's "Newest data" uses it too.
- **Workflows.** One row per workflow (`workflowRows`, `overview/attention.ts`), the most unusual first (by the
  worst signal's score), then the rest by name. A row shows the events of the last 24 hours, "× usual" (for example
  "2.7× usual", the exact percent in the tooltip) and a line of the 14 days plus the last 24 hours. Color only marks
  what passes a threshold: the dot is red when the workflow has a signal, the "× usual" and the line are red when
  the events themselves passed the events thresholds (`compareToUsual`). The row opens Explore on that workflow's
  last 24 hours.
  - Under an unusual workflow, one line per signal, worst first, without the workflow's name ("payment: 21% failed
    or timed out (usually 7.0%)", "2.9× the usual events, mostly T-031"). Each opens Explore already filtered, as
    in the table below.
  - Workflows that look as usual fold into "N more workflows as usual · Show". With nothing unusual, the first 8
    show. With more than 8 workflows, a search box finds one by name.
- **Your dashboards.** Shortcuts to the user's dashboards and the shared ones (with their owner's name), and
  "+ Add a tile", which opens the Add tile form ([dashboards.md](dashboards.md)).
- The signals also make the dashboards' `attention` tile ([dashboards.md](dashboards.md)): a list of at most 8,
  worst first, including offline agents and failed runs. Both read their numbers through
  `overview/overview-numbers.ts`.

## What needs attention

The rules are pure functions in `overview/attention.ts`, tested in `attention.spec.ts`. The thresholds are constants
at the top of that file.

| Signal            | Listed when                                                                                                                                                                                             | Score (sort order)                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Events spike      | The last 24 hours have at least 2× the usual day, and at least 100 events more. When one terminal holds more than half of the extra events, the item names it ("mostly T-031") and opens Explore on it. | the ratio                            |
| Terminal          | A terminal has at least 4× its own usual day, and at least 200 events more (or 200 where it usually has none). Not repeated when the spike already names it.                                            | the ratio                            |
| Flows fail | The failed and timed-out share is at least 2× the usual share, with at least 20 of them. It says "failed", "timed out" or both, and opens the bigger of the two outcomes.                               | the ratio                            |
| Flows slow | p95 is at least 1.5× the usual p95, over at least 20 timed flows.                                                                                                                                | the ratio                            |
| Agent offline     | An enabled agent is offline, or unseen for 15 minutes.                                                                                                                                                  | first: its workflows get no new data |
| Run failed        | A run failed or was abandoned in the last 24 hours; three or more become one item.                                                                                                                      | after the data signals               |

## Where the numbers come from

Per workflow, in parallel, through `DataService` (so its cache and `version` apply):

| What                                  | Request                                                                                |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| The baseline days and the newest data | `GET /summaries/totals?Workflow=…&By=day`, from 14 days before today to now            |
| The last 24 hours, and its terminals  | `GET /rows/histogram?Workflow=…&Buckets=1&By=terminal&MaxSeries=20`                    |
| Each terminal's baseline              | `GET /summaries/totals?Workflow=…&By=terminal` over the 14 days                        |
| Rules (workflows that have some)      | `GET /rules/totals`, plain and `By=outcome`, for the last 24 hours and for the 14 days |
| Agents, runs, dashboards              | `GET /agents`, `GET /work?PageSize=200`, `GET /dashboards`                             |

That is 3 requests per workflow, plus 4 per workflow with rules. If the page gets slow with many workflows, the plan
is one `GET /api/v1/overview` in fbmcp-c that returns the same numbers ([../plans/portal-ux.md](../plans/portal-ux.md)).

The page reads again when a run finishes, and every minute while it shows.

## Mock mode

The demo data has two incidents that start a few hours before the page loads, so the Overview has something to show
([mock.md](mock.md)): T-031's printer keeps faulting (printer-faults more than doubles), and payments fail and card
reads slow down on every terminal. One demo agent is offline, and some demo runs failed.
