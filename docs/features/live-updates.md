# Live updates

fbmcp-c pushes changes as Server-Sent Events. daph reads them in `src/app/core/live.ts` and `src/app/core/sse.ts`.

## Two streams

| Stream                            | Opened by                            | Event                                                          | Used for                                    |
| --------------------------------- | ------------------------------------ | -------------------------------------------------------------- | ------------------------------------------- |
| `GET /api/v1/stream/work`         | The app shell, once (`app.ts:363`)   | `work`: a changed work item                                    | Runs list, run detail state, the Live badge |
| `GET /api/v1/stream/runs/{runId}` | The run page, while the run is going | `run-event`: one run event; the stream ends after `run.result` | Run detail event list                       |

`LiveService` exposes three signals: `state` (`off`, `connecting`, `live`, `retrying`), `work` (the latest change),
and `finished` (bumped when a work item finishes).

## Why `fetch` and not `EventSource`

`EventSource` cannot send an `Authorization` header, and a token must never go in a URL. So `readSse`
(`sse.ts:75`) uses `fetch`, sends `Authorization: Bearer …` and `Last-Event-ID`, and feeds the body to an incremental
parser (`SseParser`, `sse.ts:15`). The parser follows the WHATWG rules: `\n`, `\r\n` and `\r` line endings, a line
ending split across two chunks, multi-line `data`, and `:` comments as keep-alives.

## Reconnecting

`LiveService.follow` (`live.ts:76`) reconnects after any error, waiting 1 s, then twice as long each time up to 30 s,
plus up to 0.5 s of random jitter. A successful message resets the wait. On reconnect it sends the last event id it saw,
so nothing is lost. 401, 403 and 404 stop the stream, because retrying would not help.

## How the Runs pages use it

The Runs list and a run's detail read `LiveService.work`, `finished` and `state`. A new work item updates the list; a
finished item updates its row and the detail's events without a reload. The header's Live badge shows the stream's
state.

Workspace dashboards do not subscribe to this stream. Their resources use `DataService.version`, which changes when
data is invalidated (an upload, a config save, a saved view), and they reload on navigation.

## Example

```
event: work
id: 2026-12-02T09:14:03.512Z
data: {"workId":"01JE…","workflowId":"monitoring-errors","status":"finished","resultStatus":"succeeded","finishedAt":"2026-12-02T09:14:03.512Z",…}

```

This sets `work` and bumps `finished`; the Runs list and an open run detail update from the signals.
