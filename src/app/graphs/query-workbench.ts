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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { QueryFilter } from '../data/models/analytics';
import type { Workflow } from '../data/models/workflows';
import { GridChart } from '../charts/grid-chart';
import { TimeChart, TimeRange } from '../charts/time-chart';
import { Pin } from '../dashboards/pin';
import { QueryWorkbenchBloc } from './query-workbench.bloc';

/**
 * One question on the data as a sentence to change ("Show average price by district and type"), its filters and its
 * answer as a chart or a table. A click on a value narrows to it; Pin keeps the answer on a board.
 */
@Component({
  selector: 'app-query-workbench',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [QueryWorkbenchBloc],
  imports: [TimeChart, GridChart, Pin],
  template: `
    <section class="panel wb" aria-label="The question">
      <div class="wb-head">
        <div class="wb-controls">
          <label class="ctl">
            <span class="word">Show</span>
            <select
              class="input"
              aria-label="What to show"
              [value]="activeMetric()"
              (change)="pickMetric($any($event.target).value)"
            >
              @for (m of metricOptions(); track m.field) {
                <option [value]="m.field" [selected]="m.field === activeMetric()">
                  {{ m.label }}
                </option>
              }
            </select>
          </label>

          @if (activeMetric()) {
            <label class="ctl">
              <span class="word">as</span>
              <select
                class="input"
                aria-label="How to sum it up"
                [value]="activeAgg()"
                (change)="pickAgg($any($event.target).value)"
              >
                <option value="avg" [selected]="activeAgg() === 'avg'">average</option>
                <option value="sum" [selected]="activeAgg() === 'sum'">total</option>
                <option value="min" [selected]="activeAgg() === 'min'">lowest</option>
                <option value="max" [selected]="activeAgg() === 'max'">highest</option>
                <option value="p50" [selected]="activeAgg() === 'p50'">middle value</option>
                <option value="p90" [selected]="activeAgg() === 'p90'">value 90% are below</option>
                <option value="first" [selected]="activeAgg() === 'first'">first</option>
                <option value="last" [selected]="activeAgg() === 'last'">last</option>
                <option value="count" [selected]="activeAgg() === 'count'">number of values</option>
              </select>
            </label>
          }

          <label class="ctl">
            <span class="word">by</span>
            <select
              class="input"
              aria-label="Split by"
              [value]="dim1()"
              (change)="pickDim1($any($event.target).value)"
            >
              <option value="" [selected]="!dim1()">nothing (one figure)</option>
              @for (d of dimensionOptions(); track d.id) {
                <option [value]="d.id" [selected]="d.id === dim1()">{{ d.label }}</option>
              }
            </select>
          </label>

          @if (dim1()) {
            <label class="ctl">
              <span class="word">and</span>
              <select
                class="input"
                aria-label="And split by"
                [value]="dim2()"
                (change)="pickDim2($any($event.target).value)"
              >
                <option value="" [selected]="!dim2()">nothing else</option>
                @for (d of secondaryDimensions(); track d.id) {
                  <option [value]="d.id" [selected]="d.id === dim2()">{{ d.label }}</option>
                }
              </select>
            </label>
          }
        </div>

        <div class="wb-right">
          @if (dim1()) {
            <div class="seg-mini" role="group" aria-label="Chart or table">
              <button type="button" [class.on]="vizMode() === 'auto'" (click)="setVizMode('auto')">
                Chart
              </button>
              <button
                type="button"
                [class.on]="vizMode() === 'table'"
                (click)="setVizMode('table')"
              >
                Table
              </button>
            </div>
          }
          <app-pin [options]="pinSpecs()" />
        </div>
      </div>

      <div class="filter-strip">
        <span class="faint strip-label">Filters</span>
        @for (f of filters(); track $index; let i = $index) {
          <span class="chip-flt mono">
            <span>{{ labelOf(f.field) }} {{ opSymbol(f.op) }} {{ filterText(f) }}</span>
            <button type="button" aria-label="Remove filter" (click)="removeFilter(i)">✕</button>
          </span>
        }
        <button
          type="button"
          class="btn small"
          [attr.aria-expanded]="addingFilter()"
          (click)="toggleFilterForm(!addingFilter())"
        >
          + Filter
        </button>
        @if (filters().length) {
          <button type="button" class="link-btn faint" (click)="clearFilters()">Clear all</button>
        }
      </div>

      @if (addingFilter()) {
        <div class="add-flt fade-in">
          <select
            class="input small"
            aria-label="Filter field"
            [value]="draftField()"
            (change)="draft('draftField', $any($event.target).value)"
          >
            @for (f of filterableFields(); track f.id) {
              <option [value]="f.id">{{ f.label }}</option>
            }
          </select>
          <select
            class="input small"
            aria-label="Filter operator"
            [value]="draftOp()"
            (change)="draft('draftOp', $any($event.target).value)"
          >
            <option value="eq">is</option>
            <option value="neq">is not</option>
            <option value="contains">contains</option>
            <option value="range">is between</option>
            <option value="isNull">is empty</option>
            <option value="notNull">has a value</option>
          </select>
          @if (draftOp() === 'range') {
            <input
              type="number"
              class="input small num"
              placeholder="Min"
              aria-label="Minimum"
              [value]="draftMin()"
              (input)="draft('draftMin', $any($event.target).value)"
            />
            <input
              type="number"
              class="input small num"
              placeholder="Max"
              aria-label="Maximum"
              [value]="draftMax()"
              (input)="draft('draftMax', $any($event.target).value)"
            />
          } @else if (draftOp() !== 'isNull' && draftOp() !== 'notNull') {
            <input
              type="text"
              class="input small val"
              placeholder="Value"
              aria-label="Filter value"
              [value]="draftValue()"
              (input)="draft('draftValue', $any($event.target).value)"
              (keydown.enter)="applyDraftFilter()"
            />
          }
          <button type="button" class="btn primary small" (click)="applyDraftFilter()">
            Apply
          </button>
          <button type="button" class="btn small" (click)="toggleFilterForm(false)">Cancel</button>
        </div>
      }

      @if (!allowed()) {
        <div class="budget-note fade-in" role="status">
          <p class="muted">
            This reads every record of the period, which can take a while. A week, or one
            {{ sourceLabel().toLowerCase() }}, answers at once.
          </p>
          <div class="note-actions">
            <button type="button" class="btn small" (click)="narrowTo7d()">Show 7 days</button>
            <button type="button" class="btn small" (click)="askAnyway()">Show it all</button>
          </div>
        </div>
      } @else if (result.error()) {
        <div class="error-box" style="margin-top: 12px">
          This question could not be answered. Change it, or remove a filter.
        </div>
      } @else if (result.value(); as res) {
        @if (insights().length) {
          <ul class="insights" aria-label="Insights">
            @for (line of insights(); track line) {
              <li>{{ line }}</li>
            }
          </ul>
        }

        @if (!Number(res.totalRows)) {
          <p class="muted empty-note">
            Nothing matches. Remove a filter or choose a longer period.
          </p>
        } @else if (vizMode() === 'auto' && isTimeSeries() && timeChart(); as tc) {
          <div class="chart-wrap">
            <app-time-chart
              [data]="tc"
              [mode]="'line'"
              [height]="260"
              (bucketClick)="zoomTo($event)"
              (rangeSelect)="zoomTo($event)"
            />
          </div>
        } @else if (vizMode() === 'auto' && res.groupColumns.length === 2 && gridData(); as gd) {
          <div class="grid-wrap">
            <app-grid-chart [data]="gd" />
          </div>
        } @else if (vizMode() === 'auto' && res.groupColumns.length === 1) {
          <div class="bars-list" role="list">
            @for (r of rankedRows(); track r.key) {
              <button
                type="button"
                class="bar-row"
                role="listitem"
                [title]="'Filter by ' + r.key"
                (click)="drillIntoValue(r.rawKey)"
              >
                <span class="bar-name mono">{{ r.key }}</span>
                <span class="bar-track">
                  <span class="bar-fill" [style.width.%]="r.pct"></span>
                </span>
                <span class="bar-val mono">{{ r.formatted }}</span>
                <span class="bar-n faint mono">{{ r.nText }}</span>
              </button>
            }
          </div>
        } @else if (res.groupColumns.length === 0) {
          <div class="kpi-strip">
            <div class="kpi-card">
              <span class="faint kpi-label">{{ primaryMetricLabel() }}</span>
              <strong class="mono kpi-val">{{ overallFormatted() }}</strong>
            </div>
            <div class="kpi-card">
              <span class="faint kpi-label">Records</span>
              <strong class="mono kpi-val">{{ Number(res.totalRows).toLocaleString() }}</strong>
            </div>
          </div>
        } @else {
          <div tabindex="0" role="region" aria-label="Query results" class="table-wrapper">
            <table [style]="tableLabelVars()">
              <thead>
                <tr>
                  @for (g of res.groupColumns; track g) {
                    <th>{{ labelOf(g) }}</th>
                  }
                  <th class="r">{{ primaryMetricLabel() }}</th>
                  @if (activeMetric()) {
                    <th class="r">Records</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (row of res.rows; track $index) {
                  <tr>
                    <th scope="row" class="mono">
                      {{ row.keys[0] ?? '(empty)' }}
                    </th>
                    @if (res.groupColumns.length > 1) {
                      <td class="mono">{{ row.keys[1] ?? '(empty)' }}</td>
                    }
                    <td class="r mono">{{ formatMetricCell(row.values[res.metricColumns[0]]) }}</td>
                    @if (activeMetric()) {
                      <td class="r mono muted">{{ Number(row.count).toLocaleString() }}</td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }

        <div class="wb-foot">
          <span class="faint mono">
            {{ Number(res.totalRows).toLocaleString() }} {{ many() }}
            @if (res.groupColumns.length) {
              in {{ Number(res.totalGroups).toLocaleString() }} groups
            }
          </span>
          @if (Number(res.totalGroups) > pageSize()) {
            <div class="pager">
              <button
                type="button"
                class="btn small"
                [disabled]="page() <= 1"
                (click)="setPage(page() - 1)"
              >
                Prev
              </button>
              <span class="mono muted">Page {{ page() }}</span>
              <button
                type="button"
                class="btn small"
                [disabled]="page() * pageSize() >= Number(res.totalGroups)"
                (click)="setPage(page() + 1)"
              >
                Next
              </button>
            </div>
          }
        </div>
      } @else {
        <div style="margin-top: 14px"><div class="skeleton" style="height: 180px"></div></div>
      }
    </section>
  `,
  styles: `
    .wb {
      padding: var(--sp-5) var(--sp-6);
    }
    .wb-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
      flex-wrap: wrap;
    }
    /* The controls read as one sentence: "Show duration as average grouped by terminal". */
    .wb-controls {
      display: flex;
      gap: var(--sp-2) var(--sp-3);
      flex-wrap: wrap;
      align-items: baseline;
      font-size: var(--fs-xl);
      font-weight: var(--fw-strong);
      letter-spacing: var(--tracking-tight);
    }
    .wb-right {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .ctl {
      display: inline-flex;
      align-items: baseline;
      gap: var(--sp-3);
    }
    .word {
      color: var(--fg-3);
      font-weight: var(--fw-medium);
    }
    .ctl select.input {
      height: auto;
      padding: 2px 28px 4px 2px;
      border: 0;
      border-bottom: 2px solid var(--line-strong);
      border-radius: 0;
      background-color: transparent;
      font: inherit;
      color: var(--fg);
      cursor: pointer;
      transition: border-color var(--t-fast) var(--ease);
    }
    .ctl select.input:hover,
    .ctl select.input:focus {
      border-bottom-color: var(--accent);
    }
    .seg-mini {
      display: inline-flex;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      overflow: hidden;
    }
    .seg-mini button {
      border: 0;
      background: var(--surface);
      color: var(--fg-2);
      padding: 5px 10px;
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .seg-mini button.on {
      background: var(--accent);
      color: var(--accent-fg);
      font-weight: var(--fw-medium);
    }
    .filter-strip {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: var(--sp-4);
      padding-top: var(--sp-4);
      border-top: 1px solid var(--line);
    }
    .strip-label {
      font-size: var(--fs-xs);
    }
    .chip-flt {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 8px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line-strong);
      background: var(--bg);
      font-size: var(--fs-xs);
    }
    .chip-flt button {
      border: 0;
      background: transparent;
      color: var(--fg-3);
      cursor: pointer;
      padding: 0 2px;
      font-size: var(--fs-2xs);
    }
    .chip-flt button:hover {
      color: var(--fg);
    }
    .link-btn {
      border: 0;
      background: none;
      cursor: pointer;
      font-size: var(--fs-xs);
      text-decoration: underline;
    }
    .add-flt {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      align-items: center;
      margin-top: 10px;
      padding: 10px;
      background: var(--bg);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
    }
    .add-flt .num {
      width: 96px;
    }
    .add-flt .val {
      width: 180px;
    }
    .insights {
      margin: 14px 0 0;
      padding: 10px 14px 10px 28px;
      background: var(--bg);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      font-size: var(--fs-sm);
      line-height: 1.5;
    }
    .empty-note {
      margin: 18px 0 6px;
      font-size: var(--fs-sm);
    }
    .chart-wrap,
    .grid-wrap {
      margin-top: 14px;
    }
    .kpi-strip {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 14px;
    }
    .kpi-card {
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      padding: 12px 16px;
      background: var(--bg);
      min-width: 160px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .kpi-label {
      font-size: var(--fs-xs);
    }
    .kpi-val {
      font-size: var(--fs-xl);
      font-weight: var(--fw-strong);
    }
    .bars-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 14px;
    }
    .bar-row {
      display: grid;
      grid-template-columns: minmax(120px, 220px) 1fr minmax(72px, auto) auto;
      align-items: center;
      gap: 10px;
      border: 1px solid transparent;
      border-radius: var(--r-sm);
      background: transparent;
      color: var(--fg);
      padding: 5px 8px;
      text-align: left;
      cursor: pointer;
    }
    .bar-row:hover {
      background: var(--hover);
      border-color: var(--line);
    }
    .bar-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--fs-sm);
    }
    .bar-track {
      height: 8px;
      border-radius: var(--r-pill);
      background: var(--line);
      overflow: hidden;
    }
    .bar-fill {
      display: block;
      height: 100%;
      background: var(--s1);
      border-radius: var(--r-pill);
    }
    .bar-val {
      font-size: var(--fs-sm);
      font-weight: var(--fw-medium);
      text-align: right;
    }
    .bar-n {
      font-size: var(--fs-xs);
      min-width: 56px;
      text-align: right;
    }
    .table-wrapper {
      margin-top: 14px;
      overflow: auto;
      max-inline-size: 100%;
      max-block-size: min(480px, 70vh);
      container-type: inline-size;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
    }
    .table-wrapper table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
      font-size: var(--fs-sm);
    }
    .table-wrapper thead th {
      position: sticky;
      inset-block-start: 0;
      z-index: 2;
      background: var(--bg);
      border-bottom: 1px solid var(--line);
      padding: 8px 12px;
      text-align: left;
      font-weight: var(--fw-medium);
      color: var(--fg-2);
    }
    .table-wrapper tbody th {
      position: sticky;
      inset-inline-start: 0;
      z-index: 1;
      background: var(--surface);
      padding: 8px 12px;
      text-align: left;
      font-weight: var(--fw-medium);
      border-bottom: 1px solid var(--line);
    }
    .table-wrapper td {
      padding: 8px 12px;
      border-bottom: 1px solid var(--line);
      white-space: nowrap;
    }
    .table-wrapper th.r,
    .table-wrapper td.r {
      text-align: right;
    }
    @container (width < 600px) {
      .table-wrapper table,
      .table-wrapper thead,
      .table-wrapper tbody,
      .table-wrapper tr,
      .table-wrapper th,
      .table-wrapper td {
        display: block;
      }
      .table-wrapper thead {
        display: none;
      }
      .table-wrapper tr {
        margin-block-end: 10px;
        border: 1px solid var(--line);
        border-radius: var(--r-sm);
      }
      .table-wrapper tbody th {
        position: sticky;
        inset-block-start: 0;
        z-index: 2;
        background: var(--bg);
      }
      .table-wrapper td {
        text-align: left !important;
        border-bottom: 1px solid var(--line);
      }
      .table-wrapper td:nth-child(2)::before {
        content: var(--label-2, 'Group 2') ': ';
        color: var(--fg-3);
      }
      .table-wrapper td:nth-child(3)::before {
        content: var(--label-3, 'Value') ': ';
        color: var(--fg-3);
      }
      .table-wrapper td:nth-child(4)::before {
        content: var(--label-4, 'Rows') ': ';
        color: var(--fg-3);
      }
    }
    .wb-foot {
      margin-top: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      font-size: var(--fs-xs);
    }
    .budget-note {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 12px;
      padding: 12px 14px;
      border: 1px dashed var(--line-strong);
      border-radius: var(--r-md);
      background: var(--surface);
      font-size: var(--fs-sm);
    }
    .note-actions {
      display: flex;
      gap: var(--sp-2);
    }
    .budget-note p {
      margin: 0;
    }
    .pager {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
  `,
})
export class QueryWorkbench implements OnChanges {
  private readonly bloc = inject(QueryWorkbenchBloc);

  readonly workflow = input.required<string>();
  readonly workflows = input<readonly string[]>([]);
  readonly allWorkflows = input<readonly Workflow[]>([]);
  readonly untimed = input<boolean>(false);
  /** The rows have a time to group by. */
  readonly dated = input<boolean>(true);
  /** Ask before reading a long period of log rows. */
  readonly careful = input<boolean>(false);
  readonly fromIso = input<string | undefined>(undefined);
  readonly toIso = input<string | undefined>(undefined);
  readonly terminal = input<string | undefined>(undefined);
  readonly sourceLabel = input<string>('Source');
  readonly initialMetric = input<string | undefined>(undefined);
  readonly initialDim = input<string | undefined>(undefined);
  readonly initialDim2 = input<string | undefined>(undefined);
  readonly initialAgg = input<string | undefined>(undefined);
  readonly initialFilters = input<string | undefined>(undefined);

  readonly stateChange = output<Record<string, string | null>>();

  protected readonly Number = Number;
  protected readonly pageSize = this.bloc.pageSize;

  protected readonly draftOp = computed(() => this.bloc.state().draftOp);
  protected readonly draftValue = computed(() => this.bloc.state().draftValue);
  protected readonly draftMin = computed(() => this.bloc.state().draftMin);
  protected readonly draftMax = computed(() => this.bloc.state().draftMax);
  protected readonly addingFilter = computed(() => this.bloc.state().addingFilter);
  protected readonly vizMode = computed(() => this.bloc.state().vizMode);
  protected readonly draftField = computed(
    () => this.bloc.state().draftField ?? this.filterableFields()[0]?.id ?? '@source',
  );
  protected readonly metricOptions = this.bloc.metricOptions;
  protected readonly dimensionOptions = this.bloc.dimensionOptions;
  protected readonly secondaryDimensions = this.bloc.secondaryDimensions;
  protected readonly filterableFields = this.bloc.filterableFields;
  protected readonly activeMetric = this.bloc.activeMetric;
  protected readonly activeAgg = this.bloc.activeAgg;
  protected readonly dim1 = this.bloc.dim1;
  protected readonly dim2 = this.bloc.dim2;
  protected readonly filters = this.bloc.filters;
  protected readonly page = this.bloc.page;
  protected readonly allowed = this.bloc.allowed;
  protected readonly many = this.bloc.many;
  protected readonly result = this.bloc.result;
  protected readonly isTimeSeries = this.bloc.isTimeSeries;
  protected readonly primaryMetricLabel = this.bloc.primaryMetricLabel;
  protected readonly insights = this.bloc.insights;
  protected readonly overallFormatted = this.bloc.overallFormatted;
  protected readonly timeChart = this.bloc.timeChart;
  protected readonly gridData = this.bloc.gridData;
  protected readonly rankedRows = this.bloc.rankedRows;
  protected readonly tableLabelVars = this.bloc.tableLabelVars;
  protected readonly pinSpecs = this.bloc.pinSpecs;

  constructor() {
    this.bloc.changes.pipe(takeUntilDestroyed()).subscribe((patch) => this.stateChange.emit(patch));
  }

  ngOnChanges(): void {
    this.bloc.add({
      type: 'inputsChanged',
      workflow: this.workflow(),
      workflows: this.workflows(),
      allWorkflows: this.allWorkflows(),
      untimed: this.untimed(),
      dated: this.dated(),
      careful: this.careful(),
      fromIso: this.fromIso(),
      toIso: this.toIso(),
      terminal: this.terminal(),
      sourceLabel: this.sourceLabel(),
      initialMetric: this.initialMetric(),
      initialDim: this.initialDim(),
      initialDim2: this.initialDim2(),
      initialAgg: this.initialAgg(),
      initialFilters: this.initialFilters(),
    });
  }

  protected askAnyway(): void {
    this.bloc.add({ type: 'askedAnyway' });
  }

  protected narrowTo7d(): void {
    this.stateChange.emit({ range: '7d', from: null, to: null });
  }

  /** Clicking a bar or dragging a range narrows every panel, like clicking a bucket on a dashboard. */
  protected zoomTo(r: TimeRange): void {
    if (r.to - r.from <= 1) return;
    const from = new Date(r.from * 1000).toISOString();
    const to = new Date(r.to * 1000).toISOString();
    this.stateChange.emit({ from, to, range: null });
  }

  protected labelOf(field: string): string {
    return this.bloc.labelOf(field);
  }

  protected formatMetricCell(raw: number | string | null | undefined): string {
    return this.bloc.formatMetricCell(raw);
  }

  protected opSymbol(op: string): string {
    switch (op) {
      case 'eq':
        return 'is';
      case 'neq':
        return 'is not';
      case 'contains':
        return 'contains';
      case 'range':
        return 'is between';
      case 'in':
        return 'is one of';
      case 'isNull':
        return 'is empty';
      case 'notNull':
        return 'has a value';
      default:
        return op;
    }
  }

  protected filterText(f: QueryFilter): string {
    if (f.op === 'isNull' || f.op === 'notNull') return '';
    if (f.op === 'range') return `${f.min ?? 'any'} and ${f.max ?? 'any'}`;
    if (f.op === 'in') return f.values?.join(', ') ?? '';
    return f.value ?? '';
  }

  protected pickMetric(field: string): void {
    this.bloc.add({ type: 'metricPicked', field });
  }

  protected pickAgg(agg: string): void {
    this.bloc.add({ type: 'aggPicked', agg });
  }

  protected pickDim1(dim: string): void {
    this.bloc.add({ type: 'dim1Picked', dim });
  }

  protected pickDim2(dim: string): void {
    this.bloc.add({ type: 'dim2Picked', dim });
  }

  protected setVizMode(mode: 'auto' | 'table'): void {
    this.bloc.add({ type: 'vizModeSet', mode });
  }

  protected toggleFilterForm(open: boolean): void {
    this.bloc.add({ type: 'filterFormToggled', open });
  }

  protected draft(
    field: 'draftField' | 'draftOp' | 'draftValue' | 'draftMin' | 'draftMax',
    value: string,
  ): void {
    this.bloc.add({ type: 'draftChanged', field, value });
  }

  protected applyDraftFilter(): void {
    this.bloc.add({ type: 'draftApplied' });
  }

  protected drillIntoValue(value: string | null): void {
    // A time bucket is zoomed into, not filtered on.
    const dim = this.dim1();
    if (dim && dim !== '@time') this.bloc.add({ type: 'valueDrilled', value });
  }

  protected removeFilter(index: number): void {
    this.bloc.add({ type: 'filterRemoved', index });
  }

  protected clearFilters(): void {
    this.bloc.add({ type: 'filtersCleared' });
  }

  protected setPage(page: number): void {
    this.bloc.add({ type: 'pageSet', page });
  }
}
