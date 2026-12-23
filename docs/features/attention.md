# Attention signals

The portal answers "which workflow needs a look?" with a small set of signals. They drive the **Needs a look** list
and the workspace cards on **Home**, the **verdict and KPI ribbon** of the Monitoring dashboard, the **Attention tile** of a custom dashboard, the **fleet** cards and the rule
and run sections.

## The usual day and the clock

Every event signal compares **the last 24 hours** with **the usual day**: the average of the 14 whole UTC days before
today. This holds for time-based event workflows, `dedupe` ones included: they count each row once. Records and
measurements have no usual day and get no event or source signal.

The windows count back from the newest ingested data, not from the clock:

- while data comes in, that is the real time;
- when the newest event is more than an hour old, "the last 24 hours" end at that event and the usual day is the 14
  days before it;
- agents, runs and the age of the newest data stay on the real time, so a stopped feed shows as stale.

## Signals

Every value below is a default that operators change for everyone in Settings › Detection ([settings.md](settings.md)).
The order is: the built-in default, the portal-wide value, the workflow's own, then a component's own (a tile).

A workflow can override any threshold in its editor. fbmcp-c stores the overrides and returns them with the workflow;
a missing key uses the portal-wide value. Besides the eight thresholds, Detection sets the share that names a terminal
(0.5), the length of the usual day (14 days), when an agent is offline (15 minutes) and a run stopped (10 minutes), the
most items listed (8), the Monitoring limits, the heatmap's fewest extra events (5) and when data counts as live (1 hour).

| Signal         | Listed when                                                                                                                                                                                             | Score     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| Events spike   | The last 24 hours have at least 2× the usual day, and at least 100 events more. Names the terminal that dominates.                                                                                      | the ratio |
| Terminal       | A terminal has at least 4× its own usual day, and at least 200 events more. Not repeated when the spike names it.                                                                                       | the ratio |
| Rule problems  | The share of cases a rule calls a problem is at least 2× the usual share, with at least 20 of them. When every case is a problem (an outage), the time they lasted is at least 2× the usual time a day. | the ratio |
| Rule is slower | The slowest 5% of a rule's cases take at least 1.5× as long as usual, over at least 20 cases with a length.                                                                                             | the ratio |
| Agent offline  | An enabled agent is offline, or unseen for 15 minutes.                                                                                                                                                  | first     |
| Run failed     | A run failed or was abandoned in the last 24 hours; three or more become one item.                                                                                                                      | after     |

The Monitoring dashboard's fleet cards use the same terminal and events thresholds, and take the overrides of the
workflow that stands out most on that terminal.

At most 8 items are shown, worst first. A workflow's own thresholds override the defaults; the heatmap and the
all-workflows totals keep the defaults.

A dashboard tile can set its own thresholds under "Thresholds for this tile".

- The "What needs attention" tile takes all of them, and they win over each workflow's own.
- The "Every workflow against its usual" tile takes the two events thresholds. Its "×" change labels use them over
  each workflow's own. Its heatmap cells use them over the defaults, and never use a workflow's own.

## Where the numbers come from

One request reads every workflow's baseline, newest data, last 24 hours, terminals and rule numbers at once. The
server only gathers numbers and threshold overrides; the rules that turn them into "needs a look" stay in the browser.
Agents and runs are read separately.

The pages read again when a run finishes and every minute while they show live data.
