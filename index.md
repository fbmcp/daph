# Documentation Index

Map of every documentation file in the `daph` repository.

## Root Documents

- [README.md](./README.md) — Starter overview of `daph`, prerequisites, and npm commands for development, builds, testing, and client generation.
- [AGENTS.md](./AGENTS.md) — Mandatory rules for agents editing or documenting `daph`, including repository layout, architecture boundaries, and verification commands.
- [index.md](./index.md) — Complete directory of documentation files in this repository.

## Architecture

- [docs/architecture.md](./docs/architecture.md) — Internal architecture of the Angular application: startup integrity checks, `/config.json` loading, routing and guards, Keycloak OIDC authentication, BLoC and repository layers, OpenAPI clients, browser-side licensing, build-time signing, theming, and nginx serving.
- [docs/system-architecture.md](./docs/system-architecture.md) — Role of `daph` within `fbmcp-suite`, including Caddy reverse proxying, Keycloak `fbmcp-portal` login, backend API integrations, licensing from `fbmcp-l`, brand assets from `fbm-brand`, and headless mode exclusion.

## Features

- [docs/features/workspaces.md](./docs/features/workspaces.md) — Workspace hub, executive overview, workspace shell, the five domain presets (`monitoring`, `real-estate`, `financial`, `hotels`, `schools`), ingestion setup wizard, and ML insight widgets.
- [docs/features/houses.md](./docs/features/houses.md) — Own-houses portal mode (`crudUrl`): home dashboard, property management, Channex platform sync, booking calendar, financial tracking, tasks, asking prices, and area map.
- [docs/features/dashboards.md](./docs/features/dashboards.md) — Custom boards (`/dashboards`): drag-and-drop tiles, filters, folders, templates, pinning, sharing, status tiles, and kiosk TV rotation mode.
- [docs/features/query-workbench-and-graphs.md](./docs/features/query-workbench-and-graphs.md) — Query workbench, Look Closer overlay, charts, compare panel, record table and row drawer, saved views, and multipart file upload dialog.
- [docs/features/alerts-traces-topology.md](./docs/features/alerts-traces-topology.md) — Monitoring workspace sectors for server-side alerts, distributed tracing and RED metrics, and service topology with causal root-cause analysis.
- [docs/features/incidents.md](./docs/features/incidents.md) — Opt-in incident management (`incidentsUrl`): incident queue, detail view, creation dialog, event scope picker, and external bridge configuration.
- [docs/features/reports.md](./docs/features/reports.md) — Draft, final, and automatic reports, block editor, snapshot freezing, automatic report schedules, and client-side PDF and DOCX export.
- [docs/features/ai-assistant.md](./docs/features/ai-assistant.md) — AI chat panel (`assistUrl`), house-scoped questions, chat memory and storage, saved questions, and admin model and prompt settings.
- [docs/features/runs-and-sandbox.md](./docs/features/runs-and-sandbox.md) — Live ingestion run tracking over Server-Sent Events (`/settings/runs`) and server-side workflow sandbox execution (`/settings/sandbox`).
- [docs/features/settings-and-admin.md](./docs/features/settings-and-admin.md) — Settings navigation and all administrative screens: workflows, groups, agents, detection, alerting, data hygiene, activity, audit trail, headless access, usage analytics, and appearance.
- [docs/features/licensing-and-integrity.md](./docs/features/licensing-and-integrity.md) — Browser-side `FBM1` Ed25519 license verification, HTTP 402 handling, license upload, build-time obfuscation and SRI injection, and startup/runtime integrity enforcement.
- [docs/features/shell-command-bar-and-branding.md](./docs/features/shell-command-bar-and-branding.md) — Application shell header, Cmd/Ctrl+K command bar, runtime customer branding, light/dark/system theming, adaptive terminology, and kiosk mode.
