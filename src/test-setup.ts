// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// jsdom has no matchMedia. uPlot calls it when it is imported, and Angular's CDK still uses the old addListener. The test
// files share one window, so this runs before each of them: none depends on what the file before it left there.
window.matchMedia = () =>
  ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }) as never;

// jsdom cannot measure text either. CodeMirror does so on the next frame, when the test that drew it may be over.
Range.prototype.getClientRects ??= () => [] as never;
