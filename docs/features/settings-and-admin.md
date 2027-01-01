# Settings, Runs and Administration

The portal keeps three places apart: `/settings` for the user's own things, `/runs` for the daily work with ingestion, and `/administration` for everything that changes how the installation behaves. The account menu and the command bar link only to the ones the user may open.

`SettingsPage` (`src/app/settings/settings-page.ts`) hosts the sidebar of `/settings` and `/administration`. The route's `area` picks the menu in `src/app/settings/settings-menu.ts`: `mySettings()`, or `administrationGroups()`, which leaves out what the installation does not have (`assistUrl`, `incidentsUrl`, the sandbox).

## Who opens what

`Access` (`src/app/core/access.ts`) knows the user's permissions from `fbmcp-a` and is the only object that does. Its `ADMINISTRATION` list names the permission of each administration page. The route guard, the menu, the command bar and every link read this one list, so a page that is not in it opens for nobody. Admins hold all the permissions below; operators, viewers and customers hold none of them and land on `/home`. `fbmcp-c`, `fbmcp-a`, `fbmcp-assist` and `fbmcp-crud` check every call themselves. Every change here needs a sign-in of the last 15 minutes; otherwise the portal asks for password and second step again ([sign-up.md](./sign-up.md)).

## My Settings

| Route | Description |
|---|---|
| `/settings/account` | `AccountSettings` (`account.ts`): the user's name, a link to the account page of the sign-in server (password, second factor), a list of where the user is signed in with a Sign out button for each, and Sign out. `/settings` leads here. |
| `/settings/people` | `PeoplePage`: who owns houses with the user, who helps, and what each of them sees. Only for owners, where people can be invited ([team.md](./team.md)). |
| `/settings/support` | `SupportPage`: lets support look at houses for a short time. Only for owners, where people can be invited ([support.md](./support.md)). |
| `/settings/support-desk` | `SupportDesk`: for staff with `support.use`, in the same installations ([support.md](./support.md)). |
| `/settings/privacy` | `PrivacyPage`: a copy of the user's data, keeping periods, the texts, and deleting the account ([privacy.md](./privacy.md)). Without `accountsUrl` it shows the keeping periods only. |
| `/settings/appearance` | `AppearanceSettings`: Theme selector (`system`, `light`, `dark`) persisted in `localStorage`. |

## Runs

| Route | Permission | Description |
|---|---|---|
| `/runs`, `/runs/:workId` | `operations.read`; starting, cancelling and retrying ask for `operations.manage` | `RunsPage` & `RunDetail`: Live run queue and per-run SSE event log (see [runs-and-sandbox.md](./runs-and-sandbox.md)). |

## Administration

`/administration` asks for `administration.use` and leads to `/administration/workflows`.

| Section | Route | Permission | Description |
|---|---|---|---|
| **Data** | `/administration/workflows` | `workflows.manage` | `WorkflowsSettings`: Lists workflows, latest revisions, and status; links to `/administration/workflows/new` (`IngestionWizard`) and individual editors. |
| **Data** | `/administration/workflows/:workflowId` | `workflows.manage` | `WorkflowEditor`: Revision history, `ConfigEditor` (dual Form + CodeMirror 6 JSON editor backed by `workflow.schema.json` from `fbmcp-w` with `Ctrl/Cmd+S` save), `WorkflowSource`, `WorkflowThresholds`, and `RuleForm`/`RuleEditor` (`src/app/rules/`). |
| **Data** | `/administration/groups` | `workflows.manage` | `GroupsSettings`: Manages workflow groups (`WorkflowGroupsRepository`, `core/workflow-groups.ts`, `core/workflow-group-store.ts`, `core/shared-groups.ts`). |
| **Data** | `/administration/hygiene` | `hygiene.manage` | `HygieneSettings`: How long the data of each workflow is kept (`HygieneRepository`). |
| **Data** | `/administration/sandbox` | `workflows.manage` (when available) | `SandboxPage`: Ephemeral workflow testing against sample files (see [runs-and-sandbox.md](./runs-and-sandbox.md)). |
| **Detection** | `/administration/detection` | `detection.manage` | `DetectionSettingsPage`: Configures attention/spike thresholds and `liveSlackMinutes` for `DataClock` (`DetectionRepository`, `core/detection-settings.ts`). |
| **Detection** | `/administration/alerting` | `alerting.manage` | `AlertingSettings`: Configures server-side alert notification channels and routing rules (`AlertsRepository`). |
| **Detection** | `/administration/incidents` | `alerting.manage` (`incidentsUrl` set) | `IncidentsSettings`: Configures `fbmcp-crud-monitoring` external ITSM bridges (Jira, webhooks) and auto-incident rules. |
| **Reports** | `/administration/reports` | `reports.schedule` | `ReportSchedulesSettings`: Manages automatic periodic report schedules (`ReportSchedulesRepository`). |
| **Fleet** | `/administration/agents`, `/administration/agents/:agentId` | `agents.manage` | `AgentsSettings` & `AgentDetail`: Monitors connected `fbmcp-w` agents, capabilities, heartbeats, and fleet sparklines (`src/app/fleet/`, `AgentsRepository`). |
| **Fleet** | `/administration/licenses` | `licenses.manage` | `LicensesSettings`: Displays `daph` and `fbmcp-c` license status and uploads new `FBM1` tokens (see [licensing-and-integrity.md](./licensing-and-integrity.md)). |
| **Fleet** | `/administration/headless` | `users.manage` | `HeadlessSettings`: Displays Keycloak service accounts, headless/OEM REST/SSE/Prometheus snippets, and, where `mcpUrl` is set, per-vertical Streamable HTTP MCP endpoints (`/mcp/<vertical>`) with copyable client configs (`core/headless-snippets.ts`). |
| **AI** | `/administration/ai-model`, `/administration/ai-prompts` | `ai.manage` (`assistUrl` set) | `AiModelSettings` & `AiPromptsSettings`: Model provider config, diagnostics, per-vertical MCP status/tool inventory, and installation prompt notes (see [ai-assistant.md](./ai-assistant.md)). |
| | `/administration/guest-ai` | `ai.manage` (`crudUrl` set) | `GuestAiSettings`: AI for guests' reviews and messages, *Off* or *Local* each. |
| **Users** | `/administration/recoveries` | `users.manage` (`accountsUrl` set) | `RecoveriesSettings`: Users who lost their second step (see [sign-up.md](./sign-up.md)). |
| **Users** | `/administration/departures` | `users.manage` (`accountsUrl` set) | `DeparturesSettings`: Deleted accounts (see [privacy.md](./privacy.md)). |
| **Oversight** | `/administration/activity` | `audit.read` | `ActivitySettings`: Recent platform activity feed (`ActivityRepository`). |
| **Oversight** | `/administration/audit` | `audit.read` | `AuditSettings`: Signed audit log viewer (`AuditRepository`). |
| **Oversight** | `/administration/usage` | `usage.read` | `UsagePage` (`src/app/usage/`): Tracks active user time, sessions, daily UTC activity bars, page/action labels (page names and IDs only; no typed text is recorded by `core/usage.ts`), and `AiUsage` token consumption (`UsageRepository`). |
