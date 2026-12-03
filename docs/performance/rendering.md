# Rendering without waste

## Zoneless, signals, OnPush

The app has no Zone.js. Every component uses `ChangeDetectionStrategy.OnPush`, and state is in signals, `computed`
and `resource`. Angular re-renders a component only when a signal it reads changes. A timer, a stream message or a
mouse move does not re-check the whole tree.

The graphs page is a graph of signals: URL inputs → `range` → resource params → chart data
(`graphs-page.ts:536`–`841`). A resource reloads only when its params change, and the page's data resources
(`totals`, `histogram`, `ranking`) return `undefined` params when their level is not on screen, so they stay idle.

## Charts draw on their own canvas

The charts use uPlot (`charts/time-chart.ts`). uPlot draws on one canvas, and hover,
crosshair, tooltip and drag-select run in its own event handlers, outside Angular. The tooltip is written straight into
one element (`time-chart.ts` `tooltip()`); no Angular template runs while the mouse moves.

The bar shapes are custom uPlot path builders (`stackedBarPaths`, `groupedBarPaths` in `time-chart.ts`). They draw one
rectangle per series and bucket, scaled for the device pixel ratio.

## Update in place when possible

When new data arrives, `TimeChart` compares a structure key: series labels, colors, scale and bucket width
(`time-chart.ts:103`). If it matches, it calls `plot.setData` and keeps the chart. Only a real change of shape builds a
new uPlot. A live refresh of the same view is therefore a data swap, not a rebuild.

A theme change rebuilds the chart, because canvas colors come from CSS variables read at build time
(`ThemeService.revision`, `core/theme.ts:16`).

## No flashing between views

`chart` is a `linkedSignal` that keeps the previous chart while the next one loads (`graphs-page.ts:801`). Toggling a
workflow or stepping a level never drops to a skeleton or unmounts the legend.

## Data in typed arrays

Histograms are converted once into `Float64Array`s (`core/data.ts:116`). uPlot reads them
directly. Merging per-workflow histograms and building daily buckets also fill `Float64Array`s (`view.ts:54`,
`view.ts:152`).

## Small things that add up

- The row search waits 250 ms after typing before it searches (`graphs-page.ts:1023`).
- A slow row page that returns after a newer one is ignored, using a generation counter (`rows-table.ts:649`).
- Charts resize through a `ResizeObserver` with `setSize`, not a rebuild (`time-chart.ts:95`).
- The decorative animations (`ui/live-scope.ts`, `ui/brand-logo.ts`) respect
  `prefers-reduced-motion`. The live oscilloscope draws a flat line at rest and animates only when a work event arrives.
