# Bundle size and loading

The first page must load fast, even on a slow link to an on-premises server. daph keeps the initial JavaScript small and
loads the rest when needed.

## Tactics

- **Every route is lazy** (`app.routes.ts`). The Explore page, the runs pages and each settings page are separate chunks.
- **The heavy parts are lazy.** CodeMirror is only in the workflow editor chunk. The mock generator (`mock-api.ts`) and
  mock streams load on the first mock request (`mock/mock-interceptor.ts:15`, `core/live.ts:119`).
- **Small libraries.** uPlot draws the charts; CodeMirror 6 edits configs instead of a multi-megabyte editor.
- **Self-hosted fonts.** Outfit and JetBrains Mono come from `@fontsource-variable` packages, imported in
  `src/styles.css`. There is no call to a font CDN, so the portal works on an offline network.
  Outfit (`--ub-font`) is for the interface: headings, labels, buttons and sentences. JetBrains Mono (`--ub-mono`,
  classes `.mono` and `.data`) is for data: values, names, ids, times, paths and raw lines.
- **One build for every deployment.** Settings come from `config.json` at runtime, so there is no per-site rebuild.

## Measured sizes

`npm run build` prints these. Numbers from a production build on 2026-12-02 (estimated transfer size, compressed):

| Chunk | Raw | Transferred |
|---|---|---|
| Initial (main + styles) | 448 kB | 109 kB |
| graphs-page (includes uPlot) | 131 kB | 41 kB |
| workflow-editor (includes CodeMirror) | 431 kB | 120 kB |
| mock-api | 12 kB | 4.6 kB |
| runs-page, run-detail, settings pages | 1.5–12 kB each | 0.6–4 kB each |

The target is an initial bundle under 150 kB transferred. The build does not enforce that number: `angular.json` sets
budgets on raw size (warning at 500 kB, error at 1 MB) and 4 kB / 8 kB per component style.

## Benchmarks

daph has no benchmark suite. The server side of chart speed (histogram, series and totals queries) is fbmcp-c's;
its benchmark tool is `fbmcp-c/bench/Fbmcp.Api.Bench`.

To check daph's own numbers:

```sh
npm run build    # chunk sizes, raw and transferred
npm start        # mock mode; use the browser's Performance panel for long tasks while hovering or drilling
```
