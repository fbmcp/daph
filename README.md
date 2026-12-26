# daph

The portal of fbmcp. It charts what the agents found, follows runs live, and edits workflow configs and agents.
It stays fast with millions of rows because charts only receive aggregates computed by the server.

daph is the browser front end of fbmcp-c's operator API and asks fbmcp-a for the signed-in user's roles and the
realm's users.

Angular 22 (zoneless, signals), uPlot for charts, CodeMirror for configs.

## Run

```sh
npm install
npm start          # http://localhost:4200
```

The portal needs a running fbmcp-c, fbmcp-a and Keycloak. Point `public/config.json` at them:

```json
{
  "apiUrl": "https://fbmcp-c.example:5443",
  "authApiUrl": "https://fbmcp-a.example:5120",
  "auth": { "authority": "https://keycloak.example/realms/fbmcp", "clientId": "fbmcp-portal" }
}
```

An empty `apiUrl` means the same origin, when fbmcp-c serves the built portal itself (`Portal:Path`).

## Build and test

```sh
npm run build      # dist/daph/browser
npm test           # Vitest
npm run api        # regenerate the client from fbmcp-c's OpenAPI document
```

## Documentation

- [docs/system.md](docs/system.md): the fbmcp system and where daph fits.
- [docs/architecture.md](docs/architecture.md): daph's screens, services and data rules.
- [docs/data-flow.md](docs/data-flow.md): one click on a chart, followed end to end.
- Features
  - [docs/features/workspaces.md](docs/features/workspaces.md): Home, the command bar, the domain dashboards and Look closer.
  - [docs/features/design.md](docs/features/design.md): the design language, its tokens and the series colours.
  - [docs/features/attention.md](docs/features/attention.md): the signals behind the verdict, KPIs and fleet states.
  - [docs/features/homes.md](docs/features/homes.md): Market homes, the agencies' homes counted once.
  - [docs/features/map.md](docs/features/map.md): Map, prices and rents by area with the user's own houses.
  - [docs/features/houses.md](docs/features/houses.md): Home, Houses and Calendar, in a portal for the user's own houses.
  - [docs/features/incidents.md](docs/features/incidents.md): opt-in incident management for Monitoring, with Jira and ITSM bridges.
  - [docs/features/headless-monitoring.md](docs/features/headless-monitoring.md): cross-repo specification for running headless monitoring in parallel with daph.
  - [docs/features/filters.md](docs/features/filters.md): filters and scope.
  - [docs/features/dashboards.md](docs/features/dashboards.md): custom dashboards and tiles.
  - [docs/features/ai-mode.md](docs/features/ai-mode.md): the assistant, its notes per vertical, model size and ratings.
  - [docs/features/reports.md](docs/features/reports.md): reports drafted by hand or by the assistant, exported as PDF or DOCX.
  - [docs/features/subjects.md](docs/features/subjects.md): workflows linked by a subject field.
  - [docs/features/runs.md](docs/features/runs.md): starting, following, cancelling and retrying runs.
  - [docs/features/settings.md](docs/features/settings.md): workflow editor, groups, agents, appearance.
  - [docs/features/rules.md](docs/features/rules.md): the questions a workspace answers, and how to add one.
  - [docs/features/sandbox.md](docs/features/sandbox.md): try a workflow config on a sample file.
  - [docs/features/usage.md](docs/features/usage.md): admin usage reporting.
  - [docs/features/live-updates.md](docs/features/live-updates.md): Server-Sent Events and live graphs.
  - [docs/features/sign-in.md](docs/features/sign-in.md): `config.json`, Keycloak sign-in, the token.
  - [docs/features/branding.md](docs/features/branding.md): a customer's name, logo, accent color and fonts.
  - [docs/features/licensing.md](docs/features/licensing.md): the offline license and the license banner.
- Performance
  - [docs/performance/aggregates-only.md](docs/performance/aggregates-only.md): charts never get rows.
  - [docs/performance/caching.md](docs/performance/caching.md): the aggregate cache.
  - [docs/performance/rendering.md](docs/performance/rendering.md): signals, canvas charts, updating in place.
  - [docs/performance/memory.md](docs/performance/memory.md): what is bounded and what is cleaned up.
  - [docs/performance/bundle.md](docs/performance/bundle.md): lazy loading and bundle size.
