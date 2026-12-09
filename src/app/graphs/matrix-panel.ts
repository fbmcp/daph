// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, output, resource } from '@angular/core';
import { GridChart } from '../charts/grid-chart';
import { DataService } from '../core/data';
import { loadDrillMatrix } from '../drill/drill-source';

/**
 * Inline 2D "then by" matrix inside Explore's Where section: runs through `loadDrillMatrix`
 * (drill/drill-source.ts -> drill/scan-budget.ts) so wide event scopes refuse cleanly before
 * firing a segment scan, while narrow scopes and untimed datasets render a compact 2D grid.
 */
@Component({
  selector: 'app-matrix-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GridChart],
  template: `
    <section class="panel fade-in wrap" aria-label="Two-dimensional breakdown">
      <div class="panel-head">
        <h2>{{ rowLabel() }} × {{ colLabel() }}</h2>
        <button type="button" class="text-btn close" (click)="clear.emit()">Clear ✕</button>
      </div>
      <div class="body">
        @if (matrix.error()) {
          <div class="error-box">Could not load the matrix.</div>
        } @else if (matrix.value(); as res) {
          @if (!res.ok) {
            <div class="budget-note" role="status">
              <p class="muted">{{ res.reason }}</p>
              <button type="button" class="btn small" (click)="narrowTo7d.emit()">
                Switch to 7 days
              </button>
            </div>
          } @else if (res.grid) {
            <app-grid-chart [data]="res.grid" />
          } @else {
            <p class="muted empty">No matching rows for this combination.</p>
          }
        } @else {
          <div class="skeleton" style="height: 180px"></div>
        }
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .wrap {
      margin-top: 16px;
    }
    .close {
      margin-left: auto;
      font-size: 12.5px;
    }
    .body {
      padding: 12px 16px 14px;
    }
    .budget-note {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 12px 14px;
      border: 1px dashed var(--line-strong);
      border-radius: var(--r-md);
      background: var(--surface);
      font-size: 13px;
    }
    .budget-note p,
    .empty {
      margin: 0;
      font-size: 13px;
    }
  `,
})
export class MatrixPanel {
  private readonly data = inject(DataService);

  readonly workflow = input.required<string>();
  readonly workflows = input<readonly string[]>([]);
  readonly untimed = input(false);
  readonly fromIso = input<string | undefined>(undefined);
  readonly toIso = input<string | undefined>(undefined);
  readonly rangeSeconds = input(0);
  readonly terminal = input<string | undefined>(undefined);
  readonly filtersCount = input(0);
  readonly dim1 = input.required<string>();
  readonly dim2 = input.required<string>();
  readonly rowLabel = input.required<string>();
  readonly colLabel = input.required<string>();
  readonly metricField = input<string | undefined>(undefined);

  readonly clear = output<void>();
  readonly narrowTo7d = output<void>();

  protected readonly matrix = resource({
    params: () => ({
      v: this.data.version(),
      workflow: this.workflow(),
      workflows: this.workflows(),
      untimed: this.untimed(),
      fromIso: this.fromIso(),
      toIso: this.toIso(),
      rangeSeconds: this.rangeSeconds(),
      terminal: this.terminal(),
      filtersCount: this.filtersCount(),
      dim1: this.dim1(),
      dim2: this.dim2(),
      rowLabel: this.rowLabel(),
      colLabel: this.colLabel(),
      metricField: this.metricField(),
    }),
    loader: ({ params }) => loadDrillMatrix(this.data, params),
  });
}
