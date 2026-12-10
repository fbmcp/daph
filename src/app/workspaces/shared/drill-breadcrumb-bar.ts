// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { plural } from '../../core/dataset';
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
                (click)="pickPreset(r)"
              >
                {{ rangeLabel(r) }}
              </button>
            }
          </div>
          <div
            class="date-range"
            [class.active]="isCustomZoom()"
            role="group"
            aria-label="Date range (UTC)"
          >
            <input
              type="date"
              class="date-in mono"
              aria-label="Start date (UTC)"
              [value]="fromDateInput()"
              (change)="onDateChange('from', $any($event.target).value)"
            />
            <span class="faint date-sep" aria-hidden="true">–</span>
            <input
              type="date"
              class="date-in mono"
              aria-label="End date (UTC)"
              [value]="toDateInput()"
              (change)="onDateChange('to', $any($event.target).value)"
            />
            @if (isCustomZoom()) {
              <button
                type="button"
                class="date-clear"
                title="Clear custom date range"
                aria-label="Clear custom date range"
                (click)="clearDates()"
              >
                ✕
              </button>
            }
          </div>
          @if (subDayZoomLabel(); as zl) {
            <span class="chip zoom mono">
              <span>{{ zl }}</span>
              <button type="button" aria-label="Clear zoomed range" (click)="clearDates()">
                ✕
              </button>
            </span>
          }
        }

        @if (entities().length) {
          <label class="entity-pick">
            <span class="faint">{{ plural(workspace().entityLabel) }}</span>
            <select
              class="input small mono"
              [attr.aria-label]="plural(workspace().entityLabel) + ' filter'"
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

        @if (showHistory() || showReset()) {
          <div class="nav-actions">
            @if (showHistory()) {
              <div class="seg-group history-group" role="group" aria-label="Selection history">
                <button
                  type="button"
                  [disabled]="!canBack()"
                  title="Undo last selection (Back)"
                  aria-label="Back to previous selection"
                  (click)="onBack()"
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="13"
                    height="13"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.75"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M10 3.5L5.5 8 10 12.5" />
                  </svg>
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  [disabled]="!canForward()"
                  title="Redo selection (Forward)"
                  aria-label="Forward to next selection"
                  (click)="onForward()"
                >
                  <span>Forward</span>
                  <svg
                    viewBox="0 0 16 16"
                    width="13"
                    height="13"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.75"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M6 3.5L10.5 8 6 12.5" />
                  </svg>
                </button>
              </div>
            }
            @if (showReset()) {
              <button
                type="button"
                class="reset-action"
                [disabled]="!canReset()"
                title="Reset all filters and selections to initial state"
                aria-label="Reset to initial state"
                (click)="onReset()"
              >
                <svg
                  viewBox="0 0 16 16"
                  width="13"
                  height="13"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.75"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2L3 6.5" />
                  <path d="M3 3v3.5h3.5" />
                </svg>
                <span>Reset</span>
              </button>
            }
          </div>
        }
      </div>

      @if (hasChips()) {
        <div class="chips" aria-label="Active drill-down dimensions">
          @if (drill.state().entity; as ent) {
            <span class="chip accent mono">
              <span>{{ plural(workspace().entityLabel) }}: {{ ent }}</span>
              <button
                type="button"
                [attr.aria-label]="'Clear ' + plural(workspace().entityLabel)"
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
          @if (!showReset()) {
            <button type="button" class="reset-btn" (click)="onReset()">Reset all</button>
          }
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
    .date-range {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 6px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
    }
    .date-range.active {
      border-color: var(--accent);
    }
    .date-in {
      border: 0;
      background: transparent;
      color: var(--fg);
      font-size: 11.5px;
      padding: 2px 2px;
      width: 118px;
      outline: none;
    }
    .date-sep {
      font-size: 11px;
    }
    .date-clear {
      border: 0;
      background: transparent;
      color: var(--fg-2);
      cursor: pointer;
      padding: 0 3px;
      font-size: 11px;
      line-height: 1;
    }
    .date-clear:hover {
      color: var(--fg);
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
    .nav-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-left: auto;
    }
    .history-group button {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .history-group button + button {
      border-left: 1px solid var(--line);
    }
    .history-group button:disabled {
      opacity: 0.4;
      cursor: default;
    }
    .history-group button:hover:disabled {
      color: var(--fg-2);
      background: transparent;
    }
    .reset-action {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      padding: 4px 10px;
      font-size: 12px;
      font-weight: 500;
      color: var(--fg-2);
      cursor: pointer;
      transition: background var(--t-fast) var(--ease), color var(--t-fast) var(--ease);
    }
    .reset-action:hover:not(:disabled) {
      color: var(--fg);
      background: var(--hover);
    }
    .reset-action:disabled {
      opacity: 0.4;
      cursor: default;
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
  protected readonly plural = plural;

  readonly workspace = input.required<WorkspaceDef>();
  readonly entities = input<readonly string[]>([]);
  readonly showTime = input(true);
  readonly showCompare = input(false);
  readonly compareLabel = input('Compare');
  readonly showHistory = input(false);
  readonly canBack = input(false);
  readonly canForward = input(false);
  readonly showReset = input(false);
  readonly canReset = input(false);

  readonly back = output<void>();
  readonly forward = output<void>();
  readonly resetAll = output<void>();

  private readonly draft = signal<{ from: string; to: string } | null>(null);

  protected readonly ranges = computed(() => PRESET_RANGES[this.workspace().preset]);
  protected readonly activeRange = computed(
    () => this.drill.state().range ?? this.workspace().defaultRange,
  );
  protected readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  protected readonly isCustomZoom = computed(
    () => !!(this.drill.state().from && this.drill.state().to),
  );

  protected readonly fromDateInput = computed(() => {
    const d = this.draft();
    if (d) return d.from;
    const fromIso = this.bounds().fromIso;
    return fromIso ? fromIso.slice(0, 10) : '';
  });

  protected readonly toDateInput = computed(() => {
    const d = this.draft();
    if (d) return d.to;
    const toIso = this.bounds().toIso;
    if (!toIso) return '';
    const ms = Date.parse(toIso);
    if (!Number.isFinite(ms)) return '';
    // Inclusive end date: subtract 1ms so midnight UTC upper bounds display the inclusive final day.
    return new Date(ms - 1).toISOString().slice(0, 10);
  });

  /** Shown only when a custom zoom has sub-day precision (e.g. hourly chart drag). */
  protected readonly subDayZoomLabel = computed(() => {
    const s = this.drill.state();
    if (!s.from || !s.to) return null;
    const isWholeDay =
      s.from.endsWith('T00:00:00.000Z') && s.to.endsWith('T00:00:00.000Z');
    if (isWholeDay) return null;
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

  protected pickPreset(r: DrillRange): void {
    this.draft.set(null);
    this.drill.setRange(r);
  }

  protected clearDates(): void {
    this.draft.set(null);
    this.drill.clearZoom();
  }

  protected onBack(): void {
    this.draft.set(null);
    this.back.emit();
  }

  protected onForward(): void {
    this.draft.set(null);
    this.forward.emit();
  }

  protected onReset(): void {
    this.draft.set(null);
    if (this.showReset()) {
      this.resetAll.emit();
    } else {
      this.drill.reset();
    }
  }

  protected onDateChange(which: 'from' | 'to', value: string): void {
    const curFrom = this.fromDateInput();
    const curTo = this.toDateInput();
    let from = which === 'from' ? value : curFrom;
    let to = which === 'to' ? value : curTo;

    if (!from && !to) {
      this.clearDates();
      return;
    }
    if (!from) from = to;
    if (!to) to = from;
    if (from > to) {
      if (which === 'from') to = from;
      else from = to;
    }

    const fromMs = Date.parse(`${from}T00:00:00.000Z`);
    const toMs = Date.parse(`${to}T00:00:00.000Z`);
    if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) {
      this.draft.set({ from, to });
      return;
    }
    this.draft.set(null);
    this.drill.zoom(
      new Date(fromMs).toISOString(),
      new Date(toMs + 86_400_000).toISOString(),
    );
  }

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
