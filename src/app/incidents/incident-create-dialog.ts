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
import type { IncidentSeverity } from '../data/models/incidents';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import { EventScopePicker } from './event-scope-picker';
import type { IncidentCreateDraft } from './incident-creator';
import { IncidentCreateDialogBloc } from './incident-create-dialog.bloc';
import {
  evidenceKindLabel,
  INCIDENT_SEVERITIES,
  providerLabel,
  severityLabel,
  statusLabel,
} from './incidents-model';

@Component({
  selector: 'app-incident-create-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [IncidentCreateDialogBloc],
  imports: [EventScopePicker],
  template: `
    <div class="backdrop" role="presentation" (click)="bloc.add({ type: 'cancelled' })">
      <div
        class="dialog surface"
        role="dialog"
        aria-modal="true"
        aria-labelledby="inc-create-title"
        (click)="$event.stopPropagation()"
      >
        <header class="head">
          <div>
            <span class="eyebrow">Monitoring · Incident</span>
            <h2 id="inc-create-title">Open incident</h2>
          </div>
          <button
            type="button"
            class="btn ghost small"
            aria-label="Close"
            (click)="bloc.add({ type: 'cancelled' })"
          >
            ✕
          </button>
        </header>

        <form class="body" (submit)="$event.preventDefault(); bloc.add({ type: 'submitted' })">
          @if (state().problem; as err) {
            <div class="error-box">{{ err }}</div>
          }

          <label class="field">
            <span class="label">Title</span>
            <input
              type="text"
              class="input"
              required
              placeholder="Short summary of the incident"
              [value]="state().title"
              (input)="bloc.add({ type: 'titleChanged', value: $any($event.target).value })"
            />
          </label>

          <div class="row">
            <label class="field">
              <span class="label">Severity</span>
              <select
                class="input"
                [value]="state().severity"
                (change)="
                  bloc.add({
                    type: 'severityChanged',
                    value: asSeverity($any($event.target).value),
                  })
                "
              >
                @for (s of severities; track s) {
                  <option [value]="s">{{ severityLabel(s) }}</option>
                }
              </select>
            </label>

            <div class="field">
              <span class="label">Assignee</span>
              @if (state().assigneeName; as name) {
                <div class="picked-user">
                  <span>{{ name }}</span>
                  <button
                    type="button"
                    class="btn ghost small"
                    (click)="bloc.add({ type: 'assigneePicked', user: null })"
                  >
                    Clear
                  </button>
                </div>
              } @else {
                <input
                  type="search"
                  class="input"
                  placeholder="Search team member…"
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
                          (click)="bloc.add({ type: 'assigneePicked', user: u })"
                        >
                          <strong>{{ u.name }}</strong>
                        </button>
                      </li>
                    }
                  </ul>
                }
              }
            </div>
          </div>

          <label class="field">
            <span class="label">Description</span>
            <textarea
              class="input"
              rows="4"
              placeholder="Impact, observations, next steps…"
              [value]="state().description"
              (input)="bloc.add({ type: 'descriptionChanged', value: $any($event.target).value })"
            ></textarea>
          </label>

          <div class="field">
            <div class="ev-head">
              <span class="label">Linked events</span>
              <button
                type="button"
                class="btn ghost small"
                (click)="bloc.add({ type: 'pickerToggled' })"
              >
                {{ state().pickerOpen ? 'Hide scope picker' : '+ Link events' }}
              </button>
            </div>

            @if (bloc.overlappingIncidents().length) {
              <div class="dup-banner" role="status">
                @for (dup of bloc.overlappingIncidents(); track dup.incidentId) {
                  <div class="dup-row">
                    <span>
                      Open incident <strong class="mono">{{ dup.key }}</strong> ({{
                        statusLabel(dup.status)
                      }}) already tracks <strong class="mono">{{ dup.entity }}</strong>.
                    </span>
                    <button
                      type="button"
                      class="btn ghost small"
                      (click)="
                        bloc.add({ type: 'existingIncidentOpened', incidentId: dup.incidentId })
                      "
                    >
                      View {{ dup.key }} →
                    </button>
                  </div>
                }
              </div>
            }

            @if (state().evidence.length) {
              <ul class="ev-list">
                @for (ev of state().evidence; track $index) {
                  <li class="ev-item">
                    <span class="pill">{{ evidenceKindLabel(ev.kind) }}</span>
                    <span class="ev-text">{{ ev.summary }}</span>
                    <button
                      type="button"
                      class="btn ghost small"
                      aria-label="Remove evidence"
                      (click)="bloc.add({ type: 'evidenceRemoved', index: $index })"
                    >
                      ✕
                    </button>
                  </li>
                }
              </ul>
            } @else if (!state().pickerOpen) {
              <p class="muted small-txt">
                No event scope linked yet. Link a source, workflow, rule, or time window so matching
                events appear inside the incident.
              </p>
            }

            @if (state().pickerOpen) {
              <app-event-scope-picker
                [workspace]="workspace()"
                submitLabel="+ Attach scope"
                [showCancel]="state().evidence.length > 0"
                (picked)="bloc.add({ type: 'evidenceAdded', evidence: $event })"
                (cancelled)="bloc.add({ type: 'pickerToggled', open: false })"
              />
            }
          </div>

          @if (bridgeInfo(); as br) {
            <label class="bridge-toggle">
              <input
                type="checkbox"
                [checked]="state().syncToBridge"
                (change)="bloc.add({ type: 'syncToggled', value: $any($event.target).checked })"
              />
              <span>
                Sync to <strong>{{ br.name }}</strong> ({{ providerLabel(br.provider) }})
              </span>
            </label>
          }

          <footer class="foot">
            <button
              type="button"
              class="btn ghost"
              [disabled]="state().saving"
              (click)="bloc.add({ type: 'cancelled' })"
            >
              Cancel
            </button>
            <button type="submit" class="btn primary" [disabled]="state().saving">
              {{ state().saving ? 'Opening…' : 'Open incident' }}
            </button>
          </footer>
        </form>
      </div>
    </div>
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 80;
      background: rgba(0, 0, 0, 0.45);
      display: grid;
      place-items: center;
      padding: var(--sp-4);
    }
    .dialog {
      width: min(600px, 100%);
      max-height: 90vh;
      overflow: auto;
      padding: var(--sp-5);
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--sp-3);
    }
    .head h2 {
      margin: var(--sp-1) 0 0;
    }
    .body {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--sp-3);
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      position: relative;
    }
    .label {
      font-size: var(--fs-sm);
      font-weight: var(--fw-medium);
      color: var(--fg-2);
    }
    .picked-user {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 10px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
    }
    .user-list {
      list-style: none;
      margin: 0;
      padding: 4px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--surface);
      max-height: 160px;
      overflow: auto;
    }
    .user-opt {
      width: 100%;
      text-align: left;
      display: flex;
      justify-content: space-between;
      gap: var(--sp-2);
      padding: 6px 8px;
      border: 0;
      background: transparent;
      cursor: pointer;
      color: var(--fg);
      border-radius: var(--r-xs);
    }
    .user-opt:hover {
      background: var(--surface-2, rgba(127, 127, 127, 0.1));
    }
    .ev-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
    }
    .dup-banner {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 10px;
      border-radius: var(--r-sm);
      border: 1px solid var(--warn, #d97706);
      background: rgba(217, 119, 6, 0.08);
      font-size: var(--fs-sm);
    }
    .dup-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
      flex-wrap: wrap;
    }
    .small-txt {
      font-size: var(--fs-xs);
      margin: 0;
    }
    .ev-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .ev-item {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      padding: 6px 10px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
    }
    .ev-text {
      flex: 1;
      font-size: var(--fs-sm);
    }
    .pill {
      font-size: var(--fs-xs);
      padding: 2px 8px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line);
      color: var(--fg-2);
    }
    .bridge-toggle {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      font-size: var(--fs-sm);
      cursor: pointer;
    }
    .foot {
      display: flex;
      justify-content: flex-end;
      gap: var(--sp-2);
      padding-top: var(--sp-2);
      border-top: 1px solid var(--line);
    }
    @media (max-width: 600px) {
      .row {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class IncidentCreateDialog implements OnChanges {
  protected readonly bloc = inject(IncidentCreateDialogBloc);
  readonly workspace = input.required<WorkspaceDef>();
  readonly draft = input.required<IncidentCreateDraft>();

  protected readonly state = this.bloc.state;
  protected readonly severities = INCIDENT_SEVERITIES;
  protected readonly severityLabel = severityLabel;
  protected readonly statusLabel = statusLabel;
  protected readonly evidenceKindLabel = evidenceKindLabel;
  protected readonly providerLabel = providerLabel;

  protected readonly bridgeInfo = computed(() => {
    const cfg = this.bloc.config.value();
    if (!cfg || cfg.mode !== 'bridged' || !cfg.defaultBridgeName || !cfg.defaultBridgeProvider) {
      return null;
    }
    return { name: cfg.defaultBridgeName, provider: cfg.defaultBridgeProvider };
  });

  ngOnChanges(): void {
    this.bloc.add({ type: 'initialized', draft: this.draft() });
  }

  protected asSeverity(v: string): IncidentSeverity {
    return v as IncidentSeverity;
  }
}
