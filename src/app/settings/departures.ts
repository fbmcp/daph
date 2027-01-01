// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { Departure, DepartureOutcome, DepartureStep } from '../data/models/accounts';
import { DeparturesBloc } from './departures.bloc';

const OUTCOMES: Record<DepartureOutcome, string> = {
  done: 'Deleted',
  'stopped-by-user': 'Stopped by the user',
  'stopped-by-admin': 'Stopped by an admin',
  'not-for-this-user': 'Not possible for this user',
};

const STEPS: Record<DepartureStep, string> = {
  waiting: 'Waits',
  closing: 'Signing the user out',
  forgetting: 'Taking houses off the platforms, deleting records',
  messages: 'Deleting messages',
  again: 'Checking that nothing came back',
  keys: 'Deleting the keys',
  account: 'Deleting the account',
  mailProvider: 'Deleting what the mail provider kept',
};

const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Administration > Deleted accounts. */
@Component({
  selector: 'app-departures-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [DeparturesBloc],
  template: `
    <div class="intro">
      <h2>Deleted accounts</h2>
      <p class="muted">
        Users delete their account themselves, under Settings. This is for someone who cannot sign
        in and asks you to do it. They are told by email at once and can stop it for 72 hours. After
        that, everything of theirs is deleted and nobody can bring it back.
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
          Delete this account in 72 hours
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
                <td>{{ r.email ?? 'No longer known' }}</td>
                <td>{{ time(r.startedAt) }}</td>
                <td>{{ r.startedBy ?? 'The user' }}</td>
                <td>{{ stateOf(r) }}</td>
                <td>
                  @if (!r.outcome && r.step === 'waiting') {
                    <button
                      type="button"
                      class="btn small"
                      [attr.aria-label]="'Stop for ' + (r.email ?? 'this user')"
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
                <td colspan="5" class="muted">Nobody has asked for it.</td>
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
export class DeparturesSettings {
  protected readonly bloc = inject(DeparturesBloc);
  protected readonly state = this.bloc.state;
  protected readonly time = time;

  protected stateOf(r: Departure): string {
    if (r.outcome) return OUTCOMES[r.outcome];
    if (r.step === 'waiting') return 'Waits until ' + time(r.dueAt);
    return STEPS[r.step] + (r.waitsFor.length ? `. Not finished: ${r.waitsFor.join(', ')}` : '');
  }

  protected start(event: Event): void {
    event.preventDefault();
    this.bloc.add({ type: 'startPressed' });
  }
}
