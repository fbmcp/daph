# Settings

Settings has four pages under `/settings` (`src/app/settings/`).

## Workflows

`workflows.ts` lists the workflows (`GET /api/v1/workflows`). Opening one shows `workflow-editor.ts`.

The editor is CodeMirror 6 with JSON support, loaded only on this route. It shows the latest revision's config.

- **Save** (button or Cmd/Ctrl+S) sends `PUT /api/v1/workflows/{id}/config` with `If-Match: <eTag of the loaded revision>`
  (`workflow-editor.ts:414`). So a save only lands on top of the revision you opened. If someone saved in between,
  fbmcp-c answers 412 and the editor tells you to reload and apply your edits again.
- The text must be a JSON object; parse errors show before saving.
- When the config counts categories (`categories.entries`), a **Categories** strip above the editor lists their names. Each links to
  Explore with that category picked (`/explore?wf=…&cat=<name>`).
- A successful save becomes a new revision. Agents pick it up on their next config sync.
- **Revisions** lists every revision with who saved it and from where. Pick one to see its diff against the current
  one (`GET /workflows/{id}/diff?from=…&to=…`), as a list of changed JSON paths with old and new values.

## Agents

`agents.ts` lists agents with their status (`GET /api/v1/agents`). Disable asks for confirmation, because a disabled
agent gets no work and its calls are refused. Enabling and disabling needs the admin role.

## Appearance

`appearance.ts` picks the theme: system, light or dark. The choice is stored in `localStorage` under `daph.theme`
(`core/theme.ts`). `src/index.html` applies it before the first paint, so there is no flash. The theme button in the
top bar cycles through the same three choices.

**Start page** picks what `/` and the logo open: the Overview (the default) or one of the user's dashboards. It is
stored in `localStorage` under `daph.start` (`core/start-page.ts`), and the `''` route redirects with it
(`app.routes.ts`). A dashboard that no longer exists falls back to the user's first dashboard.

## Licenses

`licenses.ts` shows every license of the installation: daph's (checked in the browser), fbmcp-c's, and each agent's
fbmcp-w, fbme, fbmp and fbmdr as the agent reported them when it registered (`GET /api/v1/licenses`). Admins can upload a
license for fbmcp-c or daph here. See [licensing.md](licensing.md).

