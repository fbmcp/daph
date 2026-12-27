# Workspaces and Domain Presets

Workspaces group ingested workflows into domain-specific analytical views under `/home` and `/w/:workspace`.

## Routes and Entry Points

- `/home` (`WorkspaceHub`, `src/app/workspaces/workspace-hub.ts`): Default landing page when `crudUrl` is empty. Protected by `signedIn`, `licensed`, and resolved with `dataClockReady`.
- `/w/:workspace` (`WorkspaceShell`, `src/app/workspaces/workspace-shell.ts`, `data: { mode: 'dashboard' }`): Hosts the active workspace dashboard, sub-sector navigation tabs, Look Closer overlay, rule creation form, upload dialog, and workspace-scoped AI chat.
- `/market` (`MarketPage`, `src/app/workspaces/market-page.ts`): Entry point for market workspaces when `daph` runs in own-houses mode (`crudUrl !== ''`).
- `/settings/workflows/new` (`IngestionWizard`, `src/app/workspaces/setup/ingestion-wizard.ts`): Guided 5-step wizard to configure a workflow's dashboard preset before data ingestion.

## Workspace Hub and Executive Overview

`WorkspaceHub` (`WorkspaceHubBloc`) renders:
- Greeting and daily summary headline anchored to `DataClock`.
- `ExecutiveOverview` (`src/app/workspaces/executive-overview.ts`): Cross-workspace KPIs, quick answers, suggested executive prompts, and inline AI Q&A when `AssistService` is available.
- **Needs a look**: Surfaces urgent incidents (when `incidentsUrl` is configured) and spike/anomaly attention items (`src/app/overview/attention.ts`) across workflows, rules, runs, and agents.
- **Workspace cards**: One card per workspace with its preset badge, headline metric, and `Sparkline`. When no workspaces exist, displays starter cards for each of the five presets linking to `/settings/workflows/new?preset=<preset>`.

`WorkspaceSwitcher` (`src/app/workspaces/workspace-switcher.ts`) in the top bar lists all resolved workspaces and highlights `activeWorkspaceSlug`.

## Domain Presets

`workspace-resolver.ts` resolves workflows into `WorkspaceDef` objects using either an explicit `dataset.dashboard` preset or heuristic inference (`inferred: true`, with a direct link to lock the preset in `/settings/workflows/:workflowId`). Five presets are implemented:

| Preset | Label | Default Entity | Default Range | Dashboard Component |
| --- | --- | --- | --- | --- |
| `monitoring` | Monitoring | Terminal | `30d` | `MonitoringDashboard` (`src/app/workspaces/monitoring/`) |
| `schools` | Subjects | Subject | `all` | `SchoolsDashboard` + `SchoolsDossier` (`src/app/workspaces/schools/`) |
| `hotels` | Entities | Entity | `all` | `HotelsDashboard` (`src/app/workspaces/hotels/`) |
| `financial` | Series | Series | `90d` | `FinancialDashboard` (`src/app/workspaces/financial/`) |
| `real-estate` | Transactions | Region | `all` | `RealEstateDashboard` (`src/app/workspaces/real-estate/`) |

Workflows that only execute rules (no extracted rows) are separated into `ruleSets` and displayed via `RuleSections` (`src/app/workspaces/shared/rule-sections.ts`) rather than as row-bearing workflows.

## Shared Workspace Capabilities

- **Drill-Down and Breadcrumbs**: `DrillContext` and `DrillBreadcrumbBar` (`src/app/workspaces/shared/`) maintain multi-dimensional filter and time-range state across workspace views and the Look Closer panel.
- **Power Query Bar**: `PowerQueryBar` (`src/app/ui/widgets/power-query-bar.ts`) and `power-query.ts` parse structured filter expressions on workspace data.
- **Lists shown in part (`src/app/workspaces/shared/query-read.ts`)**: `queryRead` gives a BLoC the groups read so far, `total`, and `more`. Breakdown panels, the price and candle charts, the symbol list, the student directory, the watchlist and a student's records say how many there are and load more on request. A search in a list first loads all of it.
- **ML Insight Widgets**: Presentational widgets in `src/app/ui/widgets/` (`ml-attribution-card.ts`, `ml-risk-table.ts`, `ml-timeline-insights.ts`, `log-patterns-panel.ts`, `fleet-grid.ts`, `facet-panel.ts`, `kpi-ribbon.ts`, `verdict-banner.ts`) render classical ML outputs from `MlRepository` (`src/app/data/ml.repository.ts`) and log/fleet summaries.
- **Guided Ingestion Wizard**: `IngestionWizard` (`ingestion-wizard.bloc.ts`, `preset-blueprints.ts`, `slot-mapper.ts`) walks operators through picking a preset, naming the workspace/workflow and role, mapping fields to preset slots, configuring source settings, and optionally uploading sample files via `UploadDialog`.
