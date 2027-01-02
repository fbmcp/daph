# System Architecture (`fbmcp-suite` Integration)

`daph` is the browser-facing portal in Layer 5 of `fbmcp-suite`. It contains no server-side application logic of its own: it is a static Angular bundle served by unprivileged `nginx`. In the browser it calls only the address it came from. `fbmcp-gateway` behind that address passes the calls on.

## 1. Position in the Suite Topology

```
Browser
  │
  ├── HTTPS (443) ──► Caddy (proxy)
  │                     ├── {$DAPH_URL}/gateway/* ──► fbmcp-gateway:5170
  │                     │                               ├── core      ──► fbmcp-c:5081
  │                     │                               ├── auth      ──► fbmcp-a:5120
  │                     │                               ├── assist    ──► fbmcp-assist:5100
  │                     │                               ├── houses    ──► fbmcp-crud-real-estate:5130
  │                     │                               ├── messages  ──► fbmcp-messages:5160
  │                     │                               └── incidents ──► fbmcp-crud-monitoring:5130
  │                     ├── {$DAPH_URL}           ──► daph:8443 (nginx)
  │                     └── {$KEYCLOAK_URL}       ──► Keycloak (the sign-in page)
  │
  └── Optional iframe ──► Channex (CHANNEX_URL, when linking real-estate booking platforms)
```

In `fbmcp-docker/docker-compose.yml`:
- `daph` runs on the `edge` network and publishes no port. nginx answers only the certificate of the proxy.
- Caddy (`proxy/`) ends the browser's TLS. It sends `/gateway/*` to the gateway and everything else to `daph`.
- `daph` never connects to the `app` or `data` networks.

## 2. Authentication and Identity (`fbmcp-gateway`, `Keycloak`, `fbmcp-a`)

1. **Sign-in**: `daph` asks the gateway to start a sign-in and opens the address it gets, which is Keycloak's page. The gateway takes the answer, keeps the tokens encrypted in its database, and sets the cookie `__Host-fbmcp-session`. `daph` sees no token.
1. **Every request** carries the cookie and a signature made with a key that only this browser has. A copied cookie alone opens nothing. The gateway asks `fbmcp-a` each time whether the user may still come in, and passes the request on with a token for that one service.
1. **User and permissions (`fbmcp-a`)**: `daph` reads the user's name and permissions through `/gateway/auth/v1/me`, and the users of the realm when sharing dashboards.
1. **Sessions**: `/settings/account` lists where the user is signed in and signs out any of these places.

## 3. Backend Service Integrations

| Config Key | Set by (`entrypoint.sh`) | Target Service | Purpose in `daph` |
| --- | --- | --- | --- |
| `apiUrl` | always `/gateway/core` | `fbmcp-c` (port `5081`) | Primary operator API (`/api/v1/*`): workflows, groups, runs, SSE work/run streams, analytics queries, records, rules, alerts, ML endpoints, dashboards, reports, schedules, detection/retention/alerting settings, agents, audit trail, usage, licenses, multipart file uploads, and workflow sandbox execution. |
| `authApiUrl` | always `/gateway/auth` | `fbmcp-a` (port `5120`) | Authenticated user profile and permissions (`/v1/me`) and user directory for dashboard sharing. |
| `assistUrl` | always `/gateway/assist` | `fbmcp-assist` (port `5100`) | Optional AI chat (`/v1/chat`), assistant metadata and per-vertical MCP capabilities (`/v1/info`), confirmed CRUD action execution (`/v1/actions/:id/{confirm,cancel}`), model configuration and diagnostics (`/v1/settings`), vertical prompt modules, and AI usage metrics. `fbmcp-assist` routes each vertical to its dedicated unified MCP server (`fbmcp-mcp-<vertical>`, composing analytics and `fbmcp-crud-<vertical>`). |
| `crudUrl` | `HOUSES=true` | `fbmcp-crud-real-estate` (port `5130`) | Optional own-houses CRUD API (`/api/*`): properties, stays, bookings, calendar, money/expenses, tasks, guests' reviews, and Channex booking platform synchronization. `HOUSES=true` switches `daph` into own-houses portal mode and allows `CHANNEX_URL` in `frame-src`. |
| `incidentsUrl` | `INCIDENTS=true` | `fbmcp-crud-monitoring` (port `5130`) | Optional incident management API (`/api/*`): unified native and bridged incidents (Jira, webhooks), timelines, and bridge configuration. |
| `messagesUrl` | `MESSAGES=true` | `fbmcp-messages` (port `5160`) | Optional conversations with guests (`/api/*`): list, messages, files, and the owner's answers. Used only together with `crudUrl`. |
| `accountsUrl` | `ACCOUNTS=true` | `fbmcp-accounts` (port `5180`) | Sign-up, and recoveries of a lost second step ([features/sign-up.md](./features/sign-up.md)), the copy of a user's data and the deletion of an account ([features/privacy.md](./features/privacy.md)). Invitations need its emails, so the pages for people who help with houses are there only with it ([features/team.md](./features/team.md)). |
| `separateUsers` | `SEPARATE_USERS` | — | `true` hides sharing and the pages about the installation from customers. `fbmcp-c` and `fbmcp-a` refuse the same calls themselves. |
| `publicApiUrl` | `PROGRAMS_URL` | `fbmcp-c`, through the proxy | Address for programs with a token of their own, shown in `Administration > Headless access`. |
| `signInUrl` | `SIGN_IN_URL` | Keycloak | Link to the page where users change their name or password. |
| `mcpUrl` | `MCP_URL` | Caddy `/mcp/<vertical>` | Address of `fbmcp-query` for tools outside the installation, shown in `Administration > Headless access`. Empty in the real-estate cloud, where the MCP servers have no such address; the page then leaves the section out. |

### Key Service

`daph` does not talk to the key service (OpenBao, `docker-compose.keys.yml` in `fbmcp-docker`), but what it shows depends on it:

- `fbmcp-crud-real-estate` and `fbmcp-messages` encrypt guests' and tenants' names, contacts, notes, messages and door codes, with a key for each owner. The database holds only the encrypted texts. The services open them before they answer `daph`.
- `fbmcp-assist`, `fbmcp-crud-real-estate` and `fbmcp-messages` each keep the settings of their own model from `/administration/ai-model`, with the provider's API key, in the key service.
- When a key is needed and the key service is away, these services answer `503`.

## 4. Licensing and Integrity (`fbmcp-l`)

- **License file (`/daph.lic`)**: Generated by `fbmcp-l` (`Fbmcp.LicenseTool`) as an Ed25519-signed `FBM1` token for product `daph` (`max_major >= 4`). In Docker, `./licenses` is mounted read-only into `daph` and served by nginx at `/daph.lic` with `Cache-Control: no-store`. If `/daph.lic` is absent, `daph` falls back to reading the token stored in `fbmcp-c`.
- **Server-side enforcement**: `fbmcp-c` enforces both its own license and `daph`'s license on `/api/v1/*`, returning HTTP `402` on refusal. `daph`'s `licenseInterceptor` catches `402` responses and routes the user to `/license`.
- **Integrity signing**: During Docker image build (`fbmcp-docker/daph/Dockerfile`), BuildKit mounts `integrity_signing_key` and `integrity_key_id` as build secrets so the Ed25519 private signing key never enters an image layer. `scripts/build.mjs` embeds the masked public keys and writes `integrity.json`, which `daph` verifies in the browser on every startup.

## 5. Brand Assets (`fbm-brand`)

Static and animated visual identity assets from `fbm-brand` are mounted into the `daph` container via `fbmcp-docker/brand` (served under `/usr/share/nginx/html/brand/`). `entrypoint.sh` maps `BRAND_NAME`, `BRAND_LOGO`, `BRAND_LOGO_DARK`, `BRAND_FAVICON`, `BRAND_ACCENT`, `BRAND_ACCENT_DARK`, `BRAND_FONT_FAMILY`, `BRAND_FONT_CSS`, and `BRAND_FONT_FILE` into `/tmp/daph-config.json`. `brand/**` is explicitly excluded from `integrity.json` so operators can swap logos, favicons, and font files without rebuilding or re-signing the Angular bundle.

## 6. Headless Mode Exclusion

In `fbmcp-docker/docker-compose.headless.yml`, `fbmcp-c` runs with `Monitoring__Headless=true` (configured with `HEADLESS_PORTAL_URL` and `HEADLESS_ALERT_LINK_TEMPLATE`) and `daph` is moved behind `--profile headed`. In headless deployments, `daph` does not start and no `daph.lic` is required. When `daph` is running in a headed deployment, admins can still view `/administration/headless` to inspect headless API endpoints and copy curl/webhook snippets.
