// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { HousesRepository } from '../data/houses.repository';
import { homeRents, HouseNow, houseNow } from './home';
import { addDays } from './houses-model';

/** How far ahead a card looks for who comes next. */
const AHEAD_DAYS = 60;

export interface HousesHomeState {
  /** All that needs the user is listed, not only the first few. */
  allNeeds: boolean;
}

export type HousesHomeEvent = { type: 'allNeedsPressed' } | { type: 'refreshPressed' };

/** Home of a portal for the user's own houses. It reads only fbmcp-crud. */
@Injectable()
export class HousesHomeBloc extends Bloc<HousesHomeEvent, HousesHomeState> {
  private readonly repo = inject(HousesRepository);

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
    super({ allNeeds: false });
  }

  protected reduce(state: HousesHomeState, event: HousesHomeEvent): HousesHomeState {
    return event.type === 'allNeedsPressed' ? { ...state, allNeeds: true } : state;
  }

  protected override handle(event: HousesHomeEvent): void {
    if (event.type === 'refreshPressed') this.summaries.reload();
  }
}
