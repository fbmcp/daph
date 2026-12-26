# Alerts, Distributed Traces, and Service Topology

Monitoring workspaces expose three operational sub-sectors inside `WorkspaceShell` (`src/app/workspaces/workspace-shell.ts`) alongside the primary dashboard. All routes are guarded by `signedIn`, `licensed`, and `dataClockReady`.

## 1. Server-Side Alerts (`src/app/alerts/`)

- **Routes**:
  - `/w/:workspace/alerts` (`AlertsList`, `alerts-list.ts`, `alerts-list.bloc.ts`)
  - `/w/:workspace/alerts/:alertId` (`AlertDetail`, `alert-detail.ts`, `alert-detail.bloc.ts`)
- **Capabilities**:
  - Summary KPI strip showing counts of `firingCritical`, `firingWarning`, `acknowledged`, `pending`, and `silenced` alerts.
  - Filtering by state (`firing`, `acknowledged`, `pending`, `resolved`), severity (`critical`, `warning`, `info`), and text search.
  - `Copy API curl` button generating a `curl` command via `buildAlertsCurl` (`src/app/core/headless-snippets.ts`).
  - Direct link to `/settings/alerting` for notification channels and routing rules.
  - Alert detail view with timeline, metadata, acknowledge/silence/resolve actions, and incident creation link when `incidentsUrl` is configured.
- **Data Layer**: `AlertsRepository` (`src/app/data/alerts.repository.ts`, domain models in `src/app/data/models/alerts.ts`).

## 2. Distributed Tracing & APM (`src/app/traces/`)

- **Routes**:
  - `/w/:workspace/traces` (`TracesPage`, `traces-page.ts`, `traces-page.bloc.ts`)
  - `/w/:workspace/traces/:traceId` (`TraceDetail`, `trace-detail.ts`, `trace-detail.bloc.ts`)
- **Capabilities**:
  - **Service Catalog (RED metrics)**: Table of services showing request count, error rate (highlighted at >= 5%), and `p50`, `p95`, `p99` latency in milliseconds. Clicking a service filters the trace list.
  - **Trace Search**: Filter traces by status (`error`, `ok`), minimum duration in milliseconds, and free-text query across trace ID, service, or operation.
  - **Trace Waterfall**: `TraceDetail` renders the span tree and timing bars using the presentational `TraceWaterfall` widget (`src/app/ui/widgets/trace-waterfall.ts`).
- **Data Layer**: `TracesRepository` (`src/app/data/traces.repository.ts`, domain models in `src/app/data/models/traces.ts`).

## 3. Service Topology & Causal Root Cause Analysis (`src/app/topology/`)

- **Route**:
  - `/w/:workspace/topology` (`TopologyPage`, `topology-page.ts`, `topology-page.bloc.ts`)
- **Capabilities**:
  - **Causal RCA Card**: Displays the primary suspect service node with confidence percentage, summary text, downstream blast radius chain, and up to 3 correlated recent changes (`ChangesRepository`).
  - **AI & Incident Actions**: When a primary suspect is present, offers `✦ Draft AI RCA` (when `AssistService` is enabled) and `+ Open root-cause incident` (when the user can edit and incidents are configured).
  - **Interactive Dependency Graph**: Renders service nodes, call edges, and highlighted blast radius via the presentational `TopologyGraphView` widget (`src/app/ui/widgets/topology-graph.ts`). Clicking a node opens its detail panel.
- **Data Layer**: `TracesRepository` (topology & RCA endpoints) and `ChangesRepository` (`src/app/data/changes.repository.ts`).
