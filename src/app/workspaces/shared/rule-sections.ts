// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { RuleSection } from './rule-section';
import { RuleSectionsBloc } from './rule-sections.bloc';
import type { WorkspaceDef } from './workspace-resolver';

/** The sections a workspace's rules add to its dashboard, one per rule, in the order of the config. */
@Component({
  selector: 'app-rule-sections',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [RuleSectionsBloc],
  imports: [RuleSection],
  template: `
    @if (bloc.failed()) {
      <div class="error-box">The rules could not be loaded. Try again later.</div>
    }
    @for (r of bloc.rules(); track r.workflow + '/' + r.name) {
      <app-rule-section
        [rule]="r"
        [defaultRange]="workspace().defaultRange"
        [entityField]="entityField()"
        [splitName]="r.display.splitBy === 'terminal' ? workspace().entityLabel : null"
      >
        @if (bloc.canChange()) {
          <button
            type="button"
            class="btn ghost"
            (click)="bloc.add({ type: 'editPressed', rule: r })"
          >
            Change
          </button>
        }
      </app-rule-section>
    }
    @if (bloc.canChange()) {
      <div class="more">
        <button type="button" class="btn" (click)="bloc.add({ type: 'addPressed' })">
          + Add rule
        </button>
        @if (bloc.hidden().length) {
          <span class="muted">Hidden:</span>
          @for (r of bloc.hidden(); track r.workflow + '/' + r.name) {
            <button
              type="button"
              class="text-btn"
              (click)="bloc.add({ type: 'editPressed', rule: r })"
            >
              {{ r.display.question }}
            </button>
          }
        }
      </div>
    }
  `,
  // The sections stand in the dashboard's own column, with its gaps.
  styles: `
    :host {
      display: contents;
    }
    .more {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--sp-3);
      font-size: var(--fs-sm);
    }
  `,
})
export class RuleSections implements OnChanges {
  protected readonly bloc = inject(RuleSectionsBloc);

  readonly workspace = input.required<WorkspaceDef>();
  readonly entityField = input<string | null>(null);

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace() });
  }
}
