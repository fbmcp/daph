// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  resource,
  signal,
} from '@angular/core';
import type {
  QueryFilterDto,
  QueryGroupByDto,
  QueryRequestDto,
  TileFilterSpec,
  TileSpec,
  WorkflowDto,
} from '../api/generated/models';
import { fieldLabel, formatFieldValue } from '../charts/format';
import { GridChart } from '../charts/grid-chart';
import { TimeChart, TimeRange } from '../charts/time-chart';
import { DataService } from '../core/data';
import { Dataset, datasetOf, FieldMeta, linkedBy, personalFields } from '../core/dataset';
import { Pin } from '../dashboards/pin';
import type { PinOption } from '../dashboards/spec';
import { rankBarPct } from '../dashboards/tile-measures';
import {
  buildQueryRequest,
  decodeQueryFilters,
  deriveInsights,
  dimKeyOf,
  encodeQueryFilters,
  parseDimKey,
  toQueryGrid,
  toQueryTimeChart,
  workbenchBudget,
} from './query-model';

export interface WorkbenchDimensionOption {
  id: string;
  field: string;
  workflow?: string;
  label: string;
  isTime?: boolean;
}

export interface WorkbenchMetricOption {
  field: string;
  label: string;
  meta?: FieldMeta;
}

/**
 * Multi-dimensional slice-and-dice workbench for a workspace: works identically for time-series
 * event workflows and dateless tabular/snapshot datasets. Supports 0D–2D grouping, linked
 * cross-workflow subject dimensions, instant bar-click filter drill-down, actionable insights,
 * and dashboard pinning (`kind: "query"`).
 */
@Component({
  selector: 'app-query-workbench',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TimeChart, GridChart, Pin],
  template: `
    <section class="panel wb" aria-label="Multi-dimensional analyzer">
      <div class="wb-head">
        <div class="wb-controls">
          <label class="ctl">
            <span class="faint">Metric</span>
            <select
              class="input"
              aria-label="Metric"
              [value]="activeMetric()"
              (change)="pickMetric($any($event.target).value)"
            >
              @for (m of metricOptions(); track m.field) {
                <option [value]="m.field">{{ m.label }}</option>
              }
            </select>
          </label>

          @if (activeMetric()) {
            <label class="ctl">
              <span class="faint">Agg</span>
              <select
                class="input"
                aria-label="Aggregation"
                [value]="activeAgg()"
                (change)="pickAgg($any($event.target).value)"
              >
                <option value="avg">Average</option>
                <option value="sum">Sum</option>
                <option value="min">Min</option>
                <option value="max">Max</option>
                <option value="p50">Median (p50)</option>
                <option value="p90">p90</option>
                <option value="first">First</option>
                <option value="last">Last</option>
                <option value="count">Count</option>
              </select>
            </label>
          }

          <label class="ctl">
            <span class="faint">Group by</span>
            <select
              class="input"
              aria-label="Primary dimension"
              [value]="dim1()"
              (change)="pickDim1($any($event.target).value)"
            >
              <option value="" [selected]="!dim1()">All rows (KPI)</option>
              @for (d of dimensionOptions(); track d.id) {
                <option [value]="d.id" [selected]="d.id === dim1()">{{ d.label }}</option>
              }
            </select>
          </label>

          @if (dim1()) {
            <label class="ctl">
              <span class="faint">Then by</span>
              <select
                class="input"
                aria-label="Secondary dimension"
                [value]="dim2()"
                (change)="pickDim2($any($event.target).value)"
              >
                <option value="" [selected]="!dim2()">None</option>
                @for (d of secondaryDimensions(); track d.id) {
                  <option [value]="d.id" [selected]="d.id === dim2()">{{ d.label }}</option>
                }
              </select>
            </label>
          }
        </div>

        <div class="wb-right">
          @if (dim1()) {
            <div class="seg-mini" role="group" aria-label="Visualization mode">
              <button type="button" [class.on]="vizMode() === 'auto'" (click)="vizMode.set('auto')">
                Auto
              </button>
              <button
                type="button"
                [class.on]="vizMode() === 'table'"
                (click)="vizMode.set('table')"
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
          (click)="addingFilter.set(!addingFilter())"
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
            (change)="draftField.set($any($event.target).value)"
          >
            @for (f of filterableFields(); track f.id) {
              <option [value]="f.id">{{ f.label }}</option>
            }
          </select>
          <select
            class="input small"
            aria-label="Filter operator"
            [value]="draftOp()"
            (change)="draftOp.set($any($event.target).value)"
          >
            <option value="eq">equals</option>
            <option value="neq">not equals</option>
            <option value="contains">contains</option>
            <option value="range">range</option>
            <option value="isNull">is empty</option>
            <option value="notNull">is present</option>
          </select>
          @if (draftOp() === 'range') {
            <input
              type="number"
              class="input small num"
              placeholder="Min"
              aria-label="Minimum"
              [value]="draftMin()"
              (input)="draftMin.set($any($event.target).value)"
            />
            <input
              type="number"
              class="input small num"
              placeholder="Max"
              aria-label="Maximum"
              [value]="draftMax()"
              (input)="draftMax.set($any($event.target).value)"
            />
          } @else if (draftOp() !== 'isNull' && draftOp() !== 'notNull') {
            <input
              type="text"
              class="input small val"
              placeholder="Value"
              aria-label="Filter value"
              [value]="draftValue()"
              (input)="draftValue.set($any($event.target).value)"
              (keydown.enter)="applyDraftFilter()"
            />
          }
          <button type="button" class="btn primary small" (click)="applyDraftFilter()">
            Apply
          </button>
          <button type="button" class="btn small" (click)="addingFilter.set(false)">Cancel</button>
        </div>
      }

      @if (!budget().ok) {
        <div class="budget-note fade-in" role="status">
          <p class="muted">{{ budgetReason() }}</p>
          <button type="button" class="btn small" (click)="narrowTo7d()">Switch to 7 days</button>
        </div>
      } @else if (result.error()) {
        <div class="error-box" style="margin-top: 12px">
          Could not run query. Verify field roles or filter syntax.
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
            No matching rows in this scope. Broaden the filters or range above.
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
              <span class="faint kpi-label">Matching rows</span>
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
                    <th class="r">Rows</th>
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
            {{ res.engine }} · {{ res.elapsedMs }} ms ·
            {{ Number(res.totalRows).toLocaleString() }} rows
            @if (res.groupColumns.length) {
              across {{ Number(res.totalGroups).toLocaleString() }} groups
            }
          </span>
          @if (Number(res.totalGroups) > pageSize) {
            <div class="pager">
              <button
                type="button"
                class="btn small"
                [disabled]="page() <= 1"
                (click)="page.set(page() - 1)"
              >
                Prev
              </button>
              <span class="mono muted">Page {{ page() }}</span>
              <button
                type="button"
                class="btn small"
                [disabled]="page() * pageSize >= Number(res.totalGroups)"
                (click)="page.set(page() + 1)"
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
      padding: 16px 18px;
      margin-top: 14px;
    }
    .wb-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
      flex-wrap: wrap;
    }
    .wb-controls {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      align-items: flex-end;
    }
    .wb-right {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .ctl {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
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
      font-size: 12px;
      cursor: pointer;
    }
    .seg-mini button.on {
      background: var(--accent);
      color: var(--accent-fg);
      font-weight: 500;
    }
    .filter-strip {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 12px;
      padding-top: 12px;
      border-top: 1px solid var(--line);
    }
    .strip-label {
      font-size: 12px;
    }
    .chip-flt {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 8px;
      border-radius: 999px;
      border: 1px solid var(--line-strong);
      background: var(--bg);
      font-size: 12px;
    }
    .chip-flt button {
      border: 0;
      background: transparent;
      color: var(--fg-3);
      cursor: pointer;
      padding: 0 2px;
      font-size: 11px;
    }
    .chip-flt button:hover {
      color: var(--fg);
    }
    .link-btn {
      border: 0;
      background: none;
      cursor: pointer;
      font-size: 12px;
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
      font-size: 13px;
      line-height: 1.5;
    }
    .empty-note {
      margin: 18px 0 6px;
      font-size: 13px;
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
      font-size: 12px;
    }
    .kpi-val {
      font-size: 22px;
      font-weight: 600;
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
      font-size: 12.5px;
    }
    .bar-track {
      height: 8px;
      border-radius: 999px;
      background: var(--line);
      overflow: hidden;
    }
    .bar-fill {
      display: block;
      height: 100%;
      background: var(--s1);
      border-radius: 999px;
    }
    .bar-val {
      font-size: 12.5px;
      font-weight: 500;
      text-align: right;
    }
    .bar-n {
      font-size: 11.5px;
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
      font-size: 12.5px;
    }
    .table-wrapper thead th {
      position: sticky;
      inset-block-start: 0;
      z-index: 2;
      background: var(--bg);
      border-bottom: 1px solid var(--line);
      padding: 8px 12px;
      text-align: left;
      font-weight: 500;
      color: var(--fg-2);
    }
    .table-wrapper tbody th {
      position: sticky;
      inset-inline-start: 0;
      z-index: 1;
      background: var(--surface);
      padding: 8px 12px;
      text-align: left;
      font-weight: 500;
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
      font-size: 11.5px;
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
      font-size: 13px;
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
export class QueryWorkbench {
  private readonly data = inject(DataService);

  readonly workflow = input.required<string>();
  readonly workflows = input<readonly string[]>([]);
  readonly allWorkflows = input<readonly WorkflowDto[]>([]);
  readonly untimed = input<boolean>(false);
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
  protected readonly pageSize = 50;

  protected readonly dataset = computed<Dataset>(() => {
    const wf = this.workflow();
    const dto = this.allWorkflows().find((w) => w.id === wf);
    return datasetOf(dto);
  });

  protected readonly personal = computed(() => personalFields([this.dataset()]));

  protected readonly metricOptions = computed<WorkbenchMetricOption[]>(() => {
    const ds = this.dataset();
    const pers = this.personal();
    const out: WorkbenchMetricOption[] = [{ field: '', label: 'Row count' }];
    for (const [field, role] of Object.entries(ds.fields)) {
      if (role !== 'measure' || pers.has(field)) continue;
      out.push({
        field,
        label: fieldLabel(field, ds.fieldMeta),
        meta: ds.fieldMeta[field],
      });
    }
    return out;
  });

  protected readonly dimensionOptions = computed<WorkbenchDimensionOption[]>(() => {
    const ds = this.dataset();
    const pers = this.personal();
    const out: WorkbenchDimensionOption[] = [];
    if (!this.untimed()) {
      out.push({ id: '@time', field: '@time', label: 'Time bucket', isTime: true });
    }
    out.push({ id: '@source', field: '@source', label: this.sourceLabel() });
    for (const [field, role] of Object.entries(ds.fields)) {
      if ((role === 'dimension' || role === 'id') && !pers.has(field)) {
        out.push({ id: field, field, label: fieldLabel(field, ds.fieldMeta) });
      }
    }
    const subjField = ds.subject?.field;
    if (subjField) {
      for (const peer of linkedBy(this.allWorkflows(), subjField)) {
        if (peer.id === this.workflow()) continue;
        const peerDto = this.allWorkflows().find((w) => w.id === peer.id);
        const peerDs = datasetOf(peerDto);
        const peerPers = personalFields([peerDs]);
        for (const [field, role] of Object.entries(peerDs.fields)) {
          if (role === 'dimension' && !peerPers.has(field)) {
            out.push({
              id: dimKeyOf(field, peer.id),
              field,
              workflow: peer.id,
              label: `${fieldLabel(field, peerDs.fieldMeta)} (${peer.id})`,
            });
          }
        }
      }
    }
    return out;
  });

  protected readonly activeMetric = linkedSignal(
    () => this.initialMetric() ?? this.metricOptions()[1]?.field ?? '',
  );
  protected readonly activeAgg = linkedSignal(() => {
    const init = this.initialAgg();
    if (init) return init;
    const m = this.activeMetric();
    return m ? (this.dataset().fieldMeta[m]?.defaultAgg ?? 'avg') : 'count';
  });
  protected readonly dim1 = linkedSignal(
    () => this.initialDim() ?? this.dimensionOptions()[0]?.id ?? '',
  );
  protected readonly dim2 = linkedSignal(() => this.initialDim2() ?? '');
  protected readonly filters = linkedSignal<QueryFilterDto[]>(() =>
    decodeQueryFilters(this.initialFilters()),
  );
  protected readonly page = signal(1);
  protected readonly vizMode = signal<'auto' | 'table'>('auto');

  protected readonly addingFilter = signal(false);
  protected readonly draftField = linkedSignal(() => this.filterableFields()[0]?.id ?? '@source');
  protected readonly draftOp = signal('eq');
  protected readonly draftValue = signal('');
  protected readonly draftMin = signal('');
  protected readonly draftMax = signal('');

  protected readonly secondaryDimensions = computed(() =>
    this.dimensionOptions().filter((d) => d.id !== this.dim1()),
  );

  protected readonly filterableFields = computed(() => {
    const ds = this.dataset();
    const pers = this.personal();
    const out: { id: string; label: string }[] = [{ id: '@source', label: this.sourceLabel() }];
    for (const [field, role] of Object.entries(ds.fields)) {
      if (role !== 'personal' && !pers.has(field)) {
        out.push({ id: field, label: fieldLabel(field, ds.fieldMeta) });
      }
    }
    return out;
  });

  protected readonly request = computed<QueryRequestDto>(() =>
    buildQueryRequest({
      workflow: this.workflow(),
      workflows: this.workflows(),
      untimed: this.untimed(),
      fromIso: this.fromIso(),
      toIso: this.toIso(),
      terminal: this.terminal(),
      filters: this.filters(),
      dim1: this.dim1() || undefined,
      dim2: this.dim2() || undefined,
      metricField: this.activeMetric() || undefined,
      agg: this.activeAgg(),
      page: this.page(),
      pageSize: this.pageSize,
    }),
  );

  protected readonly budget = computed(() =>
    workbenchBudget({
      untimed: this.untimed(),
      workflows: this.workflows().length || (this.workflow() ? 1 : 0),
      fromIso: this.fromIso(),
      toIso: this.toIso(),
      terminal: this.terminal(),
      filters: this.filters().length,
      dim1: this.dim1() || undefined,
      dim2: this.dim2() || undefined,
    }),
  );

  protected readonly budgetReason = computed(() => {
    const b = this.budget();
    return b.ok ? '' : b.reason;
  });

  protected readonly result = resource({
    params: () => (this.budget().ok ? { v: this.data.version(), req: this.request() } : undefined),
    loader: ({ params }) => this.data.queryAnalytics(params.req),
  });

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

  protected readonly isTimeSeries = computed(
    () => this.result.value()?.groupColumns.length === 1 && this.dim1() === '@time',
  );

  protected readonly primaryMetricLabel = computed(() => {
    const f = this.activeMetric();
    if (!f) return 'Rows';
    return `${this.labelOf(f)} (${this.activeAgg()})`;
  });

  protected readonly insights = computed(() =>
    deriveInsights(
      this.result.value(),
      this.dataset().fieldMeta,
      this.activeMetric() || undefined,
      this.activeMetric() ? this.activeAgg() : 'count',
    ),
  );

  protected readonly overallFormatted = computed(() => {
    const res = this.result.value();
    if (!res) return '—';
    const col = res.metricColumns[0];
    return this.formatMetricCell(res.overall[col]);
  });

  protected readonly timeChart = computed(() => {
    const res = this.result.value();
    if (!res) return null;
    return toQueryTimeChart(res, res.metricColumns[0], this.primaryMetricLabel());
  });

  protected readonly gridData = computed(() => {
    const res = this.result.value();
    if (!res || res.groupColumns.length < 2) return null;
    return toQueryGrid(
      res,
      res.metricColumns[0],
      this.labelOf(res.groupColumns[0]),
      this.labelOf(res.groupColumns[1]),
    );
  });

  protected readonly rankedRows = computed(() => {
    const res = this.result.value();
    if (!res || res.groupColumns.length !== 1) return [];
    const col = res.metricColumns[0];
    const items = res.rows.map((r) => {
      const rawKey = r.keys[0] ?? null;
      const val = r.values[col] == null ? null : Number(r.values[col]);
      return {
        rawKey,
        key: rawKey ?? '(empty)',
        val,
        count: Number(r.count),
      };
    });
    const maxVal = items.reduce(
      (m, x) => (x.val != null && Math.abs(x.val) > m ? Math.abs(x.val) : m),
      0,
    );
    return items.map((x) => ({
      ...x,
      pct: x.val != null && maxVal > 0 ? rankBarPct(Math.abs(x.val), maxVal) : 0,
      formatted: x.val != null ? this.formatMetricCell(x.val) : '—',
      nText: this.activeMetric() ? `${x.count.toLocaleString()} rows` : '',
    }));
  });

  protected readonly tableLabelVars = computed(() => {
    const res = this.result.value();
    if (!res) return '';
    const g2 = res.groupColumns[1] ? this.labelOf(res.groupColumns[1]) : this.primaryMetricLabel();
    const v = res.groupColumns.length > 1 ? this.primaryMetricLabel() : 'Rows';
    return `--label-2: "${g2.replace(/"/g, '')}"; --label-3: "${v.replace(/"/g, '')}"; --label-4: "Rows"`;
  });

  protected readonly pinSpecs = computed<PinOption[]>(() => {
    const wf = this.workflow();
    if (!wf) return [];
    const m = this.activeMetric();
    const agg = m ? this.activeAgg() : 'n';
    const g1 = parseDimKey(this.dim1(), wf);
    const g2 = parseDimKey(this.dim2(), wf);
    const groupBy = [g1, g2].filter((g): g is QueryGroupByDto => !!g).map((g) => g.field);
    const filters: TileFilterSpec[] = this.filters().map((f) => ({
      field: f.field,
      op: f.op,
      ...(f.value != null ? { value: f.value } : {}),
      ...(f.values != null ? { values: f.values } : {}),
      ...(f.min != null ? { min: f.min } : {}),
      ...(f.max != null ? { max: f.max } : {}),
      ...(f.workflow ? { workflow: f.workflow } : {}),
    }));
    const spec: TileSpec = {
      kind: 'query',
      title: `${this.primaryMetricLabel()}${g1 ? ' by ' + this.labelOf(g1.field) : ''}`,
      workflow: wf,
      ...(this.workflows().length > 1
        ? { workflows: [...this.workflows()], workflow: undefined }
        : {}),
      ...(m ? { measure: m } : {}),
      agg: agg === 'count' ? 'n' : (agg as TileSpec['agg']),
      ...(groupBy.length ? { groupBy } : {}),
      ...(filters.length ? { filters } : {}),
      ...(!this.untimed() && this.fromIso() && this.toIso()
        ? { from: this.fromIso(), to: this.toIso() }
        : {}),
      chart: this.isTimeSeries()
        ? 'line'
        : groupBy.length >= 2
          ? 'heatmap'
          : groupBy.length === 1
            ? 'bar'
            : 'table',
    };
    return [{ label: spec.title, spec }];
  });

  protected labelOf(field: string): string {
    const dot = field.indexOf('.');
    const clean = dot > 0 ? field.slice(dot + 1) : field;
    const colon = clean.indexOf(':');
    const finalName = colon > 0 ? clean.slice(colon + 1) : clean;
    return fieldLabel(finalName, this.dataset().fieldMeta);
  }

  protected formatMetricCell(raw: number | string | null | undefined): string {
    if (raw == null) return '—';
    const num = Number(raw);
    const m = this.activeMetric();
    if (!m) return Number.isFinite(num) ? Math.round(num).toLocaleString() : '—';
    return formatFieldValue(num, this.dataset().fieldMeta[m]);
  }

  protected opSymbol(op: string): string {
    switch (op) {
      case 'eq':
        return '=';
      case 'neq':
        return '≠';
      case 'contains':
        return '~';
      case 'range':
        return 'in';
      default:
        return op;
    }
  }

  protected filterText(f: QueryFilterDto): string {
    if (f.op === 'isNull' || f.op === 'notNull') return '';
    if (f.op === 'range') return `[${f.min ?? '-∞'}, ${f.max ?? '+∞'}]`;
    if (f.op === 'in') return f.values?.join(', ') ?? '';
    return f.value ?? '';
  }

  protected pickMetric(field: string): void {
    this.activeMetric.set(field);
    const nextAgg = field ? (this.dataset().fieldMeta[field]?.defaultAgg ?? 'avg') : 'count';
    this.activeAgg.set(nextAgg);
    this.page.set(1);
    this.emitParams({ m: field || null, agg: field ? nextAgg : null });
  }

  protected pickAgg(agg: string): void {
    this.activeAgg.set(agg);
    this.page.set(1);
    this.emitParams({ agg });
  }

  protected pickDim1(dim: string): void {
    this.dim1.set(dim);
    if (this.dim2() === dim) this.dim2.set('');
    this.page.set(1);
    this.emitParams({ dim: dim || null, dim2: this.dim2() || null });
  }

  protected pickDim2(dim: string): void {
    this.dim2.set(dim);
    this.page.set(1);
    this.emitParams({ dim2: dim || null });
  }

  protected applyDraftFilter(): void {
    const rawField = this.draftField();
    const colon = rawField.indexOf(':');
    const field = colon > 0 ? rawField.slice(colon + 1) : rawField;
    const workflow = colon > 0 ? rawField.slice(0, colon) : undefined;
    const op = this.draftOp();
    let flt: QueryFilterDto | null = null;
    if (op === 'isNull' || op === 'notNull') {
      flt = { field, op, ...(workflow ? { workflow } : {}) };
    } else if (op === 'range') {
      const min = this.draftMin().trim() ? Number(this.draftMin()) : undefined;
      const max = this.draftMax().trim() ? Number(this.draftMax()) : undefined;
      if (min === undefined && max === undefined) return;
      flt = { field, op, min: min ?? null, max: max ?? null, ...(workflow ? { workflow } : {}) };
    } else {
      const v = this.draftValue().trim();
      if (!v) return;
      flt = { field, op, value: v, ...(workflow ? { workflow } : {}) };
    }
    const next = [...this.filters(), flt];
    this.filters.set(next);
    this.draftValue.set('');
    this.draftMin.set('');
    this.draftMax.set('');
    this.addingFilter.set(false);
    this.page.set(1);
    this.emitParams({ flt: encodeQueryFilters(next) ?? null });
  }

  protected drillIntoValue(rawVal: string | null): void {
    const g1 = parseDimKey(this.dim1(), this.workflow());
    if (!g1 || g1.field === '@time') return;
    const nextFlt: QueryFilterDto =
      rawVal === null
        ? { field: g1.field, op: 'isNull', ...(g1.workflow ? { workflow: g1.workflow } : {}) }
        : {
            field: g1.field,
            op: 'eq',
            value: rawVal,
            ...(g1.workflow ? { workflow: g1.workflow } : {}),
          };
    const next = [
      ...this.filters().filter((f) => !(f.field === g1.field && f.workflow === g1.workflow)),
      nextFlt,
    ];
    this.filters.set(next);
    const nextDim =
      this.dim2() ||
      this.dimensionOptions().find((d) => d.id !== this.dim1() && d.field !== '@time')?.id ||
      '';
    if (nextDim && nextDim !== this.dim1()) {
      this.dim1.set(nextDim);
      this.dim2.set('');
    }
    this.page.set(1);
    this.emitParams({
      flt: encodeQueryFilters(next) ?? null,
      dim: this.dim1() || null,
      dim2: null,
    });
  }

  protected removeFilter(index: number): void {
    const next = this.filters().filter((_, i) => i !== index);
    this.filters.set(next);
    this.page.set(1);
    this.emitParams({ flt: encodeQueryFilters(next) ?? null });
  }

  protected clearFilters(): void {
    this.filters.set([]);
    this.page.set(1);
    this.emitParams({ flt: null });
  }

  private emitParams(patch: Record<string, string | null>): void {
    this.stateChange.emit(patch);
  }
}
