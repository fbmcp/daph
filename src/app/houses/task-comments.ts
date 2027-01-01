// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What was agreed about a task, between the owner and whoever helps.

import { ChangeDetectionStrategy, Component, inject, input, OnInit } from '@angular/core';
import type { TaskComment } from '../data/models/team';
import { CommentSide, TaskCommentsBloc } from './task-comments.bloc';

const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

@Component({
  selector: 'app-task-comments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [TaskCommentsBloc],
  template: `
    @if (bloc.list.hasValue()) {
      @for (c of bloc.list.value(); track c.id) {
        <p class="comment">
          <span class="faint">{{ who(c) }} · {{ time(c.writtenAt) }}</span>
          <span class="text">{{ c.text }}</span>
        </p>
      } @empty {
        <p class="muted">No comments yet.</p>
      }
    } @else if (bloc.list.error()) {
      <p class="bad" role="alert">The comments could not be loaded.</p>
    } @else {
      <div class="skeleton" style="height: 32px"></div>
    }
    <form (submit)="$event.preventDefault(); bloc.add({ type: 'sendPressed' })">
      <input
        class="input"
        aria-label="Your comment"
        placeholder="Write a comment"
        maxlength="2000"
        [value]="bloc.state().text"
        (input)="bloc.add({ type: 'typed', text: $any($event.target).value })"
      />
      <button
        type="submit"
        class="btn small"
        [disabled]="bloc.state().busy || !bloc.state().text.trim()"
      >
        Add
      </button>
    </form>
    @if (bloc.state().problem; as p) {
      <p class="bad" role="alert">{{ p }}</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--sp-2);
      padding: var(--sp-3);
      border-radius: var(--r-sm);
      background: var(--hover);
    }
    p {
      margin: 0;
    }
    .comment {
      display: grid;
      gap: 2px;
    }
    .comment .faint {
      font-size: var(--fs-xs);
    }
    .text {
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    form {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
    }
    .input {
      flex: 1;
    }
    .bad {
      color: var(--danger);
    }
  `,
})
export class TaskComments implements OnInit {
  protected readonly bloc = inject(TaskCommentsBloc);

  readonly houseId = input.required<string>();
  readonly taskId = input.required<string>();
  /** Whether the user owns the house or helps with it: each has calls of their own. */
  readonly side = input.required<CommentSide>();

  protected readonly time = time;

  ngOnInit(): void {
    const task = { houseId: this.houseId(), taskId: this.taskId(), side: this.side() };
    this.bloc.add({ type: 'opened', task });
  }

  protected who(c: TaskComment): string {
    return c.yours ? 'You' : (c.author ?? 'Someone else who helps');
  }
}
