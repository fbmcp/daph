// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { houseProblem, HousesRepository } from '../data/houses.repository';
import type { DeclineReason, PlatformAnswer, PlatformRequest } from '../data/models/platforms';
import { accountPageUrl } from './platforms-model';

export interface HousePlatformsState {
  houseId: string;
  /** A call is on its way: the buttons wait. */
  busy: boolean;
  message: { kind: 'ok' | 'error'; text: string } | null;
  /** The page where accounts are linked, while it is open. */
  page: string | null;
  /** The request being declined. */
  declining: { id: string; reason: DeclineReason; message: string } | null;
}

export type HousePlatformsEvent =
  | { type: 'opened'; houseId: string }
  /** Time to look again: most news comes from the platforms, not from here. */
  | { type: 'ticked' }
  | { type: 'connectPressed' }
  | { type: 'takeOffPressed' }
  | { type: 'accountsPressed' }
  | { type: 'accountsClosed' }
  | { type: 'acceptPressed'; request: PlatformRequest }
  | { type: 'declineOpened'; request: PlatformRequest }
  | { type: 'declineChanged'; reason?: DeclineReason; message?: string }
  | { type: 'declineCancelled' }
  | { type: 'declinePressed' }
  | { type: 'started' }
  | { type: 'pageReady'; url: string }
  | { type: 'finished'; ok: boolean; text: string | null };

/** A house on Airbnb and Booking.com: its status, the linked accounts, and the guests who wait for an answer. */
@Injectable()
export class HousePlatformsBloc extends Bloc<HousePlatformsEvent, HousePlatformsState> {
  private readonly repo = inject(HousesRepository);

  private readonly id = computed(() => this.state().houseId || undefined);
  readonly read = resource({
    params: () => this.id(),
    loader: ({ params }) => this.repo.platforms(params),
  });
  readonly status = computed(() => (this.read.hasValue() ? this.read.value() : null));

  constructor() {
    super({ houseId: '', busy: false, message: null, page: null, declining: null });
  }

  protected reduce(state: HousePlatformsState, event: HousePlatformsEvent): HousePlatformsState {
    switch (event.type) {
      case 'opened':
        return event.houseId === state.houseId
          ? state
          : { houseId: event.houseId, busy: false, message: null, page: null, declining: null };
      case 'started':
        return { ...state, busy: true, message: null };
      case 'pageReady':
        return { ...state, busy: false, page: event.url };
      case 'accountsClosed':
        return { ...state, page: null };
      case 'declineOpened':
        return {
          ...state,
          message: null,
          declining: {
            id: event.request.id,
            reason: event.request.clash ? 'dates-not-available' : 'not-comfortable',
            message: '',
          },
        };
      case 'declineChanged':
        return state.declining
          ? {
              ...state,
              declining: {
                ...state.declining,
                reason: event.reason ?? state.declining.reason,
                message: event.message ?? state.declining.message,
              },
            }
          : state;
      case 'declineCancelled':
        return { ...state, declining: null };
      case 'finished':
        return {
          ...state,
          busy: false,
          declining: event.ok ? null : state.declining,
          message: event.text ? { kind: event.ok ? 'ok' : 'error', text: event.text } : null,
        };
      default:
        return state;
    }
  }

  protected override handle(event: HousePlatformsEvent, state: HousePlatformsState): void {
    const id = state.houseId;
    switch (event.type) {
      case 'ticked':
        if (!this.read.isLoading()) this.read.reload();
        break;
      case 'connectPressed':
        void this.run(state, () => this.repo.putOnPlatforms(id), null);
        break;
      case 'takeOffPressed':
        void this.run(
          state,
          () => this.repo.takeOffPlatforms(id),
          'All nights are being closed on the platforms.',
        );
        break;
      case 'accountsPressed':
        void this.openAccounts(state);
        break;
      case 'accountsClosed':
        void this.run(state, () => this.repo.checkPlatforms(id), null);
        break;
      case 'acceptPressed':
        void this.answer(state, event.request.id, { accept: true }, 'Your yes is sent.');
        break;
      case 'declinePressed':
        if (state.declining) {
          const { id: request, reason, message } = state.declining;
          void this.answer(
            state,
            request,
            { accept: false, reason, message: message.trim() || undefined },
            'Your no is sent.',
          );
        }
        break;
      case 'finished':
        // After a failure too: the request may be answered already.
        this.read.reload();
        break;
    }
  }

  private answer(
    state: HousePlatformsState,
    request: string,
    body: PlatformAnswer,
    text: string,
  ): Promise<void> {
    return this.run(state, () => this.repo.answerRequest(state.houseId, request, body), text);
  }

  private async openAccounts(state: HousePlatformsState): Promise<void> {
    if (state.busy) return;
    this.add({ type: 'started' });
    try {
      const url = accountPageUrl(await this.repo.accountPage(state.houseId));
      // The user may have gone to another house meanwhile.
      if (this.state().houseId !== state.houseId) return;
      this.add(
        url
          ? { type: 'pageReady', url }
          : {
              type: 'finished',
              ok: false,
              text: 'The page to link an account is not safe to open.',
            },
      );
    } catch (e) {
      this.failed(state, e);
    }
  }

  private async run(
    state: HousePlatformsState,
    call: () => Promise<unknown>,
    text: string | null,
  ): Promise<void> {
    if (state.busy) return;
    this.add({ type: 'started' });
    try {
      await call();
      if (this.state().houseId === state.houseId) this.add({ type: 'finished', ok: true, text });
    } catch (e) {
      this.failed(state, e);
    }
  }

  private failed(state: HousePlatformsState, e: unknown): void {
    if (this.state().houseId === state.houseId)
      this.add({ type: 'finished', ok: false, text: houseProblem(e, 'It did not work') });
  }
}
