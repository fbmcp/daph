// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { DatePipe, DecimalPipe, PercentPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TracesPageBloc } from './traces-page.bloc';

/** Monitoring workspace Traces & APM sector (`/w/:workspace/traces`). */
@Component({
  selector: 'app-traces-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [TracesPageBloc],
  imports: [RouterLink, DatePipe, DecimalPipe, PercentPipe],
  template: `
    <section class="traces-page">
      <header class="head">
        <div>
          <span class="eyebrow">Distributed tracing &amp; APM</span>
          <h2>Services &amp; Traces</h2>
        </div>
        <button type="button" class="btn small" (click)="bloc.add({ type: 'refreshed' })">
          Refresh
        </button>
      </header>

      @if (bloc.services().length) {
        <div class="panel table-wrap">
          <div class="sec-head">Service catalog (RED metrics)</div>
          <table class="tbl">
            <thead>
              <tr>
                <th>Service</th>
                <th class="num">Requests</th>
                <th class="num">Error rate</th>
                <th class="num">p50</th>
                <th class="num">p95</th>
                <th class="num">p99</th>
              </tr>
            </thead>
            <tbody>
              @for (s of bloc.services(); track s.service) {
                <tr
                  class="row"
                  [class.on]="bloc.state().serviceFilter === s.service"
                  (click)="bloc.add({ type: 'servicePicked', service: s.service })"
                >
                  <td class="mono"><strong>{{ s.service }}</strong></td>
                  <td class="num mono">{{ s.requestCount | number }}</td>
                  <td class="num mono" [class.err]="s.errorRate >= 0.05">
                    {{ s.errorRate | percent: '1.0-1' }}
                  </td>
                  <td class="num mono">{{ s.p50Ms | number: '1.0-1' }}ms</td>
                  <td class="num mono">{{ s.p95Ms | number: '1.0-1' }}ms</td>
                  <td class="num mono">{{ s.p99Ms | number: '1.0-1' }}ms</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      <div class="filters">
        <select
          class="input"
          aria-label="Filter by status"
          [value]="bloc.state().statusFilter"
          (change)="bloc.add({ type: 'statusSet', status: $any($event.target).value })"
        >
          <option value="">All statuses</option>
          <option value="error">Errors only</option>
          <option value="ok">OK only</option>
        </select>
        <input
          class="input"
          type="number"
          min="0"
          placeholder="Min duration (ms)"
          [value]="bloc.state().minDurationMs"
          (input)="bloc.add({ type: 'minDurationSet', value: $any($event.target).value })"
        />
        <input
          class="input search"
          type="search"
          placeholder="Search trace ID, service, or operation…"
          [value]="bloc.state().query"
          (input)="bloc.add({ type: 'queryTyped', q: $any($event.target).value })"
        />
      </div>

      @if (bloc.loading() && !bloc.traces().length) {
        <div class="skeleton" style="height: 180px"></div>
      } @else if (!bloc.traces().length) {
        <div class="panel empty">
          <p class="muted">
            No traces found. Ingest spans via <code>POST /api/v1/traces/spans</code> to inspect
            service RED metrics and span waterfalls.
          </p>
        </div>
      } @else {
        <div class="panel table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>Trace</th>
                <th>Root service &amp; operation</th>
                <th class="num">Spans</th>
                <th class="num">Duration</th>
                <th>Started (UTC)</th>
              </tr>
            </thead>
            <tbody>
              @for (t of bloc.traces(); track t.traceId) {
                <tr>
                  <td class="mono">
                    <a class="link" [routerLink]="['/w', workspace(), 'traces', t.traceId]">
                      {{ t.traceId.slice(0, 12) }}
                    </a>
                    @if (t.errorCount > 0) {
                      <span class="pill err">{{ t.errorCount }} err</span>
                    }
                  </td>
                  <td>
                    <strong>{{ t.rootService }}</strong>
                    <span class="mono muted"> {{ t.rootOperation }}</span>
                  </td>
                  <td class="num mono">{{ t.spanCount }}</td>
                  <td class="num mono">{{ t.durationMs | number: '1.0-1' }}ms</td>
                  <td class="mono muted">{{ t.startedAt | date: 'short' : 'UTC' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `,
  styles: `
    .traces-page {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: var(--sp-3);
    }
    .sec-head {
      padding: var(--sp-3);
      font-size: var(--fs-xs);
      color: var(--fg-2);
      border-bottom: 1px solid var(--line);
    }
    .filters {
      display: flex;
      gap: var(--sp-2);
      flex-wrap: wrap;
    }
    .search {
      flex: 1 1 220px;
      max-width: 360px;
    }
    .table-wrap {
      overflow-x: auto;
    }
    .tbl {
      width: 100%;
      border-collapse: collapse;
      font-size: var(--fs-sm);
    }
    .tbl th,
    .tbl td {
      padding: var(--sp-3);
      border-bottom: 1px solid var(--line);
      text-align: left;
    }
    .num {
      text-align: right;
      white-space: nowrap;
    }
    .row {
      cursor: pointer;
    }
    .row:hover,
    .row.on {
      background: var(--bg-2);
    }
    .err {
      color: var(--danger);
    }
    .link {
      color: var(--fg);
      font-weight: 600;
      text-decoration: none;
    }
    .link:hover {
      text-decoration: underline;
    }
    .pill {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 6px;
      font-size: 11px;
      border-radius: var(--r-pill);
      border: 1px solid var(--danger);
    }
    .empty {
      padding: var(--sp-6);
      text-align: center;
    }
  `,
})
export class TracesPage implements OnChanges {
  protected readonly bloc = inject(TracesPageBloc);
  readonly workspace = input.required<string>();

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace() });
  }
}
