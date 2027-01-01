// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import type { SupportVisit } from '../data/models/support';
import { HOURS, SupportBloc } from './support.bloc';
import { moment } from './words';

/** Settings > Help from support: the owner lets support look, and sees what they looked at. */
@Component({
  selector: 'app-support-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SupportBloc],
  template: `
    <div class="intro">
      <h2>Help from support</h2>
      <p class="muted">
        Support cannot see your houses. When something does not work, you can let one person of
        support look for a short time. They can change nothing, and you see here each time they
        looked.
      </p>
    </div>

    @if (state().message; as m) {
      <p [class.ok]="m.ok" [class.error-box]="!m.ok" role="status">{{ m.text }}</p>
    }

    @if (state().code; as c) {
      <section class="panel code" role="status" aria-label="Code for support">
        <p>Tell this code to support. It is shown only now, and works for one person.</p>
        <p class="secret">{{ c.text }}</p>
        <p class="muted">It ends by itself on {{ time(c.endsAt) }}.</p>
        <button type="button" class="btn small" (click)="bloc.add({ type: 'codeClosed' })">
          Done
        </button>
      </section>
    }

    @if (bloc.houses.error() || bloc.visits.error()) {
      <div class="error-box">
        This page could not be loaded.
        <button type="button" class="btn small" (click)="bloc.add({ type: 'retryPressed' })">
          Try again
        </button>
      </div>
    } @else if (bloc.houses.hasValue() && bloc.visits.hasValue()) {
      <section class="panel">
        @if (houses().length) {
          <form (submit)="$event.preventDefault(); bloc.add({ type: 'allowPressed' })">
            <fieldset>
              <legend>Houses they may look at</legend>
              <div class="houses">
                @for (h of houses(); track h.id) {
                  <label class="check">
                    <input
                      type="checkbox"
                      name="house"
                      [checked]="state().houses.has(h.id)"
                      [disabled]="h.ownership !== (picked() ? picked()!.ownership : h.ownership)"
                      (change)="bloc.add({ type: 'houseToggled', houseId: h.id })"
                    />
                    <span>{{ h.name }}</span>
                  </label>
                }
              </div>
              @if (mixed()) {
                <p class="faint">
                  Houses with different owners need a code each, so the others cannot be picked.
                </p>
              }
            </fieldset>
            <fieldset>
              <legend>For how long</legend>
              <div class="hours">
                @for (o of hours; track o.hours) {
                  <label class="check">
                    <input
                      type="radio"
                      name="hours"
                      [value]="o.hours"
                      [checked]="state().hours === o.hours"
                      (change)="bloc.add({ type: 'hoursPicked', hours: o.hours })"
                    />
                    <span>{{ o.name }}</span>
                  </label>
                }
              </div>
            </fieldset>
            <div class="sees">
              <p>
                <strong>They see:</strong> the name, town, type and prices of the house, the dates
                and amounts of stays, its connection to booking platforms, totals of money by month,
                and which tasks, cleanings and reviews there are.
              </p>
              <p>
                <strong>They never see:</strong> names, phones or emails of guests, door codes, the
                street, notes, messages, or what a review says.
              </p>
            </div>
            <button type="submit" class="btn primary" [disabled]="state().busy">
              {{ state().busy ? 'One moment…' : 'Make a code for support' }}
            </button>
          </form>
        } @else {
          <p class="muted">You have no house yet, so there is nothing for support to look at.</p>
        }
      </section>

      @if (bloc.visits.value().length) {
        <section class="panel" aria-label="When support could look">
          <h3>When support could look</h3>
          <table class="table">
            <thead>
              <tr>
                <th>Houses</th>
                <th>Allowed</th>
                <th>What they looked at</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (v of bloc.visits.value(); track v.id) {
                <tr>
                  <td>{{ namesOf(v.houseIds) }}</td>
                  <td>
                    {{ time(v.createdAt) }}
                    <span class="faint line">{{ stateOf(v) }}</span>
                  </td>
                  <td>
                    @for (l of v.looks; track $index) {
                      <span class="line">
                        {{ l.houseId ? nameOf(l.houseId) : 'Used the code' }}
                        <span class="faint">{{ time(l.at) }}</span>
                      </span>
                    } @empty {
                      <span class="faint">Nothing</span>
                    }
                  </td>
                  <td class="acts">
                    @if (open(v)) {
                      <button
                        type="button"
                        class="btn small"
                        [attr.aria-label]="'End it for ' + namesOf(v.houseIds)"
                        [disabled]="state().busy"
                        (click)="bloc.add({ type: 'endPressed', id: v.id })"
                      >
                        End now
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </section>
      }
    } @else {
      <div class="skeleton" style="height: 160px"></div>
    }
  `,
  styles: `
    :host,
    form {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    form {
      align-items: flex-start;
      padding: 16px;
    }
    .intro p {
      margin: 4px 0 0;
      max-width: 70ch;
    }
    p {
      margin: 0;
    }
    section > p {
      padding: 16px;
    }
    h3 {
      margin: 0;
      padding: 12px 12px 4px;
      font-size: var(--fs-md);
    }
    .ok {
      color: var(--ok);
    }
    .code {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
      padding: 16px;
    }
    .code p {
      padding: 0;
    }
    .secret {
      font-family: var(--ub-mono);
      font-size: 1.5rem;
      letter-spacing: 0.06em;
      user-select: all;
    }
    fieldset {
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 0;
      border: 0;
      width: 100%;
    }
    legend {
      margin-bottom: 8px;
      padding: 0;
      font-weight: var(--fw-medium);
    }
    .check {
      display: flex;
      align-items: flex-start;
      gap: 8px;
    }
    .houses {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(200px, 100%), 1fr));
      gap: 8px;
      max-height: 260px;
      overflow-y: auto;
    }
    .hours {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 20px;
    }
    .sees {
      display: grid;
      gap: 6px;
      max-width: 70ch;
      font-size: var(--fs-sm);
    }
    .line {
      display: block;
    }
    .acts {
      text-align: right;
      white-space: nowrap;
    }
  `,
})
export class SupportPage {
  protected readonly bloc = inject(SupportBloc);
  protected readonly state = this.bloc.state;
  protected readonly time = moment;
  protected readonly hours = HOURS;

  protected readonly houses = computed(() =>
    this.bloc.houses.hasValue() ? this.bloc.houses.value() : [],
  );
  /** The first house that is picked: all others need the same owners. */
  protected readonly picked = computed(() =>
    this.houses().find((h) => this.state().houses.has(h.id)),
  );
  protected readonly mixed = computed(() => {
    const first = this.picked();
    return !!first && this.houses().some((h) => h.ownership !== first.ownership);
  });

  protected nameOf(id: string): string {
    return this.bloc.names().get(id) ?? 'A deleted house';
  }

  protected namesOf(ids: readonly string[]): string {
    return ids.map((id) => this.nameOf(id)).join(', ');
  }

  protected open(v: SupportVisit): boolean {
    return !v.endedAt && Date.parse(v.endsAt) > Date.now();
  }

  protected stateOf(v: SupportVisit): string {
    if (v.endedAt) return `Ended on ${moment(v.endedAt)}`;
    if (!this.open(v)) return 'Over';
    return `Until ${moment(v.endsAt)}${v.codeUsed ? '' : '. Nobody has used the code yet'}`;
  }
}
