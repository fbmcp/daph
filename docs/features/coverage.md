# Coverage

`src/app/coverage/coverage-page.ts` (`/coverage`) answers: did every source (terminal) send its data, day by day, and where
did it stop? The numbers come from `coverage-model.ts`, which the dashboard's `coverage` tile uses too.

## Days with data

`GET /summaries/totals?By=terminal,day` for the last 30 days, ending yesterday (today is still arriving). When the newest
data is older (`DataClock`), the 30 days end with the newest data's day instead, and the page says "up to 31 Dec 2025".
The failed flows use the 24 hours up to the newest data too. A day counts for a
source when a run summarized it that day (`runs > 0`), whether or not it matched anything ("checked, nothing found" is
coverage). Per source:

- **Complete**: every day from its first day to yesterday.
- **Gaps**: days missing in between, shown as ranges ("Dec 3 – Dec 5"). A source one day behind is late, not missing, and is
  not listed until a second day passes.
- **No data for N days**: nothing for two days or more, counted back from yesterday.

The workflow picker (all, one, or any set; see [graphs.md](graphs.md)) narrows the days to those workflows' runs.
Several workflows are asked one at a time and added up per source and day (`totalsOf` in `core/data.ts`), so a day
counts when any of them summarized the source.

A source starts counting at its first day in the window, so a new terminal has no gap before it existed. A source with no
data at all in the window is not in the totals, so it cannot be listed: that is the one case this page cannot see.
The list shows the sources that need a look first; "Show complete sources" adds the rest. A row opens Explore on that source.

`GET /summaries/totals` is not paged and has no row cap in fbmcp-c: it is grouped in the database and returns one row per terminal and day (48 sources × 30 days is 1,440 rows).

## Failed flows

The last 24 hours' flows that failed over all flows that ran, per workflow, against the usual day (`GET /overview`, the same
numbers as the Overview). A rate more than twice its usual, and at least 1%, is red. This is the flow-level failure rate;
rows refused inside a run are in that run's statistics ([runs.md](runs.md)).

## Retention and storage

Per agent: how long it keeps archives, how many it holds, how much space they use. Nothing in the API types these, so the
page reads the agent's free-form `native` object (`GET /agents`): `retentionDays`, `storageBytes` and `archives`, flat or
under `storage`. fbmcp-w reports them from its backup folder every 10 minutes: files and bytes held, and
`backup.retentionDays` when it is set. A dash means the agent does not report it; for retention it also means backups are
kept for ever.

## On a dashboard

The `coverage` tile (Add tile > Status) lists the worst sources: "T-009: 3 days missing · 27/30 days". It may name a
workflow, takes no time range, and each line opens Explore on that source.
fbmcp-c accepts the `coverage` kind (and the dashboard `folder`) since its migration `DashboardFolders`.
