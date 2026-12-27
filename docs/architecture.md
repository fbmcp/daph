# Internal Architecture

`daph` is an Angular 22 standalone application compiled with `@angular/build:application` and TypeScript 6 (`target: ES2022`). It uses `ChangeDetectionStrategy.OnPush`, Angular Signals, `resource()`, a lightweight BLoC pattern, and generated OpenAPI clients.

## 1. Application Bootstrap Sequence

Entry point: `src/main.ts`. Before rendering any Angular component, `daph` runs a five-stage startup sequence:

1. **Startup integrity check (`verifyStartupIntegrity`)**: When `DAPH_INTEGRITY_ENABLED` is `true` (production builds), `src/app/core/integrity.ts` executes cryptographic self-tests (RFC 8032 Ed25519 vector + `FBM1` golden license vectors), verifies SHA-512 commitments on the embedded XOR-masked key maps, fetches `/integrity.json`, verifies its Ed25519 signature (`FBMINT1.<payload>`), confirms `buildEpochUnix` matches `DAPH_BUILD_EPOCH`, and fetches and SHA-512-hashes `index.html` and every `.js` and `.css` asset listed in the manifest (up to 6 concurrent fetches). Failure halts startup with error codes `E_INT_01` through `E_INT_04`.
2. **Runtime configuration load (`loadConfig`)**: Fetches `config.json` with `cache: 'no-cache'` and normalizes URLs (stripping trailing slashes) via `parseConfig` in `src/app/core/config.ts`.
3. **Pre-render branding (`applyBrand`)**: Applies custom portal name, favicon, accent colors (with WCAG relative luminance contrast computation via `textOn`), and custom UI/monospace fonts from `config.brand` before Angular mounts. Font loading is bounded by a 1500 ms race timeout so slow external fonts never block startup.
4. **Angular bootstrap (`bootstrapApplication(App, appConfig(config))`)**: Registers providers, router, HTTP interceptors, OIDC auth, and `PORTAL_CONFIG`.
5. **Post-bootstrap runtime integrity check (`verifyRuntimeIntegrity`)**: Confirms key digests, crypto self-tests, and verifies that every protected route in `Router.config` (`home`, `houses`, `houses/:houseId`, `calendar`, `money`, `tasks`, `reviews`, `w/:workspace`, `dashboards`, `dashboards/:dashboardId`, `settings`) still includes the `licensed` route guard. On failure, `appRef.destroy()` tears down the application and renders `E_INT_05`.

Before `main.ts` even runs, an inline script in `src/index.html` reads `localStorage.getItem('daph.theme')` and sets `document.documentElement.dataset.theme` (`light` or `dark`) to prevent theme flashes on initial paint.

## 2. Runtime Configuration (`/config.json`)

A single compiled build serves all deployments. `PortalConfig` (`src/app/core/config.ts`) is injected via the `PORTAL_CONFIG` token:

| Field | Purpose | Empty behavior |
| --- | --- | --- |
| `apiUrl` | Base URL for `fbmcp-c` (without `/api/v1`) | Same origin as the portal |
| `assistUrl` | Base URL for `fbmcp-assist` | AI mode disabled; AI routes redirect to `/home` |
| `authApiUrl` | Base URL for `fbmcp-a` (`/v1/`) | Role-gated screens fail their auth API call |
| `crudUrl` | Base URL for `fbmcp-crud-real-estate` | Standard analytics portal; when non-empty, activates own-houses portal mode (`ownHousesPortal`) |
| `incidentsUrl` | Base URL for `fbmcp-crud-monitoring` | Incident management UI and `/settings/incidents` disabled |
| `separateUsers` | `true` when the users are strangers to each other (`Access:SeparateUsers` in `fbmcp-c`) | Users share dashboards and reports, and every user opens the settings pages |
| `auth.authority` | Keycloak realm URL (e.g., `.../realms/fbmcp`) | Required for OIDC login |
| `auth.clientId` | OIDC client ID (defaults to `fbmcp-portal`) | Defaults to `fbmcp-portal` |
| `brand` | Optional `BrandConfig` (`name`, `logo`, `logoDark`, `favicon`, `accent`, `accentDark`, `font`, `monoFont`) | Default `daph` look |

## 3. Routing, Guards, and Resolvers

Defined in `src/app/app.routes.ts` with `withComponentInputBinding()` and all route components lazy-loaded via `loadComponent`.

### Route Guards and Resolvers
- `signedIn` (`src/app/core/auth.ts`): Delegates to `autoLoginPartialRoutesGuard` from `angular-auth-oidc-client`, redirecting unauthenticated users to Keycloak and returning them to their requested URL after login.
- `licensed` (`src/app/license/license-guard.ts`): Runs `verifyRuntimeIntegrity(router, licensed)` and awaits `LicenseService.ensureDaph()`. Redirects to `/license` if the license is unusable.
- `adminOnly` (`src/app/core/auth.ts`): Checks `SessionRepository.roles()` for the Keycloak client role `admin`; redirects non-admins to `/home`.
- `ownHouses` (`CanMatchFn`): Matches own-houses routes (`/home`, `/houses`, `/houses/:houseId`, `/calendar`, `/money`, `/tasks`, `/reviews`, `/market`) only when `config.crudUrl !== ''`. When `crudUrl` is empty, `/home` falls through to `WorkspaceHub`.
- `assistant`: Protects `/settings/ai-model` and `/settings/ai-prompts`; requires `AssistService.configured`.
- `incidentsConfigured`: Protects `/settings/incidents`; requires `config.incidentsUrl !== ''`.
- `staffOnly`: Protects the alert and incident pages; with `separateUsers`, only operators and admins open them.
- `settingsPage`: Runs for every child of `/settings`; with `separateUsers`, a customer opens only `/settings/appearance`.
- `sandboxLeaveGuard` (`CanDeactivateFn`): Guards `/settings/sandbox` against accidental navigation with unsaved edits.
- `dataClockReady` (`ResolveFn<true>`): Awaits `DataClock.ready()` and `DetectionSettings.ready()` so analytics pages anchor time windows to the newest ingested data before rendering.

`BrandTitleStrategy` (`src/app/core/brand-title.ts`) replaces the trailing `daph` suffix in route titles with `brand.name` when configured. An environment initializer in `app.config.ts` scrolls to `[0, 0]` on path changes while preserving scroll position on query-parameter updates.

## 4. Authentication and Token Handling

`appConfig` configures `angular-auth-oidc-client` (`provideAuth` + `withAppInitializerAuthCheck()`):
- Flow: Authorization Code with PKCE (`responseType: 'code'`, `scope: 'openid profile'`, `silentRenew: true`, `useRefreshToken: true`).
- `secureRoutes`: Automatically attaches bearer tokens via `authInterceptor()` only to:
  - `(config.apiUrl || window.location.origin) + '/api/'`
  - `config.authApiUrl + '/v1/'` (when set)
  - `config.crudUrl + '/api/'` (when set)
  - `config.incidentsUrl + '/api/'` (when set)
- `AuthState` (`src/app/core/auth.ts`) exposes `signedIn` as a signal derived from `OidcSecurityService.isAuthenticated$`.
- `Me` (`src/app/core/me.ts`) loads the user's username and roles via `SessionRepository.me()` (`fbmcp-a`), exposing `isAdmin` and `canChangeWorkflows` (`admin` or `operator`).
- `LiveService` (`src/app/core/live.ts`) and `AssistService` (`src/app/ai/assist.ts`) fetch the current access token from `OidcSecurityService.getAccessToken()` for `fetch`-based SSE streams.

HTTP interceptors execute in order: `[licenseInterceptor, authInterceptor()]`. `licenseInterceptor` intercepts HTTP `402` responses from `fbmcp-c`, records the refusal in `LicenseService.noteRefusal()`, and navigates to `/license`.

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

`scripts/architecture-exceptions.json` currently contains zero exceptions across all four rules (`generated-client`, `generated-types`, `presentational-ui`, `view-through-bloc`).

## 6. OpenAPI Client Generation

Four OpenAPI specifications are checked into `api/` and compiled with `ng-openapi-gen` (`services: false`, `enumStyle: "alias"`):

| Config | Input Spec | Output Directory | Wrapper / Provider |
| --- | --- | --- | --- |
| `ng-openapi-gen.json` | `api/operator.openapi.json` | `src/app/api/generated` | `provideApiConfiguration(config.apiUrl)` |
| `ng-openapi-gen.auth.json` | `api/auth.openapi.json` | `src/app/auth-api/generated` | `AuthApi` (`src/app/auth-api/auth-api.ts`) |
| `ng-openapi-gen.crud.json` | `api/crud-real-estate.openapi.json` | `src/app/crud-api/generated` | `CrudApi` (`src/app/crud-api/crud-api.ts`) |
| `ng-openapi-gen.incidents.json` | `api/crud-monitoring.openapi.json` | `src/app/incidents-api/generated` | `IncidentsApi` (`src/app/incidents-api/incidents-api.ts`) |

## 7. Real-Time Updates and Data Clock

- **SSE (`src/app/core/live.ts`, `src/app/core/sse.ts`)**: `LiveService` maintains one app-wide SSE connection to `/api/v1/stream/work` with exponential backoff (up to 30 s) and `Last-Event-ID` resumption, stopping permanently on HTTP 401/402/403/404. Per-run event streams connect to `/api/v1/stream/runs/{runId}` until `run.result` arrives.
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
- Built in a multi-stage Dockerfile (`node:22-slim` -> `nginxinc/nginx-unprivileged:1.27-alpine` on uid 101, port `8080`).
- `csp-hashes.mjs` computes SHA-256 hashes of inline `<script>` tags in `dist/daph/browser/index.html` into `/etc/nginx/csp-script-hashes`.
- `entrypoint.sh` generates `/tmp/daph-config.json` from environment variables (`API_URL`, `ASSIST_URL`, `AUTH_URL`, `CRUD_URL`, `INCIDENTS_URL`, `KEYCLOAK_AUTHORITY`, `KEYCLOAK_CLIENT_ID`, `BRAND_*`) and writes `/tmp/daph-security-headers.conf` with a strict `Content-Security-Policy` (`frame-ancestors 'none'`, `connect-src` restricted to configured origins, `frame-src` restricted to Keycloak and optional `CHANNEX_URL`), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `X-Frame-Options: DENY`.
- `nginx.conf` serves `/config.json` from `/tmp/daph-config.json` (`no-store`), `/daph.lic` from `/licenses/daph.lic` (`no-store`), and falls back to `try_files $uri $uri/ /index.html` for Angular routing.
