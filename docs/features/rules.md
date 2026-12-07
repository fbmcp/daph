# Rules: the Flows view

A workflow can have business rules (fbmcp-w `docs/features/rules.md`). A rule measures something about the
workflow's log lines:

- A **duration** rule measures how long it takes from a start line to an end line.
- A **sequence** rule checks that lines happened in order for one flow. A missing expected line or a
  forbidden line makes the instance fail.

fbmcp-w and fbmcp-c call one pass through a rule an **instance**; daph calls it a **flow**, the word people use.
fbmcp-w finds the instances while it reads a run. fbmcp-c stores their counts per outcome and their duration
statistics (fbmcp-c `docs/features/rules.md`). daph shows them in the **Flows** view of the Explore page ([graphs.md](graphs.md)). The plan across
all repositories is in [../plans/workflow-rules.md](../plans/workflow-rules.md).

Code: `src/app/graphs/rules-panel.ts` (the view), `src/app/graphs/rules.ts` (the pure parts, tested in `rules.spec.ts`),
`src/app/charts/duration-chart.ts` (the duration chart).

## Outcomes

Every instance ends with one outcome. Each outcome has one color on every chart (`rules.ts:26`).

| Outcome     | Meaning                                                                                | Color       |
| ----------- | -------------------------------------------------------------------------------------- | ----------- |
| `completed` | Every required step was seen in time.                                                  | `--ok`      |
| `failed`    | A forbidden step was seen, or an expected step was missing. Duration rules never fail. | `--danger`  |
| `timeout`   | The last step did not come within the rule's `within`.                                 | `--s5`      |
| `abandoned` | The run ended before the instance did.                                                 | `--s-other` |

## The Flows view

A flow is one pass through a rule's steps, such as one request from start to end. The view is dimmed in the switch when no shown
workflow has rules; opened anyway, it says what a rule is and links to the workflow config. From top to bottom:

It has the same shape as Events: the breadcrumb, one sentence, one chart, one list (`graphs/rules-panel.ts`).

- **No rule open** (several rules, none picked): the sentence says how many rules got worse than the period before
  (the same length of time just before the range), then one list of the rules. Each row has its flows, the share of
  failed or timed out flows, and the p95 duration, each with "× before". The rules that got worse come first, the
  furthest first, then by flows.
  - "× before" uses the Overview's thresholds (`compareFailures`, `compareP95` in `graphs/rules.ts`): the share of
    failed or timed out flows is red at 2× or more with 20 such flows or more; the p95 is red at 1.5× or more with
    20 timed flows or more. Each is green when it fell as far, and grey otherwise.
  - Click a rule to open it. With only one rule, it is open at once.
- **A rule open**: the sentence gives its flows, the share failed or timed out, and the p95, with "× before".
- **One chart**, with a switch (`measure` in the URL):
  - **Outcomes** (the default): stacked bars, one color per outcome. Click an outcome in the legend to list its
    flows.
  - **Duration**: the p95 line only: 95% of the flows that started then took up to this. "All percentiles" adds the
    band from the fastest to the slowest flow, p99, p50 and the average. The y axis stops a little above the highest
    line shown, so one very slow flow does not flatten the rest. The tooltip always shows every number.
  - Click a bar to drill into it; drag to zoom. A line under the chart says what the rule is and what one bar is.
- **Break down by Outcomes | Sources**, and a "Flows ›" link.
  - Outcomes: each outcome's flows and share.
  - Sources follow the chart: with Outcomes, the sources with the most failed flows; with Duration, the slowest by
    p95.
  - Click an outcome or a source to open the rule's flows of it. "Flows ›" opens them all. The flows are the last
    level of the breadcrumb (`tab=rows`); the list gives way to their heading.

The terminal filter narrows everything in the view. The workflow filter picks which rules are shown.

## Where the numbers come from

| What                               | Request                                                                       |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| The rules                          | `GET /api/v1/rules`, once; with `workflow=…` when one workflow is shown       |
| The rules' numbers                 | `GET /api/v1/rules/totals?By=workflow`, and again with `By=workflow,outcome`  |
| The same, for "× before"           | The same two requests over the period before                                  |
| Outcomes over time, 3 days or more | `GET /api/v1/rules/totals?Rule=…&By=day,outcome`                              |
| Outcomes over time, under 3 days   | `GET /api/v1/rules/histogram?Rule=…&By=outcome&Buckets=160`                   |
| Duration over time                 | `GET /api/v1/rules/durations?Rule=…&Buckets=160`                              |
| Rankings                           | `GET /api/v1/rules/totals?Rule=…&By=terminal`, and `By=terminal,outcome`      |
| The instances                      | `GET /api/v1/rows?Rule=…&Attrs={"outcome":"…"}`                               |

Totals are always asked per workflow, because two workflows can have rules of the same name. The rule charts have
buckets of at least a minute, because fbmcp-c keeps the rule statistics per minute.

## The URL

| Parameter | Meaning                                                                                                                                                          |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rule`    | The open rule, `<workflow>:<name>`. The last colon splits them, because rule names have no colon (`rules.ts:49`). The list under the charts shows its flows. |
| `outcome` | One outcome of the rule's flows. It filters the list only, not the charts.                                                                                |
| `measure` | `duration` for the duration chart; the outcomes chart is the default and is left out.                                                                      |
| `tab`     | `rows`: the rule's flows are open.                                                                                                                           |

Example: `/explore?view=flows&rule=atm-errors:payment&outcome=failed&tab=rows` lists the failed flows of that rule. Old
links (`view=transactions`, `/graphs?tab=rows&rule=…`, `tab=rules`) still open this view.

A picked rule and outcome show in the breadcrumb. Clicking the workflow's crumb drops `rule`, `outcome` and what is
below them.

## Rule tiles in AI mode

The assistant can answer questions about rules ("how many flows failed?", "how long does a request take?") and
show two kinds of tile ([ai-mode.md](ai-mode.md)):

- `ruleOutcomes`: the instances per outcome over time, in the outcome colors above. It reads the same calls as the
  Flows view's outcome chart.
- `ruleDurations`: the p50, p95 and p99 lines in seconds (`durationChart`, `ai/tile-data.ts`).

In mock mode, the demo assistant answers questions about payments and card reads with these tiles (`mock-assist.ts`).

## The flows list

Opened from the list (`tab=rows`), the open rule's rows: one row per flow, at the time of its first step. The
columns are start, terminal, workflow, outcome and duration. The details show the failed step and the captured
values (`rules.ts:267`).

## Flow drawer

The drawer of a flow shows the outcome, the duration and the failed step. Below them is a timeline of the steps,
in the rule's order:

- The time of each step since the first step, and the gap since the step before.
- The step's mode when it is not `required` (`expected` or `forbidden`).
- The step's line and where it came from (file and line).
- A step that was not seen is drawn dashed. The failed step is red.

The [sandbox](sandbox.md) opens the same drawer for its flows; there the steps are ordered by their times, since the
rule may not be saved yet.

The step order and modes come from the rule's config (`GET /rules`). If the rule is no longer configured, the steps are
ordered by their times (`rules.ts:257`).
