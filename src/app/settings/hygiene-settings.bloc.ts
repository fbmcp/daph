// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { Me } from '../core/me';
import { HygieneRepository } from '../data/hygiene.repository';
import { WorkflowsRepository } from '../data/workflows.repository';
import type {
  CustomRedactionRule,
  HygieneSettings,
  RetentionPolicies,
  SaveHygieneSettingsInput,
  TestHygieneResult,
} from '../data/models/hygiene';

export type HygieneTab = 'scrubbing' | 'retention';

export interface HygieneSettingsState {
  tab: HygieneTab;
  saving: boolean;
  error: string | null;
  notice: string | null;
  testResult: TestHygieneResult | null;
}

export type HygieneSettingsEvent =
  | { type: 'tabSet'; tab: HygieneTab }
  | { type: 'hygieneSaved'; input: SaveHygieneSettingsInput }
  | { type: 'redactionTested'; sample: string; input: SaveHygieneSettingsInput }
  | {
      type: 'retentionSaved';
      workflowId: string;
      hotRowsDays: number;
      warmSummariesDays: number;
      runResultsDays: number;
    }
  | { type: 'retentionReset'; workflowId: string }
  | { type: 'patched'; patch: Partial<HygieneSettingsState> };

@Injectable()
export class HygieneSettingsBloc extends Bloc<HygieneSettingsEvent, HygieneSettingsState> {
  private readonly repo = inject(HygieneRepository);
  private readonly workflowsRepo = inject(WorkflowsRepository);
  private readonly me = inject(Me, { optional: true });
  private readonly rev = signal(0);

  readonly isAdmin = computed(() => this.me?.isAdmin() ?? false);

  private readonly hygieneRes = resource({
    params: () => this.rev(),
    loader: () => this.repo.hygiene().catch(() => null),
  });

  private readonly retentionRes = resource({
    params: () => this.rev(),
    loader: () => this.repo.retention().catch(() => null),
  });

  private readonly workflowsRes = resource({
    loader: () => this.workflowsRepo.workflows().catch(() => []),
  });

  readonly hygiene = computed<HygieneSettings | null>(() => this.hygieneRes.value() ?? null);
  readonly retention = computed<RetentionPolicies | null>(() => this.retentionRes.value() ?? null);
  readonly workflowIds = computed(() => (this.workflowsRes.value() ?? []).map((w) => w.id).sort());

  constructor() {
    super({ tab: 'scrubbing', saving: false, error: null, notice: null, testResult: null });
  }

  protected reduce(state: HygieneSettingsState, event: HygieneSettingsEvent): HygieneSettingsState {
    if (event.type === 'tabSet') {
      return { ...state, tab: event.tab, error: null, notice: null };
    }
    if (event.type === 'patched') {
      return { ...state, ...event.patch };
    }
    return state;
  }

  protected override handle(event: HygieneSettingsEvent): void {
    switch (event.type) {
      case 'hygieneSaved':
        void this.run('Scrubbing settings saved.', () =>
          this.repo.saveHygiene(event.input, this.hygiene()?.eTag),
        );
        break;
      case 'redactionTested':
        void this.runTest(event.sample, event.input);
        break;
      case 'retentionSaved':
        void this.run(`Retention saved for ${event.workflowId}.`, () =>
          this.repo.saveWorkflowRetention(
            event.workflowId,
            event.hotRowsDays,
            event.warmSummariesDays,
            event.runResultsDays,
          ),
        );
        break;
      case 'retentionReset':
        void this.run(`Retention reset for ${event.workflowId}.`, () =>
          this.repo.deleteWorkflowRetention(event.workflowId),
        );
        break;
    }
  }

  private async runTest(sample: string, input: SaveHygieneSettingsInput): Promise<void> {
    this.add({ type: 'patched', patch: { saving: true, error: null, testResult: null } });
    try {
      const testResult = await this.repo.testRedaction(sample, input);
      this.add({ type: 'patched', patch: { saving: false, testResult } });
    } catch {
      this.add({
        type: 'patched',
        patch: { saving: false, error: 'Could not run redaction test.' },
      });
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

  addCustomRule(
    current: HygieneSettings,
    name: string,
    pattern: string,
    replacement: string,
  ): SaveHygieneSettingsInput {
    const next: CustomRedactionRule[] = [
      ...current.customRules,
      {
        id: 'r_' + Math.random().toString(36).slice(2, 8),
        name: name.trim(),
        pattern: pattern.trim(),
        replacement: replacement.trim() || null,
        enabled: true,
      },
    ];
    return {
      enabled: current.enabled,
      mode: current.mode,
      detectors: { ...current.detectors },
      customRules: next,
    };
  }
}
