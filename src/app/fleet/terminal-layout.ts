// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Injectable } from '@angular/core';
import { parseTerminalMap, TerminalMap } from './fleet-model';

/**
 * Where the terminals are, from `terminals.json` next to `config.json` (docs/features/fleet.md). The file is
 * optional: without it the fleet map is a plain grid. Read once per page load.
 */
@Injectable({ providedIn: 'root' })
export class TerminalLayout {
  private loaded?: Promise<TerminalMap>;

  load(): Promise<TerminalMap> {
    this.loaded ??= fetch('terminals.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => parseTerminalMap(j))
      .catch(() => ({}));
    return this.loaded;
  }
}
