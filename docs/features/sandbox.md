# Sandbox

The Sandbox page (`/settings/sandbox`, operators; `/sandbox` redirects there) tries a workflow config on a sample log before it goes to the agents. It runs
through the agents' engine on the server (fbmcp-c `docs/features/sandbox.md`) and stores nothing: the config, the
log and the result live in the page, and a refresh clears them. Code: `src/app/sandbox/`.

## Opening it

- **Sandbox** in the Settings menu. It shows for operators only (`sandbox-service.ts` asks `GET /sandbox/status`, which
  answers 403 to other roles).
- **Test in sandbox** in a workflow's editor (Settings › Workflows) hands over that config, edits included. The
  handover is in memory (`SandboxService.give`), never in the URL or local storage.
- **Start from** above the config loads any workflow's latest revision.

![The sandbox: a config from atm-errors and pasted lines](images/sandbox-editor.png)

## Running

- **Config**: the same Form and JSON editor as Settings (`settings/config-editor.ts`).
- **Logs**: paste lines (with a file name, default `paste.log`) or upload a log file or a zip/cab archive. The
  browser sends the file as it is (multipart) and never opens it. Pasted lines are put into a zip on the server,
  because workflows read archives. A file name ending in `.zip` (`T-0412_logs.zip`) is that archive's name, as
  `terminal.source: archiveName` sees it in production; any other name is the log file's.
- The server reads at most 50,000 lines (fbmcp-c `Sandbox:MaxRecords`). A longer input stops there, and a note above
  the tabs says that every count, row and flow is about those lines.
- **Machine name** shows only when the config takes the terminal from the machine name (`terminal.source:
machineName`): the sandbox runs on the server, so you name the machine to test.
- **Run** stays off until the config parses, there is input within the size limit, and the server has the sandbox
  on. Config errors (schema, filter syntax, rules, plugins) come back as a list above the editor, with paths, and
  nothing runs.
- A warning shows when the agents run another fbmcp-w version than the sandbox.

## The result

The head line names each archive's **terminal**, where it came from (the archive name, a file in the archive, or the
machine name you gave), or why there is none. It also sums up: files read, lines, matches and flows, and the time.

| Tab     | What                                                                                                                                                                                                                                                                                                                              |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Files   | Each archive and inner file the extract settings matched, with lines read, matched and malformed, and errors and warnings.                                                                                                                                                                                                        |
| Lines   | Every line with its verdict: matched, rule step only, not matched, malformed. A line that was not kept names the first `parse.filter` condition it failed and its place in the config (for example `/parse/filter/and/0`). Filter by verdict or text. The server returns details for the first 5,000 lines; the counts cover all. |
| Matches | The matched rows, in the same table as Explore (`graphs/rows-table.ts`, given rows instead of a query). A row opens the usual drawer.                                                                                                                                                                                             |
| Rules   | Each rule's flows by outcome, and its flows in the rows table. A flow opens the drawer with its step timeline.                                                                                                                                                                                                                    |
| Summary | What the summary, categories and rule summary would count, by terminal and day.                                                                                                                                                                                                                                                   |

![The Lines tab: each line's verdict and the condition that rejected it](images/sandbox-lines.png)

![The Matches tab: the rows a real run would report](images/sandbox-matches.png)

![The Rules tab: flows by outcome](images/sandbox-rules.png)

Screenshots: mock mode (`docs/features/mock.md`), the atm-errors workflow and seven pasted lines named
`T-0412_logs.zip`.

The model behind the page is `sandbox-model.ts` (spec: `sandbox-model.spec.ts`): it maps the engine's report rows
(NDJSON columns such as `event_ts` and `inner_archive`) to the rows table's `RowDto`, words the terminal lines and
the "why not", checks the input, and diffs configs.

## Saving

**Save…** opens a panel:

- **New revision of `<workflow>`** (when the config came from one): the changes from the revision you started from,
  as JSON paths, then `PUT /workflows/{id}/config` with `If-Match`. If someone saved in between, the save is refused
  and nothing is overwritten.
- **New workflow**: an id (lowercase letters, digits, `-` and `_`); the config's `id` is set to it. Sent with
  `If-None-Match: *`, so an existing workflow is never replaced.

**Discard** clears the config edits, the logs and the result. Leaving the page, or closing the tab, with any of them
asks first (`sandboxLeaveGuard`), since none is stored anywhere.
