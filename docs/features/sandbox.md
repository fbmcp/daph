# Sandbox

The Sandbox page (`/settings/sandbox`, operators) tries a workflow config on a sample file before it goes to the
agents. It runs through the agents' engine on the server and stores nothing: the config, the log and the result live in
the page, and a refresh clears them.

## Opening it

- **Sandbox** in the Settings menu, for operators only.
- **Test in sandbox** in a workflow's editor hands over that config, edits included.
- **Start from** above the config loads any workflow's latest revision.

![The sandbox with a config and pasted lines](images/sandbox-editor.png)

## Running

- **Config**: the same Form and JSON editor as Settings.
- **Logs**: paste lines with a file name, or upload any file: a log, CSV or Excel workbook, a zip or cab archive,
  nested archives (a zip of cabs), or a gzip of any of these. The server reads the file itself and runs it whatever
  kind the workflow names, and says so in a warning when the two differ. Pasted lines and plain files are put into a
  zip on the server for a workflow that reads archives, so its folder and name patterns still apply; a file name
  ending in `.zip` is that archive's name, as the workflow sees it. A workflow of kind `file` or `xlsx` reads the
  upload as it is, so an export (CSV, XML) can be tried directly.
- When values are numbers only with the other decimal mark, the warning has a button that sets `parse.decimal` in the
  config.
- The server reads at most 50,000 lines. A longer input stops there, and a note says that every count, record and case is
  about those lines.
- **Machine name** shows only when the config takes the terminal from the machine name, since the sandbox runs on the
  server.
- **Run** stays off until the config parses, there is input within the limit, and the server has the sandbox on. Config
  errors come back as a list above the editor, with paths, and nothing runs.
- A warning shows when the agents run another fbmcp-w version than the sandbox.

## The result

The head line names each archive's **terminal**, where it came from, or why there is none. It also sums up files read,
lines, matches, rule cases and the time.

| Tab     | What                                                                                                              |
| ------- | ----------------------------------------------------------------------------------------------------------------- |
| Files   | Each archive and inner file the extract settings matched, with line counts, errors and warnings.                  |
| Lines   | Every line with its verdict: matched, rule step only, not matched, malformed, and the condition that rejected it. |
| Matches | The matched rows, in the records table; a row opens the usual drawer.                                             |
| Rules   | Each rule's cases by outcome, in the records table; a case opens the drawer with its step timeline.               |
| Summary | What the summary, categories and rule summary would count, by terminal and day.                                   |

![The Lines tab: each line's verdict](images/sandbox-lines.png)

![The Matches tab: the rows a real run would report](images/sandbox-matches.png)

![The Rules tab: cases by outcome](images/sandbox-rules.png)

## Saving

**Save…** opens a panel:

- **New revision of the workflow** the config came from: the changes from the starting revision, as JSON paths, saved
  with a revision check. If someone saved in between, nothing is overwritten.
- **New workflow**: an id; the config's `id` is set to it. An existing workflow is never replaced.

**Discard** clears the config edits, the input and the result. Leaving the page with any of them asks first, since none
is stored.
