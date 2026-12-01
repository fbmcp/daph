# daph

The portal of fbmcp: graphs of what the agents found, and their settings. It reads and writes through
[fbmcp-c](../fbmcp-c)'s operator API. Built to stay fast with millions of rows: the browser only ever
receives aggregates (a few hundred numbers per chart) until you drill down to the rows themselves.

Angular 22 (zoneless, signals), uPlot for charts, CodeMirror for configs. The design and decisions are in
[docs/plan.md](docs/plan.md); rules for contributors in [AGENTS.md](AGENTS.md).

## Run

```sh
npm install
npm start          # http://localhost:4200, with generated demo data (public/config.json: "mock": true)
```

To use a real fbmcp-c, set `public/config.json`:

```json
{
  "apiUrl": "https://fbmcp-c.example:5443",
  "mock": false,
  "auth": { "authority": "https://keycloak.example/realms/fbmcp", "clientId": "fbmcp-portal" }
}
```

`apiUrl` empty means the same origin: fbmcp-c serves the built portal itself (`Portal:Path`).

## Build and test

```sh
npm run build      # dist/daph/browser, what fbmcp-c's Portal:Path points at
npm test
npm run api        # after an operator API change: copy fbmcp-c's OpenAPI document and regenerate the client
```
