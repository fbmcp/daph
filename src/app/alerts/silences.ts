// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { SilencesBloc } from './silences.bloc';

/** The silences under a workspace's alerts: what is kept quiet, until when, and a form for a new one. */
@Component({
  selector: 'app-silences',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SilencesBloc],
  imports: [DatePipe],
  template: `
    <section class="panel card">
      <h3>Silences</h3>
      @if (bloc.state().error; as err) {
        <div class="error-box">{{ err }}</div>
      }
      @if (bloc.failed()) {
        <div class="error-box">The silences could not be loaded.</div>
      } @else if (!bloc.silences().length) {
        <p class="muted">Nothing is silenced.</p>
      } @else {
        <ul>
          @for (s of bloc.silences(); track s.id) {
            <li>
              <div>
                <strong>{{ s.comment }}</strong>
                <div class="muted sub mono">
                  {{ s.startsAt | date: 'short' : 'UTC' }} →
                  {{ s.endsAt | date: 'short' : 'UTC' }} · {{ s.workspace || 'All workspaces' }}
                </div>
              </div>
              @if (bloc.canAct()) {
                <button
                  type="button"
                  class="btn ghost small"
                  [disabled]="bloc.state().saving"
                  (click)="bloc.add({ type: 'ended', id: s.id })"
                >
                  End now
                </button>
              }
            </li>
          }
        </ul>
      }
      @if (bloc.canAct()) {
        <form
          (submit)="
            $event.preventDefault();
            create(reason.value, everywhere.checked, hours.value);
            reason.value = ''
          "
        >
          <input
            #reason
            class="input"
            type="text"
            aria-label="Reason"
            placeholder="Reason (e.g. Planned DB upgrade)"
            required
          />
          <input
            #hours
            class="input"
            type="number"
            min="1"
            max="168"
            value="2"
            aria-label="Duration in hours"
          />
          <label><input #everywhere type="checkbox" /> In every workspace</label>
          <button type="submit" class="btn small" [disabled]="bloc.state().saving">
            Create silence
          </button>
        </form>
      }
    </section>
  `,
  styles: `
    .card {
      padding: var(--sp-4);
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
    }
    h3,
    p {
      margin: 0;
    }
    ul {
      list-style: none;
      padding: 0;
      margin: 0;
    }
    li {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-2) 0;
      border-bottom: 1px solid var(--line);
    }
    form,
    label {
      display: flex;
      gap: var(--sp-2);
      flex-wrap: wrap;
      align-items: center;
    }
    .sub {
      font-size: var(--fs-xs);
    }
  `,
})
export class Silences {
  readonly workspace = input.required<string>();
  protected readonly bloc = inject(SilencesBloc);

  protected create(reason: string, everywhere: boolean, hoursText: string): void {
    if (!reason.trim()) return;
    const hours = Math.min(168, Math.max(1, Number(hoursText) || 2));
    const now = Date.now();
    this.bloc.add({
      type: 'created',
      input: {
        comment: reason.trim(),
        workspace: everywhere ? null : this.workspace(),
        startsAt: new Date(now).toISOString(),
        endsAt: new Date(now + hours * 3_600_000).toISOString(),
      },
    });
  }
}
