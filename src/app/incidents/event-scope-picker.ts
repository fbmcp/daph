// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnChanges,
  output,
} from '@angular/core';
import type { IncidentEvidenceInput } from '../data/models/incidents';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import {
  EventScopePickerBloc,
  SCOPE_PICKER_RANGES,
  type ScopePickerRange,
} from './event-scope-picker.bloc';

const NUM = new Intl.NumberFormat();

/**
 * Reusable scope-based event linker for incidents.
 * Lets operators pick a slice of monitoring events (time window, workflow, source/entity, rule,
 * and optional text filter), previews the live matching event count from `fbmcp-c`, and emits an
 * `IncidentEvidenceInput` ready to attach to a new or existing incident.
 */
@Component({
  selector: 'app-event-scope-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [EventScopePickerBloc],
  template: `
    <div class="picker">
      <div class="grid">
        <label class="field">
          <span class="label">Time window</span>
          <select
            class="input"
            aria-label="Time window"
            [value]="state().range"
            (change)="bloc.add({ type: 'rangeChanged', range: asRange($any($event.target).value) })"
          >
            @for (r of ranges; track r) {
              <option [value]="r">Last {{ r }}</option>
            }
          </select>
        </label>

        @if (bloc.workflowIds().length > 0) {
          <label class="field">
            <span class="label">Workflow</span>
            <select
              class="input"
              aria-label="Workflow"
              [value]="state().workflowId"
              (change)="
                bloc.add({ type: 'workflowChanged', workflowId: $any($event.target).value })
              "
            >
              <option value="">All workflows</option>
              @for (wf of bloc.workflowIds(); track wf) {
                <option [value]="wf">{{ wf }}</option>
              }
            </select>
          </label>
        }

        <label class="field">
          <span class="label">{{ workspace().entityLabel }}</span>
          @if (entityOptions().length > 0) {
            <select
              class="input"
              [attr.aria-label]="workspace().entityLabel"
              [value]="state().entity"
              (change)="bloc.add({ type: 'entityChanged', entity: $any($event.target).value })"
            >
              <option value="">All {{ workspace().entityLabel.toLowerCase() }}s</option>
              @for (e of entityOptions(); track e.name) {
                <option [value]="e.name">{{ e.name }} ({{ fmt(e.count) }})</option>
              }
            </select>
          } @else {
            <input
              type="text"
              class="input"
              [placeholder]="'Any ' + workspace().entityLabel.toLowerCase()"
              [value]="state().entity"
              (input)="bloc.add({ type: 'entityChanged', entity: $any($event.target).value })"
            />
          }
        </label>

        @if (ruleOptions().length > 0) {
          <label class="field">
            <span class="label">Rule</span>
            <select
              class="input"
              aria-label="Rule"
              [value]="state().ruleId"
              (change)="bloc.add({ type: 'ruleChanged', ruleId: $any($event.target).value })"
            >
              <option value="">Any rule</option>
              @for (r of ruleOptions(); track r.name) {
                <option [value]="r.name">{{ r.display.question || r.name }}</option>
              }
            </select>
          </label>
        }
      </div>

      <label class="field">
        <span class="label">Text filter (optional)</span>
        <input
          type="search"
          class="input"
          placeholder="Filter matching log lines by text…"
          [value]="state().text"
          (input)="bloc.add({ type: 'textChanged', text: $any($event.target).value })"
        />
      </label>

      <div class="bar">
        <span class="match-pill" [class.zero]="matchCount() === 0">
          @if (bloc.matchCount.isLoading()) {
            Counting matching events…
          } @else if (matchCount(); as n) {
            <strong>{{ fmt(n) }}</strong> matching {{ n === 1 ? 'event' : 'events' }}
          } @else if (matchCount() === 0) {
            0 matching events
          } @else {
            Live event scope
          }
        </span>

        <div class="bar-actions">
          @if (showCancel()) {
            <button type="button" class="btn ghost small" (click)="cancelled.emit()">Cancel</button>
          }
          <button type="button" class="btn small" [disabled]="busy()" (click)="attach()">
            {{ submitLabel() }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: `
    .picker {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      padding: var(--sp-3);
      border: 1px dashed var(--line);
      border-radius: var(--r-sm);
      background: var(--surface-2, rgba(127, 127, 127, 0.04));
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: var(--sp-2);
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .label {
      font-size: var(--fs-xs);
      font-weight: var(--fw-medium);
      color: var(--fg-2);
    }
    .bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
      flex-wrap: wrap;
    }
    .bar-actions {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
    }
    .match-pill {
      font-size: var(--fs-xs);
      color: var(--fg-2);
      padding: 3px 9px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line);
      background: var(--surface);
    }
    .match-pill.zero {
      color: var(--fg-3);
    }
  `,
})
export class EventScopePicker implements OnChanges {
  protected readonly bloc = inject(EventScopePickerBloc);

  readonly workspace = input.required<WorkspaceDef>();
  readonly submitLabel = input('Link events');
  readonly showCancel = input(false);
  readonly busy = input(false);

  readonly picked = output<IncidentEvidenceInput>();
  readonly cancelled = output<void>();

  protected readonly state = this.bloc.state;
  protected readonly ranges = SCOPE_PICKER_RANGES;

  protected readonly entityOptions = computed(() =>
    this.bloc.entities.hasValue() ? this.bloc.entities.value() : [],
  );

  protected readonly ruleOptions = computed(() =>
    this.bloc.rules.hasValue() ? this.bloc.rules.value() : [],
  );

  protected readonly matchCount = computed(() =>
    this.bloc.matchCount.hasValue() ? this.bloc.matchCount.value() : null,
  );

  ngOnChanges(): void {
    this.bloc.add({ type: 'synced', workspace: this.workspace() });
  }

  protected attach(): void {
    this.picked.emit(this.bloc.buildEvidence());
  }

  protected fmt(n: number): string {
    return NUM.format(n);
  }

  protected asRange(v: string): ScopePickerRange {
    return v as ScopePickerRange;
  }
}
