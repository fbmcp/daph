// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnChanges,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Access } from '../core/access';
import { PORTAL_CONFIG } from '../core/config';
import { buildAlertsCurl } from '../core/headless-snippets';
import { AlertsListBloc } from './alerts-list.bloc';
import { Silences } from './silences';

/** Monitoring workspace Alerts sector (`/w/:workspace/alerts`). */
@Component({
  selector: 'app-alerts-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AlertsListBloc],
  imports: [RouterLink, DatePipe, Silences],
  template: `
    <section class="alerts-page">
      <header class="head">
        <div>
          <span class="eyebrow">Server-side alerting</span>
          <h2>Alerts</h2>
        </div>
        <div class="actions">
          @if (config.publicApiUrl) {
            <button type="button" class="btn ghost small" (click)="copyApi()">
              {{ copied() ? 'Copied curl' : 'Copy API curl' }}
            </button>
          }
          @if (access.opens('/administration/alerting')) {
            <a class="btn ghost small" routerLink="/administration/alerting"
              >Channels &amp; routing</a
            >
          }
          <button type="button" class="btn small" (click)="bloc.add({ type: 'refreshed' })">
            Refresh
          </button>
        </div>
      </header>

      @if (bloc.summary(); as sum) {
        <div class="kpi-strip">
          <div class="kpi" [class.danger]="sum.firingCritical > 0">
            <span class="k">Firing critical</span>
            <span class="v">{{ sum.firingCritical }}</span>
          </div>
          <div class="kpi" [class.warn]="sum.firingWarning > 0">
            <span class="k">Firing warning</span>
            <span class="v">{{ sum.firingWarning }}</span>
          </div>
          <div class="kpi">
            <span class="k">Acknowledged</span>
            <span class="v">{{ sum.acknowledged }}</span>
          </div>
          <div class="kpi">
            <span class="k">Pending</span>
            <span class="v">{{ sum.pending }}</span>
          </div>
          <div class="kpi">
            <span class="k">Silenced</span>
            <span class="v">{{ sum.silenced }}</span>
          </div>
        </div>
      }

      <div class="filters">
        <select
          class="input"
          aria-label="Filter by state"
          [value]="bloc.state().stateFilter"
          (change)="bloc.add({ type: 'stateFilterSet', state: $any($event.target).value })"
        >
          <option value="">All states</option>
          <option value="firing">Firing</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="pending">Pending</option>
          <option value="resolved">Resolved</option>
        </select>
        <select
          class="input"
          aria-label="Filter by severity"
          [value]="bloc.state().severityFilter"
          (change)="bloc.add({ type: 'severityFilterSet', severity: $any($event.target).value })"
        >
          <option value="">All severities</option>
          <option value="critical">Critical</option>
          <option value="warning">Warning</option>
          <option value="info">Info</option>
        </select>
        <input
          class="input search"
          type="search"
          placeholder="Search alerts or entities…"
          [value]="bloc.state().query"
          (input)="bloc.add({ type: 'queryTyped', q: $any($event.target).value })"
        />
      </div>

      @if (bloc.state().error; as err) {
        <div class="error-box">{{ err }}</div>
      }

      @if (bloc.loading() && !bloc.alerts().length) {
        <div class="skeleton" style="height: 180px"></div>
      } @else if (!bloc.alerts().length) {
        <div class="panel empty">
          <p class="muted">No alerts match the current filter.</p>
        </div>
      } @else {
        <div class="panel table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>State</th>
                <th>Severity</th>
                <th>Alert</th>
                <th>Source</th>
                <th>Updated</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (a of bloc.alerts(); track a.id) {
                <tr>
                  <td>
                    <span class="pill" [class]="'pill state-' + a.state">{{ a.state }}</span>
                    @if (a.silencedBy) {
                      <span class="pill muted">silenced</span>
                    }
                  </td>
                  <td>
                    <span class="pill" [class]="'pill sev-' + a.severity">{{ a.severity }}</span>
                  </td>
                  <td>
                    <a class="title" [routerLink]="['/w', workspace(), 'alerts', a.id]">
                      {{ a.title }}
                    </a>
                    <div class="muted sub">{{ a.summary }}</div>
                  </td>
                  <td class="mono">
                    {{ a.entity || a.workflowId || '—' }}
                    @if (a.incidentId) {
                      <div>
                        <a
                          class="inc-link"
                          [routerLink]="['/w', workspace(), 'incidents', a.incidentId]"
                        >
                          {{ a.incidentKey || 'Incident' }} →
                        </a>
                      </div>
                    }
                  </td>
                  <td class="mono muted">{{ a.updatedAt | date: 'short' : 'UTC' }}</td>
                  <td class="row-actions">
                    @if (bloc.canAct() && a.state !== 'resolved') {
                      @if (a.state !== 'acknowledged') {
                        <button
                          type="button"
                          class="btn ghost small"
                          [disabled]="bloc.state().busyId === a.id"
                          (click)="bloc.add({ type: 'acknowledged', id: a.id })"
                        >
                          Ack
                        </button>
                      }
                      <button
                        type="button"
                        class="btn ghost small"
                        [disabled]="bloc.state().busyId === a.id"
                        (click)="bloc.add({ type: 'silenced', alert: a, hours: 1 })"
                      >
                        Silence 1h
                      </button>
                      <button
                        type="button"
                        class="btn ghost small"
                        [disabled]="bloc.state().busyId === a.id"
                        (click)="bloc.add({ type: 'resolved', id: a.id })"
                      >
                        Resolve
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      <app-silences [workspace]="workspace()" />
    </section>
  `,
  styles: `
    .alerts-page {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--sp-3);
      flex-wrap: wrap;
    }
    .actions {
      display: flex;
      gap: var(--sp-2);
    }
    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: var(--sp-3);
    }
    .kpi {
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      padding: var(--sp-3);
      background: var(--bg-2);
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .kpi .k {
      font-size: var(--fs-xs);
      color: var(--fg-2);
    }
    .kpi .v {
      font-size: var(--fs-xl);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .kpi.danger .v {
      color: var(--danger);
    }
    .kpi.warn .v {
      color: var(--warn);
    }
    .filters {
      display: flex;
      gap: var(--sp-2);
      flex-wrap: wrap;
    }
    .search {
      flex: 1 1 220px;
      max-width: 340px;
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
      text-align: left;
      padding: var(--sp-3);
      border-bottom: 1px solid var(--line);
      vertical-align: top;
    }
    .title {
      font-weight: 600;
      color: var(--fg);
      text-decoration: none;
    }
    .title:hover {
      text-decoration: underline;
    }
    .sub {
      font-size: var(--fs-xs);
      margin-top: 2px;
    }
    .pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: var(--r-pill);
      font-size: var(--fs-xs);
      border: 1px solid var(--line);
      text-transform: capitalize;
      margin-right: 4px;
    }
    .state-firing,
    .sev-critical {
      border-color: var(--danger);
      color: var(--danger);
    }
    .sev-warning,
    .state-pending {
      border-color: var(--warn);
      color: var(--warn);
    }
    .row-actions {
      white-space: nowrap;
      display: flex;
      gap: 4px;
      justify-content: flex-end;
    }
    .inc-link {
      font-size: var(--fs-xs);
      color: var(--accent);
      text-decoration: none;
    }
    .empty {
      padding: var(--sp-6);
      text-align: center;
    }
  `,
})
export class AlertsList implements OnChanges {
  protected readonly bloc = inject(AlertsListBloc);
  protected readonly access = inject(Access);
  protected readonly config = inject(PORTAL_CONFIG);
  readonly workspace = input.required<string>();
  protected readonly copied = signal(false);

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace() });
  }

  protected async copyApi(): Promise<void> {
    const s = this.bloc.state();
    const cmd = buildAlertsCurl(this.config.publicApiUrl, {
      workspace: this.workspace(),
      state: s.stateFilter,
      severity: s.severityFilter,
      q: s.query,
    });
    try {
      await navigator.clipboard?.writeText(cmd);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.copied.set(false);
    }
  }
}
