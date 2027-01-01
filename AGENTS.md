# Agent Instructions (`daph`)

Mandatory rules for agents modifying or documenting `/Users/ioannis/Documents/GitHub/daph`.

## Source of Truth and Style Rules

1. **Code is the sole source of truth.** Verify every route, component, service, script, environment variable, and build flag against the actual files in `src/`, `scripts/`, `public/`, `angular.json`, `package.json`, and `ng-openapi-gen*.json`. Do not infer behavior from comments alone or from external assumptions.
2. **Document only implemented behavior.** Never add unimplemented features, roadmaps, or placeholders. Do not write words or phrases such as `TODO`, `TBD`, `FIXME`, `planned`, `future`, `coming soon`, or `left for later`.
3. **Write direct, technical prose.** Keep sentences clear, grounded, and concrete. Do not use rhetorical padding or marketing phrasing (never use `"not only ... but also ..."`, `"seamlessly"`, `"leverages"`, `"empowers"`, or similar).
4. **Maintain the documentation map.** Whenever you add, rename, or delete a documentation file under `docs/` or at the repository root, update [index.md](./index.md) in the same change. Keep `README.md` flat and starter-friendly; place detailed explanations in `docs/architecture.md`, `docs/system-architecture.md`, and `docs/features/<feature>.md`.
5. **No documents in code comments.** Never name, link to, or cite a documentation file (`*.md`) in a code comment, docstring, or configuration-file comment. Write the reason in the comment itself. When you edit a comment that names one, remove the reference. Files the program reads or packages at run time are not documentation files.

## Repository Layout

- `public/` — Static assets copied to build output (`config.json`, `favicon.svg`).
- `api/` — Checked-in OpenAPI specifications (`operator.openapi.json`, `auth.openapi.json`, `crud-real-estate.openapi.json`, `crud-monitoring.openapi.json`, `messages.openapi.json`).
- `ng-openapi-gen*.json` — Code generation configs for the five API clients.
- `scripts/` — Build, hardening, verification, and architecture-check scripts:
  - `build.mjs` — Production Angular build with compile-time defines followed by `hardenDist`.
  - `harden.mjs` — Tiered JS obfuscation, SHA-384 SRI injection into `index.html`, and Ed25519-signed `integrity.json` generation.
  - `verify-dist.mjs` — Dist verification (SRI, signature, SHA-512 hashes, ESM syntax, forbidden literals, negative tamper tests).
  - `crypto-utils.mjs` — Key parsing, XOR-masked key map encoding, SHA-512/SHA-384 hashing, and Ed25519 signing/verification.
  - `check-architecture.mjs` & `architecture-exceptions.json` — Static layer boundary checker enforced during `npm test`.
  - `sync-api.mjs` — Updates `api/` and the generated clients; runs before `npm start` and `npm test`. With `--check` or `CI` set it changes nothing and fails when something is out of date.
- `src/main.ts` — Startup sequence (integrity check, `/config.json` load, branding, Angular bootstrap, runtime route-guard check).
- `src/app/` — Angular standalone application:
  - `api/`, `auth-api/`, `crud-api/`, `incidents-api/`, `messages-api/` — Generated OpenAPI clients and typed HTTP wrappers.
  - `data/` — Repositories, domain models (`data/models/`), and `RequestCache`.
  - `core/` — Startup config, the session at the gateway and request signing (`session.ts`, `request-signing.ts`, `key-store.ts`), `Confirmation` (second step before a change), BLoC base classes (`core/bloc/`), `DataClock`, `LiveService` (SSE), `Integrity`, `Brand`, `ThemeService`, `Kiosk`, `Access`, `UsageTracker`, `Words`.
  - `ui/` & `charts/` — Presentational components and uPlot/Canvas/SVG charts.
  - Feature directories: `ai/`, `alerts/`, `assigned/`, `dashboards/`, `fleet/`, `graphs/`, `homes/`, `houses/`, `incidents/`, `license/`, `look/`, `overview/`, `privacy/`, `reports/`, `rules/`, `runs/`, `sandbox/`, `settings/`, `shell/`, `sign-up/`, `support/`, `team/`, `upload/`, `usage/`, `workflow-picker/`, `workspaces/`.

## Enforced Architecture Boundaries

`scripts/check-architecture.mjs` runs as part of `npm test` and enforces five rules with zero allowed regressions (`scripts/architecture-exceptions.json` currently has zero entries):

1. `generated-client`: Only `src/app/data/`, `api/`, `auth-api/`, `crud-api/`, `incidents-api/`, `messages-api/`, and `app.config.ts` may import generated API client functions or API wrapper services.
2. `generated-types`: Code outside `data/` and the API wrapper directories must import domain types from `src/app/data/models/` rather than generated DTOs.
3. `presentational-ui`: Components in `src/app/ui/` and `src/app/charts/` must not import repositories or BLoCs.
4. `view-through-bloc`: Any `@Component` outside `data/` must read data through a BLoC (`*.bloc.ts`), never by importing a repository directly.
5. `one-access-object`: Outside `data/`, only `src/app/core/access.ts` may import `SessionRepository`. Pages ask `Access` for a permission (`may`, `opens`) and never for a role.

Do not add entries to `scripts/architecture-exceptions.json`.

## Format and Lint

- Run `scripts/lint.sh --fix` after every change; `scripts/lint.sh` must pass. The release pipeline runs it as the `lint` job, and `.githooks/pre-commit` runs it and `scripts/sync-api.mjs --check` before a commit in clones where `git config core.hooksPath .githooks` is set.
- The same `scripts/lint.sh` is used in every repository of the suite, with fixed tool versions. It skips vendored and generated files.
- Run `scripts/scan.sh` before a release and after changing packages; it needs Docker and `uv`. It looks for secrets, packages with known weaknesses, and dangerous code. `.github/workflows/security.yml` runs it on pull requests, on `main`, every week and in the release pipeline. An exception (`.gitleaks.toml`, or a `nosemgrep` comment on the line) says why.

## Build, Test, and Generation Commands

```bash
npm start                      # Dev server (development config, DAPH_INTEGRITY_ENABLED=false)
npm test                       # Runs check-architecture.mjs then ng test --watch=false (Vitest + jsdom)
INTEGRITY_SIGNING_KEY=<k> npm run build        # Production build + hardening + signed integrity.json
INTEGRITY_SIGNING_KEY=<k> npm run verify:dist  # Full verification of dist/daph/browser/
npm run api                    # Update api/ from ../fbmcp-c, ../fbmcp-a, ../fbmcp-crud and regenerate the five clients
npm run schema                 # Sync workflow.schema.json from ../fbmcp-w
```
