// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Injectable, signal } from '@angular/core';

const KEY = 'daph.start';

/**
 * Where `/` and the logo lead: the Overview, or one dashboard (by id). Remembered per browser
 * (Settings > Appearance).
 */
@Injectable({ providedIn: 'root' })
export class StartPage {
  /** `overview`, or a dashboard id. */
  readonly choice = signal(read());

  set(choice: string): void {
    this.choice.set(choice || 'overview');
    try {
      if (this.choice() === 'overview') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, this.choice());
    } catch {
      // Private windows may refuse storage; the choice then lasts until reload.
    }
  }

  /** The start page's path. */
  path(): string[] {
    const c = this.choice();
    return c === 'overview' ? ['/overview'] : ['/dashboards', c];
  }
}

function read(): string {
  try {
    return localStorage.getItem(KEY) || 'overview';
  } catch {
    return 'overview';
  }
}
