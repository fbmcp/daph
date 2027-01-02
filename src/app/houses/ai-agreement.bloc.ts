// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { GuestAiRepository } from '../data/guest-ai.repository';
import type { GuestAiAgreement, GuestText } from '../data/models/guest-ai';
import { problemFields, problemMessage } from '../data/problem';

export interface AiAgreementState {
  kind: GuestText;
  /** Null until it was read. */
  now: GuestAiAgreement | null;
  /** It could not be read. */
  away: boolean;
  busy: boolean;
  error: string | null;
}

export type AiAgreementEvent =
  | { type: 'opened'; kind: GuestText }
  | { type: 'read'; now: GuestAiAgreement }
  | { type: 'notRead' }
  /** The user decides for the servers that they see. */
  | { type: 'decided'; agreed: boolean }
  | { type: 'notSaved'; error: string };

/** Whether an owner lets the AI read what their guests write: their reviews, or their messages. */
@Injectable()
export class AiAgreementBloc extends Bloc<AiAgreementEvent, AiAgreementState> {
  private readonly repo = inject(GuestAiRepository);

  constructor() {
    super({ kind: 'reviews', now: null, away: false, busy: false, error: null });
  }

  protected reduce(state: AiAgreementState, event: AiAgreementEvent): AiAgreementState {
    switch (event.type) {
      case 'opened':
        return { ...state, kind: event.kind, away: false };
      case 'read':
        return { ...state, now: event.now, away: false, busy: false };
      case 'notRead':
        return { ...state, away: true };
      case 'decided':
        return { ...state, busy: true, error: null };
      case 'notSaved':
        return { ...state, busy: false, error: event.error };
    }
  }

  protected override handle(event: AiAgreementEvent): void {
    if (event.type === 'opened') void this.read();
    else if (event.type === 'decided') void this.save(event.agreed);
  }

  private async read(): Promise<void> {
    try {
      this.add({ type: 'read', now: await this.repo.agreement(this.state().kind) });
    } catch {
      this.add({ type: 'notRead' });
    }
  }

  private async save(agreed: boolean): Promise<void> {
    const { kind, now } = this.state();
    try {
      this.add({ type: 'read', now: await this.repo.agree(kind, agreed, now?.hosts ?? []) });
    } catch (e) {
      const error = problemMessage(e, 'Your choice was not saved. Please try again.', {
        400: Object.values(problemFields(e)).join(' '),
      });
      this.add({ type: 'notSaved', error });
      // The service may send the texts elsewhere by now: show where, before the user decides again.
      void this.read();
    }
  }
}
