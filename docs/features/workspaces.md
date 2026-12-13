# Workspaces: home, dashboards and the Workbench

## Home

The portal opens on **Home** (`/workspaces`). It answers "what needs me today?" before anything else:

- **A greeting and one sentence**, such as "3 things need a look in the last 24 hours". For a user with houses or
  with only property sales it reads "Nothing needs you today" or "3 things need a look today".
- **Needs a look.** First the user's own houses: overdue maintenance, and today's arrivals, departures and tasks. Then
  everything that is far from its usual day, worst first: event spikes, rules, runs and agents. Each line links to the
  page to act on it. See [attention.md](attention.md). The section is left out when every workspace is property sales,
  the user has no houses and nothing spikes.
- **Your houses.** The user's own houses this week, when they have any: arrivals, maintenance, this month's income, and what comes
  after today.
  See [houses.md](houses.md).
- **Your data.** One card per workspace: the events of the last 24 hours, the change against the usual day, a
  sparkline of the last two weeks, and whether anything in it needs a look.

Home reads three answers (the overview, the recent runs and the agents), plus the houses summary where the deployment
has houses, however many workspaces there are.
It no longer jumps straight into the dashboard when there is only one workspace.

A workspace is a set of workflows that describe the same domain, grouped by `dataset.dashboard` or inferred from the
dataset. Each card opens `/w/{slug}`.

A workflow can also run only rules and have no rows (`dataset.dashboard.role` is `rules`). It is not a workflow to
the user: it is left out of the pickers, the counts and the heatmap, and it makes no workspace on its own. Its rules
show in the workspace of its `dashboard.title`, in the Flows section, like any other rule. See [rules.md](rules.md).

The real-estate workspace also has the **My houses** sector, beside its analytics. See [houses.md](houses.md).

A workspace's analytics has two views, switched in its header:

- **Dashboard**: built for the workspace's preset.
- **Workbench**: ad-hoc slicing and dicing, plus the matching records.

## Finding things: the command bar

The search box in the top bar (or Cmd-K / Ctrl-K) opens the **command bar**. Typing filters every workspace, its
Workbench, the custom boards and the settings pages; Enter opens the highlighted one. When AI mode is on, the first
line asks the assistant the typed question. In a workspace, the workspace's own chat answers it, in the page's scope;
elsewhere the chat beside the custom boards does. Saved questions are listed too. **Reports** is also here.

With AI mode on, **✦ Ask** in a workspace's header opens the assistant beside the dashboard. It knows the
workspace's vertical, its workflows and what the page shows (period, filters, subject). Home's findings and the
Monitoring verdict have **✦ Explain** buttons ([ai-mode.md](ai-mode.md)).

## Presets

The preset decides the dashboard: `monitoring`, `schools` (Subjects), `hotels` (Entities), `financial` (Series) or
`real-estate` (Transactions). A workflow's `dataset.dashboard.preset` wins; otherwise daph infers it from the dataset's
fields and shape.

Every dashboard keeps the selected workflows, range, entity and filters in the URL, so a link or a Back step restores
the same view.

## The dashboard layout

Every preset uses the same order, top to bottom, so each dashboard reads the same way:

1. **Scope.** Two lines: when (range, dates, history: back, forward, reset), then what (the entity picker, the
   dashboard's own pickers, and a chip for each pick that no picker shows). It stays under the top bar while the page
   scrolls on wide screens.
2. **The answer.** A sentence on whether the workflows need a look, then the headline figures.
3. **01 · Over time.** The main chart, full width.
4. **02 · Breakdown.** Where the figures come from.
5. **Records**, always last. The matching rows, narrowed by everything above.

The presets differ only in the figures, the chart and the breakdowns they consider meaningful.

## The Monitoring dashboard

For timed event workflows:

- **Scope.** The first line holds the range, the dates and the history. The second holds the entity picker, the Group
  dropdown and the workflow picker, then a chip per field filter or focus. The pickers already show the picked
  workflows and entity, so those get no chips here. A zoom finer than whole days shows as text in place of the date
  inputs. Back and forward undo the view's own picks
  (scale, fleet filter, the Breakdown tab, facet tab, rule chart); the browser's buttons undo the scope. Reset clears
  both.
- **Verdict and KPIs.** A sentence on whether the workflows need a look, then one strip of
  clickable figures.
- **Over time.** One bar chart over the range; drag to zoom, click a bucket to slice every panel.
- **Breakdown**, one tab at a time:
  - **Terminals** (the entity label): one card per source. A card shows the state as a dot and a word, the events of
    the last 24 hours, the recent days as a sparkline, and the last 24 hours against the usual day. Click a card to
    isolate that entity. The state filter lists only states that have cards; the search shows from nine cards up.
  - **Categories**: value facets; a click adds a filter chip.
- **Flows**, a section of its own, shown only when a rule can be plotted: rule outcomes and durations. See
  [rules.md](rules.md).
- **Records.** Folded until "Show records" is pressed. A text search or an opened row opens it by itself. The row
  drawer shows one row with its context.

## The Workbench

The Workbench analyzes one workflow at a time:

- **The question as a sentence.** "Show _duration_ as _average_ grouped by _terminal_ then by _none_": each
  underlined word is a picker.
- **Metric and aggregation.** A measure and an aggregation: average, sum, min, max, p50, p90, first, last or count.
- **Group by.** One dimension for bars, a table or a grid; two dimensions for a grid.
- **Visualization.** Auto picks a line chart for time series, a grid for two dimensions, bars or a table otherwise.
  Click a bar or drag on the line chart to narrow.
- **Filters.** Equality, inequality, contains, numeric range, empty and present tests.
- **URL state.** The metric, aggregation, dimensions and filters live in the URL.
- **Pin.** The current view becomes a dashboard tile.
- **Insights.** Short statements derived from the answer.

Under it, **Matching records** shows the same range and filters, with a text search and the row drawer.

## The other dashboards

- **Schools**: subject-linked records and measurements, cohorts, incidents, factor impact, a watchlist, a subject
  directory and Compare. See [subjects.md](subjects.md).
- **Hotels**: revenue trend, income-statement waterfall, entity performance and snapshots.
- **Financial**: candlesticks, a market screener, a session heatmap and the largest moves.
- **Real estate**: market trend, median price by type and tenure, and the sales registry.

Each of them also has a **Rules · Flows** section when one of its workflows has a rule with flows in the range: one
tab per rule, the duration or outcome chart, and a list of the flows. With the range set to All, the chart covers the
first to the last day that has flows. Click a bar or drag a range to zoom the dashboard to it. See
[rules.md](rules.md).

The presets share the charts and the drill controls, and differ in which measures and breakdowns they consider
meaningful.

A row's source (`@source`) is labelled with the workspace's entity (Terminal, Symbol) unless a subject field is the
entity (Student, Property). Then the source is the file the row came from, and it keeps the workflow's own source
label (File, Workbook).

## Custom boards

`/dashboards` is separate from workspaces: a custom dashboard holds tiles from any workflow and can be shared. See
[dashboards.md](dashboards.md).
