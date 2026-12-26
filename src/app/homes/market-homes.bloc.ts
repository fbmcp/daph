// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { HomesRepository } from '../data/homes.repository';
import type { HomeGrouping, HomePurpose } from '../data/models/homes';

export interface MarketHomesState {
  /** The workspace's currency: the market to begin with. */
  home: string | null;
  /** The market picked; null: the workspace's own. */
  market: string | null;
  purpose: HomePurpose;
  groupBy: HomeGrouping;
  region: string | null;
}

export type MarketHomesEvent =
  | { type: 'opened'; currency: string | null; region: string | null }
  | { type: 'marketPicked'; market: string }
  | { type: 'purposePicked'; purpose: HomePurpose }
  | { type: 'groupingPicked'; groupBy: HomeGrouping }
  /** A region of the table: its areas. Null: back to all regions. */
  | { type: 'regionPicked'; region: string | null };

/** Market homes: the homes the agencies advertise, each counted once, and what they ask. */
@Injectable()
export class MarketHomesBloc extends Bloc<MarketHomesEvent, MarketHomesState> {
  private readonly repo = inject(HomesRepository);

  readonly markets = resource({ loader: () => this.repo.markets() });
  readonly market = computed(() => {
    const all = this.markets.hasValue() ? this.markets.value() : [];
    const { market, home } = this.state();
    return all.find((m) => m.market === (market ?? home)) ?? all[0] ?? null;
  });

  readonly totals = resource({
    params: () => {
      const market = this.market()?.market;
      const { purpose, groupBy, region } = this.state();
      return market ? { market, purpose, groupBy, region } : undefined;
    },
    loader: ({ params: p }) => this.repo.totals(p.market, p.purpose, p.groupBy, p.region),
  });

  constructor() {
    super({ home: null, market: null, purpose: 'sale', groupBy: 'region', region: null });
  }

  protected reduce(state: MarketHomesState, event: MarketHomesEvent): MarketHomesState {
    switch (event.type) {
      case 'opened':
        // Opened on a city: its region at once, and its areas.
        return {
          ...state,
          home: event.currency,
          market: null,
          region: event.region,
          groupBy: event.region ? 'area' : 'region',
        };
      case 'marketPicked':
        return { ...state, market: event.market, groupBy: 'region', region: null };
      case 'purposePicked':
        return { ...state, purpose: event.purpose };
      case 'groupingPicked':
        return {
          ...state,
          groupBy: event.groupBy,
          region: event.groupBy === 'region' ? null : state.region,
        };
      case 'regionPicked':
        return { ...state, region: event.region, groupBy: event.region ? 'area' : 'region' };
    }
  }
}
