// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  compareHome,
  getHomeAreas,
  getHomes,
  getHomeTotals,
  listHomePlaces,
} from '../api/generated/functions';
import type { HomeTotalDto, SimilarHomesDto } from '../api/generated/models';
import type {
  AreaQuery,
  HomeAreas,
  HomeCity,
  HomeComparison,
  HomeGrouping,
  HomeMarket,
  HomePurpose,
  HomeToCompare,
  HomeTotal,
  SimilarHomes,
} from './models/homes';
import { RequestCache } from './request-cache';

type Num = number | string | null | undefined;
/** The server leaves empty fields out, though its description says null. */
const num = (v: Num): number | null => (v == null ? null : Number(v));

/** Homes across the agencies, from fbmcp-c (`/homes`). */
@Injectable({ providedIn: 'root' })
export class HomesRepository {
  private readonly api = inject(Api);
  private readonly cache = inject(RequestCache);

  async markets(): Promise<HomeMarket[]> {
    return (await this.api.invoke(getHomes)).map((m) => ({
      market: m.market,
      homes: Number(m.homes),
    }));
  }

  async totals(
    market: string,
    purpose: HomePurpose,
    groupBy: HomeGrouping,
    region: string | null,
  ): Promise<{ items: HomeTotal[]; all: HomeTotal }> {
    const t = await this.api.invoke(getHomeTotals, {
      market,
      purpose,
      groupBy,
      ...(region ? { region } : {}),
    });
    return { items: t.items.map(totalOf), all: totalOf(t.all) };
  }

  /** The cities with prices by area, with their areas and their coast. */
  cities(): Promise<HomeCity[]> {
    return this.cache.read('homes:places', async () =>
      (await this.api.invoke(listHomePlaces))
        .filter((c) => c.kinds.length)
        .map((c) => ({
          id: c.id,
          name: c.name,
          currency: c.currency,
          credit: c.credit,
          asking: c.asking,
          kinds: c.kinds as HomePurpose[],
          outline: c.outline.map((line) => line.map((p) => [Number(p[0]), Number(p[1])] as const)),
          places: c.places.map((p) => ({
            id: p.id,
            name: p.name,
            also: p.also,
            lat: num(p.lat),
            lon: num(p.lon),
          })),
        })),
    );
  }

  /** What homes sold or rented for in each area of a city in the last 12 months, or are offered for now. */
  areas(q: AreaQuery): Promise<HomeAreas> {
    const { city, kind, type, state, bedrooms } = q;
    return this.cache.read(
      'homes:areas:' + JSON.stringify([city, kind, type, state, bedrooms]),
      async () => {
        const a = await this.api.invoke(getHomeAreas, {
          city,
          kind,
          ...(type ? { type } : {}),
          ...(state ? { state } : {}),
          ...(bedrooms === null ? {} : { bedrooms }),
        });
        return {
          currency: a.currency,
          from: a.from ?? null,
          to: a.to ?? null,
          areas: a.areas.map((x) => ({
            placeId: x.placeId ?? null,
            name: x.name,
            homes: Number(x.homes),
            median: num(x.median),
            rate: num(x.rate),
            change: num(x.change),
          })),
        };
      },
    );
  }

  /** What homes like this one went for. Only where it is and what it is leave the page, never whose it is. */
  compare(home: HomeToCompare): Promise<HomeComparison> {
    return this.cache.read('homes:compare:' + JSON.stringify(home), async () => {
      const c = await this.api.invoke(compareHome, { body: home });
      return {
        place: c.place,
        city: c.city,
        currency: c.currency,
        credit: c.credit,
        asking: c.asking,
        sale: similarOf(c.sale),
        rent: similarOf(c.rent),
        since: c.since ? { then: Number(c.since.then), now: Number(c.since.now) } : null,
      };
    });
  }
}

const totalOf = (t: HomeTotalDto): HomeTotal => ({
  value: t.value ?? null,
  homes: Number(t.homes),
  priced: Number(t.priced),
  p25: num(t.p25),
  median: num(t.median),
  p75: num(t.p75),
  medianRate: num(t.medianRate),
});

const similarOf = (s: SimilarHomesDto | null | undefined): SimilarHomes | null =>
  s
    ? {
        level: s.level as SimilarHomes['level'],
        homes: Number(s.homes),
        p25: num(s.p25),
        median: num(s.median),
        p75: num(s.p75),
        rateP25: num(s.rateP25),
        medianRate: num(s.medianRate),
        rateP75: num(s.rateP75),
      }
    : null;
