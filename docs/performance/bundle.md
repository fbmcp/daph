# Bundle size and loading

The first page must load fast, even on a slow link to an on-premises server. daph keeps the initial JavaScript small
and loads the rest when needed.

## Tactics

- **Every route is lazy**: the workspace shell, the dashboard page, the runs pages and each settings page are separate
  chunks.
- **The heavy parts are lazy.** CodeMirror is only in the workflow editor chunk.
- **Small libraries.** uPlot draws the charts; CodeMirror edits configs.
- **Self-hosted fonts.** The interface and data fonts ship with the app. There is no call to a font CDN, so the portal
  works on an offline network.
- **One build for every deployment.** Settings come from `config.json` at runtime, so there is no per-site rebuild.

## Size

`npm run build` prints the current chunk sizes. They change with every feature, so the build in front of you is the
truth.

The target is an initial bundle under 150 kB transferred. The build sets budgets on raw size (warning at 500 kB, error
at 1 MB) and per component style, but does not enforce the transferred target.

## Checking

```sh
npm run build    # chunk sizes, raw and transferred
npm start        # against a running fbmcp-c and Keycloak; use the browser's Performance panel while hovering or drilling
```
