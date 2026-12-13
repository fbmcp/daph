# Rules: the Flows view

A workflow can have business rules. A rule measures something about the workflow's records:

- A **duration** rule measures how long it takes from a start line to an end line.
- A **sequence** rule checks that lines happened in order for one flow. A missing expected line or a forbidden line
  makes the instance fail.

fbmcp-w and fbmcp-c call one pass through a rule an **instance**; daph calls it a **flow**, the word people use. daph
shows flows in the **Flows** section of the Monitoring dashboard and in the **Rules · Flows** section of the Schools,
Hotels, Financial and Real estate dashboards ([workspaces.md](workspaces.md)).

## Rules and workflows

A rule is shown by its own name, never as a part of a workflow. The Flows section lists every rule of the workspace,
whatever the workflow picker has picked: picking a workflow narrows the events, not the rules. The flows list, the
flow drawer and the attention lines name the rule and the terminal, not the workflow.

Rules that should not be tied to the events of a workflow run in a workflow of their own, one that only runs rules
(for example `always-on-terminal-flows.json`, or `hotel-occupancy-flows.json` for the hotels). Its main filter matches nothing, so it has no rows, and it is marked with
`dataset.dashboard.role: "rules"` and the `title` of the workspace its rules belong to. The portal leaves such a
workflow out of the workflow pickers, the Overview numbers, the heatmap and the tile form's workflow list, and
offers its rules on their own: a rule tile is made by picking the rule, and the template list has one Flows
template. Its thresholds, runs and config are still edited in Settings, like any workflow's.

## Outcomes

Every flow ends with one outcome, with one color on every chart:

| Outcome     | Meaning                                                                                |
| ----------- | -------------------------------------------------------------------------------------- |
| `completed` | Every required step was seen in time.                                                  |
| `failed`    | A forbidden step was seen, or an expected step was missing. Duration rules never fail. |
| `timeout`   | The last step did not come within the rule's `within`.                                 |
| `abandoned` | The run ended before the flow did.                                                     |

## The Flows view

The view has the same shape as Events: a breadcrumb, one sentence, one chart and one list.

- **No rule open**: the sentence says how many rules got worse than the period before, then one list of the rules.
  Each row has its flows, the share of failed or timed out flows, and the p95 duration, each against the period
  before. The rules that got worse come first. Click a rule to open it; with only one rule, it is open at once.
- **A rule open**: the sentence gives its flows, the share failed or timed out, and the p95.
- **One chart** with a switch:
  - **Outcomes**: stacked bars, one color per outcome. Click an outcome to list its flows.
  - **Duration**: the p95 line, with an option for every percentile and the fastest to slowest band. Click a bar to
    drill in; drag to zoom.
- **Break down by Outcomes or Sources.** Outcomes show each outcome's flows and share. Sources follow the chart: the
  most failed flows, or the slowest by p95. Click one to open its flows.

The terminal filter narrows everything in the view. The workflow filter picks which rules are shown.

## Where the numbers come from

| What                               | Request                                                      |
| ---------------------------------- | ------------------------------------------------------------ |
| The rules                          | `GET /rules`, once, or with one workflow                     |
| The rules' numbers                 | `GET /rules/totals` by workflow, and by workflow and outcome |
| The same, for the period before    | The same two requests over the period before                 |
| Outcomes over time, 3 days or more | `GET /rules/totals` by day and outcome                       |
| Outcomes over time, under 3 days   | `GET /rules/histogram` by outcome                            |
| Duration over time                 | `GET /rules/durations`                                       |
| Rankings                           | `GET /rules/totals` by terminal, and by terminal and outcome |
| The flows                          | `GET /rows` with the rule and its attributes                 |

Totals are always asked per workflow, because two workflows can have rules of the same name. Rule charts use buckets
of at least a minute.

## The URL

The open rule is `focus`, as `<workflow>:<name>`, for example `/w/monitoring?focus=monitoring-errors:payment`. The
outcome filter and the chart switch stay in the section for the session.

## Flow tiles

The assistant can answer questions about rules and show two kinds of tile: the flows per outcome over time, and the
p50, p95 and p99 durations over time. See [ai-mode.md](ai-mode.md).

## The flows list

The open rule's flows: one row per flow, at the time of its first step, with start, terminal, workflow, outcome and
duration.

## Flow drawer

The drawer of a flow shows the outcome, the duration and the failed step. Below them is a timeline of the steps in the
rule's order: the time since the first step, the gap since the step before, the step's mode when it is not required,
its line and where it came from. A step that was not seen is dashed; the failed step is red.

The sandbox opens the same drawer for its flows, where the steps are ordered by their times.
