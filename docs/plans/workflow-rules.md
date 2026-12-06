# Plan: business rules on workflows

Status: M1 (fbmp tags), M2 (fbmcp-w engine), M3 (fbmcp-c storage and API), M4 (daph) and M5 (fbmcp-ai and rule tiles) implemented, not released. Checked against mock data and unit, integration and contract tests, and run end to end on 2026-12-06 against the docker stack (real fbmcp-w, fbmcp-c, Postgres, Keycloak) on 47 real ALWAYS ON archives: the engine's counts, durations and outcomes match an independent script on one archive, summaries, rollups and rule rows agree for all 9 rules, and the portal's Flows view shows them. The assistant (fbmcp-assist with kimi-k3) answered a question about a rule with numbers that match the API (flows, outcomes, p95). It also proposed a `ruleOutcomes` and a `ruleDurations` tile that drew correctly and saved to a dashboard. Not yet run: the Overview's rule signals (the data is from 2025, so the last 24 hours are empty). Written 2026-12-05.

As built in M2 (fbmcp-w `docs/features/rules.md`), differing from the text below:

- `rules` needs `schemaVersion` 3. A workflow without rules keeps its config hash.
- `kind` defaults to `sequence`. There is no `count` kind (decision below).
- Rule summary rows also carry `dur_p50_ms`, `dur_p95_ms` and `dur_p99_ms`; durations are whole milliseconds.
- Rule rows also carry `end_ts`.

As built in M3 (fbmcp-c `docs/features/rules.md`, `docs/segment-format.md`), differing from the text below:

- The rule's name is in the segment request's header (`"rule"`), not in each segment's metadata: one request holds one
  rule. The per-minute rule statistics are a rule section at the end of each rule segment's metadata.
- `row_rollup_1m` and `row_rollup_num_1m` also get the `rule` column, and rule rows do go into them. So
  `rows/histogram`, `rows/series` and `rows/attrs` work on rule rows with `rule=`, from rollups, like match rows.
- Rule segment requests are numbered apart from match segments (`ingest_requests` kind `rule_segments`). Rule rows do
  not add to `runs.row_count`.
- `rules/histogram` and `rules/durations` read only `rule_rollup_1m`: buckets are at least a minute and range edges
  take whole minutes; no segment is decoded. Finer charts use the row endpoints with `rule=`.
- `GET /api/v1/rules` also lists rules that have results but are no longer configured (`inConfig: false`).
- fbmcp-w sends rule rows only for rules with `rows` (the default), and only when the report goes to fbmcp-c.
- Not done: the `rules/durations` benchmark over 30 days.
- Rows carry their rule: `RowDto.rule` ('' for match rows), so the portal can tell a rule row from a match row.

As built in M4 (daph `docs/features/rules.md`), differing from the text below:

- The `rule` URL parameter is `<workflow>:<name>`, not `<name>`: two workflows can have rules of the same name.
- `outcome` filters the rule's instances in the Rows tab only; the charts always show every outcome.
- The Rules tab opens the first rule when none is picked. Duration rules have no Failed number, because they cannot fail.
- The duration chart's y axis stops a little above the highest p99; the min–max band is clipped there.
- The mock rules belong to `atm-errors`, not to a new demo workflow.

As built in M5 (fbmcp-c `docs/features/dashboards.md`; fbmcp-ai `mcp/fbmcp-query/docs/tools.md`, `mcp/fbmp-mcp/docs/tools.md`):

- Tile specs gained `rule`. `ruleOutcomes` and `ruleDurations` need `workflow` and `rule`, and take `terminal`; they
  take no `limit`, `by`, `compare` or `text`. Their charts: outcomes like a timeline but without histogram;
  durations only line, area, bar and table.
- `ruleDurations` draws p50, p95 and p99 in seconds, not the min–max band of the Graphs page.
- fbmcp-query's `rule_totals` takes `by` (`total`, `outcome`, `terminal`, `day`, or two of them) and `outcome`;
  durations come back in whole milliseconds.
- fbmp-mcp's tool is `try_rule`: it tests the step filters as fbmp match tags on text or the start of a file and warns
  about steps that match nothing, missing `by` attributes and lines that match two steps. It does not pair steps into
  instances; that stays fbmcp-w's job.
- fbmcp-assist's prompt tells the model when to use the rule tools and tiles. There is no rule ranking tile:
  "slowest terminals" is answered in words from `rule_totals`.

A workflow today finds log lines with one filter and counts them. Counting is not a rule: it stays the workflow's
default behavior (the main filter, the summaries and the categories). Business rules add two more questions a
workflow can answer:

- **Duration:** how long does it take from a start line to an end line?
- **Sequence:** did lines x1, x2, x3 happen in this order for the same transaction, with any other lines between
  them? How long did it take, and did an expected line go missing or a forbidden line appear?

The results are counts per outcome and duration statistics (min, average, max, p50, p95, p99). They are stored by
fbmcp-c and charted by daph, at every zoom level, without reading rows.

This plan touches five repositories: fbmp, fbmcp-w, fbmcp-c, daph and fbmcp-ai.

## Decisions

| Question                                    | Decision                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A `count` kind?                             | **No.** Counting lines is what a workflow does by default; rules are only `duration` and `sequence`. (Decided after M3; the `count` kind was removed from fbmcp-w and fbmcp-c.)                                                                                                                                                       |
| Where do rules run?                         | In the agent (fbmcp-w), in the same pass that parses and filters. Only the agent sees every step line in order.                                                                                                                                                                                                                       |
| Rules and the main filter                   | **Side by side (option B).** fbmp tests each line against the main filter and against every step filter. A line that passes the main filter becomes a row, as today. A line that passes a step filter goes to the rule engine. A line can do both, one or neither. Adding or changing a rule never changes the existing match counts. |
| How a rule belongs to a workflow            | A rule is written in the workflow's config (`rules` section). It sees the same archives, files and parser as its workflow. It is versioned with the workflow's revisions. fbmcp-c identifies it by workflow id plus rule name.                                                                                                        |
| Sequences that span two runs (two archives) | Dropped. An instance still open when its run ends is thrown away and only counted in the run result as `dropped`.                                                                                                                                                                                                                     |
| Statistics                                  | All of them in v1: count, min, average, max, p50, p95, p99.                                                                                                                                                                                                                                                                           |
| Negative steps                              | In v1: an **expected** step (missing → failed) and a **forbidden** step (present → failed).                                                                                                                                                                                                                                           |

## How a line flows

```
log line ─► fbmp parse ─► main filter OR any step filter? ── no ──► dropped (as today)
                                    │ yes, with a tag bitmask
                                    ▼
                         fbmcp-w ReportSink
                          ├─ bit 0 (main filter) ──► row, summary, categories (unchanged)
                          └─ bits 1..n (steps)   ──► rule hits buffer
                                                        │ end of run: sort per rule and key by time
                                                        ▼
                                                   RuleEngine
                                                    ├─► rule rows (one per instance)
                                                    └─► rule summaries (per rule, outcome, terminal, day)
```

## Workflow config

A new top-level section `rules`, next to `summary` and `categories`.

```jsonc
"rules": {
  "entries": [
    { "name": "payment", "kind": "sequence",
      "description": "A card payment from start to end",
      "by": ["terminal", "attrs.txnId"],
      "within": "5m",
      "onRestart": "restart",
      "steps": [
        { "name": "start", "filter": { "contains": "PAYMENT START" } },
        { "name": "auth",  "filter": { "attribute": "msg", "regex": "AUTH (OK|DECLINED)" }, "mode": "expected" },
        { "name": "error", "filter": { "attribute": "level", "equals": "ERROR" }, "mode": "forbidden" },
        { "name": "end",   "filter": { "contains": "PAYMENT END" } }
      ],
      "capture": [ { "step": "start", "attr": "amount" }, { "step": "auth", "attr": "msg", "as": "auth_msg" } ] },

    { "name": "card-read", "kind": "duration", "within": "30s",
      "steps": [ { "name": "inserted", "filter": { "contains": "CARD INSERTED" } },
                 { "name": "read",     "filter": { "contains": "CARD READ" } } ] }
  ],
  "rowReporters": [ ],
  "summaryReporters": [ { "type": "http", "url": "https://fbmcp-c.example/ingest/rules",
                          "auth": { "type": "bearer", "token": "${env:FBMCP_API_TOKEN}" } } ]
}
```

### Rule fields

| Field          | Meaning                                                                                                                                                                                                                                                                 | Default        |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `name`         | Unique within the workflow. `^[a-z][a-z0-9_-]{0,63}$`.                                                                                                                                                                                                                  | required       |
| `kind`         | `duration` or `sequence`.                                                                                                                                                                                                                                               | `sequence`     |
| `description`  | Shown in the portal.                                                                                                                                                                                                                                                    | empty          |
| `by`           | The correlation key: which lines belong to the same instance. Keys as in `summary.groupBy`: `terminal`, `archive`, `file`, `attrs.<key>`. A line missing an `attrs.` key is not used by the rule (counted as `unkeyed`).                                                | `["terminal"]` |
| `within`       | The longest an instance may stay open. Past it, the instance ends as `timeout`. `ms`, `s`, `m`, `h` units.                                                                                                                                                              | no limit       |
| `onRestart`    | What happens when the first step comes again while an instance is open for the same key. `restart`: the open one ends as `abandoned`, a new one starts. `parallel`: both stay open; the next step goes to the oldest open instance. `ignore`: the new start is ignored. | `restart`      |
| `steps`        | The steps, in order. See below.                                                                                                                                                                                                                                         | required       |
| `capture`      | Attributes copied from a step's line into the rule row. `as` renames; it defaults to `<step>_<attr>`.                                                                                                                                                                   | none           |
| `rows`         | Whether each instance becomes a rule row.                                                                                                                                                                                                                               | `true`         |
| `keepStepText` | Whether the rule row keeps each step line's raw text (at most 512 characters each).                                                                                                                                                                                     | `true`         |
| `maxHits`      | The most step hits buffered for this rule in one run. Past it, further hits are dropped and the rule result says `truncated`.                                                                                                                                           | 1,000,000      |

### Step fields

| Field    | Meaning                                                                                                                                                                                                                                                                                             | Default             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `name`   | Unique within the rule. Same pattern as rule names.                                                                                                                                                                                                                                                 | `step1`, `step2`, … |
| `filter` | An fbmp filter, the same format as `parse.filter`.                                                                                                                                                                                                                                                  | required            |
| `mode`   | `required`: the instance waits for this line. `expected`: the instance does not wait for it, but if it has not been seen when the next required step arrives, the instance ends as `failed`. `forbidden`: if it is seen between the previous and next required step, the instance ends as `failed`. | `required`          |

### Validation rules (fbmcp-w)

- `duration`: exactly 2 `required` steps, plus any `expected` or `forbidden` steps between them.
- `sequence`: 2 to 32 steps, at least 2 `required`.
- The first and the last step must be `required`, so every `expected` or `forbidden` step has a window.
- At most 63 step filters per workflow in total, over all rules (one bit each in fbmp's tag mask; bit 0 is the main
  filter).
- Rule names and captured attribute names must not clash with standard columns, `report.attributes` or category names.
- `within` must be positive.

## Matching semantics

The engine works per rule and per key value. A worked example is under [Example](#example).

1. **Order comes from time.** fbmcp-w parses files in parallel, so step hits arrive out of order. Hits are buffered
   as small records (key hash, time, file ordinal, line, step bits, captured values, step text). At the end of the run
   they are sorted per key by time, then by file order, then by line. Rotated log files in one archive work.
2. **Lines without a time are not used.** They are counted as `untimed` in the rule result.
3. **One line advances an instance by at most one step.** When a line matches several steps of the same rule, the
   first step that the instance is waiting for wins. A line can still start a new instance when it matches step 1.
4. **Other lines between steps are allowed.** Steps need not be consecutive.
5. **`expected` steps** are marked as seen when their line arrives inside their window. When the next `required`
   step arrives and an `expected` step before it was not seen, the instance is marked `failed` with
   `failed_step = <name>`. It still runs to its last step, so its duration is known.
6. **`forbidden` steps**: when their line arrives inside their window, the instance is marked `failed` with
   `failed_step = <name>`. It still runs to its last step.
7. **Timeout:** when a hit for the key arrives later than `start + within`, the open instance ends as `timeout`
   first. At the end of the run, an open instance whose `start + within` lies before the last time the run saw for
   that terminal also ends as `timeout`.
8. **End of run:** every other open instance is dropped and counted as `dropped`. Instances never span runs.

### Outcomes

| Outcome     | Meaning                                                                                | Has a duration |
| ----------- | -------------------------------------------------------------------------------------- | -------------- |
| `completed` | Every required step was seen, no expected step missing, no forbidden step seen.        | yes            |
| `failed`    | The last step was seen, but an expected step was missing or a forbidden step appeared. | yes            |
| `timeout`   | `within` passed before the last step.                                                  | no             |
| `abandoned` | Step 1 came again with `onRestart: restart`.                                           | no             |

`dropped`, `untimed`, `unkeyed` and `truncated` are counters in the run result, not outcomes: they are never rows.

### Example

Rule `payment` above, terminal `T42`, one archive:

```
10:00:00  PAYMENT START txn=7  amount=20   → instance A starts (key T42/7)
10:00:01  PAYMENT START txn=8  amount=5    → instance B starts (key T42/8)
10:00:02  AUTH OK txn=7                    → A: expected step auth seen
10:00:03  [ERROR] printer jam txn=8        → B: forbidden step error seen → B will be failed
10:00:04  PAYMENT END txn=8                → B ends: failed, failed_step=error, duration 3,000 ms
10:00:05  PAYMENT END txn=7                → A ends: completed, duration 5,000 ms
10:09:00  PAYMENT START txn=9              → C starts; the run ends before its end line
                                              and no later line passes 10:14:00 → C is dropped
```

## Outputs of a run

### Rule rows

One row per instance (when `rows` is true). It has the run columns and the source columns of the **first step's**
line (instance, …, run_id, terminal, archive, file, line). Its time is the first step's time. Its `raw` is the first
step's raw text. Its attributes:

| Attribute                    | Example                 | Notes                                                    |
| ---------------------------- | ----------------------- | -------------------------------------------------------- |
| `rule`                       | `payment`               |                                                          |
| `outcome`                    | `completed`             |                                                          |
| `failed_step`                | `error`                 | only when failed                                         |
| `duration_ms`                | `5000`                  | completed and failed only; numeric, so fbmcp-c charts it |
| `<step>_ms`                  | `auth_ms=2000`          | time from the first step to each step seen               |
| `<step>_file`, `<step>_line` | `logs/app.1.log`, `812` | where each step's line is                                |
| `<step>_raw`                 | `AUTH OK txn=7`         | when `keepStepText` is true                              |
| captured attributes          | `start_amount=20`       | from `capture`                                           |

Rule rows go to fbmcp-c as **segments of their own** (a segment never mixes match rows and rule rows), when the
workflow already sends rows to fbmcp-c. They go to `rules.rowReporters` (any fbmdr reporter, for example CSV) when
those are set.

### Rule summaries

One row per run, rule, outcome, terminal and UTC day (the day of the first step):

| Column                                                | Meaning                                         |
| ----------------------------------------------------- | ----------------------------------------------- |
| run columns                                           | `instance` to `run_id`                          |
| `rule`, `outcome`, `terminal`, `day`                  | the group                                       |
| `count`                                               | instances                                       |
| `dur_count`, `dur_sum_ms`, `dur_min_ms`, `dur_max_ms` | over the instances that have a duration         |
| `dur_sketch`                                          | the duration histogram, for percentiles (below) |
| `first_ts`, `last_ts`                                 | the first and last instance start               |

They go into `run.json`, the remote `run.result` event, and `rules.summaryReporters` when set.

### Percentiles: the duration sketch

Percentiles cannot be added up across runs, days or terminals the way counts can. So each summary row (and each
minute of fbmcp-c's rule rollup, below) keeps a small histogram of durations:

- Bucket `i` holds durations in `[γ^i, γ^(i+1))` milliseconds with `γ = 1.02`, so any percentile read from it is
  within 1% of the true value. Durations under 1 ms go to a zero bucket.
- It is sparse: only non-empty buckets are stored, as `{ "b": [index, …], "n": [count, …] }`. A typical row has
  tens of buckets.
- Merging is adding counts per bucket. p50, p95 and p99 are read from the merged buckets.
- fbmcp-w and fbmcp-c each implement it (no shared code, like the segment encoder). Both are tested against the same
  golden vectors, kept in fbmcp-c's `docs/rule-sketch.md`.

## Work per repository

The order is the delivery order. Steps 1 and 2 are useful alone (CSV reporters and `run.json`), before any server or
portal work.

### 1. fbmp: match tags

Today a session has one filter, and fbmp cannot say which part of it matched.

- Add **tags** to the session: up to 63 extra named filters. The session keeps a record when the main filter or any
  tag passes. Each kept record gets a `uint64` tag mask in its batch: bit 0 is the main filter, bit `k` is tag `k`.
- Without tags, behaviour and speed are unchanged (the mask column is not filled).
- The SIMD prefilter uses the literals of the main filter OR the tags.
- `records_matched` keeps meaning "passed the main filter". A new counter `records_tagged` counts records kept only
  by tags.
- C API: `fbmp_options` gains `tags` and `tag_count`; the batch view gains `fbmp_batch_tags()`. The C# binding
  (`bindings/csharp`) mirrors both.
- Tests: tag masks for overlapping tags, prefilter with tags, fuzz target with tags, benchmark showing no change
  without tags.

### 2. fbmcp-w: the rule engine

| Area           | Files                                                                                                             | Work                                                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Config model   | `src/Fbmcp.Config/Model/WorkflowConfig.cs`, new `Model/RulesConfig.cs`                                            | `Rules` property next to `Categories` (`WorkflowConfig.cs:51`). Duration strings parsed like other config durations.          |
| Schema         | `docs/schema/workflow.schema.json`, `src/Fbmcp.Config/Schema`                                                     | The `rules` section with descriptions, so editors and fbmcp-ai's MCP tools can help write it.                                 |
| Validation     | `src/Fbmcp.Config/Validation/ConfigValidator.cs`, `NativeValidator.cs`                                            | The rules above. Native validation builds the tagged fbmp session.                                                            |
| Native mapping | `src/Fbmcp.Config/Native/NativeMapping.cs`, `NativeParity.cs`, `src/Fbmcp.Native/Fbmp/*`                          | Step filters become fbmp tags. ABI and parity tests for the new fields.                                                       |
| Report sink    | `src/Fbmcp.Pipeline/ReportSink.cs`, `NdjsonRecordWriter.cs`                                                       | Read the tag mask. Only bit 0 makes a row, a summary count and a category count. Bits 1..n add a hit to the rule hits buffer. |
| Rule engine    | new `src/Fbmcp.Pipeline/Rules/RuleHits.cs`, `RuleEngine.cs`, `RuleRows.cs`, `RuleSummary.cs`, `DurationSketch.cs` | The buffer (per worker, merged per chunk, like the summary accumulators), the sort, the state machine, the outputs.           |
| Segments       | `src/Fbmcp.Pipeline/Segments/SegmentEncoder.cs`                                                                   | Rule segments: metadata `rule=<name>`, and per minute the count per outcome and the duration sketch.                          |
| Run result     | `src/Fbmcp.Pipeline/RunModel.cs`, `src/Fbmcp.Remote/Contract.cs`                                                  | `rules`: the summary rows and the counters (`dropped`, `untimed`, `unkeyed`, `truncated`).                                    |
| Docs           | new `docs/features/rules.md`; `data-flow.md`, `architecture.md`                                                   |                                                                                                                               |

Tests (`tests/Fbmcp.Pipeline.Tests`, generated logs):

- Interleaved transactions with an `attrs.` key, and the same without a key (shows why `by` matters).
- A transaction split over two rotated files, read in the "wrong" order.
- Every outcome, every `onRestart` mode, `expected` and `forbidden` steps, a line matching two steps.
- Timeouts during the run and at its end; dropped instances.
- `maxHits` reached; untimed and unkeyed lines.
- The sketch against golden vectors; percentiles within 1%.
- No rules configured: rows, summaries and categories byte-for-byte as before.

### 3. fbmcp-c: storage and API

**Migration `Rules`:**

| Table                | Change                                                                                                                                                                                                                                                                      |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `row_segments`       | New column `rule varchar(64) not null default ''`. Match rows keep `''`. Every existing row query adds `rule = ''`, so nothing changes for them.                                                                                                                            |
| `rule_rollup_1m`     | New, append-only like the row rollups: run, workflow, rule, outcome, source key, minute, `n`, `dur_n`, `dur_sum`, `dur_min`, `dur_max`, `sketch` (jsonb). Filled from rule segments' metadata at ingest. Rule rows are not added to `row_rollup_1m` or `row_rollup_num_1m`. |
| `run_rule_summaries` | New. PK (`run_id`, `rule`, `outcome`, `terminal`, `day`). From `run.result` and `POST /ingest/rules`, same upsert rule as `run_categories`.                                                                                                                                 |
| `ingest_requests`    | New kind `rules`.                                                                                                                                                                                                                                                           |

**Ingest:**

- `/ingest/segments` accepts rule segments (segment format: the `rule` metadata field and the per-minute rule
  statistics; documented in `docs/segment-format.md`).
- New `POST /ingest/rules` for summary rows from fbmcp-w's `summaryReporters`.
- `run.result` handling stores `rules` (`RunStore.cs`).

**Operator API (role `viewer`):**

| Endpoint                                                                         | Answer                                                                                                                                                                   |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/v1/rules?workflow=`                                                    | The rules of a workflow: name, kind, description, steps (from its current config), and whether it has results.                                                           |
| `GET /api/v1/rules/totals?workflow&rule&from&to&by=day\|terminal\|outcome`       | From `run_rule_summaries`: counts per outcome and the duration statistics (count, min, avg, max, p50, p95, p99) per group. For views of 3 days or more and for rankings. |
| `GET /api/v1/rules/histogram?workflow&rule&from&to&buckets&by=outcome\|terminal` | Instances per bucket, from `rule_rollup_1m` (edges decode rule segments, like the row histogram). Same bucket ladder and ETag cache as `rows/histogram`.                 |
| `GET /api/v1/rules/durations?workflow&rule&from&to&buckets&outcome`              | Per bucket: count, min, avg, max, p50, p95, p99. From `rule_rollup_1m` sketches.                                                                                         |
| `GET /api/v1/rows?rule=<name>&attrs={"outcome":"failed"}`                        | The rule rows themselves, for the table and the drawer. `rule` is optional; left out, it means match rows only (as today).                                               |
| `GET /api/v1/rows/series?rule=<name>&attr=payment_ms`                            | Unchanged endpoint with a `rule` parameter, for per-step times and captured numbers.                                                                                     |

**Also:** `operator.openapi.json`, `ingest.openapi.json`, retention (`Retention:SummariesDays` also deletes
`run_rule_summaries`; rule segments and rollups follow the row retention), `docs/features/rules.md`, benchmarks for
`rules/durations` over 30 days.

### 4. daph: the portal

| Area           | Files                                                                       | Work                                                                                                                                                                     |
| -------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Client         | `api/operator.openapi.json`, `src/app/api/generated/`                       | `npm run api`.                                                                                                                                                           |
| Data           | `src/app/core/data.ts`                                                      | `ruleTotals`, `ruleHistogram`, `ruleDurations` through the same LRU cache and `version` signal.                                                                          |
| Rules panel    | new `src/app/graphs/rules-panel.ts`, `graphs-page.ts`, `view.ts`            | Shown when a shown workflow has rules. One card per rule. The URL holds `rule=<name>` and `outcome=<name>`, so every view is a link.                                     |
| Duration chart | new `src/app/charts/duration-chart.ts`                                      | uPlot lines: a min–max band, the average, p50, p95, p99. Same bucket click and range select as `TimeChart`.                                                              |
| Rule rows      | `rows-table.ts`, `row-drawer.ts`                                            | The table lists instances (start, terminal, outcome, duration). The drawer shows the step timeline: each step's time, gap, file, line and text; failed step highlighted. |
| Mock           | `src/app/mock/mock-api.ts`                                                  | One demo workflow with a `payment` sequence and a `card-read` duration, with all outcomes.                                                                               |
| Docs           | new `docs/features/rules.md`; `system.md` endpoint table; `architecture.md` |                                                                                                                                                                          |

What one rule card shows:

- Headline: instances, completed %, failed, timeout, abandoned; p50, p95, p99 for the range.
- Outcomes over time: stacked bars. 3 days or more: `rules/totals?by=day`. Shorter: `rules/histogram?by=outcome`.
- Duration over time: `rules/durations`. Click a bar to zoom, as on the main chart.
- Rankings: slowest terminals by p95, terminals with the most failed instances (`rules/totals?by=terminal`).
- Click an outcome or a terminal: the rule rows table filters to it.

The workflow editor needs no code change: rules are JSON in the same config, saved as a new revision.

### 5. fbmcp-ai

- fbmcp-query: tools `rules_list`, `rule_totals`, `rule_durations` over the new endpoints.
- Tiles: new `TileKind` values `ruleOutcomes` and `ruleDurations`. fbmcp-c's `/api/v1/tiles/check` accepts them;
  daph's `ai/tile-loader.ts` and `ai/tile-data.ts` read them.
- fbmp-mcp: a tool to test a rule's step filters on a local log file, so an assistant can help write rules.

## Milestones

| #   | Done when                                                                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | fbmp tags merged and released; no speed change without tags in `bench/`.                                                                            |
| M2  | fbmcp-w runs every rule kind, writes rule rows to CSV and rule summaries to `run.json`; all tests above pass.                                       |
| M3  | fbmcp-c stores rule segments, rollups and summaries; the four rule endpoints answer; existing row and summary answers unchanged (benchmarks equal). |
| M4  | daph shows the rules panel, duration chart and rule rows against mock data and against a real fbmcp-c.                                              |
| M5  | AI mode proposes rule tiles.                                                                                                                        |

## Risks

| Risk                                                 | Answer                                                                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Wrong correlation: interleaved transactions mixed up | `by` with an `attrs.` key; the portal warns when a rule keyed only by terminal has many `abandoned` instances. |
| Memory: many step hits in a huge run                 | Hits are small; `maxHits` per rule caps them, and the result says `truncated`.                                 |
| Rule rows inflating counts                           | Rule rows live in their own segments and rollups (`rule` column); match counts and charts never see them.      |
| Two sketch implementations drifting apart            | Shared golden vectors, tested in both repositories.                                                            |
| Transactions cut at an archive boundary              | Accepted: dropped and counted. The count is shown in the run detail, so users can see it happens.              |
