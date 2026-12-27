// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { plural } from '../../core/dataset';
import { DrillDimFilter, DrillRange } from './drill-context';
import { DrillBreadcrumbBloc } from './drill-breadcrumb.bloc';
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
 * Sits directly under the top header on every dedicated dashboard. Two lines: when (range, dates, history), then what
 * (the entity picker, any pickers the dashboard projects, and a chip per pick that no picker shows).
 */
@Component({
  selector: 'app-drill-breadcrumb-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [DrillBreadcrumbBloc],
  template: `
    <div class="bar" role="region" aria-label="Dashboard filters and drill-down context">
      <div class="controls">
        @if (showTime()) {
          <div class="seg-group" role="group" aria-label="Time range">
            @if (latestBatch(); as lb) {
              <button
                type="button"
                [class.on]="isLatestBatchActive()"
                [title]="lb.label || 'Latest advancing ingest batch'"
                (click)="latestBatchPick.emit(lb)"
              >
                Latest batch
                @if (rangeTones()['batch']; as tone) {
                  <span class="range-dot" [attr.data-tone]="tone" aria-hidden="true"></span>
                }
              </button>
            }
            @for (r of ranges(); track r) {
              <button
                type="button"
                [class.on]="!isCustomZoom() && activeRange() === r"
                (click)="pickPreset(r)"
              >
                {{ rangeLabel(r) }}
                @if (rangeTones()[r]; as tone) {
                  <span class="range-dot" [attr.data-tone]="tone" aria-hidden="true"></span>
                }
              </button>
            }
          </div>
          <div
            class="date-range"
            [class.active]="isCustomZoom()"
            role="group"
            aria-label="Date range (UTC)"
          >
            <!-- A zoom finer than whole days shows as its own text: date inputs cannot hold hours. -->
            @if (subDayZoomLabel(); as zl) {
              <span class="mono zoom-label">{{ zl }}</span>
            } @else {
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
            }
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

      <!-- What is shown: the pickers first, then a chip for each pick that no picker shows. -->
      @if (showWhat()) {
        <div class="what" aria-label="Active drill-down dimensions">
          @if (entities().length) {
            <label class="entity-pick">
              <select
                class="input small"
                [attr.aria-label]="plural(label()) + ' filter'"
                [value]="bloc.url().entity ?? ''"
                (change)="
                  bloc.add({ type: 'entityPicked', entity: $any($event.target).value || undefined })
                "
              >
                <option value="">
                  All {{ plural(label()).toLowerCase() }} ({{ entityCount() }})
                </option>
                @for (e of options(); track e) {
                  <option [value]="e">{{ e }}</option>
                }
              </select>
            </label>
          }

          @if (showCompare()) {
            <button
              type="button"
              class="btn small"
              [class.primary]="bloc.url().compare"
              (click)="bloc.add({ type: 'compareToggled' })"
            >
              {{ compareLabel() }}
            </button>
          }

          <ng-content />

          @if (!entities().length) {
            @if (bloc.url().entity; as ent) {
              <span class="chip accent mono">
                <span>{{ plural(label()) }}: {{ ent }}</span>
                <button
                  type="button"
                  [attr.aria-label]="'Clear ' + plural(label())"
                  (click)="bloc.add({ type: 'entityPicked' })"
                >
                  ✕
                </button>
              </span>
            }
          }
          @if (workflowChips()) {
            <!-- A few picked workflows get a chip each; more fold into one chip, so the line never grows. -->
            @if (bloc.url().workflows.length <= MAX_WORKFLOW_CHIPS) {
              @for (wf of bloc.url().workflows; track wf) {
                <span class="chip mono">
                  <span>Workflow: {{ wf }}</span>
                  <button
                    type="button"
                    [attr.aria-label]="'Remove workflow ' + wf"
                    (click)="bloc.add({ type: 'workflowRemoved', workflow: wf })"
                  >
                    ✕
                  </button>
                </span>
              }
            } @else {
              <span class="chip" [title]="bloc.url().workflows.join(', ')">
                <span>{{ bloc.url().workflows.length }} workflows</span>
                <button
                  type="button"
                  aria-label="Show all workflows"
                  (click)="bloc.add({ type: 'workflowsCleared' })"
                >
                  ✕
                </button>
              </span>
            }
          }
          @for (flt of bloc.url().filters; track $index; let i = $index) {
            <span class="chip mono">
              <span>{{ formatFilter(flt) }}</span>
              <button
                type="button"
                aria-label="Remove dimension filter"
                (click)="bloc.add({ type: 'filterRemoved', index: i })"
              >
                ✕
              </button>
            </span>
          }
          @if (!showReset() && hasChips()) {
            <button type="button" class="reset-btn" (click)="onReset()">Reset all</button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    /* The scope line: no box, it sits on the page like a toolbar. */
    .bar {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .controls {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }
    .seg-group {
      display: inline-flex;
      padding: 3px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
    }
    .seg-group button {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      border: 0;
      border-radius: var(--r-pill);
      background: transparent;
      padding: 4px 12px;
      font-size: var(--fs-xs);
      font-weight: var(--fw-medium);
      color: var(--fg-2);
      cursor: pointer;
      transition:
        background var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease);
    }
    .range-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .range-dot[data-tone='ok'] {
      background: var(--ok);
    }
    .range-dot[data-tone='warn'] {
      background: var(--warn);
    }
    .range-dot[data-tone='danger'] {
      background: var(--danger);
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
      height: 34px;
      padding: 0 12px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
    }
    .date-range.active {
      border-color: var(--accent);
    }
    .date-in {
      border: 0;
      background: transparent;
      color: var(--fg);
      font-size: var(--fs-xs);
      padding: 2px 2px;
      width: 118px;
      outline: none;
    }
    .date-sep {
      font-size: var(--fs-2xs);
    }
    .date-clear {
      border: 0;
      background: transparent;
      color: var(--fg-2);
      cursor: pointer;
      padding: 0 3px;
      font-size: var(--fs-2xs);
      line-height: 1;
    }
    .date-clear:hover {
      color: var(--fg);
    }
    .zoom-label {
      font-size: var(--fs-xs);
      padding: 0 4px;
    }
    .entity-pick {
      display: inline-flex;
    }
    .entity-pick select {
      min-width: 130px;
      height: 34px;
      /* Room on the right for the arrow. */
      padding: 0 32px 0 14px;
      font-size: var(--fs-xs);
      border-radius: var(--r-pill);
    }
    .what {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--sp-2);
    }
    /* Nothing to pick and nothing picked: no second line. */
    .what:not(:has(*)) {
      display: none;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 8px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-pill);
      background: var(--bg);
      font-size: var(--fs-xs);
    }
    .chip.accent {
      border-color: var(--accent);
      background: var(--accent);
      color: var(--accent-fg);
    }
    .chip button {
      border: 0;
      background: transparent;
      color: inherit;
      opacity: 0.7;
      cursor: pointer;
      padding: 0 2px;
      font-size: var(--fs-2xs);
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
      font-size: var(--fs-xs);
      font-weight: var(--fw-medium);
      color: var(--fg-2);
      cursor: pointer;
      transition:
        background var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease);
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
      font-size: var(--fs-xs);
      cursor: pointer;
      text-decoration: underline;
    }
    .reset-btn:hover {
      color: var(--fg);
    }
  `,
})
export class DrillBreadcrumbBar {
  protected readonly MAX_WORKFLOW_CHIPS = 3;
  protected readonly bloc = inject(DrillBreadcrumbBloc);
  protected readonly plural = plural;

  readonly workspace = input.required<WorkspaceDef>();
  readonly entities = input<readonly string[]>([]);
  /** How many there are when `entities` has only the first ones. */
  readonly entitiesTotal = input(0);
  protected readonly entityCount = computed(() => {
    const shown = this.entities().length;
    return this.entitiesTotal() > shown ? `${shown} of ${this.entitiesTotal()}` : `${shown}`;
  });
  /** The picked one is always there, also when it is not among the first. */
  protected readonly options = computed(() => {
    const picked = this.bloc.url().entity;
    return picked && !this.entities().includes(picked)
      ? [picked, ...this.entities()]
      : this.entities();
  });
  /** What `entities` lists, when it is not the workspace's own entity (a county, a school). */
  readonly entityLabel = input<string | undefined>(undefined);
  protected readonly label = computed(() => this.entityLabel() || this.workspace().entityLabel);
  readonly showTime = input(true);
  /** Off when the dashboard puts its own workflow picker in the bar, which already shows the pick. */
  readonly workflowChips = input(true);
  /** Off where only the time counts: the Look closer panel has its own filters. */
  readonly showWhat = input(true);
  readonly showCompare = input(false);
  readonly compareLabel = input('Compare');
  readonly showHistory = input(false);
  readonly canBack = input(false);
  readonly canForward = input(false);
  readonly showReset = input(false);
  readonly canReset = input(false);
  /** Optional latest advancing ingest batch window shown as a range preset button. */
  readonly latestBatch = input<{ from: string; to: string; label?: string } | null>(null);
  /** Optional subtle status dot per range button ('ok' | 'warn' | 'danger'). */
  readonly rangeTones = input<Partial<Record<DrillRange | 'batch', 'ok' | 'warn' | 'danger'>>>({});

  readonly back = output<void>();
  readonly forward = output<void>();
  readonly resetAll = output<void>();
  readonly latestBatchPick = output<{ from: string; to: string; label?: string }>();

  private readonly draft = computed(() => this.bloc.state().draft);

  protected readonly ranges = computed(() => PRESET_RANGES[this.workspace().preset]);
  protected readonly activeRange = computed(
    () => this.bloc.url().range ?? this.workspace().defaultRange,
  );
  protected readonly bounds = computed(() => this.bloc.bounds(this.workspace().defaultRange));
  protected readonly isCustomZoom = computed(() => !!(this.bloc.url().from && this.bloc.url().to));
  protected readonly isLatestBatchActive = computed(() => {
    const lb = this.latestBatch();
    const u = this.bloc.url();
    return !!(lb && u.from === lb.from && u.to === lb.to);
  });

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
    const s = this.bloc.url();
    if (!s.from || !s.to) return null;
    const isWholeDay = s.from.endsWith('T00:00:00.000Z') && s.to.endsWith('T00:00:00.000Z');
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
    const s = this.bloc.url();
    return !!(s.entity || s.workflows.length || s.filters.length);
  });

  protected pickPreset(range: DrillRange): void {
    this.bloc.add({ type: 'rangePicked', range });
  }

  protected clearDates(): void {
    this.bloc.add({ type: 'datesCleared' });
  }

  protected onBack(): void {
    this.bloc.add({ type: 'draftDropped' });
    this.back.emit();
  }

  protected onForward(): void {
    this.bloc.add({ type: 'draftDropped' });
    this.forward.emit();
  }

  /** A dashboard that shows Reset resets its own state; otherwise the bar resets the scope. */
  protected onReset(): void {
    if (this.showReset()) {
      this.bloc.add({ type: 'draftDropped' });
      this.resetAll.emit();
    } else {
      this.bloc.add({ type: 'resetPressed' });
    }
  }

  protected onDateChange(edited: 'from' | 'to', value: string): void {
    const from = edited === 'from' ? value : this.fromDateInput();
    const to = edited === 'to' ? value : this.toDateInput();
    this.bloc.add({ type: 'datesEdited', from, to, edited });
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
