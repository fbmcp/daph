// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Market homes: the pure model, and the page with its real BLoC and repository against a fake fbmcp-c.

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { Api } from '../api/generated/api';
import * as fn from '../api/generated/functions';
import { LookCloser } from '../look/look-closer';
import { groupLabel } from './homes-model';
import { MarketHomes } from './market-homes';

const total = {
  value: 'Attica',
  homes: 10,
  listings: 11,
  priced: 9,
  p25: 1,
  median: 200000,
  p75: 3,
  medianRate: 2000,
};

async function draw(region: string | null = null) {
  const dto = {
    market: 'EUR',
    homes: 6108,
    listings: 6121,
    sharedHomes: 13,
    otherListings: 40,
    agencies: [{ workflow: 'wf-a', name: 'Agency A', listings: 6121, day: '2026-12-25' }],
    pairs: { joined: 13 },
    waiting: true,
    note: 'The ML engine timed out.',
  };
  const invoke = vi.fn(async (f: unknown, _params?: unknown) =>
    f === fn.getHomes ? [dto] : { items: [total], all: { ...total, value: '' } },
  );
  TestBed.configureTestingModule({
    providers: [
      { provide: Api, useValue: { invoke } },
      { provide: LookCloser, useValue: {} },
    ],
  });
  const f: ComponentFixture<MarketHomes> = TestBed.createComponent(MarketHomes);
  f.componentRef.setInput('region', region);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      f.detectChanges();
      await f.whenStable();
    }
  };
  await settle();
  const el = f.nativeElement as HTMLElement;
  const press = async (text: string) => {
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!.click();
    await settle();
  };
  return { el, invoke, press };
}

describe('market homes model', () => {
  it('names the groups', () => {
    expect(groupLabel('', 'area')).toBe('Not stated');
    expect(groupLabel('0', 'bedrooms')).toBe('Studio');
    expect(groupLabel('apartment', 'property_type')).toBe('Apartment');
  });
});

describe('market homes page', () => {
  it('shows totals and reads no single advert', async () => {
    const { el, invoke } = await draw();
    expect(el.textContent).toContain('€200k');
    expect(invoke.mock.calls.some(([f]) => f === fn.listHomePairs)).toBe(false);
  });

  it('says nothing about how the figures are made', async () => {
    const { el } = await draw();
    expect(el.textContent).toContain('6,108 homes on the market');
    expect(el.textContent).not.toMatch(
      /agenc|advert|join|twice|once|compar|6,121|timed out|Agency A/i,
    );
  });

  it('opens on the areas of a city, which is picked elsewhere', async () => {
    const { el, invoke } = await draw('Attica');
    const last = invoke.mock.calls.filter(([f]) => f === fn.getHomeTotals).at(-1)![1];
    expect(last).toMatchObject({ groupBy: 'area', region: 'Attica' });
    expect(el.textContent).toContain('10 homes for sale in Attica');
    expect(el.querySelector('[aria-label="Market"]')).toBeNull();
  });

  it('opens the areas of a region', async () => {
    const { invoke, press } = await draw();
    await press('Attica');
    const last = invoke.mock.calls.filter(([f]) => f === fn.getHomeTotals).at(-1)![1];
    expect(last).toMatchObject({ groupBy: 'area', region: 'Attica' });
  });
});
