# Charts get aggregates, never rows

fbmcp-c can hold millions of matched rows. daph stays fast because the browser never receives them for a chart. Every
chart is drawn from a few hundred numbers that fbmcp-c computes.

## The rule

| Chart                            | Source                                    | Numbers received                       |
| -------------------------------- | ----------------------------------------- | -------------------------------------- |
| Matches, range of 3 days or more | Daily summaries, one request per workflow | days × workflows                       |
| Matches, shorter range           | The row histogram                         | at most 400 buckets × at most 8 series |
| Terminal ranking, shorter range  | The row histogram with one bucket         | at most 20                             |

Rows are read only for the records table, one page at a time (25, 50 or 100), and for one opened row.

## Summaries below and above 3 days

Summaries are written by fbmcp-w per terminal and UTC day, so they cannot split a day. Below 3 days the page switches
to the row histogram, which fbmcp-c counts at any width from 1 second up. Above it, summaries are cheaper: fbmcp-c
sums summary rows that are already grouped per terminal and day.

## Buckets follow the screen

The page asks for about one bucket per 6 px of chart, with a floor and a ceiling. More numbers than pixels would add
nothing to the picture.

fbmcp-c turns the requested count into a bucket width from a fixed ladder aligned to the Unix epoch. Bucket edges
therefore do not move when the user pans or returns, and the same request repeats exactly.

## Small series stay visible

In a stacked bar, a workflow with a few matches next to one with tens of thousands would be less than a pixel. Each
non-zero series gets a minimum visible height, and the rest of the bar is shared by count, keeping the total exact. The
log scale shows bars side by side instead, so orders of magnitude compare directly.
