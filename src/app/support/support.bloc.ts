// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { houseProblem, HousesRepository } from '../data/houses.repository';
import { httpStatus } from '../data/problem';
import { SupportRepository } from '../data/support.repository';

export const HOURS = [
  { hours: 1, name: '1 hour' },
  { hours: 24, name: '1 day' },
  { hours: 72, name: '3 days' },
] as const;

export interface SupportState {
  houses: ReadonlySet<string>;
  hours: number;
  busy: boolean;
  /** The code to tell support: shown once, and gone with this page. */
  code: { text: string; endsAt: string } | null;
  message: { ok: boolean; text: string } | null;
}

export type SupportEvent =
  | { type: 'houseToggled'; houseId: string }
  | { type: 'hoursPicked'; hours: number }
  | { type: 'allowPressed' }
  | { type: 'allowed'; code: string; endsAt: string }
  | { type: 'endPressed'; id: string }
  | { type: 'ended' }
  | { type: 'failed'; text: string }
  | { type: 'codeClosed' }
  | { type: 'retryPressed' };

/** Lets support look at the user's houses for a short time, and shows each time they did. */
@Injectable()
export class SupportBloc extends Bloc<SupportEvent, SupportState> {
  private readonly repo = inject(SupportRepository);
  private readonly houseRepo = inject(HousesRepository);

  readonly visits = resource({ loader: () => this.repo.visits() });
  readonly houses = resource({ loader: () => this.houseRepo.houses() });
  readonly names = computed(
    () => new Map((this.houses.hasValue() ? this.houses.value() : []).map((h) => [h.id, h.name])),
  );

  constructor() {
    super({ houses: new Set(), hours: 24, busy: false, code: null, message: null });
  }

  protected reduce(state: SupportState, event: SupportEvent): SupportState {
    switch (event.type) {
      case 'houseToggled': {
        const houses = new Set(state.houses);
        if (!houses.delete(event.houseId)) houses.add(event.houseId);
        return { ...state, houses, message: null };
      }
      case 'hoursPicked':
        return { ...state, hours: event.hours };
      case 'allowPressed':
        return state.houses.size
          ? { ...state, busy: true, code: null, message: null }
          : { ...state, message: { ok: false, text: 'Pick at least one house.' } };
      case 'endPressed':
        return { ...state, busy: true, message: null };
      case 'allowed':
        return {
          ...state,
          houses: new Set(),
          busy: false,
          code: { text: event.code, endsAt: event.endsAt },
        };
      case 'ended':
        return {
          ...state,
          busy: false,
          code: null,
          message: { ok: true, text: 'Ended. Support sees nothing of these houses any more.' },
        };
      case 'failed':
        return { ...state, busy: false, message: { ok: false, text: event.text } };
      case 'codeClosed':
        return { ...state, code: null };
      default:
        return state;
    }
  }

  override add(event: SupportEvent): void {
    // One at a time, so pressing twice makes one code.
    if ((event.type === 'allowPressed' || event.type === 'endPressed') && this.state().busy) return;
    super.add(event);
  }

  protected override handle(event: SupportEvent, state: SupportState): void {
    switch (event.type) {
      case 'allowPressed':
        if (state.houses.size)
          void this.repo.allow([...state.houses], state.hours).then(
            (a) => this.add({ type: 'allowed', code: a.code, endsAt: a.visit.endsAt }),
            (e: unknown) => this.add({ type: 'failed', text: supportProblem(e) }),
          );
        break;
      case 'endPressed':
        void this.repo.end(event.id).then(
          () => this.add({ type: 'ended' }),
          (e: unknown) => this.add({ type: 'failed', text: supportProblem(e) }),
        );
        break;
      case 'allowed':
      case 'ended':
      case 'failed':
        this.visits.reload();
        break;
      case 'retryPressed':
        this.houses.reload();
        this.visits.reload();
        break;
    }
  }
}

function supportProblem(e: unknown): string {
  // The question whether it is still them was closed.
  if (httpStatus(e) === 403) return 'Nothing was changed: this needs you to sign in again first.';
  return houseProblem(e, 'It did not work');
}
