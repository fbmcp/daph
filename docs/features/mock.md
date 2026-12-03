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
that find nothing, and bursts on one terminal for an hour or two a few times a week (`mock-api.ts:126`).
The noise comes from a hash of the inputs, so the same question always gets the same answer, and every drill-down
level adds up to the level above it. It produces more than a million matched rows a day.

Every workflow counts one category, `fault`: the row's message as is. Each message has a fixed share of its workflow's
matches (`messageShares`), so the category ranking, the daily category bars and the rows filtered by
`Attrs={"fault":"…"}` agree with the other levels (`mock-api.ts:366`).

The histogram uses the same bucket-width ladder as fbmcp-c, and lumps series past `MaxSeries` into one "Other"
series with key `null`, like the server.

AI mode works too: `mock-api.ts` keeps dashboards in memory (one sample, "Operations"), checks tile specs at
`/tiles/check`, and answers `/rows/series` for attribute tiles. A scripted assistant (`ai/mock-assist.ts`) answers
questions instead of fbmcp-assist. See [ai-mode.md](ai-mode.md).

Saving a workflow checks `If-Match` and answers 412 on a mismatch, like the server. Answers are delayed by 60–180 ms
to look like a network.

## Simulated runs

`mock-work.ts` keeps work items and computes their state from wall-clock time on every read: an agent claims a pending
item after a few seconds, the run reports its stages and files, then its result. Some runs fail or are abandoned.
The list, the run page and the streams agree, because they all compute "now" the same way. `mock-stream.ts` checks
for changes once a second, like fbmcp-c's streams.

## Keeping it true

When an operator endpoint the portal uses changes in fbmcp-c, change `mock-api.ts` too, so mock mode keeps
answering what the real server answers.
