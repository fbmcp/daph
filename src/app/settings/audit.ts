// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { Api } from '../api/generated/api';
import { listAuditChains, listAuditEntries, resolveAuditChain } from '../api/generated/functions';
import { chainState, pageCount, sortChains } from './admin-model';
import { relativeTime } from './format';

const PAGE_SIZE = 25;

/** Each agent keeps a signed, hash-chained trail of what it did; here it is read and verified. */
@Component({
  selector: 'app-audit-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intro">
      <h2>Audit trail</h2>
      <p class="muted">
        What each agent did, signed entry by entry. A broken chain means an entry does not match the
        one before it: someone should look before it is marked resolved.
      </p>
    </div>
    @if (error(); as e) {
      <div class="error-box" style="margin-bottom: 12px">{{ e }}</div>
    }
    <section class="panel">
      @if (chains.error()) {
        <div class="error-box" style="margin: 16px">The audit chains could not be loaded.</div>
      } @else if (chains.hasValue()) {
        <table class="table">
          <thead>
            <tr>
              <th>Agent</th>
              <th>State</th>
              <th>Updated</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (c of sorted(); track c.agentId) {
              @let st = state(c);
              <tr class="clickable" [class.on]="open() === c.agentId" (click)="select(c.agentId)">
                <td class="mono">{{ c.agentId }}</td>
                <td>
                  <span class="status">
                    <span
                      class="dot"
                      [style.background]="st.tone === 'ok' ? 'var(--ok)' : 'var(--danger)'"
                    ></span>
                    {{ st.label }}
                  </span>
                  @if (c.brokenReason) {
                    <div class="faint">{{ c.brokenReason }}</div>
                  }
                </td>
                <td class="mono faint">{{ ago(c.updatedAt) }}</td>
                <td class="end">
                  @if (st.tone === 'bad') {
                    <button
                      class="btn small"
                      [disabled]="busy() === c.agentId"
                      (click)="resolve(c.agentId); $event.stopPropagation()"
                    >
                      Mark resolved
                    </button>
                  }
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="4" class="muted">No agent has reported an audit trail yet.</td>
              </tr>
            }
          </tbody>
        </table>
      } @else {
        <div style="padding: 16px"><div class="skeleton" style="height: 160px"></div></div>
      }
    </section>

    @if (open(); as id) {
      <section class="panel entries fade-in">
        <div class="head">
          <h3>Entries from {{ id }}</h3>
          <select
            class="input"
            aria-label="Entry type"
            [value]="type()"
            (change)="setType($any($event.target).value)"
          >
            <option value="">All types</option>
            @for (t of types; track t) {
              <option [value]="t">{{ t }}</option>
            }
          </select>
        </div>
        @if (entries.error()) {
          <div class="error-box" style="margin: 16px">The entries could not be loaded.</div>
        } @else if (entries.hasValue()) {
          <table class="table">
            <thead>
              <tr>
                <th>#</th>
                <th>When</th>
                <th>Type</th>
                <th>Actor</th>
                <th>Run</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (e of entries.value().items; track e.seq) {
                <tr>
                  <td class="mono">{{ e.seq }}</td>
                  <td class="mono faint" [title]="e.time">{{ ago(e.time) }}</td>
                  <td class="mono">{{ e.type }}</td>
                  <td class="mono muted">{{ e.actor }}</td>
                  <td class="mono faint">{{ e.runId ?? '—' }}</td>
                  <td class="end">
                    <button class="btn small ghost" (click)="toggleRaw(e.seq)">
                      {{ raw() === +e.seq ? 'Hide' : 'Raw' }}
                    </button>
                  </td>
                </tr>
                @if (raw() === +e.seq) {
                  <tr>
                    <td colspan="6">
                      <pre class="mono json">{{ json(e.entry) }}</pre>
                    </td>
                  </tr>
                }
              } @empty {
                <tr>
                  <td colspan="6" class="muted">No entries of this type.</td>
                </tr>
              }
            </tbody>
          </table>
          <div class="pager">
            <span class="faint">{{ entries.value().total }} entries</span>
            <span class="spacer"></span>
            <button class="btn small" [disabled]="page() <= 1" (click)="page.set(page() - 1)">
              Newer
            </button>
            <span class="faint">{{ page() }} / {{ pages() }}</span>
            <button class="btn small" [disabled]="page() >= pages()" (click)="page.set(page() + 1)">
              Older
            </button>
          </div>
        } @else {
          <div style="padding: 16px"><div class="skeleton" style="height: 160px"></div></div>
        }
      </section>
    }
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
    .end {
      text-align: right;
    }
    tr.on td {
      background: var(--hover);
    }
    .entries {
      margin-top: 16px;
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--line);
    }
    .head h3 {
      margin: 0;
    }
    .json {
      margin: 0;
      padding: 8px 12px;
      font-size: 12px;
      white-space: pre-wrap;
      word-break: break-all;
      background: var(--hover);
      border-radius: var(--r-sm);
    }
    .pager {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 16px;
      border-top: 1px solid var(--line);
    }
    .spacer {
      flex: 1;
    }
  `,
})
export class AuditSettings {
  private readonly api = inject(Api);
  protected readonly ago = relativeTime;
  protected readonly state = chainState;
  protected readonly types = ['run.started', 'file.parsed', 'config.changed', 'run.finished'];

  protected readonly chains = resource({ loader: () => this.api.invoke(listAuditChains) });
  protected readonly sorted = () => (this.chains.hasValue() ? sortChains(this.chains.value()) : []);

  protected readonly open = signal<string | null>(null);
  protected readonly type = signal('');
  protected readonly page = signal(1);
  protected readonly raw = signal<number | null>(null);
  protected readonly busy = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly entries = resource({
    params: () => {
      const agentId = this.open();
      return agentId ? { agentId, type: this.type(), page: this.page() } : undefined;
    },
    loader: ({ params }) =>
      this.api.invoke(listAuditEntries, {
        agentId: params.agentId,
        Type: params.type || undefined,
        Page: params.page,
        PageSize: PAGE_SIZE,
      }),
  });

  protected pages(): number {
    return this.entries.hasValue() ? pageCount(this.entries.value().total, PAGE_SIZE) : 1;
  }

  protected select(agentId: string): void {
    this.open.set(this.open() === agentId ? null : agentId);
    this.type.set('');
    this.page.set(1);
    this.raw.set(null);
  }

  protected setType(t: string): void {
    this.type.set(t);
    this.page.set(1);
  }

  protected toggleRaw(seq: number | string): void {
    this.raw.set(this.raw() === Number(seq) ? null : Number(seq));
  }

  protected json(v: unknown): string {
    return JSON.stringify(v, null, 2);
  }

  protected async resolve(agentId: string): Promise<void> {
    if (
      !confirm(
        `Mark ${agentId}'s audit chain as resolved? Do this only after someone has checked why the entry did not match.`,
      )
    ) {
      return;
    }
    this.busy.set(agentId);
    this.error.set(null);
    try {
      await this.api.invoke(resolveAuditChain, { agentId });
      this.chains.reload();
    } catch {
      this.error.set(`${agentId} could not be marked resolved. It needs the admin role.`);
    } finally {
      this.busy.set(null);
    }
  }
}
