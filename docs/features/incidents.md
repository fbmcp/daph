# Incident Management

Incident management is an opt-in Monitoring feature enabled when `config.incidentsUrl` points to `fbmcp-crud-monitoring`. When `incidentsUrl` is empty, incident routes and UI controls are hidden and `/administration/incidents` redirects to `/home`.

## Routes

- `/w/:workspace/incidents` (`IncidentsList`, `src/app/incidents/incidents-list.ts`, `mode: 'incidents'`): Unified incident queue inside `WorkspaceShell`.
- `/w/:workspace/incidents/:incidentId` (`IncidentDetail`, `src/app/incidents/incident-detail.ts`, `mode: 'incident'`): Single-incident detail, timeline, and bridge sync state.
- `/administration/incidents` (`IncidentsSettings`, `src/app/settings/incidents-settings.ts`, guarded by `incidentsConfigured` and the `alerting.manage` permission): Admin configuration for external ITSM bridges (Jira, webhooks) and auto-incident rules.

## Implemented Components

| Component / Service | Responsibility |
| --- | --- |
| `IncidentsList` / `IncidentsListBloc` | Displays a unified queue of native and externally bridged incidents with a `KpiRibbon` summary, severity/status/search filters, bridge indicator badge, and `+ Open incident` trigger for editors. |
| `IncidentDetail` / `IncidentDetailBloc` | Shows incident metadata, status transitions, severity, timeline updates, linked events/alerts, and external bridge synchronization status (`syncStateLabel`). |
| `IncidentCreateDialog` / `IncidentCreateDialogBloc` / `IncidentCreator` | Modal dialog hosted by `WorkspaceShell` to open a new incident manually or from an alert. |
| `EventScopePicker` / `EventScopePickerBloc` | Selects the time range and event scope attached to an incident. |
| `incidents-model.ts` | Shared severity constants (`INCIDENT_SEVERITIES`), status constants (`INCIDENT_STATUSES`), provider labels, sync-state labels, and relative age formatting. |

Urgent open incidents are also surfaced on `WorkspaceHub` (`/home`) under the "Needs a look" section with direct links to `/w/:workspace/incidents/:incidentId`.

## Data Layer

- `IncidentsRepository` (`src/app/data/incidents.repository.ts`, domain models in `src/app/data/models/incidents.ts`) communicates with `fbmcp-crud-monitoring` via `IncidentsApi` (`src/app/incidents-api/incidents-api.ts`), using OpenAPI clients generated from `api/crud-monitoring.openapi.json`.
- `config.incidentsUrl` is a path at the gateway, so `sessionInterceptor` signs these calls like all others.
