// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { leavesAt } from '../core/browser-data';
import { AccountsRepository } from '../data/accounts.repository';
import { httpStatus } from '../data/problem';
import { secretOfLink } from './secret-link';

export interface KeepAccountState {
  step: 'asking' | 'stopping' | 'kept' | 'unknown' | 'failed';
}

export type KeepAccountEvent =
  { type: 'keepPressed' } | { type: 'ended'; step: 'kept' | 'unknown' | 'failed' };

/** Stops the deletion of an account. The link in the warning email leads here. */
@Injectable()
export class KeepAccountBloc extends Bloc<KeepAccountEvent, KeepAccountState> {
  private readonly accounts = inject(AccountsRepository);
  private readonly secret = secretOfLink();

  constructor() {
    super({ step: 'asking' });
    if (!this.secret) this.add({ type: 'ended', step: 'unknown' });
  }

  protected reduce(_state: KeepAccountState, event: KeepAccountEvent): KeepAccountState {
    return { step: event.type === 'keepPressed' ? 'stopping' : event.step };
  }

  protected override handle(event: KeepAccountEvent): void {
    if (event.type !== 'keepPressed') return;
    this.accounts.keepWith(this.secret).then(
      () => {
        leavesAt(null);
        this.add({ type: 'ended', step: 'kept' });
      },
      (e: unknown) =>
        this.add({ type: 'ended', step: httpStatus(e) === 404 ? 'unknown' : 'failed' }),
    );
  }
}
