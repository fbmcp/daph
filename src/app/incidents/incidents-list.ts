// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnChanges,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { KpiRibbon } from '../ui/widgets/kpi-ribbon';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import { IncidentsListBloc } from './incidents-list.bloc';
import {
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  providerLabel,
  relativeAge,
  severityLabel,
  statusLabel,
  syncStateLabel,
} from './incidents-model';

/**
 * Unified Incidents queue for a Monitoring workspace (`/w/:workspace/incidents`).
 * Displays native and bridged (Jira, webhook, etc.) incidents in one consistent view.
 */
@Component({
  selector: 'app-incidents-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [IncidentsListBloc],
  imports: [RouterLink, KpiRibbon],
  template: `
    <div class="dash">
      @if (bloc.summary.error()) {
        <div class="error-box">
          Incidents could not be loaded.
          <button
            type="button"
            class="btn ghost small"
            (click)="bloc.add({ type: 'refreshPressed' })"
          >
            Try again
          </button>
        </div>
      } @else if (bloc.kpis().length) {
        <section class="answer" aria-label="Incident summary">
          <app-kpi-ribbon
            [items]="bloc.kpis()"
            (pick)="bloc.add({ type: 'kpiPicked', id: $event })"
          />
        </section>
      }

      <section class="block" aria-labelledby="inc-list-title">
        <header class="block-head">
          <div>
            <span class="eyebrow">
              Incidents
              @if (bridgeLabel(); as br) {
                · Bridged to {{ br }}
              }
            </span>
            <h2 id="inc-list-title">Queue</h2>
          </div>
          <div class="actions">
            <button
              type="button"
              class="btn ghost small"
              (click)="bloc.add({ type: 'refreshPressed' })"
            >
              Refresh
            </button>
            @if (bloc.canEdit()) {
              <button
                type="button"
                class="btn primary small"
                (click)="bloc.add({ type: 'createPressed' })"
              >
                + Open incident
              </button>
            }
          </div>
        </header>

        <div class="filters">
          <select
            class="input"
            aria-label="Filter by status"
            [value]="state().status"
            (change)="
              bloc.add({ type: 'filterChanged', patch: { status: $any($event.target).value } })
            "
          >
            <option value="">All statuses</option>
            @for (s of statuses; track s) {
              <option [value]="s">{{ statusLabel(s) }}</option>
            }
          </select>

          <select
            class="input"
            aria-label="Filter by severity"
            [value]="state().severity"
            (change)="
              bloc.add({ type: 'filterChanged', patch: { severity: $any($event.target).value } })
            "
          >
            <option value="">All severities</option>
            @for (s of severities; track s) {
              <option [value]="s">{{ severityLabel(s) }}</option>
            }
          </select>

          <input
            type="search"
            class="input search"
            placeholder="Search key, title or source…"
            aria-label="Search incidents"
            [value]="state().q"
            (input)="bloc.add({ type: 'filterChanged', patch: { q: $any($event.target).value } })"
          />

          @if (state().entity) {
            <button
              type="button"
              class="chip"
              (click)="bloc.add({ type: 'filterChanged', patch: { entity: '' } })"
            >
              {{ workspace().entityLabel }}: {{ state().entity }} ✕
            </button>
          }
        </div>

        <div class="surface table-wrap">
          @if (bloc.items.error()) {
            <div class="error-box">Could not load incident list.</div>
          } @else if (!bloc.items.hasValue()) {
            <div class="skeleton" style="height: 200px"></div>
          } @else if (bloc.items.value().length === 0) {
            <div class="empty">
              <p><strong>No incidents match these filters.</strong></p>
              <p class="muted">
                Open an incident directly from here, or from any spiking source, rule, or log line
                in Analytics.
              </p>
            </div>
          } @else {
            <table class="inc-table">
              <thead>
                <tr>
                  <th>Key</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Title</th>
                  <th>{{ workspace().entityLabel }}</th>
                  <th>Assignee</th>
                  <th>Opened</th>
                </tr>
              </thead>
              <tbody>
                @for (inc of bloc.items.value(); track inc.id) {
                  <tr>
                    <td class="key-cell">
                      <a
                        class="inc-key mono"
                        [routerLink]="['/w', workspace().slug, 'incidents', inc.id]"
                      >
                        {{ inc.key }}
                      </a>
                      @if (inc.external; as ext) {
                        <span class="ext-pill" [class.warn]="ext.syncState === 'failed'">
                          {{ providerLabel(ext.provider) }} · {{ ext.externalKey }}
                          @if (ext.syncState !== 'synced') {
                            ({{ syncStateLabel(ext.syncState) }})
                          }
                        </span>
                      }
                    </td>
                    <td>
                      <span class="sev" [attr.data-sev]="inc.severity">
                        <i></i>{{ severityLabel(inc.severity) }}
                      </span>
                    </td>
                    <td>
                      <span class="status-pill" [attr.data-status]="inc.status">
                        {{ statusLabel(inc.status) }}
                      </span>
                    </td>
                    <td class="title-cell">
                      <a [routerLink]="['/w', workspace().slug, 'incidents', inc.id]">
                        {{ inc.title }}
                      </a>
                    </td>
                    <td class="mono muted">{{ inc.primaryEntity ?? '—' }}</td>
                    <td>{{ inc.assigneeName ?? 'Unassigned' }}</td>
                    <td class="muted nowrap">{{ relativeAge(inc.createdAt) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          }
        </div>
      </section>
    </div>
  `,
  styles: `
    .actions {
      display: flex;
      gap: var(--sp-2);
      align-items: center;
    }
    .filters {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2);
      align-items: center;
      margin-bottom: var(--sp-3);
    }
    .filters .search {
      min-width: 240px;
      flex: 1 1 240px;
    }
    .chip {
      border: 1px solid var(--line);
      background: var(--surface);
      color: var(--fg);
      border-radius: var(--r-pill);
      padding: 5px 12px;
      font-size: var(--fs-sm);
      cursor: pointer;
    }
    .table-wrap {
      overflow-x: auto;
      padding: 0;
    }
    .inc-table {
      width: 100%;
      border-collapse: collapse;
      font-size: var(--fs-sm);
    }
    .inc-table th,
    .inc-table td {
      padding: 12px 14px;
      text-align: left;
      border-bottom: 1px solid var(--line);
      vertical-align: middle;
    }
    .inc-table th {
      font-size: var(--fs-xs);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--fg-3);
      font-weight: var(--fw-medium);
    }
    .key-cell {
      display: flex;
      flex-direction: column;
      gap: 4px;
      white-space: nowrap;
    }
    .inc-key {
      font-weight: var(--fw-medium);
      text-decoration: none;
      color: var(--fg);
    }
    .inc-key:hover,
    .title-cell a:hover {
      text-decoration: underline;
    }
    .title-cell a {
      color: var(--fg);
      text-decoration: none;
      font-weight: var(--fw-medium);
    }
    .ext-pill {
      display: inline-block;
      width: fit-content;
      font-size: var(--fs-xs);
      padding: 1px 7px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line);
      color: var(--fg-2);
    }
    .ext-pill.warn {
      border-color: var(--danger, #c62828);
      color: var(--danger, #c62828);
    }
    .sev {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
    }
    .sev i {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    .sev[data-sev='critical'] i {
      background: var(--danger, #dc2626);
    }
    .sev[data-sev='high'] i {
      background: var(--warn, #d97706);
    }
    .sev[data-sev='medium'] i {
      background: var(--accent, #2563eb);
    }
    .status-pill {
      display: inline-block;
      padding: 2px 9px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line);
      font-size: var(--fs-xs);
      white-space: nowrap;
    }
    .empty {
      padding: var(--sp-6);
      text-align: center;
    }
    .nowrap {
      white-space: nowrap;
    }
  `,
})
export class IncidentsList implements OnChanges {
  protected readonly bloc = inject(IncidentsListBloc);

  readonly workspace = input.required<WorkspaceDef>();
  readonly status = input<string | undefined>(undefined);
  readonly severity = input<string | undefined>(undefined);
  readonly entity = input<string | undefined>(undefined);
  readonly q = input<string | undefined>(undefined);

  protected readonly state = this.bloc.state;
  protected readonly statuses = INCIDENT_STATUSES;
  protected readonly severities = INCIDENT_SEVERITIES;
  protected readonly statusLabel = statusLabel;
  protected readonly severityLabel = severityLabel;
  protected readonly providerLabel = providerLabel;
  protected readonly syncStateLabel = syncStateLabel;
  protected readonly relativeAge = relativeAge;

  protected readonly bridgeLabel = computed(() => {
    const cfg = this.bloc.config.value();
    if (!cfg || cfg.mode !== 'bridged' || !cfg.defaultBridgeName) return null;
    return cfg.defaultBridgeName;
  });

  ngOnChanges(): void {
    this.bloc.add({
      type: 'synced',
      slug: this.workspace().slug,
      status: this.status() ?? '',
      severity: this.severity() ?? '',
      entity: this.entity() ?? '',
      q: this.q() ?? '',
    });
  }
}
