// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { AHEAD_DAYS, BACK_DAYS, cleaningGroups, localToday } from '../assigned/assigned-model';
import { Bloc } from '../core/bloc/bloc';
import { houseProblem } from '../data/houses.repository';
import { TeamRepository } from '../data/team.repository';
import { addDays } from './words';

export interface HousesCleaningsState {
  problem: string | null;
}

export type HousesCleaningsEvent =
  | { type: 'cleanedPressed'; id: string; done: boolean }
  | { type: 'retryPressed' }
  | { type: 'saved' }
  | { type: 'failed'; problem: string };

/** The cleanings at the user's own houses. */
@Injectable()
export class HousesCleaningsBloc extends Bloc<HousesCleaningsEvent, HousesCleaningsState> {
  private readonly team = inject(TeamRepository);
  readonly today = localToday();

  readonly cleanings = resource({
    loader: () =>
      this.team.cleanings(addDays(this.today, -BACK_DAYS), addDays(this.today, AHEAD_DAYS)),
  });
  readonly groups = computed(() =>
    this.cleanings.hasValue() ? cleaningGroups(this.cleanings.value(), this.today) : [],
  );

  constructor() {
    super({ problem: null });
  }

  protected reduce(
    _state: HousesCleaningsState,
    event: HousesCleaningsEvent,
  ): HousesCleaningsState {
    return { problem: event.type === 'failed' ? event.problem : null };
  }

  protected override handle(event: HousesCleaningsEvent): void {
    if (event.type === 'retryPressed' || event.type === 'saved') this.cleanings.reload();
    if (event.type === 'cleanedPressed')
      this.team.cleaned(event.id, event.done).then(
        () => this.add({ type: 'saved' }),
        (e: unknown) =>
          this.add({ type: 'failed', problem: houseProblem(e, 'It could not be saved') }),
      );
  }
}
