# Plan: one drill-down for every dimension of the data

Status: D1 to D7 built (2026-12-05, not committed). It follows [portal-ux.md](portal-ux.md) (M1 to M7), which built the
Overview, the Explore views and the dashboards. This plan fixes what M1 to M7 left messy, seen on the running portal in
mock mode.

## The problem in one sentence

Every page shows many things at once, and the number of things grows with the number of workflows, so a user never
knows where to look first.

## What is wrong today

### Explore with all workflows does not scale

- One small chart per workflow (`splitChart`, `graphs/view.ts:517`). With 3 workflows it works. With 40 it is a wall of
  40 charts, and the histogram's series limit puts every workflow past the top 8 into one "Other workflows" chart. That
  chart adds unrelated workflows together, which is the exact thing small multiples were built to avoid.
- The headline "Events 33,875,932" is still the sum of all workflows (`graphs/graphs-page.ts:302`). That number has no
  meaning: ATM errors plus network timeouts plus printer faults.
- The "Sources" ranking under it also mixes all workflows. T-046 ranks first because network-timeouts is the busiest
  workflow, not because T-046 has a problem.
- Each chart has its own scale, so the eye cannot compare them. A user has to read every y axis to see which workflow
  changed. With many workflows, nobody does.

### The Overview says the same thing three times

- The status strip, "Needs attention" and the workflow cards all talk about the same workflows. "printer-faults: 2.7×
  more events" is an attention item, and also a red "+174%" on the printer-faults card.
- "Needs attention" mixes two kinds of problems: the system (an agent offline, a run failed) and the data (a spike,
  slow flows). They need different people and different actions.
- Small changes are colored. atm-errors' "+1.3%" is red, although 1.3% is noise. When everything has a color, color
  stops meaning "look here".
- Workflow cards do not scale either. 40 cards is a page of cards, and a workflow with rules is a taller card than one
  without, so the grid is ragged.
- Words like "95% of flows took up to 6.05 s" are correct but slow to read.

### Explore has too many controls and too many boxes

On one screen of Explore, the user sees: the filter bar, filter chips, Live, Events | Flows (two big tabs), Pin, three
number cards, the chart, the zoom buttons (‹ − + ›), Split | Stack, Linear | Log, and Sources | Categories | Log lines
(three more tabs). That is two levels of tabs and four switches before any data.

- The three number cards say little: "Sources: 48" and "Peak per day" rarely lead anywhere.
- Flows adds rule cards, six number cards, an outcomes chart, a duration chart with five lines (min–max band, p99,
  p95, p50, average), two rankings and a list. That is everything about a rule on one page.
- Events and Flows are two worlds with their own layout. A user who learned one has to learn the other.

### The root cause

Every page answers "what do we have?" instead of "what should I look at?". Each new dimension (rules, categories,
durations, sources) was added as one more box, tab or switch. Nothing ranks things by how unusual they are, so the
user has to do it with their eyes.

## The idea: one sentence, one chart, one list

### Every dimension fits one grammar

All the data in fbmcp-c is a **measure**, cut by **dimensions**, over **time**.

| Kind | What | Examples |
|---|---|---|
| Measures (what is counted) | Events · Flows completed share · Flow duration (p95) · a number from the log lines | "11.1M events", "91.6% completed", "p95 20.4 s" |
| Main dimensions (how it is split) | Workflow · Source · Category value · Rule · Outcome | "by source", "by category `error_code`" |
| Time | Range, and the bucket inside it | 30 days by day, 24 hours by 10 minutes |
| Details (only on one log line) | Archive · File · Run · Agent · Revision | in the drawer, never in a chart |

Every screen picks **one measure**, filters by **the path so far**, and splits by **one dimension**. Nothing else.
That is how every dimension is reachable without showing them all at once.

### Every number is compared with its own usual

The portal already computes "the usual day" (14 days, `overview/attention.ts:13`). Use it everywhere, not only on the
Overview:

- Show change as **"× usual"** (2.7× usual, 0.9× usual), not raw percent. It reads the same for a workflow with 50
  events and one with 5 million. That is what makes many workflows comparable on one screen.
- **Color only what passes the attention thresholds** (`EVENTS_RATIO`, `FAIL_RATIO`, `SLOW_RATIO`,
  `overview/attention.ts:15`). Everything else is grey. "+1.3%" stays grey; "2.7× usual" is red. Color then always
  means "look here".
- Charts draw the usual as a faint band behind the bars, so "is this normal?" is answered without reading numbers.

### Every level has the same shape

Every level of the drill-down uses the same four parts, top to bottom:

```
 Breadcrumb      Overview › printer-faults › T-031 › Log lines
 Sentence        471,437 events in the last 24 hours, 2.7× the usual day. Mostly T-031.
 One chart       the measure over time, with the usual as a faint band
 One list        "Break down by [Source ▾]": ranked by how unusual, each row with a sparkline and "× usual"
```

Click a row in the list, and it becomes the next crumb. Click a crumb, and you go back up. The browser's Back works,
because everything stays in the URL. A user who learned one level knows them all.

## The levels

```
 L0  All workflows        which workflow is unusual?
 L1  One workflow         when, and in which part (source, category, rule)?
 L2  One slice            workflow + source, or + category value, or + rule outcome
 L3  Records              the log lines or flows of that slice
 L4  One record           the drawer: raw line, archive, file, run, every attribute
```

### L0: all workflows (the Overview)

The Overview becomes the top of the drill-down, not a page of its own kind. It is one list, sorted by how unusual,
and it scales to hundreds of workflows.

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ Overview                                     ● 4/5 agents  ● 6 running  ✕ 2 runs failed │
│                                                                                         │
│ 2 of 3 workflows look unusual in the last 24 hours.                                     │
│                                                                                         │
│ [Search workflows]                                          Last 24 hours vs usual day  │
│                                                                                         │
│  ● printer-faults     471,437 events   2.7× usual   mostly T-031        ▁▁▁▁▁▁▂▃█      │
│  ● atm-errors         378,439 events   1.0×         payment 20% failed  ▃▃▃▃▃▃▃▃▃      │
│                                                     card-read p95 6.1 s (usually 3.5 s)  │
│  ─ 1 more workflow as usual ─────────────────────────────────────────────── Show ───── │
│                                                                                         │
│ Your dashboards: Operations · Branch Nord · + New                                       │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

- **One row per workflow.** Name, events, "× usual", the reason it is unusual (the attention sentence, inline), and a
  sparkline of 14 days plus today. Rows sort by the attention score, so the worst is first. Rows are one line each;
  a workflow with rules adds one short line per unusual rule only.
- **Workflows that are as usual fold away** into "N more as usual". With 3 workflows that is one row. With 200 it is
  what keeps the page short.
- **System problems go in the status strip**, not in the list: agents offline and failed runs are counts there, red
  when not zero, each opening Runs or Settings > Agents. The list is only about the data.
- **"Needs attention" goes away as a section.** It is the top of the sorted list. The attention rules stay as they
  are; only where they show changes.
- A row opens L1. The attention reason opens L2 directly ("mostly T-031" opens printer-faults › T-031).

### L0 over a longer time: Explore with all workflows

Explore without a workflow shows the same list, with a time range, and a **heatmap** instead of small charts.

```
                         1 Nov ······························· 5 Dec     30 days   vs usual
  printer-faults         ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░▓█     5.4M      2.1×
  atm-errors             ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░     11.2M     1.0×
  network-timeouts       ░░░░░░░░░░░▒░░░░░░░░░░░░░░░░░░░░░░░░░░     17.3M     1.0×
```

- One row per workflow, one cell per bucket. A cell's shade is **that workflow's events against its own usual**, not
  the raw count. So a quiet workflow's spike is as dark as a busy one's, and nothing is ever added together.
- 40 workflows are 40 thin rows on one screen; 200 are a scrollable list with a search box. No "Other" bucket.
- Click a row: L1 on that workflow. Click a cell: L1 on that workflow and that day.
- This replaces Split, Stack and the summed headline number. There is no "Events" total across workflows any more.
- Needs one fbmcp-c request that returns totals per workflow and day for all workflows (see "Backend" below).

### L1: one workflow

```
 Overview › atm-errors                                                  [24h 7d 30d 90d]
 11.1M events in 30 days, about usual.                         [Events ▾]  [Pin]
 ┌──────────────────────────────────────────────────────────────────────────────────┐
 │ ▇▇▇▇█▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▄   (usual as a faint band behind)                │
 └──────────────────────────────────────────────────────────────────────────────────┘
 Break down by  [Source ▾]  Category · Rule
   T-022     412,553   1.6× usual   ▃▃▃▃▅▇
   T-036     398,104   1.0×         ▃▃▃▃▃▃
   …                                                          Show all 45 · Find…
 Log lines ›
```

- **The measure picker** ("Events ▾") replaces the Events | Flows tabs. It lists Events, then one entry per rule
  ("payment: completed share", "card-read: duration"), then numbers from the log lines. The page keeps its shape; only
  the chart and the list's numbers change.
- **"Break down by"** replaces the Sources | Categories | Log lines tabs. It offers only what this workflow has: Source
  always; Category when the workflow counts categories; Outcome when the measure is a rule. Nothing is shown dimmed.
- The list is ranked by "× usual" (most unusual first), with the plain count as a second sort. A list sorted by size
  only repeats "the busiest source is the busiest".
- The three number cards go. The sentence says the one number that matters and its comparison.
- **Log lines** (or **Flows**, for a rule) is a link at the bottom: the records of what is on screen. It is L3.
- Linear | Log, the zoom buttons, and the chart kind move into a small "⋯" menu on the chart. Drag to zoom and click to
  drill stay, as today.

For a rule, the chart is the outcomes over time (stacked in the outcome colors) with the completed share as one line.
The duration chart shows **p95 only**, with the usual as a band. p50, p99, average and min–max are in the "⋯" menu.

### L2: one slice

The same page as L1, one crumb deeper: `Overview › atm-errors › payment › Failed › T-022`. The sentence, the chart and
the list follow the new filter. The list offers the dimensions not yet used. With every dimension used, the list
is the records (L3).

### L3 and L4: records and one record

As today: `rows-table.ts` and `row-drawer.ts`. Archive, file, run, agent and revision stay here, where a person
reading one line needs them.

## What each page loses and gains

| Today | After |
|---|---|
| Overview: status strip, Needs attention (8 items), workflow cards, dashboards | Status strip (system only), one sorted list of workflows with the reason inline, dashboards |
| Explore, all workflows: summed headline, 3 number cards, one chart per workflow plus "Other", Split/Stack, summed Sources ranking | Heatmap of workflows against their own usual, sorted, searchable |
| Explore, one workflow: 2 big tabs, 3 cards, chart, 4 switches, 3 tabs | Breadcrumb, one sentence, one chart, one "Break down by" list |
| Flows: rule cards, 6 cards, 2 charts (5 lines), 2 rankings, list | A rule is a measure. Same page shape as Events. p95 only by default |
| Filter chips and a breadcrumb idea (portal-ux 3.5, never built) | The breadcrumb, built; the chips go |
| Color on every change | Color only past the attention thresholds |

## Rules for every screen

These keep the portal simple as it grows. Every new feature should pass them.

1. **One measure, one split per screen.** Never add a second chart of a different measure next to the first.
2. **Never add up different workflows.** Not in a number, a chart or a ranking.
3. **Every number says "compared with what"** (× usual), and is grey unless it passes a threshold.
4. **Rank by unusual, not by size**, wherever a list can be long.
5. **A list that can grow folds**: top 10, "Show all", a search box. Never a grid of N charts.
6. **Advanced options live in "⋯"**, not as switches on the page.
7. **Every row is a link one level deeper.** Every crumb is a link one level back.

## Dashboards

Dashboards stay as they are: they are the user's fixed view, not the drill-down. Two changes follow from this plan:

- The "All workflows" template makes two tiles per workflow (`dashboards/spec.ts`), so it does not scale. It becomes
  one **workflows heatmap** tile (the L0 view as a tile).
- Number tiles use "× usual" and the same grey-unless-unusual colors, so a dashboard and Explore read the same.

## Backend (fbmcp-c)

With many workflows the browser cannot ask per workflow. The Overview today makes 3 requests per workflow, plus 4 per
workflow with rules (`docs/features/overview.md`). With 100 workflows that is about 500 requests.

- **`GET /api/v1/overview`** (built; the Overview reads it): per workflow, the last 24 hours, the usual day, the top source and the attention items,
  in one answer. portal-ux.md said "measure first"; this plan needs it.
- **`GET /api/v1/summaries/totals?By=workflow,day`** for all workflows in one request, for the L0 heatmap. If `By`
  already accepts `workflow` across workflows, nothing is needed; check in fbmcp-c.
- **The usual band** on charts of 3 days or more comes from summaries the portal already reads. Under 3 days it needs
  a usual per hour of the day; that is later, and the band is left out until then.

## Order of work

Each step is usable on its own.

| # | Step | Main files | Backend | Size |
|---|---|---|---|---|
| D1 | "× usual" and grey-unless-unusual colors everywhere | `overview/attention.ts`, `graphs/graphs-page.ts`, tile numbers | none | S |
| D2 | Overview as one sorted list; system problems in the status strip; as-usual rows fold | `overview/overview-page.ts` | none (then `GET /overview`) | M |
| D3 | Explore L0: workflows heatmap, no summed number, no Split/Stack | `graphs/graphs-page.ts`, new `charts/heatmap` | `By=workflow,day` | M |
| D4 | One page shape: breadcrumb, sentence, one chart, "Break down by" list | split `graphs/graphs-page.ts` (1,728 lines) | none | L |
| D5 | Rules as measures; Flows view folds into the same shape; p95 only by default | `graphs/rules-panel.ts` | none | M |
| D6 | Usual band on charts; "⋯" chart menu | `charts/` | later: hourly usual | S |
| D7 | Dashboards: heatmap tile, × usual on tiles | `dashboards/` | fbmcp-c: new tile kind | S |

D1 and D2 change the feeling of the portal most for the least work. D3 is the answer to "many workflows". D4 is the
big one.

## What D1 and D2 built, and where it differs from the plan

- `compareToUsual` (`overview/attention.ts`) is the one rule for every comparison: the Overview's rows, Explore's
  headline and small charts, and the dashboards' number and "Top sources" tiles. It shows "2.7×", and colors only
  2× or more (red) and half or less (green), by 100 events or more. Explore and the tiles compare with the period
  before, which is their "usual".
- Explore's other headline cards (Sources, Peak) stay until D4.
- The Overview's "Needs attention" section and its workflow cards are gone; the list of workflows replaces both.
  The dashboards' `attention` tile still lists agents and runs, since a dashboard has no status strip.
- The rule lines of a workflow that looks as usual (completed share, p95) are gone from the Overview; Explore's
  Flows view has them.
- `GET /api/v1/overview` is not built yet: the Overview still makes its requests per workflow.

## What D3 built, and where it differs from the plan

- Explore with no workflow picked shows the heatmap (`graphs/heatmap.ts`, `graphs/workflow-heatmap.ts`); see
  [../features/graphs.md](../features/graphs.md). The summed number, the Sources and Peak cards, Split | Stack,
  Linear | Log and the tabs below are gone in that view.
- Cells under a day are compared with the same time the day before, not with the row's median: within a day the
  daily rhythm made every busy afternoon red. Days are compared with the row's median day.
- Several picked workflows (`wf=a,b`) keep the small charts and Split | Stack: the user chose them, so they stay few.
- No new fbmcp-c endpoint: Explore asks once per workflow. With hundreds of workflows,
  `summaries/totals?By=workflow,day` in one request is still the plan.

## What D4 built, and where it differs from the plan

- The breadcrumb (`crumbs` in `graphs/view.ts`) replaces the filter chips. A crumb goes back up to its level and
  drops everything below it; the time range is not a level and stays. The Overview is the first crumb.
- One sentence replaces the three number cards (Events, Sources, Peak): the events, the sources, and "× before".
  The line that says what a bar is moves under the chart.
- "Break down by Sources | Categories" and a "Log lines ›" link replace the three tabs. Categories is hidden, not
  dimmed, when there are none.
- Sources are ranked by "× before" (only changes past the thresholds count), then by events. One more request per
  view reads the sources of the period before.
- Not built yet: the measure picker that would replace Events | Flows, the "Outcome" and "Rule" breakdowns, the
  usual band behind the chart, the "⋯" menu for Linear | Log and zoom, and splitting `graphs-page.ts` into smaller
  files. They change more than the page's shape and are left for later steps.

## What D5 built, and where it differs from the plan

- Flows has the Events shape (`graphs/rules-panel.ts`): the cards and the six number boxes are gone. With several
  rules and none picked, a sentence and one list of rules, the ones that got worse than the period before first.
  With one rule there is no list: it opens at once.
- An open rule has one sentence (flows, share failed or timed out, p95, each with "× before"), one chart with an
  Outcomes | Duration switch (`measure`), and "Break down by Outcomes | Sources" with "Flows ›".
- The duration chart shows p95 only; "All percentiles" brings back the band, p99, p50 and the average.
- The two side rankings (Slowest sources, Most failed) are one list now, which follows the chart's measure.
- The rule's flows are a level of the drill-down (`tab=rows`, the "Flows" crumb), not always under the charts.
- "× before" for rules uses the Overview's thresholds (`FAIL_RATIO`, `FAIL_MIN`, `SLOW_RATIO`, `SLOW_MIN`).
- Comparisons stay on screen while the next ones load, in Events too, so they do not blink on each live refresh.
- Not built: one measure picker in place of Events | Flows. The switch stays: the two views answer different
  questions ("how often", "did it work"), and one menu would hide Flows from users who do not know it is there.
  Sources are ranked by size of the problem, not yet by "× before" per source.

## What D6 built, and where it differs from the plan

- The usual band (`charts/usual.ts`, drawn by `charts/time-chart.ts`): the middle half of the days shown, behind the
  bars, and their median as a dashed line over them. It comes from the days already on screen, so it costs no
  request. Only for one workflow's chart of days (each small chart has its own); none under 3 days, as planned.
- The band is the usual of the range shown, not of the 14 days before it like the Overview. On 7 days or more it is
  close, and it needs nothing new; a spike in the range does not move it, because it is percentiles.
- The "⋯" menu (CDK menu) holds zoom, move, Linear | Log and the layout of several workflows. The chart header keeps
  only its title, the hint and "⋯".
- Not built: the band on the Flows charts (outcomes and p95). Their buckets are not days (up to 160 per range), so
  the band would need the rule totals per day as a second request. Left for later.

## What D7 built, and where it differs from the plan

- fbmcp-c has a new tile kind, `workflows` (`TileSpec.cs`, its tests and the OpenAPI file); daph's client is
  generated from it. It takes a range, a terminal and a `limit` (default 10 rows), no workflow, and only the
  `heatmap` chart.
- The tile draws Explore's heatmap (`graphs/workflow-heatmap.ts`, without its search box) and lists how many more
  workflows it left out. The "All workflows" template is that one tile, plus "Needs attention" and the agents,
  instead of two tiles per workflow.
- Number tiles already used "× usual" since D1. "Top sources" tiles now show "2.7×" too, instead of "+1,234".
- The tile asks fbmcp-c once per workflow, like Explore. With hundreds of workflows,
  `summaries/totals?By=workflow,day` in one request is still the plan.

## Open questions

1. **Workflow groups.** With hundreds of workflows, should a workflow config get a `group` (such as "ATM", "Network")
   so L0 can fold by group? That needs fbmcp-w and fbmcp-c.
2. **"× usual" or percent.** "2.7× usual" reads better for large changes; "−4%" reads better for small ones. This plan
   uses "× usual" and leaves small changes grey without a number. Is that right for your users?
3. **Overview and Explore L0.** They become the same list over different times. Should they merge into one page with
   a time range (Overview = the last 24 hours), or stay two entries in the header?
