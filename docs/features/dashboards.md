# Dashboards

A dashboard is a page of tiles (small charts) that a user arranges for themselves: the numbers they look at every
day, without setting up the Workbench each time. Dashboards work with or without an assistant
([ai-mode.md](ai-mode.md)); the assistant is one more way to make tiles.

The page is `/dashboards` and `/dashboards/<id>`, in the header for everyone signed in with a usable license.

## Three ways to make a tile

1. **Add tile** from the dashboard, an empty place in the grid or `/dashboards?add=1`. The form asks, in plain words:
   - what to show: Events, Sources, Categories, Numbers, Measures, Flows or Status;
   - the workflows: all, one, or a set of 2 to 20 for the tiles that take a set;
   - for a value by group: the value, the aggregation and the field to group by, optionally a field of another
     workflow linked by the subject;
   - an optional source, and for events over time a split by workflow, source, archive or file;
   - how many values or lines to keep, an optional text, and the time range (including custom dates);
   - a title, made from the choices until the user types their own.

   A preview draws the tile with real data while the user picks. "Add tile" has fbmcp-c check the tile, then adds it to
   the open dashboard or makes a first one.

2. **Pin from the Workbench.** The **Pin** button keeps the analyzer's current view for the current workflow and range,
   in an existing dashboard or a new one.

3. **Ask** the assistant, and keep a tile from the answer ([ai-mode.md](ai-mode.md)).

A tile holds all workflows, one, or a set of 2 to 20. A rule, category or number tile holds exactly one, because those
belong to one workflow's config. Several workflows over time are split by workflow, so each keeps its own line.

## Workflow groups

A workflow may carry `dataset.group`, a label shown as group pills above the Monitoring dashboard and in the workflow
picker. Picking a pill filters the dashboard to that group; All clears it, and Other covers workflows without a
group. The URL keeps workflow ids, never the group name. Groups are managed in [Settings](settings.md).

## New dashboard

**New dashboard** offers templates, all over the last 7 days:

| Template         | Tiles                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| Blank            | None.                                                                                              |
| Operations       | What needs attention, the agents, the newest runs, and a note.                                     |
| All workflows    | One workflows heatmap tile for every workflow, what needs attention, and the agents.               |
| One per workflow | The events number, the events over time, the top terminals, and each rule's outcomes and durations. |

Every tile can be changed or removed afterwards.

## Tiles

| Kind            | Shows                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------ |
| `total`         | One number, its change against the period before, and a daily sparkline.                    |
| `timeline`      | Matches over time, split by workflow, terminal, archive or file.                            |
| `terminals`     | Terminals ranked by matches, each with its change.                                          |
| `categories`    | Values of one category, ranked.                                                             |
| `categoryTrend` | Values of one category per day.                                                             |
| `attribute`     | An attribute's average, minimum, maximum or last value over time.                           |
| `measures`      | A dataset value by group, optionally grouped by a field of a linked workflow.               |
| `ruleOutcomes`  | A rule's instances per outcome over time.                                                   |
| `ruleDurations` | A rule's p50, p95 and p99 over time, in seconds.                                            |
| `workflows`     | Every workflow against its own usual, the most unusual first.                               |
| `attention`     | The attention signals, for all workflows, one, or a set.                                    |
| `runs`          | The newest runs.                                                                            |
| `agents`        | Every enabled agent, online or last seen.                                                   |
| `note`          | A text note.                                                                                |

Status tiles show the present, so they have no range, terminal or chart. Attention compares the last 24 hours with the
usual day, like the Monitoring verdict ([attention.md](attention.md)). Each line opens its run or Settings > Agents.

Rule tiles name a workflow and a rule, because rule names are unique per workflow only. See [rules.md](rules.md).

Ranges are resolved like fbmcp-query does: `last_7d` is the 7 most recent UTC calendar days including today;
`last_24h` is the last 24 hours. "The period before" is the same number of days just before. Changes on the period
before follow the attention rule: colored only when far off.

## Working with the dashboard

- **Layout**: a grid of 12 columns and rows of 40 px. Tiles fill gaps on their own, can sit side by side or stack, and
  stretch to fill their rows.
- **Move**: drag a tile by its header.
- **Size**: drag the right edge for a width of ¼, ⅓, ½, ⅔, ¾ or full row, and the bottom edge for a height of 4 to 24
  rows. "Fit height to content" restores the content height.
- **Chart**: the tile menu draws the same data another way. Over time: bars, line, area, pie, donut, histogram,
  heatmap or table. Rankings: bars, pie, donut, histogram or table. Values that do not add up (averages, medians,
  percentiles) are drawn as dots on a scale that fits them, with a dashed line for the overall value; counts and sums
  stay bars.
- **Two factors at once**: a measures tile as a grid, one row per value of the first factor and one column per value of
  the second, from a subject join.
- **Who the best are**: a measures tile shows the share of everyone with a factor against the share among the top
  subjects.
- **Value order**: a workflow can say how a dimension's values rank, lowest first.
- **Expand**: shows the tile large; arrow keys go to the other tiles.
- **Edit tile**: the same form, filled from the tile.
- **Remove**: the tile goes at once, and Undo puts it back.
- Changes show at once and save one after the other. A failed save puts the dashboard back.

## The filter bar

Under the dashboard's name: **Time**, **Workflows** and **Source**, each "Each tile's own" until set.

A tile follows a filter unless it has its own:

- **Time**: every tile follows, except one with a fixed from–to range.
- **Workflows**: a tile of all workflows takes the pick; a tile of other workflows keeps its own.
- **Source**: a tile without a terminal takes it; one with another terminal keeps its own.

A tile that keeps something of its own shows a small lock beside its title. Filters change only what is shown, never
the saved tiles. They are saved with the dashboard, and a link can set them in the URL.

## Old data

Archives can hold logs that are months old. Tile ranges count back from the newest ingested data, so the tiles show
those days. When the chosen time has no data, the filter bar says when the newest data is and offers the 7 days up to
it.

## Sharing

A dashboard is private until its owner shares it. **Share** offers:

- **Named people**, each **can view** or **can edit**;
- **Everyone who signs in can view it**, read-only for every signed-in user.

| Access   | Sees | Changes tiles, title, filters | Shares, deletes |
| -------- | ---- | ----------------------------- | --------------- |
| owner    | yes  | yes                           | yes             |
| can edit | yes  | yes                           | no              |
| can view | yes  | no                            | no              |

An editor's save never changes the visibility or the owner. Two people saving at once is a revision conflict, and daph
applies the change again to the newer copy. **Make a copy** makes a private copy with the same tiles and filters.

## TV mode

Open a dashboard with `?kiosk=1` for a NOC screen: the header, the license banner, the filter bar, the chat and every
edit control are hidden. Add `&rotate=60` to show each visible dashboard in turn. The flag lives in the URL.

## Folders

A dashboard may sit in a folder. The dashboard picker and Settings > Appearance group by folder. The folder is kept
when a user with edit access saves.

## Where dashboards are kept

Dashboards are saved in fbmcp-c, one owner each. Others see one only once it is shared with them. The URL holds the
open dashboard. Every change is saved with a revision check.
