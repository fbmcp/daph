// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnChanges,
} from '@angular/core';
import { relativeTime } from './format';
import { WorkflowSourceBloc } from './workflow-source.bloc';

/**
 * Where the reads of a source workflow stand, and starting over. The position itself is not shown: it is the
 * library's own token, and may hold record ids.
 */
@Component({
  selector: 'app-workflow-source',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [WorkflowSourceBloc],
  template: `
    <div class="panel-head">
      <h2>Source</h2>
      <button class="btn ghost small" type="button" (click)="refresh()">Refresh</button>
    </div>
    <div class="body">
      @if (stored.error()) {
        <div class="error-box">The state of the source could not be loaded.</div>
      } @else if (stored.hasValue()) {
        @let s = stored.value();
        @if (s?.leaseRunId) {
          <p>
            Being read now by <span class="mono">{{ s?.leaseAgentId }}</span>.
          </p>
        }
        @if (s?.cursor) {
          <p>
            Last complete read:
            <span class="mono">{{ ago(s?.savedAt ?? '') }}</span>, by
            <span class="mono">{{ s?.cursorAgentId }}</span>. The next run reads only newer ones.
          </p>
          <button class="btn" type="button" [disabled]="busy()" (click)="reset()">
            Read everything again
          </button>
        } @else {
          <p class="muted">No position is stored: the next run reads the whole source.</p>
        }
      } @else {
        <div class="skeleton" style="height: 40px"></div>
      }
      @if (message(); as m) {
        <div [class]="m.kind === 'ok' ? 'muted' : 'error-box'">{{ m.text }}</div>
      }
    </div>
  `,
  styles: `
    .body {
      display: grid;
      gap: 10px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--line);
    }
    p {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .btn {
      justify-self: start;
    }
  `,
})
export class WorkflowSource implements OnChanges {
  readonly workflowId = input.required<string>();

  private readonly bloc = inject(WorkflowSourceBloc);
  protected readonly ago = relativeTime;
  protected readonly stored = this.bloc.stored;
  protected readonly busy = computed(() => this.bloc.state().busy);
  protected readonly message = computed(() => this.bloc.state().message);

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workflowId: this.workflowId() });
  }

  protected refresh(): void {
    this.bloc.add({ type: 'refreshPressed' });
  }

  protected reset(): void {
    if (
      confirm(
        'Read the whole source again? The next run stores every record once more, next to the rows already stored.',
      )
    )
      this.bloc.add({ type: 'resetConfirmed' });
  }
}
