# Internal Architecture

`daph` is an Angular 22 standalone application compiled with `@angular/build:application` and TypeScript 6 (`target: ES2022`). It uses `ChangeDetectionStrategy.OnPush`, Angular Signals, `resource()`, a lightweight BLoC pattern, and generated OpenAPI clients.

## 1. Application Bootstrap Sequence

Entry point: `src/main.ts`. Before rendering any Angular component, `daph` runs a five-stage startup sequence:

1. **Startup integrity check (`verifyStartupIntegrity`)**: When `DAPH_INTEGRITY_ENABLED` is `true` (production builds), `src/app/core/integrity.ts` executes cryptographic self-tests (RFC 8032 Ed25519 vector + `FBM1` golden license vectors), verifies SHA-512 commitments on the embedded XOR-masked key maps, fetches `/integrity.json`, verifies its Ed25519 signature (`FBMINT1.<payload>`), confirms `buildEpochUnix` matches `DAPH_BUILD_EPOCH`, and fetches and SHA-512-hashes `index.html` and every `.js` and `.css` asset listed in the manifest (up to 6 concurrent fetches). Failure halts startup with error codes `E_INT_01` through `E_INT_04`.
2. **Runtime configuration load (`loadConfig`)**: Fetches `config.json` with `cache: 'no-cache'` and checks it via `parseConfig` in `src/app/core/config.ts`.
3. **Pre-render branding (`applyBrand`)**: Applies custom portal name, favicon, accent colors (with WCAG relative luminance contrast computation via `textOn`), and custom UI/monospace fonts from `config.brand` before Angular mounts. Font loading is bounded by a 1500 ms race timeout so slow external fonts never block startup.
4. **Angular bootstrap (`bootstrapApplication(App, appConfig(config))`)**: Registers providers, router, HTTP interceptors, and `PORTAL_CONFIG`, and asks the gateway once whether there is a session (`Session.begin`).
5. **Post-bootstrap runtime integrity check (`verifyRuntimeIntegrity`)**: Confirms key digests, crypto self-tests, and verifies that every protected route in `Router.config` (`home`, `houses`, `houses/:houseId`, `calendar`, `financials`, `tasks`, `reviews`, `messages`, `assigned`, `market`, `reports`, `w/:workspace`, `dashboards`, `dashboards/:dashboardId`, `runs`, `runs/:workId`, `settings`, `administration`) still includes the `licensed` route guard. On failure, `appRef.destroy()` tears down the application and renders `E_INT_05`.

Before `main.ts` even runs, an inline script in `src/index.html` reads `localStorage.getItem('daph.theme')` and sets `document.documentElement.dataset.theme` (`light` or `dark`) to prevent theme flashes on initial paint.

## 2. Runtime Configuration (`/config.json`)

A single compiled build serves all deployments. `PortalConfig` (`src/app/core/config.ts`) is injected via the `PORTAL_CONFIG` token:

| Field | Purpose | Empty behavior |
| --- | --- | --- |
| `apiUrl` | `fbmcp-c`, without `/api/v1` | `/gateway/core` |
| `authApiUrl` | `fbmcp-a` | `/gateway/auth` |
| `assistUrl` | `fbmcp-assist` | AI mode disabled; AI routes redirect to `/home` |
| `crudUrl` | `fbmcp-crud-real-estate` | Standard analytics portal; when non-empty, activates own-houses portal mode (`ownHousesPortal`) |
| `incidentsUrl` | `fbmcp-crud-monitoring` | Incident management UI and `/administration/incidents` disabled |
| `messagesUrl` | `fbmcp-messages` | No guests' messages: `/messages`, its menu entry and the links to it are absent. It has an effect only together with `crudUrl` (`guestMessages`) |
| `accountsUrl` | `fbmcp-accounts` | No page for lost second steps, and none for people who help with houses (`shared`) |
| `publicApiUrl` | Public address of `fbmcp-c` for programs with a token of their own, shown in ready-to-copy commands | No command is shown |
| `mcpUrl` | Public address of the MCP servers, shown in the same place | The section is left out |
| `signInUrl` | The realm at the sign-in server, whose own page changes a name or a password | No link to it |
| `separateUsers` | `true` when the users are strangers to each other (`Access:SeparateUsers` in `fbmcp-c`) | Users share dashboards and reports, and every user opens the settings pages |
| `brand` | Optional `BrandConfig` (`name`, `logo`, `logoDark`, `favicon`, `accent`, `accentDark`, `font`, `monoFont`) | Default `daph` look |

The seven addresses of services are paths at the gateway, such as `/gateway/houses`. Any other address stops the start, because it would get neither the session nor a signature.

## 3. Routing, Guards, and Resolvers

Defined in `src/app/app.routes.ts` with `withComponentInputBinding()` and all route components lazy-loaded via `loadComponent`.

### Route Guards and Resolvers
- `signedIn` (`src/app/core/auth.ts`): Starts a sign-in when there is no session. The page asked for opens afterwards. When the gateway does not answer, it opens `/signed-out`, which says so.
- `licensed` (`src/app/license/license-guard.ts`): Runs `verifyRuntimeIntegrity(router, licensed)` and awaits `LicenseService.ensureDaph()`. Redirects to `/license` if the license is unusable.
- `needs(permission)` (`src/app/core/access.ts`): Opens the page only for users with the named permission, as `fbmcp-a` answered it; everyone else goes to `/home`. It protects `/runs` and the alert and incident pages with `operations.read`, `/administration` with `administration.use`, `/settings/people` with `records.share`, and the pages about own houses, the market, boards and reports with `data.read`.
- `ownHome` (`src/app/core/access.ts`): On `/home`, leads to `/invitation` while an invitation waits, and to `/assigned` for somebody who only helps with the houses of others.
- `ownHouses` (`CanMatchFn`): Matches own-houses routes (`/home`, `/houses`, `/houses/:houseId`, `/calendar`, `/financials`, `/tasks`, `/reviews`, `/market`) only when `config.crudUrl !== ''`. When `crudUrl` is empty, `/home` falls through to `WorkspaceHub`.
- `assistant`: Protects `/administration/ai-prompts`; requires `AssistService.configured`.
- `anyAi`: Matches `/administration/ai-model` where `AssistService.configured` is true or `crudUrl` is set.
- `shared` (`CanMatchFn`): Matches `/assigned`, `/settings/people` and `/invitation` only when both `config.crudUrl` and `config.accountsUrl` are set.
- `messages` (`CanMatchFn`): Matches `/messages` only when both `config.crudUrl` and `config.messagesUrl` are set.
- `incidentsConfigured`: Protects `/administration/incidents`; requires `config.incidentsUrl !== ''`.
- `administrationPage` (`CanActivateChildFn`, `src/app/core/access.ts`): Runs for every child of `/administration` and asks for that page's own permission from the `ADMINISTRATION` list. A page that is not in the list opens for nobody.
- `sandboxLeaveGuard` (`CanDeactivateFn`): Guards `/administration/sandbox` against accidental navigation with unsaved edits.
- `dataClockReady` (`ResolveFn<true>`): Awaits `DataClock.ready()` and `DetectionSettings.ready()` so analytics pages anchor time windows to the newest ingested data before rendering.

`BrandTitleStrategy` (`src/app/core/brand-title.ts`) replaces the trailing `daph` suffix in route titles with `brand.name` when configured. An environment initializer in `app.config.ts` scrolls to `[0, 0]` on path changes while preserving scroll position on query-parameter updates.

## 4. Authentication and Token Handling

The browser gets no tokens. `fbmcp-gateway` signs the user in at Keycloak, keeps the tokens, and gives the browser a cookie that no script can read.

- **Key**: `Session.signIn` (`src/app/core/session.ts`) makes a new ECDSA P-256 key and sends its public half with the start of the sign-in. The private half cannot be exported. `KeyStore` (`src/app/core/key-store.ts`) keeps it in IndexedDB, so all tabs use the same key.
- **Signature**: `sessionInterceptor` signs every request below `/gateway/`, and nothing else. The signature (`src/app/core/request-signing.ts`) covers the method, the address, the hash of the body, the time and a random number, so a request can be sent once and not be changed. A form with files is built as one `Blob` first (`multipart`), because its bytes must be known.
- **Refusals**: `Session.recover` reads `X-Fbmcp-Refused`. `clock`: the difference to the gateway's clock is kept and the request is sent again. `signature`: another tab may have signed in with a new key, so the stored key is read again. `signed-out`: the page `/signed-out` opens (`src/app/core/signed-out-page.ts`). `firewall`: the proxy took the text for an attack, and `RefusedText` (`src/app/core/refused-text.ts`) asks for other words. `busy` and `too-many`: the user sees the gateway's sentence to try again in a moment (`src/app/data/problem.ts`).
- **Second step again**: `403` with `confirm` means that an admin's change needs a sign-in of the last 15 minutes. The request waits until the user has signed in again in a small window ([features/sign-up.md](./features/sign-up.md)).
- **Without a session**: `/sign-up`, `/stop-recovery`, `/stop-deletion` and `/cookies` open for everybody where `accountsUrl` is set.
- **Sign-out**: `Session.signOut` ends the session at the gateway, deletes the key and loads the portal anew. When the gateway does not confirm it, the user is told that they are still signed in.
- **Another user**: `keepOnlyFor` (`src/app/core/browser-data.ts`) deletes what the browser kept for the previous user, except the theme.
- `AuthState` (`src/app/core/auth.ts`) exposes `signedIn` as a signal.
- `Access` (`src/app/core/access.ts`) loads the user's name and permissions via `SessionRepository.me()` (`fbmcp-a`). `may(permission)` answers for buttons, `opens(path)` for links and menus, and `allows(permission)` for guards. It knows nothing until the answer arrives, so nothing shows by mistake. The services check every call themselves; the portal only hides what they would refuse.
- `LiveService` (`src/app/core/live.ts`) and `AssistService` (`src/app/ai/assist.ts`) read streams with `Session.fetch`, which signs in the same way.

HTTP interceptors execute in order: `[licenseInterceptor, sessionInterceptor]`. `licenseInterceptor` intercepts HTTP `402` responses from `fbmcp-c`, records the refusal in `LicenseService.noteRefusal()`, and navigates to `/license`.

## 5. Layering, State Management, and Architecture Enforcement

`daph` enforces a strict four-layer architecture verified on every `npm test` run by `scripts/check-architecture.mjs`:

```
View (@Component) <-> BLoC (*.bloc.ts) <-> Repository (src/app/data/*.repository.ts) <-> Generated API Client
```

- **Views (`@Component`)**: Read signals from their component-scoped BLoC (`providers: [SomeBloc]`) and emit typed events via `bloc.add(event)`. Views never import repositories directly (`view-through-bloc` rule).
- **BLoCs (`src/app/core/bloc/bloc.ts`)**: Subclass `Bloc<E, S>`, holding a `WritableSignal<Readonly<S>>` exposed as a readonly `state` signal. `add(event)` runs pure `reduce(before, event)` inside `untracked()`, updates the signal if state changed, and calls `handle(event, after)` for side effects. Async data loads use Angular `resource()`.
- **Repositories (`src/app/data/`)**: Encapsulate all calls to generated OpenAPI functions and map generated DTOs to domain types in `src/app/data/models/`.
- **Long lists (`src/app/data/pages.ts`, `src/app/ui/more-rows.ts`)**: `firstRows` reads the first rows of a list in pages of up to 500, six pages at a time, and returns how many there are. `app-more-rows` stands under a list that is shown in part, says how much of it is there ("30 of 412"), and has a button for more. Analytical queries accept a `pageSize` over 500 and then read several pages. Charts over time read their newest part first or all their points.
- **Request Cache (`src/app/data/request-cache.ts`)**: Single LRU promise cache (`MAX_CACHED = 64`) shared across repositories, with a reactive `version` signal bumped on `invalidate()` so active `resource()` loaders refresh when new data arrives.
- **Presentational UI (`src/app/ui/`, `src/app/charts/`)**: Input-driven components and `uplot`/Canvas/SVG visualizations with no repository or BLoC imports (`presentational-ui` rule).

`scripts/architecture-exceptions.json` currently contains zero exceptions across all five rules (`generated-client`, `generated-types`, `presentational-ui`, `view-through-bloc`, `one-access-object`).

## 6. OpenAPI Client Generation

Five OpenAPI specifications are checked into `api/` and compiled with `ng-openapi-gen` (`services: false`, `enumStyle: "alias"`):

| Config | Input Spec | Output Directory | Wrapper / Provider |
| --- | --- | --- | --- |
| `ng-openapi-gen.json` | `api/operator.openapi.json` | `src/app/api/generated` | `provideApiConfiguration(config.apiUrl)` |
| `ng-openapi-gen.auth.json` | `api/auth.openapi.json` | `src/app/auth-api/generated` | `AuthApi` (`src/app/auth-api/auth-api.ts`) |
| `ng-openapi-gen.crud.json` | `api/crud-real-estate.openapi.json` | `src/app/crud-api/generated` | `CrudApi` (`src/app/crud-api/crud-api.ts`) |
| `ng-openapi-gen.incidents.json` | `api/crud-monitoring.openapi.json` | `src/app/incidents-api/generated` | `IncidentsApi` (`src/app/incidents-api/incidents-api.ts`) |
| `ng-openapi-gen.messages.json` | `api/messages.openapi.json` | `src/app/messages-api/generated` | `MessagesApi` (`src/app/messages-api/messages-api.ts`) |

## 7. Real-Time Updates and Data Clock

- **SSE (`src/app/core/live.ts`, `src/app/core/sse.ts`)**: `LiveService` keeps one SSE connection to `/api/v1/stream/work` while a runs page is open and the tab is visible, with exponential backoff (up to 30 s) and `Last-Event-ID` resumption, stopping permanently on HTTP 401/402/403/404. Per-run event streams connect to `/api/v1/stream/runs/{runId}` until `run.result` arrives.
- **Data Clock (`src/app/core/data-clock.ts`)**: Queries daily summary totals to determine the newest ingested timestamp. If the newest event is within `liveSlackMinutes` (default 60 min) of wall-clock time, relative windows count back from real time; otherwise, windows anchor to `Math.floor(newest) + 1` so historical archives open on populated dates.

## 8. Browser-Side Licensing and Build-Time Signing

- **License verification (`src/app/license/`)**: Pure TypeScript Ed25519 + SHA-512 implementation (`ed25519.ts`) validates `FBM1.<payload>.<signature>` tokens (`verifier.ts`) for product `daph` and `DAPH_MAJOR = 4`. `LicenseService` checks `/daph.lic` first and falls back to `fbmcp-c`'s stored copy, selecting the usable license with the longest remaining validity.
- **Build-time signing (`scripts/build.mjs`, `scripts/harden.mjs`, `scripts/crypto-utils.mjs`)**:
  1. Reads production license public keys from `src/app/license/pubkeys.generated.ts` and the Ed25519 manifest signing key from `INTEGRITY_SIGNING_KEY` (`INTEGRITY_KEY_ID`, default `int-2026-01`).
  2. Encodes both key maps into XOR-masked blobs with SHA-512 digests and injects them via `ng build --define` (`DAPH_INTEGRITY_ENABLED`, `DAPH_BUILD_EPOCH`, `DAPH_LICENSE_KEYS_*`, `DAPH_INTEGRITY_KEYS_*`).
  3. Runs tiered `javascript-obfuscator` passes across `dist/daph/browser/*.js` (`main`, `strong-small` for chunks < 40 KB touching license/integrity symbols, `light` for chunks < 180 KB, `skip` for larger chunks).
  4. Injects `integrity="sha384-..."` SRI attributes on local `<script>` and `<link rel="stylesheet">` tags in `index.html`.
  5. Writes Ed25519-signed `dist/daph/browser/integrity.json` with SHA-512 hashes and byte sizes of every dist file except `config.json`, `daph.lic`, `integrity.json`, and `brand/**`.

## 9. Container Serving (nginx)

In `fbmcp-docker/daph/`:
- Built in a multi-stage Dockerfile (`node:22-slim` -> `nginxinc/nginx-unprivileged:1.27-alpine` on uid 101).
- `csp-hashes.mjs` computes SHA-256 hashes of inline `<script>` tags in `dist/daph/browser/index.html` into `/etc/nginx/csp-script-hashes`.
- `entrypoint.sh` generates `/tmp/daph-config.json` from `HOUSES`, `INCIDENTS`, `MESSAGES`, `ACCOUNTS`, `PROGRAMS_URL`, `MCP_URL`, `SIGN_IN_URL`, `SEPARATE_USERS` and `BRAND_*`, and writes `/tmp/daph-security-headers.conf` with a strict `Content-Security-Policy` (`connect-src 'self'`, `frame-ancestors 'none'`, `frame-src` only for the optional `CHANNEX_URL`), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `X-Frame-Options: DENY`.
- nginx listens on `8443` with TLS 1.3 and answers only the certificate of the proxy. Port `8080` is for the healthcheck inside the container.
- `nginx.conf` serves `/config.json` from `/tmp/daph-config.json` (`no-store`), `/daph.lic` from `/licenses/daph.lic` (`no-store`), and falls back to `try_files $uri $uri/ /index.html` for Angular routing.
