// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { RouterLink } from '@angular/router';
import { plural } from '../core/dataset';
import type { IncidentSeverity, IncidentStatus } from '../data/models/incidents';
import { RowDrawer } from '../graphs/row-drawer';
import { RowsTable } from '../graphs/rows-table';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import { EventScopePicker } from './event-scope-picker';
import { IncidentDetailBloc } from './incident-detail.bloc';
import {
  evidenceKindLabel,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  parseDeepLinkQuery,
  providerLabel,
  relativeAge,
  severityLabel,
  statusLabel,
  syncStateLabel,
} from './incidents-model';

/**
 * Unified Incident detail view (`/w/:workspace/incidents/:incidentId`).
 * Combines canonical status/severity/assignee controls, clickable Monitoring evidence links,
 * external bridge sync status (Jira, etc.), and one chronological activity timeline.
 */
@Component({
  selector: 'app-incident-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [IncidentDetailBloc],
  imports: [RouterLink, EventScopePicker, RowsTable, RowDrawer],
  template: `
    <div class="dash">
      <div class="crumb">
        <a [routerLink]="['/w', workspace().slug, 'incidents']">← All incidents</a>
      </div>

      @if (bloc.incident.error()) {
        <div class="error-box">This incident could not be loaded.</div>
      } @else if (!bloc.incident.hasValue()) {
        <div class="skeleton" style="height: 240px"></div>
      } @else if (bloc.incident.value(); as inc) {
        @if (state().problem; as err) {
          <div class="error-box">{{ err }}</div>
        }

        <header class="inc-head surface">
          <div class="inc-head-main">
            <div class="key-row">
              <span class="mono key">{{ inc.key }}</span>
              <span class="status-pill">{{ statusLabel(inc.status) }}</span>
              <span class="sev" [attr.data-sev]="inc.severity">
                <i></i>{{ severityLabel(inc.severity) }}
              </span>
            </div>
            <h2>{{ inc.title }}</h2>
            @if (inc.description) {
              <p class="desc">{{ inc.description }}</p>
            }
          </div>

          @if (inc.external; as ext) {
            <div class="bridge-bar" [class.failed]="ext.syncState === 'failed'">
              <div class="bridge-meta">
                <span class="eyebrow">External bridge</span>
                <div class="bridge-line">
                  <strong>{{ providerLabel(ext.provider) }}</strong>
                  @if (ext.externalUrl) {
                    <a
                      [href]="ext.externalUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="mono ext-link"
                    >
                      {{ ext.externalKey }} ↗
                    </a>
                  } @else {
                    <span class="mono">{{ ext.externalKey }}</span>
                  }
                  <span class="sync-pill" [attr.data-sync]="ext.syncState">
                    {{ syncStateLabel(ext.syncState) }}
                  </span>
                </div>
                @if (ext.lastSyncError) {
                  <p class="sync-err">{{ ext.lastSyncError }}</p>
                } @else if (ext.lastSyncedAt) {
                  <p class="muted small-txt">Last synced {{ relativeAge(ext.lastSyncedAt) }}</p>
                }
              </div>
              @if (bloc.canEdit()) {
                <button
                  type="button"
                  class="btn small"
                  [disabled]="state().syncing"
                  (click)="bloc.add({ type: 'syncPressed' })"
                >
                  {{ state().syncing ? 'Syncing…' : 'Sync now' }}
                </button>
              }
            </div>
          }
        </header>

        <div class="detail-grid">
          <div class="main-col">
            <section class="block">
              <header class="block-head">
                <div>
                  <span class="eyebrow">01 · Monitoring context</span>
                  <h3>Linked events &amp; evidence</h3>
                </div>
                @if (bloc.canEdit()) {
                  <button
                    type="button"
                    class="btn ghost small"
                    [disabled]="state().busy"
                    (click)="bloc.add({ type: 'pickerToggled' })"
                  >
                    {{ state().pickerOpen ? 'Close picker' : '+ Link events' }}
                  </button>
                }
              </header>
              <div class="surface ev-wrap">
                @if (state().pickerOpen) {
                  <div class="picker-slot">
                    <app-event-scope-picker
                      [workspace]="workspace()"
                      submitLabel="Link to incident"
                      [showCancel]="true"
                      [busy]="state().busy"
                      (picked)="bloc.add({ type: 'evidenceAdded', evidence: $event })"
                      (cancelled)="bloc.add({ type: 'pickerToggled', open: false })"
                    />
                  </div>
                }

                @if (inc.evidence.length === 0) {
                  <p class="muted">
                    No event scopes linked yet. Use <strong>+ Link events</strong> to connect a
                    source, workflow, rule, or time window so matching events appear here.
                  </p>
                } @else {
                  <ul class="ev-cards">
                    @for (ev of inc.evidence; track ev.id) {
                      <li
                        class="ev-row"
                        [class.selected]="bloc.activeEvidence()?.id === ev.id"
                      >
                        <button
                          type="button"
                          class="ev-select"
                          (click)="bloc.add({ type: 'evidenceSelected', evidenceId: ev.id })"
                        >
                          <span class="ev-kind">{{ evidenceKindLabel(ev.kind) }}</span>
                          <span class="ev-summary">{{ ev.summary }}</span>
                          @if (ev.entity) {
                            <span class="mono muted">{{ ev.entity }}</span>
                          }
                        </button>
                        <div class="ev-actions">
                          <a
                            class="ev-open"
                            [routerLink]="['/w', workspace().slug]"
                            [queryParams]="parseDeepLinkQuery(ev.deepLinkQuery)"
                          >
                            Open in Analytics →
                          </a>
                          @if (bloc.canEdit()) {
                            <button
                              type="button"
                              class="btn ghost small"
                              aria-label="Unlink evidence"
                              [disabled]="state().busy"
                              (click)="bloc.add({ type: 'evidenceRemoved', evidenceId: ev.id })"
                            >
                              ✕
                            </button>
                          }
                        </div>
                      </li>
                    }
                  </ul>
                }
              </div>

              @if (bloc.hasTelemetry && bloc.activeScope(); as scope) {
                <div class="live-events">
                  <div class="live-head">
                    <div>
                      <span class="eyebrow">Live telemetry</span>
                      <span class="muted small-txt">
                        Matching events for
                        <strong>{{ bloc.activeEvidence()?.summary }}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      class="btn ghost small"
                      (click)="bloc.add({ type: 'eventsToggled' })"
                    >
                      {{ state().eventsOpen ? 'Hide events' : 'Show matching events' }}
                    </button>
                  </div>
                  @if (state().eventsOpen) {
                    <app-rows-table
                      [workflow]="scope.workflow"
                      [rule]="scope.rule"
                      [terminal]="scope.entity"
                      [from]="scope.fromSec"
                      [to]="scope.toSec"
                      [text]="scope.text"
                      [filters]="scope.filters"
                      [sourceLabel]="plural(workspace().entityLabel)"
                      [selected]="state().openRowId ?? scope.recordId"
                      (open)="bloc.add({ type: 'rowOpened', rowId: $event })"
                    />
                  }
                </div>
              }
            </section>

            <section class="block">
              <header class="block-head">
                <div>
                  <span class="eyebrow">02 · Activity</span>
                  <h3>Unified timeline</h3>
                </div>
              </header>

              <div class="surface timeline-wrap">
                @if (inc.timeline.length === 0) {
                  <p class="muted">No activity yet.</p>
                } @else {
                  <ol class="timeline">
                    @for (entry of inc.timeline; track entry.id) {
                      <li class="tl-item" [attr.data-kind]="entry.kind">
                        <div class="tl-head">
                          <strong>{{ entry.authorName }}</strong>
                          @if (entry.source && entry.source !== 'portal') {
                            <span class="via-pill">via {{ providerLabel(entry.source) }}</span>
                          }
                          <span class="muted small-txt">{{ relativeAge(entry.createdAt) }}</span>
                        </div>
                        <p class="tl-body">{{ entry.body }}</p>
                      </li>
                    }
                  </ol>
                }

                @if (bloc.canEdit()) {
                  <form
                    class="composer"
                    (submit)="$event.preventDefault(); bloc.add({ type: 'commentSubmitted' })"
                  >
                    <textarea
                      class="input"
                      rows="3"
                      placeholder="Add an update or investigation note…"
                      [value]="state().commentBody"
                      (input)="bloc.add({ type: 'commentTyped', value: $any($event.target).value })"
                    ></textarea>
                    <div class="composer-foot">
                      <span class="muted small-txt">
                        @if (inc.external) {
                          Comment will also sync to {{ providerLabel(inc.external.provider) }}.
                        }
                      </span>
                      <button
                        type="submit"
                        class="btn primary small"
                        [disabled]="state().busy || !state().commentBody.trim()"
                      >
                        Post update
                      </button>
                    </div>
                  </form>
                }
              </div>
            </section>
          </div>

          <aside class="side-col surface">
            <div class="side-field">
              <label class="label" for="inc-status">Status</label>
              <select
                id="inc-status"
                class="input"
                [disabled]="!bloc.canEdit() || state().busy"
                [value]="inc.status"
                (change)="
                  bloc.add({
                    type: 'statusChanged',
                    status: asStatus($any($event.target).value),
                  })
                "
              >
                @for (s of statuses; track s) {
                  <option [value]="s">{{ statusLabel(s) }}</option>
                }
              </select>
            </div>

            <div class="side-field">
              <label class="label" for="inc-sev">Severity</label>
              <select
                id="inc-sev"
                class="input"
                [disabled]="!bloc.canEdit() || state().busy"
                [value]="inc.severity"
                (change)="
                  bloc.add({
                    type: 'severityChanged',
                    severity: asSeverity($any($event.target).value),
                  })
                "
              >
                @for (s of severities; track s) {
                  <option [value]="s">{{ severityLabel(s) }}</option>
                }
              </select>
            </div>

            <div class="side-field">
              <span class="label">Assignee</span>
              <div class="assignee-row">
                <span>{{ inc.assigneeName ?? 'Unassigned' }}</span>
                @if (bloc.canEdit() && inc.assigneeUserId) {
                  <button
                    type="button"
                    class="btn ghost small"
                    (click)="bloc.add({ type: 'assigneeChanged', user: null })"
                  >
                    Unassign
                  </button>
                }
              </div>
              @if (bloc.canEdit()) {
                <input
                  type="search"
                  class="input"
                  placeholder="Reassign to…"
                  [value]="state().userQuery"
                  (input)="bloc.add({ type: 'userQueryTyped', value: $any($event.target).value })"
                />
                @if (state().userResults.length) {
                  <ul class="user-list">
                    @for (u of state().userResults; track u.userId) {
                      <li>
                        <button
                          type="button"
                          class="user-opt"
                          (click)="bloc.add({ type: 'assigneeChanged', user: u })"
                        >
                          <strong>{{ u.name }}</strong>
                        </button>
                      </li>
                    }
                  </ul>
                }
              }
            </div>

            <dl class="meta-dl">
              <div>
                <dt class="muted">Reported by</dt>
                <dd>{{ inc.reporterName }}</dd>
              </div>
              <div>
                <dt class="muted">Opened</dt>
                <dd>{{ relativeAge(inc.createdAt) }}</dd>
              </div>
              @if (inc.acknowledgedAt) {
                <div>
                  <dt class="muted">Acknowledged</dt>
                  <dd>{{ relativeAge(inc.acknowledgedAt) }}</dd>
                </div>
              }
              @if (inc.resolvedAt) {
                <div>
                  <dt class="muted">Resolved</dt>
                  <dd>{{ relativeAge(inc.resolvedAt) }}</dd>
                </div>
              }
            </dl>

            @if (bloc.isAdmin()) {
              <div class="danger-zone">
                <button
                  type="button"
                  class="btn ghost small"
                  [disabled]="state().busy"
                  (click)="bloc.add({ type: 'deletePressed' })"
                >
                  Delete incident
                </button>
              </div>
            }
          </aside>
        </div>
      }

      @if (bloc.hasTelemetry && state().openRowId; as rid) {
        <app-row-drawer
          [rowId]="rid"
          [sourceLabel]="plural(workspace().entityLabel)"
          [canOpenIncident]="bloc.canEdit()"
          (closed)="bloc.add({ type: 'rowClosed' })"
          (openRow)="bloc.add({ type: 'rowOpened', rowId: $event })"
          (openIncident)="bloc.add({ type: 'rowPinned', row: $event })"
        />
      }
    </div>
  `,
  styles: `
    .crumb {
      margin-bottom: var(--sp-3);
    }
    .crumb a {
      color: var(--fg-2);
      text-decoration: none;
      font-size: var(--fs-sm);
    }
    .crumb a:hover {
      color: var(--fg);
    }
    .inc-head {
      padding: var(--sp-5);
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
      margin-bottom: var(--sp-5);
    }
    .key-row {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      flex-wrap: wrap;
      margin-bottom: var(--sp-2);
    }
    .key {
      font-weight: var(--fw-medium);
      color: var(--fg-2);
    }
    .inc-head h2 {
      margin: 0;
      font-size: var(--fs-2xl);
    }
    .desc {
      margin: var(--sp-2) 0 0;
      color: var(--fg-2);
      white-space: pre-wrap;
    }
    .bridge-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-3);
      padding-top: var(--sp-3);
      border-top: 1px solid var(--line);
      flex-wrap: wrap;
    }
    .bridge-bar.failed {
      border-top-color: var(--danger, #dc2626);
    }
    .bridge-line {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      margin-top: 4px;
      flex-wrap: wrap;
    }
    .ext-link {
      color: var(--fg);
      text-decoration: underline;
    }
    .sync-pill,
    .status-pill,
    .via-pill {
      font-size: var(--fs-xs);
      padding: 2px 8px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line);
    }
    .sync-pill[data-sync='failed'] {
      border-color: var(--danger, #dc2626);
      color: var(--danger, #dc2626);
    }
    .sync-err {
      margin: 4px 0 0;
      font-size: var(--fs-xs);
      color: var(--danger, #dc2626);
    }
    .detail-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 280px;
      gap: var(--sp-5);
      align-items: start;
    }
    .ev-wrap,
    .timeline-wrap {
      padding: var(--sp-4);
    }
    .picker-slot {
      margin-bottom: var(--sp-3);
    }
    .ev-cards {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .ev-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
      padding: 8px 10px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      flex-wrap: wrap;
    }
    .ev-row.selected {
      border-color: var(--accent, #2563eb);
      background: var(--surface-2, rgba(37, 99, 235, 0.04));
    }
    .ev-select {
      flex: 1 1 240px;
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      border: 0;
      padding: 2px 0;
      background: transparent;
      color: var(--fg);
      text-align: left;
      cursor: pointer;
      flex-wrap: wrap;
    }
    .ev-actions {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
    }
    .ev-kind {
      font-size: var(--fs-xs);
      padding: 2px 8px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line);
      color: var(--fg-2);
    }
    .ev-summary {
      flex: 1;
      font-size: var(--fs-sm);
    }
    .ev-open {
      font-size: var(--fs-xs);
      color: var(--fg-2);
      text-decoration: none;
      white-space: nowrap;
    }
    .ev-open:hover {
      color: var(--fg);
      text-decoration: underline;
    }
    .live-events {
      margin-top: var(--sp-3);
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .live-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
      flex-wrap: wrap;
    }
    .live-head > div {
      display: flex;
      align-items: baseline;
      gap: var(--sp-2);
      flex-wrap: wrap;
    }
    .timeline {
      list-style: none;
      margin: 0 0 var(--sp-4);
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
    }
    .tl-item {
      padding-bottom: var(--sp-3);
      border-bottom: 1px solid var(--line);
    }
    .tl-head {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      flex-wrap: wrap;
      font-size: var(--fs-sm);
    }
    .tl-body {
      margin: 6px 0 0;
      font-size: var(--fs-sm);
      white-space: pre-wrap;
    }
    .composer {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .composer-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
    }
    .side-col {
      padding: var(--sp-4);
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .side-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .label {
      font-size: var(--fs-xs);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--fg-3);
    }
    .assignee-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: var(--fs-sm);
    }
    .user-list {
      list-style: none;
      margin: 0;
      padding: 4px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
    }
    .user-opt {
      width: 100%;
      text-align: left;
      display: flex;
      justify-content: space-between;
      padding: 5px 8px;
      border: 0;
      background: transparent;
      color: var(--fg);
      cursor: pointer;
    }
    .meta-dl {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      padding-top: var(--sp-3);
      border-top: 1px solid var(--line);
      font-size: var(--fs-sm);
    }
    .meta-dl div {
      display: flex;
      justify-content: space-between;
      gap: var(--sp-2);
    }
    .meta-dl dd {
      margin: 0;
    }
    .danger-zone {
      padding-top: var(--sp-3);
      border-top: 1px solid var(--line);
    }
    .sev {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: var(--fs-sm);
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
    .small-txt {
      font-size: var(--fs-xs);
      margin: 0;
    }
    @media (max-width: 900px) {
      .detail-grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class IncidentDetail implements OnChanges {
  protected readonly bloc = inject(IncidentDetailBloc);

  readonly workspace = input.required<WorkspaceDef>();
  readonly incidentId = input.required<string>();

  protected readonly state = this.bloc.state;
  protected readonly statuses = INCIDENT_STATUSES;
  protected readonly severities = INCIDENT_SEVERITIES;
  protected readonly statusLabel = statusLabel;
  protected readonly severityLabel = severityLabel;
  protected readonly providerLabel = providerLabel;
  protected readonly syncStateLabel = syncStateLabel;
  protected readonly evidenceKindLabel = evidenceKindLabel;
  protected readonly relativeAge = relativeAge;
  protected readonly parseDeepLinkQuery = parseDeepLinkQuery;
  protected readonly plural = plural;

  ngOnChanges(): void {
    this.bloc.add({
      type: 'opened',
      workspace: this.workspace(),
      incidentId: this.incidentId(),
    });
  }

  protected asStatus(v: string): IncidentStatus {
    return v as IncidentStatus;
  }

  protected asSeverity(v: string): IncidentSeverity {
    return v as IncidentSeverity;
  }
}
