// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { firstMarket, homesRegion, mapCity, marketLink, marketTabs } from './market';
import { resolveWorkspaces } from './workspace-resolver';

const wf = (title: string, role: string, slots: object = {}) =>
  ({
    id: `${title}-${role}`.toLowerCase().replace(' ', '-'),
    description: null,
    latestRevision: 1,
    updatedAt: '2026-01-01T00:00:00Z',
    dataset: {
      shape: 'measurements',
      fields: { price_eur: 'measure' },
      dashboard: { preset: 'real-estate', title, role, slots },
    },
  }) as never;

const all = resolveWorkspaces([
  wf('Abu Dhabi', 'listings', { region: 'Abu Dhabi' }),
  wf('Athens', 'listings', { city: 'athens', region: 'Attica' }),
  wf('Dubai', 'listings', { city: 'dubai', region: 'Dubai' }),
  wf('Dubai', 'sales', { homes: { city: 'dubai' } }),
]);
const [abuDhabi, athens, dubai] = all as [(typeof all)[0], (typeof all)[0], (typeof all)[0]];

describe('the cities of the market', () => {
  it('are one per name, and never show adverts as sold homes', () => {
    expect(all.map((w) => w.title)).toEqual(['Abu Dhabi', 'Athens', 'Dubai']);
    expect(marketTabs(abuDhabi)).toEqual(['homes']);
    expect(marketTabs(athens)).toEqual(['homes', 'map']);
    expect(marketTabs(dubai)).toEqual(['homes', 'dashboard', 'map']);
  });

  it('know their region and their map', () => {
    expect(homesRegion(athens)).toBe('Attica');
    expect(mapCity(athens)).toBe('athens');
    expect(mapCity(abuDhabi)).toBeNull();
    const salesOnly = resolveWorkspaces([wf('Dubai', 'sales', { homes: { city: 'dubai' } })])[0]!;
    expect(mapCity(salesOnly)).toBe('dubai');
    expect(marketTabs(salesOnly)).toEqual(['dashboard', 'map']);
  });

  it('keep the tab from one city to the next where it exists', () => {
    expect(marketLink(athens, 'map')).toEqual(['/w', 'athens', 'map']);
    expect(marketLink(abuDhabi, 'map')).toEqual(['/w', 'abu-dhabi', 'homes']);
    expect(marketLink(dubai, 'dashboard')).toEqual(['/w', 'dubai']);
  });

  it('open on the last city, else on the first with a map', () => {
    expect(firstMarket(all, 'dubai')?.slug).toBe('dubai');
    expect(firstMarket(all, 'gone')?.slug).toBe('athens');
    expect(firstMarket([], null)).toBeNull();
  });
});
