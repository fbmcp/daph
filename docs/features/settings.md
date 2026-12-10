# Settings

Settings holds the pages under `/settings` (`src/app/settings/`), listed in its side menu: Workflows, Groups, Agents,
Licenses, [Runs](runs.md), [Sandbox](sandbox.md) (operators), Activity, Audit trail and [Usage](usage.md) (admins), AI
model, and Appearance. Runs, Sandbox and Usage keep their own code (`src/app/runs/`, `sandbox/`, `usage/`) and their own docs; the
old `/runs`, `/sandbox` and `/usage` links redirect to them. Usage reports still name `/settings/runs` and
`/settings/usage` as the pages `runs` and `usage` (`core/usage-model.ts`), so older reports read the same.

## Workflows

`workflows.ts` lists the workflows (`GET /api/v1/workflows`). Opening one shows `workflow-editor.ts`.

The editor has two tabs over the same text: **Form** (the default) and **JSON**. Both are `config-editor.ts`, which
the sandbox uses too. A change in one shows in the other, and
Save, Discard and the revision check work the same for both.

- **Form** (`config-form.ts`, `config-schema.ts`) is drawn from fbmcp-w's workflow schema, which daph carries as
  `settings/workflow.schema.json` (copy it again with `npm run schema` when fbmcp-w's schema changes). Text, number, true/false
  and choice fields, one-per-line lists, and lists of objects with Add and Remove (rules, categories, steps). Sections open on
  demand and start open when they hold something. The schema's recursive filters only draw what is opened. A field the schema
  gives no shape for (parser settings, reporters, `report`) is a JSON text box that keeps your last valid value while it is
  invalid. Keys the schema does not know stay as they are. `$schema` and `revision` are not shown, and `id` is read-only.
  Emptying a field removes its key, and a section left empty goes with it.
- **JSON** is CodeMirror 6, loaded only on this route. If the text does not parse, the Form tab says to fix it first.

It shows the latest revision's config.

- **Save** (button or Cmd/Ctrl+S) sends `PUT /api/v1/workflows/{id}/config` with `If-Match: <eTag of the loaded revision>`
  (`workflow-editor.ts`, `save()`). So a save only lands on top of the revision you opened. If someone saved in between,
  fbmcp-c answers 412 and the editor tells you to reload and apply your edits again.
- The text must be a JSON object; parse errors show before saving.
- When the config counts categories (`categories.entries`), a **Categories** strip above the editor lists their names. Each links to
  Explore with that category picked (`/explore?wf=…&cat=<name>`).
- A successful save becomes a new revision. Agents pick it up on their next config sync.
- **Test in sandbox** (operators) opens the [sandbox](sandbox.md) with this config, edits included. Saving there makes
  the next revision of this workflow, with the same `If-Match` check.
- **Revisions** lists every revision with who saved it and from where. Pick one to see its diff against the current
  one (`GET /workflows/{id}/diff?from=…&to=…`), as a list of changed JSON paths with old and new values.

## Groups

`groups.ts` lists the shared workflow groups: the `dataset.group` label on each workflow. A group is a filter on the
dashboards, not a workspace (the workspace is `dataset.dashboard.title`). The page creates, renames and deletes groups,
and adds or removes workflows. A workflow belongs to one group, so moving it to another group takes it out of the old
one; removing it leaves it ungrouped.

A save writes a new revision of every workflow whose group changed (`GET /workflows/{id}` for the latest config and
ETag, then `PUT /workflows/{id}/config`). A 412 is retried once on the newer revision. Operators and admins may save;
other roles see the page read-only. The same groups appear as pills on the workspace dashboards
([dashboards.md](dashboards.md)).

## Agents

`agents.ts` lists agents with their status (`GET /api/v1/agents`). Disable asks for confirmation, because a disabled
agent gets no work and its calls are refused. Enabling and disabling needs the admin role.

`agent-detail.ts` (`/settings/agents/:agentId`, click a name) shows what `GET /agents/{id}` reports: host, version, how many
runs at once, workflows and licenses. It also lists the agent's tokens (`GET /agents/{id}/credentials`) and makes
(`POST`, a name and optional expiry) or revokes (`POST /credentials/{id}/revoke`, with confirmation) them. A new token is
shown once, with a Copy button. "Enroll an agent" on the list calls `POST /agents` with an id (lowercase letters, digits,
dashes) and an optional name.

## Activity

`activity.ts` lists what operators changed in the portal (`GET /activity`: when, who, what, on what), newest first, 25 a
page, filtered by dashboards, workflows, agents or runs.

## Audit trail

`audit.ts` (admins) lists each agent's signed audit chain (`GET /audit/chains`), broken chains first. Click an agent for
its entries (`GET /audit/{agentId}/entries`, filter by type, "Raw" shows the signed entry). "Mark resolved" on a broken
chain (`POST /audit/{agentId}/resolve`) asks first: do it only after someone has checked why an entry did not match.

## Appearance

`appearance.ts` picks the theme: system, light or dark. The choice is stored in `localStorage` under `daph.theme`
(`core/theme.ts`). `src/index.html` applies it before the first paint, so there is no flash. The theme button in the
top bar cycles through the same three choices.

## Licenses

`licenses.ts` shows every license of the installation: daph's (checked in the browser), fbmcp-c's, and each agent's
fbmcp-w, fbme, fbmp and fbmdr as the agent reported them when it registered (`GET /api/v1/licenses`). Admins can upload a
license for fbmcp-c or daph here. See [licensing.md](licensing.md).
