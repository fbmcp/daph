// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { DatePipe, JsonPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AlertDetailBloc } from './alert-detail.bloc';

/** Alert instance detail view (`/w/:workspace/alerts/:alertId`). */
@Component({
  selector: 'app-alert-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AlertDetailBloc],
  imports: [RouterLink, DatePipe, JsonPipe],
  template: `
    <section class="alert-detail">
      <a class="back" [routerLink]="['/w', workspace(), 'alerts']">← All alerts</a>

      @if (bloc.loading() && !bloc.detail()) {
        <div class="skeleton" style="height: 220px"></div>
      } @else if (bloc.detail(); as d) {
        <header class="head">
          <div>
            <div class="badges">
              <span class="pill" [class]="'pill state-' + d.alert.state">{{ d.alert.state }}</span>
              <span class="pill" [class]="'pill sev-' + d.alert.severity">{{
                d.alert.severity
              }}</span>
              <span class="pill mono">{{ d.alert.kind }}</span>
              @if (d.alert.silencedBy) {
                <span class="pill">silenced</span>
              }
            </div>
            <h2>{{ d.alert.title }}</h2>
            <p class="muted">{{ d.alert.summary }}</p>
          </div>
          <div class="actions">
            @if (d.alert.incidentId) {
              <a
                class="btn ghost small"
                [routerLink]="['/w', workspace(), 'incidents', d.alert.incidentId]"
              >
                {{ d.alert.incidentKey || 'Linked incident' }} →
              </a>
            }
            @if (bloc.canAct() && d.alert.state !== 'resolved') {
              @if (d.alert.state !== 'acknowledged') {
                <button
                  type="button"
                  class="btn small"
                  [disabled]="bloc.state().busy"
                  (click)="bloc.add({ type: 'acknowledged' })"
                >
                  Acknowledge
                </button>
              }
              <button
                type="button"
                class="btn ghost small"
                [disabled]="bloc.state().busy"
                (click)="bloc.add({ type: 'silenced', hours: 2 })"
              >
                Silence 2h
              </button>
              <button
                type="button"
                class="btn primary small"
                [disabled]="bloc.state().busy"
                (click)="bloc.add({ type: 'resolved' })"
              >
                Resolve
              </button>
            }
          </div>
        </header>

        @if (bloc.state().error; as err) {
          <div class="error-box">{{ err }}</div>
        }

        <div class="grid">
          <div class="panel card">
            <h3>State transitions</h3>
            @if (!d.transitions.length) {
              <p class="muted">No transitions recorded yet.</p>
            } @else {
              <ul class="timeline">
                @for (t of d.transitions; track t.id) {
                  <li>
                    <span class="mono muted">{{ t.at | date: 'short' : 'UTC' }}</span>
                    <strong>{{ t.fromState ? t.fromState + ' → ' : '' }}{{ t.toState }}</strong>
                    <span class="muted">by {{ t.actor }}</span>
                    @if (t.note) {
                      <div class="note">{{ t.note }}</div>
                    }
                  </li>
                }
              </ul>
            }
          </div>

          <div class="panel card">
            <h3>Notification deliveries</h3>
            @if (!d.deliveries.length) {
              <p class="muted">No notifications sent for this alert.</p>
            } @else {
              <ul class="timeline">
                @for (del of d.deliveries; track del.id) {
                  <li>
                    <span class="mono muted">{{ del.at | date: 'short' : 'UTC' }}</span>
                    <strong>{{ del.channelName }}</strong> ({{ del.channelKind }})
                    <span class="pill" [class.state-firing]="del.status === 'failed'">
                      {{ del.status }} · {{ del.latencyMs }}ms
                    </span>
                    @if (del.error) {
                      <div class="err">{{ del.error }}</div>
                    }
                  </li>
                }
              </ul>
            }
          </div>
        </div>

        @if (d.alert.snapshot) {
          <div class="panel card">
            <h3>Trigger snapshot</h3>
            <pre class="mono snap">{{ d.alert.snapshot | json }}</pre>
          </div>
        }
      } @else {
        <div class="panel card"><p class="muted">Alert not found.</p></div>
      }
    </section>
  `,
  styles: `
    .alert-detail {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .back {
      font-size: var(--fs-sm);
      color: var(--fg-2);
      text-decoration: none;
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-4);
      flex-wrap: wrap;
    }
    .badges,
    .actions {
      display: flex;
      gap: var(--sp-2);
      flex-wrap: wrap;
      align-items: center;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--sp-4);
    }
    .card {
      padding: var(--sp-4);
    }
    .timeline {
      list-style: none;
      padding: 0;
      margin: var(--sp-3) 0 0;
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      font-size: var(--fs-sm);
    }
    .pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: var(--r-pill);
      font-size: var(--fs-xs);
      border: 1px solid var(--line);
      text-transform: capitalize;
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
    .snap {
      margin: var(--sp-2) 0 0;
      font-size: var(--fs-xs);
      overflow-x: auto;
    }
    .err {
      color: var(--danger);
      font-size: var(--fs-xs);
    }
    @media (max-width: 900px) {
      .grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class AlertDetail implements OnChanges {
  protected readonly bloc = inject(AlertDetailBloc);
  readonly workspace = input.required<string>();
  readonly alertId = input.required<string>();

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', alertId: this.alertId() });
  }
}
