// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { httpStatus } from '../data/problem';
import { WorkflowsRepository } from '../data/workflows.repository';

export interface SourceState {
  workflowId: string | null;
  busy: boolean;
  message: { kind: 'ok' | 'error'; text: string } | null;
}

export type SourceEvent =
  | { type: 'opened'; workflowId: string }
  | { type: 'refreshPressed' }
  | { type: 'resetConfirmed' }
  | { type: 'resetEnded'; message: { kind: 'ok' | 'error'; text: string } };

/** Where the reads of an API or a database stand: the stored position and who reads now. */
@Injectable()
export class WorkflowSourceBloc extends Bloc<SourceEvent, SourceState> {
  private readonly repo = inject(WorkflowsRepository);

  private readonly workflowId = computed(() => this.state().workflowId ?? undefined);

  /** Null before the first read. */
  readonly stored = resource({
    params: () => this.workflowId(),
    loader: ({ params }) => this.repo.sourceState(params),
  });

  constructor() {
    super({ workflowId: null, busy: false, message: null });
  }

  protected reduce(state: SourceState, event: SourceEvent): SourceState {
    switch (event.type) {
      case 'opened':
        return state.workflowId === event.workflowId
          ? state
          : { workflowId: event.workflowId, busy: false, message: null };
      case 'refreshPressed':
        return { ...state, message: null };
      case 'resetConfirmed':
        return { ...state, busy: true, message: null };
      case 'resetEnded':
        return { ...state, busy: false, message: event.message };
    }
  }

  protected override handle(event: SourceEvent, state: SourceState): void {
    if (event.type === 'refreshPressed') this.stored.reload();
    else if (event.type === 'resetConfirmed') void this.reset(state.workflowId!);
  }

  private async reset(workflowId: string): Promise<void> {
    let message: SourceState['message'];
    try {
      await this.repo.resetSourceCursor(workflowId);
      message = { kind: 'ok', text: 'Done. The next run reads the whole source.' };
    } catch (e) {
      const status = httpStatus(e);
      message = {
        kind: 'error',
        text:
          status === 409
            ? 'A run is reading the source now. Try again when it has ended.'
            : status === 404
              ? 'There is no position to forget: the next run reads the whole source.'
              : status === 403
                ? 'Only operators can do this.'
                : 'The position could not be forgotten.',
      };
    }
    this.add({ type: 'resetEnded', message });
    this.stored.reload();
  }
}
