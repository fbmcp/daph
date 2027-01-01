// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { Recovery, RecoveryOutcome } from '../data/models/accounts';
import { RecoveriesBloc } from './recoveries.bloc';

const OUTCOMES: Record<RecoveryOutcome, string> = {
  done: 'New link sent',
  'cancelled-by-user': 'Stopped by the user',
  'cancelled-by-admin': 'Stopped by an admin',
  'not-for-this-user': 'Not possible for this user',
};

const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Administration > Lost second steps. */
@Component({
  selector: 'app-recoveries-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [RecoveriesBloc],
  template: `
    <div class="intro">
      <h2>Lost second steps</h2>
      <p class="muted">
        For a user who has neither their device nor a recovery code. They are warned by email at
        once and can stop it. After 72 hours they get a link to set up a new second step.
      </p>
    </div>

    <section class="panel">
      <form (submit)="start($event)">
        <label class="field">
          <span>Email address of the user</span>
          <input
            class="input"
            type="email"
            required
            autocomplete="off"
            [value]="state().email"
            (input)="bloc.add({ type: 'emailTyped', email: $any($event.target).value })"
          />
        </label>
        <label class="check">
          <input
            type="checkbox"
            required
            [checked]="state().checked"
            (change)="bloc.add({ type: 'checkedToggled' })"
          />
          I have made sure that this is the person. An email alone is no proof.
        </label>
        <button type="submit" class="btn primary" [disabled]="state().busy || !state().checked">
          Start the 72 hours
        </button>
      </form>
      @if (state().message; as m) {
        <p [class.error-box]="m.kind === 'error'" role="status">{{ m.text }}</p>
      }
    </section>

    <section class="panel">
      @if (bloc.list.hasValue()) {
        <table class="table">
          <thead>
            <tr>
              <th>User</th>
              <th>Started</th>
              <th>By</th>
              <th>State</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (r of bloc.list.value(); track r.id) {
              <tr>
                <td>{{ r.email }}</td>
                <td>{{ time(r.startedAt) }}</td>
                <td>{{ r.startedBy }}</td>
                <td>{{ stateOf(r) }}</td>
                <td>
                  @if (!r.outcome) {
                    <button
                      type="button"
                      class="btn small"
                      [attr.aria-label]="'Stop for ' + r.email"
                      [disabled]="state().busy"
                      (click)="bloc.add({ type: 'stopPressed', id: r.id })"
                    >
                      Stop
                    </button>
                  }
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="5" class="muted">Nobody has lost theirs.</td>
              </tr>
            }
          </tbody>
        </table>
      } @else if (bloc.list.error()) {
        <p class="error-box" role="alert">The list could not be loaded.</p>
        <button type="button" class="btn small" (click)="bloc.list.reload()">Try again</button>
      } @else {
        <div class="skeleton" style="height: 60px"></div>
      }
    </section>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .intro p {
      margin: 4px 0 0;
      max-width: 70ch;
    }
    .panel {
      padding: 16px;
    }
    form {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: min(420px, 100%);
    }
    .check {
      display: flex;
      gap: 8px;
    }
    .panel > p {
      margin: 12px 0 0;
    }
  `,
})
export class RecoveriesSettings {
  protected readonly bloc = inject(RecoveriesBloc);
  protected readonly state = this.bloc.state;
  protected readonly time = time;

  protected stateOf(r: Recovery): string {
    return r.outcome ? OUTCOMES[r.outcome] : 'Waits until ' + time(r.dueAt);
  }

  protected start(event: Event): void {
    event.preventDefault();
    this.bloc.add({ type: 'startPressed' });
  }
}
