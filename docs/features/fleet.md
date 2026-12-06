# Fleet

`src/app/fleet/fleet-page.ts` (`/fleet`) shows every terminal as one cell, colored by how far its last 24 hours are from its
own usual day (the average of the 14 days before). The rules are the Overview's terminal rule (`overview/attention.ts`,
including a workflow's own thresholds), so a red cell is a terminal the Overview lists.

| Cell   | Meaning                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------ |
| Red    | At least 4× its usual day, and at least 200 more events (or events where there usually are none) |
| Amber  | Half that distance: at least 2× and 100 more                                                     |
| Dashed | Gone quiet: it usually sends at least 200 a day and sent a tenth of that or less                 |
| Plain  | As usual                                                                                         |

Click a cell for the reason and a link to Explore on that terminal. Pick one workflow, or all (the worst workflow names the
cell). Data: `GET /summaries/totals?By=workflow,terminal` for the last 24 hours and for the 14 whole days before today, plus
`GET /overview` for thresholds and `GET /summaries/totals?By=terminal` (all time), so a terminal that sent nothing in either window still shows as normal. It reads the full terminal list, not the Overview's "biggest terminals".

## Where terminals are

A terminal is only a name in the API, so places come from an optional file, `terminals.json`, next to `config.json`:

```json
{ "terminals": { "T-001": { "site": "Athens", "x": 14, "y": 16 } } }
```

`site` groups terminals into panels; `x` and `y` are percentages of the site's floor plan (0 to 100). With positions for
every terminal of a site, "Floor plan" draws them there; otherwise (and under "Grid") they are a grid. Terminals not in the
file go under "Not on the map"; without a file, all are one grid. The demo file maps the 48 mock terminals; replace it with
the customer's. Wrong entries are ignored.

## TV mode

`/fleet?kiosk=1` hides the header and controls, and reads again every minute ([dashboards.md](dashboards.md#tv-mode)).
