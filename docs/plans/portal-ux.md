# Plan: a simpler portal (landing page, dashboards, one clear drill-down)

Status: M1 to M7 built (2026-12-05, not committed; M6 and M7 also changed fbmcp-c).

This plan has three parts:

1. A new landing page that says what needs attention.
2. Dashboards that anyone can build, with or without AI.
3. One simple mental model for the whole portal, keeping the drill-down.

## What is wrong today

These are the problems this plan fixes. Each was seen on the running portal in mock mode.

1. **The landing page answers the wrong question.** `/graphs` opens on "Matches: 33,239,498" and 30 almost equal
   bars. It says how much was read, not whether anything is wrong. A user cannot tell good from bad from it.
2. **The main chart adds things that do not add up.** It stacks ATM errors, network timeouts and printer faults into
   one total. That sum has no meaning, and a large workflow hides a small one that is getting worse.
3. **Rules look like a part of the main chart, but they are not.** The Rules tab sits under the "Matches" chart, so
   people read it as a breakdown of it. It is a different thing: matches count log lines; rules check transactions
   (did a payment complete, how long did it take). The filters also act differently (the workflow filter picks which
   rules show; the row search does nothing to them).
4. **Tabs come and go.** Categories and Rules show only for some workflows, so the page changes shape as you filter.
5. **Dashboards live only in AI mode.** The Classic | AI switch hides Graphs, Runs and Settings. A user without an
   assistant cannot make a dashboard, and a dashboard tile cannot be opened in the drill-down.
6. **No comparison.** The Graphs page shows numbers without "compared to what". AI tiles have "vs the period before";
   Graphs does not.
7. **Internal words.** Matches, rows, summaries, instances, outcomes. People think in events, transactions and
   terminals.

## The mental model

Everything in the portal answers one of four questions. Each question has one word, and each word means the same
everywhere.

| Question                            | Word in the UI   | What it is today                               |
| ----------------------------------- | ---------------- | ---------------------------------------------- |
| What do we watch?                   | **Workflow**     | A workflow config                              |
| How often did it happen?            | **Events**       | Matches (matched log lines)                    |
| Did the process work, and how fast? | **Transactions** | Rule instances, with an outcome and a duration |
| Where?                              | **Terminal**     | Terminal                                       |

Two more words stay as they are: **Rules** (the definitions of transactions, in Settings) and **Log lines** (the
raw rows, at the bottom of every drill-down).

The drill-down stays. It just always follows the same path, and a breadcrumb shows it:

```
Overview › atm-errors › Events › Last 7 days › T-013 › Log lines › one line
Overview › atm-errors › Transactions › payment › Failed › T-022 › one transaction
```

Every step is one click deeper; every crumb is one click back. The browser's Back still works because the state stays
in the URL.

## New navigation

```
[logo]  Overview   Dashboards   Explore   Runs   Settings            [Ask ⌘K]  [theme]  [account]
```

- **Overview** is the new landing page (part 1). `/` goes there.
- **Dashboards** are the user's own pages of tiles (part 2). They come out of AI mode.
- **Explore** is today's Graphs page, simplified (part 3). `/graphs?...` redirects to `/explore?...` with the same
  parameters, so old links keep working.
- **Ask** replaces the Classic | AI switch. It opens the chat as a side panel on any page. It shows only when an
  assistant is configured, as today. AI stops being a separate mode.

---

## Part 1: the Overview (landing page)

The Overview answers three questions in this order: is the system working, what needs attention, and how is each
workflow doing.

### Layout

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ● 46 of 48 agents online   ● 3 runs running   ✕ 1 run failed today   Data: 4 min ago │  ← system status
├──────────────────────────────────────────────────────────────────────────────────────┤
│ Needs attention                                                                       │
│  ▲ printer-faults: 2.4× more events than usual today, mostly T-031      ╱╲_  [Open]  │
│  ▲ atm-errors › payment: 6.1% failed (usually 1.2%)                     _╱‾  [Open]  │
│  ▲ atm-errors › card read: p95 8.2 s (usually 3.9 s)                    __╱  [Open]  │
│  ✕ Run 812 failed on agent ag-07                                               [Open]  │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ Workflows                                                     [Today | 7 days | 30 days]│
│ ┌ atm-errors ───────────┐ ┌ network-timeouts ─────┐ ┌ printer-faults ───────┐         │
│ │ 412,301 events  −3%   │ │ 1,02M events   +1%    │ │ 98,442 events  +140%  │         │
│ │ ▁▂▂▃▂▂▃  (own scale)  │ │ ▃▃▃▂▃▃▃               │ │ ▁▁▁▁▂▅█               │         │
│ │ Top: T-013            │ │ Top: T-046            │ │ Top: T-031            │         │
│ │ Transactions          │ │ (no rules)            │ │ (no rules)            │         │
│ │  payment  98.8% ok ██▌│ │                       │ │                       │         │
│ │  card read p95 3.9 s  │ │                       │ │                       │         │
│ └───────────────────────┘ └───────────────────────┘ └───────────────────────┘         │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ Your dashboards:  Operations · Payments · + New dashboard                             │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

### What each part does

- **System status.** Agents online, runs running, runs failed today, and how fresh the data is. The license
  warning moves into this strip instead of a separate banner. Each item links to Runs or Settings > Agents.
  Data: `GET /agents`, `GET /work` (already live through `LiveService`).
- **Needs attention.** A short list, worst first, at most 8 items. Each item is one sentence in plain words, a small
  sparkline and an Open button that lands in Explore, already filtered. When nothing stands out it says
  "Nothing unusual in the last 24 hours" so the user knows the check ran.
- **Workflow cards.** One card per workflow, never stacked together. Each card has its own scale, so a small workflow
  that doubles is visible. A card shows events, the change on the period before, a sparkline, the top terminal, and,
  when the workflow has rules, one line per rule (completed share or p95). The card title opens Explore on the
  workflow's Events; a rule line opens its Transactions.
- **Your dashboards.** Shortcuts to the user's dashboards (part 2).

### How "needs attention" is decided

Simple, explainable rules. Every item says why it is there ("usually 1.2%").

| Signal                 | Raised when                                                                              | Data                                   |
| ---------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------- |
| Events spike           | Today is at least 2× the daily average of the last 14 days, and at least 100 events more | `summaries/totals?By=day` per workflow |
| Terminal spike         | One terminal holds more than 50% of a spike                                              | `summaries/totals?By=terminal`         |
| Transactions fail more | Failed + timeout share today is at least 2× the 14-day share, and at least 20 failures   | `rules/totals?By=day,outcome`          |
| Transactions slow down | p95 today is at least 1.5× the 14-day p95                                                | `rules/durations`                      |
| Run failed             | A run failed in the last 24 hours                                                        | `GET /work`                            |
| Agent offline          | An enabled agent has not been seen for 15 minutes                                        | `GET /agents`                          |

- The thresholds live in one place (`overview/attention.ts`) as constants. They are pure functions, tested like
  `view.ts`.
- Later, a workflow can set its own thresholds in its config (an `attention` block). Not in v1.
- Everything is computed in daph from endpoints that exist today. With many workflows this is many requests; if the
  Overview takes longer than 1 s on real data, add one `GET /api/v1/overview` to fbmcp-c that returns the same list.
  Measure first.

### Start page

Settings > Appearance gets "Start page: Overview / a dashboard". A team that lives in one dashboard can open on it.

### Empty states

- No workflows: "No workflows yet" with a link to Settings > Workflows.
- Workflows but no data: "No runs yet" with a link to start a run.
- Old data only: the page says "Latest data is from 2 Nov" and uses those days, like Graphs does today.

---

## Part 2: configurable dashboards

Most of the machinery exists already: the 12-column grid, drag, resize, chart types, tile specs, storage in fbmcp-c
with `If-Match`, and `/tiles/check`. What is missing is a way to build a dashboard without AI, and links between
dashboards and the drill-down.

### 2.1 Take dashboards out of AI mode

- Move the dashboard code from `src/app/ai/` to `src/app/dashboards/`: `dashboards.ts`, `ai-tile.ts` (as
  `tile.ts`), `tile-loader.ts`, `tile-data.ts`, and the grid part of `ai-page.ts`.
- `ai-page.ts` splits into `dashboard-page.ts` (the grid) and the chat panel, which stays in `ai/`.
- Routes: `/dashboards` (list) and `/dashboards/:id`. `/ai` and `/ai/:id` redirect there with the chat open.
- The dashboards need no assistant. The `assistant` guard stays only on the chat.

### 2.2 Add a tile by hand

An **Add tile** button opens a short form. Each step has plain words, and a live preview of the tile shows on the
right while the user picks.

1. **What to show**: Events count · Events over time · Top terminals · Category values · Category over time ·
   A number from the log lines · Transaction outcomes · Transaction durations. (These are today's tile kinds,
   renamed.)
2. **Workflow**, then what the kind needs: a rule, a category or an attribute (lists from `GET /rules`,
   `GET /categories`, `GET /rows/attrs`).
3. **Time range**: follows the dashboard (default), or a fixed one.
4. **Chart**: the chart types the tile menu offers today.
5. **Title**: filled in for the user, editable.

The form builds the same `TileSpec` the assistant builds, checks it with `POST /tiles/check`, and adds it.
No backend change.

### 2.3 Pin from Explore

Every chart in Explore gets a **Pin** button. It turns the current view (workflow, terminal, range, rule, category)
into a `TileSpec` and adds it to a dashboard the user picks. This is the main way to build a dashboard: find
something in the drill-down, pin it. The mapping is a pure function (`viewToSpec` in `dashboards/spec.ts`), tested.

### 2.4 Open a tile in Explore

Every tile gets **Open in Explore** (and a click on a bar does the same, for that bar's time). It does the reverse
mapping (`specToView`). So a dashboard is a set of starting points for the drill-down, not a dead end.

### 2.5 Dashboard filters

A dashboard gets its own bar: time range, and optional workflow and terminal filters. Tiles follow it unless they have
their own fixed range or filter (a small lock icon says so). So "show me this dashboard for T-013, last 24 hours" is
one change, not twelve.

- Needs fbmcp-c: an optional `filters` object on `DashboardDto` and `SaveDashboardRequest`
  (`range`, `from`, `to`, `workflow`, `terminal`). Until then, the filters live in the URL only.

### 2.6 Templates

**New dashboard** offers: Blank · Overview of all workflows (one total and one timeline per workflow) · One workflow
(total, timeline, top terminals, categories, and its rules) · One rule (outcomes, durations, worst terminals). They are
built from `GET /workflows` and `GET /rules` in daph, so a new user gets a useful dashboard in one click.

### 2.7 Later (needs fbmcp-c)

- **Shared dashboards**: today each dashboard has one owner and nobody else sees it. A "Share with everyone
  (read-only)" option needs a `visibility` field and a read rule in fbmcp-c.
- **More tile kinds**: an attention list (part 1's list as a tile), runs and agents status, and a text note.

---

## Part 3: a simpler Explore, with the drill-down kept

Explore is today's Graphs page with four changes.

### 3.1 Events and Transactions are two separate views

At the top of Explore, right under the filters, two big tabs: **Events** and **Transactions**.

- **Events** shows what Graphs shows today without the Rules tab: the events chart, then Terminals, Categories and
  Log lines.
- **Transactions** shows what the Rules tab shows today: one card per rule, outcomes over time, durations over time,
  worst terminals, and the transactions themselves.
- Each view has one line under its title that says what a bar is. For example: "Each bar is the number of log lines
  that matched atm-errors in one day." and "Each bar is the number of payments that started that hour, colored by how
  they ended."
- The URL gets `view=events|transactions` (events is the default). `tab=rules` redirects to `view=transactions`.

This removes the confusion between the main graph and the rules: they are never on screen together, and each has its
own title and explanation.

### 3.2 No more adding up unrelated workflows

- With one workflow, the chart is as today.
- With several (or all), the chart becomes **small multiples**: one small chart per workflow, each with its own scale,
  in the workflow's color. A click on one picks that workflow. The headline shows one number per workflow, not a sum.
- The stacked chart stays available as "Stack" in the chart menu for people who want it.

### 3.3 The page does not change shape

- Tabs always show. A tab that does not apply is greyed out with the reason: "atm-errors counts no categories. Add a
  `categories` block to its config." with a link to the editor. The same for Transactions without rules.
- The row search moves into the Log lines tab, because it filters only the log lines, not the charts.

### 3.4 Every number has a comparison

Headline numbers get "vs the period before" (+12%), like AI tiles already have (`tile-data.ts`). The same pure code
is reused.

### 3.5 Breadcrumb instead of chips

The filter chips become one breadcrumb (see the mental model above). Each crumb removes everything after it. Reset
stays.

---

## Order of work

Each milestone is usable on its own. Sizes are rough.

| #   | Milestone                                                                                                                                                          | Main files                                                                  | Backend                                     | Size        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------- | ----------- |
| M1  | Navigation and words: Overview · Dashboards · Explore · Runs · Settings; `/graphs` → `/explore` redirects; Ask button instead of the mode switch; glossary applied | `app.ts`, `app.routes.ts`, labels in `graphs/`                              | none                                        | S           |
| M2  | Explore: Events / Transactions views, stable tabs, search in Log lines, comparisons, one-line explanations                                                         | `graphs-page.ts` (split it: it is 1,244 lines), `rules-panel.ts`, `view.ts` | none                                        | M           |
| M3  | Overview page: status strip, workflow cards, needs attention                                                                                                       | new `overview/overview-page.ts`, `overview/attention.ts` (+ spec)           | none (measure; maybe `GET /overview` later) | M           |
| M4  | Dashboards out of AI mode, Add tile form, Open in Explore, Pin from Explore, templates                                                                             | new `dashboards/`, `ai/` shrinks to the chat                                | none                                        | M–L         |
| M5  | Small multiples for several workflows                                                                                                                              | `charts/`, `graphs-page.ts`                                                 | none                                        | S           |
| M6  | Dashboard filters, start page setting                                                                                                                              | `dashboards/`, `settings/appearance.ts`                                     | fbmcp-c: `filters` on dashboards            | S + backend |
| M7  | Shared dashboards, more tile kinds                                                                                                                                 | `dashboards/`                                                               | fbmcp-c: `visibility`, new tile kinds       | M + backend |

M1 and M2 fix most of the confusion and need no backend. M3 is the biggest visible change.

### What M1 and M2 built, and where it differs from the plan

- The header is Explore · Dashboards · Runs · Settings, plus an Ask button. Overview is not in it yet: it comes
  with M3, and `/` opens Explore until then.
- Dashboards still live at `/ai` and still need an assistant: moving them out is M4. Until the chat is a side panel
  (M4), Ask opens the dashboards page with the chat open and the cursor in it (`/ai?ask=1`).
- On phones, Ask is hidden and the header links scroll sideways.
- Explore has the Events / Transactions views, always-shown tabs with explained empty states, the search inside the
  Log lines tab, "vs the period before" on the events number, and one line saying what a bar is.
- Going from Transactions to Events drops the picked rule (Back brings it back). This keeps old
  `tab=rows&rule=…` links meaning Transactions without any other special case.
- The filter chips stay; the breadcrumb (3.5) is not built. The chips now show only what applies to the open view
  (a rule in Transactions; a category or a search in Events).
- The code and file names stay `graphs/` and `GraphsPage`, and the doc stays `docs/features/graphs.md`, so links
  from other repositories keep working. Only what people see changed.

### What M3 built, and where it differs from the plan

- `/overview` is the start page (`/`, the logo, unknown addresses), first in the header. See
  [../features/overview.md](../features/overview.md).
- The window is fixed: the last 24 hours against the usual day (the 14 whole days before today). The plan's
  "Today | 7 days | 30 days" switch on the workflow cards is left out; Explore covers other ranges.
- "Transactions slow down" compares the p95 of `rules/totals` (last 24 hours against 14 days), not
  `rules/durations`: the totals already carry the percentiles, so it needs no extra request.
- Terminals are a signal of their own (4× their usual day), not only a note on a workflow spike.
- An offline agent sorts first; failed runs sort after the data signals.
- The license warning stays in its own banner; it did not move into the status strip.
- The start page setting (Settings > Appearance) is still M6.
- The demo data has two standing incidents so the page has something to show.

### What M4 built, and where it differs from the plan

- `/dashboards` is in the header for everyone; `/ai` redirects there. The files moved from `ai/` to `dashboards/`;
  `ai/` keeps only the chat. See [../features/dashboards.md](../features/dashboards.md).
- **Add tile**: a form in plain words with a live preview; fbmcp-c checks the tile before it is added. Empty places
  in the grid and the Overview's "+ Add a tile" open it.
- **Pin** in Explore, beside the view's explanation. **Open in Explore** in the tile menu and the expanded view.
- **New dashboard** offers templates: Blank, All workflows, and one per workflow.
- The chat stays beside the dashboard grid, and shows only when an assistant is configured. The plan's side panel
  on every page is not built.
- A tile holds one workflow or all of them, not a picked set of several.
- The template "per workflow" includes each of its rules' outcomes and duration.

### What M5 built, and where it differs from the plan

- Several workflows in Explore's Events view show as small multiples: one chart each, with its own scale, its
  events and its change. A bar opens that workflow at that time; the name shows only that workflow.
- "Stack" is a Split | Stack switch beside the scale switch (`layout=stack` in the URL), not an item in a chart menu,
  because Explore has no chart menu.
- The headline "Events" number is still the sum of the shown workflows, with its change; the per-workflow numbers
  are on each small chart instead.
- Dashboards' "New dashboard" chooser moved to its own file (`dashboards/template-chooser.ts`).

### What M6 built, and where it differs from the plan

- The dashboard filter bar: time, workflow and terminal, with a lock on tiles that keep their own. See
  [../features/dashboards.md](../features/dashboards.md).
- The filters are saved with each dashboard: fbmcp-c got an optional `filters` object on `DashboardDto` and
  `SaveDashboardRequest` (migration `DashboardFilters`, checks in `DashboardService.CheckFilters`, unit and
  integration tests, OpenAPI updated). Filters in the URL win until the bar is changed.
- Category tiles ignore the terminal filter, because fbmcp-c's category tiles take no terminal.
- A tile of another workflow keeps its own workflow (with the lock), rather than being emptied by the filter.
- "Top terminals" ignores the terminal filter.
- Settings > Appearance > Start page: the Overview or a dashboard, saved in this browser (`localStorage`), like the
  theme. The logo now leads to `/`, so it follows the start page.

### What M7 built, and where it differs from the plan

- Sharing is one switch: private, or shared read-only with every signed-in user. There are no groups or editors.
  Others can make a private copy. fbmcp-c got `visibility`, `ownerName` and `mine` on `DashboardDto` (migration
  `SharedDashboards`) and returns 403 when someone else's dashboard is changed or deleted.
- Four new tile kinds, checked by fbmcp-c: `attention`, `runs`, `agents` and `note`. They show the present and take
  no range, terminal or chart. The Overview's numbers moved to `overview/overview-numbers.ts` so the attention tile
  can reuse them.
- A new "Operations" template uses them.
- Opening a dashboard by its link now works for any dashboard, not only the first one: the page used to read the
  route's id before Angular set it.
- fbmcp-assist (fbmcp-ai) still has its own list of tile kinds, so the assistant does not propose the new ones yet.

## Tests and docs

- Pure logic gets Vitest specs, like `view.spec.ts` and `rules.spec.ts`: `attention.spec.ts` (each signal, edge
  cases with no data), `spec.spec.ts` (`viewToSpec` and `specToView` round trip), redirect parameter mapping.
- The mock API gets one workflow that spikes and one rule that fails more today, so the Overview has something to
  show in mock mode (`mock/mock-api.ts`).
- Docs: new `docs/features/overview.md` and `docs/features/dashboards.md`; `graphs.md` becomes `explore.md`;
  `ai-mode.md` shrinks to the chat; `architecture.md` and the README list the new modules.

## Open questions

1. **Words.** Is "Events" and "Transactions" right for your users, or do they already say "matches" and "rules"?
2. **Explore default.** Should Explore always open on one workflow (simpler), or keep "All workflows" as the default
   with small multiples?
3. **AI as a mode.** This plan removes the Classic | AI switch and makes Ask a side panel everywhere. Is that what you
   want, or should AI mode stay a separate place?
4. **Shared dashboards.** Needed in the first version, or later?
5. **Attention thresholds.** Fixed in daph for v1 (this plan), or per workflow in the config from the start?
