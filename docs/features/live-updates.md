# Live updates

fbmcp-c pushes changes as Server-Sent Events, and daph reads them with `fetch`.

## Two streams

| Stream                     | Opened by                 | Event                                          | Used for                                    |
| -------------------------- | ------------------------- | ---------------------------------------------- | ------------------------------------------- |
| `/api/v1/stream/work`      | The app shell, once       | `work`: a changed work item                    | Runs list, run detail state, the Live badge |
| `/api/v1/stream/runs/{id}` | The run page, while going | `run-event`: one run event; ends at the result | Run detail's events                         |

The live service exposes three signals: the stream's state, the latest work change, and a counter bumped when a work
item finishes.

## Why `fetch`

`EventSource` cannot send an `Authorization` header, and a token is never put in a URL. The reader sends the bearer
token and the last event id, and parses the stream incrementally. It follows the event-stream rules: all line endings,
multi-line data, and comments as keep-alives.

## Reconnecting

After any error the stream reconnects, waiting 1 second, then twice as long each time up to 30 seconds, with a little
random jitter. A successful message resets the wait. On reconnect it sends the last event id, so nothing is lost.
401, 403 and 404 stop the stream, because retrying would not help.

## How the Runs pages use it

The Runs list and a run's detail read the live signals. A new work item updates the list; a finished item updates its
row and the detail's events without a reload. The header's Live badge shows the stream's state.

Workspace dashboards do not subscribe to the stream. They reload on navigation and when data is invalidated.

## Example

```
event: work
id: 2026-12-02T09:14:03.512Z
data: {"workId":"01JE…","workflowId":"monitoring-errors","status":"finished",
       "resultStatus":"succeeded","finishedAt":"2026-12-02T09:14:03.512Z"}
```

This sets the latest work change and bumps the finished counter.
