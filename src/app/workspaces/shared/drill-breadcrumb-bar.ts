// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DrillContext, DrillDimFilter, DrillRange } from './drill-context';
import { WorkspaceDef } from './workspace-resolver';

const PRESET_RANGES: Record<WorkspaceDef['preset'], readonly DrillRange[]> = {
  monitoring: ['24h', '7d', '30d', '90d'],
  schools: ['all', '30d', '90d', '12m'],
  hotels: ['all', '30d', '90d', '12m'],
  financial: ['7d', '30d', '90d', '12m', 'all'],
  'real-estate': ['all', '30d', '90d', '12m'],
};

const RANGE_LABELS: Record<DrillRange, string> = {
  '24h': '24h',
  '7d': '7d',
  '30d': '30d',
  '90d': '90d',
  '12m': '12m',
  all: 'All',
};

/**
 * Persistent domain-adapted context and multi-dimensional breadcrumb bar.
 * Sits directly under the top header on every dedicated dashboard.
 */
@Component({
  selector: 'app-drill-breadcrumb-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bar" role="region" aria-label="Dashboard filters and drill-down context">
      <div class="controls">
        @if (showTime()) {
          <div class="seg-group" role="group" aria-label="Time range">
            @for (r of ranges(); track r) {
              <button
                type="button"
                [class.on]="!isCustomZoom() && activeRange() === r"
                (click)="drill.setRange(r)"
              >
                {{ rangeLabel(r) }}
              </button>
            }
          </div>
          @if (zoomLabel(); as zl) {
            <span class="chip zoom mono">
              <span>{{ zl }}</span>
              <button type="button" aria-label="Clear zoomed range" (click)="drill.clearZoom()">
                ✕
              </button>
            </span>
          }
        }

        @if (entities().length) {
          <label class="entity-pick">
            <span class="faint">{{ workspace().entityLabel }}</span>
            <select
              class="input small mono"
              [attr.aria-label]="workspace().entityLabel + ' filter'"
              [value]="drill.state().entity ?? ''"
              (change)="drill.setEntity($any($event.target).value || undefined)"
            >
              <option value="">All ({{ entities().length }})</option>
              @for (e of entities(); track e) {
                <option [value]="e">{{ e }}</option>
              }
            </select>
          </label>
        }

        @if (showCompare()) {
          <button
            type="button"
            class="btn small"
            [class.primary]="drill.state().compare"
            (click)="drill.toggleCompare()"
          >
            {{ compareLabel() }}
          </button>
        }
      </div>

      @if (hasChips()) {
        <div class="chips" aria-label="Active drill-down dimensions">
          @if (drill.state().entity; as ent) {
            <span class="chip accent mono">
              <span>{{ workspace().entityLabel }}: {{ ent }}</span>
              <button
                type="button"
                [attr.aria-label]="'Clear ' + workspace().entityLabel"
                (click)="drill.setEntity(undefined)"
              >
                ✕
              </button>
            </span>
          }
          @for (wf of drill.state().workflows; track wf) {
            <span class="chip mono">
              <span>Signal: {{ wf }}</span>
              <button
                type="button"
                [attr.aria-label]="'Remove workflow ' + wf"
                (click)="drill.toggleWorkflow(wf)"
              >
                ✕
              </button>
            </span>
          }
          @for (flt of drill.state().filters; track $index; let i = $index) {
            <span class="chip mono">
              <span>{{ formatFilter(flt) }}</span>
              <button
                type="button"
                aria-label="Remove dimension filter"
                (click)="drill.removeFilter(i)"
              >
                ✕
              </button>
            </span>
          }
          @if (drill.state().focus; as foc) {
            <span class="chip mono">
              <span>Focus: {{ foc }}</span>
              <button type="button" aria-label="Clear focus" (click)="drill.setFocus(undefined)">
                ✕
              </button>
            </span>
          }
          <button type="button" class="reset-btn" (click)="drill.reset()">Reset all</button>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: 16px;
    }
    .bar {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
      box-shadow: var(--shadow-card);
    }
    .controls {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }
    .seg-group {
      display: inline-flex;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      overflow: hidden;
      background: var(--bg);
    }
    .seg-group button {
      border: 0;
      background: transparent;
      padding: 4px 10px;
      font-size: 12px;
      font-weight: 500;
      color: var(--fg-2);
      cursor: pointer;
      transition: background var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
    }
    .seg-group button:hover {
      color: var(--fg);
      background: var(--hover);
    }
    .seg-group button.on {
      background: var(--accent);
      color: var(--accent-fg);
    }
    .entity-pick {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
    }
    .entity-pick select {
      min-width: 130px;
      padding: 4px 8px;
    }
    .chips {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      padding-top: 6px;
      border-top: 1px dashed var(--line);
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 8px;
      border: 1px solid var(--line-strong);
      border-radius: 999px;
      background: var(--bg);
      font-size: 11.5px;
    }
    .chip.accent {
      border-color: var(--accent);
      background: var(--accent);
      color: var(--accent-fg);
    }
    .chip.zoom {
      border-color: var(--focus);
    }
    .chip button {
      border: 0;
      background: transparent;
      color: inherit;
      opacity: 0.7;
      cursor: pointer;
      padding: 0 2px;
      font-size: 11px;
    }
    .chip button:hover {
      opacity: 1;
    }
    .reset-btn {
      margin-left: auto;
      border: 0;
      background: transparent;
      color: var(--fg-2);
      font-size: 12px;
      cursor: pointer;
      text-decoration: underline;
    }
    .reset-btn:hover {
      color: var(--fg);
    }
  `,
})
export class DrillBreadcrumbBar {
  protected readonly drill = inject(DrillContext);

  readonly workspace = input.required<WorkspaceDef>();
  readonly entities = input<readonly string[]>([]);
  readonly showTime = input(true);
  readonly showCompare = input(false);
  readonly compareLabel = input('Compare');

  protected readonly ranges = computed(() => PRESET_RANGES[this.workspace().preset]);
  protected readonly activeRange = computed(
    () => this.drill.state().range ?? this.workspace().defaultRange,
  );
  protected readonly isCustomZoom = computed(
    () => !!(this.drill.state().from && this.drill.state().to),
  );
  protected readonly zoomLabel = computed(() => {
    const s = this.drill.state();
    if (!s.from || !s.to) return null;
    const fmt = (iso: string) =>
      new Date(iso).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'UTC',
      });
    return `${fmt(s.from)} – ${fmt(s.to)} UTC`;
  });

  protected readonly hasChips = computed(() => {
    const s = this.drill.state();
    return !!(s.entity || s.workflows.length || s.filters.length || s.focus);
  });

  protected rangeLabel(r: DrillRange): string {
    return RANGE_LABELS[r];
  }

  protected formatFilter(f: DrillDimFilter): string {
    if (f.op === 'range') {
      const lo = f.min !== undefined ? f.min : '−∞';
      const hi = f.max !== undefined ? f.max : '+∞';
      return `${f.field}: ${lo}..${hi}`;
    }
    if (f.op === 'in' && f.values?.length) {
      return `${f.field}: ${f.values.join(', ')}`;
    }
    return `${f.field}: ${f.value ?? ''}`;
  }
}
