# daph

`daph` (v4.1.0) is the Angular 22 single-page portal for `fbmcp-suite`. Users sign in through `fbmcp-gateway`, which keeps their session; `daph` holds no tokens and signs every request. It reads runtime settings and branding from `/config.json`, verifies its Ed25519 license and asset integrity in the browser, and provides workspace dashboards, custom boards, reports, alerting, incident management, AI chat, own-houses property operations, workflow editing, and sandbox execution.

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
npm run api           # update the API files and clients (npm start and npm test do it too)

# Copy workflow JSON schema from fbmcp-w into src/app/settings/workflow.schema.json
npm run schema
```

## Format and Lint

```bash
scripts/lint.sh                        # check every source file (needs uv)
scripts/lint.sh --fix                  # fix what the tools can fix
git config core.hooksPath .githooks    # once per clone: run the check before every commit
```

## Documentation

See [index.md](./index.md) for the complete documentation map covering internal architecture, suite integration, agent rules, and every implemented feature.
