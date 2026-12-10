# Attention signals

The portal answers "which workflow needs a look?" with a small set of signals. They are pure functions in
`overview/attention.ts`, tested in `attention.spec.ts`, and they feed:

- the **verdict and KPI ribbon** of the Monitoring dashboard,
- the **Attention tile** of a custom dashboard (`dashboards/status-tile.ts`),
- the **fleet** cards (a terminal is alert, watch, quiet or normal by the same terminal rule),
- the rule and run sections of the dashboards.

The old Overview page is gone; the signals and their thresholds remain.

## The usual day, and the clock

Every event signal compares **the last 24 hours** with **the usual day**: the average of the 14 whole UTC days before
today (`BASELINE_DAYS`). That only holds for events added run after run (`isTimed` in `core/dataset.ts`). Records,
measurements and exported snapshots have no usual day, so they get no event or source signal.

The windows count back from the newest ingested data, not from the clock (`DataClock`, `core/data-clock.ts`). While
data comes in, that is the real time. When the newest event is more than an hour old, "the last 24 hours" are the 24
hours up to that event and the usual day is the 14 days before it. Agents, runs and how old the newest data is stay on
the real time, so a stopped feed still shows as stale.

## Signals

The rules are the constants at the top of `overview/attention.ts`, tested in `attention.spec.ts`. A workflow can
override any of them: an operator sets **Attention thresholds** in the workflow editor, fbmcp-c stores them on the
workflow (`PUT /workflows/{id}/thresholds`) and returns them as `thresholds` on `GET /overview` and `GET /workflows`.
A missing key uses the default.

| Signal        | Listed when                                                                                                                                                                     | Score (sort order)                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Events spike  | The last 24 hours have at least 2× the usual day, and at least 100 events more. When one terminal holds more than half of the extra events, the item names it ("mostly T-031"). | the ratio                            |
| Terminal      | A terminal has at least 4× its own usual day, and at least 200 events more (or 200 where it usually has none). Not repeated when the spike already names it.                    | the ratio                            |
| Flows fail    | The failed and timed-out share is at least 2× the usual share, with at least 20 of them. It says "failed", "timed out" or both.                                                 | the ratio                            |
| Flows slow    | p95 is at least 1.5× the usual p95, over at least 20 timed flows.                                                                                                               | the ratio                            |
| Agent offline | An enabled agent is offline, or unseen for 15 minutes.                                                                                                                          | first: its workflows get no new data |
| Run failed    | A run failed or was abandoned in the last 24 hours; three or more become one item.                                                                                              | after the data signals               |

A workflow's own thresholds override the global defaults; the heatmap and the all-workflows totals keep the defaults.
At most 8 items are shown (`MAX_ITEMS`), worst first.

## Where the numbers come from

One request, through `DataService`: `GET /api/v1/overview?at=…`, read by `OverviewNumbers.load`
(`overview/overview-numbers.ts`). fbmcp-c answers for every workflow at once (or one, with `workflow=`), from the same
data as `/summaries/totals`, `/rows/histogram` and `/rules/totals`:

| What, per workflow                                                             | Field                                  |
| ------------------------------------------------------------------------------ | -------------------------------------- |
| The baseline days (whole UTC days before today)                                | `days`                                 |
| The newest data                                                                | `lastTs`                               |
| The last 24 hours, and its terminals                                           | `last24h`, `terminals24h` (20 at most) |
| Each terminal's baseline                                                       | `terminalBaseline`                     |
| Rules in the config: the last 24 hours and the baseline, with outcomes and p95 | `rules[].last24h`, `rules[].baseline`  |

The server only gathers numbers and each workflow's threshold overrides. The rules that turn them into "needs a look"
stay in `overview/attention.ts`. Agents and runs are read separately (`GET /agents`, `GET /work?PageSize=200`).

The pages read again when a run finishes, and every minute while they show live data.
