// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { HomeComparison, SimilarHomes } from '../data/models/homes';
import type { House } from '../data/models/houses';
import { against, houseMarket, marketHint, toCompare } from './house-market';
import { draftProblem, houseDraft } from './drafts';
import { findPlace, placePicked, type PlaceOption } from './fields';
import { houseInput } from './inputs';

const house = (over: Partial<House> = {}): House => ({
  id: 'h1',
  ownership: null,
  manages: true,
  name: 'Marina flat',
  address: '1 Secret Street',
  postcode: null,
  postcodeDistrict: '',
  neighbourhood: null,
  city: 'Dubai',
  country: null,
  placeId: 'dubai/marsa-dubai',
  currency: 'AED',
  type: 'flat',
  tenure: 'freehold',
  bedrooms: 2,
  bathrooms: 2,
  squareFeet: 1184,
  sizeUnit: 'square-metres',
  yearBuilt: null,
  purchasePrice: 2_000_000,
  purchaseDate: '2023-05-01',
  currentValue: 2_500_000,
  rentalMode: 'long-let',
  nightlyRate: null,
  monthlyRent: 10_000,
  minNights: null,
  maxGuests: null,
  timeZone: null,
  contactEmail: null,
  contactPhone: null,
  latitude: null,
  longitude: null,
  notes: 'private',
  archived: false,
  createdAt: '',
  updatedAt: '',
  ...over,
});

const similar = (over: Partial<SimilarHomes> = {}): SimilarHomes => ({
  level: 'size',
  homes: 543,
  p25: 1_800_000,
  median: 2_300_000,
  p75: 3_500_000,
  rateP25: 15_000,
  medianRate: 20_000,
  rateP75: 30_000,
  ...over,
});
const market = (over: Partial<HomeComparison> = {}): HomeComparison => ({
  place: 'Dubai Marina',
  city: 'Dubai',
  currency: 'AED',
  credit: 'Dubai Land Department · © OpenStreetMap contributors',
  asking: false,
  sale: similar(),
  rent: similar({ p25: 110_000, median: 135_000, p75: 180_000, medianRate: 1_150 }),
  since: { then: 16_000, now: 20_000 },
  ...over,
});
const read = (h: House, c: HomeComparison) => houseMarket(h, toCompare(h)!, c);

const places: PlaceOption[] = [
  {
    id: 'dubai/marsa-dubai',
    label: 'Dubai Marina, Dubai',
    also: ['Marsa Dubai'],
    city: 'Dubai',
    currency: 'AED',
  },
];

describe('a house against its market', () => {
  it('sends only where the house is and what it is', () => {
    expect(toCompare(house())).toEqual({
      placeId: 'dubai/marsa-dubai',
      type: 'apartment',
      bedrooms: 2,
      size: 110,
      since: '2023-05-01',
    });
    expect(toCompare(house({ placeId: null }))).toBeNull();
    expect(toCompare(house({ type: 'other' }))).toBeNull();
    expect(toCompare(house({ type: 'villa' }))!.type).toBe('house');
  });

  it('answers in one sentence, then the figures', () => {
    const m = read(house(), market())!;
    expect(m.verdict).toBe(
      'Your home is 9% above similar homes in Dubai Marina. Its rent is 11% below similar homes.',
    );
    expect(m.sale!.group).toBe(
      '543 sales of 2-bedroom apartments of about the same size in Dubai Marina, last 12 months',
    );
    expect(m.since).toMatchObject({ market: 0.25, mine: 0.25, atMarket: 2_500_000 });
    expect(m.credit).toBe('Dubai Land Department');
    expect(marketHint(m)).toBe('9% above similar homes');
  });

  it('compares per m² with a wider group, and never by the price of other sizes', () => {
    const wide = similar({ level: 'city' });
    expect(against(2_500_000, 100, wide)).toMatchObject({ mine: 25_000, perMetre: true });
    expect(against(2_500_000, null, wide)).toBeNull();
    expect(against(2_500_000, null, similar({ level: 'bedrooms' }))!.perMetre).toBe(false);
    // The rents register measures houses differently, so a villa's rent compares by its bedrooms.
    expect(against(200_000, 300, similar({ level: 'bedrooms' }), false)!.perMetre).toBe(false);
    expect(against(200_000, 300, similar({ level: 'type' }), false)).toBeNull();
  });

  it('shows the market alone for another currency or without a value', () => {
    const m = read(house({ currency: 'GBP' }), market())!;
    expect(m.sale!.against).toBeNull();
    expect(m.verdict).toContain('Similar homes in Dubai Marina sell for AED 1.80M to AED 3.50M.');
    expect(m.since!.atMarket).toBeNull();
    expect(read(house(), market({ sale: null, rent: null }))).toBeNull();
  });
});

describe('a house against asking prices', () => {
  const asked = (over: Partial<HomeComparison> = {}) =>
    market({ asking: true, credit: '© OpenStreetMap contributors', since: null, ...over });

  it('never says that homes sold for it', () => {
    const m = read(house(), asked())!;
    expect(m.verdict).toBe(
      'Your home is 9% above the asking price of similar homes in Dubai Marina. ' +
        'Its rent is 11% below the asking rent of similar homes.',
    );
    expect(m.sale!.group).toBe(
      '543 homes for sale in Dubai Marina now: 2-bedroom apartments of about the same size',
    );
    expect(marketHint(m)).toBe('9% above asking prices nearby');
    expect(m.credit).toBe('');
    const alone = read(house({ currentValue: null, monthlyRent: null }), asked())!;
    expect(alone.verdict).toContain('are offered for AED 1.80M to AED 3.50M.');
    expect(alone.verdict).toContain('They are offered to let for');
    expect(marketHint(alone)).toContain('are offered for');
    expect(alone.sale!.title).toBe('What others ask');
  });
});

describe('the place in the sentence', () => {
  const rent = (level: SimilarHomes['level']) =>
    similar({ level, p25: 110_000, median: 135_000, p75: 180_000, medianRate: 1_150 });

  it('says where the rents are from when that is not where the sales are from', () => {
    expect(read(house(), market({ rent: rent('city') }))!.verdict).toContain(
      'similar homes in Dubai Marina. Its rent is 5% below similar homes in Dubai.',
    );
    const own = house({ currentValue: null, monthlyRent: null });
    expect(read(own, market({ rent: rent('city') }))!.verdict).toContain(
      'Similar homes in Dubai rent for AED 110k to AED 180k a year.',
    );
    expect(read(own, market())!.verdict).toContain('They rent for');
  });

  it('stands on its own without sales', () => {
    const own = house({ monthlyRent: null });
    expect(read(own, market({ sale: null }))!.verdict).toBe(
      'Similar homes in Dubai Marina rent for AED 110k to AED 180k a year.',
    );
  });
});

describe('the area and the size in the form', () => {
  it('knows an area by its names, and keeps an id it cannot name', () => {
    expect(findPlace('dubai marina', places)?.id).toBe('dubai/marsa-dubai');
    expect(findPlace('Marsa Dubai', places)?.id).toBe('dubai/marsa-dubai');
    expect(houseInput(houseDraft(house(), places), places).placeId).toBe('dubai/marsa-dubai');
    expect(houseInput(houseDraft(house())).placeId).toBe('dubai/marsa-dubai');
    const d = { ...houseDraft(null, places), name: 'x', place: 'Nowhere' };
    expect(draftProblem('house', d, places)).toContain('Pick the market area');
    expect(placePicked({ ...d, place: 'Dubai Marina' }, places)).toMatchObject({
      city: 'Dubai',
      currency: 'AED',
    });
  });

  it('asks for the city when two cities have an area of that name', () => {
    const in_ = (city: string): PlaceOption => ({
      id: `${city.toLowerCase()}/ampelokipoi`,
      label: `Ampelokipoi, ${city}`,
      also: [],
      city,
      currency: 'EUR',
    });
    const both = [in_('Athens'), in_('Thessaloniki')];
    expect(findPlace('Ampelokipoi', both)).toBeNull();
    expect(findPlace('ampelokipoi, thessaloniki', both)?.id).toBe('thessaloniki/ampelokipoi');
  });

  it('keeps a size in the unit it was typed in', () => {
    const d = houseDraft(house());
    expect(d['size']).toBe('110');
    expect(houseInput(d).squareFeet).toBe(1184);
    expect(houseDraft(house({ sizeUnit: 'square-feet' }))['size']).toBe('1184');
  });
});
