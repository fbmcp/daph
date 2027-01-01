// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { SignInsRepository } from '../data/sign-ins.repository';

export interface SignInsState {
  /** The one that is being ended. */
  ending: string | null;
  failed: boolean;
}

export type SignInsEvent =
  { type: 'endPressed'; id: string } | { type: 'ended' } | { type: 'endFailed' };

/** The browsers in which the user is signed in. */
@Injectable()
export class SignInsBloc extends Bloc<SignInsEvent, SignInsState> {
  private readonly signIns = inject(SignInsRepository);

  readonly list = resource({ loader: () => this.signIns.list() });

  constructor() {
    super({ ending: null, failed: false });
  }

  protected reduce(state: SignInsState, event: SignInsEvent): SignInsState {
    switch (event.type) {
      case 'endPressed':
        return { ending: event.id, failed: false };
      case 'ended':
        return { ending: null, failed: false };
      case 'endFailed':
        return { ending: null, failed: true };
    }
  }

  protected override handle(event: SignInsEvent): void {
    if (event.type !== 'endPressed') return;
    this.signIns
      .end(event.id)
      .then(() => this.add({ type: 'ended' }))
      // It may have ended by itself in the meantime.
      .catch((e: { status?: number }) =>
        this.add({ type: e.status === 404 ? 'ended' : 'endFailed' }),
      )
      .finally(() => this.list.reload());
  }
}
