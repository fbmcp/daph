// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Subject } from 'rxjs';
import { Bloc } from '../core/bloc/bloc';
import { DataClock } from '../core/data-clock';
import { AnalyticsRepository } from '../data/analytics.repository';
import { RequestCache } from '../data/request-cache';
import { withRows } from '../core/dataset';
import { WorkflowsRepository } from '../data/workflows.repository';
import { newestDataEnd } from '../graphs/view';
import {
  CUSTOM_RANGE,
  customDays,
  customDaysLabel,
  customRange,
  DashboardFilters,
  hasFilters,
  olderData,
} from './spec';
import { resolveRange } from './tile-data';

export interface FilterBarState {
  filters: DashboardFilters;
  /** "Custom dates…" was picked, and the days typed so far, before both are set. */
  picking: boolean;
  draft: { from: string; to: string };
}

export type FilterBarEvent =
  | { type: 'opened'; filters: DashboardFilters }
  | { type: 'workflowsPicked'; workflows: string[] }
  | { type: 'terminalSet'; terminal: string }
  | { type: 'rangePicked'; range: string; at: number }
  /** Two UTC days, both included. */
  | { type: 'daysSet'; from: string; to: string }
  | { type: 'cleared' };

@Injectable()
export class FilterBarBloc extends Bloc<FilterBarEvent, FilterBarState> {
  private readonly workflowsRepo = inject(WorkflowsRepository);
  private readonly requestCache = inject(RequestCache);
  private readonly analyticsRepo = inject(AnalyticsRepository);
  private readonly clock = inject(DataClock);

  /** The whole new filter set, each time the user changes it. */
  readonly changes = new Subject<DashboardFilters>();

  readonly filters = computed(() => this.state().filters);
  private readonly workflows = resource({ loader: () => this.workflowsRepo.workflows() });
  readonly workflowIds = computed(() =>
    withRows(this.workflows.value() ?? [])
      .map((w) => w.id)
      .sort((a, b) => a.localeCompare(b)),
  );
  /** The time is two picked days (a fixed from–to), or about to be. */
  readonly custom = computed(
    () => this.state().picking || (!this.filters().range && !!this.filters().from),
  );
  readonly days = computed(() =>
    this.state().picking ? this.state().draft : customDays(this.filters().from, this.filters().to),
  );
  /** The picked days as text ("29 Nov 2026 – 5 Dec 2026"), so the closed select still says which range it is. */
  readonly customLabel = computed(() => customDaysLabel(this.days().from, this.days().to));
  readonly active = computed(() => hasFilters(this.filters()) || this.state().picking);

  /** Where the newest data of the shown workflow ends, read again when new data arrives. */
  private readonly newest = resource({
    // One workflow: its newest data. A set or none: the newest of all workflows.
    params: () => ({
      wf: this.filters().workflows?.length === 1 ? this.filters().workflows![0] : undefined,
      v: this.requestCache.version(),
    }),
    loader: ({ params }) => newestDataEnd(this.analyticsRepo, params.wf),
  });
  /**
   * When the dashboard's time has no data at all (old logs), the days that have some. Without a time of its own the
   * dashboard's tiles mostly show recent days, so the last 24 hours decide.
   */
  readonly older = computed(() => {
    const end = this.newest.value();
    if (end === undefined || this.custom()) return null;
    const from = resolveRange({ range: this.filters().range || 'last_24h' }, this.clock.at()).from;
    return olderData(end, from, 7);
  });

  constructor() {
    super({ filters: {}, picking: false, draft: { from: '', to: '' } });
  }

  protected reduce(state: FilterBarState, event: FilterBarEvent): FilterBarState {
    switch (event.type) {
      case 'opened':
        return event.filters === state.filters ? state : { ...state, filters: event.filters };
      case 'daysSet': {
        // Waits until both days are set and in order.
        const draft = { from: event.from, to: event.to };
        return { ...state, draft, picking: state.picking && !customRange(event.from, event.to) };
      }
      case 'rangePicked': {
        if (event.range !== CUSTOM_RANGE) return { ...state, picking: false };
        // Start from the days the dashboard shows now, so one changed day is enough.
        const r = resolveRange({ range: state.filters.range || 'last_7d' }, event.at);
        const draft = customDays(
          new Date(r.from * 1000).toISOString(),
          new Date(r.to * 1000).toISOString(),
        );
        return { ...state, draft, picking: true };
      }
      case 'cleared':
        return { ...state, picking: false };
      default:
        return state;
    }
  }

  protected override handle(event: FilterBarEvent, state: FilterBarState): void {
    const filters = state.filters;
    switch (event.type) {
      case 'workflowsPicked': {
        const workflows = event.workflows.length ? event.workflows : undefined;
        this.changes.next({ ...filters, workflows });
        break;
      }
      case 'terminalSet':
        this.changes.next({ ...filters, terminal: event.terminal || undefined });
        break;
      case 'rangePicked':
        if (event.range === CUSTOM_RANGE) {
          this.add({ type: 'daysSet', ...state.draft });
        } else {
          const range = event.range || undefined;
          this.changes.next({ ...filters, range, from: undefined, to: undefined });
        }
        break;
      case 'daysSet': {
        const r = customRange(event.from, event.to);
        if (r) this.changes.next({ ...filters, range: undefined, ...r });
        break;
      }
      case 'cleared':
        this.changes.next({});
        break;
    }
  }
}
