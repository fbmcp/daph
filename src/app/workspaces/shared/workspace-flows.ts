// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { RowsTable } from '../../graphs/rows-table';
import { RuleTrend } from '../../ui/widgets/rule-trend';
import { WorkspaceFlowsBloc } from './workspace-flows.bloc';
import type { WorkspaceDef } from './workspace-resolver';

/**
 * The Flows section of a dashboard: the workspace's rules over the dashboard's range, as outcomes or durations,
 * and the flows of the plotted rule. It draws nothing when no rule has a flow in the range.
 */
@Component({
  selector: 'app-workspace-flows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [WorkspaceFlowsBloc],
  imports: [RuleTrend, RowsTable],
  template: `
    @if (bloc.plotted(); as rule) {
      <section class="block" aria-labelledby="ws-flows">
        <header class="block-head">
          <div>
            <span class="eyebrow">{{ eyebrow() }}</span>
            <h2 id="ws-flows">How the rules behave</h2>
            <p class="muted sub">
              Outcomes and durations of the workflow rules over time. Click a bar or drag a range to
              zoom the dashboard to it.
            </p>
          </div>
          <button
            type="button"
            class="btn"
            [attr.aria-expanded]="bloc.instancesOpen()"
            (click)="bloc.add({ type: 'instancesToggled' })"
          >
            {{ bloc.instancesOpen() ? 'Hide flows' : 'Show flows' }}
          </button>
        </header>
        <app-rule-trend
          [rules]="bloc.tabs()"
          [plotted]="rule"
          [mode]="bloc.mode()"
          [metric]="bloc.metric()"
          [durations]="bloc.durationChart()"
          [matches]="bloc.matchesChart()"
          [loading]="bloc.chartLoading()"
          (rulePick)="bloc.add({ type: 'rulePicked', key: $event })"
          (modeChange)="bloc.add({ type: 'modeSet', mode: $event })"
          (metricChange)="bloc.add({ type: 'metricSet', metric: $event })"
          (rangePick)="bloc.add({ type: 'rangePicked', from: $event.from, to: $event.to })"
        />
        @if (bloc.instancesOpen()) {
          <section class="panel fade-in">
            <app-rows-table
              [workflow]="rule.workflow"
              [rule]="rule.rule"
              [from]="bloc.fromSec()"
              [to]="bloc.toSec()"
              [untimed]="bloc.untimed()"
              [sourceLabel]="sourceLabel()"
              (open)="bloc.add({ type: 'rowOpened', row: $event })"
            />
          </section>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .block-head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 12px;
    }
  `,
})
export class WorkspaceFlows implements OnChanges {
  protected readonly bloc = inject(WorkspaceFlowsBloc);

  readonly workspace = input.required<WorkspaceDef>();
  /** The section's number and name, such as "03 · Flows". */
  readonly eyebrow = input('Flows');
  readonly sourceLabel = input('Source');

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace() });
  }
}
