// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { AccountsRepository } from '../data/accounts.repository';
import { KeepingRepository } from '../data/keeping.repository';
import { problemMessage, problemText } from '../data/problem';
import { OwnAccountStore } from './own-account';

type Call = 'link' | 'terms' | 'delete' | 'keep';

export interface PrivacyState {
  busy: Call | null;
  /** The link to the copy is on its way. */
  linkSent: boolean;
  /** The user has pressed Delete and reads what it does. */
  asking: boolean;
  /** They have read it. */
  understood: boolean;
  problem: { of: Call; text: string } | null;
}

export type PrivacyEvent =
  | { type: 'linkPressed' }
  | { type: 'termsAccepted'; version: string }
  | { type: 'deletePressed' }
  | { type: 'understoodToggled' }
  | { type: 'deleteCancelled' }
  | { type: 'deleteConfirmed' }
  | { type: 'keepPressed' }
  | { type: 'done'; call: Call }
  | { type: 'failed'; call: Call; text: string };

const FAILURES: Record<Call, string> = {
  link: 'The email was not sent',
  terms: 'It was not saved',
  delete: 'Your account was not deleted',
  keep: 'The deletion was not stopped',
};

/** What the user decides about their own data: a copy, the terms, and the deletion of the account. */
@Injectable()
export class PrivacyBloc extends Bloc<PrivacyEvent, PrivacyState> {
  private readonly accounts = inject(AccountsRepository);
  private readonly keeping = inject(KeepingRepository);
  private readonly own = inject(OwnAccountStore);

  readonly available = this.own.available;
  readonly account = this.own.account;
  readonly newTerms = this.own.newTerms;
  readonly periods = resource({ loader: () => this.keeping.periods() });

  constructor() {
    super({ busy: null, linkSent: false, asking: false, understood: false, problem: null });
  }

  override add(event: PrivacyEvent): void {
    // One at a time.
    if (callOf(event) && this.state().busy) return;
    super.add(event);
  }

  protected reduce(state: PrivacyState, event: PrivacyEvent): PrivacyState {
    const call = callOf(event);
    if (call) return { ...state, busy: call, problem: null };
    switch (event.type) {
      case 'deletePressed':
        return { ...state, asking: true, understood: false, problem: null };
      case 'understoodToggled':
        return { ...state, understood: !state.understood };
      case 'deleteCancelled':
        return { ...state, asking: false };
      case 'done':
        return {
          ...state,
          busy: null,
          linkSent: state.linkSent || event.call === 'link',
          asking: event.call === 'delete' ? false : state.asking,
        };
      case 'failed':
        return { ...state, busy: null, problem: { of: event.call, text: event.text } };
      default:
        return state;
    }
  }

  protected override handle(event: PrivacyEvent): void {
    switch (event.type) {
      case 'linkPressed':
        void this.run('link', () => this.accounts.sendDataLink());
        break;
      case 'termsAccepted':
        void this.run('terms', () => this.accounts.acceptTerms(event.version));
        break;
      case 'deleteConfirmed':
        void this.run('delete', () => this.accounts.deleteOwn());
        break;
      case 'keepPressed':
        void this.run('keep', () => this.accounts.keepOwn());
        break;
    }
  }

  private async run(call: Call, send: () => Promise<void>): Promise<void> {
    try {
      await send();
      this.add({ type: 'done', call });
    } catch (e) {
      const why = {
        404: 'There is nothing to stop any more.',
        409: problemText(e),
        429: problemText(e),
      };
      this.add({ type: 'failed', call, text: problemMessage(e, FAILURES[call], why) });
    }
    // The account says what is true now, whether or not the call went well.
    if (call !== 'link') this.account.reload();
  }
}

const CALLS: Partial<Record<PrivacyEvent['type'], Call>> = {
  linkPressed: 'link',
  termsAccepted: 'terms',
  deleteConfirmed: 'delete',
  keepPressed: 'keep',
};
const callOf = (event: PrivacyEvent): Call | undefined => CALLS[event.type];
