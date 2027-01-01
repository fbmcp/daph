// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { waitingInvitation } from '../core/invitation';
import { AccountsRepository } from '../data/accounts.repository';
import type { SecondStep, SignUpOffer } from '../data/models/accounts';
import { httpStatus, problemText } from '../data/problem';
import { solve } from './puzzle';

type Open = Extract<SignUpOffer, { open: true }>;

export interface SignUpState {
  step: 'loading' | 'unreachable' | 'closed' | 'form' | 'sending' | 'sent';
  offer: Open | null;
  email: string;
  factor: SecondStep;
  accepted: boolean;
  /** An invitation to help with somebody's houses waits for the new account. */
  invited: boolean;
  /** Why the form was not taken. */
  problem: string | null;
}

export type SignUpEvent =
  | { type: 'loadStarted' }
  | { type: 'loaded'; offer: SignUpOffer }
  | { type: 'loadFailed' }
  | { type: 'emailTyped'; email: string }
  | { type: 'factorPicked'; factor: SecondStep }
  | { type: 'termsToggled' }
  | { type: 'sendPressed' }
  | { type: 'sent' }
  | { type: 'refused'; problem: string; offer: SignUpOffer | null }
  | { type: 'againPressed' };

/** The form with which a visitor asks for an account. */
@Injectable()
export class SignUpBloc extends Bloc<SignUpEvent, SignUpState> {
  private readonly accounts = inject(AccountsRepository);

  constructor() {
    super({
      step: 'loading',
      offer: null,
      email: '',
      factor: 'passkey',
      accepted: false,
      invited: waitingInvitation() !== null,
      problem: null,
    });
    this.add({ type: 'loadStarted' });
  }

  protected reduce(state: SignUpState, event: SignUpEvent): SignUpState {
    switch (event.type) {
      case 'loadStarted':
      case 'againPressed':
        return { ...state, step: 'loading', problem: null };
      case 'loaded':
        return event.offer.open
          ? { ...state, step: 'form', offer: event.offer }
          : { ...state, step: 'closed', offer: null };
      case 'loadFailed':
        return { ...state, step: 'unreachable' };
      case 'emailTyped':
        return { ...state, email: event.email };
      case 'factorPicked':
        return { ...state, factor: event.factor };
      case 'termsToggled':
        return { ...state, accepted: !state.accepted };
      case 'sendPressed':
        return state.accepted && state.email.trim()
          ? { ...state, step: 'sending', problem: null }
          : { ...state, problem: 'Enter your email address and accept the terms.' };
      case 'sent':
        return { ...state, step: 'sent' };
      case 'refused': {
        if (event.offer && !event.offer.open) return { ...state, step: 'closed', offer: null };
        const same = !event.offer || event.offer.termsVersion === state.offer?.termsVersion;
        return {
          ...state,
          step: 'form',
          offer: event.offer ?? state.offer,
          // Nobody accepts terms they have not seen.
          accepted: state.accepted && same,
          problem: event.problem,
        };
      }
    }
  }

  protected override handle(event: SignUpEvent, state: SignUpState): void {
    if (event.type === 'loadStarted' || event.type === 'againPressed') void this.load();
    if (event.type === 'sendPressed' && state.step === 'sending') void this.send(state);
  }

  private async load(): Promise<void> {
    try {
      this.add({ type: 'loaded', offer: await this.accounts.offer() });
    } catch {
      this.add({ type: 'loadFailed' });
    }
  }

  private async send({ offer, email, factor, invited }: SignUpState): Promise<void> {
    if (!offer) return;
    try {
      await this.accounts.signUp({
        email: email.trim(),
        factor,
        termsVersion: offer.termsVersion,
        puzzle: offer.puzzle.text,
        answer: await solve(offer.puzzle),
        invited,
      });
      this.add({ type: 'sent' });
    } catch (e) {
      const status = httpStatus(e);
      const problem =
        status === 400
          ? problemText(e)
          : status === 429
            ? 'Too many tries. Wait a minute and send it again.'
            : 'It could not be sent. Please try again in a moment.';
      // Each puzzle is good for one try.
      const next = await this.accounts.offer().catch(() => null);
      this.add({ type: 'refused', problem, offer: next });
    }
  }
}
