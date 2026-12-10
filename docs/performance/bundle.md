# Bundle size and loading

The first page must load fast, even on a slow link to an on-premises server. daph keeps the initial JavaScript small and
loads the rest when needed.

## Tactics

- **Every route is lazy** (`app.routes.ts`). The workspace shell, the dashboard page, the runs pages and each settings page are separate chunks.
- **The heavy parts are lazy.** CodeMirror is only in the workflow editor chunk.
- **Small libraries.** uPlot draws the charts; CodeMirror 6 edits configs instead of a multi-megabyte editor.
- **Self-hosted fonts.** Outfit and JetBrains Mono come from `@fontsource-variable` packages, imported in
  `src/styles.css`. There is no call to a font CDN, so the portal works on an offline network.
  Outfit (`--ub-font`) is for the interface: headings, labels, buttons and sentences. JetBrains Mono (`--ub-mono`,
  classes `.mono` and `.data`) is for data: values, names, ids, times, paths and raw lines.
- **One build for every deployment.** Settings come from `config.json` at runtime, so there is no per-site rebuild.

## Measured sizes

`npm run build` prints the current chunk sizes. They change with every feature, so treat the output of the build in
front of you as the truth rather than a number copied here. As a rule of thumb, the initial bundle stays well below
the transferred target, uPlot lives in the workspace chunk and CodeMirror only in the workflow editor chunk.

The target is an initial bundle under 150 kB transferred. The build does not enforce that number: `angular.json` sets
budgets on raw size (warning at 500 kB, error at 1 MB) and 4 kB / 10 kB per component style.

## Benchmarks

daph has no benchmark suite. The server side of chart speed (histogram, series and totals queries) is fbmcp-c's;
its benchmark tool is `fbmcp-c/bench/Fbmcp.Api.Bench`.

To check daph's own numbers:

```sh
npm run build    # chunk sizes, raw and transferred
npm start        # against a running fbmcp-c and Keycloak; use the browser's Performance panel while hovering or drilling
```
