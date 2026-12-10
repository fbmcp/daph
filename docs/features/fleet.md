# Fleet

The Fleet tab shows only when some workflow adds events over time. It is named after the shared source label (`dataset.source.label`, for example Terminals), else Fleet. A tab named after the subject label (Subjects) opens the subject page (`app.ts`).

`src/app/fleet/fleet-page.ts` (`/fleet`) compares every terminal with its own usual day (the average of the 14 days
before) and puts the ones that need a look first. The 24 hours end at the newest ingested data (`DataClock`, see
[overview.md](overview.md#newest-data-not-the-clock)). The rules are the Overview's terminal rule (`overview/attention.ts`,
including a workflow's own thresholds), so a red terminal is one the Overview lists.

| State  | Meaning                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------ |
| Red    | At least 4× its usual day, and at least 200 more events (or events where there usually are none) |
| Amber  | Half that distance: at least 2× and 100 more                                                     |
| Dashed | Gone quiet: it usually sends at least 200 a day and sent a tenth of that or less                 |
| Plain  | As usual                                                                                         |

The page has three parts:

- **Summary**: one panel with a bar showing each state's share, then how many terminals are in each state, and all events in the last 24 hours against the usual day.
  Click a state to show only those terminals.
- **Needs a look**: one card per red, amber or quiet terminal, worst first. Each card says why, shows the last 24 hours
  against the usual day, the change in percent, a 14-day sparkline (the last bar is the last 24 hours, the dashed line
  the usual day), when its last event came and the workflow that makes it unusual.
- **All terminals**: a table with the same numbers for every terminal, or colored tiles ("Tiles").

Find a terminal or workflow by name, or pick the workflows to count with the workflow picker (all, one, or any set;
see [graphs.md](graphs.md)). With more than one, the worst one names the terminal. Several workflows are asked one at
a time, because fbmcp-c's summaries filter by one workflow, and added up (`totalsOf` in `core/data.ts`). Click
a terminal for its detail: the numbers, a larger sparkline, its 10 latest events and a link to Explore.

Only appended events count (`isTimed` in `core/dataset.ts`). Records, measurements and exported (snapshot) workflows
have no usual day, so they are not in the picker and not on the map; with none picked, the page asks for the timed
workflows by name (`readWfs` in `fleet-page.ts`).

Data: `GET /summaries/totals?By=workflow,terminal` for the last 24 hours, `By=workflow,terminal,day` for the 14 whole
days before today (the sparklines), `GET /overview` for thresholds and `GET /summaries/totals?By=terminal` (all time), so
a terminal that sent nothing in either window still shows as normal. Its `lastTs` is "Last event" ("—" when the backend
has none). It reads the full terminal list, not the Overview's "biggest terminals". The detail reads
`GET /rows?Terminal=…` for the last 24 hours, newest first, 10 rows.

## TV mode

`/fleet?kiosk=1` hides the header and controls, shows all terminals as tiles, and reads again every minute
([dashboards.md](dashboards.md#tv-mode)).

When no workflow adds events over time, the map says so and points to the Overview, instead of saying no terminal has sent data.
