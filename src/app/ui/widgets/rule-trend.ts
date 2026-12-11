// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DurationChart } from '../../charts/duration-chart';
import type { DurationData } from '../../graphs/rules';
import { ChartData, TimeChart, TimeRange } from '../../charts/time-chart';

export type RuleChartMode = 'duration' | 'matches';
export type DurationMetric = 'avg' | 'p95' | 'max';

export interface RuleTab {
  key: string;
  rule: string;
  kind: 'duration' | 'sequence';
  description: string | null;
  total: number;
}

const NUM = new Intl.NumberFormat();

/** One rule over time, as durations or matches, with a tab per rule. */
@Component({
  selector: 'app-rule-trend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DurationChart, TimeChart],
  template: `
    <section class="panel rule-chart-panel">
      <header class="p-head">
        <div>
          <h2>
            Rule trend · <span class="mono">{{ plotted().rule }}</span>
            <span class="kind-pill mono">{{ plotted().kind }}</span>
          </h2>
          <p class="faint sub">
            {{
              plotted().description ||
                (plotted().kind === 'duration'
                  ? 'Measured duration between start and end events over time.'
                  : 'Matched sequence counts by outcome over time.')
            }}
            Click any bar or drag a range to filter the log stream below to those instances.
          </p>
        </div>
        <div class="rule-chart-controls">
          <div class="seg-mini" role="group" aria-label="Rule chart metric">
            <button
              type="button"
              [class.on]="mode() === 'duration'"
              (click)="modeChange.emit('duration')"
            >
              Duration
            </button>
            <button
              type="button"
              [class.on]="mode() === 'matches'"
              (click)="modeChange.emit('matches')"
            >
              Matches
            </button>
          </div>
          @if (mode() === 'duration') {
            <div class="seg-mini" role="group" aria-label="Duration bar metric">
              <button
                type="button"
                [class.on]="metric() === 'avg'"
                (click)="metricChange.emit('avg')"
              >
                Avg
              </button>
              <button
                type="button"
                [class.on]="metric() === 'p95'"
                (click)="metricChange.emit('p95')"
              >
                p95
              </button>
              <button
                type="button"
                [class.on]="metric() === 'max'"
                (click)="metricChange.emit('max')"
              >
                Max
              </button>
            </div>
          }
        </div>
      </header>

      <div class="rule-tabs" role="tablist" aria-label="Configured rules">
        @for (r of rules(); track r.key) {
          <button
            type="button"
            role="tab"
            class="mono"
            [class.on]="plotted().key === r.key"
            (click)="rulePick.emit(r.key)"
          >
            {{ r.rule }}
            <span class="tab-cnt">{{ fmt(r.total) }}</span>
          </button>
        }
      </div>

      @if (mode() === 'duration') {
        @if (durations(); as d) {
          <app-duration-chart
            [data]="d"
            mode="bars"
            [metric]="metric()"
            [height]="height()"
            (bucketClick)="rangePick.emit($event)"
            (rangeSelect)="rangePick.emit($event)"
          />
        } @else if (loading()) {
          <div class="skeleton" [style.height.px]="height()"></div>
        } @else {
          <p class="muted empty">No timed instances for {{ plotted().rule }} in this window.</p>
        }
      } @else {
        @if (matches(); as m) {
          <app-time-chart
            [data]="m"
            [height]="height()"
            (bucketClick)="rangePick.emit($event)"
            (rangeSelect)="rangePick.emit($event)"
          />
        } @else if (loading()) {
          <div class="skeleton" [style.height.px]="height()"></div>
        } @else {
          <p class="muted empty">No matched flows for {{ plotted().rule }} in this window.</p>
        }
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .rule-chart-panel {
      padding: 14px;
      margin-bottom: 14px;
    }
    .p-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
    }
    .sub {
      margin: 2px 0 0;
      font-size: var(--fs-xs);
    }
    .seg-mini {
      display: inline-flex;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      overflow: hidden;
    }
    .seg-mini button {
      border: 0;
      background: transparent;
      padding: 3px 8px;
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .seg-mini button.on {
      background: var(--accent);
      color: var(--accent-fg);
    }
    .kind-pill {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 7px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      font-size: var(--fs-2xs);
      font-weight: var(--fw-medium);
      color: var(--fg-2);
      vertical-align: middle;
    }
    .rule-chart-controls {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .rule-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin-bottom: 10px;
    }
    .rule-tabs button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      padding: 3px 9px;
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .rule-tabs button.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
    }
    .rule-tabs .tab-cnt {
      opacity: 0.7;
      font-size: var(--fs-2xs);
    }
    .empty {
      font-size: var(--fs-sm);
      margin: 16px 0;
    }
  `,
})
export class RuleTrend {
  readonly rules = input.required<readonly RuleTab[]>();
  readonly plotted = input.required<RuleTab>();
  readonly mode = input.required<RuleChartMode>();
  readonly metric = input<DurationMetric>('p95');
  readonly height = input(220);
  readonly durations = input<DurationData | null>(null);
  readonly matches = input<ChartData | null>(null);
  readonly loading = input(false);
  readonly rulePick = output<string>();
  readonly modeChange = output<RuleChartMode>();
  readonly metricChange = output<DurationMetric>();
  readonly rangePick = output<TimeRange>();

  protected fmt(n: number): string {
    return NUM.format(n);
  }
}
