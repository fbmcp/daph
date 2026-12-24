# Incident management

Monitoring workspaces support opt-in incident management, backed by `fbmcp-crud`'s monitoring API. When enabled, a
Monitoring workspace gains an **Incidents** sector alongside **Analytics**, switched in its header:

- **Analytics** (`/w/{slug}`): the Monitoring dashboard over ingested telemetry and rules.
- **Incidents** (`/w/{slug}/incidents`): the unified incident queue, KPI ribbon, and `/incidents/{id}` detail pages.

## Opt-in

Incident management is opt-in at two levels:

1. **Deployment (`config.json`):** set `incidentsUrl` to `fbmcp-crud`'s monitoring API. When empty, no incident UI is
   rendered and no incident requests are made.
2. **Runtime (`Settings › Incident management`):** an admin enables incident management and selects either **Native**
   mode (managed directly in `fbmcp-crud`) or **Bridged** mode (unified in `daph`, synced with Jira or another external
   ITSM system).

## Unified experience and external bridges

`daph` never talks to Jira or other external systems directly. `fbmcp-crud` owns the canonical incident model
(statuses, severities, monitoring evidence, and unified timeline) and syncs with external systems through pluggable
bridges (Jira Cloud/Data Center, signed Webhooks, ServiceNow, PagerDuty):

- Operators work in one consistent portal UI whether incidents are native or bridged.
- Bridged incidents display a subtle external key badge (e.g. `Jira · OPS-412 ↗`) and sync status, with a manual
  **Sync now** action if an outbound sync needs retrying.
- Inbound updates and comments from Jira appear in the same unified timeline, tagged `via Jira`.
- External credentials are stored encrypted at rest in `fbmcp-crud` and never returned to the browser.

## Triage from Monitoring and Home

- **Verdict banner:** **+ Open incident** pre-fills the incident title, severity, timeframe, and Monitoring deep-link.
- **Fleet cards:** sources with an active incident show a clickable badge (`INC-42` / `OPS-412`); non-healthy sources
  without one offer **+ Incident** directly on the card.
- **Row drawer:** **+ Incident** opens an incident linked to that specific raw log line.
- **Home:** urgent open incidents surface under **Needs a look** alongside attention signals.

## Roles

- **Viewer:** read incidents, summaries, evidence links, and timelines.
- **Operator:** open incidents, change status/severity/assignee, post updates, and trigger sync.
- **Admin:** enable/disable opt-in, configure and test external bridges, and delete incidents.

## Code

- `api/crud-monitoring.openapi.json` and `ng-openapi-gen.incidents.json` (`npm run api:incidents`): the OpenAPI 3.1.1
  contract and generated client (`src/app/incidents-api/`).
- `src/app/data/incidents.repository.ts` and `src/app/data/models/incidents.ts`: repository and canonical domain types.
- `src/app/incidents/`: `IncidentsList`, `IncidentDetail`, `IncidentCreateDialog`, `IncidentCreator`, and pure helpers
  in `incidents-model.ts`.
- `src/app/settings/incidents-settings.ts`: admin opt-in and bridge configuration page.
