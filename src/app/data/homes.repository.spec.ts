// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Api } from '../api/generated/api';
import * as fn from '../api/generated/functions';
import { HomesRepository } from './homes.repository';

/** The answers as the server really writes them: an empty field is not there at all. */
const ANSWERS = new Map<unknown, unknown>([
  [
    fn.listHomePlaces,
    [{ id: 'x', kinds: ['sale'], outline: [], places: [{ id: 'x/a', name: 'A', also: [] }] }],
  ],
  [fn.getHomeAreas, { currency: 'EUR', areas: [{ name: 'Other areas', homes: 3 }] }],
  [fn.compareHome, { place: 'A', city: 'X', currency: 'EUR', credit: '', asking: true }],
  [fn.getHomeTotals, { items: [], all: { homes: 1, priced: 0 } }],
]);

describe('the homes repository', () => {
  it('reads a field the server left out as empty, never as not a number', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: Api,
          useValue: { invoke: async (f: unknown) => structuredClone(ANSWERS.get(f)) },
        },
      ],
    });
    const homes = TestBed.inject(HomesRepository);
    expect((await homes.cities())[0]!.places[0]).toMatchObject({ lat: null, lon: null });
    const q = { city: 'x', kind: 'sale', type: null, state: null, bedrooms: null } as const;
    const areas = await homes.areas(q);
    expect([areas.from, areas.to]).toEqual([null, null]);
    expect(areas.areas[0]).toEqual({
      placeId: null,
      name: 'Other areas',
      homes: 3,
      median: null,
      rate: null,
      change: null,
    });
    const home = {
      placeId: 'x/a',
      type: 'house',
      bedrooms: null,
      size: null,
      since: null,
    } as const;
    expect(await homes.compare(home)).toMatchObject({ sale: null, rent: null, since: null });
    expect((await homes.totals('EUR', 'sale', 'region', null)).all).toMatchObject({
      value: null,
      median: null,
      medianRate: null,
    });
  });
});
