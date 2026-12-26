// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The area map: its geometry, its model, and the page with its real BLoC and repositories against fake APIs.

import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, expect, it, vi } from 'vitest';
import { Api } from '../api/generated/api';
import * as fn from '../api/generated/functions';
import { edges, fit, names, stepOf, zoom } from '../charts/geo';
import { CrudApi } from '../crud-api/crud-api';
import type { HomeArea, HomeAreas, HomeCity } from '../data/models/homes';
import { AreaMap } from './area-map';
import { mapRows, mapScale, mapVerdict, scopeIn, scopeOf, valueText } from './area-map-model';

const area = (name: string, over: Partial<HomeArea> = {}): HomeArea => ({
  placeId: 'dubai/' + name.toLowerCase(),
  name,
  homes: 100,
  median: 1_000_000,
  rate: 10_000,
  change: 0.05,
  ...over,
});
const areas = (...list: HomeArea[]): HomeAreas => ({
  currency: 'AED',
  from: '2025-12-24',
  to: '2026-12-23',
  areas: list,
});

const SALES = areas(
  area('Marina', { rate: 20_000, change: 0.2 }),
  area('City', { rate: 8_000, change: -0.05 }),
  area('Tiny', { homes: 3, median: null, rate: null, change: null }),
  area('Unplaced', { placeId: null, rate: 12_000, change: 0.01 }),
);
const RENTS = areas(
  area('Marina', { median: 120_000, rate: 1_200 }),
  area('City', { median: 50_000, rate: 800 }),
);

describe('map geometry', () => {
  it('fits the city and not its far desert areas', () => {
    const near = Array.from({ length: 10 }, (_, i) => ({ x: i, y: i, size: 1000 }));
    const v = fit([...near, { x: 500, y: 500, size: 1 }], 1);
    expect(v.x + v.w).toBeLessThan(20);
    expect(zoom(v, 2).w).toBeCloseTo(v.w / 2);
  });

  it('writes no name over another', () => {
    const c = (id: string, x: number, r: number) => ({ id, label: 'Some area', x, y: 100, r });
    const out = names([c('a', 200, 5), c('b', 210, 20), c('c', 400, 5)], 800, 400);
    expect(out.map((n) => n.id)).toEqual(['b', 'a', 'c']);
    const same = names([c('a', 200, 20), c('b', 210, 20)], 800, 400);
    expect(same.map((n) => n.id)).toEqual(['a']);
  });

  it('cuts values into groups of about the same number', () => {
    const at = edges([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5);
    expect(at).toEqual([3, 5, 7, 9]);
    expect([1, 3, 10].map((v) => stepOf(v, at))).toEqual([0, 1, 4]);
    expect(edges([5, 5, 5], 5)).toEqual([]);
  });
});

describe('map model', () => {
  it('reads the URL and forgives unknown values', () => {
    const of = (q: Record<string, string>) => scopeOf((k) => q[k] ?? null);
    expect(of({})).toMatchObject({ show: 'price', type: null, bedrooms: null });
    expect(of({ show: 'x', beds: '99' })).toMatchObject({ show: 'price', bedrooms: null });
    expect(of({ beds: '0' }).bedrooms).toBe(0);
    // Only ready apartments have a yield.
    expect(of({ show: 'yield', type: 'house', state: 'offplan' })).toMatchObject({
      type: 'apartment',
      state: 'ready',
    });
  });

  it('never shows off-plan prices beside rents', () => {
    const q: Record<string, string> = { show: 'rent', state: 'offplan' };
    expect(scopeOf((k) => q[k] ?? null).state).toBe('ready');
    expect(scopeOf((k) => ({ ...q, show: 'change' })[k] ?? null).state).toBe('offplan');
  });

  it('shows only what the city has', () => {
    const s = scopeOf((k) => (({ show: 'yield' }) as Record<string, string>)[k] ?? null);
    const asked = { asking: true } as HomeCity;
    expect(scopeIn({ ...s, state: 'offplan' }, asked)).toMatchObject({
      show: 'price',
      state: 'ready',
    });
    expect(scopeIn({ ...s, type: null }, asked).type).toBeNull();
    expect(scopeIn({ ...s, type: null }, { asking: false } as HomeCity).type).toBe('apartment');
    const few = areas(area('Marina', { rate: 20_000, homes: 10 }), area('City', { rate: 8_000 }));
    expect(mapVerdict('price', mapRows('price', few, null), true)).toBe(
      'Asking prices per m² are highest in Marina, lowest in City.',
    );
  });

  it('ranks the areas and keeps those without a figure or a position', () => {
    const rows = mapRows('price', SALES, RENTS);
    expect(rows.map((r) => r.name)).toEqual(['Marina', 'Unplaced', 'City', 'Tiny']);
    expect(mapRows('yield', SALES, RENTS)[0]).toMatchObject({ name: 'City', value: 0.1 });
    expect(mapRows('rent', SALES, RENTS).map((r) => r.name)).toEqual(['Marina', 'City']);
  });

  it('says the answer in one sentence', () => {
    const say = (show: 'price' | 'change' | 'yield') =>
      mapVerdict(show, mapRows(show, SALES, RENTS));
    expect(say('price')).toBe('Homes cost the most per m² in Marina, the least in City.');
    expect(say('change')).toBe(
      'Prices rose the most in Marina (+20%) and fell the most in City (−5%).',
    );
    expect(say('yield')).toContain('City: 10.0% of the price a year');
    expect(mapVerdict('price', [])).toContain('Too few homes');
  });

  it('calls a move that is too small to tell steady', () => {
    expect(valueText('change', 0.02, 'AED')).toBe('steady');
    expect(valueText('change', -0.12, 'AED')).toBe('−12%');
    expect(mapScale('change', mapRows('change', SALES, RENTS), 'AED').legend).toHaveLength(5);
  });
});

@Component({ imports: [AreaMap], template: `<app-area-map />` })
class Host {}

async function draw(url: string) {
  const invoke = vi.fn(async (f: unknown, p?: Record<string, unknown>) => {
    if (f === fn.listHomePlaces)
      return [
        {
          id: 'dubai',
          name: 'Dubai',
          currency: 'AED',
          credit: 'Dubai Land Department · © OpenStreetMap contributors',
          asking: false,
          kinds: ['sale', 'rent'],
          outline: [
            [
              [55.1, 25.0],
              [55.3, 25.3],
            ],
          ],
          places: [
            { id: 'dubai/marina', name: 'Marina', also: [], lat: 25.08, lon: 55.14 },
            { id: 'dubai/city', name: 'City', also: [], lat: 25.16, lon: 55.4 },
          ],
        },
        {
          id: 'athens',
          name: 'Athens',
          currency: 'EUR',
          credit: '© OpenStreetMap contributors',
          asking: true,
          kinds: ['sale'],
          outline: [],
          places: [
            { id: 'athens/plaka', name: 'Plaka', also: [], lat: 37.97, lon: 23.73 },
            { id: 'athens/gazi', name: 'Gazi', also: [], lat: 37.98, lon: 23.71 },
            { id: 'athens/kypseli', name: 'Kypseli', also: [], lat: 37.975, lon: 23.72 },
            // The server leaves an unknown position out.
            { id: 'athens/doxa', name: 'Doxa', also: [] },
          ],
        },
      ];
    if (p!['city'] === 'athens')
      return {
        ...areas(
          area('Plaka', { placeId: 'athens/plaka', rate: 5_000, change: null }),
          area('Gazi', { placeId: 'athens/gazi', rate: 3_000, change: null }),
          area('Kypseli', { placeId: 'athens/kypseli', median: null, rate: null, change: null }),
          area('Doxa', { placeId: 'athens/doxa', rate: null }),
          area('Other areas', { placeId: null, median: null, rate: null, change: null }),
        ),
        currency: 'EUR',
      };
    return p!['kind'] === 'sale' ? SALES : RENTS;
  });
  const houses = [{ id: 'h1', name: 'My flat', placeId: 'dubai/marina' }];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'map', component: Host }]),
      { provide: Api, useValue: { invoke } },
      { provide: CrudApi, useValue: { configured: true, invoke: async () => houses } },
    ],
  });
  const harness = await RouterTestingHarness.create(url);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      harness.detectChanges();
      await harness.fixture.whenStable();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  await settle();
  return { el: harness.routeNativeElement!, invoke, settle };
}

describe('the map page', () => {
  it('draws the areas, the own house as the only pin, and every area in the table', async () => {
    const { el } = await draw('/map');
    expect(el.querySelector('.verdict')!.textContent).toContain('Marina');
    expect(el.querySelectorAll('circle')).toHaveLength(2);
    expect(el.querySelectorAll('.pin')).toHaveLength(1);
    expect(el.querySelectorAll('tbody tr')).toHaveLength(4);
    // One faint line, and only one.
    expect(el.querySelectorAll('.credit')).toHaveLength(1);
    expect(el.querySelector('.credit')!.textContent).toContain('Dubai Land Department');
  });

  it('puts circles without a figure under the others, and writes no name on them', async () => {
    const { el } = await draw('/map?city=athens');
    const circles = [...el.querySelectorAll('circle')].map((c) => c.classList.contains('none'));
    expect(circles).toEqual([true, false, false]);
    expect([...el.querySelectorAll('svg text')].map((t) => t.textContent)).not.toContain('Kypseli');
  });

  it('keeps the picked area in the URL, and shows it without loading again', async () => {
    const { el, invoke, settle } = await draw('/map?show=yield');
    const before = invoke.mock.calls.length;
    el.querySelector('.pin')!.dispatchEvent(new Event('click'));
    await settle();
    expect(TestBed.inject(Router).url).toBe('/map?show=yield&area=dubai%2Fmarina');
    expect(el.querySelector('.picked')!.textContent).toContain('6.0%');
    expect(el.querySelector('.mine a')!.getAttribute('href')).toBe('/houses/h1');
    expect(invoke.mock.calls.length).toBe(before);
  });

  it('names asking prices as such, and offers nothing the city does not have', async () => {
    const { el, invoke } = await draw('/map?city=athens&show=rent&area=athens%2Fplaka');
    expect(el.querySelector('.eyebrow')!.textContent).toContain('Athens · asking prices now');
    expect(el.querySelector('.verdict')!.textContent).toContain('Asking prices');
    expect(el.querySelector('.picked')!.textContent).toContain('Homes for sale');
    const said = el.textContent!;
    for (const word of ['Off-plan', 'Rent', 'Yield', 'In a year', 'last 12 months', 'Sales'])
      expect(said).not.toContain(word);
    const asked = invoke.mock.calls.filter(([f]) => f === fn.getHomeAreas).map(([, p]) => p!);
    expect(asked.map((p) => [p['kind'], p['type']])).toEqual([['sale', undefined]]);
  });
});
