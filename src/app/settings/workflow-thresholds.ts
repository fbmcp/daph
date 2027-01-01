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
import { THRESHOLD_FIELDS, Thresholds } from '../overview/attention';
import { DetectionSettings } from '../core/detection-settings';
import { ThresholdsBloc } from './workflow-thresholds.bloc';

/**
 * The anomaly thresholds of one workflow (the Overview's "needs attention"). Empty fields use the portal-wide values, so only
 * what a workflow needs differently is stored.
 */
@Component({
  selector: 'app-workflow-thresholds',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ThresholdsBloc],
  template: `
    <div class="panel-head"><h2>Attention thresholds</h2></div>
    <form class="form" (submit)="$event.preventDefault(); save()">
      @for (f of fields; track f.key) {
        <label [title]="f.hint">
          <span class="muted">{{ f.label }}</span>
          <input
            class="mono"
            type="number"
            [min]="f.min"
            step="any"
            [placeholder]="defaults()[f.key]"
            [value]="draft()[f.key] ?? ''"
            (input)="set(f.key, $any($event.target).value)"
          />
        </label>
      }
      @if (message(); as m) {
        <div [class]="m.kind === 'ok' ? 'muted' : 'error-box'">{{ m.text }}</div>
      }
      <div class="row">
        <button class="btn" type="submit" [disabled]="saving()">Save</button>
        <button class="btn ghost" type="button" [disabled]="saving()" (click)="reset()">
          Use defaults
        </button>
      </div>
    </form>
  `,
  styles: `
    .form {
      display: grid;
      gap: 10px;
      padding: 12px 16px;
    }
    label {
      display: grid;
      gap: 4px;
      font-size: var(--fs-xs);
    }
    .row {
      display: flex;
      gap: 8px;
    }
  `,
})
export class WorkflowThresholds implements OnChanges {
  readonly workflowId = input.required<string>();

  private readonly bloc = inject(ThresholdsBloc);
  protected readonly fields = THRESHOLD_FIELDS;
  /** What an empty field uses: the portal-wide value (Administration › Detection). */
  protected readonly defaults = inject(DetectionSettings).thresholds;
  protected readonly saving = computed(() => this.bloc.state().saving);
  protected readonly message = computed(() => this.bloc.state().message);
  protected readonly draft = computed(() => this.bloc.state().draft);

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workflowId: this.workflowId() });
  }

  protected set(key: keyof Thresholds, raw: string): void {
    this.bloc.add({ type: 'typed', key, raw });
  }

  protected reset(): void {
    this.bloc.add({ type: 'resetPressed' });
  }

  protected save(): void {
    this.bloc.add({ type: 'savePressed' });
  }
}
