// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Agent } from '../data/models/fleet';
import { AgentsBloc } from './agents.bloc';
import { relativeTime } from './format';
import { cap, WORDS } from '../core/words';

@Component({
  selector: 'app-agents-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AgentsBloc],
  imports: [RouterLink],
  template: `
    <div class="intro">
      <div class="title">
        <h2>{{ cap(words.agents) }}</h2>
        <button class="btn small" (click)="toggleForm()">New {{ words.agent }}</button>
      </div>
      <p class="muted">
        The programs that read the data and send it here. A disabled {{ words.agent }} gets no work
        and is refused.
      </p>
    </div>
    @if (enrolling()) {
      <form class="panel enroll" (submit)="$event.preventDefault(); enroll(id.value, label.value)">
        <input
          #id
          class="input mono"
          placeholder="id, e.g. agent-7"
          maxlength="41"
          [attr.aria-label]="cap(words.agent) + ' id'"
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
        <span class="faint">Then make its token on its own page.</span>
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
              <th>{{ cap(words.agent) }}</th>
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
                <td colspan="6" class="muted">No {{ words.agents }} yet.</td>
              </tr>
            }
          </tbody>
        </table>
      } @else if (list.error()) {
        <div class="error-box" style="margin: 16px">
          These could not be loaded. Try again later.
        </div>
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
  protected readonly words = inject(WORDS);
  protected readonly cap = cap;
  private readonly bloc = inject(AgentsBloc);
  protected readonly ago = relativeTime;
  protected readonly list = this.bloc.list;
  protected readonly busy = computed(() => this.bloc.state().busy);
  protected readonly error = computed(() => this.bloc.state().error);
  protected readonly enrolling = computed(() => this.bloc.state().enrolling);

  protected toggleForm(): void {
    this.bloc.add({ type: 'enrollFormToggled' });
  }

  protected enroll(id: string, displayName: string): void {
    this.bloc.add({ type: 'enrollPressed', id, displayName });
  }

  protected toggle(a: Agent): void {
    const name = a.displayName ?? a.id;
    if (
      !a.disabled &&
      !confirm(`Disable ${name}? It gets no work and its calls are refused until enabled again.`)
    )
      return;
    this.bloc.add({ type: 'togglePressed', id: a.id, name, disabled: a.disabled });
  }
}
