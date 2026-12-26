# Settings

Settings holds the pages under `/settings`. The side menu groups them under titles; a group with nothing left for the
signed-in user is not listed (under 760 px the menu is one row, the groups divided by a line):

- **Data:** Workflows, Groups, [Runs](runs.md), [Sandbox](sandbox.md) (operators).
- **Detection:** Attention and limits (below).
- **Reports:** Automatic reports (below).
- **Fleet:** Agents, Licenses.
- **Assistant:** AI model and AI prompts ([ai-mode.md](ai-mode.md)), when the assistant is configured.
- **Oversight:** Activity, and Audit trail and [Usage](usage.md) (admins).
- **Personal:** Appearance.

In a portal for own houses there are two groups: **My settings** (Appearance), where Settings opens for everyone, and
**Administration**, with all the other pages, for operators and admins only. It says data sources, updates, connections and
test area instead of workflows, runs, agents and sandbox (`core/words.ts`).

## Detection

Detection holds what the portal calls unusual, the same for everyone, in groups: Events, Terminals, Rules, The usual
day, Agents and runs, Overview, Monitoring, and Charts and live data. Every field shows its default as a placeholder; an
empty field uses it. Operators and admins can save (fbmcp-c refuses others with 403); everyone can read. "Use defaults"
clears all values. Saving applies to every page at once: [attention.md](attention.md) lists what each value does.

The values are stored in fbmcp-c (`/settings/detection`), not in the browser, because fbmcp-c uses some of them too:
reports flag issues with the thresholds, the Overview answer uses the usual-day length, and "ingesting" uses the run
silence. A workflow's own thresholds still win over these for that workflow.

## Automatic reports

One table per workspace with its daily, weekly and monthly report ([reports.md](reports.md)). Weekly is on by default.

- The checkbox switches a report on or off, and **AI summary** is "When AI is available" or "Never". Each change is saved
  at once.
- **Make it** makes one now: pick any day of the period, or leave the date empty for the last period with data. It opens
  the report.
- Operators and admins can change these; everyone can read them. `ReportSchedulesBloc` reads and saves them through
  `ReportSchedulesRepository` (fbmcp-c's `/report-schedules`).

## Workflows

The workflow list opens an editor with two tabs over the same text: **Form** (the default) and **JSON**. A change in
one shows in the other, and Save, Discard and the revision check work the same for both.

- **Form** is drawn from fbmcp-w's workflow schema. Text, number, true/false and choice fields, one-per-line lists,
  and lists of objects with Add and Remove. Sections open on demand. A field with no shape in the schema is a JSON
  text box. Keys the schema does not know stay as they are.
- **JSON** is CodeMirror, loaded only on this route.

The editor shows the latest revision.

- **Save** lands only on top of the revision that was opened. If someone saved in between, the editor reports the
  conflict and asks to reload and apply the edits again.
- A successful save becomes a new revision, which agents pick up on their next config sync.
- **Categories** lists the workflow's category names, each a shortcut to that category's rows.
- **Test in sandbox** (operators) opens the sandbox with this config.
- **Revisions** lists every revision with who saved it, and the diff against the current one.

A workflow that reads an API or a database also shows the **Source** panel (operators): when it was last read and
by which agent, and which agent reads it now. **Read everything again** forgets the position, so the next run reads the whole
source; it asks first, because rows already stored are then stored again. It is refused while a run reads the source.
The position itself is never shown, because it may hold record ids.

## Groups

Groups are shared workflow labels: the `dataset.group` on each workflow. A group is a filter on the dashboards, not a
workspace. The page creates, renames and deletes groups, and adds or removes workflows. A workflow belongs to one
group; removing it leaves it ungrouped.

A save writes a new revision of every workflow whose group changed. Operators and admins may save; other roles see the
page read-only.

## Agents

The agent list shows every agent with its status. Disable asks for confirmation, because a disabled agent gets no work
and its calls are refused. Enabling and disabling needs the admin role.

One agent's page shows its host, version, parallel runs, workflows and licenses. It lists the agent's tokens and makes
or revokes them; a new token is shown once. "Enroll an agent" creates an agent from an id and an optional name.

## Activity

Activity lists what operators changed in the portal: when, who, what and on what, newest first, 25 a page, filtered by
dashboards, workflows, agents or runs.

## Audit trail

The audit trail (admins) lists each agent's signed audit chain, broken chains first. Click an agent for its entries,
filtered by type; the raw view shows the signed entry. "Mark resolved" closes a broken chain after someone has checked
why an entry did not match.

## Appearance

Appearance picks the theme: system, light or dark. The choice is stored in the browser and applied before the first
paint. The account menu in the top bar offers the same three choices.

## Licenses

Licenses shows every license of the installation: daph's, fbmcp-c's, and each agent's fbmcp-w, fbme, fbmp, fbmdr,
fbma and fbmq as the agent reported them. Admins upload a license for fbmcp-c or daph here. See [licensing.md](licensing.md).
