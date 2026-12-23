# Rules

A rule answers one question about a workspace's data, such as "When were terminals out of service?" or "Which months
lost money?". Each rule has its own section on the dashboard, titled with its question. Rules live in the workflow
configs, so a new one needs no new version of the portal.

## The kinds of rule

| Kind        | Answers                                       | Evaluated by                  | Past data                      |
| ----------- | --------------------------------------------- | ----------------------------- | ------------------------------ |
| `condition` | When was a value outside its limits?          | fbmcp-c, on the stored rows   | covered at once                |
| `duration`  | How long from one event to another?           | fbmcp-w, while files are read | covered once files are re-read |
| `sequence`  | Did the events of one transaction come right? | fbmcp-w, while files are read | covered once files are re-read |

What a rule finds are **cases**. A rule brings its own words for them (outage, quiet period) and for how they end, and
says which ends are good, bad or neutral. The dashboards, alerts, reports and the assistant all use those words. The
config is described in fbmcp-w's `docs/features/rules.md`.

## The section

`workspaces/shared/rule-sections.ts` lists the rules of the workspace, one `rule-section.ts` each. The first line is the
answer in a sentence. Below it is one of four layouts:

| Layout    | Shows                                                                     |
| --------- | ------------------------------------------------------------------------- |
| `periods` | A time line with one lane per group and a bar per case.                   |
| `groups`  | One bar per group, split by result, always with the counts.               |
| `trend`   | The cases over time, by result.                                           |
| `change`  | How a number changed from the start of a case to its end, for each group. |

- Days without data are marked as missing, never drawn as zero.
- A case still going when the data ends is marked, and its length is a minimum.
- A group with few cases shows its counts, and nothing claims a cause.
- `show` decides when the section appears: always, only when there is a problem, or never. Operators find the rules that
  are never shown under "Hidden", beside **+ Add rule**.
- The period, the source and the filters of the dashboard apply where the rule has the field; otherwise the section says
  that it does not follow them.

## Adding and changing a rule

**+ Add rule** is for operators and admins; fbmcp-c refuses the save for anyone else. The form
(`rules/rule-form.ts`) has no code in it: the fields and limits are picked from lists, and the question is typed.

1. Pick the kind: a value outside its limits, or the time between two events.
2. Pick the data, the fields and the limits. **Turn into a rule** in "Look closer" fills them from the chart.
3. Write the question, and what the cases are called.
4. **Try it.** A value rule runs on the stored data (`POST /rules/preview`). An event rule runs on a sample file in the
   [sandbox](sandbox.md).
5. **Save.** It becomes a new revision of the workflow config, for everyone.

An event rule has results only for files read after the save. To cover the past, start a run of its workflow over the
earlier files ([runs.md](runs.md)). A workflow with `dedupe` keeps its totals when files are read twice; one without it
counts the lines again, and the form says so.

**Change** on a section opens the same form. What the form has no field for, such as steps with several conditions, stays
as it was. A rule keeps its name when its question changes, so its results stay with it.

`rules/rule-draft.ts` turns the form into the config and back; it is pure and holds the checks.

## Rules without a workflow of their own

A workflow can run only rules (`dataset.dashboard.role: "rules"`, such as `terminal-flows.json`). It has no rows. The
portal leaves it out of the pickers, the counts and the heatmap, and shows its rules in the workspace of its
`dashboard.title`. Its runs and config are still in Settings.

## Where the numbers come from

| What                   | Request                                                       |
| ---------------------- | ------------------------------------------------------------- |
| The rules              | `GET /rules`                                                  |
| One section            | `GET /rules/results`                                          |
| A rule tile on a board | `GET /rules/totals`, `/rules/histogram` or `/rules/durations` |
| Trying a value rule    | `POST /rules/preview`                                         |
| One case               | `GET /rows/{id}`; event rules only                            |

Rule tiles on boards exist for event rules only.

## The case drawer

A case of an event rule opens a drawer titled with the rule's question. It shows the result, the length and the steps in
order: the time since the first, the gap since the one before, the line and where it came from. A step that was not seen
is dashed. The sandbox opens the same drawer.
