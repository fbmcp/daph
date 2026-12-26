// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { Me } from '../core/me';
import { AlertsRepository } from '../data/alerts.repository';
import type { AlertInstance, AlertWorkspaceSummary } from '../data/models/alerts';

export interface AlertsListState {
  workspace: string;
  stateFilter: string;
  severityFilter: string;
  query: string;
  busyId: string | null;
  error: string | null;
}

export type AlertsListEvent =
  | { type: 'opened'; workspace: string }
  | { type: 'stateFilterSet'; state: string }
  | { type: 'severityFilterSet'; severity: string }
  | { type: 'queryTyped'; q: string }
  | { type: 'refreshed' }
  | { type: 'acknowledged'; id: string }
  | { type: 'resolved'; id: string }
  | { type: 'silenced'; alert: AlertInstance; hours: number }
  | { type: 'patched'; patch: Partial<AlertsListState> };

@Injectable()
export class AlertsListBloc extends Bloc<AlertsListEvent, AlertsListState> {
  private readonly repo = inject(AlertsRepository);
  private readonly me = inject(Me, { optional: true });
  private readonly rev = signal(0);

  readonly canAct = computed(() => this.me?.canChangeWorkflows() ?? false);

  private readonly listRes = resource({
    params: () => {
      const s = this.state();
      return s.workspace
        ? {
            v: this.rev(),
            workspace: s.workspace,
            state: s.stateFilter || undefined,
            severity: s.severityFilter || undefined,
            q: s.query.trim() || undefined,
          }
        : undefined;
    },
    loader: ({ params }) =>
      this.repo
        .list({
          workspace: params.workspace,
          state: params.state,
          severity: params.severity,
          q: params.q,
        })
        .catch(() => []),
  });

  private readonly summaryRes = resource({
    params: () => {
      const ws = this.state().workspace;
      return ws ? { v: this.rev(), workspace: ws } : undefined;
    },
    loader: ({ params }) =>
      this.repo
        .summary(params.workspace, true)
        .then((list) => list[0] ?? null)
        .catch(() => null),
  });

  readonly alerts = computed<AlertInstance[]>(() => this.listRes.value() ?? []);
  readonly loading = computed(() => this.listRes.isLoading());
  readonly summary = computed<AlertWorkspaceSummary | null>(() => this.summaryRes.value() ?? null);

  constructor() {
    super({
      workspace: '',
      stateFilter: '',
      severityFilter: '',
      query: '',
      busyId: null,
      error: null,
    });
  }

  protected reduce(state: AlertsListState, event: AlertsListEvent): AlertsListState {
    switch (event.type) {
      case 'opened':
        return state.workspace === event.workspace
          ? state
          : { ...state, workspace: event.workspace, error: null };
      case 'stateFilterSet':
        return { ...state, stateFilter: event.state };
      case 'severityFilterSet':
        return { ...state, severityFilter: event.severity };
      case 'queryTyped':
        return { ...state, query: event.q };
      case 'patched':
        return { ...state, ...event.patch };
      default:
        return state;
    }
  }

  protected override handle(event: AlertsListEvent): void {
    switch (event.type) {
      case 'refreshed':
        this.rev.update((v) => v + 1);
        break;
      case 'acknowledged':
        void this.runAction(event.id, () => this.repo.acknowledge(event.id));
        break;
      case 'resolved':
        void this.runAction(event.id, () => this.repo.resolve(event.id));
        break;
      case 'silenced': {
        const now = new Date();
        const ends = new Date(now.getTime() + event.hours * 3_600_000);
        void this.runAction(event.alert.id, () =>
          this.repo.createSilence({
            workspace: event.alert.workspace,
            workflowIds: event.alert.workflowId ? [event.alert.workflowId] : null,
            entities: event.alert.entity ? [event.alert.entity] : null,
            ruleNames: [event.alert.signalKey],
            comment: `Silenced for ${event.hours}h from Alerts console`,
            startsAt: now.toISOString(),
            endsAt: ends.toISOString(),
          }),
        );
        break;
      }
    }
  }

  private async runAction(id: string, fn: () => Promise<unknown>): Promise<void> {
    this.patch({ busyId: id, error: null });
    try {
      await fn();
      this.rev.update((v) => v + 1);
    } catch {
      this.patch({ error: 'Could not update alert. Please try again.' });
    } finally {
      this.patch({ busyId: null });
    }
  }

  private patch(part: Partial<AlertsListState>): void {
    this.add({ type: 'patched', patch: part });
  }
}
