# Settings

Settings holds the pages under `/settings`, listed in its side menu: Workflows, Groups, Agents, Licenses,
[Runs](runs.md), [Sandbox](sandbox.md) (operators), Activity, Audit trail and [Usage](usage.md) (admins), AI model and
AI prompts ([ai-mode.md](ai-mode.md)), and Appearance.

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

Licenses shows every license of the installation: daph's, fbmcp-c's, and each agent's fbmcp-w, fbme, fbmp and fbmdr as
the agent reported them. Admins upload a license for fbmcp-c or daph here. See [licensing.md](licensing.md).
