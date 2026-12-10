# Bounded memory

A portal tab can stay open for days with live updates. Everything daph keeps is bounded, and everything it opens is
closed with the component that opened it.

## Bounded data

| What                | Bound                                                | Where                                     |
| ------------------- | ---------------------------------------------------- | ----------------------------------------- |
| Cached aggregates   | 64 entries, least recently used evicted              | `core/data.ts:47`                         |
| Points per chart    | a few hundred buckets per series                     | `graphs/view.ts`, `graphs/query-model.ts` |
| Rows in the table   | one page: 25, 50 or 100                              | `graphs/rows-table.ts:30`                 |
| Work list           | 200 items, plus live changes since the last load     | `runs/runs-page.ts:347`                   |
| Past run events     | 5000                                                 | `runs/run-detail.ts:399`                  |
| Event stream buffer | only the incomplete last line is kept between chunks | `core/sse.ts:42`                          |

The live changes for the work list are cleared whenever the list reloads (`runs-page.ts:388`).

## Everything opened is closed

- **Streams.** Each stream has an `AbortController`. `LiveService.stop()` and the run page's destroy hook abort it,
  which ends the `fetch` and its reader (`core/live.ts:48`, `runs/run-detail.ts:365`). The backoff sleep also wakes on
  abort.
- **Timers.** The run-duration ticks and the usage tracker are cleared on destroy (`runs-page.ts:530`,
  `runs/run-detail.ts:480`, `core/usage.ts`).
- **Charts.** `plot.destroy()` and `ResizeObserver.disconnect()` run on destroy (`charts/time-chart.ts`).
- **Editor.** The CodeMirror view is destroyed with the editor page (`settings/workflow-editor.ts`).
