// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import type { SupportHouse } from '../data/models/support';
import { httpStatus, problemMessage } from '../data/problem';
import { SupportRepository } from '../data/support.repository';

export interface SupportDeskState {
  code: string;
  busy: boolean;
  problem: string | null;
  house: SupportHouse | null;
}

export type SupportDeskEvent =
  | { type: 'codeTyped'; code: string }
  | { type: 'codePressed' }
  | { type: 'opened' }
  | { type: 'housePressed'; visitId: string; houseId: string }
  | { type: 'houseRead'; house: SupportHouse }
  | { type: 'houseClosed' }
  | { type: 'failed'; text: string };

const NO_CODE =
  'This code opens nothing. It is wrong, somebody else used it, or its time is over. Ask the owner for a new one.';

/** For support: uses the code an owner told, and looks at the houses it is for. Each look is noted for the owner. */
@Injectable()
export class SupportDeskBloc extends Bloc<SupportDeskEvent, SupportDeskState> {
  private readonly repo = inject(SupportRepository);

  readonly visits = resource({ loader: () => this.repo.open() });

  constructor() {
    super({ code: '', busy: false, problem: null, house: null });
  }

  protected reduce(state: SupportDeskState, event: SupportDeskEvent): SupportDeskState {
    switch (event.type) {
      case 'codeTyped':
        return { ...state, code: event.code, problem: null };
      case 'codePressed':
        return { ...state, busy: true, problem: null };
      case 'housePressed':
        return { ...state, busy: true, problem: null, house: null };
      case 'opened':
        return { ...state, code: '', busy: false };
      case 'houseRead':
        return { ...state, busy: false, house: event.house };
      case 'houseClosed':
        return { ...state, house: null };
      case 'failed':
        return { ...state, busy: false, house: null, problem: event.text };
    }
  }

  override add(event: SupportDeskEvent): void {
    // One at a time, so pressing twice is one look.
    if ((event.type === 'codePressed' || event.type === 'housePressed') && this.state().busy)
      return;
    super.add(event);
  }

  protected override handle(event: SupportDeskEvent, state: SupportDeskState): void {
    switch (event.type) {
      case 'codePressed':
        void this.repo.useCode(state.code.trim()).then(
          () => this.add({ type: 'opened' }),
          (e: unknown) => this.add({ type: 'failed', text: deskProblem(e, NO_CODE) }),
        );
        break;
      case 'housePressed':
        void this.repo.house(event.visitId, event.houseId).then(
          (house) => this.add({ type: 'houseRead', house }),
          (e: unknown) =>
            this.add({
              type: 'failed',
              text: deskProblem(e, 'You may not look at this house any more.'),
            }),
        );
        break;
      case 'opened':
      case 'failed':
        this.visits.reload();
        break;
    }
  }
}

function deskProblem(e: unknown, gone: string): string {
  if (httpStatus(e) === 403) return 'This needs you to sign in again first.';
  return problemMessage(e, 'It did not work', { 404: gone });
}
