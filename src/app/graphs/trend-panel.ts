// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import { ChartData, TimeChart, TimeRange } from '../charts/time-chart';
import type { UsualBand, UsualSeries } from '../charts/usual';
import type { Comparison } from '../overview/attention';
import { SegPill } from '../ui/seg-pill';
import type { HeatRow } from './heatmap';
import type { Multiple } from './view';
import { WorkflowHeatmap } from './workflow-heatmap';

const numberFormat = new Intl.NumberFormat();

export interface TrendMultiple extends Multiple {
  change: Comparison | null;
  usual: UsualBand | UsualSeries | null;
}

/**
 * Explore's main trend card: the workflow heatmap (when all workflows are in view), small multiples
 * (several workflows), or a single time chart with its usual band, plus the chart options menu
 * (zoom, pan, scale, split/stack) and an optional Events | Outcomes | Duration metric switch when
 * the scope has rules.
 */
@Component({
  selector: 'app-trend-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TimeChart,
    WorkflowHeatmap,
    SegPill,
    CdkMenu,
    CdkMenuItem,
    CdkMenuItemRadio,
    CdkMenuTrigger,
  ],
  template: `
    <section class="panel chart-panel">
      <div class="panel-head">
        @if (hasRules() && !heatMode()) {
          <div class="seg" appSegPill role="group" aria-label="Metric">
            <button type="button" class="on" (click)="metricChange.emit('events')">Events</button>
            <button type="button" (click)="metricChange.emit('outcomes')">Outcomes</button>
            <button type="button" (click)="metricChange.emit('duration')">Duration</button>
          </div>
        } @else {
          <h2>{{ title() }}</h2>
        }
        <div class="controls">
          <span class="faint hint drill-hint">{{
            heatMode()
              ? 'Click a name or a cell to drill in'
              : 'Click a bar to drill in · drag to zoom'
          }}</span>
          <button
            class="icon-btn"
            title="Chart options"
            aria-label="Chart options"
            [cdkMenuTriggerFor]="chartMenu"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="3.5" cy="8" r="1.2" />
              <circle cx="8" cy="8" r="1.2" />
              <circle cx="12.5" cy="8" r="1.2" />
            </svg>
          </button>
          <ng-template #chartMenu>
            <div class="pop-menu" cdkMenu>
              <div class="menu-label">Time</div>
              <button
                class="menu-item"
                cdkMenuItem
                [cdkMenuItemDisabled]="!canZoomIn()"
                (cdkMenuItemTriggered)="zoomIn.emit()"
              >
                Zoom in <span class="faint key">a third as wide</span>
              </button>
              <button
                class="menu-item"
                cdkMenuItem
                [cdkMenuItemDisabled]="!canZoomOut()"
                (cdkMenuItemTriggered)="zoomOut.emit()"
              >
                Zoom out <span class="faint key">three times as wide</span>
              </button>
              <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="pan.emit(-1)">
                Move earlier
              </button>
              <button
                class="menu-item"
                cdkMenuItem
                [cdkMenuItemDisabled]="followsNow()"
                (cdkMenuItemTriggered)="pan.emit(1)"
              >
                Move later
              </button>
              @if (!heatMode()) {
                <div class="menu-sep"></div>
                <div class="menu-label">Scale</div>
                <button
                  class="menu-item"
                  cdkMenuItemRadio
                  [cdkMenuItemChecked]="!logScale()"
                  (cdkMenuItemTriggered)="scaleChange.emit('linear')"
                >
                  <span class="check">{{ logScale() ? '' : '✓' }}</span>Linear
                </button>
                <button
                  class="menu-item"
                  cdkMenuItemRadio
                  [cdkMenuItemChecked]="logScale()"
                  (cdkMenuItemTriggered)="scaleChange.emit('log')"
                >
                  <span class="check">{{ logScale() ? '✓' : '' }}</span>Log
                  <span class="faint key">small and big alike</span>
                </button>
              }
              @if (splittable() && !heatMode()) {
                <div class="menu-sep"></div>
                <div class="menu-label">Several workflows</div>
                <button
                  class="menu-item"
                  cdkMenuItemRadio
                  [cdkMenuItemChecked]="!stacked()"
                  (cdkMenuItemTriggered)="layoutChange.emit('split')"
                >
                  <span class="check">{{ stacked() ? '' : '✓' }}</span>One chart each
                </button>
                <button
                  class="menu-item"
                  cdkMenuItemRadio
                  [cdkMenuItemChecked]="stacked()"
                  (cdkMenuItemTriggered)="layoutChange.emit('stack')"
                >
                  <span class="check">{{ stacked() ? '✓' : '' }}</span>Stacked in one chart
                </button>
              }
            </div>
          </ng-template>
        </div>
      </div>
      <div class="chart-body">
        @if (error(); as e) {
          <div class="error-box">{{ e }}</div>
        } @else if (heatMode()) {
          @if (heat().length) {
            <app-workflow-heatmap
              [rows]="heat()"
              [dayBefore]="!daily()"
              [changes]="heatChanges()"
              (pick)="pickWf.emit($event)"
              (cell)="drillInto.emit($event)"
            />
          } @else if (heatLoading()) {
            <div class="skeleton" style="height: 120px"></div>
          } @else {
            <p class="faint">No workflow here holds events over time.</p>
          }
        } @else if (multiples().length) {
          <div class="multiples">
            @for (m of multiples(); track m.label) {
              <div class="multiple">
                <div class="m-head">
                  @if (m.other) {
                    <span class="m-name muted">
                      <span class="dot" style="background: var(--s-other)"></span>Other workflows
                    </span>
                  } @else {
                    <button
                      class="m-name data"
                      [title]="'Show only ' + m.label"
                      (click)="pickWf.emit(m.label)"
                    >
                      <span class="dot" [style.background]="workflowVar()(m.label)"></span
                      >{{ m.label }}
                    </button>
                  }
                  <span class="m-total mono">{{ fmt(m.total) }}</span>
                  @if (m.change; as c) {
                    <span
                      class="change"
                      [class.up]="c.tone === 'up'"
                      [class.down]="c.tone === 'down'"
                      [title]="c.title.replace('usually', previousText() + ':')"
                      >{{ c.label }}</span
                    >
                  }
                </div>
                <app-time-chart
                  [data]="m.data"
                  [height]="130"
                  syncKey="explore-multiples"
                  [usual]="m.usual"
                  [scale]="logScale() ? 'log' : 'linear'"
                  (bucketClick)="drillInto.emit({ workflow: m.other ? null : m.label, range: $event })"
                  (rangeSelect)="zoom.emit($event)"
                />
              </div>
            }
          </div>
        } @else if (chart(); as c) {
          <app-time-chart
            [data]="c"
            [height]="260"
            [usual]="usual()"
            [scale]="logScale() ? 'log' : 'linear'"
            (bucketClick)="drill.emit($event)"
            (rangeSelect)="zoom.emit($event)"
          />
          <div class="legend">
            @for (id of legendWorkflows(); track id) {
              <button
                class="item data"
                [class.off]="!isActive(id)"
                (click)="toggleWf.emit(id)"
                [title]="
                  isActive(id)
                    ? 'Click to hide ' + id + ' from the graph'
                    : 'Click to add ' + id + ' to the graph'
                "
              >
                <span class="dot" [style.background]="workflowVar()(id)"></span>{{ id }}
              </button>
            }
            @if (hasOtherSeries()) {
              <span class="item muted"
                ><span class="dot" style="background: var(--s-other)"></span>Other</span
              >
            }
          </div>
        } @else {
          <div class="skeleton" style="height: 260px"></div>
        }
        <p class="caption faint">{{ caption() }}</p>
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .controls {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .hint {
      font-size: 12px;
      font-weight: 400;
      color: var(--fg-3);
    }
    .chart-body {
      padding: 12px 16px 14px;
    }
    .multiples {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
      gap: 14px 20px;
      margin-bottom: 12px;
    }
    .m-head {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 4px;
      font-size: 13px;
    }
    .m-name {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      margin-right: auto;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    button.m-name:hover {
      text-decoration: underline;
    }
    .legend .item.off {
      text-decoration: line-through;
    }
    @media (max-width: 640px) {
      .drill-hint {
        display: none;
      }
    }
  `,
})
export class TrendPanel {
  readonly title = input.required<string>();
  readonly heatMode = input(false);
  readonly heat = input<HeatRow[]>([]);
  readonly heatLoading = input(false);
  readonly heatChanges = input<Map<string, Comparison | null>>(new Map());
  readonly daily = input(true);
  readonly multiples = input<readonly TrendMultiple[]>([]);
  readonly chart = input<ChartData | null | undefined>(null);
  readonly usual = input<UsualBand | UsualSeries | null>(null);
  readonly error = input<string | null>(null);
  readonly logScale = input(false);
  readonly stacked = input(false);
  readonly splittable = input(false);
  readonly canZoomIn = input(false);
  readonly canZoomOut = input(false);
  readonly followsNow = input(false);
  readonly legendWorkflows = input<readonly string[]>([]);
  readonly selectedWorkflows = input<readonly string[]>([]);
  readonly hasOtherSeries = input(false);
  readonly workflowVar = input.required<(id: string) => string>();
  readonly previousText = input('');
  readonly caption = input('');
  readonly hasRules = input(false);

  readonly zoomIn = output<void>();
  readonly zoomOut = output<void>();
  readonly pan = output<-1 | 1>();
  readonly scaleChange = output<'linear' | 'log'>();
  readonly layoutChange = output<'split' | 'stack'>();
  readonly pickWf = output<string>();
  readonly toggleWf = output<string>();
  readonly drill = output<TimeRange>();
  readonly drillInto = output<{ workflow: string | null; range: TimeRange }>();
  readonly zoom = output<TimeRange>();
  readonly metricChange = output<'events' | 'outcomes' | 'duration'>();

  protected isActive(id: string): boolean {
    const sel = this.selectedWorkflows();
    return sel.length === 0 || sel.includes(id);
  }

  protected fmt(n: number): string {
    return numberFormat.format(n);
  }
}
