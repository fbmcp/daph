// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import { createAgent, disableAgent, enableAgent, listAgents } from '../api/generated/functions';
import { AgentDto } from '../api/generated/models';
import { validAgentId } from './admin-model';
import { relativeTime } from './format';

@Component({
  selector: 'app-agents-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <div class="intro">
      <div class="title">
        <h2>Agents</h2>
        <button class="btn small" (click)="enrolling.set(!enrolling())">Enroll an agent</button>
      </div>
      <p class="muted">
        The fbmcp-w instances that analyze archives. A disabled agent gets no work and its calls are
        refused.
      </p>
    </div>
    @if (enrolling()) {
      <form class="panel enroll" (submit)="$event.preventDefault(); enroll(id.value, label.value)">
        <input
          #id
          class="input mono"
          placeholder="id, e.g. agent-7"
          maxlength="41"
          aria-label="Agent id"
          required
        />
        <input
          #label
          class="input"
          placeholder="Name (optional)"
          maxlength="80"
          aria-label="Name"
        />
        <button class="btn primary" type="submit" [disabled]="busy() === '+'">Enroll</button>
        <span class="faint">Then make its token on the agent's page.</span>
      </form>
    }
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
                  <a class="mono name" [routerLink]="[a.id]">{{ a.displayName ?? a.id }}</a>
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
    .title {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .enroll {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      padding: 12px 16px;
      margin-bottom: 12px;
    }
    .name {
      color: var(--fg);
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
  protected readonly enrolling = signal(false);

  protected async enroll(id: string, displayName: string): Promise<void> {
    const agentId = id.trim();
    if (!validAgentId(agentId)) {
      this.error.set('An agent id has lowercase letters, digits and dashes, e.g. agent-7.');
      return;
    }
    this.busy.set('+');
    this.error.set(null);
    try {
      await this.api.invoke(createAgent, {
        body: { id: agentId, displayName: displayName.trim() || null },
      });
      this.enrolling.set(false);
      this.list.reload();
    } catch {
      this.error.set(
        `${agentId} could not be enrolled. The id may be taken, or it needs the admin role.`,
      );
    } finally {
      this.busy.set(null);
    }
  }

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
