// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  resource,
  signal,
} from '@angular/core';
import { DataService } from '../core/data';
import { DataClock } from '../core/data-clock';
import { newestDataEnd } from '../graphs/view';
import {
  CUSTOM_RANGE,
  customDays,
  customDaysLabel,
  customRange,
  DashboardFilters,
  hasFilters,
  olderData,
  TILE_RANGES,
} from './spec';
import { resolveRange } from './tile-data';
import { WorkflowPicker } from '../ui/workflow-picker';

/**
 * The dashboard's filter bar: one time, workflow or set of workflows, and terminal for every tile that has none of its own
 * (docs/features/dashboards.md). It only reports changes; the page keeps them in the URL.
 */
@Component({
  selector: 'app-filter-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [WorkflowPicker],
  template: `
    <label class="field">
      <span class="faint">Time</span>
      <select class="input small" (change)="pickRange($any($event.target).value)">
        <option value="" [selected]="!custom() && !filters().range">Each tile's own</option>
        @for (r of ranges; track r.range) {
          <option [value]="r.range" [selected]="!custom() && filters().range === r.range">
            {{ r.label }}
          </option>
        }
        <option [value]="CUSTOM" [selected]="custom()">
          {{ customLabel() ?? 'Custom dates…' }}
        </option>
      </select>
    </label>
    @if (custom()) {
      <span class="field dates">
        <input
          class="input small mono"
          type="date"
          aria-label="First day (UTC)"
          [value]="days().from"
          (change)="setDays($any($event.target).value, days().to)"
        />
        <span class="faint">to</span>
        <input
          class="input small mono"
          type="date"
          aria-label="Last day (UTC)"
          [value]="days().to"
          (change)="setDays(days().from, $any($event.target).value)"
        />
        <span class="faint">UTC</span>
      </span>
    }
    <div class="field">
      <span class="faint">Workflows</span>
      <app-workflow-picker
        allLabel="Each tile's own"
        [workflows]="workflowIds()"
        [selected]="filters().workflows ?? []"
        (selectedChange)="setWorkflows($event)"
      />
    </div>
    <label class="field">
      <span class="faint">Source</span>
      <input
        class="input small mono"
        placeholder="All sources"
        [value]="filters().terminal ?? ''"
        (change)="set('terminal', $any($event.target).value.trim())"
        (keydown.enter)="$any($event.target).blur()"
      />
    </label>
    @if (active()) {
      <button class="btn ghost small" (click)="clear()">Clear</button>
    }
    @if (older(); as o) {
      <p class="older">
        <span class="muted">No data in this time. The newest data is from {{ o.label }}.</span>
        <button class="btn small" (click)="setDays(o.from, o.to)">
          Show the 7 days up to {{ o.label }}
        </button>
      </p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
    }
    .field {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
    }
    input {
      width: 130px;
    }
    .dates input {
      width: 140px;
    }
    .older {
      flex-basis: 100%;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      margin: 0;
      font-size: 12.5px;
    }
  `,
})
export class FilterBar {
  readonly filters = input.required<DashboardFilters>();
  /** The whole new filter set. */
  readonly changed = output<DashboardFilters>();

  private readonly data = inject(DataService);
  private readonly clock = inject(DataClock);
  protected readonly ranges = TILE_RANGES;
  protected readonly CUSTOM = CUSTOM_RANGE;
  protected readonly workflows = resource({ loader: () => this.data.workflows() });
  protected readonly workflowIds = computed(() =>
    (this.workflows.value() ?? []).map((w) => w.id).sort((a, b) => a.localeCompare(b)),
  );

  /** "Custom dates…" was picked, and the days typed so far, before both are set. */
  private readonly picking = signal(false);
  private readonly draft = signal({ from: '', to: '' });
  /** The time is two picked days (a fixed from–to), or about to be. */
  protected readonly custom = computed(
    () => this.picking() || (!this.filters().range && !!this.filters().from),
  );
  protected readonly days = computed(() =>
    this.picking() ? this.draft() : customDays(this.filters().from, this.filters().to),
  );

  /** The picked days as text ("29 Nov 2026 – 5 Dec 2026"), so the closed select still says which range it is. */
  protected readonly customLabel = computed(() =>
    customDaysLabel(this.days().from, this.days().to),
  );

  /** Where the newest data of the shown workflow ends, read again when new data arrives. */
  private readonly newest = resource({
    // One workflow: its newest data. A set or none: the newest of all workflows.
    params: () => ({
      wf: this.filters().workflows?.length === 1 ? this.filters().workflows![0] : undefined,
      v: this.data.version(),
    }),
    loader: ({ params }) => newestDataEnd(this.data, params.wf),
  });
  /**
   * When the dashboard's time has no data at all (old logs), the days that have some. Without a time of its own the
   * dashboard's tiles mostly show recent days, so the last 24 hours decide.
   */
  protected readonly older = computed(() => {
    const end = this.newest.value();
    if (end === undefined || this.custom()) return null;
    const from = resolveRange({ range: this.filters().range || 'last_24h' }, this.clock.at()).from;
    return olderData(end, from, 7);
  });

  protected active(): boolean {
    return hasFilters(this.filters()) || this.picking();
  }

  protected setWorkflows(list: string[]): void {
    this.changed.emit({ ...this.filters(), workflows: list.length ? list : undefined });
  }

  protected set(key: Exclude<keyof DashboardFilters, 'workflows'>, value: string): void {
    this.changed.emit({ ...this.filters(), [key]: value || undefined });
  }

  protected pickRange(value: string): void {
    if (value === CUSTOM_RANGE) {
      // Start from the days the dashboard shows now, so one changed day is enough.
      const r = resolveRange({ range: this.filters().range || 'last_7d' }, this.clock.at());
      const d = customDays(
        new Date(r.from * 1000).toISOString(),
        new Date(r.to * 1000).toISOString(),
      );
      this.picking.set(true);
      this.setDays(d.from, d.to);
      return;
    }
    this.picking.set(false);
    this.changed.emit({
      ...this.filters(),
      range: value || undefined,
      from: undefined,
      to: undefined,
    });
  }

  /** Two UTC days, both included. Waits until both are set and in order. */
  protected setDays(from: string, to: string): void {
    this.draft.set({ from, to });
    const r = customRange(from, to);
    if (!r) return;
    this.picking.set(false);
    this.changed.emit({ ...this.filters(), range: undefined, ...r });
  }

  protected clear(): void {
    this.picking.set(false);
    this.changed.emit({});
  }
}
