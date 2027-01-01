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
import { credentialState } from './admin-model';
import { AgentDetailBloc } from './agent-detail.bloc';
import { relativeTime } from './format';
import { cap, WORDS } from '../core/words';

/** One agent: what it reports about itself, and the tokens that let it call fbmcp-c. */
@Component({
  selector: 'app-agent-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AgentDetailBloc],
  imports: [RouterLink],
  template: `
    <a class="back faint" routerLink="/administration/agents">← {{ cap(words.agents) }}</a>
    @if (agent.error()) {
      <div class="error-box" style="margin-top: 12px">
        This {{ words.agent }} could not be loaded.
      </div>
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
          <dd>{{ a.maxConcurrentRuns ?? '—' }} {{ words.runs }}</dd>
          <dt>{{ cap(words.workflows) }}</dt>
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
          What this {{ words.agent }} proves itself with. A token is shown once, when it is made;
          revoke one that leaks or is no longer used.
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
            <button class="btn small ghost" (click)="dismiss()">I have saved it</button>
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
      font-size: var(--fs-sm);
    }
    .make .field.name {
      flex: 1;
      min-width: 200px;
    }
    .make .label {
      font-weight: var(--fw-medium);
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
export class AgentDetail implements OnChanges {
  protected readonly words = inject(WORDS);
  protected readonly cap = cap;
  /** From the route: /administration/agents/:agentId. */
  readonly agentId = input.required<string>();

  private readonly bloc = inject(AgentDetailBloc);
  protected readonly ago = relativeTime;
  protected readonly state = credentialState;

  protected readonly agent = this.bloc.agent;
  protected readonly creds = this.bloc.creds;
  protected readonly fresh = computed(() => this.bloc.state().fresh);
  protected readonly copied = computed(() => this.bloc.state().copied);
  protected readonly busy = computed(() => this.bloc.state().busy);
  protected readonly error = computed(() => this.bloc.state().error);

  /** The licenses the agent reports, one chip each. */
  protected readonly licenses = computed(() => {
    const raw = this.agent.hasValue() ? this.agent.value().licenses : null;
    return Object.entries(raw ?? {}).map(([module, v]) => ({
      module,
      state: String((v as { state?: unknown } | null)?.state ?? 'reported'),
    }));
  });

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', agentId: this.agentId() });
  }

  protected make(name: string, days: string): void {
    const expiresAt = days ? new Date(Date.now() + Number(days) * 86_400_000).toISOString() : null;
    this.bloc.add({ type: 'makePressed', name, expiresAt });
  }

  protected dismiss(): void {
    this.bloc.add({ type: 'freshDismissed' });
  }

  protected revoke(id: string, name: string): void {
    if (confirm(`Revoke “${name}”? The agent using it is refused from then on.`))
      this.bloc.add({ type: 'revokeConfirmed', id });
  }

  protected copy(token: string): void {
    this.bloc.add({ type: 'copyPressed', token });
  }
}
