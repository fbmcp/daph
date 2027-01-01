// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { AssignedRepository } from '../data/assigned.repository';
import { houseProblem } from '../data/houses.repository';
import { TeamRepository } from '../data/team.repository';

export type CommentSide = 'owner' | 'helper';

interface CommentedTask {
  houseId: string;
  taskId: string;
  side: CommentSide;
}

export interface TaskCommentsState {
  task: CommentedTask | null;
  /** What is being written. */
  text: string;
  busy: boolean;
  problem: string | null;
}

export type TaskCommentsEvent =
  | { type: 'opened'; task: CommentedTask }
  | { type: 'typed'; text: string }
  | { type: 'sendPressed' }
  | { type: 'sent' }
  | { type: 'failed'; problem: string };

/** The comments of one task. */
@Injectable()
export class TaskCommentsBloc extends Bloc<TaskCommentsEvent, TaskCommentsState> {
  private readonly team = inject(TeamRepository);
  private readonly assigned = inject(AssignedRepository);

  readonly list = resource({
    params: () => this.state().task ?? undefined,
    loader: ({ params: { houseId, taskId, side } }) =>
      side === 'owner' ? this.team.comments(houseId, taskId) : this.assigned.comments(taskId),
  });

  constructor() {
    super({ task: null, text: '', busy: false, problem: null });
  }

  protected reduce(state: TaskCommentsState, event: TaskCommentsEvent): TaskCommentsState {
    switch (event.type) {
      case 'opened':
        return { ...state, task: event.task };
      case 'typed':
        return { ...state, text: event.text, problem: null };
      case 'sendPressed':
        return state.busy || !state.text.trim() ? state : { ...state, busy: true, problem: null };
      case 'sent':
        return { ...state, text: '', busy: false };
      case 'failed':
        return { ...state, busy: false, problem: event.problem };
    }
  }

  override add(event: TaskCommentsEvent): void {
    // One at a time, so pressing twice writes one comment.
    if (event.type === 'sendPressed' && this.state().busy) return;
    super.add(event);
  }

  protected override handle(event: TaskCommentsEvent, state: TaskCommentsState): void {
    if (event.type === 'sendPressed' && state.busy && state.task)
      void this.send(state.task, state.text.trim());
    if (event.type === 'sent') this.list.reload();
  }

  private async send({ houseId, taskId, side }: CommentedTask, text: string): Promise<void> {
    try {
      await (side === 'owner'
        ? this.team.comment(houseId, taskId, text)
        : this.assigned.comment(taskId, text));
      this.add({ type: 'sent' });
    } catch (e) {
      this.add({ type: 'failed', problem: houseProblem(e, 'It could not be saved') });
    }
  }
}
