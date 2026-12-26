// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { HomesRepository } from '../data/homes.repository';
import { HousesRepository } from '../data/houses.repository';
import { MapScope, scopeIn, scopeOf } from './area-map-model';

export interface AreaMapState {
  scope: MapScope;
  /** The one city to show; null: the user picks. */
  place: string | null;
  /** Whether the long table is open. */
  all: boolean;
}

export type AreaMapEvent =
  { type: 'opened'; scope: MapScope; place: string | null } | { type: 'allPressed' };

/** The area map: what homes sold and rented for, or are offered for, in each area of a city, with the user's own houses on it. */
@Injectable()
export class AreaMapBloc extends Bloc<AreaMapEvent, AreaMapState> {
  private readonly homes = inject(HomesRepository);
  private readonly mine = inject(HousesRepository);

  readonly cities = resource({ loader: () => this.homes.cities() });
  readonly city = computed(() => {
    const all = this.cities.hasValue() ? this.cities.value() : [];
    const { scope, place } = this.state();
    if (place) return all.find((c) => c.id === place) ?? null;
    return all.find((c) => c.id === scope.city) ?? all[0] ?? null;
  });

  /** What the map shows: the URL's choices as far as the city has them. */
  readonly scope = computed(() => scopeIn(this.state().scope, this.city()));

  /** Sales and rents together: the picked area shows both, whatever the map shows. */
  readonly areas = resource({
    params: () => {
      const c = this.city();
      // Only what changes the answer: picking an area must not load anything.
      const { type, state, bedrooms } = this.scope();
      return c ? { city: c.id, rents: c.kinds.includes('rent'), type, state, bedrooms } : undefined;
    },
    loader: async ({ params: { city, rents, type, state, bedrooms } }) => {
      const [sale, rent] = await Promise.all([
        this.homes.areas({ city, kind: 'sale', type, state, bedrooms }),
        rents ? this.homes.areas({ city, kind: 'rent', type, state: null, bedrooms }) : null,
      ]);
      return { sale, rent };
    },
  });

  /** The map is useful without them, so their failure is not the page's. */
  readonly houses = resource({
    params: () => (this.mine.available ? true : undefined),
    loader: () => this.mine.houses(false),
  });

  constructor() {
    super({ scope: scopeOf(() => null), place: null, all: false });
  }

  protected reduce(state: AreaMapState, event: AreaMapEvent): AreaMapState {
    switch (event.type) {
      case 'opened':
        return { ...state, scope: event.scope, place: event.place };
      case 'allPressed':
        return { ...state, all: !state.all };
    }
  }
}
