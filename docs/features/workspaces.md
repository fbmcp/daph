# Workspaces: home, dashboards and Look closer

## Home

In a portal for own houses (`crudUrl` is set), Home and the menu are about the houses: see [houses.md](houses.md). The
workspaces are then the cities of the **Market** ([houses.md](houses.md#market)), and this part does not apply.

The portal opens on **Home** (`/home`). It answers "what needs me today?" before anything else:

- **A greeting and one sentence**, such as "3 things need a look in the last 24 hours" when monitoring workspaces are
  present. For deployments without monitoring workspaces (such as hotels, schools, financial or real estate), it reads
  "Nothing needs a look today" without monitoring spike copy.
- **Executive overview.** Always shown above the existing Home sections, in two modes:
  - **Without AI mode:** A 4-cell KPI strip (workspace health, activity/records, operations run & agent health, and data
    freshness) paired with deterministic Quick Answers (what needs attention, biggest movement,
    pipeline health, and the newest automatic briefing when present).
  - **With AI mode:** The same instant 4-cell KPI strip (with a subtle **Latest briefing** link in the section header
    when an automatic report exists), plus an inline **Quick answer** bar with preset-aware starter chips and saved
    questions that streams a compact answer card directly on Home (including live tool steps, up to two charts,
    follow-up chips, and an option to open in full chat).
- **Needs a look.** Everything that needs attention, worst first: monitoring event spikes (for monitoring workspaces only), rules, failed
  runs and offline agents. Each line links to the page to act on it. See [attention.md](attention.md). The section is
  left out when there are no monitoring workspaces and no alerts.
- **Your data.** One card per workspace. Monitoring cards show the events of the last 24 hours, the change against the
  usual day, a sparkline of the last two weeks, and a "No spikes" status pill when quiet. Non-monitoring cards (hotels,
  schools, financial, real estate) show total stored records across their workflows, the dataset's date coverage, and an
  "Up to date" (or "No data yet") status pill.

Home reads four answers (the overview, all-time workflow totals, the recent runs and the agents), however many
workspaces there are.
It no longer jumps straight into the dashboard when there is only one workspace.

A workspace is a set of workflows that describe the same domain, grouped by `dataset.dashboard` or inferred from the
dataset. Each card opens `/w/{slug}`.

A workflow can also run only rules and have no rows (`dataset.dashboard.role` is `rules`). It is not a workflow to
the user: it is left out of the pickers, the counts and the heatmap, and it makes no workspace on its own. Its rules
show in the workspace of its `dashboard.title`, like any other rule. See [rules.md](rules.md).

A real-estate workspace has up to three tabs: **Asking prices** with agencies' listings ([homes.md](homes.md)), **Sold
prices** with registered sales or rents, and the **Map** ([map.md](map.md)). With listings alone it has no Sold prices:
adverts are not sales.

**Explore data** in the header opens [Look closer](#look-closer) with starter questions for the workspace.

## Finding things: the command bar

The search box in the top bar (or Cmd-K / Ctrl-K) opens the **command bar**. Typing filters every workspace,
the custom boards and the settings pages; Enter opens the highlighted one. When AI mode is on, the first
line asks the assistant the typed question. In a workspace, the workspace's own chat answers it, in the page's scope;
elsewhere the chat beside the custom boards does. In a portal for own houses it finds houses, guests and tenants first ([houses.md](houses.md#search)). Saved questions are listed too. **Reports** is also here.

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
- **Rules**, one section per question, such as "When were terminals out of service?". See [rules.md](rules.md).
- **Records.** Folded until "Show records" is pressed. A text search or an opened row opens it by itself. The row
  drawer shows one row with its context.

## Look closer

The button is on every chart and figure. It opens a panel over the dashboard with the same data, period and filters:

- **The question as a sentence.** Each underlined word is a picker: the value, how it is worked out, and one or two
  groups. Fields are shown by their labels, and data by its name, not its workflow id.
- **The chart.** A line for time, a grid for two groups, bars or a table otherwise. Click a bar or drag on a line to
  narrow.
- **Filters.** Is, is not, contains, a range, empty and present.
- **Matching records** under it always follow the same filters, with a text search and the row drawer.
- **Pin** keeps the view on a board. **Turn into a rule** (operators and admins) opens the [rule form](rules.md) filled
  from it.

The panel has its own address, so it can be shared and Back closes it.

## The other dashboards

- **Schools**: subject-linked records and measurements, cohorts, incidents, factor impact, a watchlist, a subject
  directory and Compare. See [subjects.md](subjects.md).
- **Hotels**: revenue trend, income-statement waterfall, entity performance and snapshots.
- **Financial**: candlesticks, a market screener, a session heatmap and the largest moves.
- **Real estate**: sales by month, the middle price by type, and every sale.

Each of them also has one section per rule of its workflows. See [rules.md](rules.md).

The presets share the charts and the drill controls, and differ in which measures and breakdowns they consider
meaningful.

A row's source (`@source`) is labelled with the workspace's entity (Terminal, Symbol) unless a subject field is the
entity (Student, Property). Then the source is the file the row came from, and it keeps the workflow's own source
label (File, Workbook).

## Custom boards

`/dashboards` is separate from workspaces: a custom dashboard holds tiles from any workflow and can be shared. See
[dashboards.md](dashboards.md).
