# Documentation Index

Map of every documentation file in the `daph` repository.

## Root Documents

- [README.md](./README.md) — Starter overview of `daph`, prerequisites, and npm commands for development, builds, testing, and client generation.
- [AGENTS.md](./AGENTS.md) — Mandatory rules for agents editing or documenting `daph`, including repository layout, architecture boundaries, and verification commands.
- [index.md](./index.md) — Complete directory of documentation files in this repository.

## Architecture

- [docs/architecture.md](./docs/architecture.md) — Internal architecture of the Angular application: startup integrity checks, `/config.json` loading, routing and guards, the session at the gateway and signed requests, BLoC and repository layers, OpenAPI clients, browser-side licensing, build-time signing, theming, and nginx serving.
- [docs/system-architecture.md](./docs/system-architecture.md) — Role of `daph` within `fbmcp-suite`, including the gateway, sign-in, backend API integrations, licensing from `fbmcp-l`, brand assets from `fbm-brand`, and headless mode exclusion.

## Features

- [docs/features/workspaces.md](./docs/features/workspaces.md) — Workspace hub, executive overview, workspace shell, the five domain presets (`monitoring`, `real-estate`, `financial`, `hotels`, `schools`), ingestion setup wizard, and ML insight widgets.
- [docs/features/support.md](./docs/features/support.md) — Support access: the owner's code for a short look, and the support desk.
- [docs/features/team.md](./docs/features/team.md) — People who help with an owner's houses or own them together: invitations, People and access, My work for coordinators and cleaners, codes, cleanings, and comments on tasks.
- [docs/features/houses.md](./docs/features/houses.md) — Own-houses portal mode (`crudUrl`): home dashboard, property management, Channex platform sync, booking calendar, financial tracking, tasks, guests' reviews and replies, asking prices, and area map.
- [docs/features/dashboards.md](./docs/features/dashboards.md) — Custom boards (`/dashboards`): drag-and-drop tiles, filters, folders, templates, pinning, sharing, status tiles, and kiosk TV rotation mode.
- [docs/features/query-workbench-and-graphs.md](./docs/features/query-workbench-and-graphs.md) — Query workbench, Look Closer overlay, charts, compare panel, record table and row drawer, saved views, and multipart file upload dialog.
- [docs/features/alerts.md](./docs/features/alerts.md) — Monitoring workspace sector for server-side alerts, filtering, lifecycle actions, and notification routing.
- [docs/features/messages.md](./docs/features/messages.md) — Guests' messages (`messagesUrl`): conversations, answers, files, and what happens when a platform does not confirm a message.
- [docs/features/incidents.md](./docs/features/incidents.md) — Opt-in incident management (`incidentsUrl`): incident queue, detail view, creation dialog, event scope picker, and external bridge configuration.
- [docs/features/reports.md](./docs/features/reports.md) — Draft, final, and automatic reports, block editor, snapshot freezing, automatic report schedules, and client-side PDF and DOCX export.
- [docs/features/ai-assistant.md](./docs/features/ai-assistant.md) — AI assistant on boards and reports (`assistUrl`), chat memory and storage, saved questions, and admin model and prompt settings.
- [docs/features/runs-and-sandbox.md](./docs/features/runs-and-sandbox.md) — Live ingestion run tracking over Server-Sent Events (`/runs`) and server-side workflow sandbox execution (`/administration/sandbox`).
- [docs/features/settings-and-admin.md](./docs/features/settings-and-admin.md) — The user's own settings, and the administration area: workflows, groups, agents, detection, alerting, data retention, activity, audit trail, headless access, usage analytics, and appearance.
- [docs/features/licensing-and-integrity.md](./docs/features/licensing-and-integrity.md) — Browser-side `FBM1` Ed25519 license verification, HTTP 402 handling, license upload, build-time obfuscation and SRI injection, and startup/runtime integrity enforcement.
- [docs/features/sign-up.md](./docs/features/sign-up.md) — Sign-up page (`accountsUrl`), stopping and starting the recovery of a lost second step, and the question for the second step before an admin's change.
- [docs/features/privacy.md](./docs/features/privacy.md) — The copy of a user's data, deleting an account or one guest, new terms, keeping periods, and the cookies page.
- [docs/features/shell-command-bar-and-branding.md](./docs/features/shell-command-bar-and-branding.md) — Application shell header, Cmd/Ctrl+K command bar, runtime customer branding, light/dark/system theming, adaptive terminology, and kiosk mode.
