// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { httpStatus } from '../data/problem';
import { WorkflowsRepository } from '../data/workflows.repository';
import { Thresholds, thresholdOverrides } from '../overview/attention';

export interface ThresholdsState {
  workflowId: string | null;
  /** What the fields show: only the values this workflow overrides. */
  draft: Partial<Thresholds>;
  saving: boolean;
  message: { kind: 'ok' | 'error'; text: string } | null;
}

export type ThresholdsEvent =
  | { type: 'opened'; workflowId: string }
  | { type: 'loaded'; draft: Partial<Thresholds> }
  | { type: 'typed'; key: keyof Thresholds; raw: string }
  | { type: 'resetPressed' }
  | { type: 'savePressed' }
  | { type: 'saveEnded'; message: { kind: 'ok' | 'error'; text: string } };

@Injectable()
export class ThresholdsBloc extends Bloc<ThresholdsEvent, ThresholdsState> {
  private readonly repo = inject(WorkflowsRepository);

  private readonly workflowId = computed(() => this.state().workflowId ?? undefined);

  readonly stored = resource({
    params: () => this.workflowId(),
    loader: async ({ params }) => {
      const own =
        (await this.repo.workflows(true)).find((w) => w.id === params)?.thresholds ?? null;
      this.add({ type: 'loaded', draft: thresholdOverrides(own) });
      return own;
    },
  });

  constructor() {
    super({ workflowId: null, draft: {}, saving: false, message: null });
  }

  protected reduce(state: ThresholdsState, event: ThresholdsEvent): ThresholdsState {
    switch (event.type) {
      case 'opened':
        return state.workflowId === event.workflowId
          ? state
          : { workflowId: event.workflowId, draft: {}, saving: false, message: null };
      case 'loaded':
        return { ...state, draft: event.draft };
      case 'typed': {
        const draft = { ...state.draft };
        const n = Number(event.raw);
        if (event.raw.trim() === '' || !Number.isFinite(n)) delete draft[event.key];
        else draft[event.key] = n;
        return { ...state, draft };
      }
      case 'resetPressed':
        return { ...state, draft: {}, saving: true, message: null };
      case 'savePressed':
        return { ...state, saving: true, message: null };
      case 'saveEnded':
        return { ...state, saving: false, message: event.message };
    }
  }

  protected override handle(event: ThresholdsEvent, state: ThresholdsState): void {
    if (event.type === 'savePressed' || event.type === 'resetPressed') void this.save(state);
  }

  private async save({ workflowId, draft }: ThresholdsState): Promise<void> {
    try {
      await this.repo.storeThresholds(workflowId!, { ...draft });
      const text = 'Saved. The Overview uses them from now on.';
      this.add({ type: 'saveEnded', message: { kind: 'ok', text } });
    } catch (e) {
      const status = httpStatus(e);
      const text =
        status === 403
          ? 'Only operators can change thresholds.'
          : status === 400
            ? 'A value is out of range: ratios start at 1, counts at 0.'
            : 'The thresholds could not be saved.';
      this.add({ type: 'saveEnded', message: { kind: 'error', text } });
    }
  }
}
