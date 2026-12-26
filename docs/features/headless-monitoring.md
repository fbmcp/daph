# Headless monitoring (cross-repo specification)

Headless monitoring runs in parallel with `daph`. Nothing is removed from `daph`: every existing Monitoring view (Analytics, Alerts, Traces, Topology, Incidents, Reports, AI mode, Settings) stays intact while the server stack exposes the full monitoring surface for non-browser consumers.

## 1. Goals and design principles

1. **Zero removals from `daph`.** Headless support is additive on the server side so `daph` becomes an optional, parallel consumer of the same monitoring control plane.
2. **Single identity plane.** All authentication and role resolution stay in **Keycloak + `fbmcp-a`**. No separate custom API-key auth store is introduced in `fbmcp-c`.
3. **One core, every persona.** The same `fbmcp-c`, `fbmcp-crud`, `fbmcp-a`, and `fbmcp-ai` APIs serve:
   - **Headed (`daph`):** existing operator and executive portal.
   - **AI-agent-first:** MCP (`/mcp/monitoring`, `fbmcp-admin`), event-driven AI triage, and ChatOps.
   - **OEM / embedded UI:** customer-built front ends consuming `fbmcp-c`, `fbmcp-crud`, and `fbmcp-assist` directly via OpenAPI, SSE, and typed SDKs.
   - **Existing observability / ITSM stacks:** push notifications, Jira/ServiceNow/PagerDuty bridges, signed webhooks, and OTLP/Prometheus interop.
4. **Safe parallel coexistence.** Headed and headless clients operate concurrently on the same workspaces using the existing revision checks, ETags, and audit trail.

```mermaid
flowchart LR
  subgraph Auth["Single Identity Plane"]
    kc["Keycloak<br/>PKCE (daph / OEM UI)<br/>Client Credentials (M2M / MCP / CI)"]
    a["fbmcp-a<br/>Token validation & role resolution"]
    kc <--> a
  end

  subgraph Core["Shared Headless Monitoring Core"]
    w["fbmcp-w agents"] --> c["fbmcp-c<br/>Operator API, Alerting, Traces,<br/>Topology, ML, Reports, SSE"]
    c <--> cr["fbmcp-crud<br/>Monitoring Incidents & ITSM Bridges"]
    ai["fbmcp-ai<br/>/mcp/monitoring, fbmcp-admin,<br/>fbmcp-assist, Triage Worker"] <--> c
    ai <--> cr
  end

  subgraph Consumers["Parallel Consumers"]
    d["daph Portal UI"]
    oem["OEM / Embedded UI<br/>(OpenAPI + SSE + SDK)"]
    mcp["AI Agents<br/>(MCP + Automated Triage)"]
    ops["Push / ChatOps / ITSM<br/>(Slack, PagerDuty, Jira, Webhooks)"]
    cli["fbmcp-cli / GitOps"]
  end

  c <--> d
  cr <--> d
  ai <--> d

  c <--> oem
  cr <--> oem
  ai <--> oem

  ai <--> mcp
  c --> ops
  cr <--> ops
  c <--> cli
```

## 2. Per-repository specification

### 2.1 `fbmcp-l` (Licensing)

**Current constraint:** `fbmcp-c` returns `402` on every operator API call whenever `daph`'s FBM1 license is missing or invalid ([licensing.md](licensing.md)).

**Changes:**
- Keep offline Ed25519 FBM1 verification unchanged (nothing calls home).
- Support an optional `entitlements` (or `features`) claim in `fbmcp-c`'s FBM1 payload (e.g. `monitoring.headless`, `portal.daph`, `oem.embed`), or a dedicated `fbmcp-c` license tier that permits headless API access without a `daph` license.
- `daph.lic` remains required only for running `daph` (checked in the browser and on `daph`-served assets / `GET /api/v1/licenses/daph/token`).

### 2.2 `fbmcp-a` and Keycloak (Identity and M2M auth)

**Current state:** Browser users sign in via Keycloak Authorization Code + PKCE (`fbmcp-portal`); `fbmcp-a` validates JWTs and resolves `viewer`, `operator`, and `admin` roles ([sign-in.md](sign-in.md)).

**Changes (all within Keycloak + `fbmcp-a`):**
1. **Service accounts (Client Credentials) for headless automation and AI agents:**
   - Standard Keycloak confidential client template (e.g. `fbmcp-headless-*`) with `serviceAccountsEnabled: true` and `standardFlowEnabled: false`.
   - Assign `viewer`, `operator`, or `admin` roles to the service account user just like human users.
   - Include the `fbmcp-crud` audience mapper when incident API access is needed.
   - Ensure `fbmcp-a` resolves service-account tokens identically to user tokens (returning `sub`, `client_id` as actor/display name in audit logs, and roles).
2. **Custom public PKCE clients for OEM / embedded UIs:**
   - Document and template a Keycloak public PKCE client (`fbmcp-oem-ui`) with configurable `redirectUris` and `webOrigins` so an OEM front end obtains standard user JWTs without modifying `fbmcp-a` or `fbmcp-c`.
3. **Optional workspace scoping claim:**
   - Support an optional JWT claim (`fbmcp_workspaces: ["payments", "terminals"]`) resolved by `fbmcp-a` and enforced by `fbmcp-c` and `fbmcp-crud` so a service account or OEM tenant can be restricted to specific monitoring workspaces.
4. **Read-only service client listing in `fbmcp-a`:**
   - Expose `GET /api/v1/clients/service-accounts` (admin-only) so `daph` and `fbmcp-cli` can display active headless clients and their assigned roles without exposing client secrets.

### 2.3 `fbmcp-c` (Core headless monitoring engine)

1. **Decouple the licensing gate:**
   - Operator API endpoints (`/api/v1/*`) require a valid `fbmcp-c` license only.
   - `daph`'s license is checked only when `fbmcp-c` serves `daph` static assets (`Portal:Path`) or via `GET /api/v1/licenses/daph/token`.
   - `GET /api/v1/licenses` reports `daph` as `not-configured` (without blocking API calls) in headless deployments.
2. **Server-side verdict and fleet health endpoint:**
   - Add `GET /api/v1/monitoring/{workspace}/status` (and `GET /api/v1/monitoring/status`) evaluating the same baseline/threshold rules (`eventsRatio`, `eventsMinExtra`, `terminalRatio`, `terminalMinExtra`, `failRatio`, `failMin`, `slowRatio`, `slowMin`, quiet-entity thresholds) currently applied in `daph`.
   - Return `verdict` (`tone`, `headline`, `summary`), `kpis`, ordered `attention` signals, and per-entity health states (`critical | elevated | quiet | healthy`, `last24h`, `usualDay`, 14-day sparkline).
3. **Headless automatic reports (render and push):**
   - Add `GET /api/v1/report-documents/{reportId}/export?format=json|md|html|pdf` so automatic reports do not require a browser ([reports.md](reports.md)).
   - Extend `PUT /api/v1/report-schedules` with optional `deliverToChannelIds` and `format` (`md | html | pdf`) to push scheduled reports over Email, Slack, Teams, or Webhook.
4. **Optional `Portal:PublicUrl` and link templates:**
   - Make `Portal:PublicUrl` optional. Add optional `Links:AlertTemplate`, `Links:TraceTemplate`, `Links:WorkspaceTemplate` for OEM UIs. When neither is set, outbound notifications omit portal URLs cleanly and include structured API/incident references.
5. **Unified outbound event bus and two-way ChatOps callbacks:**
   - Extend `/api/v1/notifications/routes` to support lifecycle events: `alert.firing`, `alert.acknowledged`, `alert.resolved`, `run.failed`, `agent.offline`, `agent.online`, `report.produced`, `anomaly.detected`.
   - Sign outbound webhooks with `X-Fbmcp-Signature` (HMAC-SHA256) and include `X-Fbmcp-Event` and a delivery ID.
   - Add provider-verified callback endpoints (`POST /api/v1/notifications/callbacks/slack`, `/teams`, `/pagerduty`) for Ack, Resolve, Silence, and RCA directly from ChatOps.
6. **Resource ownership metadata for parallel GitOps:**
   - Add optional `managedBy` (`ui | gitops | api`) and `managedRef` to workflows, rules, notification routes, and topology edges so `daph` and CI/CD do not silently overwrite each other.
7. **Standard observability interop and OEM CORS:**
   - Outbound Prometheus `GET /metrics` (protected by service-account bearer token or internal network).
   - Inbound OTLP/HTTP `POST /v1/traces` mapped into `/api/v1/traces/spans`.
   - Configurable `Cors:AllowedOrigins` on `fbmcp-c` for OEM front ends.

### 2.4 `fbmcp-crud` (Headless incident management and ITSM bridges)

- Support headless **Bridged** mode end-to-end: `fbmcp-c` alert routes with `autoCreateIncident` / `autoResolveIncident` authenticate to `fbmcp-crud` via Keycloak service account and sync directly with Jira, ServiceNow, PagerDuty, and signed Webhooks without `daph` ([incidents.md](incidents.md)).
- Mirror optional `Portal:PublicUrl` and OEM `Links:IncidentTemplate` in synced tickets.
- Accept Keycloak `client_credentials` tokens with the `fbmcp-crud` audience and optional `fbmcp_workspaces` claim.

### 2.5 `fbmcp-ai` (AI-agent-first headless monitoring)

- Expand `fbmcp-query` (`/mcp/monitoring`) and `fbmcp-admin` to cover the full monitoring lifecycle: workspace status/verdict, alerts (list/get/ack/resolve/silence), traces, topology/RCA, change events, log patterns, incidents, and report Markdown export.
- Add an optional event-driven **Automated Triage Worker** subscribed to `/api/v1/stream/alerts` (or `alert.firing` webhooks) that runs RCA, log-pattern clustering, change-event correlation, and precursor mining, then posts a grounded triage brief back to the alert / bridged incident.
- Document `fbmcp-assist` CORS and streaming HTTP contract for OEM front ends embedding AI chat.

### 2.6 `daph` (Additive parallel-mode enhancements)

Nothing is removed from `daph`. Additive enhancements for parallel mode:
- **Settings › Headless & Service Clients:** admin view listing active Keycloak service accounts and roles (from `fbmcp-a`), plus MCP endpoint details.
- **GitOps guard:** badge and confirmation guard on workflows, rules, and alert routes marked `managedBy: "gitops"`.
- **Copy as API / curl / MCP:** quick action in Look closer, Power Query, and Alerts to graduate visual queries into headless automation.
- **Webhook delivery health:** surface delivery latency/error stats and ChatOps callback status in Settings › Alerting & notifications.
- **Optional server verdict alignment:** consume `GET /api/v1/monitoring/{workspace}/status` when available, keeping the client-side calculation as fallback.

### 2.7 `fbmcp-docker` (Deployment profiles)

Use Docker Compose `profiles` so one installation serves all three modes:

| Profile | Services started | Notes |
| --- | --- | --- |
| `headed` (default) | `fbmcp-c`, `fbmcp-w`, `fbmcp-a`, `keycloak`, `postgres`, `daph`, optional `fbmcp-crud`, `fbmcp-ai` | Current behavior, unchanged |
| `headless` | `fbmcp-c`, `fbmcp-w`, `fbmcp-a`, `keycloak`, `postgres`, optional `fbmcp-crud`, `fbmcp-query`/`fbmcp-admin`, `fbmcp-triage` | Omits `daph` and `daph.lic`; Caddy exposes `/api/v1/*`, `/mcp/*`, `/metrics`, and callbacks |
| `parallel` | All `headed` services + `fbmcp-query`/`fbmcp-admin` + `fbmcp-triage` + OEM CORS and service-account realm templates | Headed and headless run concurrently |

### 2.8 SDKs and `fbmcp-cli`

- Generate typed SDKs (TypeScript, Python, Go) from `api/operator.openapi.json` and `api/crud-monitoring.openapi.json`, including Keycloak Client Credentials token refresh and typed SSE helpers.
- Ship a thin `fbmcp-cli` (`diff`, `apply`, `export`) over the existing revision/ETag APIs for GitOps management.

## 3. Phased implementation roadmap

1. **Phase 1 — Headless foundation (MVP):** `fbmcp-l` + `fbmcp-c` license decoupling & optional `Portal:PublicUrl`; `fbmcp-a` + Keycloak Client Credentials service accounts & workspace scope claim; `fbmcp-docker` `headless` and `parallel` Compose profiles.
2. **Phase 2 — Server parity & full MCP surface:** `fbmcp-c` server-side verdict endpoint, server-side report export + scheduled delivery, `managedBy` metadata; `fbmcp-ai` full monitoring MCP toolset.
3. **Phase 3 — Parallel UX, OEM enablement & ecosystem:** `daph` additive coexistence UI; `fbmcp-c` ChatOps callbacks, OTLP/HTTP ingest, Prometheus `/metrics`, OEM CORS; SDKs, `fbmcp-cli`, and Automated Triage Worker.
