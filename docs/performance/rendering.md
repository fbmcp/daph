# Rendering without waste

## Zoneless, signals, OnPush

The app has no Zone.js. Every component uses `OnPush`, and state is in signals, `computed` and `resource`. Angular
re-renders a component only when a signal it reads changes. A timer, a stream message or a mouse move does not
re-check the whole tree.

The workspace dashboards are a graph of signals: URL scope, then range, then resource parameters, then chart data. A
resource reloads only when its parameters change, and a resource for a level that is not on screen stays idle.

## Charts draw on their own canvas

The charts use uPlot, which draws on one canvas. Hover, crosshair, tooltip and drag-select run in its own event
handlers, outside Angular. The tooltip is written straight into one element, so no Angular template runs while the
mouse moves.

## Update in place when possible

When new data arrives, a chart compares its structure: series labels, colors, scale and bucket width. If it matches, it
swaps the data and keeps the chart. Only a real change of shape builds a new chart. A theme change rebuilds, because
canvas colors are read at build time.

## No flashing between views

A resource keeps its previous value while the next one loads, so toggling a workflow or stepping a level never drops to
a skeleton.

## Data in typed arrays

Histograms are converted once into typed arrays, which the chart reads directly. Merging per-workflow histograms and
building daily buckets also fill typed arrays.

## Small things that add up

- A slow row page that returns after a newer one is ignored.
- Charts resize through an observer, not a rebuild.
- Decorative animations respect `prefers-reduced-motion`.
