# daph

The portal of fbmcp. It charts what the agents found, follows runs live, and edits workflow configs and agents.
It stays fast with millions of rows because charts only ever receive aggregates computed by the server.

In the system: the browser front end of [fbmcp-c](../fbmcp-c)'s operator API (`/api/v1/`), and it asks [fbmcp-a](../fbmcp-a) for the signed-in user's roles and the realm's users.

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
npm run build      # dist/daph/browser, what fbmcp-c's Portal:Path points at
npm test           # Vitest
npm run api        # after an operator API change: copy fbmcp-c's OpenAPI document and regenerate the client
```

## Documentation

- [docs/system.md](docs/system.md): the architecture of the whole fbmcp system: every repository, how they talk, deployment, and where daph fits.
- [docs/architecture.md](docs/architecture.md): daph's modules and how they connect.
- [docs/data-flow.md](docs/data-flow.md): one click on a chart, followed end to end.
- Features
  - [docs/features/workspaces.md](docs/features/workspaces.md): the Workspaces hub, the domain dashboards (Monitoring, Subjects, Entities, Series, Transactions) and the Workbench.
  - [docs/features/attention.md](docs/features/attention.md): the event, flow, agent and run signals behind the verdict, KPIs and fleet states.
  - [docs/features/filters.md](docs/features/filters.md): filters and scope in the Workbench, the dashboards and the subject join.
  - [docs/features/dashboards.md](docs/features/dashboards.md): your own dashboards: add a tile, pin from the Workbench, start from a template.
  - [docs/features/ai-mode.md](docs/features/ai-mode.md): the assistant: ask in plain words, keep the proposed tiles on your dashboards.
  - [docs/features/subjects.md](docs/features/subjects.md): workflows linked by a subject field, and how the Schools dashboard compares them.
  - [docs/features/runs.md](docs/features/runs.md): the work list, starting, following, cancelling and retrying runs.
  - [docs/features/settings.md](docs/features/settings.md): workflow editor with revisions and diff, agents, appearance.
  - [docs/features/rules.md](docs/features/rules.md): the Flows view: a workflow's business rules, their outcomes and durations.
  - [docs/features/sandbox.md](docs/features/sandbox.md): try a workflow config on a sample file before it goes to the agents.
  - [docs/features/usage.md](docs/features/usage.md): admins see how long each user was active, where, and what they did.
  - [docs/features/live-updates.md](docs/features/live-updates.md): Server-Sent Events over `fetch`, reconnects, live graphs.
  - [docs/features/sign-in.md](docs/features/sign-in.md): `config.json`, Keycloak sign-in, where the token goes.
  - [docs/features/branding.md](docs/features/branding.md): a customer's portal name, logo, accent color and fonts, set in the delivered `config.json`.
  - [docs/features/licensing.md](docs/features/licensing.md): the portal's offline license and the license banner.
- Performance
  - [docs/performance/aggregates-only.md](docs/performance/aggregates-only.md): why charts never get rows.
  - [docs/performance/caching.md](docs/performance/caching.md): the aggregate cache and why repeats hit it.
  - [docs/performance/rendering.md](docs/performance/rendering.md): signals, canvas charts, updating in place.
  - [docs/performance/memory.md](docs/performance/memory.md): what is bounded and what is cleaned up.
  - [docs/performance/bundle.md](docs/performance/bundle.md): lazy loading, measured bundle sizes, how to measure.
