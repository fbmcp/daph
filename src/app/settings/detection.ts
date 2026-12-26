// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Me } from '../core/me';
import { DETECTION_GROUPS, Detection } from '../overview/detection';
import { DetectionBloc } from './detection.bloc';
import { WORDS } from '../core/words';

/**
 * What the portal calls unusual, for everyone: the Overview's "needs attention", the reports, the dashboards and the
 * run and agent indicators all read these. A workflow can still set its own thresholds on its settings page.
 */
@Component({
  selector: 'app-detection-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [DetectionBloc],
  template: `
    <div class="intro">
      <h2>Detection</h2>
      <p class="muted">
        What counts as unusual, the same for everyone. An empty field uses the default shown in it.
        A {{ words.workflow }}'s own limits, set on its page, win over these.
      </p>
    </div>
    @if (!canChange()) {
      <p class="muted">Only operators and admins can change these.</p>
    }
    <form class="form" (submit)="$event.preventDefault(); save()">
      @for (g of groups; track g.id) {
        <section class="panel">
          <div class="panel-head">
            <h3>{{ g.title }}</h3>
            <span class="muted">{{ g.intro }}</span>
          </div>
          <div class="fields">
            @for (f of g.fields; track f.key) {
              <label [title]="f.hint">
                <span class="muted">{{ f.label }}</span>
                <span class="input-row">
                  <input
                    class="mono"
                    type="number"
                    [min]="f.min"
                    [max]="f.max"
                    [step]="f.whole ? 1 : 'any'"
                    [placeholder]="defaults()[f.key]"
                    [value]="draft()[f.key] ?? ''"
                    [disabled]="!canChange()"
                    (input)="set(f.key, $any($event.target).value)"
                  />
                  @if (f.unit) {
                    <span class="muted unit">{{ f.unit }}</span>
                  }
                </span>
                <span class="hint muted">{{ f.hint }}</span>
              </label>
            }
          </div>
        </section>
      }
      @if (message(); as m) {
        <div [class]="m.kind === 'ok' ? 'muted' : 'error-box'" role="status">{{ m.text }}</div>
      }
      <div class="row">
        <button class="btn" type="submit" [disabled]="!canChange() || saving()">Save</button>
        <button
          class="btn ghost"
          type="button"
          [disabled]="!canChange() || saving()"
          (click)="reset()"
        >
          Use defaults
        </button>
      </div>
    </form>
  `,
  styles: `
    .intro {
      margin-bottom: 16px;
    }
    .intro p {
      margin: 4px 0 0;
    }
    .form {
      display: grid;
      gap: 16px;
    }
    .panel-head {
      display: flex;
      align-items: baseline;
      gap: 12px;
      flex-wrap: wrap;
    }
    h3 {
      margin: 0;
      font-size: var(--fs-md);
    }
    .fields {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 14px 20px;
      padding: 12px 16px;
    }
    label {
      display: grid;
      gap: 4px;
      font-size: var(--fs-xs);
      align-content: start;
    }
    .input-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .input-row input {
      min-width: 0;
      flex: 1;
    }
    .hint {
      line-height: 1.35;
    }
    .row {
      display: flex;
      gap: 8px;
    }
  `,
})
export class DetectionSettingsPage {
  protected readonly words = inject(WORDS);
  private readonly bloc = inject(DetectionBloc);
  protected readonly groups = DETECTION_GROUPS;
  protected readonly canChange = inject(Me).canChangeWorkflows;
  protected readonly defaults = computed(() => this.bloc.state().defaults);
  protected readonly draft = computed(() => this.bloc.state().draft);
  protected readonly saving = computed(() => this.bloc.state().saving);
  protected readonly message = computed(() => this.bloc.state().message);

  protected set(key: keyof Detection, raw: string): void {
    this.bloc.add({ type: 'typed', key, raw });
  }

  protected reset(): void {
    this.bloc.add({ type: 'resetPressed' });
  }

  protected save(): void {
    this.bloc.add({ type: 'savePressed' });
  }
}
