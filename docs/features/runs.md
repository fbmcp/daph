# Runs

A run is fbmcp-w running one workflow over some archives. In fbmcp-c it starts as a work item, which an agent claims.
The Runs screens let people start work, watch it, cancel it and start it again. They live under Settings
(`/settings/runs`, `/settings/runs/:workId`); the old `/runs` links redirect there.

## The list

`src/app/runs/runs-page.ts` loads up to 200 work items (`GET /api/v1/work?PageSize=200`), optionally filtered by status
(`?status=` in the URL). Changes from the work stream are merged in as they arrive: a changed item replaces its old
version, a new one goes on top (`runs-page.ts:356`). Running items show a ticking duration. On phones each run is a card that names its fields.

States read as people say them (`status.ts:8`): Waiting, Running, Cancelling, Succeeded, Partly succeeded, Failed,
Cancelled, Abandoned.

## Starting a run

The New run form asks for a workflow, an optional revision (empty means the latest), one archive path per line, an
optional agent, and optional `NAME=value` settings for this run. It sends:

```json
POST /api/v1/work
{
  "workflowId": "monitoring-errors",
  "revision": null,
  "archives": ["D:\\backups\\T-007\\2026-12-01.zip"],
  "sets": ["LOG_LEVEL=WARN"],
  "targetAgentId": null,
  "requestId": "6f1c…"
}
```

`requestId` is made once per opened form (`runs-page.ts:409`), so pressing Start twice creates the work once.
A 403 says the operator role is needed; a 400 shows fbmcp-c's validation messages.

## One run

`src/app/runs/run-detail.ts` (`/settings/runs/:workId`) loads the work item, then the run's past events
(`GET /api/v1/runs/{runId}/events?limit=5000`). If the run is still going, it follows
`/api/v1/stream/runs/{runId}` from the last `seq` it has, until `run.result` arrives (`run-detail.ts:394`).
Events are de-duplicated by `seq`.

Each event is shown with a short label and detail, for example `file.finished` becomes
"File done · logs/app.log · 1,204 matched" (`run-detail.ts:488`). A progress bar estimates how far it is: archive
checks count for the first tenth, finished files for the rest.

### Run statistics

Under the counters, a Statistics panel shows what the run cost: log files parsed, records read, log size, rows out (and
refused), rows per second, CPU and memory (with a small line over time). `run-stats.ts` reads them from the run's
`result` (`GET /runs/{runId}`) and its events, whichever the agent sends. **None of these is typed by the API**, so each
is optional and shows "—" ("not reported"). For each number the first source wins:

| Number          | `result.stats.<key>` / `result.<key>`     | Else                                                                          |
| --------------- | ----------------------------------------- | ----------------------------------------------------------------------------- |
| Files parsed    | `files`                                   | count of `file.finished` events                                               |
| Records read    | `records`                                 | sum of `recordsSeen` on `file.finished`                                       |
| Log size        | `bytes`                                   | sum of `size` on `archive.checked`                                            |
| Rows out        | `rows`, `rowsOut`                         | `rowsOut` of the last `stage.finished` that has it, then the run's `rowCount` |
| Refused         | `rejected`                                | sum of `rowsRejected`                                                         |
| Time            | `durationMs`                              | first event to finish (`firstEventAt` to `finishedAt`)                        |
| Rows per second | `rowsPerSec`                              | rows ÷ time (needs a run of at least 1 s)                                     |
| CPU, memory     | `cpuAvgPct`, `cpuPeakPct`, `ramPeakBytes` | mean and peak of `cpuPct`, peak of `ramBytes` over `run.resources` events     |

For CPU and memory the agent should send a `run.resources` event every few seconds with `{ "cpuPct": 41, "ramBytes":
512000000 }` (its own process). fbmcp-w sends all of these (`stats` in the `run.result`, and `run.resources` events every 3 seconds; see its
`docs/features/run-stats.md`), and fbmcp-c stores them as they come. The CPU and memory are the whole agent process's, so
overlapping runs share them. An older agent shows only what its events carry.

### History

"History" (`/settings/runs?view=history`) lists every run, not only the work list's newest 200: `GET /runs`, 25 a page, with rows
and rows per second. A row opens its work item when the run came from one.

- **Cancel run** (while waiting or running) asks for confirmation, then `POST /work/{id}/cancel`. A running agent stops
  at its next lease check.
- **Run again** (for abandoned or cancelled work) calls `POST /work/{id}/retry` and opens the new work item.
