// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { HygieneRepository } from '../data/hygiene.repository';
import { WorkflowsRepository } from '../data/workflows.repository';
import type { RetentionPolicies } from '../data/models/hygiene';

export interface HygieneSettingsState {
  saving: boolean;
  error: string | null;
  notice: string | null;
}

export type HygieneSettingsEvent =
  | {
      type: 'retentionSaved';
      workflowId: string;
      runResultsDays: number;
    }
  | { type: 'retentionReset'; workflowId: string }
  | { type: 'patched'; patch: Partial<HygieneSettingsState> };

@Injectable()
export class HygieneSettingsBloc extends Bloc<HygieneSettingsEvent, HygieneSettingsState> {
  private readonly repo = inject(HygieneRepository);
  private readonly workflowsRepo = inject(WorkflowsRepository);
  private readonly rev = signal(0);

  private readonly retentionRes = resource({
    params: () => this.rev(),
    loader: () => this.repo.retention().catch(() => null),
  });

  private readonly workflowsRes = resource({
    loader: () => this.workflowsRepo.workflows().catch(() => []),
  });

  readonly retention = computed<RetentionPolicies | null>(() => this.retentionRes.value() ?? null);
  readonly workflowIds = computed(() => (this.workflowsRes.value() ?? []).map((w) => w.id).sort());

  constructor() {
    super({ saving: false, error: null, notice: null });
  }

  protected reduce(state: HygieneSettingsState, event: HygieneSettingsEvent): HygieneSettingsState {
    if (event.type === 'patched') {
      return { ...state, ...event.patch };
    }
    return state;
  }

  protected override handle(event: HygieneSettingsEvent): void {
    switch (event.type) {
      case 'retentionSaved':
        void this.run(`Retention saved for ${event.workflowId}.`, () =>
          this.repo.saveWorkflowRetention(event.workflowId, event.runResultsDays),
        );
        break;
      case 'retentionReset':
        void this.run(`Retention reset for ${event.workflowId}.`, () =>
          this.repo.deleteWorkflowRetention(event.workflowId),
        );
        break;
    }
  }

  private async run(notice: string, fn: () => Promise<unknown>): Promise<void> {
    this.add({ type: 'patched', patch: { saving: true, error: null, notice: null } });
    try {
      await fn();
      this.rev.update((v) => v + 1);
      this.add({ type: 'patched', patch: { saving: false, notice } });
    } catch {
      this.add({ type: 'patched', patch: { saving: false, error: 'Could not save settings.' } });
    }
  }
}
