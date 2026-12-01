<!-- Copyright (c) 2026 Ioannis Brant-Ioannidis -->
<!-- SPDX-License-Identifier: MIT -->

# AGENTS.md

Rules for humans and coding agents working on daph.

## What this is

daph is the portal of fbmcp: graphs of the matched rows and summaries, and settings (workflow configs,
agents). It is an Angular 22 single-page app that talks only to fbmcp-c's operator API (`/api/v1/`).
The design and every decision are in [docs/plan.md](docs/plan.md). Read it before changing behavior.

## Build and test

```sh
npm install
npm start          # dev server with generated data (public/config.json "mock": true)
npm test           # Vitest
npm run build
npm run api        # copy ../fbmcp-c/docs/api/operator.openapi.json and regenerate src/app/api/generated
```

## Layout

| Path | What |
|---|---|
| `src/app/core/` | Runtime config (`config.json`), sign-in (Keycloak OIDC), the data service with its cache, theme, live updates (`live.ts`, `sse.ts`), back and forward (`nav-history.ts`). |
| `src/app/charts/` | The uPlot charts: counts as bars (`time-chart.ts`), a value with its min–max band (`value-chart.ts`); series colors; number and time formatting. |
| `src/app/graphs/` | The drill-down page, the rows table, the row drawer, and the pure view logic (`view.ts`). |
| `src/app/runs/` | Runs: the list and the New run form, one run with its live events, cancel and retry. |
| `src/app/settings/` | Workflows (list, JSON editor, revisions and diff), agents, appearance. |
| `src/app/mock/` | Generated data answering the operator API and its event streams in the browser, with simulated runs (`mock-work.ts`). Loaded only when `mock` is true. |
| `src/app/api/generated/` | The client generated from fbmcp-c's OpenAPI document. Never edited by hand. |
| `api/operator.openapi.json` | Copy of fbmcp-c's `docs/api/operator.openapi.json` the client is generated from. |

## Rules

- **The chart never gets rows.** Charts read summaries (per day) or the row histogram (per bucket). Rows
  are only read page by page for the rows table and the row drawer. A new chart follows the same rule; if
  the API has no aggregate for it, add one to fbmcp-c first.
- **The URL is the state.** Workflow, terminal, time range and the open row live in the query string, so
  back steps up a level and every view is a shareable link. Don't keep view state in services.
- **Times are UTC** everywhere on screen, like the summaries' days and fbmcp-c's buckets.
- **The operator API is fbmcp-c's.** Change it there, then `npm run api`. Never edit `src/app/api/generated/`.
- **Live updates go through `LiveService`.** One work stream for the app; never open `EventSource` (it cannot send the token) and never put a token in a URL.
- **Tokens go only to fbmcp-c.** The OIDC interceptor's `secureRoutes` is fbmcp-c's `/api/` only. No token in
  URLs, logs or local storage written by us.
- **Black and white for the interface, color for data.** Use the tokens in `src/styles.css` (`--fg`, `--line`,
  `--s1`…); never a literal color in a component, so light and dark both work. Fonts: `--ub-font`, `--ub-mono`.
- **Keep it fast.** Components are `OnPush` and use signals; the app is zoneless. Lazy-load every route and
  anything heavy (the editor, the mock). Keep the initial bundle under 150 kB transferred.
- **The mock follows the API.** When an endpoint the portal uses changes, change `src/app/mock/mock-api.ts` too.
- Every behavior change in pure logic (`view.ts`, `format.ts`, the data service) needs a test.
- Code style: Angular defaults, Prettier (`.prettierrc`), standalone components, `input()`/`output()`, built-in
  control flow. Comments explain why rather than what.
- Git: Conventional Commits (`feat:`, `fix:`, `refactor:`, `chore:`, `test:`, `docs:`). Do not commit or create branches unless asked to.
