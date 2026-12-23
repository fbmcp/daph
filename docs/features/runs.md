# Runs

A run is fbmcp-w running one workflow over some archives, or over the API or database the workflow names. In fbmcp-c it starts as a work item, which an agent claims.
The Runs screens start work, watch it, cancel it and start it again. They live under Settings: `/settings/runs` and
`/settings/runs/{workId}`.

## The list

The list loads up to 200 work items, optionally filtered by status. Changes from the work stream merge in as they
arrive: a changed item replaces its old version, and a new one goes on top. Running items show a ticking duration.

Runs an agent starts by itself (a cycle or local run) have no work item. While one is going, it is listed on top
under All and Running, with the rows it has sent. It has no page of its own. When it ends, it is in History only.

States read as people say them: Waiting, Running, Cancelling, Succeeded, Partly succeeded, Failed, Cancelled,
Abandoned.

## Starting a run

The New run form asks for a workflow, an optional revision (empty means the latest), one archive path per line, an
optional agent, and optional `NAME=value` settings for this run:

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

A workflow that reads an API or a database takes no archives: the form hides that field and sends `archives: null`.

`requestId` is made once per opened form, so pressing Start twice creates the work once.

## One run

The run page loads the work item and the run's past events. If the run is still going, it follows the run's stream
from the last event it has, until the result arrives. Events are de-duplicated.

Each event is shown with a short label and detail, for example a finished file with its path and match count. A
progress bar estimates how far the run is.

### Run statistics

Under the counters, a Statistics panel shows what the run cost: files parsed, records read, log size, rows out and
refused, rows per second, CPU and memory over time. The numbers come from the run's result and its events, whichever
the agent reports. Each is optional and shows "—" when not reported.

For CPU and memory the agent sends resource events every few seconds. They describe the whole agent process, so
overlapping runs share them.

A run that read an API or a database also shows the source: its name, pages, requests, records, and whether the
position for the next read was saved.

### History

History lists every run, not only the work list's newest 200, 25 a page, with rows and rows per second. A row opens
its work item when the run came from one. A run that is going on shows Running. An unfinished run that
sent nothing for 10 minutes shows stopped.

## While data is ingested

The header shows a small "Ingesting" mark whenever a run is going on, and opens Runs. daph asks fbmcp-c for the active
runs every 4 seconds, once for the whole app, and not while the tab is hidden (`core/active-runs.ts`). A run shows up
when its first rows reach fbmcp-c.

- **Cancel run** (while waiting or running) asks for confirmation. A running agent stops at its next lease check.
- **Run again** (for abandoned or cancelled work) creates a new work item and opens it.
