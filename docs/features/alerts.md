# Server-Side Alerts

Monitoring workspaces expose the Alerts sector inside `WorkspaceShell` (`src/app/workspaces/workspace-shell.ts`) alongside the primary analytics dashboard. All routes are guarded by `signedIn`, `licensed`, and `dataClockReady`.

## Routes

- `/w/:workspace/alerts` (`AlertsList`, `src/app/alerts/alerts-list.ts`, `src/app/alerts/alerts-list.bloc.ts`)
- `/w/:workspace/alerts/:alertId` (`AlertDetail`, `src/app/alerts/alert-detail.ts`, `src/app/alerts/alert-detail.bloc.ts`)

## Capabilities

- Summary KPI strip showing counts of `firingCritical`, `firingWarning`, `acknowledged`, `pending`, and `silenced` alerts.
- Filtering by state (`firing`, `acknowledged`, `pending`, `resolved`), severity (`critical`, `warning`, `info`), and text search.
- `Copy API curl` button generating a `curl` command via `buildAlertsCurl` (`src/app/core/headless-snippets.ts`).
- Direct link to `/settings/alerting` for notification channels and routing rules.
- Alert detail view with timeline, metadata, acknowledge/silence/resolve actions, and incident creation link when `incidentsUrl` is configured.

## Data Layer

- `AlertsRepository` (`src/app/data/alerts.repository.ts`, domain models in `src/app/data/models/alerts.ts`).
