// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import {
  createCredential,
  getAgent,
  listCredentials,
  revokeCredential,
} from '../api/generated/functions';
import { credentialState } from './admin-model';
import { relativeTime } from './format';

/** One agent: what it reports about itself, and the tokens that let it call fbmcp-c. */
@Component({
  selector: 'app-agent-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <a class="back faint" routerLink="/settings/agents">← Agents</a>
    @if (agent.error()) {
      <div class="error-box" style="margin-top: 12px">This agent could not be loaded.</div>
    } @else if (agent.hasValue()) {
      @let a = agent.value();
      <div class="intro">
        <h2>{{ a.displayName ?? a.id }}</h2>
        <p class="mono faint">{{ a.id }}</p>
      </div>

      <section class="panel facts">
        <dl>
          <dt>Status</dt>
          <dd>{{ a.disabled ? 'Disabled' : a.online ? 'Online' : 'Offline' }}</dd>
          <dt>Host</dt>
          <dd class="mono">{{ a.host ?? '—' }}</dd>
          <dt>Version</dt>
          <dd class="mono">{{ a.fbmcpVersion ?? '—' }}</dd>
          <dt>Last seen</dt>
          <dd>{{ ago(a.lastSeenAt) }}</dd>
          <dt>Registered</dt>
          <dd>{{ ago(a.registeredAt) }}</dd>
          <dt>At once</dt>
          <dd>{{ a.maxConcurrentRuns ?? '—' }} runs</dd>
          <dt>Workflows</dt>
          <dd>
            @for (w of a.workflows; track w) {
              <span class="chip mono">{{ w }}</span>
            } @empty {
              <span class="faint">None yet</span>
            }
          </dd>
          <dt>Licenses</dt>
          <dd>
            @for (l of licenses(); track l.module) {
              <span class="chip mono">{{ l.module }} · {{ l.state }}</span>
            } @empty {
              <span class="faint">Not reported</span>
            }
          </dd>
        </dl>
      </section>

      <div class="intro cred-intro">
        <h3>Tokens</h3>
        <p class="muted">
          What the agent presents to fbmcp-c. A token is shown once, when it is made; revoke one
          that leaks or is no longer used.
        </p>
      </div>

      @if (error(); as e) {
        <div class="error-box" style="margin-bottom: 12px">{{ e }}</div>
      }
      @if (fresh(); as f) {
        <div class="token-box" role="status">
          <strong>Copy this token now. It cannot be shown again.</strong>
          <code class="mono">{{ f }}</code>
          <div class="row">
            <button class="btn small" (click)="copy(f)">{{ copied() ? 'Copied' : 'Copy' }}</button>
            <button class="btn small ghost" (click)="fresh.set(null)">I have saved it</button>
          </div>
        </div>
      }

      <section class="panel">
        <form
          class="make"
          novalidate
          (submit)="$event.preventDefault(); make(name.value, days.value)"
        >
          <label class="field name">
            <span class="label">Token name</span>
            <input #name class="input" placeholder="e.g. Athens rack 2" maxlength="80" />
            <span class="faint">A label for you, to tell tokens apart. Required.</span>
          </label>
          <label class="field">
            <span class="label">Expires</span>
            <select #days class="input">
              <option value="">Never</option>
              <option value="30">In 30 days</option>
              <option value="90">In 90 days</option>
              <option value="365">In 1 year</option>
            </select>
          </label>
          <button class="btn primary" type="submit" [disabled]="busy()">Make token</button>
        </form>
        @if (creds.hasValue()) {
          <table class="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Token</th>
                <th>State</th>
                <th>Last used</th>
                <th>Made by</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (c of creds.value(); track c.id) {
                @let st = state(c);
                <tr [class.off]="st !== 'active'">
                  <td>{{ c.name }}</td>
                  <td class="mono faint">{{ c.tokenPrefix }}…</td>
                  <td>{{ st }}</td>
                  <td class="mono faint">{{ ago(c.lastUsedAt) }}</td>
                  <td class="mono muted">{{ c.createdBy }}</td>
                  <td class="end">
                    @if (st === 'active') {
                      <button class="btn small" [disabled]="busy()" (click)="revoke(c.id, c.name)">
                        Revoke
                      </button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="6" class="muted">No tokens yet.</td>
                </tr>
              }
            </tbody>
          </table>
        } @else if (creds.error()) {
          <div class="error-box" style="margin: 16px">The tokens could not be loaded.</div>
        }
      </section>
    } @else {
      <div class="skeleton" style="height: 200px; margin-top: 12px"></div>
    }
  `,
  styles: `
    .back {
      text-decoration: none;
    }
    .intro {
      margin: 12px 0 16px;
    }
    .intro p {
      margin: 4px 0 0;
    }
    .cred-intro {
      margin-top: 28px;
    }
    .facts dl {
      display: grid;
      grid-template-columns: 140px minmax(0, 1fr);
      gap: 10px 16px;
      margin: 0;
      padding: 16px;
    }
    .facts dt {
      color: var(--fg-2);
    }
    .facts dd {
      margin: 0;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .make {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--line);
      align-items: flex-start;
    }
    .make .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 13px;
    }
    .make .field.name {
      flex: 1;
      min-width: 200px;
    }
    .make .label {
      font-weight: 500;
    }
    .make .btn {
      margin-top: 25px;
    }
    .token-box {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-bottom: 12px;
      padding: 14px 16px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-md);
      background: var(--surface);
    }
    .token-box code {
      word-break: break-all;
      padding: 8px 10px;
      background: var(--hover);
      border-radius: var(--r-sm);
    }
    .row {
      display: flex;
      gap: 8px;
    }
    tr.off td:not(.end) {
      opacity: 0.55;
    }
    .end {
      text-align: right;
    }
  `,
})
export class AgentDetail {
  /** From the route: /settings/agents/:agentId. */
  readonly agentId = input.required<string>();

  private readonly api = inject(Api);
  protected readonly ago = relativeTime;
  protected readonly state = credentialState;

  protected readonly agent = resource({
    params: () => this.agentId(),
    loader: ({ params }) => this.api.invoke(getAgent, { agentId: params }),
  });
  protected readonly creds = resource({
    params: () => this.agentId(),
    loader: ({ params }) => this.api.invoke(listCredentials, { agentId: params }),
  });

  /** The licenses the agent reports, one chip each. */
  protected readonly licenses = computed(() => {
    const raw = this.agent.hasValue() ? this.agent.value().licenses : null;
    return Object.entries(raw ?? {}).map(([module, v]) => ({
      module,
      state: String((v as { state?: unknown } | null)?.state ?? 'reported'),
    }));
  });

  /** A token that was just made: shown once. */
  protected readonly fresh = signal<string | null>(null);
  protected readonly copied = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async make(name: string, days: string): Promise<void> {
    if (!name.trim()) {
      this.error.set('Give the token a name first, such as the machine it is for.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const expiresAt = days
        ? new Date(Date.now() + Number(days) * 86_400_000).toISOString()
        : null;
      const made = await this.api.invoke(createCredential, {
        agentId: this.agentId(),
        body: { name: name.trim(), expiresAt },
      });
      this.fresh.set(made.token);
      this.copied.set(false);
      this.creds.reload();
    } catch {
      this.error.set('The token could not be made. Making tokens needs the admin role.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async revoke(id: string, name: string): Promise<void> {
    if (!confirm(`Revoke “${name}”? The agent using it is refused from then on.`)) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.invoke(revokeCredential, { credentialId: id });
      this.creds.reload();
    } catch {
      this.error.set('The token could not be revoked. Revoking tokens needs the admin role.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async copy(token: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(token);
      this.copied.set(true);
    } catch {
      // Clipboard access can be refused; the token stays on screen to select by hand.
    }
  }
}
