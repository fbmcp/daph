// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { TracesRepository } from '../data/traces.repository';
import type { ServiceRedMetrics, TraceSummary } from '../data/models/traces';

export interface TracesPageState {
  workspace: string;
  serviceFilter: string;
  statusFilter: string;
  minDurationMs: string;
  query: string;
}

export type TracesPageEvent =
  | { type: 'opened'; workspace: string }
  | { type: 'servicePicked'; service: string }
  | { type: 'statusSet'; status: string }
  | { type: 'minDurationSet'; value: string }
  | { type: 'queryTyped'; q: string }
  | { type: 'refreshed' };

@Injectable()
export class TracesPageBloc extends Bloc<TracesPageEvent, TracesPageState> {
  private readonly repo = inject(TracesRepository);
  private readonly rev = signal(0);

  private readonly servicesRes = resource({
    params: () => {
      const ws = this.state().workspace;
      return ws ? { v: this.rev(), workspace: ws } : undefined;
    },
    loader: ({ params }) => this.repo.services(params.workspace).catch(() => []),
  });

  private readonly tracesRes = resource({
    params: () => {
      const s = this.state();
      const minD = Number(s.minDurationMs);
      return s.workspace
        ? {
            v: this.rev(),
            workspace: s.workspace,
            service: s.serviceFilter || undefined,
            status: s.statusFilter || undefined,
            minDurationMs: Number.isFinite(minD) && minD > 0 ? minD : undefined,
            q: s.query.trim() || undefined,
          }
        : undefined;
    },
    loader: ({ params }) =>
      this.repo
        .traces({
          workspace: params.workspace,
          service: params.service,
          status: params.status,
          minDurationMs: params.minDurationMs,
          q: params.q,
        })
        .catch(() => []),
  });

  readonly services = computed<ServiceRedMetrics[]>(() => this.servicesRes.value() ?? []);
  readonly traces = computed<TraceSummary[]>(() => this.tracesRes.value() ?? []);
  readonly loading = computed(() => this.tracesRes.isLoading());

  constructor() {
    super({ workspace: '', serviceFilter: '', statusFilter: '', minDurationMs: '', query: '' });
  }

  protected reduce(state: TracesPageState, event: TracesPageEvent): TracesPageState {
    switch (event.type) {
      case 'opened':
        return state.workspace === event.workspace ? state : { ...state, workspace: event.workspace };
      case 'servicePicked':
        return { ...state, serviceFilter: state.serviceFilter === event.service ? '' : event.service };
      case 'statusSet':
        return { ...state, statusFilter: event.status };
      case 'minDurationSet':
        return { ...state, minDurationMs: event.value };
      case 'queryTyped':
        return { ...state, query: event.q };
      default:
        return state;
    }
  }

  protected override handle(event: TracesPageEvent): void {
    if (event.type === 'refreshed') this.rev.update((v) => v + 1);
  }
}
