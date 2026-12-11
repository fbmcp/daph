// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { outputFromObservable } from '@angular/core/rxjs-interop';
import { DataClock } from '../core/data-clock';
import { WorkflowPicker } from '../workflow-picker/workflow-picker';
import { FilterBarBloc } from './filter-bar.bloc';
import { CUSTOM_RANGE, DashboardFilters, TILE_RANGES } from './spec';

/**
 * The dashboard's filter bar: one time, workflow or set of workflows, and terminal for every tile that has none of its own
 * It only reports changes; the page keeps them in the URL.
 */
@Component({
  selector: 'app-filter-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FilterBarBloc],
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
          (change)="bloc.add({ type: 'daysSet', from: $any($event.target).value, to: days().to })"
        />
        <span class="faint">to</span>
        <input
          class="input small mono"
          type="date"
          aria-label="Last day (UTC)"
          [value]="days().to"
          (change)="bloc.add({ type: 'daysSet', from: days().from, to: $any($event.target).value })"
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
        (selectedChange)="bloc.add({ type: 'workflowsPicked', workflows: $event })"
      />
    </div>
    <label class="field">
      <span class="faint">Source</span>
      <input
        class="input small mono"
        placeholder="All sources"
        [value]="filters().terminal ?? ''"
        (change)="bloc.add({ type: 'terminalSet', terminal: $any($event.target).value.trim() })"
        (keydown.enter)="$any($event.target).blur()"
      />
    </label>
    @if (active()) {
      <button class="btn ghost small" (click)="bloc.add({ type: 'cleared' })">Clear</button>
    }
    @if (older(); as o) {
      <p class="older">
        <span class="muted">No data in this time. The newest data is from {{ o.label }}.</span>
        <button class="btn small" (click)="bloc.add({ type: 'daysSet', from: o.from, to: o.to })">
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
      font-size: var(--fs-sm);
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
      font-size: var(--fs-sm);
    }
  `,
})
export class FilterBar implements OnChanges {
  protected readonly bloc = inject(FilterBarBloc);
  private readonly clock = inject(DataClock);

  readonly filters = input.required<DashboardFilters>();
  /** The whole new filter set. */
  readonly changed = outputFromObservable(this.bloc.changes);

  protected readonly ranges = TILE_RANGES;
  protected readonly CUSTOM = CUSTOM_RANGE;
  protected readonly workflowIds = this.bloc.workflowIds;
  protected readonly custom = this.bloc.custom;
  protected readonly days = this.bloc.days;
  protected readonly customLabel = this.bloc.customLabel;
  protected readonly older = this.bloc.older;
  protected readonly active = this.bloc.active;

  protected pickRange(range: string): void {
    this.bloc.add({ type: 'rangePicked', range, at: this.clock.at() });
  }

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', filters: this.filters() });
  }
}
