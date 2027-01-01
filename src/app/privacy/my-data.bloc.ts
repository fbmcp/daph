// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { saveFile } from '../core/save-file';
import { AccountsRepository } from '../data/accounts.repository';
import { httpStatus } from '../data/problem';
import { secretOfLink } from './secret-link';

type End = 'saved' | 'used' | 'later' | 'failed';

export interface MyDataState {
  step: 'asking' | 'making' | End;
}

export type MyDataEvent = { type: 'downloadPressed' } | { type: 'ended'; step: End };

/** Saves the copy of the user's data. The link in the email leads here, and works once. */
@Injectable()
export class MyDataBloc extends Bloc<MyDataEvent, MyDataState> {
  private readonly accounts = inject(AccountsRepository);
  private readonly secret = secretOfLink();

  constructor() {
    super({ step: 'asking' });
    if (!this.secret) this.add({ type: 'ended', step: 'used' });
  }

  override add(event: MyDataEvent): void {
    if (event.type === 'downloadPressed' && this.state().step === 'making') return;
    super.add(event);
  }

  protected reduce(_state: MyDataState, event: MyDataEvent): MyDataState {
    return { step: event.type === 'downloadPressed' ? 'making' : event.step };
  }

  protected override handle(event: MyDataEvent): void {
    if (event.type !== 'downloadPressed') return;
    this.accounts.myData(this.secret).then(
      (copy) => {
        saveFile(`my-data-${new Date().toISOString().slice(0, 10)}.zip`, copy);
        this.add({ type: 'ended', step: 'saved' });
      },
      (e: unknown) => {
        const status = httpStatus(e);
        this.add({
          type: 'ended',
          step: status === 410 ? 'used' : status === 429 ? 'later' : 'failed',
        });
      },
    );
  }
}
