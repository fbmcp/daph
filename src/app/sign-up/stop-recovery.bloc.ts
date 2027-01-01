// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { AccountsRepository } from '../data/accounts.repository';
import { httpStatus } from '../data/problem';

export interface StopRecoveryState {
  step: 'asking' | 'stopping' | 'stopped' | 'unknown' | 'failed';
}

export type StopRecoveryEvent =
  { type: 'stopPressed' } | { type: 'ended'; step: 'stopped' | 'unknown' | 'failed' };

/** Stops a recovery that the user did not ask for. The link in the warning email leads here. */
@Injectable()
export class StopRecoveryBloc extends Bloc<StopRecoveryEvent, StopRecoveryState> {
  private readonly accounts = inject(AccountsRepository);
  private readonly secret = inject(ActivatedRoute).snapshot.fragment ?? '';

  constructor() {
    super({ step: 'asking' });
    // It does not stay in the address or the history.
    if (this.secret) void inject(Router).navigate([], { replaceUrl: true });
    else this.add({ type: 'ended', step: 'unknown' });
  }

  protected reduce(_state: StopRecoveryState, event: StopRecoveryEvent): StopRecoveryState {
    return { step: event.type === 'stopPressed' ? 'stopping' : event.step };
  }

  protected override handle(event: StopRecoveryEvent): void {
    if (event.type !== 'stopPressed') return;
    this.accounts.stopWith(this.secret).then(
      () => this.add({ type: 'ended', step: 'stopped' }),
      (e: unknown) =>
        this.add({ type: 'ended', step: httpStatus(e) === 404 ? 'unknown' : 'failed' }),
    );
  }
}
