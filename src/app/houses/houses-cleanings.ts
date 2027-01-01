// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { CleaningList } from '../assigned/cleaning-list';
import type { Cleaning } from '../data/models/team';
import { HousesCleaningsBloc } from './houses-cleanings.bloc';
import { day } from './words';

/** The cleanings after the stays at all houses, and whether they are done. There are some once a house has a cleaner. */
@Component({
  selector: 'app-houses-cleanings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HousesCleaningsBloc],
  imports: [CleaningList],
  template: `
    @if (bloc.cleanings.error()) {
      <div class="error-box">
        The cleanings could not be loaded.
        <button type="button" class="btn ghost small" (click)="bloc.add({ type: 'retryPressed' })">
          Try again
        </button>
      </div>
    } @else if (bloc.groups().length) {
      <section class="block" aria-label="Cleanings">
        <div class="block-head">
          <div>
            <h2>Cleanings</h2>
            <p class="sub faint">After each check-out at a house that has a cleaner.</p>
          </div>
        </div>
        @if (bloc.state().problem; as p) {
          <p class="bad" role="alert">{{ p }}</p>
        }
        <app-cleaning-list
          [groups]="bloc.groups()"
          [houses]="houses()"
          [today]="bloc.today"
          [more]="doneText"
          (cleaned)="bloc.add({ type: 'cleanedPressed', id: $event.id, done: $event.done })"
        />
      </section>
    }
  `,
  styles: `
    .bad {
      margin: 0;
      color: var(--danger);
    }
  `,
})
export class HousesCleanings {
  protected readonly bloc = inject(HousesCleaningsBloc);
  readonly houses = input.required<ReadonlyMap<string, { name: string }>>();

  protected readonly doneText = (c: Cleaning): string =>
    c.doneAt
      ? `done ${day(c.doneAt.slice(0, 10), this.bloc.today)}` + (c.doneBy ? ` by ${c.doneBy}` : '')
      : '';
}
