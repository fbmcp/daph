// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { saveFile } from '../core/save-file';
import { houseProblem, HousesRepository, StayRef } from '../data/houses.repository';
import { MessagesRepository } from '../data/messages.repository';
import type { ConversationDetail } from '../data/models/messages';
import { ALL_ROWS, firstRows } from '../data/pages';
import { copyForPrograms, readableCopy, StayMessages } from './guest-copy';

/** The most messages of one conversation that the service gives. */
const MESSAGES = 1000;

export type CopyFor = 'person' | 'programs';

export interface GuestDataState {
  stay: StayRef | null;
  busy: 'copy' | 'delete' | null;
  /** The user has pressed Delete and is asked whether they mean it. */
  asking: boolean;
  deleted: boolean;
  problem: string | null;
}

export type GuestDataEvent =
  | { type: 'opened'; stay: StayRef }
  | { type: 'copyPressed'; as: CopyFor }
  | { type: 'copied' }
  | { type: 'deletePressed' }
  | { type: 'keepPressed' }
  | { type: 'deleteConfirmed' }
  | { type: 'deleted' }
  | { type: 'failed'; problem: string };

const START: GuestDataState = {
  stay: null,
  busy: null,
  asking: false,
  deleted: false,
  problem: null,
};

/** What an owner does when a guest asks for a copy of what is known about them, or wants it deleted. */
@Injectable()
export class GuestDataBloc extends Bloc<GuestDataEvent, GuestDataState> {
  private readonly houses = inject(HousesRepository);
  private readonly messages = inject(MessagesRepository);

  constructor() {
    super(START);
  }

  override add(event: GuestDataEvent): void {
    // One at a time.
    const starts = event.type === 'copyPressed' || event.type === 'deleteConfirmed';
    if (starts && this.state().busy) return;
    super.add(event);
  }

  protected reduce(state: GuestDataState, event: GuestDataEvent): GuestDataState {
    switch (event.type) {
      case 'opened':
        return state.stay?.id === event.stay.id ? state : { ...START, stay: event.stay };
      case 'copyPressed':
        return { ...state, busy: 'copy', problem: null };
      case 'copied':
        return { ...state, busy: null };
      case 'deletePressed':
        return { ...state, asking: true, problem: null };
      case 'keepPressed':
        return { ...state, asking: false };
      case 'deleteConfirmed':
        return { ...state, busy: 'delete', problem: null };
      case 'deleted':
        return { ...state, busy: null, asking: false, deleted: true };
      case 'failed':
        return { ...state, busy: null, asking: false, problem: event.problem };
    }
  }

  protected override handle(event: GuestDataEvent, { stay }: GuestDataState): void {
    if (!stay) return;
    if (event.type === 'copyPressed')
      void this.run(stay, { type: 'copied' }, 'The copy could not be made', () =>
        this.copy(stay, event.as),
      );
    if (event.type === 'deleteConfirmed')
      void this.run(stay, { type: 'deleted' }, 'Nothing was deleted', () =>
        this.houses.deleteGuest(stay),
      );
  }

  private async run(
    stay: StayRef,
    done: GuestDataEvent,
    failure: string,
    call: () => Promise<void>,
  ): Promise<void> {
    let event = done;
    try {
      await call();
    } catch (e) {
      event = { type: 'failed', problem: houseProblem(e, failure) };
    }
    // Another stay may be open by now.
    if (this.state().stay?.id === stay.id) this.add(event);
  }

  private async copy(stay: StayRef, as: CopyFor): Promise<void> {
    const copy = await this.houses.guestCopy(stay);
    const messages: StayMessages[] = [];
    if (this.messages.available)
      for (const s of copy.stays)
        if (s.platform)
          messages.push({ stayId: s.id, conversations: await this.conversations(s.id) });
    const today = new Date().toISOString().slice(0, 10);
    if (as === 'person')
      saveFile(
        `guest-${today}.txt`,
        new Blob([readableCopy(copy, messages, today)], { type: 'text/plain;charset=utf-8' }),
      );
    else
      saveFile(
        `guest-${today}.json`,
        new Blob([copyForPrograms(copy, messages)], { type: 'application/json' }),
      );
  }

  private async conversations(bookingId: string): Promise<ConversationDetail[]> {
    const { items } = await firstRows(ALL_ROWS, (page, size) =>
      this.messages.list({ bookingId }, page, size),
    );
    return Promise.all(items.map((c) => this.messages.read(c.id, MESSAGES)));
  }
}
