# daph

The portal of fbmcp. It charts what the agents found, follows runs live, and edits workflow configs and agents.
It stays fast with millions of rows because charts only ever receive aggregates computed by the server.

In the system: the browser front end of [fbmcp-c](../fbmcp-c)'s operator API (`/api/v1/`); it talks to nothing else.

Angular 22 (zoneless, signals), uPlot for charts, CodeMirror for configs.

## Run

```sh
npm install
npm start          # http://localhost:4200 with generated data (public/config.json: "mock": true)
```

To use a real fbmcp-c, set `public/config.json`:

```json
{
  "apiUrl": "https://fbmcp-c.example:5443",
  "mock": false,
  "auth": { "authority": "https://keycloak.example/realms/fbmcp", "clientId": "fbmcp-portal" }
}
```

An empty `apiUrl` means the same origin, when fbmcp-c serves the built portal itself (`Portal:Path`).

## Build and test

```sh
npm run build      # dist/daph/browser, what fbmcp-c's Portal:Path points at
npm test           # Vitest
npm run api        # after an operator API change: copy fbmcp-c's OpenAPI document and regenerate the client
```

## Documentation

- [docs/system.md](docs/system.md): the six fbmcp repositories, how they talk, and where daph fits.
- [docs/architecture.md](docs/architecture.md): daph's modules and how they connect.
- [docs/data-flow.md](docs/data-flow.md): one click on a chart, followed end to end.
- Features
  - [docs/features/overview.md](docs/features/overview.md): the landing page: system status, what needs attention, one card per workflow.
  - [docs/features/graphs.md](docs/features/graphs.md): Explore, the drill-down: Events and Flows, charts, log lines and the drawer.
  - [docs/features/dashboards.md](docs/features/dashboards.md): your own dashboards: add a tile, pin from Explore, start from a template.
  - [docs/features/ai-mode.md](docs/features/ai-mode.md): the assistant: ask in plain words, keep the proposed tiles on your dashboards.
  - [docs/features/coverage.md](docs/features/coverage.md): which sources sent data on which days, failed flows, retention and storage.
  - [docs/features/fleet.md](docs/features/fleet.md): every terminal as a cell, colored by how unusual it is; grid or floor plan.
  - [docs/features/runs.md](docs/features/runs.md): the work list, starting, following, cancelling and retrying runs.
  - [docs/features/settings.md](docs/features/settings.md): workflow editor with revisions and diff, agents, appearance.
  - [docs/features/usage.md](docs/features/usage.md): admins see how long each user was active, where, and what they did.
  - [docs/features/live-updates.md](docs/features/live-updates.md): Server-Sent Events over `fetch`, reconnects, live graphs.
  - [docs/features/sign-in.md](docs/features/sign-in.md): `config.json`, Keycloak sign-in, where the token goes.
  - [docs/features/branding.md](docs/features/branding.md): a customer's portal name, logo, accent color and fonts, set in the delivered `config.json`.
  - [docs/features/mock.md](docs/features/mock.md): running with generated data and simulated runs.
- Plans
  - [docs/plans/workflow-rules.md](docs/plans/workflow-rules.md): business rules on workflows (count, duration, sequence), across fbmp, fbmcp-w, fbmcp-c, daph and fbmcp-ai.
  - [docs/plans/portal-ux.md](docs/plans/portal-ux.md): a landing page that says what needs attention, dashboards without AI, and a simpler drill-down.
- Performance
  - [docs/performance/aggregates-only.md](docs/performance/aggregates-only.md): why charts never get rows.
  - [docs/performance/caching.md](docs/performance/caching.md): the aggregate cache and why repeats hit it.
  - [docs/performance/rendering.md](docs/performance/rendering.md): signals, canvas charts, updating in place.
  - [docs/performance/memory.md](docs/performance/memory.md): what is bounded and what is cleaned up.
  - [docs/performance/bundle.md](docs/performance/bundle.md): lazy loading, measured bundle sizes, how to measure.
