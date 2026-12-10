# Caching aggregates

Drilling down and back up asks the same questions again. `DataService` (`src/app/core/data.ts`) answers repeats from
memory.

## How the cache works

- **Key:** the exact request, for example `hist:` + `JSON.stringify(params)` (`data.ts:71`). Workflows, totals,
  histograms and category counts are cached. Row pages and single rows are not: they change with every filter and page.
- **Value:** the `Promise`, not the result. Two components asking the same thing at the same moment share one request.
- **Size:** at most 64 entries (`data.ts:47`). A `Map` keeps insertion order; a hit is moved to the end, and the first
  entry (least recently used) is evicted (`data.ts:110`).
- **Errors are not cached.** A failed promise removes itself (`data.ts:108`), so the next read tries again.

## Why repeats really repeat

fbmcp-c picks histogram bucket widths from a fixed ladder aligned to the Unix epoch
(`fbmcp-c/src/Fbmcp.Api.Core/Search/RowHistogramService.cs:43`). Daily ranges snap to whole UTC days
(`view.ts:34`). URL times are written without milliseconds (`view.ts:101`). Together these make the same view produce
the same request string, so Back, Forward and re-opening a level hit the cache.

## Invalidation

New data makes cached aggregates stale. `DataService.invalidate()` clears the cache and bumps a `version` signal
(`data.ts:86`). Every workspace resource includes `version` in its params, so all of them reload. The upload dialog and
the ingestion wizard call it when data arrives, and a saved view or config does too (`ui/upload-dialog.ts`,
`workspaces/workspace-shell.ts`, `core/workflow-views.ts`). See [../features/live-updates.md](../features/live-updates.md).

## On the server side

fbmcp-c also caches chart answers and tags them with an `ETag` built from its data version and the query, sent with
`Cache-Control: no-cache` (`fbmcp-c/src/Fbmcp.Api/Operator/ChartCache.cs`). daph does nothing special for this. It is
fbmcp-c's own work, so the same question from another browser is answered from memory.
