// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import type { Look } from './look';
import { LookCloser } from './look-closer';

/** "Look closer" on a chart or a figure: opens the same data, period and filters in the panel. */
@Component({
  selector: 'app-look',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (look(); as l) {
      <button
        type="button"
        class="btn ghost small"
        [class.icon]="compact()"
        [attr.aria-label]="'Look closer' + (what() ? ' at ' + what() : '')"
        title="Look closer: change the question and see the records behind it"
        (click)="closer.open(l)"
      >
        <svg
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="6" />
          <path d="m20 20-4.5-4.5" />
        </svg>
        @if (!compact()) {
          Look closer
        }
      </button>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    .btn {
      white-space: nowrap;
    }
    .icon {
      padding-inline: 6px;
      color: var(--fg-3);
    }
    .icon:hover {
      color: var(--fg);
    }
  `,
})
export class LookButton {
  protected readonly closer = inject(LookCloser);

  readonly look = input<Look | null | undefined>(null);
  /** Only the icon, for a figure. */
  readonly compact = input(false);
  /** What it looks at, for screen readers. */
  readonly what = input('');
}
