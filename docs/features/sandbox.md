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
- **Logs**: paste lines with a file name, or upload a file or a zip/cab archive. Pasted lines are put into a zip on the
  server, because workflows read archives. A file name ending in `.zip` is that archive's name, as the workflow sees
  it.
- The server reads at most 50,000 lines. A longer input stops there, and a note says that every count, row and flow is
  about those lines.
- **Machine name** shows only when the config takes the terminal from the machine name, since the sandbox runs on the
  server.
- **Run** stays off until the config parses, there is input within the limit, and the server has the sandbox on. Config
  errors come back as a list above the editor, with paths, and nothing runs.
- A warning shows when the agents run another fbmcp-w version than the sandbox.

## The result

The head line names each archive's **terminal**, where it came from, or why there is none. It also sums up files read,
lines, matches, flows and the time.

| Tab     | What                                                                                                              |
| ------- | ----------------------------------------------------------------------------------------------------------------- |
| Files   | Each archive and inner file the extract settings matched, with line counts, errors and warnings.                  |
| Lines   | Every line with its verdict: matched, rule step only, not matched, malformed, and the condition that rejected it. |
| Matches | The matched rows, in the Workbench's table; a row opens the usual drawer.                                         |
| Rules   | Each rule's flows by outcome, in the rows table; a flow opens the drawer with its step timeline.                  |
| Summary | What the summary, categories and rule summary would count, by terminal and day.                                   |

![The Lines tab: each line's verdict](images/sandbox-lines.png)

![The Matches tab: the rows a real run would report](images/sandbox-matches.png)

![The Rules tab: flows by outcome](images/sandbox-rules.png)

## Saving

**Save…** opens a panel:

- **New revision of the workflow** the config came from: the changes from the starting revision, as JSON paths, saved
  with a revision check. If someone saved in between, nothing is overwritten.
- **New workflow**: an id; the config's `id` is set to it. An existing workflow is never replaced.

**Discard** clears the config edits, the input and the result. Leaving the page with any of them asks first, since none
is stored.
