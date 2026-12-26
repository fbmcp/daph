// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { Me } from '../core/me';
import { AlertsRepository } from '../data/alerts.repository';
import type { AlertDetail } from '../data/models/alerts';

export interface AlertDetailState {
  alertId: string;
  busy: boolean;
  error: string | null;
}

export type AlertDetailEvent =
  | { type: 'opened'; alertId: string }
  | { type: 'acknowledged'; note?: string }
  | { type: 'resolved'; note?: string }
  | { type: 'silenced'; hours: number }
  | { type: 'patched'; patch: Partial<AlertDetailState> };

@Injectable()
export class AlertDetailBloc extends Bloc<AlertDetailEvent, AlertDetailState> {
  private readonly repo = inject(AlertsRepository);
  private readonly me = inject(Me, { optional: true });
  private readonly rev = signal(0);

  readonly canAct = computed(() => this.me?.canChangeWorkflows() ?? false);

  private readonly detailRes = resource({
    params: () => {
      const id = this.state().alertId;
      return id ? { v: this.rev(), id } : undefined;
    },
    loader: ({ params }) => this.repo.get(params.id).catch(() => null),
  });

  readonly detail = computed<AlertDetail | null>(() => this.detailRes.value() ?? null);
  readonly loading = computed(() => this.detailRes.isLoading());

  constructor() {
    super({ alertId: '', busy: false, error: null });
  }

  protected reduce(state: AlertDetailState, event: AlertDetailEvent): AlertDetailState {
    if (event.type === 'opened') {
      return state.alertId === event.alertId
        ? state
        : { alertId: event.alertId, busy: false, error: null };
    }
    if (event.type === 'patched') {
      return { ...state, ...event.patch };
    }
    return state;
  }

  protected override handle(event: AlertDetailEvent): void {
    const d = this.detail();
    if (!d) return;
    switch (event.type) {
      case 'acknowledged':
        void this.run(() => this.repo.acknowledge(d.alert.id, event.note));
        break;
      case 'resolved':
        void this.run(() => this.repo.resolve(d.alert.id, event.note));
        break;
      case 'silenced': {
        const now = new Date();
        const ends = new Date(now.getTime() + event.hours * 3_600_000);
        void this.run(() =>
          this.repo.createSilence({
            workspace: d.alert.workspace,
            workflowIds: d.alert.workflowId ? [d.alert.workflowId] : null,
            entities: d.alert.entity ? [d.alert.entity] : null,
            ruleNames: [d.alert.signalKey],
            comment: `Silenced for ${event.hours}h from alert detail`,
            startsAt: now.toISOString(),
            endsAt: ends.toISOString(),
          }),
        );
        break;
      }
    }
  }

  private async run(fn: () => Promise<unknown>): Promise<void> {
    this.add({ type: 'patched', patch: { busy: true, error: null } });
    try {
      await fn();
      this.rev.update((v) => v + 1);
    } catch {
      this.add({
        type: 'patched',
        patch: { busy: false, error: 'Action failed. Please try again.' },
      });
      return;
    }
    this.add({ type: 'patched', patch: { busy: false } });
  }
}
