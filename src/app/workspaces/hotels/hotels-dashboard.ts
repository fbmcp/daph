// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { TimeChart } from '../../charts/time-chart';
import { plural } from '../../core/dataset';
import { WaterfallChart } from '../../charts/waterfall-chart';
import { RowDrawer } from '../../graphs/row-drawer';
import { RowsTable } from '../../graphs/rows-table';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import { WorkspaceFlows } from '../shared/workspace-flows';
import { FacetPanel } from '../../ui/widgets/facet-panel';
import { KpiRibbon } from '../../ui/widgets/kpi-ribbon';
import { WorkspaceDef } from '../shared/workspace-resolver';
import { formatCurrencyCompact, HotelsConfig, ledgerLabel } from './hotels-model';
import { HotelsBloc } from './hotels.bloc';

/**
 * Dedicated Entities dashboard (`preset: "hotels"`):
 * Schema-agnostic & feed-independent: works identically on 1 flat records/operations file
 * or 3 linked statement + operations + records files. Optional panels hide cleanly when absent.
 */
@Component({
  selector: 'app-hotels-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HotelsBloc],
  host: { class: 'dash' },
  imports: [
    WorkspaceFlows,
    DrillBreadcrumbBar,
    KpiRibbon,
    TimeChart,
    WaterfallChart,
    FacetPanel,
    RowsTable,
    RowDrawer,
  ],
  template: `
    <div class="scope">
      <app-drill-breadcrumb-bar
        [workspace]="workspace()"
        [entities]="bloc.entities()"
        [showTime]="true"
        [showCompare]="bloc.entities().length >= 2"
        [compareLabel]="'Compare ' + plural(bloc.workspace().entityLabel).toLowerCase()"
      />
    </div>

    @if (bloc.failed()) {
      <div class="error-box">Some figures could not be loaded from fbmcp-c.</div>
    }

    @if (bloc.entities().length > 1) {
      <div class="entity-strip" role="group" aria-label="Entity filter">
        <button
          type="button"
          class="entity-pill"
          [class.on]="!bloc.url().entity"
          (click)="bloc.add({ type: 'entityPicked' })"
        >
          All {{ plural(bloc.workspace().entityLabel).toLowerCase() }} ({{
            bloc.entities().length
          }})
        </button>
        @for (p of bloc.entities(); track p) {
          <button
            type="button"
            class="entity-pill mono"
            [class.on]="bloc.url().entity === p"
            (click)="bloc.add({ type: 'entityToggled', entity: p })"
          >
            {{ p }}
          </button>
        }
      </div>
    }

    <app-kpi-ribbon [items]="bloc.kpis()" />

    <!-- Row 1: Revenue Trend + Optional P&L Waterfall -->
    <section class="block">
      <span class="eyebrow">01 · Over time</span>
      <div class="row-1" [class.single]="!bloc.roles().hasPnl">
        <section class="panel trend-panel">
          <header class="p-head">
            <div>
              <h2>Revenue trend (monthly)</h2>
              <p class="faint sub">
                Click a month to drill into underlying bookings &amp; operations.
              </p>
            </div>
          </header>
          @if (bloc.trendChart(); as tc) {
            <app-time-chart
              [data]="tc"
              (bucketClick)="bloc.add({ type: 'monthPicked', from: $event.from, to: $event.to })"
              (rangeSelect)="bloc.add({ type: 'monthPicked', from: $event.from, to: $event.to })"
            />
          } @else if (bloc.trendLoading()) {
            <div class="skeleton" style="height: 240px"></div>
          } @else {
            <p class="muted empty">No monthly revenue data available in this selection.</p>
          }
        </section>

        @if (bloc.roles().hasPnl) {
          <section class="panel wf-panel">
            <header class="p-head">
              <div>
                <h2>Income statement waterfall</h2>
                <p class="faint sub">
                  Revenue → Departmental Profit → GOP → EBITDA → Net Operating Income
                </p>
              </div>
            </header>
            @if (bloc.summaryLoading()) {
              <div class="skeleton" style="height: 240px"></div>
            } @else {
              <app-waterfall-chart [items]="bloc.waterfall()" [currency]="bloc.roles().currency" />
            }
          </section>
        }
      </div>
    </section>

    <!-- Row 2: Dynamic Commercial Mix, Cancellation Risk & Entity Comparison -->
    <section class="block">
      <span class="eyebrow">02 · Breakdown</span>
      <div class="row-2">
        @if (bloc.roles().segmentDims.length) {
          <section class="panel mix-panel">
            <div class="tab-row">
              @for (t of bloc.roles().segmentDims; track t.field) {
                <button
                  type="button"
                  [class.on]="bloc.mixDim()?.field === t.field"
                  (click)="bloc.add({ type: 'mixTabPicked', field: t.field })"
                >
                  {{ t.label }}
                </button>
              }
            </div>
            <app-facet-panel
              [title]="'Revenue by ' + (bloc.mixDim()?.label ?? '')"
              subtitle="Click any segment to cross-filter"
              [rows]="bloc.mixRows()"
              [loading]="bloc.mixLoading()"
              (pick)="bloc.add({ type: 'mixSegmentPicked', value: $event })"
            />
          </section>
        }

        @if (bloc.roles().cancelFlag && bloc.roles().riskDims.length) {
          <section class="panel cancel-panel">
            <div class="tab-row">
              @for (t of bloc.roles().riskDims; track t.field) {
                <button
                  type="button"
                  [class.on]="bloc.riskDim()?.field === t.field"
                  (click)="bloc.add({ type: 'riskTabPicked', field: t.field })"
                >
                  {{ t.label }}
                </button>
              }
            </div>
            <app-facet-panel
              [title]="'Cancellation rate by ' + (bloc.riskDim()?.label ?? '')"
              subtitle="Share of bookings canceled (%) · click to slice ledger"
              [rows]="bloc.riskRows()"
              [loading]="bloc.riskLoading()"
              (pick)="bloc.add({ type: 'riskSegmentPicked', value: $event })"
            />
          </section>
        }

        @if (bloc.roles().entityField && bloc.entityRows().length) {
          <section class="panel entity-table-panel">
            <header class="p-head">
              <div>
                <h2>{{ bloc.roles().entityField!.label }} performance</h2>
                <p class="faint sub">Weighted unit economics per business unit</p>
              </div>
            </header>
            <table class="table">
              <thead>
                <tr>
                  <th>{{ bloc.roles().entityField!.label }}</th>
                  @if (bloc.hasOccupancy()) {
                    <th>Occ</th>
                    <th>ADR</th>
                    <th>RevPAR</th>
                  }
                  @if (bloc.roles().hasPnl) {
                    <th>GOP %</th>
                    <th>NOI</th>
                  } @else {
                    <th>Revenue</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (r of bloc.entityRows(); track r.entity) {
                  <tr
                    class="clickable"
                    [class.active-row]="bloc.url().entity === r.entity"
                    (click)="bloc.add({ type: 'entityToggled', entity: r.entity })"
                  >
                    <td class="mono">
                      <strong>{{ r.entity }}</strong>
                    </td>
                    @if (bloc.hasOccupancy()) {
                      <td class="mono">{{ r.occ.toFixed(1) }}%</td>
                      <td class="mono">{{ money(r.adr) }}</td>
                      <td class="mono">{{ money(r.revpar) }}</td>
                    }
                    @if (bloc.roles().hasPnl) {
                      <td class="mono">{{ r.gopMargin.toFixed(1) }}%</td>
                      <td class="mono" [class.neg-txt]="r.noi < 0">{{ money(r.noi) }}</td>
                    } @else {
                      <td class="mono">{{ money(r.revenue) }}</td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </section>
        }
      </div>
    </section>

    <!-- The workflows' rules over the same range; drawn only when a rule has flows. -->
    <app-workspace-flows
      [workspace]="bloc.workspace()"
      eyebrow="Rules · Flows"
      [sourceLabel]="bloc.workspace().sourceLabel"
    />

    <!-- Row 3: Raw Audit & Transactional Ledger -->
    <section class="block">
      <span class="eyebrow">03 · Records</span>
      <section class="panel ledger-panel">
        <div class="panel-head">
          <div class="ledger-tabs">
            @for (w of bloc.workspace().workflows; track w.dto.id) {
              <button
                type="button"
                [class.on]="bloc.ledgerWorkflow() === w.dto.id"
                (click)="bloc.add({ type: 'ledgerPicked', workflow: w.dto.id })"
              >
                {{ ledgerLabel(w.role, w.dto.id) }}
              </button>
            }
          </div>
          <input
            type="search"
            class="input small search"
            placeholder="Search raw records…"
            [value]="bloc.url().q ?? ''"
            (input)="bloc.add({ type: 'searchTyped', text: $any($event.target).value })"
          />
        </div>
        @if (bloc.ledgerWorkflow(); as lwf) {
          <app-rows-table
            [workflow]="lwf"
            [from]="bloc.fromSec()"
            [to]="bloc.toSec()"
            [untimed]="bloc.untimed()"
            [attrs]="bloc.ledgerAttrs()"
            [text]="bloc.url().q ?? ''"
            [selected]="bloc.url().row"
            (open)="bloc.add({ type: 'rowOpened', row: $event })"
          />
        }
      </section>
    </section>

    @if (bloc.url().row; as rid) {
      <app-row-drawer
        [rowId]="rid"
        [sourceLabel]="bloc.workspace().sourceLabel"
        (closed)="bloc.add({ type: 'rowClosed' })"
        (openRow)="bloc.add({ type: 'rowOpened', row: $event })"
      />
    }
  `,
  styles: `
    .entity-strip {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 12px;
    }
    .entity-pill {
      padding: 4px 12px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .entity-pill:hover {
      background: var(--hover);
    }
    .entity-pill.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
      font-weight: var(--fw-medium);
    }
    .row-1 {
      display: grid;
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      gap: var(--sp-4);
    }
    .row-1.single {
      grid-template-columns: 1fr;
    }
    .row-2 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: var(--sp-4);
    }
    @media (max-width: 1120px) {
      .row-1 {
        grid-template-columns: 1fr;
      }
    }
    .trend-panel,
    .wf-panel,
    .entity-table-panel {
      padding: var(--sp-5);
    }
    .mix-panel,
    .cancel-panel {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .mix-panel app-facet-panel,
    .cancel-panel app-facet-panel {
      border: 0;
      box-shadow: none;
    }
    .tab-row {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 10px 14px 0;
    }
    .tab-row button {
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      padding: 2px 8px;
      font-size: var(--fs-2xs);
      cursor: pointer;
    }
    .tab-row button.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
    }
    .p-head {
      margin-bottom: 10px;
    }
    .sub {
      margin: 2px 0 0;
      font-size: var(--fs-xs);
    }
    .active-row {
      background: var(--hover);
    }
    .neg-txt {
      color: var(--danger);
    }
    .ledger-panel {
      overflow: hidden;
    }
    .ledger-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .ledger-tabs button {
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      padding: 4px 10px;
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .ledger-tabs button.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
      font-weight: var(--fw-medium);
    }
    .search {
      width: 240px;
    }
    .empty {
      font-size: var(--fs-sm);
      margin: 14px 0;
    }
  `,
})
export class HotelsDashboard implements OnChanges {
  protected readonly bloc = inject(HotelsBloc);
  protected readonly ledgerLabel = ledgerLabel;
  protected readonly plural = plural;

  readonly workspace = input.required<WorkspaceDef>();
  readonly config = input<Partial<HotelsConfig>>({});

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace(), config: this.config() });
  }

  protected money(v: number): string {
    return formatCurrencyCompact(v, this.bloc.roles().currency);
  }
}
