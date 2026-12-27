# Settings and Administration (`/settings/*`)

`SettingsPage` (`src/app/settings/settings-page.ts`) hosts a grouped sidebar navigation built by `settingsGroups()` (`src/app/settings/settings-menu.ts`). Visible links adapt to the user's Keycloak roles (`admin`, `operator`), configured backend URLs (`assistUrl`, `incidentsUrl`), sandbox availability, and portal mode (`ownHouses`).

In standard mode, `/settings` redirects to `/settings/workflows`; in own-houses mode, it redirects to `/settings/appearance`.

## Settings Routes and Screens

| Group | Route | Access | Component & Capabilities |
| --- | --- | --- | --- |
| **Data** | `/settings/workflows` | Signed-in | `WorkflowsSettings`: Lists workflows, latest revisions, and status; links to `/settings/workflows/new` (`IngestionWizard`) and individual editors. |
| **Data** | `/settings/workflows/:workflowId` | Signed-in | `WorkflowEditor`: Revision history, `ConfigEditor` (dual Form + CodeMirror 6 JSON editor backed by `workflow.schema.json` from `fbmcp-w` with `Ctrl/Cmd+S` save), `WorkflowSource`, `WorkflowThresholds`, and `RuleForm`/`RuleEditor` (`src/app/rules/`). |
| **Data** | `/settings/groups` | Signed-in | `GroupsSettings`: Manages workflow groups (`WorkflowGroupsRepository`, `core/workflow-groups.ts`, `core/workflow-group-store.ts`, `core/shared-groups.ts`). |
| **Data** | `/settings/runs`, `/settings/runs/:workId` | Signed-in | `RunsPage` & `RunDetail`: Live run queue and per-run SSE event log (see [runs-and-sandbox.md](./runs-and-sandbox.md)). |
| **Data** | `/settings/hygiene` | Operator / Admin | `HygieneSettings`: Data retention, cleanup, and hygiene policies (`HygieneRepository`). |
| **Data** | `/settings/sandbox` | Operator / Admin (when available) | `SandboxPage`: Ephemeral workflow testing against sample files (see [runs-and-sandbox.md](./runs-and-sandbox.md)). |
| **Detection** | `/settings/detection` | Signed-in | `DetectionSettingsPage`: Configures attention/spike thresholds and `liveSlackMinutes` for `DataClock` (`DetectionRepository`, `core/detection-settings.ts`). |
| **Detection** | `/settings/alerting` | Operator / Admin | `AlertingSettings`: Configures server-side alert notification channels and routing rules (`AlertsRepository`). |
| **Detection** | `/settings/incidents` | Admin (`incidentsUrl` set) | `IncidentsSettings`: Configures `fbmcp-crud-monitoring` external ITSM bridges (Jira, webhooks) and auto-incident rules. |
| **Reports** | `/settings/reports` | Signed-in | `ReportSchedulesSettings`: Manages automatic periodic report schedules (`ReportSchedulesRepository`). |
| **Fleet** | `/settings/agents`, `/settings/agents/:agentId` | Signed-in | `AgentsSettings` & `AgentDetail`: Monitors connected `fbmcp-w` agents, capabilities, heartbeats, and fleet sparklines (`src/app/fleet/`, `AgentsRepository`). |
| **Fleet** | `/settings/licenses` | Signed-in | `LicensesSettings`: Displays `daph` and `fbmcp-c` license status and allows admins to upload new `FBM1` tokens (see [licensing-and-integrity.md](./licensing-and-integrity.md)). |
| **Fleet** | `/settings/headless` | Admin | `HeadlessSettings`: Displays Keycloak service accounts, headless/OEM REST/SSE/Prometheus snippets, and per-vertical Streamable HTTP MCP endpoints (`/mcp/<vertical>`) with copyable client configs (`core/headless-snippets.ts`). |
| **Assistant** | `/settings/ai-model`, `/settings/ai-prompts` | Signed-in (`assistUrl` set) | `AiModelSettings` & `AiPromptsSettings`: Model provider config, diagnostics, per-vertical MCP status/tool inventory, and installation prompt notes (see [ai-assistant.md](./ai-assistant.md)). |
| **Oversight** | `/settings/activity` | Signed-in | `ActivitySettings`: Recent platform activity feed (`ActivityRepository`). |
| **Oversight** | `/settings/audit` | Admin | `AuditSettings`: Signed audit log viewer (`AuditRepository`). |
| **Oversight** | `/settings/usage` | Admin | `UsagePage` (`src/app/usage/`): Tracks active user time, sessions, daily UTC activity bars, page/action labels (page names and IDs only; no typed text is recorded by `core/usage.ts`), and `AiUsage` token consumption (`UsageRepository`). |
| **Personal** | `/settings/appearance` | Signed-in | `AppearanceSettings`: Theme selector (`system`, `light`, `dark`) persisted in `localStorage`. |

## Separate users

With `separateUsers` in `config.json`, a user without the `operator` or `admin` role has one settings group, "My settings", with Appearance. The other settings pages lead to `/home` for them (`settingsPage` in `src/app/core/auth.ts`). The license warning, the report schedules link and the links of status tiles to settings pages are hidden with `seesInstallation()` (`src/app/core/me.ts`).
