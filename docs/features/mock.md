# Mock mode

With `"mock": true` in `public/config.json` (the default in this repository), daph runs with no fbmcp-c and no
Keycloak. Every screen works on generated data. It is for development and demos.

## How it is switched in

- `app.config.ts:32` installs `mockInterceptor` instead of the OIDC interceptor, and does not set up OIDC at all.
- `mockInterceptor` (`src/app/mock/mock-interceptor.ts`) answers every request whose path starts with `/api/v1/`.
  It imports `mock-api.ts` on first use, so the generator is a separate lazy chunk.
- `LiveService` imports `mock-stream.ts` instead of opening a network stream (`core/live.ts:118`).
- The `signedIn` guard lets everyone in.

## What it generates

`mock-api.ts` has three workflows (`atm-errors`, `printer-faults`, `network-timeouts`) and 48 terminals
(`T-001` … `T-048`). Counts come from a rate model per workflow and terminal: a daily rhythm, a few quiet terminals
that find nothing, and bursts on one terminal for an hour or two a few times a week (`rate`, `mock-api.ts`).
Two incidents are always going on (`INCIDENT`), so the Overview has something to list: from 10 hours before the page
loaded, T-031's printer keeps faulting (printer-faults more than doubles); from 8 hours before, payments fail and
time out 5× as often and card reads take 4× as long, on every terminal.
The noise comes from a hash of the inputs, so the same question always gets the same answer, and every drill-down
level adds up to the level above it. It produces more than a million matched rows a day.

Every workflow counts one category, `fault`: the row's message as is. Each message has a fixed share of its workflow's
matches (`messageShares`), so the category ranking, the daily category bars and the rows filtered by
`Attrs={"fault":"…"}` agree with the other levels (`mock-api.ts:366`).

Every row also has a `session` attribute, `S<terminal number>-<ten-minute block>`, the same for every workflow on
that source in those ten minutes, like a session or transaction id in real logs. `GET /rows` with
`Attrs={"session":"…"}` returns that source's lines of those ten minutes in every workflow. ATM errors burst on a
source ten minutes after network timeouts burst there (`inBurst`), so the two workflows are linked. Both feed
Explore's ways of linking workflows ([graphs.md](graphs.md#linking-workflows)).

`atm-errors` has two rules in its latest revision (`RULE_CONFIGS`, `mock-api.ts:521`): `payment`, a sequence with an
expected `auth` step and a forbidden `error` step, and `card-read`, a duration. Their instances follow the workflow's
matches (`RULE_MODELS`, `mock-api.ts:555`): about 92% complete, and while a terminal has a burst, more fail and time
out, and the durations get much longer. `/rules`, `/rules/totals`, `/rules/histogram`, `/rules/durations` and
`/rows?Rule=…` answer from that model (`mock-api.ts:664`–`mock-api.ts:905`), so the cards, charts, rankings and the
listed instances agree. Rule rows carry the same attributes as fbmcp-w writes: `outcome`, `failed_step`,
`duration_ms`, and per step `_ms`, `_file`, `_line` and `_raw`.

The histogram uses the same bucket-width ladder as fbmcp-c, and lumps series past `MaxSeries` into one "Other"
series with key `null`, like the server.

AI mode works too: `mock-api.ts` keeps dashboards in memory (one sample, "Operations"), checks tile specs at
`/tiles/check`, and answers `/rows/series` for attribute tiles. A scripted assistant (`ai/mock-assist.ts`) answers
questions instead of fbmcp-assist. Questions about payments or card reads get rule tiles (outcomes, or durations
for "how long" questions). See [ai-mode.md](ai-mode.md).

Workflow groups (`/workflow-groups`) are kept in memory too, with one sample, "Terminal faults" (`atm-errors` and
`printer-faults`), and checked like fbmcp-c. A reload brings the sample back.

Saving a workflow checks `If-Match` and answers 412 on a mismatch, like the server. Answers are delayed by 60–180 ms
to look like a network.

The sandbox (`mock-sandbox.ts`) does not run fbmcp-w: a line matches when its level is ERROR or WARN, card lines
are steps of a `card` rule, and the rows come back in the engine's NDJSON shape so the page's mapping is used. The
terminal comes from the file name (`ATM-0412_app.log` → `ATM-0412`) or the machine name. Saving as a new workflow
works until the page reloads.

## Simulated runs

`mock-work.ts` keeps work items and computes their state from wall-clock time on every read: an agent claims a pending
item after a few seconds, the run reports its stages and files, then its result. Some runs fail or are abandoned.
The list, the run page and the streams agree, because they all compute "now" the same way. `mock-stream.ts` checks
for changes once a second, like fbmcp-c's streams.

Also simulated: the activity log, five audit chains (agent-4's is broken), tokens per agent, run statistics (`run.resources`
events and `result.stats`), two sources that went dark (T-009 for three days, T-022 since three days ago) and storage
numbers in each agent's `native` object, so the Fleet page has something to show. They live in
`mock-admin.ts`, `mock-work.ts` and `mock-api.ts`.

## Keeping it true

When an operator endpoint the portal uses changes in fbmcp-c, change `mock-api.ts` too, so mock mode keeps
answering what the real server answers.
