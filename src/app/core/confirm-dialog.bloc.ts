// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DestroyRef, inject, Injectable } from '@angular/core';
import { Bloc } from './bloc/bloc';
import { Confirmation, CONFIRMED } from './confirmation';
import { Session } from './session';

export interface ConfirmDialogState {
  step: 'asking' | 'open' | 'blocked' | 'failed';
}

export type ConfirmDialogEvent =
  | { type: 'opened' }
  | { type: 'goPressed' }
  | { type: 'windowBlocked' }
  | { type: 'startFailed' }
  | { type: 'confirmed' }
  | { type: 'closed' };

/** Lets the user sign in again in a small window, while the page behind stays as it is. */
@Injectable()
export class ConfirmDialogBloc extends Bloc<ConfirmDialogEvent, ConfirmDialogState> {
  private readonly confirmation = inject(Confirmation);
  private readonly session = inject(Session);
  readonly asking = this.confirmation.asking;

  constructor() {
    super({ step: 'asking' });
    const channel = new BroadcastChannel(CONFIRMED);
    channel.onmessage = () => this.add({ type: 'confirmed' });
    inject(DestroyRef).onDestroy(() => channel.close());
  }

  protected reduce(state: ConfirmDialogState, event: ConfirmDialogEvent): ConfirmDialogState {
    switch (event.type) {
      case 'opened':
        return { step: 'asking' };
      case 'goPressed':
        return { step: 'open' };
      case 'windowBlocked':
        return { step: 'blocked' };
      case 'startFailed':
        return { step: 'failed' };
      default:
        return state;
    }
  }

  protected override handle(event: ConfirmDialogEvent): void {
    if (event.type === 'goPressed') void this.go();
    if (event.type === 'confirmed') this.confirmation.answer(true);
    if (event.type === 'closed') this.confirmation.answer(false);
  }

  private async go(): Promise<void> {
    // Browsers allow a window only at the click itself, so it opens before its address is known.
    const small = window.open('', 'daph-confirm', 'popup,width=520,height=760');
    if (!small) return this.add({ type: 'windowBlocked' });
    try {
      small.opener = null;
      small.location.href = await this.session.signInAgain();
    } catch {
      small.close();
      this.add({ type: 'startFailed' });
    }
  }
}
