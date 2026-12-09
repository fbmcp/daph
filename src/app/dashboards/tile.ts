// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { CdkDragHandle } from '@angular/cdk/drag-drop';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { DashboardTile } from '../api/generated/models';
import { seriesVar } from '../charts/palette';
import { CohortChart, CohortData } from '../charts/cohort-chart';
import { GridChart, GridData } from '../charts/grid-chart';
import { DataTable, HeatmapChart, HistogramChart, PieChart } from '../charts/shape-charts';
import { histogramBins } from '../charts/shapes';
import { ChartData, TimeChart } from '../charts/time-chart';
import { DataService } from '../core/data';
import { DataClock } from '../core/data-clock';
import { Comparison, compareToUsual } from '../overview/attention';
import {
  bucketUnit,
  bucketValues,
  rankSlices,
  rankTable,
  seriesSlices,
  seriesTable,
} from './tile-charts';
import {
  Chart,
  CHART_NAMES,
  chartOf,
  chartsOfSpec,
  describeSpec,
  GRID_COLUMNS,
  RankRow,
  ROW_PX,
  rowSpan,
  GRID_GAP,
  isStatus,
  signed,
  TILE_HEIGHT,
  TILE_WIDTHS,
} from './tile-data';
import { TileLoader } from './tile-loader';
import { distributionBars, measureText } from '../graphs/measures';
import { MeasureDistributionDto } from '../api/generated/models';
import { isMeasureKind, rankBarPct, rankMax, spreadAxis, spreadPos } from './tile-measures';
import { openLabel, specToExplore, specWorkflows, workflowsText } from './spec';
import { StatusTile } from './status-tile';
import { WorkflowHeatmap } from '../graphs/workflow-heatmap';
import { Router } from '@angular/router';
import { Tip } from '../ui/tip';

/** One AI tile: reads its spec's data from fbmcp-c and draws it. Used on the dashboard and in answers. */
@Component({
  selector: 'app-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TimeChart,
    PieChart,
    HistogramChart,
    HeatmapChart,
    GridChart,
    CohortChart,
    DataTable,
    CdkDragHandle,
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuItem,
    StatusTile,
    WorkflowHeatmap,
    Tip,
  ],
  host: {
    '[style.grid-column]': "editable() ? 'span ' + shownWidth() : null",
    '[style.grid-row]': "editable() ? 'span ' + span() : null",
    '[style.height.px]': 'editable() && shownHeight() ? shownHeight()! * ROW_PX - GRID_GAP : null',
    '[class.fixed]': 'editable() && !!shownHeight()',
    '[class.editable]': 'editable()',
    '[class.full]': 'full()',
    '[class.resizing]': 'preview() !== null',
    '[attr.data-tile-id]': 'tile().id',
  },
  template: `
    <div
      class="head"
      [class.handle]="editable()"
      cdkDragHandle
      [cdkDragHandleDisabled]="!editable() || locked()"
    >
      <div class="titles">
        <h3 [title]="about()">
          {{ tile().spec.title }}
          @if (kept().length) {
            <svg
              class="lock"
              viewBox="0 0 16 16"
              role="img"
              [attr.aria-label]="'Keeps ' + kept().join(', ')"
            >
              <title>Keeps {{ kept().join(', ') }}: the filter bar does not change it.</title>
              <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" />
              <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
            </svg>
          }
        </h3>
        <span class="faint sub">{{ subtitle() }}</span>
      </div>
      @if (editable()) {
        <div class="tools">
          <button class="icon" title="Expand" aria-label="Expand" (click)="expand.emit()">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9 7M2.5 13.5 7 9" />
            </svg>
          </button>
          <button class="icon" title="More" aria-label="More actions" [cdkMenuTriggerFor]="menu">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="3.5" cy="8" r="1.1" />
              <circle cx="8" cy="8" r="1.1" />
              <circle cx="12.5" cy="8" r="1.1" />
            </svg>
          </button>
        </div>
        <ng-template #menu>
          <div class="pop-menu" cdkMenu>
            <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="expand.emit()">
              Expand
            </button>
            @if (openText(); as o) {
              <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="openInExplore()">
                {{ o }}
              </button>
            }
            @if (askable()) {
              <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="ask.emit()">
                Ask about this tile
              </button>
            }
            @if (saveable()) {
              <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="saveView.emit()">
                Save to workflow
              </button>
            }
            @if (!locked() && tile().spec.kind !== 'measureSpread') {
              <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="edit.emit()">
                Edit tile…
              </button>
            }
            @if (!locked()) {
              <div class="menu-sep"></div>
              <div class="menu-label">Width</div>
              <div class="menu-sizes" role="group" aria-label="Width">
                @for (w of widths; track w.cols) {
                  <button
                    class="menu-size"
                    cdkMenuItem
                    [class.on]="width() === w.cols"
                    [attr.aria-pressed]="width() === w.cols"
                    (cdkMenuItemTriggered)="resize.emit({ width: w.cols, height: shownHeight() })"
                  >
                    <i [style.width.%]="(100 * w.cols) / GRID_COLUMNS"></i>{{ w.label }}
                  </button>
                }
              </div>
              @if (tile().height) {
                <button
                  class="menu-item"
                  cdkMenuItem
                  (cdkMenuItemTriggered)="resize.emit({ width: width(), height: null })"
                >
                  Fit height to content
                </button>
              }
              @if (charts().length > 1) {
                <div class="menu-sep"></div>
                <div class="menu-label">Chart</div>
                <div class="menu-charts" role="group" aria-label="Chart">
                  @for (c of charts(); track c) {
                    <button
                      class="menu-size"
                      cdkMenuItem
                      [class.on]="chart() === c"
                      [attr.aria-pressed]="chart() === c"
                      (cdkMenuItemTriggered)="rechart.emit(c === charts()[0] ? null : c)"
                    >
                      {{ CHART_NAMES[c] }}
                    </button>
                  }
                </div>
              }
              <div class="menu-sep"></div>
              <button
                class="menu-item"
                cdkMenuItem
                [cdkMenuItemDisabled]="first()"
                (cdkMenuItemTriggered)="place.emit('start')"
              >
                Move to the start
              </button>
              <button
                class="menu-item"
                cdkMenuItem
                [cdkMenuItemDisabled]="last()"
                (cdkMenuItemTriggered)="place.emit('end')"
              >
                Move to the end
              </button>
              <div class="menu-sep"></div>
              <button class="menu-item danger" cdkMenuItem (cdkMenuItemTriggered)="remove.emit()">
                Remove from dashboard
              </button>
            }
          </div>
        </ng-template>
      }
    </div>

    @if (status()) {
      <div class="body" #body>
        <app-status-tile [spec]="tile().spec" />
      </div>
    } @else {
      <div
        class="body"
        #body
        [class.scroll]="view.value()?.kind === 'rank' && (chart() === 'bar' || chart() === 'table')"
      >
        @if (view.isLoading() && !view.hasValue()) {
          <div class="skeleton body-skel"></div>
        } @else if (view.error()) {
          <p class="muted err">Could not read this tile's data.</p>
        } @else if (view.value(); as v) {
          @switch (v.kind) {
            @case ('total') {
              <div class="total">
                <span class="big">{{ v.total.total.toLocaleString() }}</span>
                @if (change(); as c) {
                  <span
                    class="chip"
                    [class.up]="c.tone === 'up'"
                    [class.down]="c.tone === 'down'"
                    [title]="c.title.replace('usually', 'the period before:')"
                    >{{ c.label }}</span
                  >
                }
              </div>
              @if (v.total.previous !== null) {
                <span class="faint small"
                  >{{ v.total.previous.toLocaleString() }} the period before</span
                >
              }
              @if (spark(); as s) {
                <svg
                  class="spark"
                  viewBox="0 0 100 28"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path [attr.d]="s" />
                </svg>
              }
            }
            @case ('chart') {
              @if (v.chart.series.length === 0) {
                <p class="muted">{{ emptyText() }}</p>
              } @else {
                @switch (chart()) {
                  @case ('pie') {
                    <div class="shape" [style.height.px]="shapeHeight()">
                      <app-pie-chart [slices]="slices(v)" />
                    </div>
                  }
                  @case ('donut') {
                    <div class="shape" [style.height.px]="shapeHeight()">
                      <app-pie-chart [slices]="slices(v)" [donut]="true" />
                    </div>
                  }
                  @case ('histogram') {
                    <div class="shape" [style.height.px]="shapeHeight()">
                      <app-histogram-chart
                        [bins]="bins(v)"
                        [unit]="bucketUnit(v.chart)"
                        [what]="v.measure ?? 'matches'"
                      />
                    </div>
                  }
                  @case ('heatmap') {
                    <div class="shape" [style.height.px]="shapeHeight()">
                      <app-heatmap-chart [data]="v.chart" />
                    </div>
                  }
                  @case ('table') {
                    @if (seriesTable(v.chart); as t) {
                      <div class="shape" [style.max-height.px]="shapeHeight()">
                        <app-data-table [head]="t.head" [rows]="t.rows" />
                      </div>
                    }
                  }
                  @default {
                    <div
                      class="plot-box"
                      #plotBox
                      [style.min-height.px]="editable() && shownHeight() ? 120 : height()"
                    >
                      <app-time-chart
                        [data]="v.chart"
                        [height]="chartHeight()"
                        [mode]="timeStyle()"
                      />
                    </div>
                    @if (v.chart.series.length > 1) {
                      <div class="legend">
                        @for (s of v.chart.series; track s.label; let i = $index) {
                          <span
                            ><i
                              class="dot"
                              [style.background]="
                                s.colorToken
                                  ? 'var(' + s.colorToken + ')'
                                  : s.other
                                    ? 'var(--s-other)'
                                    : seriesVar(i, v.chart.series.length)
                              "
                            ></i
                            >{{ s.label }}</span
                          >
                        }
                      </div>
                    }
                  }
                }
              }
            }
            @case ('heat') {
              @if (v.rows.length === 0) {
                <p class="muted">{{ emptyText() }}</p>
              } @else {
                <app-workflow-heatmap
                  [rows]="v.rows"
                  [changes]="v.changes"
                  [dayBefore]="v.dayBefore"
                  [searchable]="false"
                  (pick)="openWorkflow($event)"
                  (cell)="openWorkflow($event.workflow, $event.range)"
                />
                @if (v.more) {
                  <p class="faint small more-rows">
                    {{ v.more }} more {{ v.more === 1 ? 'workflow' : 'workflows' }}, less unusual ·
                    <button class="text-btn" (click)="openInExplore()">Open in Explore</button>
                  </p>
                }
              }
            }
            @case ('spread') {
              @if (+v.dist.n === 0) {
                <p class="muted">No values in this period.</p>
              } @else if (chart() === 'table') {
                @if (spreadTable(v.dist); as t) {
                  <app-data-table [head]="t.head" [rows]="t.rows" />
                }
              } @else {
                <div
                  class="spread"
                  role="img"
                  [style.height.px]="shapeHeight() ?? null"
                  [attr.aria-label]="'Spread of ' + v.measure"
                >
                  @for (b of spreadBars(v.dist); track $index) {
                    <span
                      class="col"
                      [appTip]="b.label + '\\n' + b.count.toLocaleString() + ' values'"
                    >
                      <span class="b" [style.height.%]="Math.max(b.height * 100, 2)"></span>
                    </span>
                  }
                </div>
                <p class="faint spread-q">
                  {{ v.dist.exact ? 'Exact values' : 'Values within 1%' }} · median
                  <span class="data">{{ measureText(v.dist.p50) }}</span> · 10th–90th
                  <span class="data"
                    >{{ measureText(v.dist.p10) }}–{{ measureText(v.dist.p90) }}</span
                  >
                </p>
              }
            }
            @case ('cohort') {
              @if (v.cohort.rows.length === 0 || v.cohort.topTotal === 0) {
                <p class="muted">{{ emptyRank({ what: 'cohort' }) }}</p>
              } @else if (chart() === 'table') {
                @if (cohortTable(v.cohort); as t) {
                  <app-data-table [head]="t.head" [rows]="t.rows" />
                }
              } @else {
                <app-cohort-chart [data]="v.cohort" />
              }
            }
            @case ('grid') {
              @if (v.grid.rows.length === 0 || v.grid.cols.length === 0) {
                <p class="muted">{{ emptyRank(v) }}</p>
              } @else if (chart() === 'table') {
                @if (gridTable(v.grid); as t) {
                  <app-data-table [head]="t.head" [rows]="t.rows" />
                }
              } @else {
                <app-grid-chart [data]="v.grid" />
              }
            }
            @case ('rank') {
              @if (v.rows.length === 0) {
                <p class="muted">{{ emptyRank(v) }}</p>
              } @else {
                @switch (rankChart(v)) {
                  @case ('pie') {
                    <div class="shape" [style.height.px]="shapeHeight()">
                      <app-pie-chart [slices]="rankSlices(v.rows)" />
                    </div>
                  }
                  @case ('donut') {
                    <div class="shape" [style.height.px]="shapeHeight()">
                      <app-pie-chart [slices]="rankSlices(v.rows)" [donut]="true" />
                    </div>
                  }
                  @case ('histogram') {
                    <div class="shape" [style.height.px]="shapeHeight()">
                      <app-histogram-chart
                        [bins]="rankBins(v.rows)"
                        [unit]="tile().spec.kind === 'terminals' ? 'sources' : 'values'"
                        what="matches"
                      />
                    </div>
                  }
                  @case ('dots') {
                    @if (axisOf(v.rows, v.overall); as ax) {
                      <ol class="rank-list spread-list">
                        @for (r of v.rows; track r.name) {
                          <li
                            [appTip]="
                              r.name +
                              '\\n' +
                              measureText(r.value) +
                              (r.low !== null && r.low !== undefined
                                ? ' · 10th–90th ' + measureText(r.low) + '–' + measureText(r.high)
                                : '')
                            "
                          >
                            <span class="name mono">{{ r.name }}</span>
                            <span class="range">
                              @if (v.overall !== null && v.overall !== undefined) {
                                <i class="ref" [style.left.%]="pos(v.overall, ax)"></i>
                              }
                              @if (
                                r.low !== null &&
                                r.low !== undefined &&
                                r.high !== null &&
                                r.high !== undefined
                              ) {
                                <i
                                  class="band"
                                  [style.left.%]="pos(r.low, ax)"
                                  [style.width.%]="pos(r.high, ax) - pos(r.low, ax)"
                                ></i>
                              }
                              <i class="dot" [style.left.%]="pos(r.value, ax)"></i>
                            </span>
                            <span class="num">{{ measureText(r.value) }}</span>
                            <span class="n faint">{{
                              r.n === null || r.n === undefined ? '' : 'n=' + r.n
                            }}</span>
                          </li>
                        }
                      </ol>
                      <p class="faint spread-q">
                        Dot: {{ (v.what ?? '').toLowerCase() }}
                        @if (hasBand(v.rows)) {
                          · bar: the middle 80% of values (10th–90th)
                        }
                        @if (v.overall !== null && v.overall !== undefined) {
                          · line: all together
                          <span class="data">{{ measureText(v.overall) }}</span>
                        }
                        · axis
                        <span class="data"
                          >{{ measureText(ax.min) }}–{{ measureText(ax.max) }}</span
                        >
                        @if (v.nWhat) {
                          · n: {{ v.nWhat }} in the group
                        }
                      </p>
                    }
                  }
                  @case ('table') {
                    @if (rankTable(v.rows, rankName(), v.compared, v.what); as t) {
                      <app-data-table [head]="t.head" [rows]="t.rows" />
                    }
                  }
                  @default {
                    @let maxRank = rankMax(v.rows);
                    <ol class="rank-list">
                      @for (r of v.rows; track r.name) {
                        <li>
                          <span class="name mono">{{ r.name }}</span>
                          <span class="bar"
                            ><i [style.width.%]="rankBarPct(r.value, maxRank)"></i
                          ></span>
                          <span class="num">{{
                            v.what ? measureText(r.value) : r.value.toLocaleString()
                          }}</span>
                          @if (r.delta !== null && rankCmp(r.value, r.delta); as c) {
                            <span
                              class="delta"
                              [class.up]="c.tone === 'up'"
                              [class.down]="c.tone === 'down'"
                              [title]="
                                signed(r.delta) +
                                ' · ' +
                                c.title.replace('usually', 'the period before:')
                              "
                              >{{ c.label }}</span
                            >
                          }
                        </li>
                      }
                    </ol>
                  }
                }
              }
            }
          }
        }
      </div>
    }
    @if (tile().spec.note && !status()) {
      <p class="note muted">{{ tile().spec.note }}</p>
    }
    @if (editable() && !locked()) {
      @for (g of grips; track g.edge) {
        <div
          [class]="'grip grip-' + g.edge"
          [title]="g.title"
          aria-hidden="true"
          (pointerdown)="startResize($event, g.edge)"
          (pointermove)="resizeMove($event)"
          (pointerup)="endResize()"
          (pointercancel)="cancelResize()"
        ></div>
      }
      @if (preview(); as p) {
        <span class="size-badge">{{ sizeLabel(p) }}</span>
      }
    }
  `,
  styles: `
    .more-rows {
      margin: 8px 0 0;
    }
    .lock {
      width: 12px;
      height: 12px;
      margin-left: 4px;
      vertical-align: -1px;
      fill: none;
      stroke: var(--fg-3, currentColor);
      stroke-width: 1.4;
    }
    :host {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
      padding: 14px 16px 16px;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      box-shadow: var(--shadow-card);
      transition:
        box-shadow var(--t-med) var(--ease),
        border-color var(--t-med) var(--ease);
    }
    :host(.editable) {
      margin-bottom: 16px; /* the gap below: the grid's rows have none, so spans add up exactly */
    }
    :host(.editable:hover) {
      border-color: var(--line-strong);
      box-shadow: 0 4px 16px rgb(0 0 0 / 0.05);
    }
    :host(.fresh) {
      border-color: var(--focus);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--focus) 18%, transparent);
    }
    :host(.resizing) {
      border-color: var(--fg-3);
      border-style: dashed;
    }
    .head {
      flex: none;
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin: -4px -6px 0 0;
    }
    .head.handle {
      cursor: grab;
    }
    .head.handle:active {
      cursor: grabbing;
    }
    .titles {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding-top: 4px;
    }
    h3 {
      margin: 0;
      font-size: 13.5px;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .sub,
    .small {
      font-size: 12px;
    }
    .tools {
      display: flex;
      gap: 2px;
      opacity: 0;
      transition: opacity var(--t-fast) var(--ease);
    }
    :host(:hover) .tools,
    :host(:focus-within) .tools,
    .tools:has([aria-expanded='true']) {
      opacity: 1;
    }
    .icon {
      display: grid;
      place-items: center;
      width: 26px;
      height: 26px;
      border: 0;
      border-radius: var(--r-sm);
      background: transparent;
      color: var(--fg-3);
      cursor: pointer;
    }
    .icon:hover,
    .icon[aria-expanded='true'] {
      background: var(--hover);
      color: var(--fg);
    }
    .icon svg {
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.4;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .icon circle {
      fill: currentColor;
      stroke: none;
    }
    .body {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    :host(.fixed) .body {
      overflow: hidden;
    }
    :host(.fixed) .body.scroll {
      overflow-y: auto;
    }
    /* A shape of a set height (the tile fits its content) keeps it. Stretching it would grow the tile's content,
       and with it the rows the tile spans, on and on. Only a tile with a fixed height or the expanded view fills. */
    .shape {
      flex: 0 0 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    :host(.fixed) .shape,
    :host(.full) .shape {
      flex: 1;
    }
    .plot-box {
      position: relative;
      flex: 1;
    }
    .plot-box app-time-chart {
      position: absolute;
      inset: 0;
    }
    .size-badge {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--fg);
      color: var(--bg);
      font-size: 12px;
      pointer-events: none;
    }
    :host(.full) {
      padding: 20px 24px 24px;
    }
    :host(.full) h3 {
      font-size: 17px;
    }
    :host(.full) .big {
      font-size: 56px;
    }
    :host(.full) .spark {
      height: 120px;
    }
    :host(.full) .line {
      height: 360px;
    }
    .body-skel {
      height: 120px;
    }
    .total {
      display: flex;
      align-items: baseline;
      gap: 10px;
    }
    .big {
      font-size: 34px;
      font-weight: 500;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
    }
    .chip {
      font-size: 12px;
      padding: 1px 8px;
      border-radius: 999px;
      background: var(--hover);
      color: var(--fg-2);
    }
    .chip.up {
      background: color-mix(in srgb, var(--danger) 10%, transparent);
    }
    .chip.down {
      background: color-mix(in srgb, var(--ok) 10%, transparent);
    }
    .chip.up,
    .delta.up {
      color: var(--danger);
    }
    .chip.down,
    .delta.down {
      color: var(--ok);
    }
    .spark,
    .line {
      width: 100%;
      height: 44px;
    }
    .line {
      height: 120px;
    }
    .spark path,
    .line path {
      fill: none;
      stroke: var(--fg);
      stroke-width: 1.5;
      vector-effect: non-scaling-stroke;
    }
    .spread {
      display: flex;
      align-items: flex-end;
      gap: 2px;
      height: 120px;
      min-height: 80px;
    }
    .spread .col {
      flex: 1;
      height: 100%;
      display: flex;
      align-items: flex-end;
    }
    .spread .col:hover {
      background: var(--hover);
    }
    .spread .b {
      width: 100%;
      background: var(--s1, var(--accent));
      border-radius: 2px 2px 0 0;
    }
    .spread-q {
      margin: 6px 0 0;
      font-size: 12px;
    }
    .rank-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .rank-list li {
      display: grid;
      grid-template-columns: minmax(64px, 40%) 1fr auto auto;
      align-items: center;
      gap: 10px;
      font-size: 13px;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .spread-list li {
      grid-template-columns: minmax(64px, 30%) 1fr auto 52px;
    }
    .spread-list .n {
      font-size: 11px;
      text-align: right;
    }
    .range .ref {
      position: absolute;
      top: -2px;
      bottom: -2px;
      width: 0;
      border-left: 2px dashed var(--fg-3);
    }
    .range {
      position: relative;
      height: 12px;
      border-radius: 6px;
      background: var(--hover);
    }
    .range .band {
      position: absolute;
      top: 3px;
      height: 6px;
      border-radius: 3px;
      background: color-mix(in srgb, var(--fg) 30%, transparent);
    }
    .range .dot {
      position: absolute;
      top: 1px;
      width: 10px;
      height: 10px;
      margin-left: -5px;
      border-radius: 50%;
      background: var(--fg);
    }
    .bar {
      height: 6px;
      border-radius: 3px;
      background: var(--hover);
      overflow: hidden;
    }
    .bar i {
      display: block;
      height: 100%;
      background: var(--fg);
      border-radius: 3px;
    }
    .num,
    .delta {
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
    .delta {
      min-width: 48px;
      font-size: 12px;
      color: var(--fg-3);
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      font-size: 12px;
      color: var(--fg-2);
    }
    .legend span {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .note {
      margin: 0;
      font-size: 12px;
    }
    .err {
      margin: 0;
    }
  `,
})
export class TileCard {
  readonly tile = input.required<DashboardTile>();
  /** On the dashboard: a drag handle, a width grip and the tile menu. Not in answers or the expanded view. */
  readonly editable = input(false);
  readonly height = input(180);
  /** The expanded view: larger numbers. */
  readonly full = input(false);
  /** The tile's place, so the menu can turn off moves that do nothing. */
  readonly first = input(false);
  readonly last = input(false);
  readonly remove = output<void>();
  readonly place = output<'start' | 'end'>();
  readonly resize = output<{ width: number; height: number | null }>();
  /** Draw as another chart (null: the kind's usual chart). */
  readonly rechart = output<Chart | null>();
  readonly expand = output<void>();
  readonly ask = output<void>();
  /** Change what the tile shows: its kind, workflow, source, split, time… ("Edit tile"). */
  readonly edit = output<void>();
  /** Operators may save the tile as one of its workflow's views (docs/features/graphs.md). */
  readonly saveable = input(false);
  readonly saveView = output<void>();
  protected readonly measureTile = computed(() => isMeasureKind(this.tile().spec.kind));
  /** An assistant is configured, so the menu offers "Ask about this tile". */
  readonly askable = input(true);
  /** Another user's shared dashboard: the tile can be looked at and opened, not changed. */
  readonly locked = input(false);
  protected readonly status = computed(() => isStatus(this.tile().spec.kind));
  protected readonly openText = computed(() => openLabel(this.tile().spec.kind));
  /** What the tile keeps of its own against the dashboard's filter bar; a lock says so. */
  readonly kept = input<readonly string[]>([]);

  private readonly router = inject(Router);

  /** Explore at the tile's scope: the drill-down starts where the tile is. */
  protected openInExplore(): void {
    const link = specToExplore(this.tile().spec, this.clock.at());
    void this.router.navigate(link.path, { queryParams: link.query });
  }

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly GRID_COLUMNS = GRID_COLUMNS;
  protected readonly ROW_PX = ROW_PX;
  protected readonly GRID_GAP = GRID_GAP;
  protected readonly widths = TILE_WIDTHS;
  protected readonly grips = [
    { edge: 'e', title: 'Drag to change the width' },
    { edge: 's', title: 'Drag to change the height' },
    { edge: 'se', title: 'Drag to change the size' },
  ] as const;

  /** The size while a grip is dragged; null otherwise. */
  protected readonly preview = signal<{ width: number; height: number | null } | null>(null);
  protected readonly shownWidth = computed(
    () => this.preview()?.width ?? clampWidth(this.tile().width),
  );
  /** Rows of ROW_PX, or null when the tile is as tall as its content. */
  protected readonly shownHeight = computed(() =>
    this.preview() ? this.preview()!.height : clampHeight(this.tile().height),
  );
  private drag: {
    edge: 'e' | 's' | 'se';
    x: number;
    y: number;
    px: number;
    py: number;
    column: number;
    gap: number;
  } | null = null;

  /** On the dashboard a chart fills its tile, which may be taller (its own height, or a taller tile in its row). */
  protected readonly fill = computed(() => this.editable() || this.full());
  private readonly boxHeight = signal(0);
  protected readonly chartHeight = computed(() =>
    this.fill() && this.boxHeight() > 0
      ? Math.max(120, Math.floor(this.boxHeight()))
      : this.height(),
  );
  private readonly plotBox = viewChild<ElementRef<HTMLElement>>('plotBox');

  private readonly loader = inject(TileLoader);
  private readonly clock = inject(DataClock);
  private readonly data = inject(DataService);

  protected readonly view = resource({
    // New data from fbmcp-c's live stream bumps the version, and the tile reads again.
    params: () =>
      isStatus(this.tile().spec.kind)
        ? undefined
        : { spec: this.tile().spec, v: this.data.version(), at: this.clock.at() },
    loader: ({ params }) => this.loader.load(params.spec, params.at),
  });

  protected readonly width = computed(() => clampWidth(this.tile().width));

  /** The tile's content height in px: what it needs, not what its grid area stretches it to. */
  private readonly contentHeight = signal(0);
  /** The grid rows the tile spans on the dashboard. */
  protected readonly span = computed(() => rowSpan(this.shownHeight(), this.contentHeight()));
  private readonly bodyEl = viewChild<ElementRef<HTMLElement>>('body');

  constructor() {
    // A tile stretches to its grid area, as tall as the rows it spans. What it needs is its height less the stretch
    // (the body's and the plot's room beyond their content), so the span never follows its own stretch: no loop.
    const hostRo = new ResizeObserver(() => this.contentHeight.set(this.measureContent()));
    // After each render, as the body's children change when the data arrives or the chart changes.
    afterRenderEffect(() => {
      this.view.value();
      this.chart();
      hostRo.disconnect();
      const body = this.bodyEl()?.nativeElement;
      if (!this.editable() || this.shownHeight() || !body) return;
      hostRo.observe(this.host.nativeElement);
      hostRo.observe(body);
      for (const c of Array.from(body.children)) hostRo.observe(c);
    });
    inject(DestroyRef).onDestroy(() => hostRo.disconnect());

    // The plot box is laid out by CSS (the chart inside does not size it), so its height can be read back.
    const ro = new ResizeObserver((entries) =>
      this.boxHeight.set(entries[0]?.contentRect.height ?? 0),
    );
    effect(() => {
      ro.disconnect();
      const el = this.plotBox()?.nativeElement;
      if (el && this.fill()) ro.observe(el);
    });
    inject(DestroyRef).onDestroy(() => ro.disconnect());
  }

  /**
   * What the tile needs, in px: its height with the body's content in place of the body (which stretches or
   * shrinks with the grid area), less the plot's room beyond its least height.
   */
  private measureContent(): number {
    const host = this.host.nativeElement;
    const body = this.bodyEl()?.nativeElement;
    if (!body) return host.offsetHeight;
    // Layout heights, not getBoundingClientRect: a kept tile flies in from the chat scaled down (a transform), and
    // the first measure lands mid-flight. A scaled measure would give it too few rows, and nothing measures again.
    const height = (el: Element) =>
      el instanceof HTMLElement ? el.offsetHeight : el.getBoundingClientRect().height;
    // The body's content: its children in flow, with the gaps between them.
    const kids = Array.from(body.children);
    const bodyGap = parseFloat(getComputedStyle(body).rowGap) || 0;
    let content = kids.reduce((a, k) => a + height(k), 0) + bodyGap * Math.max(0, kids.length - 1);
    const plot = this.plotBox()?.nativeElement;
    if (plot) content -= Math.max(0, height(plot) - (parseFloat(plot.style.minHeight) || 0));
    // The tile: its padding and border, the head, the body's content and the gaps (grips and badges are on top).
    const css = getComputedStyle(host);
    const rows = Array.from(host.children).filter(
      (c) => getComputedStyle(c).position !== 'absolute',
    );
    const px =
      ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce(
        (a, k) => a + (parseFloat(css[k as 'paddingTop']) || 0),
        0,
      ) +
      rows.reduce((a, c) => a + (c === body ? content : height(c)), 0) +
      (parseFloat(css.rowGap) || 0) * Math.max(0, rows.length - 1);
    return Number.isFinite(px) ? Math.ceil(px) : 0;
  }

  /** The grips snap the width to the grid's useful widths (a quarter ... the whole row) and the height to rows. */
  protected startResize(e: PointerEvent, edge: 'e' | 's' | 'se'): void {
    const grid = this.host.nativeElement.parentElement;
    if (!grid || e.button !== 0) return;
    const css = getComputedStyle(grid);
    const columns = css.gridTemplateColumns.split(' ').length;
    if (columns < GRID_COLUMNS && edge !== 's') return;
    const gap = parseFloat(css.columnGap) || 0;
    const column = (grid.clientWidth - gap * (columns - 1)) / columns;
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const box = this.host.nativeElement.getBoundingClientRect();
    this.drag = { edge, x: e.clientX, y: e.clientY, px: box.width, py: box.height, column, gap };
    this.preview.set({ width: this.width(), height: this.shownHeight() });
  }

  protected resizeMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d) return;
    let width = this.width();
    let height = clampHeight(this.tile().height);
    if (d.edge !== 's') {
      const px = d.px + e.clientX - d.x;
      width = nearestWidth((px + d.gap) / (d.column + d.gap));
    }
    if (d.edge !== 'e') {
      height = clampHeight(Math.round((d.py + e.clientY - d.y + GRID_GAP) / ROW_PX));
    }
    this.preview.set({ width, height });
  }

  protected endResize(): void {
    const p = this.preview();
    this.drag = null;
    this.preview.set(null);
    if (p && (p.width !== this.width() || p.height !== clampHeight(this.tile().height)))
      this.resize.emit(p);
  }

  protected cancelResize(): void {
    this.drag = null;
    this.preview.set(null);
  }

  protected sizeLabel(p: { width: number; height: number | null }): string {
    const w = TILE_WIDTHS.find((x) => x.cols === p.width)?.name ?? `${p.width}/${GRID_COLUMNS}`;
    return p.height ? `${w} · ${p.height} rows tall` : `${w} width`;
  }

  protected readonly about = computed(() => describeSpec(this.tile().spec));
  protected readonly subtitle = computed(() => {
    const s = this.tile().spec;
    if (s.kind === 'note') return '';
    const list = specWorkflows(s);
    const wfs = list.length ? workflowsText(list) : '';
    if (isStatus(s.kind)) {
      const what = s.kind === 'attention' ? 'Last 24 hours, against the usual day' : 'Now';
      return [what, wfs].filter(Boolean).join(' · ');
    }
    const v = this.view.value();
    const parts = [v?.range.label ?? ''];
    if (wfs) parts.push(wfs);
    if (s.terminal) parts.push(s.terminal);
    if (s.compare) parts.push('vs the period before');
    return parts.filter(Boolean).join(' · ');
  });

  protected readonly change = computed(() => {
    const v = this.view.value();
    return v?.kind === 'total' && v.total.previous !== null
      ? compareToUsual(v.total.total, v.total.previous)
      : null;
  });

  /** A ranked row's change gets a color only when it is far from the period before, like every other number. */
  /** A source against the period before, as "2.7×" like everywhere else; the exact change is in the tooltip. */
  protected rankCmp(value: number, delta: number): Comparison | null {
    return compareToUsual(value, value - delta);
  }

  /** A workflows tile's row or cell: Explore at that workflow, over the tile's time or that cell's. */
  protected openWorkflow(workflow: string, range?: { from: number; to: number }): void {
    const link = specToExplore(this.tile().spec, this.clock.at());
    const q: Record<string, string> = { ...link.query, wf: workflow };
    if (range) {
      delete q['range'];
      q['from'] = new Date(range.from * 1000).toISOString();
      q['to'] = new Date(range.to * 1000).toISOString();
    }
    void this.router.navigate(link.path, { queryParams: q });
  }

  protected readonly spark = computed(() => {
    const v = this.view.value();
    if (v?.kind !== 'total' || v.total.days.length < 2) return null;
    return path(
      v.total.days.map((d, i) => ({ x: i, y: d.value })),
      28,
    );
  });

  protected readonly chart = computed(() => chartOf(this.tile().spec));
  protected readonly charts = computed(() => chartsOfSpec(this.tile().spec));
  /** What an empty chart says: rule tiles count instances, the others matches. */
  protected readonly emptyText = computed(() =>
    this.tile().spec.kind === 'ruleOutcomes'
      ? 'No rule instances in this period.'
      : this.tile().spec.kind === 'ruleDurations'
        ? 'No timed rule instances in this period.'
        : 'No matches in this period.',
  );
  protected readonly timeStyle = computed(() => {
    const c = this.chart();
    return c === 'line' || c === 'area' ? c : 'bar';
  });
  /** Pie, histogram and heatmap fill a tile with a set height and the expanded view; elsewhere they get height(). */
  protected readonly shapeHeight = computed(() =>
    (this.editable() && this.shownHeight()) || this.full() ? null : this.height(),
  );
  protected readonly rankName = computed(() => {
    const s = this.tile().spec;
    if (s.kind === 'measures') return s.dimension || 'Rows';
    return s.kind === 'terminals' ? 'Source' : (s.category ?? 'Value');
  });
  protected readonly Math = Math;
  protected readonly measureText = measureText;
  protected readonly rankMax = rankMax;
  protected readonly rankBarPct = rankBarPct;
  protected readonly axisOf = spreadAxis;
  /** The top group against everyone as a table: the value, how many of each group have it, and the shares. */
  protected cohortTable(c: CohortData): { head: string[]; rows: string[][] } {
    const share = (n: number, t: number) => (t ? `${Math.round((1000 * n) / t) / 10}%` : '–');
    return {
      head: [c.factor, 'All', 'All %', c.topLabel, 'Top %'],
      rows: c.rows.map((r) => [
        r.name,
        String(r.all),
        share(r.all, c.allTotal),
        String(r.top),
        share(r.top, c.topTotal),
      ]),
    };
  }
  /** A two-factor grid as a table: a row per value of the first factor, a column per value of the second. */
  protected gridTable(g: GridData): { head: string[]; rows: string[][] } {
    return {
      head: [`${g.rowLabel} \\ ${g.colLabel}`, ...g.cols],
      rows: g.rows.map((r, i) => [
        r,
        ...g.values[i].map((v) => (v === null ? '–' : measureText(v))),
      ]),
    };
  }
  /** True when a row has its 10th–90th percentiles. */
  protected hasBand = (rows: readonly RankRow[]) =>
    rows.some((r) => r.low != null && r.high != null);
  /**
   * How a ranking is drawn: bars, or dots on an axis that fits the values. Averages and the like do not start at zero
   * (18 and 18.5 would look the same as bars from 0), so they take the dot axis even when "bar" is asked.
   */
  protected rankChart(v: { additive?: boolean }): Chart | 'dots' {
    const c = this.chart();
    return c === 'spread' || (c === 'bar' && v.additive === false) ? 'dots' : c;
  }
  /** What an empty ranking says, in words that point at what to change. */
  protected emptyRank(v: { what?: string }): string {
    const s = this.tile().spec;
    if (!v.what) return 'No matches in this period.';
    const what = [
      s.measure ? `“${s.measure}”` : 'rows',
      s.dimension ? `grouped by “${s.dimension}”` : '',
    ]
      .filter(Boolean)
      .join(' ');
    return `Nothing to show: ${s.workflow ?? s.dimensionWorkflow} has no ${what}. Check that the measure and the dimension belong to these workflows.`;
  }
  protected readonly pos = spreadPos;
  protected spreadBars(d: MeasureDistributionDto) {
    return distributionBars(d.points);
  }
  protected spreadTable(d: MeasureDistributionDto): { head: string[]; rows: string[][] } {
    const row = (name: string, v: number | string | null) => [name, measureText(v)];
    return {
      head: ['Statistic', 'Value'],
      rows: [
        row('Rows', d.n),
        row('Average', d.mean),
        row('Lowest', d.min),
        row('10th percentile', d.p10),
        row('25th percentile', d.p25),
        row('Median', d.p50),
        row('75th percentile', d.p75),
        row('90th percentile', d.p90),
        row('Highest', d.max),
        ...(+d.invalid ? [row('Not a number', d.invalid)] : []),
      ],
    };
  }

  protected slices(v: { chart: ChartData }) {
    return seriesSlices(v.chart);
  }
  protected bins(v: { chart: ChartData }) {
    return histogramBins(bucketValues(v.chart));
  }
  protected rankBins(rows: RankRow[]) {
    return histogramBins(rows.map((r) => r.value));
  }
  protected readonly CHART_NAMES = CHART_NAMES;
  protected readonly bucketUnit = bucketUnit;
  protected readonly seriesTable = seriesTable;
  protected readonly rankSlices = rankSlices;
  protected readonly rankTable = rankTable;

  protected readonly signed = signed;
  protected readonly seriesVar = seriesVar;
}

function clampWidth(w: number | string | undefined): number {
  return Math.min(GRID_COLUMNS, Math.max(1, Math.round(Number(w)) || GRID_COLUMNS / 2));
}

function clampHeight(h: number | string | null | undefined): number | null {
  const n = Math.round(Number(h));
  return h === null || h === undefined || !n
    ? null
    : Math.min(TILE_HEIGHT.max, Math.max(TILE_HEIGHT.min, n));
}

/** The snap width closest to a width in columns. */
function nearestWidth(columns: number): number {
  return TILE_WIDTHS.reduce((a, b) =>
    Math.abs(b.cols - columns) < Math.abs(a.cols - columns) ? b : a,
  ).cols;
}

/** An SVG path through the points, scaled into a 100-wide box of the given height. */
function path(points: { x: number; y: number }[], height: number): string {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const sx = (x: number) => (x1 === x0 ? 50 : ((x - x0) / (x1 - x0)) * 100);
  const sy = (y: number) =>
    y1 === y0 ? height / 2 : height - 2 - ((y - y0) / (y1 - y0)) * (height - 4);
  return points
    .map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(2)},${sy(p.y).toFixed(2)}`)
    .join('');
}
