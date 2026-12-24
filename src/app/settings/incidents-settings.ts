// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { BridgeProvider, IncidentMode, SyncDirection } from '../data/models/incidents';
import {
  BRIDGE_PROVIDERS,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  providerLabel,
  severityLabel,
  statusLabel,
} from '../incidents/incidents-model';
import { IncidentsSettingsBloc } from './incidents-settings.bloc';

/**
 * Admin settings for opt-in Monitoring incident management and external ITSM bridges (Jira, Webhooks, etc.).
 */
@Component({
  selector: 'app-incidents-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [IncidentsSettingsBloc],
  template: `
    <div class="stack">
      <header>
        <h2>Incident management</h2>
        <p class="muted">
          Opt in to incident management for Monitoring workspaces. Incidents can be managed directly
          in the portal or synced with Jira and other incident systems.
        </p>
      </header>

      @if (state().problem; as err) {
        <div class="error-box">{{ err }}</div>
      }

      <section class="surface card">
        <h3>Opt-in & operating mode</h3>
        @if (bloc.config.error()) {
          <div class="error-box">Could not load incident management settings.</div>
        } @else if (!bloc.config.hasValue()) {
          <div class="skeleton" style="height: 80px"></div>
        } @else if (bloc.config.value(); as cfg) {
          <div class="opt-grid">
            <label class="toggle-row">
              <input
                type="checkbox"
                [checked]="cfg.enabled"
                [disabled]="state().savingConfig"
                (change)="
                  bloc.add({
                    type: 'configSaved',
                    enabled: $any($event.target).checked,
                    mode: $any($event.target).checked
                      ? cfg.mode === 'disabled'
                        ? 'native'
                        : cfg.mode
                      : 'disabled',
                    defaultBridgeId: cfg.defaultBridgeId,
                  })
                "
              />
              <span><strong>Enable incident management</strong> in Monitoring workspaces</span>
            </label>

            @if (cfg.enabled) {
              <div class="mode-row">
                <label class="field">
                  <span class="label">Mode</span>
                  <select
                    class="input"
                    [value]="cfg.mode"
                    [disabled]="state().savingConfig"
                    (change)="
                      bloc.add({
                        type: 'configSaved',
                        enabled: true,
                        mode: asMode($any($event.target).value),
                        defaultBridgeId: cfg.defaultBridgeId,
                      })
                    "
                  >
                    <option value="native">Native (managed in portal)</option>
                    <option value="bridged">Bridged (unified portal + external ITSM)</option>
                  </select>
                </label>

                @if (cfg.mode === 'bridged') {
                  <label class="field">
                    <span class="label">Default bridge</span>
                    <select
                      class="input"
                      [value]="cfg.defaultBridgeId ?? ''"
                      [disabled]="state().savingConfig"
                      (change)="
                        bloc.add({
                          type: 'configSaved',
                          enabled: true,
                          mode: 'bridged',
                          defaultBridgeId: $any($event.target).value || null,
                        })
                      "
                    >
                      <option value="">Select a bridge…</option>
                      @for (b of bloc.bridges.value() ?? []; track b.id) {
                        <option [value]="b.id">
                          {{ b.name }} ({{ providerLabel(b.provider) }})
                        </option>
                      }
                    </select>
                  </label>
                }
              </div>
            }

            @if (state().configSaved) {
              <p class="saved">Settings saved.</p>
            }
          </div>
        }
      </section>

      <section class="surface card">
        <div class="card-head">
          <div>
            <h3>External bridges</h3>
            <p class="muted">
              Connect Jira or another incident management system. Tokens are hidden after saving.
            </p>
          </div>
          <div class="add-btns">
            <button
              type="button"
              class="btn small primary"
              (click)="bloc.add({ type: 'newBridgePressed', provider: 'jira' })"
            >
              + Add Jira bridge
            </button>
            <button
              type="button"
              class="btn small"
              (click)="bloc.add({ type: 'newBridgePressed', provider: 'webhook' })"
            >
              + Add Webhook
            </button>
          </div>
        </div>

        @if (bloc.bridges.hasValue() && bloc.bridges.value().length === 0 && !state().bridgeDraft) {
          <p class="muted">No external bridges configured yet.</p>
        } @else if (bloc.bridges.hasValue()) {
          <ul class="bridge-list">
            @for (b of bloc.bridges.value(); track b.id) {
              <li class="bridge-item">
                <div class="bridge-info">
                  <strong>{{ b.name }}</strong>
                  <span class="pill">{{ providerLabel(b.provider) }}</span>
                  <span class="mono muted">{{ b.baseUrl }}</span>
                  @if (b.projectKey) {
                    <span class="muted">Project: {{ b.projectKey }}</span>
                  }
                  @if (b.webhookUrl) {
                    <span class="muted small-txt">
                      Inbound webhook: <code class="mono">{{ b.webhookUrl }}</code>
                    </span>
                  }
                </div>
                <div class="bridge-actions">
                  <button
                    type="button"
                    class="btn ghost small"
                    [disabled]="state().testingBridgeId === b.id"
                    (click)="bloc.add({ type: 'bridgeTestPressed', id: b.id })"
                  >
                    {{ state().testingBridgeId === b.id ? 'Testing…' : 'Test' }}
                  </button>
                  <button
                    type="button"
                    class="btn ghost small"
                    (click)="bloc.add({ type: 'editBridgePressed', bridge: b })"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    class="btn ghost small"
                    (click)="bloc.add({ type: 'bridgeDeletePressed', id: b.id })"
                  >
                    Remove
                  </button>
                </div>
                @if (state().testResult?.bridgeId === b.id; as _) {
                  @if (state().testResult?.result; as res) {
                    <p class="test-res" [class.bad]="!res.ok">{{ res.message }}</p>
                  }
                }
              </li>
            }
          </ul>
        }

        @if (state().bridgeDraft; as d) {
          <form
            class="bridge-form"
            (submit)="$event.preventDefault(); bloc.add({ type: 'bridgeSavePressed' })"
          >
            <h4>{{ d.id ? 'Edit bridge' : 'New bridge' }}</h4>

            <div class="form-grid">
              <label class="field">
                <span class="label">Name</span>
                <input
                  type="text"
                  class="input"
                  required
                  [value]="d.name"
                  (input)="
                    bloc.add({
                      type: 'bridgeDraftPatched',
                      patch: { name: $any($event.target).value },
                    })
                  "
                />
              </label>

              <label class="field">
                <span class="label">Provider</span>
                <select
                  class="input"
                  [value]="d.provider"
                  (change)="
                    bloc.add({
                      type: 'bridgeDraftPatched',
                      patch: { provider: asProvider($any($event.target).value) },
                    })
                  "
                >
                  @for (p of providers; track p) {
                    <option [value]="p">{{ providerLabel(p) }}</option>
                  }
                </select>
              </label>

              <label class="field span-2">
                <span class="label">Base URL</span>
                <input
                  type="url"
                  class="input"
                  required
                  placeholder="https://your-org.atlassian.net"
                  [value]="d.baseUrl"
                  (input)="
                    bloc.add({
                      type: 'bridgeDraftPatched',
                      patch: { baseUrl: $any($event.target).value },
                    })
                  "
                />
              </label>

              <label class="field">
                <span class="label">Username / Email</span>
                <input
                  type="text"
                  class="input"
                  placeholder="ops-bot@example.com"
                  [value]="d.username"
                  (input)="
                    bloc.add({
                      type: 'bridgeDraftPatched',
                      patch: { username: $any($event.target).value },
                    })
                  "
                />
              </label>

              <label class="field">
                <span class="label">API token / Secret</span>
                <input
                  type="password"
                  class="input"
                  [placeholder]="d.id ? 'Leave blank to keep existing' : 'Paste API token'"
                  [value]="d.secret"
                  (input)="
                    bloc.add({
                      type: 'bridgeDraftPatched',
                      patch: { secret: $any($event.target).value },
                    })
                  "
                />
              </label>

              @if (d.provider === 'jira') {
                <label class="field">
                  <span class="label">Jira project key</span>
                  <input
                    type="text"
                    class="input"
                    placeholder="OPS"
                    [value]="d.projectKey"
                    (input)="
                      bloc.add({
                        type: 'bridgeDraftPatched',
                        patch: { projectKey: $any($event.target).value },
                      })
                    "
                  />
                </label>

                <label class="field">
                  <span class="label">Issue type</span>
                  <input
                    type="text"
                    class="input"
                    placeholder="Incident"
                    [value]="d.issueType"
                    (input)="
                      bloc.add({
                        type: 'bridgeDraftPatched',
                        patch: { issueType: $any($event.target).value },
                      })
                    "
                  />
                </label>
              }

              <label class="field">
                <span class="label">Sync direction</span>
                <select
                  class="input"
                  [value]="d.syncDirection"
                  (change)="
                    bloc.add({
                      type: 'bridgeDraftPatched',
                      patch: { syncDirection: asDirection($any($event.target).value) },
                    })
                  "
                >
                  <option value="bidirectional">Two-way sync</option>
                  <option value="outbound_only">One-way sync (portal → external)</option>
                </select>
              </label>

              <label class="field">
                <span class="label">Sync interval (seconds)</span>
                <input
                  type="number"
                  class="input"
                  min="30"
                  [value]="d.pollingIntervalSeconds"
                  (input)="
                    bloc.add({
                      type: 'bridgeDraftPatched',
                      patch: { pollingIntervalSeconds: +$any($event.target).value },
                    })
                  "
                />
              </label>
            </div>

            <div class="map-grid">
              <div>
                <h5>Status mapping</h5>
                @for (s of statuses; track s) {
                  <label class="map-row">
                    <span>{{ statusLabel(s) }}</span>
                    <input
                      type="text"
                      class="input"
                      [value]="d.statusMap[s] ?? ''"
                      (input)="
                        bloc.add({
                          type: 'bridgeStatusMapped',
                          status: s,
                          target: $any($event.target).value,
                        })
                      "
                    />
                  </label>
                }
              </div>

              <div>
                <h5>Severity mapping</h5>
                @for (s of severities; track s) {
                  <label class="map-row">
                    <span>{{ severityLabel(s) }}</span>
                    <input
                      type="text"
                      class="input"
                      [value]="d.severityMap[s] ?? ''"
                      (input)="
                        bloc.add({
                          type: 'bridgeSeverityMapped',
                          severity: s,
                          target: $any($event.target).value,
                        })
                      "
                    />
                  </label>
                }
              </div>
            </div>

            <div class="form-foot">
              <button
                type="button"
                class="btn ghost"
                (click)="bloc.add({ type: 'bridgeCancelled' })"
              >
                Cancel
              </button>
              <button type="submit" class="btn primary" [disabled]="state().savingBridge">
                {{ state().savingBridge ? 'Saving…' : 'Save bridge' }}
              </button>
            </div>
          </form>
        }
      </section>
    </div>
  `,
  styles: `
    .stack {
      display: flex;
      flex-direction: column;
      gap: var(--sp-5);
      max-width: 820px;
    }
    .card {
      padding: var(--sp-5);
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .card h3 {
      margin: 0;
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-3);
      flex-wrap: wrap;
    }
    .add-btns {
      display: flex;
      gap: var(--sp-2);
    }
    .opt-grid {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
    }
    .toggle-row {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      cursor: pointer;
    }
    .mode-row,
    .form-grid,
    .map-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--sp-3);
    }
    .span-2 {
      grid-column: span 2;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .label {
      font-size: var(--fs-sm);
      color: var(--fg-2);
    }
    .saved {
      margin: 0;
      font-size: var(--fs-sm);
      color: var(--ok, #15803d);
    }
    .bridge-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .bridge-item {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: var(--sp-2);
      padding: 12px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
    }
    .bridge-info {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      flex-wrap: wrap;
    }
    .bridge-actions {
      display: flex;
      gap: var(--sp-1);
    }
    .pill {
      font-size: var(--fs-xs);
      padding: 2px 8px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line);
    }
    .test-res {
      width: 100%;
      margin: 6px 0 0;
      font-size: var(--fs-sm);
      color: var(--ok, #15803d);
    }
    .test-res.bad {
      color: var(--danger, #dc2626);
    }
    .bridge-form {
      border-top: 1px solid var(--line);
      padding-top: var(--sp-4);
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .bridge-form h4,
    .bridge-form h5 {
      margin: 0 0 var(--sp-2);
    }
    .map-row {
      display: grid;
      grid-template-columns: 110px 1fr;
      align-items: center;
      gap: var(--sp-2);
      margin-bottom: 6px;
      font-size: var(--fs-sm);
    }
    .form-foot {
      display: flex;
      justify-content: flex-end;
      gap: var(--sp-2);
    }
    .small-txt {
      font-size: var(--fs-xs);
    }
    @media (max-width: 700px) {
      .mode-row,
      .form-grid,
      .map-grid {
        grid-template-columns: 1fr;
      }
      .span-2 {
        grid-column: span 1;
      }
    }
  `,
})
export class IncidentsSettings {
  protected readonly bloc = inject(IncidentsSettingsBloc);
  protected readonly state = this.bloc.state;

  protected readonly providers = BRIDGE_PROVIDERS;
  protected readonly statuses = INCIDENT_STATUSES;
  protected readonly severities = INCIDENT_SEVERITIES;
  protected readonly providerLabel = providerLabel;
  protected readonly statusLabel = statusLabel;
  protected readonly severityLabel = severityLabel;

  protected asMode(v: string): IncidentMode {
    return v as IncidentMode;
  }

  protected asProvider(v: string): BridgeProvider {
    return v as BridgeProvider;
  }

  protected asDirection(v: string): SyncDirection {
    return v as SyncDirection;
  }
}
