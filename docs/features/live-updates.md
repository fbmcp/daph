# Live updates

fbmcp-c pushes changes as Server-Sent Events. daph reads them in `src/app/core/live.ts` and `src/app/core/sse.ts`.

## Two streams

| Stream | Opened by | Event | Used for |
|---|---|---|---|
| `GET /api/v1/stream/work` | The app shell, once (`app.ts:278`) | `work`: a changed work item | Runs list, run detail state, Explore refresh, the Live badge |
| `GET /api/v1/stream/runs/{runId}` | The run page, while the run is going | `run-event`: one run event; the stream ends after `run.result` | Run detail event list |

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

## How Explore uses it

The Explore page is live when its range reaches the present (within 2 minutes) and `live=off` is not in the URL
(`graphs-page.ts:581`). While live it re-reads its view:

- when a work item finishes (`LiveService.finished` changes), and
- every 30 s while the tab is visible, because data from agent cycles arrives without a work item
  (`graphs-page.ts:888`).

Re-reading clears `DataService`'s cache and bumps its `version`, so every chart resource reloads. A preset range slides
to the new "now"; a fixed range is read again as it is.

## Example

```
event: work
id: 2026-12-02T09:14:03.512Z
data: {"workId":"01JE…","workflowId":"monitoring-errors","status":"finished","resultStatus":"succeeded","finishedAt":"2026-12-02T09:14:03.512Z",…}

```

This sets `work`, bumps `finished`, and a live Explore page reloads its aggregates.
