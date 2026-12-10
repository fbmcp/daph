# Caching aggregates

Drilling down and back up asks the same questions again. The data service answers repeats from memory.

## How the cache works

- **Key**: the exact request. Workflows, totals, histograms and category counts are cached. Row pages and single rows
  are not, because they change with every filter and page.
- **Value**: the promise, not the result. Two components asking the same thing at the same moment share one request.
- **Size**: at most 64 entries, least recently used evicted.
- **Errors are not cached**, so the next read tries again.

## Why repeats really repeat

fbmcp-c picks histogram bucket widths from a fixed ladder aligned to the Unix epoch, daily ranges snap to whole UTC
days, and URL times are written without milliseconds. Together these make the same view produce the same request
string, so Back, Forward and re-opening a level hit the cache.

## Invalidation

New data makes cached aggregates stale. Invalidation clears the cache and bumps a version signal that every workspace
view watches, so all of them reload. Uploads, ingestion, a saved view and a saved config invalidate.
