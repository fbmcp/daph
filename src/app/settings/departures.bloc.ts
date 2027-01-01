// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { AccountsRepository } from '../data/accounts.repository';
import { problemMessage, problemText } from '../data/problem';

export interface DeparturesState {
  email: string;
  /** The admin has made sure who the person is. */
  checked: boolean;
  busy: boolean;
  message: { kind: 'ok' | 'error'; text: string } | null;
}

export type DeparturesEvent =
  | { type: 'emailTyped'; email: string }
  | { type: 'checkedToggled' }
  | { type: 'startPressed' }
  | { type: 'started' }
  | { type: 'stopPressed'; id: string }
  | { type: 'stopped' }
  | { type: 'failed'; text: string };

/** Accounts that are being deleted, and deleting one for a user who cannot do it alone. */
@Injectable()
export class DeparturesBloc extends Bloc<DeparturesEvent, DeparturesState> {
  private readonly accounts = inject(AccountsRepository);

  readonly list = resource({ loader: () => this.accounts.departures() });

  constructor() {
    super({ email: '', checked: false, busy: false, message: null });
  }

  protected reduce(state: DeparturesState, event: DeparturesEvent): DeparturesState {
    switch (event.type) {
      case 'emailTyped':
        // Another person has to be checked anew.
        return { ...state, email: event.email, checked: false, message: null };
      case 'checkedToggled':
        return { ...state, checked: !state.checked };
      case 'startPressed':
      case 'stopPressed':
        return { ...state, busy: true, message: null };
      case 'started':
        return {
          email: '',
          checked: false,
          busy: false,
          message: {
            kind: 'ok',
            text: 'Started. They were told by email and can stop it for 72 hours.',
          },
        };
      case 'stopped':
        return { ...state, busy: false, message: { kind: 'ok', text: 'Stopped.' } };
      case 'failed':
        return { ...state, busy: false, message: { kind: 'error', text: event.text } };
    }
  }

  protected override handle(event: DeparturesEvent, state: DeparturesState): void {
    if (event.type === 'startPressed')
      this.accounts.startDeparture(state.email.trim()).then(
        () => this.ended({ type: 'started' }),
        (e: unknown) => {
          const why = { 404: problemText(e), 409: problemText(e) };
          this.ended({ type: 'failed', text: problemMessage(e, 'It was not started', why) });
        },
      );
    if (event.type === 'stopPressed')
      this.accounts.stopDeparture(event.id).then(
        () => this.ended({ type: 'stopped' }),
        (e: unknown) =>
          this.ended({
            type: 'failed',
            text: problemMessage(e, 'It was not stopped', {
              404: 'It had begun already, or was stopped before.',
            }),
          }),
      );
  }

  private ended(event: DeparturesEvent): void {
    this.add(event);
    this.list.reload();
  }
}
