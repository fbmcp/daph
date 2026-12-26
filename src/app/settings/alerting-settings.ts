// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AlertingSettingsBloc, AlertingTab } from './alerting-settings.bloc';

/** Settings > Alerting & notifications (`/settings/alerting`). */
@Component({
  selector: 'app-alerting-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AlertingSettingsBloc],
  imports: [DatePipe],
  template: `
    <section class="page">
      <header class="head">
        <div>
          <h1>Alerting &amp; notifications</h1>
          <p class="muted">
            Configure outbound notification channels, alert routing with auto-incidents, and
            maintenance silences.
          </p>
        </div>
        <div class="seg" role="tablist">
          @for (t of tabs; track t.id) {
            <button
              type="button"
              role="tab"
              [class.on]="bloc.state().tab === t.id"
              [attr.aria-selected]="bloc.state().tab === t.id"
              (click)="bloc.add({ type: 'tabSet', tab: t.id })"
            >
              {{ t.label }}
            </button>
          }
        </div>
      </header>

      @if (bloc.state().error; as err) {
        <div class="error-box">{{ err }}</div>
      }
      @if (bloc.state().notice; as msg) {
        <div class="notice">{{ msg }}</div>
      }

      @switch (bloc.state().tab) {
        @case ('channels') {
          <div class="panel card">
            <h2>Notification channels</h2>
            @if (!bloc.channels().length) {
              <p class="muted">No notification channels configured yet.</p>
            } @else {
              <ul class="list">
                @for (ch of bloc.channels(); track ch.id) {
                  <li>
                    <div>
                      <strong>{{ ch.name }}</strong>
                      <span class="pill">{{ ch.kind }}</span>
                      @if (ch.secretHint) {
                        <span class="mono muted">{{ ch.secretHint }}</span>
                      }
                    </div>
                    @if (bloc.isAdmin()) {
                      <div class="row-actions">
                        <button
                          type="button"
                          class="btn ghost small"
                          [disabled]="bloc.state().saving"
                          (click)="bloc.add({ type: 'channelTested', id: ch.id })"
                        >
                          Test
                        </button>
                        <button
                          type="button"
                          class="btn ghost small"
                          [disabled]="bloc.state().saving"
                          (click)="bloc.add({ type: 'channelDeleted', id: ch.id })"
                        >
                          Remove
                        </button>
                      </div>
                    }
                  </li>
                }
              </ul>
            }

            @if (bloc.state().testResult; as tr) {
              <p class="test-res" [class.ok]="tr.result.ok" [class.err]="!tr.result.ok">
                {{
                  tr.result.ok
                    ? 'Test sent in ' + tr.result.latencyMs + 'ms.'
                    : 'Test failed: ' + (tr.result.error || 'unknown error')
                }}
              </p>
            }

            @if (bloc.isAdmin()) {
              <form
                class="form-row"
                (submit)="
                  $event.preventDefault();
                  addChannel(chName.value, chKind.value, chUrl.value, chSecret.value);
                  chName.value = '';
                  chUrl.value = '';
                  chSecret.value = ''
                "
              >
                <input #chName class="input" type="text" placeholder="Channel name" required />
                <select #chKind class="input" aria-label="Channel kind">
                  <option value="slack">Slack</option>
                  <option value="teams">Microsoft Teams</option>
                  <option value="pagerduty">PagerDuty</option>
                  <option value="opsgenie">Opsgenie</option>
                  <option value="webhook">Webhook (HMAC)</option>
                  <option value="email">Email (SMTP)</option>
                </select>
                <input #chUrl class="input" type="text" placeholder="Endpoint URL or SMTP host" />
                <input
                  #chSecret
                  class="input"
                  type="password"
                  placeholder="Webhook URL / API key / secret"
                />
                <button type="submit" class="btn primary small" [disabled]="bloc.state().saving">
                  Add channel
                </button>
              </form>
            }
          </div>
        }

        @case ('routes') {
          <div class="panel card">
            <h2>Routing rules</h2>
            <p class="muted">
              Map firing alerts by workspace and severity to notification channels and optional
              auto-incident creation.
            </p>
            @if (!bloc.routes().length) {
              <p class="muted">No routing rules configured yet.</p>
            } @else {
              <ul class="list">
                @for (r of bloc.routes(); track r.id) {
                  <li>
                    <div>
                      <strong>{{ r.name }}</strong>
                      <span class="pill">{{ r.workspace || 'All workspaces' }}</span>
                      <span class="pill">{{
                        r.severities.length ? r.severities.join(', ') : 'All severities'
                      }}</span>
                      @if (r.autoCreateIncident) {
                        <span class="pill">Auto-incident</span>
                      }
                    </div>
                    @if (bloc.isAdmin()) {
                      <button
                        type="button"
                        class="btn ghost small"
                        [disabled]="bloc.state().saving"
                        (click)="removeRoute(r.id)"
                      >
                        Remove
                      </button>
                    }
                  </li>
                }
              </ul>
            }

            @if (bloc.isAdmin()) {
              <form
                class="form-row"
                (submit)="
                  $event.preventDefault();
                  addRoute(
                    rtName.value,
                    rtWs.value,
                    rtSev.value,
                    rtCh.value,
                    rtAutoInc.checked,
                    rtAutoRes.checked
                  );
                  rtName.value = '';
                  rtWs.value = ''
                "
              >
                <input #rtName class="input" type="text" placeholder="Route name" required />
                <input #rtWs class="input" type="text" placeholder="Workspace (blank = all)" />
                <select #rtSev class="input" aria-label="Severity">
                  <option value="">All severities</option>
                  <option value="critical">Critical only</option>
                  <option value="warning">Warning only</option>
                </select>
                <select #rtCh class="input" aria-label="Channel">
                  <option value="">No channel</option>
                  @for (ch of bloc.channels(); track ch.id) {
                    <option [value]="ch.id">{{ ch.name }}</option>
                  }
                </select>
                <label class="check">
                  <input #rtAutoInc type="checkbox" />
                  <span>Auto-create incident</span>
                </label>
                <label class="check">
                  <input #rtAutoRes type="checkbox" />
                  <span>Auto-resolve</span>
                </label>
                <button type="submit" class="btn primary small" [disabled]="bloc.state().saving">
                  Add route
                </button>
              </form>
            }
          </div>
        }

        @case ('silences') {
          <div class="panel card">
            <h2>Active &amp; scheduled silences</h2>
            @if (!bloc.silences().length) {
              <p class="muted">No active maintenance windows or silences.</p>
            } @else {
              <ul class="list">
                @for (s of bloc.silences(); track s.id) {
                  <li>
                    <div>
                      <strong>{{ s.comment }}</strong>
                      <div class="muted sub mono">
                        {{ s.startsAt | date: 'short' : 'UTC' }} →
                        {{ s.endsAt | date: 'short' : 'UTC' }} ·
                        {{ s.workspace || 'All workspaces' }}
                      </div>
                    </div>
                    @if (bloc.canOperate()) {
                      <button
                        type="button"
                        class="btn ghost small"
                        [disabled]="bloc.state().saving"
                        (click)="bloc.add({ type: 'silenceDeleted', id: s.id })"
                      >
                        End now
                      </button>
                    }
                  </li>
                }
              </ul>
            }

            @if (bloc.canOperate()) {
              <form
                class="form-row"
                (submit)="
                  $event.preventDefault();
                  addSilence(silComment.value, silWs.value, silHours.value);
                  silComment.value = '';
                  silWs.value = ''
                "
              >
                <input
                  #silComment
                  class="input"
                  type="text"
                  placeholder="Reason (e.g. Planned DB upgrade)"
                  required
                />
                <input #silWs class="input" type="text" placeholder="Workspace (blank = all)" />
                <input
                  #silHours
                  class="input"
                  type="number"
                  min="1"
                  max="168"
                  value="2"
                  aria-label="Duration hours"
                />
                <button type="submit" class="btn primary small" [disabled]="bloc.state().saving">
                  Create silence
                </button>
              </form>
            }
          </div>
        }
      }
    </section>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-3);
      flex-wrap: wrap;
    }
    .card {
      padding: var(--sp-4);
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
    }
    .list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .list li {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-2) 0;
      border-bottom: 1px solid var(--line);
    }
    .form-row {
      display: flex;
      gap: var(--sp-2);
      flex-wrap: wrap;
      align-items: center;
      padding-top: var(--sp-2);
    }
    .row-actions {
      display: flex;
      gap: 6px;
    }
    .pill {
      display: inline-block;
      padding: 2px 8px;
      margin-left: 6px;
      border-radius: var(--r-pill);
      font-size: var(--fs-xs);
      border: 1px solid var(--line);
    }
    .notice {
      padding: var(--sp-2) var(--sp-3);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      font-size: var(--fs-sm);
    }
    .test-res.ok {
      color: var(--accent);
      font-size: var(--fs-sm);
    }
    .test-res.err {
      color: var(--danger);
      font-size: var(--fs-sm);
    }
    .check {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: var(--fs-sm);
    }
    .sub {
      font-size: var(--fs-xs);
    }
  `,
})
export class AlertingSettings {
  protected readonly bloc = inject(AlertingSettingsBloc);
  protected readonly tabs: { id: AlertingTab; label: string }[] = [
    { id: 'channels', label: 'Channels' },
    { id: 'routes', label: 'Routing rules' },
    { id: 'silences', label: 'Silences' },
  ];

  protected addChannel(name: string, kind: string, url: string, secret: string): void {
    if (!name.trim()) return;
    this.bloc.add({
      type: 'channelCreated',
      input: {
        name: name.trim(),
        kind,
        enabled: true,
        config: url.trim() ? { url: url.trim() } : {},
        secret: secret.trim() || null,
      },
    });
  }

  protected addRoute(
    name: string,
    workspace: string,
    severity: string,
    channelId: string,
    autoCreateIncident: boolean,
    autoResolveIncident: boolean,
  ): void {
    if (!name.trim()) return;
    const next = [
      ...this.bloc.routes().map((r) => ({ ...r })),
      {
        name: name.trim(),
        enabled: true,
        workspace: workspace.trim() || null,
        severities: severity ? [severity] : [],
        channelIds: channelId ? [channelId] : [],
        autoCreateIncident,
        autoResolveIncident,
        repeatIntervalMin: 60,
        groupWaitSec: 60,
      },
    ];
    this.bloc.add({ type: 'routesSaved', routes: next });
  }

  protected removeRoute(id: string): void {
    const next = this.bloc
      .routes()
      .filter((r) => r.id !== id)
      .map((r) => ({ ...r }));
    this.bloc.add({ type: 'routesSaved', routes: next });
  }

  protected addSilence(comment: string, workspace: string, hoursRaw: string): void {
    if (!comment.trim()) return;
    const hours = Math.max(1, Number(hoursRaw) || 2);
    const now = new Date();
    const ends = new Date(now.getTime() + hours * 3_600_000);
    this.bloc.add({
      type: 'silenceCreated',
      input: {
        comment: comment.trim(),
        workspace: workspace.trim() || null,
        startsAt: now.toISOString(),
        endsAt: ends.toISOString(),
      },
    });
  }
}
