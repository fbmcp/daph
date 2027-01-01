// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { AccountsRepository } from '../data/accounts.repository';
import { problemMessage, problemText } from '../data/problem';

export interface RecoveriesState {
  email: string;
  /** The admin has made sure who the person is. */
  checked: boolean;
  busy: boolean;
  message: { kind: 'ok' | 'error'; text: string } | null;
}

export type RecoveriesEvent =
  | { type: 'emailTyped'; email: string }
  | { type: 'checkedToggled' }
  | { type: 'startPressed' }
  | { type: 'started'; waits: boolean }
  | { type: 'stopPressed'; id: string }
  | { type: 'stopped' }
  | { type: 'failed'; text: string };

/** Users who have lost their second step and their recovery codes. */
@Injectable()
export class RecoveriesBloc extends Bloc<RecoveriesEvent, RecoveriesState> {
  private readonly accounts = inject(AccountsRepository);

  readonly list = resource({ loader: () => this.accounts.recoveries() });

  constructor() {
    super({ email: '', checked: false, busy: false, message: null });
  }

  protected reduce(state: RecoveriesState, event: RecoveriesEvent): RecoveriesState {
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
            text: event.waits
              ? 'Started. They were warned by email and get a link to set up a new second step in 72 hours.'
              : 'They had waited already, so a new link is on its way.',
          },
        };
      case 'stopped':
        return { ...state, busy: false, message: { kind: 'ok', text: 'Stopped.' } };
      case 'failed':
        return { ...state, busy: false, message: { kind: 'error', text: event.text } };
    }
  }

  protected override handle(event: RecoveriesEvent, state: RecoveriesState): void {
    if (event.type === 'startPressed')
      this.accounts.startRecovery(state.email.trim()).then(
        (waits) => this.ended({ type: 'started', waits }),
        (e: unknown) => {
          const why = { 404: problemText(e), 409: problemText(e) };
          this.ended({ type: 'failed', text: problemMessage(e, 'It was not started', why) });
        },
      );
    if (event.type === 'stopPressed')
      this.accounts.stopRecovery(event.id).then(
        () => this.ended({ type: 'stopped' }),
        (e: unknown) =>
          this.ended({
            type: 'failed',
            text: problemMessage(e, 'It was not stopped', { 404: 'It had ended already.' }),
          }),
      );
  }

  private ended(event: RecoveriesEvent): void {
    this.add(event);
    this.list.reload();
  }
}
