// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { chainState, pageCount, sortChains } from './admin-model';
import { AuditBloc, PAGE_SIZE } from './audit.bloc';
import { relativeTime } from './format';

/** Each agent keeps a signed, hash-chained trail of what it did; here it is read and verified. */
@Component({
  selector: 'app-audit-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AuditBloc],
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
            <button class="btn small" [disabled]="page() <= 1" (click)="turn(page() - 1)">
              Newer
            </button>
            <span class="faint">{{ page() }} / {{ pages() }}</span>
            <button class="btn small" [disabled]="page() >= pages()" (click)="turn(page() + 1)">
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
      font-size: var(--fs-xs);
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
  private readonly bloc = inject(AuditBloc);
  protected readonly ago = relativeTime;
  protected readonly state = chainState;
  protected readonly types = ['run.started', 'file.parsed', 'config.changed', 'run.finished'];

  protected readonly chains = this.bloc.chains;
  protected readonly sorted = () => (this.chains.hasValue() ? sortChains(this.chains.value()) : []);
  protected readonly entries = this.bloc.entries;
  protected readonly open = computed(() => this.bloc.state().open);
  protected readonly type = computed(() => this.bloc.state().type);
  protected readonly page = computed(() => this.bloc.state().page);
  protected readonly raw = computed(() => this.bloc.state().raw);
  protected readonly busy = computed(() => this.bloc.state().busy);
  protected readonly error = computed(() => this.bloc.state().error);

  protected pages(): number {
    return this.entries.hasValue() ? pageCount(this.entries.value().total, PAGE_SIZE) : 1;
  }

  protected select(agentId: string): void {
    this.bloc.add({ type: 'agentPicked', agentId });
  }

  protected setType(entryType: string): void {
    this.bloc.add({ type: 'typePicked', entryType });
  }

  protected turn(page: number): void {
    this.bloc.add({ type: 'pageTurned', page });
  }

  protected toggleRaw(seq: number | string): void {
    this.bloc.add({ type: 'rawToggled', seq: Number(seq) });
  }

  protected json(v: unknown): string {
    return JSON.stringify(v, null, 2);
  }

  protected resolve(agentId: string): void {
    if (
      confirm(
        `Mark ${agentId}'s audit chain as resolved? Do this only after someone has checked why the entry did not match.`,
      )
    )
      this.bloc.add({ type: 'resolveConfirmed', agentId });
  }
}
