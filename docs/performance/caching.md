# Caching aggregates

Drilling down and back up asks the same questions again. `DataService` (`src/app/core/data.ts`) answers repeats from
memory.

## How the cache works

- **Key:** the exact request, for example `hist:` + `JSON.stringify(params)` (`data.ts:79`). Workflows, totals,
  histograms and series are cached. Row pages and single rows are not: they change with every filter and page.
- **Value:** the `Promise`, not the result. Two components asking the same thing at the same moment share one request.
- **Size:** at most 64 entries (`data.ts:55`). A `Map` keeps insertion order; a hit is moved to the end, and the first
  entry (least recently used) is evicted (`data.ts:98`).
- **Errors are not cached.** A failed promise removes itself (`data.ts:108`), so the next read tries again.

## Why repeats really repeat

fbmcp-c picks histogram bucket widths from a fixed ladder aligned to the Unix epoch
(`fbmcp-c/src/Fbmcp.Api.Core/Search/RowHistogramService.cs:43`). Daily ranges snap to whole UTC days
(`view.ts:41`). URL times are written without milliseconds (`view.ts:96`). Together these make the same view produce
the same request string, so Back, Forward and re-opening a level hit the cache.

## Invalidation

New data makes cached aggregates stale. `DataService.invalidate()` clears the cache and bumps a `version` signal
(`data.ts:61`). Every graphs resource includes `version` in its params, so all of them reload. The Graphs page calls it
when a live view refreshes: after a work item finishes, and every 30 s while the tab is visible
(`graphs-page.ts:1088`). See [../features/live-updates.md](../features/live-updates.md).

## On the server side

fbmcp-c also caches chart answers and tags them with an `ETag` built from its data version and the query, sent with
`Cache-Control: no-cache` (`fbmcp-c/src/Fbmcp.Api/Operator/ChartCache.cs`). daph does nothing special for this. It is
fbmcp-c's own work, so the same question from another browser is answered from memory.
