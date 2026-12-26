// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { TracesRepository } from '../data/traces.repository';
import type { TraceDetail, TraceSpan } from '../data/models/traces';

export interface TraceDetailState {
  traceId: string;
  selectedSpan: TraceSpan | null;
}

export type TraceDetailEvent =
  | { type: 'opened'; traceId: string }
  | { type: 'spanPicked'; span: TraceSpan };

@Injectable()
export class TraceDetailBloc extends Bloc<TraceDetailEvent, TraceDetailState> {
  private readonly repo = inject(TracesRepository);

  private readonly detailRes = resource({
    params: () => this.state().traceId || undefined,
    loader: ({ params }) => this.repo.trace(params).catch(() => null),
  });

  readonly detail = computed<TraceDetail | null>(() => this.detailRes.value() ?? null);
  readonly loading = computed(() => this.detailRes.isLoading());

  constructor() {
    super({ traceId: '', selectedSpan: null });
  }

  protected reduce(state: TraceDetailState, event: TraceDetailEvent): TraceDetailState {
    if (event.type === 'opened') {
      return state.traceId === event.traceId ? state : { traceId: event.traceId, selectedSpan: null };
    }
    if (event.type === 'spanPicked') {
      return { ...state, selectedSpan: event.span };
    }
    return state;
  }
}
