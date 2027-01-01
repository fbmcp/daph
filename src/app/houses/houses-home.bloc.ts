// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { guestMessages, PORTAL_CONFIG } from '../core/config';
import { houseProblem, HousesRepository } from '../data/houses.repository';
import { MessagesRepository } from '../data/messages.repository';
import { ALL_ROWS } from '../data/pages';
import { homeRents, HouseNow, houseNow, Need } from './home';
import { addDays } from './words';
import { reviewTask, SAFETY } from './reviews-model';

/** How far ahead a card looks for who comes next. */
const AHEAD_DAYS = 60;

export interface HousesHomeState {
  /** All that needs the user is listed, not only the first few. */
  allNeeds: boolean;
  /** The need that a task is being made for. */
  making: string | null;
  message: { ok: boolean; text: string } | null;
}

export type HousesHomeEvent =
  | { type: 'allNeedsPressed' }
  | { type: 'refreshPressed' }
  | { type: 'taskPressed'; need: Need }
  | { type: 'taskDone'; ok: boolean; text: string };

/** Home of a portal for the user's own houses. It reads fbmcp-crud, and fbmcp-messages where there is one. */
@Injectable()
export class HousesHomeBloc extends Bloc<HousesHomeEvent, HousesHomeState> {
  private readonly repo = inject(HousesRepository);

  private readonly config = inject(PORTAL_CONFIG, { optional: true });
  private readonly messages =
    this.config && guestMessages(this.config) ? inject(MessagesRepository) : null;

  /** How many guests wait for an answer. Read apart: Home is there without it. */
  private readonly waiting = resource({
    loader: async () => (await this.messages?.summary().catch(() => null)) ?? null,
  });
  readonly waitingGuests = computed(() =>
    this.waiting.hasValue() ? (this.waiting.value()?.waiting ?? 0) : 0,
  );
  /** How many of them write about a danger. */
  readonly urgentGuests = computed(() =>
    this.waiting.hasValue() ? (this.waiting.value()?.urgent ?? 0) : 0,
  );

  /** The figures once per currency, the one of most houses first. */
  readonly summaries = resource({
    loader: async () => {
      const first = await this.repo.summary();
      const others = first.currencies.filter((c) => c !== first.currency);
      return [first, ...(await Promise.all(others.map((c) => this.repo.summary(c))))];
    },
  });
  readonly summary = computed(() =>
    this.summaries.hasValue() ? (this.summaries.value()[0] ?? null) : null,
  );

  /** Read apart: the page is there before it, and without it when it fails. */
  private readonly calendar = resource({
    params: () => (this.summary()?.houseCount ? this.summary()!.asOf : undefined),
    loader: ({ params }) =>
      this.repo.calendar(params, addDays(params, AHEAD_DAYS)).catch(() => null),
  });
  /** Who is in each house, by its id; empty until it is known. */
  readonly now = computed(() => {
    const byHouse = new Map<string, HouseNow>();
    const s = this.summary();
    if (s && this.calendar.hasValue())
      for (const h of this.calendar.value() ?? []) byHouse.set(h.id, houseNow(h, s.asOf));
    return byHouse;
  });

  /** What is left to collect; null without tenants, or when their rents could not be read. */
  readonly rents = resource({
    params: () => (this.summary()?.houseCount ? this.summary()!.asOf : undefined),
    loader: async ({ params: asOf }) => {
      const currency = new Map(this.summary()!.houses.map((h) => [h.id, h.currency]));
      try {
        // A tenancy that is over counts only while a rent of it is unpaid.
        const live = (await this.repo.allTenancies()).filter(
          (t) => !t.endsOn || t.endsOn > asOf || t.rents.some((r) => !r.paidOn),
        );
        return live.length
          ? homeRents(
              live.map((tenancy) => ({
                currency: currency.get(tenancy.houseId) ?? 'EUR',
                tenancy,
              })),
              asOf,
            )
          : null;
      } catch {
        return null;
      }
    },
  });

  constructor() {
    super({ allNeeds: false, making: null, message: null });
  }

  protected reduce(state: HousesHomeState, event: HousesHomeEvent): HousesHomeState {
    switch (event.type) {
      case 'allNeedsPressed':
        return { ...state, allNeeds: true };
      case 'taskPressed':
        return state.making ? state : { ...state, making: event.need.id, message: null };
      case 'taskDone':
        return { ...state, making: null, message: { ok: event.ok, text: event.text } };
      default:
        return state;
    }
  }

  override add(event: HousesHomeEvent): void {
    // One at a time, so pressing twice makes one task.
    if (event.type === 'taskPressed' && this.state().making) return;
    super.add(event);
  }

  protected override handle(event: HousesHomeEvent): void {
    if (event.type === 'refreshPressed') {
      this.summaries.reload();
      this.waiting.reload();
    }
    if (event.type === 'taskPressed') void this.makeTask(event.need);
    if (event.type === 'taskDone') this.summaries.reload();
  }

  private async makeTask({ houseId, houseName, topic }: Need): Promise<void> {
    if (!topic) return;
    try {
      const task = reviewTask(topic, this.summary()?.asOf ?? new Date().toISOString().slice(0, 10));
      // Read first: a danger that is written about after this stays on the list.
      const dangers =
        topic === SAFETY ? await this.repo.reviews({ houseId, urgent: true }, ALL_ROWS) : null;
      await this.repo.saveMaintenance(houseId, null, task);
      for (const r of dangers?.items ?? []) await this.repo.dealtWith(r.id);
      this.add({ type: 'taskDone', ok: true, text: `“${task.title}” is a task of ${houseName}.` });
    } catch (e) {
      this.add({ type: 'taskDone', ok: false, text: houseProblem(e, 'It could not be saved') });
    }
  }
}
