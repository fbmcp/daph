# Plan: sandbox for workflows

Status: requirement and plan, nothing built. Written 2026-12-07, revised the same day after review: the sandbox runs the
whole pipeline, not an engine subset. Revised again the same day: no NuGet packages — fbmcp-c runs the fbmcp-w binary's
`sandbox` command as its child process; the engine work the first draft understated (fbmp explain, rows and flows only
reaching reporters) is now in the plan.

## Requirement

A user can try a workflow configuration against log lines before it goes live. They do not need an agent, a run or an
archive of their own for this.

1. The user opens a **Sandbox** and picks a workflow config to test: a new one, a copy of a saved one, or a saved one's
   latest revision.
2. The user gives it logs by **pasting lines** or **uploading a file** (text, `.log`, `.gz`, `.zip`, `.cab`, nested
   archives — what fbme accepts).
3. The user presses **Run** and the sandbox runs the **entire workflow**, including the `extract` section against real
   archives, through the same modules a production run uses:
   - which archives and inner files matched the extract settings, records seen, failures, resolved terminals;
   - the lines that matched the main filter, with their parsed attributes;
   - the summaries and categories;
   - each business rule: its flows (instances), their outcomes (`completed`, `failed`, `timeout`, `abandoned`), their
     durations and the steps they matched.
4. The user can see why a line did not match, so a wrong filter is easy to fix.
5. The user edits the config and runs again, as often as they want.
6. After seeing results, the user **keeps** the config (saves it as a workflow or as a new revision of an existing one,
   using the normal save path and the normal permissions) or **drops** it (Discard clears config, logs and results).

A sandbox run **never leaves a trace** in the real data: no rows, summaries, rollups or runs reach the stored data, the
Overview or the dashboards. **No logs are saved** (decided): nothing in any table, nothing in audit or application logs,
nothing in browser storage. The one caveat is honest and bounded: fbme extracts from files, so the uploaded bytes exist
in a private per-run temp directory for the duration of the run only, deleted afterwards (see "Safeguards").

## Decisions

| Question                      | Decision                                                                                                                                                                                                                                                                                                                                       | Why                                                                                                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which engine runs the test?   | The **whole `Fbmcp.Pipeline`**: fbme extraction, terminal resolution, fbmp parse and filter, rules, summary, categories, fbmdr report typing. No subset, no TypeScript reimplementation. Engine changes are limited to the ones listed under "Engine changes".                                                                                 | Parity by construction: one runner, one code path. Whatever passes in the sandbox runs in production.                                                                   |
| Where does it run?            | Inside fbmcp-c's deployment, in a **short-lived child process per run**. daph only talks to fbmcp-c, as for every other page.                                                                                                                                                                                                                  | One service, no agent needed. The child process contains native crashes, hangs and memory blow-ups.                                                                     |
| How is the engine shared?     | **No NuGet packages, no project references.** The child process _is_ the fbmcp-w binary: a new `fbmcp-w sandbox` command next to `run` (`Fbmcp.Cli/CliApp.cs:126`). fbmcp-c's image ships the fbmcp-w binary and the natives (fbme, fbmp, fbmdr) for its platform, at the version the agents run. fbmcp-c never references `Fbmcp.Pipeline`.   | The process boundary already exists for safety, so linking the engine into fbmcp-c buys nothing. One binary, one version to pin; fbmcp-c only spawns it and reads JSON. |
| Why a new command, not `run`? | `sandbox` takes config + input on stdin and writes the result on stdout. It needs no instance, writes no audit trail, keeps no run dir.                                                                                                                                                                                                        | `run` is built for an agent: it needs an instance, is audited (`AuditedAsync`, `CliApp.cs:145`) and keeps its run directory.                                            |
| What is a run?                | One request, one response, zero persisted state.                                                                                                                                                                                                                                                                                               | Simple, nothing to clean up, nothing to leak.                                                                                                                           |
| Input                         | **One file or one paste per run** in v1 (decided; was open question 6).                                                                                                                                                                                                                                                                        | Keeps the parity tests and the result shape simple.                                                                                                                     |
| Terminal name                 | **Resolved by the workflow's own `terminal` section**, exactly as an agent would, and returned per archive: the terminal, the source used (`none`, `machineName`, `archiveName`, `archiveFile`), the file and holding archive it came from, and any error with the `onMissing` outcome. No synthetic terminal name. See "Terminal resolution". | Terminal resolution is part of the workflow and a common place for a wrong config; the sandbox must test it, not hide it behind a fixed name.                           |
| Input limits                  | 5 MB upload / 50,000 records, **and** caps on extracted bytes and archive entry count, enforced during extraction.                                                                                                                                                                                                                             | A 5 MB zip can expand to gigabytes; the cap must apply to decompressed content, not upload bytes.                                                                       |
| Output limits                 | Compact per-line results (filter bitmask + first failed condition, not prose); detail rows capped (e.g. 5,000) with total counts and a truncation flag the UI shows.                                                                                                                                                                           | 50,000 lines with explanations could produce a response larger than the input.                                                                                          |
| End of input                  | Closes flows exactly as production's end-of-run does.                                                                                                                                                                                                                                                                                          | `timeout` and `abandoned` depend on how a run ends; this is the most likely place for silent drift, so the parity tests cover it.                                       |
| Parse plugins                 | Disabled in the sandbox in v1 (later: a server-side allowlist). A config that declares plugins is **rejected before the run** with a clear message ("this workflow uses parse plugins, which the sandbox cannot run").                                                                                                                         | Untrusted config must not load arbitrary native DLLs (`WorkflowRunner.cs:109`). Failing inside `FbmpPluginRegistry.Acquire` would give a confusing error.               |
| Who may use it?               | Anyone who may edit workflows.                                                                                                                                                                                                                                                                                                                 | Same permission as the workflow editor; no new role.                                                                                                                    |
| Licensing                     | fbmcp-c's deployment holds its **own** fbmcp-w, fbme, fbmp and fbmdr license files, passed to the `sandbox` command. When one is expired or missing, the Sandbox page says so and Run is disabled; fbmcp-c's health shows the expiry like the agents do.                                                                                       | All four products check offline license files with an expiry (`fbmcp-w/docs/features/licensing.md`).                                                                    |
| Is it part of the AI mode?    | Not in v1. Later fbmcp-assist calls the same endpoint.                                                                                                                                                                                                                                                                                         | Keeps v1 small.                                                                                                                                                         |

## How it runs

fbmcp-c receives the upload, creates a private per-run temp dir, writes the input there and starts
`fbmcp-w sandbox --dir <temp>` with the config on stdin. The command's harness (`SandboxRunner`, in `Fbmcp.Pipeline`
next to `WorkflowRunner`) calls `WorkflowRunner.Run(RunRequest)` and writes one JSON result to stdout. `RunRequest` is
already parameterized at most edges (`RunModel.cs:14-47`: `Archives`, `WorkDir`, `AllowedInputRoots`, `Observer`,
license paths). The harness swaps what touches the outside world:

| Edge                 | Production                                            | Sandbox                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Input                | Archives on the terminal's disk                       | Uploaded archive written as-is to the temp dir **under its original file name** (sanitized: no folders, no `..`), so `archiveName` patterns see the real name; pasted lines materialized as a `.log` file under a name the user can set, so the `extract` globs and `archiveName` patterns still run                                                                                                                                                                                                                                               |
| Terminal             | `TerminalResolver` on the agent's archives            | `TerminalResolver` unchanged on the temp-dir archive; only `machineName` is swapped (see "Terminal resolution")                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `AllowedInputRoots`  | Configured roots                                      | The temp dir only — `InputGuard` (`WorkflowRunner.cs:86`) then rejects anything pointing elsewhere                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Reporters            | fbmdr files, HTTP, segments to fbmcp-c                | **Config rewrite** (implemented as a full replacement, not an allow-list: no user reporter key is read at all): every reporter is replaced by an NDJSON file reporter inside the temp dir, keeping the same `ReportColumns` and fbmdr typing. Segment and HTTP targets disappear (segment routing is internal, `SegmentRoute.Split` at `WorkflowRunner.cs:141`; HTTP lives inside native fbmdr, so there is nothing to intercept in memory). A reporter type or path key the harness does not know **rejects the run**; it is never passed through |
| Rule rows            | Only written when the workflow has rule-row reporters | The harness always adds a rule-row file reporter, so flows and their steps are available even when the workflow has none                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Parse plugins        | Native DLLs from config paths                         | Config with plugins rejected before the run (v1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Observer             | Audit trail + run events to fbmcp-c                   | In-memory collector — the sandbox gets the same run-event timeline for free                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| run dir / `run.json` | Kept under the agent's work dir                       | Inside the temp dir (`WriteRunRecord`), deleted with it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Logging              | Agent's application log                               | No logger that can write line content; stderr carries only fixed error codes and messages                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

After the run, the harness reads the NDJSON files back from the temp dir and builds the result: the production
`RunResult` (archives, files, terminals, stats, warnings, summary, categories, rule counters), the matched rows, the
rule flows with their steps, the collected run events, and the per-line "why not" data. Then the temp dir is deleted.

Rewriting the reporters changes the config hash (`ConfigHash`); the result reports the hash of the config the user
submitted, and the parity tests compare everything except hash and destinations.

### Terminal resolution

The sandbox returns the terminal (and its source) as the workflow's `terminal` section resolves it
(`TerminalResolver`, `fbmcp-w/src/Fbmcp.Pipeline/TerminalResolver.cs:38`; result shape `TerminalResult`,
`RunModel.cs:95`). Every matched row, summary row and rule flow carries that same terminal, as in production. Per
source:

| `terminal.source`                                | In the sandbox                                                                                                                                                                                                                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `none`                                           | Empty terminal, as in production.                                                                                                                                                                                                                                                    |
| `archiveName`                                    | The regex runs on the uploaded file's original name (or the name given to the paste). The result shows the name it ran on and the captured terminal, or "no match" and what `onMissing` did.                                                                                         |
| `archiveFile`, file inside the log archive       | Runs unchanged on the uploaded archive. The result shows which inner file was read and the captured terminal.                                                                                                                                                                        |
| `archiveFile`, file in a sibling holding archive | One file per run (v1), so the holding archive is not there. The result says so plainly ("the holding archive `…` is not in the sandbox") and applies `onMissing` as production would; the user can still see the rest of the run.                                                    |
| `machineName`                                    | Production uses the agent computer's name; in the sandbox that would be fbmcp-c's own host name, which is wrong and leaks server details. The harness substitutes a value the user types (default `sandbox-terminal`) and labels it "machine name, supplied". This is the only swap. |

The Logs panel therefore has no free "Terminal name" box. It shows a file-name field for pasted text, and a machine-name
field only when the workflow uses `machineName`.

### Engine changes

The first draft said "unchanged, plus one addition". The code needs more; these are the real changes:

1. **fbmp: per-line explain mode** (native, C++ + C ABI + .NET binding). Today the filter runs inside fbmp and lines that
   do not match are never passed up, only counted (`records_matched`, `fbmp/include/fbmp/fbmp.h:277`); there is no API
   that says which condition rejected a line. The sandbox needs a mode that emits **every** record with a compact
   verdict: matched yes/no, the index of the first failed condition, and the match-tag bitmask. It must be a separate
   feature, not built on match tags: rule steps already use the tags, capped at 63 (`fbmp_c.h:157`).
2. **Pipeline: pass the explain output through.** `Extraction` and `ReportSink` forward the per-line verdicts to the
   sandbox harness.

**Explain mode is sandbox-only** (decided). It is not an option a production run can turn on, by config or otherwise:

- **Not in the workflow config.** No field in `WorkflowConfig`, `parse.options` or `workflow.schema.json`; fbmp's
  session options from config (`NativeMapping.ToFbmpSessionOptions`) never carry it. A config cannot ask for it.
- **Its own native entry point.** fbmp exposes explain as a separate session constructor in the C ABI (not a flag on the
  normal one), so the normal session code path has no explain branch at all.
- **Internal in fbmcp-w.** The binding call and the Pipeline switch are `internal` to `Fbmcp.Pipeline`; only
  `SandboxRunner` uses them. `RunRequest` gets no public explain property, so `fbmcp-w run`, `Fbmcp.Remote` and the
  agent cannot reach it.
- **Tested.** A test asserts that only `SandboxRunner` creates an explain session, and that a production run's
  benchmark is unchanged.

3. **Cli: the `sandbox` command** and the `SandboxRunner` harness (config rewrite, plugin check, temp-dir confinement,
   NDJSON read-back, result JSON).

Everything else (extraction, terminals, rules, summary, categories, fbmdr typing) runs as in production.

## What the user sees

A **Sandbox** page, reachable from Settings → Workflows (a "Test" button on each workflow and in the editor) and from
the main navigation.

```
┌ Config ─────────────────────┐ ┌ Logs ─────────────────────────────┐
│ (workflow editor, same form │ │ [Paste]  [Upload file]            │
│  and JSON as Settings)      │ │ ┌───────────────────────────────┐ │
│                             │ │ │ pasted lines ...              │ │
│                             │ │ └───────────────────────────────┘ │
│                             │ │ File name: [paste.log]    [Run]   │
└─────────────────────────────┘ └───────────────────────────────────┘
┌ Result ───────────────────────────────────────────────────────────┐
│ Terminal: ATM-0412 (archiveName, from "ATM-0412_logs.zip")        │
│ Files · Lines · Matches · Rules · Summary                         │
│ 2 files extracted, 1,204 lines read, 37 matched, 12 flows (9 ok…) │
└───────────────────────────────────────────────────────────────────┘
                                   [Discard]   [Save as workflow…]
```

- **Terminal** (header line above the tabs): the resolved terminal, the source that produced it and what it was read
  from; on failure, the error and the `onMissing` outcome. This is what tests the `terminal` section.
- **Files**: which archives and inner files matched the `extract` settings, records seen, per-file failures, and the
  run's warnings. This is what tests the extraction section.
- **Lines**: every input line, marked matched / not matched / matched a step of rule X. A line that did not match says
  which condition rejected it first (fbmp explain mode, see "Engine changes"). This is the part that answers "why not?".
- **Matches**: the same table as the Rows tab, so users already know it.
- **Rules**: the flows of each rule with their steps laid out in time, the same colors as the Flows view.
- **Summary**: what the summary and categories sections would count, using the resolved terminal and dates from parsed
  timestamps, as production already does (`Summary.cs:116`).
- Optionally the run-event timeline, since the in-memory observer collects the same events the Runs page shows.
- Errors in the config (schema, filter syntax, rule validation, plugins declared) show next to the field, before any
  run, using the existing editor validation plus the engine's own messages.
- The page shows the sandbox's fbmcp-w version and warns when it differs from the version the agents run.

**Save as workflow…** opens the existing save flow with the config filled in: a new workflow asks for a name; an
existing one creates a new revision and shows the revision diff first (`diffWorkflowRevisions`), saving with `If-Match`
like the editor. **Discard** clears config, logs and results. An unsaved-changes guard warns on navigation; refresh
drops the session (the accepted trade-off of storing nothing).

Reuse: the workflow editor (`src/app/settings/workflow-editor.ts`, `workflow.schema.json`), the rows table
(`src/app/graphs/rows-table.ts`), and the Flows colors (`src/app/graphs/rules.ts`). The sandbox must not grow a second
copy of any of them.

## Safeguards

The full pipeline now runs untrusted config and untrusted bytes inside fbmcp-c's deployment. All of this is S1/S2 work:

- **Untrusted config as attack surface**: reporters rewritten by allow-list (no SSRF, no arbitrary writes;
  `CreateOutputFolders` at `WorkflowRunner.cs:345` must never see an unrewritten config — today it only checks `path`
  and `dead_letter_path`, so unknown keys are rejected, not trusted), plugins rejected, `AllowedInputRoots` and
  `ResolvePath` confined to the temp dir.
- **Separate process per run**: `fbmcp-w sandbox`, shipped in fbmcp-c's image; config over stdin, input in the temp dir,
  result over stdout. Killed on the hard timeout (recommended 10 s), on memory-cap breach, or on client disconnect. A
  native crash kills one run, not the API. Orphan temp dirs are swept on restart.
- **Start-up cost**: native contexts are shared only within one process (`SharedContexts`), so every sandbox run pays
  native and license loading. S0 measures it; if it eats a large part of the 10 s budget, raise the timeout or keep a
  small pool of warm processes that each serve **one** run and then exit.
- **Input limits** checked before the engine starts (request-body limit rejects oversized uploads before buffering)
  and during extraction (expanded bytes, entry count, records).
- **Concurrency cap** for sandbox runs so they cannot starve the ingest endpoints; per-user rate limit (a few runs a
  minute).
- **Temp files**: private per-run dir (as `PrivateDirectory.Create` already does), deleted in a `finally` by fbmcp-c
  (the parent, so a killed child still gets cleaned up), swept after a crash. Nothing else is ever written.
- **Audit**: "sandbox run" with the workflow name and size, **without the log content**. Same for application logs.
  fbmcp-c never logs the child's stdout; it logs stderr only as fixed error codes.
- **Browser**: config and pasted text in page state only, no local storage. Upload checks `File.size` and streams the
  raw bytes as multipart; the browser never reads or decompresses the file — the server does.
- **Fuzzing** of the sandbox path with the existing fbmp fuzz inputs (`fbmp/fuzz`), including explain mode. (Not done yet.)
- **Nothing stored**: a test counts table rows before and after a sandbox run and proves no table changed, no file
  survives the run (`run.json` and reporter NDJSON included), and no log line contains input content.

## Implementation status (2026-12-07)

S0–S6 are implemented. What changed from the plan, and what is still open:

- **Reporters are replaced, not allow-listed.** Every user reporter is dropped unread; rows and rule rows go to NDJSON
  files in the run folder, summary, category and rule-summary reporters are emptied, `report.runtime` is removed.
  Every rule gets `rows: true`. `${env:}` references are not expanded.
- **Inputs.** Workflows read only zip and cab archives, so a paste or a plain file is wrapped into `<name>.zip`, the
  entry under `extract.folder` (kind zip only). gzip is refused.
- **`extract.strategy: folder` runs as `auto`**, with a warning: it would write every extracted byte to disk, and
  fbme's output limits (`max_entries`, `max_total_output`, `max_ratio`) are not exposed through fbme's C API, so the
  sandbox cannot lower them. A zip bomb is bounded instead by the 1 GB memory cap, a 256 MB cap on the run folder
  (rows still go to files there) and the 10 s timeout.
- **Paste names.** A paste named `X.zip` is that archive (archive-name terminals see `X.zip`). Any other name is
  the log file's, wrapped into `<name>.zip`.
- **The 50,000-line cap** is fbmp's: an explain session takes a `record_limit` for the whole session, which cuts the
  batch at that record (`lines.limited` in the result; fbmcp-c `Sandbox:MaxRecords`). fbmp's own `max_records`
  counts matched records only, so it could not serve.
- **Fuzzing.** fbmp `fuzz/explain_fuzzer.cc` (in CI next to the parsers and search fuzzers).
- **S0.** Start-up cost: 7 ms for `fbmcp version`, 21 ms for a 2-line run, 70 ms for 5 MB (Apple M4, medians), so
  one process per run stays. Shipping: fbmcp-c pins an fbmcp-w release in `.github/dependencies.env`; its release
  packages carry it in `fbmcp-w/`, its CI runs `RealSandboxTests` against it, and fbmcp-docker's fbmcp-c image copies
  it from the fbmcp-w image (sandbox on by default there; off in appsettings).
- **Open, the user's to do:** release an fbmcp-w with the `sandbox` command (the pin is still v2.0.0, which lacks it)
  and point `FBMCP_W_REF` and fbmcp-docker's `components.json` at it; add the `FBMCP_W_LICENSE`, `FBME_LICENSE`,
  `FBMP_LICENSE` and `FBMDR_LICENSE` secrets to fbmcp-c.
- **`records_seen` differs** from a real run: the explain session has no prefilter, so it counts every line.
- **Audit.** The one database write is the portal action log row `sandbox.run` (user, workflow id, bytes, outcome,
  duration). fbmcp-w writes nothing to its audit trail for a sandbox run.
- **Tests.** fbmp `tests/explain_test.cc`; fbmcp-w `SandboxTests.cs` (parity with a real run, which caught a rules-clock
  bug: `RuleHits` now skips records with mask 0); fbmcp-c `SandboxTests.cs` against a fake `fbmcp`
  (`tests/FakeFbmcpW`) and `RealSandboxTests.cs` against the real one; daph `sandbox-model.spec.ts`.

## Milestones

|     | What                                                                                                                                                                                               | Done when                                                                                                                                                                                                                                                  |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S0  | fbmcp-c's image ships the fbmcp-w binary + natives for its platform and the license files; fbmcp-c can spawn it and read its version                                                               | `fbmcp-w --version` and a stub `fbmcp-w sandbox` run from fbmcp-c's tests in the image; start-up cost measured                                                                                                                                             |
| S1a | fbmp explain mode (native + separate C ABI entry + binding), fuzzed; Pipeline passes the verdicts through, sandbox-only                                                                            | fbmp tests show the right first-failed condition per line; no config or public API can enable it; production runs unchanged in speed                                                                                                                       |
| S1b | `fbmcp-w sandbox` command + `SandboxRunner` harness: temp-dir input, reporter allow-list rewrite to NDJSON, forced rule-row reporter, plugin rejection, in-memory observer, read-back, result JSON | Same fixture through a real run and the sandbox gives identical results (modulo hash and destinations), including `timeout`/`abandoned` at end-of-input and the same resolved terminal for `archiveName` and `archiveFile`; unknown reporter type rejected |
| S2  | `POST /api/v1/sandbox/run` in fbmcp-c: multipart upload, temp dir, child process, limits, rate limit, audit, license check, OpenAPI updated                                                        | Test proves no table changed, no file survives, no log line holds input; daph regenerates its client                                                                                                                                                       |
| S3  | daph page (`src/app/sandbox/`, pure model + spec as in `fleet-model.ts`): config, paste, upload, Run, Terminal header, Files + Matches + Rules tabs                                                | An uploaded zip shows its resolved terminal, its extracted files and matched rows                                                                                                                                                                          |
| S4  | "Why not?" per line and Summary tab                                                                                                                                                                | A wrong filter is found from the Lines tab alone                                                                                                                                                                                                           |
| S5  | Save as workflow or revision, with diff; Discard; navigation guard                                                                                                                                 | Saved config appears in Settings and is used by the next real run                                                                                                                                                                                          |
| S6  | Mock mode (`src/app/mock`), docs (`docs/features/sandbox.md`, lines in `settings.md` and `rules.md`), screenshots                                                                                  | CI green; docs written                                                                                                                                                                                                                                     |

S0, S1a, S1b and S2 are the risk chain; S1a (native fbmp work) is the longest and can start at once, in parallel with
S0. S3 can start immediately against the mock; S4 waits for S1a.

## Open questions

1. ~~Which engine, and where?~~ Decided: the whole `Fbmcp.Pipeline`, run by the fbmcp-w binary's `sandbox` command as a
   child process of fbmcp-c. No NuGet packages.
2. ~~Retention.~~ Decided: logs are never stored, even for debugging. The private temp dir exists only during the run.
3. **Real data in the sandbox?** Should a user be able to say "use these 100 lines from run X" instead of pasting?
   Useful, but it needs row retrieval by run, so left out of v1.
4. **Sensitive logs.** Logs can hold card or customer data. Confirm that the portal and fbmcp-c may receive them under
   the same rules as agent uploads, and whether the upload area needs a visible warning.
5. **Plugins in the sandbox.** Rejected in v1; decide later whether a server-side allowlist is worth it.
6. ~~Multiple files in one run?~~ Decided: one file or one paste in v1.
7. **Which fbmcp-w version does fbmcp-c ship** when agents run different versions? Recommended: the newest version any
   agent runs, with the version warning on the page.

## Risks

- **Drift from production**: one runner, one code path. Remaining drift sources are the reporter rewrite and a version
  gap between the shipped fbmcp-w binary and the agents'; the S1b parity tests and the version warning cover them.
- **Native explain mode (S1a)**: new code in fbmp. Sandbox-only (separate entry point, not in config, internal in
  fbmcp-w), fuzzed, and benchmarked so production speed does not change.
- **Untrusted config as attack surface**: reporter allow-list rewrite, plugin rejection, confined roots and paths (see
  Safeguards). The main S1b/S2 security work.
- **Native code on untrusted input**: child process, timeout, memory cap, extraction caps, fuzzing.
- **Start-up cost per run**: measured in S0; warm single-use processes if needed.
- **Licenses in fbmcp-c's deployment**: expiry shown and Run disabled, instead of failing runs.
- **Temp-file leakage**: private dir, `finally` cleanup by the parent, crash sweep; nothing else ever written.
- **Oversized responses**: output caps with truncation flags.
- **Leaking logs**: no storage, no log content in audit or application logs, no local storage in the browser.
- **Scope creep into a full editor**: the sandbox reuses the Settings editor and does not get its own.
