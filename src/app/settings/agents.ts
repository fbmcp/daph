// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { Api } from '../api/generated/api';
import { disableAgent, enableAgent, listAgents } from '../api/generated/functions';
import { AgentDto } from '../api/generated/models';
import { relativeTime } from './format';

@Component({
  selector: 'app-agents-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intro">
      <h2>Agents</h2>
      <p class="muted">
        The fbmcp-w instances that analyze archives. A disabled agent gets no work and its calls are
        refused.
      </p>
    </div>
    @if (error(); as e) {
      <div class="error-box" style="margin-bottom: 12px">{{ e }}</div>
    }
    <section class="panel">
      @if (list.hasValue()) {
        <table class="table">
          <thead>
            <tr>
              <th>Agent</th>
              <th>Status</th>
              <th>Host</th>
              <th>Version</th>
              <th>Last seen</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (a of list.value(); track a.id) {
              <tr [class.off]="a.disabled">
                <td>
                  <div class="mono">{{ a.displayName ?? a.id }}</div>
                  <div class="mono faint">{{ a.id }}</div>
                </td>
                <td>
                  <span class="status">
                    <span
                      class="dot"
                      [style.background]="
                        a.disabled ? 'var(--fg-3)' : a.online ? 'var(--ok)' : 'var(--danger)'
                      "
                    ></span>
                    {{ a.disabled ? 'Disabled' : a.online ? 'Online' : 'Offline' }}
                  </span>
                </td>
                <td class="mono muted">{{ a.host ?? '—' }}</td>
                <td class="mono muted">{{ a.fbmcpVersion ?? '—' }}</td>
                <td class="mono faint">{{ ago(a.lastSeenAt) }}</td>
                <td class="end">
                  <button class="btn small" [disabled]="busy() === a.id" (click)="toggle(a)">
                    {{ a.disabled ? 'Enable' : 'Disable' }}
                  </button>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6" class="muted">No agents yet.</td>
              </tr>
            }
          </tbody>
        </table>
      } @else if (list.error()) {
        <div class="error-box" style="margin: 16px">The agents could not be loaded.</div>
      } @else {
        <div style="padding: 16px"><div class="skeleton" style="height: 160px"></div></div>
      }
    </section>
  `,
  styles: `
    .intro {
      margin-bottom: 16px;
    }
    .intro p {
      margin: 4px 0 0;
    }
    .status {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    tr.off td:not(.end) {
      opacity: 0.55;
    }
    .end {
      text-align: right;
    }
    .small {
      height: 28px;
    }
  `,
})
export class AgentsSettings {
  private readonly api = inject(Api);
  protected readonly ago = relativeTime;
  protected readonly list = resource({ loader: () => this.api.invoke(listAgents) });
  protected readonly busy = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  protected async toggle(a: AgentDto): Promise<void> {
    if (
      !a.disabled &&
      !confirm(
        `Disable ${a.displayName ?? a.id}? It gets no work and its calls are refused until enabled again.`,
      )
    ) {
      return;
    }
    this.busy.set(a.id);
    this.error.set(null);
    try {
      await this.api.invoke(a.disabled ? enableAgent : disableAgent, { agentId: a.id });
      this.list.reload();
    } catch {
      this.error.set(
        `${a.displayName ?? a.id} could not be ${a.disabled ? 'enabled' : 'disabled'}. Changing agents needs the admin role.`,
      );
    } finally {
      this.busy.set(null);
    }
  }
}
