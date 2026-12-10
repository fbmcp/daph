# Bounded memory

A portal tab can stay open for days with live updates. Everything daph keeps is bounded, and everything it opens is
closed with the component that opened it.

## Bounded data

| What                | Bound                                                 |
| ------------------- | ----------------------------------------------------- |
| Cached aggregates   | 64 entries, least recently used evicted               |
| Points per chart    | a few hundred buckets per series                      |
| Rows in the table   | one page: 25, 50 or 100                               |
| Work list           | 200 items, plus live changes since the last load      |
| Past run events     | 5000                                                  |
| Event stream buffer | only the incomplete last line is kept between chunks  |

The live changes for the work list are cleared whenever the list reloads.

## Everything opened is closed

- **Streams.** Each stream has an abort controller; stopping it ends the request and its reader. The reconnect sleep
  also wakes on abort.
- **Timers.** The run-duration ticks and the usage tracker are cleared on destroy.
- **Charts.** The chart and its resize observer are destroyed with the component.
- **Editor.** The CodeMirror view is destroyed with the editor page.
