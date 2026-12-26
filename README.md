# daph

`daph` (v4.0.0) is the Angular 22 single-page portal for `fbmcp-suite`. It authenticates users through Keycloak (OIDC authorization code flow with PKCE), reads runtime service URLs and branding from `/config.json`, verifies its Ed25519 license and asset integrity in the browser, and provides workspace dashboards, custom boards, reports, alerting, distributed tracing, topology/RCA, incident management, AI chat, own-houses property operations, workflow editing, and sandbox execution.

## Prerequisites

- Node.js 22 (container builds use `node:22-slim`)
- npm 11 (`packageManager` is pinned to `npm@11.12.1`)
- For production builds (`npm run build`), an Ed25519 signing key in `INTEGRITY_SIGNING_KEY` (and optional `INTEGRITY_KEY_ID`, defaulting to `int-2026-01`)
- For OpenAPI and workflow schema regeneration, sibling repositories (`../fbmcp-c`, `../fbmcp-a`, `../fbmcp-crud`, `../fbmcp-w`)

## Common Commands

```bash
# Install dependencies
npm ci

# Start local Angular dev server (development configuration, integrity checks disabled)
npm start

# Production build: compiles Angular bundle, injects masked keys, obfuscates chunks,
# injects SHA-384 SRI into index.html, and writes signed dist/daph/browser/integrity.json
INTEGRITY_SIGNING_KEY=<key> npm run build

# Verify built dist/daph/browser/ (SRI, Ed25519 manifest signature, SHA-512 hashes,
# ES module syntax, forbidden plaintext checks, and negative tamper tests)
INTEGRITY_SIGNING_KEY=<key> npm run verify:dist

# Watch build in development mode
npm run watch

# Run architecture layer checks and Vitest unit tests
npm test

# Regenerate OpenAPI TypeScript clients from sibling repos
npm run api           # operator (fbmcp-c), auth (fbmcp-a), and crud-real-estate
npm run api:auth      # auth (fbmcp-a) only
npm run api:crud      # real-estate CRUD (fbmcp-crud) only
npm run api:incidents # monitoring incidents CRUD (fbmcp-crud) only

# Copy workflow JSON schema from fbmcp-w into src/app/settings/workflow.schema.json
npm run schema
```

## Documentation

See [index.md](./index.md) for the complete documentation map covering internal architecture, suite integration, agent rules, and every implemented feature.
